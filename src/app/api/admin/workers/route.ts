import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { adminForbiddenResponse, isAdminRequest } from '@/lib/adminAuth';
import { logger } from '@/lib/logger';
import { shouldDisableRedisClients } from '@/lib/redisConfig';

/**
 * Read-only BullMQ inspection for the standalone draft worker (`npm run worker:start`).
 * Avoids instantiating an in-process WorkerPool inside Next.js serverless handlers.
 */
async function readDraftQueueTelemetry() {
  if (shouldDisableRedisClients()) {
    return {
      stats: {
        queue: 'draftQueue',
        redisDisabled: true,
        workerCount: 0,
        jobCounts: null,
      },
      health: {
        healthy: false,
        reason: 'Redis clients disabled in this runtime',
        workerCount: 0,
      },
    };
  }

  const { draftQueue } = await import('@/server/queue/draftQueue');
  const [jobCounts, workers] = await Promise.all([
    draftQueue.getJobCounts('waiting', 'active', 'delayed', 'completed', 'failed'),
    draftQueue.getWorkers().catch(() => []),
  ]);

  const workerCount = Array.isArray(workers) ? workers.length : 0;
  return {
    stats: {
      queue: 'draftQueue',
      workerCount,
      jobCounts,
    },
    health: {
      healthy: workerCount > 0,
      workerCount,
      failedJobs: jobCounts.failed ?? 0,
    },
  };
}

export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) return adminForbiddenResponse(request);

  try {
    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action');
    const telemetry = await readDraftQueueTelemetry();

    switch (action) {
      case 'stats': {
        return NextResponse.json({
          success: true,
          data: telemetry.stats,
        });
      }

      case 'health': {
        return NextResponse.json({
          success: true,
          data: telemetry.health,
        });
      }

      default: {
        return NextResponse.json({
          success: true,
          data: telemetry,
        });
      }
    }
  } catch (error) {
    logger.error('Error in worker queue telemetry API:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}

/**
 * Workers are separate long-running processes (`npm run worker:start`). A web request cannot start,
 * stop or resize them: on serverless hosting the process freezes when the response is sent, so the
 * old actions reported success for workers that never ran.
 */
export function POST(request: NextRequest) {
  if (!isAdminRequest(request)) return adminForbiddenResponse(request);

  return NextResponse.json(
    {
      success: false,
      error:
        'Workers run as separate processes and cannot be started or stopped from this route. Use npm run worker:start on the worker host.',
    },
    { status: 501 }
  );
}
