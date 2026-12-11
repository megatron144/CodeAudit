const { Queue } = require('bullmq');
const redis = require('../config/redis');

const QUEUE_NAME = 'analysis-jobs';

const analysisQueue = new Queue(QUEUE_NAME, {
  connection: redis,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 1000,
    },
    removeOnComplete: {
      count: 100,
      age: 86400,
    },
    removeOnFail: {
      count: 50,
    }
  }
});

const enqueueAnalysis = async (jobPayload) => {
  if (redis.status !== 'ready') {
    throw new Error(`Redis not ready (status=${redis.status})`);
  }
  const job = await Promise.race([
    analysisQueue.add('run-audit', jobPayload, {
      jobId: jobPayload.analysisId.toString(),
    }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('BullMQ enqueue timed out')), 2000))
  ]);
  console.log(`[BullMQ] Enqueued analysis job ${job.id} for analysis ${jobPayload.analysisId}`);
  return job;
};

module.exports = {
  analysisQueue,
  enqueueAnalysis,
  QUEUE_NAME
};
