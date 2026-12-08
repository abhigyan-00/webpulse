// WebPulse BullMQ Worker - Phase 4
// Tests BullMQ queue connection and job processing

const { Queue } = require('bullmq');

const prisma = new (require('../generated/prisma/client'))();

// Create BullMQ queue for scraping jobs
const scrapingQueue = new Queue('webpulse-scraping', {
  connection: {
    host: process.env.REDIS_HOST || 'localhost',
    port: process.env.REDIS_PORT || 6379,
  },
});

// Test connection and enqueue a test job
(async () => {
  try {
    // Wait for queue to be ready
    await scrapingQueue.waitUntilReady(5000);
    console.log('✅ BullMQ queue connected successfully');

    // Enqueue a test job
    const job = await scrapingQueue.add('test_job', { message: 'Phase 4 test' }, {
      attempts: 1,
      removeOnComplete: true,
      removeOnFail: false,
    });

    console.log(`✅ Test job enqueued: ${job.id}`);

    // Process the job
    const processed = await scrapingQueue.process(1, async (job) => {
      console.log(`[Worker] Processing job: ${job.id}`);
      console.log(`[Worker] Data: ${JSON.stringify(job.data)}`);
      return 'completed';
    });

    console.log(`✅ Queue processed: ${processed} jobs`);

    // Check queue status
    const completed = await scrapingQueue.countCompleted();
    const failed = await scrapingQueue.countFailed();
    console.log(`✅ Queue status: Completed=${completed}, Failed=${failed}`);

    process.exit(0);
  } catch (error) {
    console.error('❌ BullMQ error:', error.message);
    if (error.message.includes('ECONNREFUSED') || error.message.includes('connect ECONNREFUSED')) {
      console.log('💡 Redis is not running. Start Redis to use BullMQ.');
    }
    process.exit(1);
  }
})();
