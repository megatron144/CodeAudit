const mongoose = require('mongoose');
const connectDB = require('../config/db');

function valuesEqual(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return false;
  return String(a) === String(b);
}

function matchesFilter(doc, filter) {
  if (!filter || typeof filter !== 'object') return true;
  for (const [key, cond] of Object.entries(filter)) {
    const val = doc[key];
    if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof mongoose.Types.ObjectId) && !(cond instanceof Date)) {
      if ('$ne' in cond && valuesEqual(val, cond.$ne)) return false;
      if ('$in' in cond && !cond.$in.some((item) => valuesEqual(val, item))) return false;
    } else if (!valuesEqual(val, cond)) {
      return false;
    }
  }
  return true;
}

function clonePlain(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function attachFindingsHelper(findings) {
  if (!Array.isArray(findings)) return;
  for (const f of findings) {
    if (f && typeof f === 'object') {
      if (!f._id) f._id = new mongoose.Types.ObjectId().toString();
      if (!f.id) f.id = f._id;
      if (!f.status) f.status = 'open';
    }
  }
  Object.defineProperty(findings, 'id', {
    configurable: true,
    enumerable: false,
    writable: true,
    value(targetId) {
      if (!targetId) return null;
      return findings.find((f) => valuesEqual(f._id, targetId) || valuesEqual(f.id, targetId)) || null;
    }
  });
}

function applySort(items, sortSpec) {
  if (!sortSpec || typeof sortSpec !== 'object') return items;
  const entries = Object.entries(sortSpec);
  if (entries.length === 0) return items;
  return [...items].sort((a, b) => {
    for (const [field, dir] of entries) {
      const isDateField = field.toLowerCase().includes('at') || field === 'timestamp';
      const toComparable = (v) => {
        if (v instanceof Date) return v.getTime();
        if (isDateField && typeof v === 'string') {
          const ts = Date.parse(v);
          if (!Number.isNaN(ts)) return ts;
        }
        return v;
      };
      const an = toComparable(a[field]);
      const bn = toComparable(b[field]);
      if (an === bn) continue;
      if (an == null) return dir >= 0 ? -1 : 1;
      if (bn == null) return dir >= 0 ? 1 : -1;
      return (an < bn ? -1 : 1) * (dir >= 0 ? 1 : -1);
    }
    return 0;
  });
}

function applySelect(doc, selectSpec) {
  if (!selectSpec || typeof selectSpec !== 'string') return doc;
  const fields = selectSpec.trim().split(/\s+/).filter(Boolean);
  if (fields.length === 0) return doc;
  const out = { _id: doc._id };
  for (const field of fields) {
    if (field.startsWith('-')) continue;
    if (field in doc) out[field] = doc[field];
  }
  return out;
}

/**
 * Wraps a Mongoose model so operations automatically fall back to an in-memory
 * store when MongoDB is unavailable, avoiding 10s Mongoose buffering timeouts.
 */
function withMemoryFallback(MongooseModel, { getDefaults = () => ({}), beforeSave } = {}) {
  const store = new Map();

  function decorateDoc(raw) {
    const doc = clonePlain({ ...getDefaults(), ...raw });
    if (!doc._id) {
      doc._id = new mongoose.Types.ObjectId().toString();
    }
    if (!doc.createdAt) {
      doc.createdAt = new Date().toISOString();
    }
    if (!doc.updatedAt) {
      doc.updatedAt = new Date().toISOString();
    }
    if (Array.isArray(doc.findings)) {
      attachFindingsHelper(doc.findings);
    }
    for (const key of ['executionPolicy', 'llmEngine']) {
      if (doc[key] && typeof doc[key] === 'object' && typeof doc[key].toObject !== 'function') {
        Object.defineProperty(doc[key], 'toObject', {
          configurable: true,
          enumerable: false,
          value: () => clonePlain(doc[key])
        });
      }
    }

    Object.defineProperty(doc, 'toObject', {
      configurable: true,
      enumerable: false,
      value: () => clonePlain(doc)
    });

    Object.defineProperty(doc, 'save', {
      configurable: true,
      enumerable: false,
      value: async function save() {
        const connected = await connectDB.waitForSettlement();
        if (connected && !store.has(String(doc._id))) {
          const realDoc = new MongooseModel(clonePlain(doc));
          return realDoc.save();
        }
        doc.updatedAt = new Date().toISOString();
        if (typeof beforeSave === 'function') {
          beforeSave(doc);
        }
        if (Array.isArray(doc.findings)) {
          attachFindingsHelper(doc.findings);
        }
        store.set(String(doc._id), clonePlain(doc));
        return doc;
      }
    });

    return doc;
  }

  function createQuery(execMongoose, execMemory) {
    const state = { sortSpec: null, limitVal: null, selectVal: null };
    const query = {
      sort(spec) {
        state.sortSpec = spec;
        return query;
      },
      limit(n) {
        state.limitVal = n;
        return query;
      },
      select(spec) {
        state.selectVal = spec;
        return query;
      },
      async exec() {
        const connected = await connectDB.waitForSettlement();
        if (connected) {
          let mq = execMongoose();
          if (state.sortSpec) mq = mq.sort(state.sortSpec);
          if (state.limitVal != null) mq = mq.limit(state.limitVal);
          if (state.selectVal != null) mq = mq.select(state.selectVal);
          return mq;
        }
        return execMemory(state);
      },
      then(resolve, reject) {
        return query.exec().then(resolve, reject);
      },
      catch(reject) {
        return query.exec().catch(reject);
      }
    };
    return query;
  }

  function ModelProxy(data = {}) {
    if (connectDB.isConnected()) {
      return new MongooseModel(data);
    }
    return decorateDoc(data);
  }

  ModelProxy.find = (filter = {}) =>
    createQuery(
      () => MongooseModel.find(filter),
      (state) => {
        let results = Array.from(store.values()).filter((d) => matchesFilter(d, filter));
        results = applySort(results, state.sortSpec);
        if (state.limitVal != null) results = results.slice(0, state.limitVal);
        return results.map((d) => {
          const decorated = decorateDoc(d);
          return state.selectVal ? applySelect(decorated, state.selectVal) : decorated;
        });
      }
    );

  ModelProxy.findOne = (filter = {}) =>
    createQuery(
      () => MongooseModel.findOne(filter),
      (state) => {
        let results = Array.from(store.values()).filter((d) => matchesFilter(d, filter));
        results = applySort(results, state.sortSpec);
        if (results.length === 0) return null;
        const decorated = decorateDoc(results[0]);
        return state.selectVal ? applySelect(decorated, state.selectVal) : decorated;
      }
    );

  ModelProxy.findById = (id) =>
    createQuery(
      () => MongooseModel.findById(id),
      (state) => {
        if (!id) return null;
        const found = store.get(String(id));
        if (!found) return null;
        const decorated = decorateDoc(found);
        return state.selectVal ? applySelect(decorated, state.selectVal) : decorated;
      }
    );

  ModelProxy.create = async (data) => {
    const connected = await connectDB.waitForSettlement();
    if (connected) {
      return MongooseModel.create(data);
    }
    const doc = decorateDoc(data);
    return doc.save();
  };

  ModelProxy.findByIdAndDelete = async (id) => {
    const connected = await connectDB.waitForSettlement();
    if (connected) {
      return MongooseModel.findByIdAndDelete(id);
    }
    if (!id) return null;
    const key = String(id);
    const existing = store.get(key) || null;
    store.delete(key);
    return existing ? decorateDoc(existing) : null;
  };

  ModelProxy.deleteMany = async (filter = {}) => {
    const connected = await connectDB.waitForSettlement();
    if (connected) {
      return MongooseModel.deleteMany(filter);
    }
    let deletedCount = 0;
    for (const [key, val] of store.entries()) {
      if (matchesFilter(val, filter)) {
        store.delete(key);
        deletedCount += 1;
      }
    }
    return { acknowledged: true, deletedCount };
  };

  ModelProxy.modelName = MongooseModel.modelName;
  return ModelProxy;
}

module.exports = withMemoryFallback;
