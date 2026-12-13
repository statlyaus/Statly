import type { NextRequest, NextResponse } from 'next/server';
import { adminForbiddenResponse, isAdminRequest } from '@/lib/adminAuth';
import { PRIVATE_NO_STORE_HEADERS, successResponse, errorResponse } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { draftQueue } from '@/server/queue/draftQueue';

interface QueueStats {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: number;
}

interface JobInfo {
  id: string;
  name: string;
  data: Record<string, unknown>;
  timestamp: number;
  processedOn?: number;
  finishedOn?: number;
  failedReason?: string;
  delay?: number;
  attemptsMade: number;
  progress?: number;
}

interface QueueHealth {
  isHealthy: boolean;
  issues: string[];
  recommendations: string[];
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!isAdminRequest(request)) return adminForbiddenResponse(request);

  try {
    const url = new URL(request.url);
    const action = url.searchParams.get('action');

    switch (action) {
      case 'stats':
        return await getQueueStats();
      case 'jobs':
        return await getJobsList(url.searchParams);
      case 'health':
        return await getQueueHealth();
      case 'metrics':
        return await getQueueMetrics();
      default:
        return await getQueueOverview();
    }
  } catch (error) {
    logger.error('Queue monitoring API error', {
      error: error instanceof Error ? error.message : String(error),
    });
    return errorResponse('Failed to fetch queue information', 500);
  }
}

const MAX_JOBS_LIMIT = 200;
const DEFAULT_JOBS_LIMIT = 50;
const MIN_FAILED_FOR_RATE_ALERT = 5;

async function readQueueStats(): Promise<{ stats: QueueStats; totalJobs: number }> {
  const counts = await draftQueue.getJobCounts(
    'waiting',
    'active',
    'completed',
    'failed',
    'delayed',
    'paused'
  );

  const stats: QueueStats = {
    waiting: counts.waiting ?? 0,
    active: counts.active ?? 0,
    completed: counts.completed ?? 0,
    failed: counts.failed ?? 0,
    delayed: counts.delayed ?? 0,
    paused: counts.paused ?? 0,
  };

  return {
    stats,
    totalJobs: Object.values(stats).reduce((sum, count) => sum + count, 0),
  };
}

async function readQueueHealth(existingStats?: QueueStats): Promise<{
  health: QueueHealth;
  counts: { waiting: number; active: number; failed: number; delayed: number };
}> {
  const [stats, activeJobs] = await Promise.all([
    existingStats ? Promise.resolve(existingStats) : readQueueStats().then((r) => r.stats),
    draftQueue.getActive(0, 199),
  ]);

  const health: QueueHealth = {
    isHealthy: true,
    issues: [],
    recommendations: [],
  };

  // Check for high failure rate only when enough failed jobs exist to avoid false alerts on idle queues
  const volume = stats.waiting + stats.active + stats.completed + stats.failed;
  const failureRate = volume > 0 ? (stats.failed / volume) * 100 : 0;

  if (stats.failed >= MIN_FAILED_FOR_RATE_ALERT && failureRate > 10) {
    health.isHealthy = false;
    health.issues.push(`High failure rate: ${failureRate.toFixed(1)}%`);
    health.recommendations.push('Review failed jobs and implement better error handling');
  }

  // Check for stuck jobs
  const now = Date.now();
  const stuckJobs = activeJobs.filter((job) => {
    const processedOn = job.processedOn ?? job.timestamp;
    return processedOn && now - processedOn > 5 * 60 * 1000;
  });

  if (stuckJobs.length > 0) {
    health.isHealthy = false;
    health.issues.push(`${stuckJobs.length} potentially stuck jobs detected`);
    health.recommendations.push('Review active jobs for stalled processing');
  }

  // Check for large backlog
  if (stats.waiting > 100) {
    health.issues.push(`Large job backlog: ${stats.waiting} waiting jobs`);
    health.recommendations.push(
      'Consider scaling up workers or reviewing job processing efficiency'
    );
  }

  // Check for too many delayed jobs
  if (stats.delayed > 50) {
    health.issues.push(`Many delayed jobs: ${stats.delayed} delayed jobs`);
    health.recommendations.push('Review job scheduling and delay patterns');
  }

  return {
    health,
    counts: {
      waiting: stats.waiting,
      active: stats.active,
      failed: stats.failed,
      delayed: stats.delayed,
    },
  };
}

