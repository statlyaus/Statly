import type { NextRequest } from 'next/server';
import { logger } from './logger';

export interface RequestTrace {
  traceId: string;
  method: string;
  url: string;
  userAgent?: string;
  ip?: string;
  startTime: number;
  endTime?: number;
  duration?: number;
  statusCode?: number;
  userId?: string;
  error?: string;
  metadata?: Record<string, unknown>;
}

// Generate a unique trace ID
function generateTraceId(): string {
  return `trace_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

// Get client IP from request
function getClientIP(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  return forwarded ? forwarded.split(',')[0].trim() : 'unknown';
}

/**
 * Request tracer for API routes
 */
export class RequestTracer {
  private trace: RequestTrace;

  constructor(req: NextRequest, metadata?: Record<string, unknown>) {
    this.trace = {
      traceId: generateTraceId(),
      method: req.method,
      url: req.url,
      userAgent: req.headers.get('user-agent') || undefined,
      ip: getClientIP(req),
      startTime: Date.now(),
      metadata,
    };

    // Log request start
    logger.info('Request started', {
      traceId: this.trace.traceId,
      method: this.trace.method,
      url: this.trace.url,
      ip: this.trace.ip,
      userAgent: this.trace.userAgent,
      ...metadata,
    });
  }

  /**
   * Add metadata to the trace
   */
  addMetadata(metadata: Record<string, unknown>): void {
    this.trace.metadata = { ...this.trace.metadata, ...metadata };
  }

  /**
   * Set user ID for the trace
   */
  setUserId(userId: string): void {
    this.trace.userId = userId;
  }

  /**
   * Complete the trace with success
   */
  complete(statusCode: number, additionalMetadata?: Record<string, unknown>): void {
    this.trace.endTime = Date.now();
    this.trace.duration = this.trace.endTime - this.trace.startTime;
    this.trace.statusCode = statusCode;

    if (additionalMetadata) {
      this.addMetadata(additionalMetadata);
    }

    logger.info('Request completed', {
      traceId: this.trace.traceId,
      method: this.trace.method,
      url: this.trace.url,
      statusCode: this.trace.statusCode,
      duration: this.trace.duration,
      userId: this.trace.userId,
      ...this.trace.metadata,
    });
  }

  /**
   * Complete the trace with error
   */
  error(
    error: Error | string,
    statusCode: number = 500,
    additionalMetadata?: Record<string, unknown>
  ): void {
    this.trace.endTime = Date.now();
    this.trace.duration = this.trace.endTime - this.trace.startTime;
    this.trace.statusCode = statusCode;
    this.trace.error = error instanceof Error ? error.message : error;

    if (additionalMetadata) {
      this.addMetadata(additionalMetadata);
    }

    logger.error('Request failed', error instanceof Error ? error : new Error(error), {
      traceId: this.trace.traceId,
      method: this.trace.method,
      url: this.trace.url,
      statusCode: this.trace.statusCode,
      duration: this.trace.duration,
      userId: this.trace.userId,
      ...this.trace.metadata,
    });
  }

  /**
   * Get the current trace data
   */
  getTrace(): RequestTrace {
    return { ...this.trace };
  }

  /**
   * Get the trace ID for correlation
   */
  getTraceId(): string {
    return this.trace.traceId;
  }

  /**
   * Add trace ID to response headers
   */
  getTraceHeaders(): Record<string, string> {
    return {
      'X-Trace-Id': this.trace.traceId,
    };
  }
}

/**
 * Middleware to automatically trace requests
 */
export function withRequestTracing(
  req: NextRequest,
  metadata?: Record<string, unknown>
): RequestTracer {
  return new RequestTracer(req, metadata);
}
