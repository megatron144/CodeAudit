const axios = require('axios');

const TRACKED_CWES = ['CWE-78', 'CWE-89', 'CWE-79', 'CWE-798', 'CWE-22', 'CWE-639'];

function getConfig() {
  return {
    enabled: (process.env.VANGUARD_ENABLED || 'true').toLowerCase() !== 'false',
    apiUrl: (process.env.VANGUARD_API_URL || 'http://localhost:4000').replace(/\/+$/, ''),
    apiKey: process.env.VANGUARD_API_KEY || ''
  };
}

function mapSeverity(vanguardSeverity) {
  switch (String(vanguardSeverity || '').toUpperCase()) {
    case 'CRITICAL':
    case 'HIGH':
      return 'critical';
    case 'MEDIUM':
      return 'warning';
    default:
      return 'notice';
  }
}

function buildCweChecklist(findings = []) {
  const flagged = new Set(findings.map((f) => f.cwe));
  return TRACKED_CWES.map((cwe) => ({
    name: cwe,
    status: flagged.has(cwe) ? 'Flagged' : 'Clean'
  }));
}

async function runScan({ diff, repoUrl, filename = 'pr.diff', timeoutMs = 25000, pollMs = 500 }) {
  const cfg = getConfig();
  if (!cfg.enabled) {
    return null;
  }

  const headers = {
    'Content-Type': 'application/json',
    ...(cfg.apiKey ? { 'X-Vanguard-Key': cfg.apiKey } : {})
  };

  const payload =
    diff && diff.trim()
      ? { type: 'diff', content: diff, filename }
      : repoUrl
      ? { type: 'repo', repoUrl }
      : null;

  if (!payload) {
    return null;
  }

  const submitRes = await axios.post(`${cfg.apiUrl}/api/v1/scans`, payload, {
    headers,
    timeout: 5000
  });

  const { scanId, cacheHit } = submitRes.data || {};
  if (!scanId) {
    throw new Error('Vanguard-CI did not return a scanId');
  }

  const deadline = Date.now() + timeoutMs;
  let scan = null;

  while (Date.now() < deadline) {
    const pollRes = await axios.get(`${cfg.apiUrl}/api/v1/scans/${encodeURIComponent(scanId)}`, {
      headers,
      timeout: 5000
    });
    scan = pollRes.data;
    if (scan.status === 'completed' || scan.status === 'failed') {
      break;
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }

  if (!scan || scan.status !== 'completed') {
    throw new Error(`Vanguard-CI scan ${scanId} did not complete in time (status=${scan?.status})`);
  }

  const mappedFindings = (scan.findings || []).map((f) => ({
    rule: f.cwe || 'CWE',
    line: Number(f.line) || 1,
    file: f.file || filename,
    severity: mapSeverity(f.severity),
    title: f.title || f.cwe || 'Security Finding',
    finding: f.remediation || f.snippet || 'Potential security issue detected.',
    confidence: f.source === 'static' ? 98 : 88,
    suggestedPatch: f.patch || ''
  }));

  return {
    scanId: scan._id,
    cacheHit: Boolean(cacheHit || scan.cacheHit),
    mode: scan.mode,
    model: scan.model,
    severity: scan.severity,
    score: typeof scan.healthScore === 'number' ? scan.healthScore : 100,
    scoreDelta: 0,
    diffHash: scan.diffHash || '',
    findings: mappedFindings,
    cweChecklist: buildCweChecklist(scan.findings || []),
    summary: `Vanguard-CI (${scan.mode}${scan.model ? `/${scan.model}` : ''}) completed: ${scan.severity} (${mappedFindings.length} finding(s), cacheHit=${Boolean(cacheHit || scan.cacheHit)})`
  };
}

module.exports = {
  runScan,
  getConfig,
  mapSeverity,
  buildCweChecklist
};