async function getQueueStats() {
  try {
    const { stats, totalJobs } = await readQueueStats();

    return successResponse(
      {
        stats,
        totalJobs,
        timestamp: new Date().toISOString(),
      },
      200,
      undefined,
      PRIVATE_NO_STORE_HEADERS
    );
  } catch (error) {
    logger.error('Failed to get queue stats', {
      error: error instanceof Error ? error.message : String(error),
    });
    return errorResponse('Failed to get queue statistics', 500);
  }
}

async function getJobsList(searchParams: URLSearchParams) {
  try {
    const status = searchParams.get('status') || 'active';
    const rawLimit = Number(searchParams.get('limit'));
    const rawOffset = Number(searchParams.get('offset'));
    const limit =
      Number.isInteger(rawLimit) && rawLimit > 0
        ? Math.min(rawLimit, MAX_JOBS_LIMIT)
        : DEFAULT_JOBS_LIMIT;
    const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
    const end = offset + limit - 1;

    let jobs: unknown[] = [];

    switch (status) {
      case 'waiting':
        jobs = await draftQueue.getWaiting(offset, end);
        break;
      case 'active':
        jobs = await draftQueue.getActive(offset, end);
        break;
      case 'completed':
        jobs = await draftQueue.getCompleted(offset, end);
        break;
      case 'failed':
        jobs = await draftQueue.getFailed(offset, end);
        break;
      case 'delayed':
        jobs = await draftQueue.getDelayed(offset, end);
        break;
      default:
        return errorResponse('Invalid status parameter', 400);
    }

    const jobsInfo: JobInfo[] = jobs.map((job) => {
      // BullMQ Job interface type assertion
      const j = job as {
        id?: string;
        name?: string;
        data?: Record<string, unknown>;
        timestamp?: number;
        processedOn?: number;
        finishedOn?: number;
        failedReason?: string;
        delay?: number;
        attemptsMade?: number;
        progress?: number;
      };
      return {
        id: j.id || 'unknown',
        name: j.name || 'unknown',
        data: j.data || {},
        timestamp: j.timestamp || Date.now(),
        processedOn: j.processedOn,
        finishedOn: j.finishedOn,
        failedReason: j.failedReason,
        delay: j.delay,
        attemptsMade: j.attemptsMade || 0,
        progress: j.progress,
      };
    });

    return successResponse(
      {
        jobs: jobsInfo,
        status,
        count: jobsInfo.length,
        limit,
        offset,
        timestamp: new Date().toISOString(),
      },
      200,
      undefined,
      PRIVATE_NO_STORE_HEADERS
    );
  } catch (error) {
    logger.error('Failed to get jobs list', {
      error: error instanceof Error ? error.message : String(error),
    });
    return errorResponse('Failed to get jobs list', 500);
  }
}

async function getQueueHealth() {
  try {
    const { health, counts } = await readQueueHealth();

    return successResponse(
      {
        health,
        counts,
        timestamp: new Date().toISOString(),
      },
      200,
      undefined,
      PRIVATE_NO_STORE_HEADERS
    );
  } catch (error) {
    logger.error('Failed to get queue health', {
      error: error instanceof Error ? error.message : String(error),
    });
    return errorResponse('Failed to get queue health', 500);
  }
}

async function getQueueMetrics() {
  try {
    // Get job counts by hour for the last 24 hours
    const completed = await draftQueue.getCompleted(0, 1000);
    const failed = await draftQueue.getFailed(0, 1000);

    const hourlyMetrics = new Map<string, { completed: number; failed: number }>();
    const now = Date.now();
    const twentyFourHoursAgo = now - 24 * 60 * 60 * 1000;

    // Initialize last 24 hourly buckets (YYYY-MM-DDTHH)
    for (let i = 0; i < 24; i++) {
      const hourStart = new Date(now - i * 60 * 60 * 1000);
      const hourKey = hourStart.toISOString().substring(0, 13); // YYYY-MM-DDTHH
      hourlyMetrics.set(hourKey, { completed: 0, failed: 0 });
    }

    // Count completed jobs by hour
    completed
      .filter((job) => job.finishedOn && job.finishedOn > twentyFourHoursAgo)
      .forEach((job) => {
        const hourKey = new Date(job.finishedOn!).toISOString().substring(0, 13);
        const metrics = hourlyMetrics.get(hourKey);
        if (metrics) {
          metrics.completed++;
        }
      });

    // Count failed jobs by hour
    failed
      .filter((job) => job.finishedOn && job.finishedOn > twentyFourHoursAgo)
      .forEach((job) => {
        const hourKey = new Date(job.finishedOn!).toISOString().substring(0, 13);
        const metrics = hourlyMetrics.get(hourKey);
        if (metrics) {
          metrics.failed++;
        }
      });

    // Calculate processing times
    const recentCompleted = completed
      .filter((job) => job.finishedOn && job.processedOn)
      .slice(0, 100); // Last 100 completed jobs

    const processingTimes = recentCompleted.map((job) => job.finishedOn! - job.processedOn!);

    const avgProcessingTime =
      processingTimes.length > 0
        ? processingTimes.reduce((sum, time) => sum + time, 0) / processingTimes.length
        : 0;

    return successResponse(
      {
        hourlyMetrics: Array.from(hourlyMetrics.entries()).map(([hour, metrics]) => ({
          hour,
          ...metrics,
        })),
        processingMetrics: {
          averageProcessingTime: avgProcessingTime,
          minProcessingTime: processingTimes.length > 0 ? Math.min(...processingTimes) : 0,
          maxProcessingTime: processingTimes.length > 0 ? Math.max(...processingTimes) : 0,
          sampleSize: processingTimes.length,
        },
        timestamp: new Date().toISOString(),
      },
      200,
      undefined,
      PRIVATE_NO_STORE_HEADERS
    );
  } catch (error) {
    logger.error('Failed to get queue metrics', {
      error: error instanceof Error ? error.message : String(error),
    });
    return errorResponse('Failed to get queue metrics', 500);
  }
}

async function getQueueOverview() {
  try {
    const { stats, totalJobs } = await readQueueStats();
    const { health } = await readQueueHealth(stats);

    return successResponse(
      {
        overview: {
          queueName: 'draftQueue',
          isHealthy: health.isHealthy,
          totalJobs,
          activeJobs: stats.active,
          waitingJobs: stats.waiting,
          failedJobs: stats.failed,
          issues: health.issues,
        },
        lastUpdated: new Date().toISOString(),
      },
      200,
      undefined,
      PRIVATE_NO_STORE_HEADERS
    );
  } catch (error) {
    logger.error('Failed to get queue overview', {
      error: error instanceof Error ? error.message : String(error),
    });
    return errorResponse('Failed to get queue overview', 500);
  }
}

// POST endpoint for queue management actions
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!isAdminRequest(request)) return adminForbiddenResponse(request);

  try {
    const body = await request.json();
    const { action, jobId, data } = body;

    switch (action) {
      case 'pause':
        await draftQueue.pause();
        logger.info('Draft queue paused');
        return successResponse({ message: 'Queue paused successfully' });

      case 'resume':
        await draftQueue.resume();
        logger.info('Draft queue resumed');
        return successResponse({ message: 'Queue resumed successfully' });

      case 'retry-job': {
        if (!jobId) {
          return errorResponse('Job ID is required for retry', 400);
        }
        const job = await draftQueue.getJob(jobId);
        if (!job) {
          return errorResponse('Job not found', 404);
        }
        await job.retry();
        logger.info('Job retried', { jobId });
        return successResponse({ message: 'Job retried successfully' });
      }

      case 'remove-job':
        if (!jobId) {
          return errorResponse('Job ID is required for removal', 400);
        }
        await draftQueue.remove(jobId);
        logger.info('Job removed', { jobId });
        return successResponse({ message: 'Job removed successfully' });

      case 'clean': {
        const olderThan = data?.olderThan || 24 * 60 * 60 * 1000; // 24 hours
        const limit = data?.limit || 100;
        await draftQueue.clean(olderThan, limit);
        logger.info('Queue cleaned', { olderThan, limit });
        return successResponse({ message: 'Queue cleaned successfully' });
      }

      default:
        return errorResponse('Invalid action', 400);
    }
  } catch (error) {
    logger.error('Queue management action failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return errorResponse('Queue management action failed', 500);
  }
}
