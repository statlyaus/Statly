type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

interface LogContext {
  [key: string]: unknown;
}

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  context?: LogContext;
  sessionId?: string;
  userId?: string;
  requestId?: string;
  component?: string;
  action?: string;
  duration?: number;
  error?: {
    name: string;
    message: string;
    stack?: string;
  };
}

// Server only: send logged failures to Sentry so caught cron, outbox and route errors reach
// alerting. `typeof window` is compiled to a constant, so the browser bundle never loads this path.
// Sentry keeps its client on a global, so this sees the instance `instrumentation.ts` initialised and
// stays a no-op in processes that never initialise it. Free-form log context is not sent.
function forwardErrorToSentry(message: string, error: unknown): void {
  if (typeof window !== 'undefined') return;

  void import('@sentry/nextjs')
    .then((Sentry) => {
      if (!Sentry.isInitialized()) return;
      if (error instanceof Error) {
        Sentry.captureException(error, { extra: { logMessage: message } });
      } else {
        // Explicit fingerprint prevents distinct message-only logs from collapsing into one
        // `<anonymous>` issue grouped by this `.then(...)` callback frame.
        Sentry.captureMessage(message, { level: 'error', fingerprint: [message] });
      }
    })
    .catch(() => undefined);
}

function isPlainObject(value: unknown): value is LogContext {
  return (
    typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype
  );
}

class Logger {
  private isDevelopment = process.env.NODE_ENV === 'development';
  private isTest = process.env.NODE_ENV === 'test';
  private sessionId: string;
  private logBuffer: LogEntry[] = [];
  private maxBufferSize = 100;
  private envMinLevel: LogLevel | null = ((): LogLevel | null => {
    const raw = process.env.LOG_LEVEL?.toLowerCase();
    return raw && raw in LEVELS ? (raw as LogLevel) : null;
  })();

  constructor() {
    this.sessionId = this.generateSessionId();
  }

  private generateSessionId(): string {
    const random = crypto.getRandomValues(new Uint8Array(6));
    return `session_${Date.now()}_${Array.from(random, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  }

  private createLogEntry(
    level: LogLevel,
    message: string,
    context?: LogContext,
    error?: Error | unknown
  ): LogEntry {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      context,
      sessionId: this.sessionId,
    };

    if (error instanceof Error) {
      entry.error = {
        name: error.name,
        message: error.message,
        stack: error.stack,
      };
    }

    return entry;
  }

  private serializeEntry(entry: LogEntry): string {
    return JSON.stringify(entry);
  }

  private addToBuffer(entry: LogEntry): void {
    this.logBuffer.push(entry);

    // Keep buffer size manageable
    if (this.logBuffer.length > this.maxBufferSize) {
      this.logBuffer = this.logBuffer.slice(-this.maxBufferSize);
    }
  }

  private shouldLog(level: LogLevel): boolean {
    if (this.isTest) return false;

    // Determine minimum level: LOG_LEVEL override if provided, otherwise debug in dev, info in prod
    const envLevel = this.envMinLevel ? LEVELS[this.envMinLevel] : null;
    const defaultLevel = this.isDevelopment ? LEVELS.debug : LEVELS.info;
    const minLevel = envLevel ?? defaultLevel;
    return LEVELS[level] >= minLevel;
  }

  debug(message: string, context?: LogContext): void {
    if (this.shouldLog('debug')) {
      const entry = this.createLogEntry('debug', message, context);
      console.log(this.serializeEntry(entry));
      this.addToBuffer(entry);
    }
  }

  info(message: string, context?: LogContext): void {
    if (this.shouldLog('info')) {
      const entry = this.createLogEntry('info', message, context);
      console.info(this.serializeEntry(entry));
      this.addToBuffer(entry);
    }
  }

  warn(message: string, context?: LogContext): void {
    if (this.shouldLog('warn')) {
      const entry = this.createLogEntry('warn', message, context);
      console.warn(this.serializeEntry(entry));
      this.addToBuffer(entry);
    }
  }

  error(message: string, error?: Error | unknown, context?: LogContext): void {
    // Many callers pass their context object in the error slot. Keep it as the context, and report
    // its `error` field when that is an Error.
    if (context === undefined && isPlainObject(error)) {
      const { error: nested, ...rest } = error;
      if (nested instanceof Error) {
        context = rest;
        error = nested;
      } else {
        context = error;
        error = undefined;
      }
    }
    if (this.shouldLog('error')) {
      const entry = this.createLogEntry('error', message, context, error);
      console.error(this.serializeEntry(entry));
      this.addToBuffer(entry);
      forwardErrorToSentry(message, error);
    }
  }

  // Convenience methods for common patterns
  apiRequest(method: string, path: string, context?: LogContext): void {
    this.info(`API ${method} ${path}`, { ...context, component: 'api', action: 'request' });
  }

  apiError(method: string, path: string, error: Error | unknown, context?: LogContext): void {
    this.error(`API ${method} ${path} failed`, error, {
      ...context,
      component: 'api',
      action: 'error',
    });
  }

  performanceWarn(operation: string, duration: number, threshold = 1000): void {
    if (duration > threshold) {
      this.warn(`Slow operation detected: ${operation}`, {
        duration,
        threshold,
        component: 'performance',
        action: 'slow_operation',
      });
    }
  }

  // Component-specific logging
  componentMount(componentName: string, props?: Record<string, unknown>): void {
    this.debug(`Component mounted: ${componentName}`, {
      component: componentName,
      action: 'mount',
      props,
    });
  }

  componentUnmount(componentName: string): void {
    this.debug(`Component unmounted: ${componentName}`, {
      component: componentName,
      action: 'unmount',
    });
  }

  userAction(action: string, details?: LogContext): void {
    this.info(`User action: ${action}`, {
      ...details,
      component: 'user_interaction',
      action,
    });
  }

  // Database operations
  dbQuery(query: string, duration?: number, context?: LogContext): void {
    this.debug(`Database query executed`, {
      ...context,
      query,
      duration,
      component: 'database',
      action: 'query',
    });
  }

  dbError(query: string, error: Error | unknown, context?: LogContext): void {
    this.error(`Database query failed`, error, {
      ...context,
      query,
      component: 'database',
      action: 'error',
    });
  }

  // Authentication events
  authSuccess(userId: string, method: string): void {
    this.info(`Authentication successful`, {
      userId,
      method,
      component: 'auth',
      action: 'success',
    });
  }

  authFailure(reason: string, context?: LogContext): void {
    this.warn(`Authentication failed`, {
      ...context,
      reason,
      component: 'auth',
      action: 'failure',
    });
  }

  // Business logic events
  businessEvent(event: string, details?: LogContext): void {
    this.info(`Business event: ${event}`, {
      ...details,
      component: 'business',
      action: event,
    });
  }

  // Get logs for debugging
  getLogs(): LogEntry[] {
    return [...this.logBuffer];
  }

  // Clear logs
  clearLogs(): void {
    this.logBuffer = [];
  }
}

export const logger = new Logger();

// Development-only performance timer
export function withTiming<T>(operation: string, fn: () => T | Promise<T>): T | Promise<T> {
  if (process.env.NODE_ENV !== 'development') {
    return fn();
  }

  const start = performance.now();
  const result = fn();

  if (result instanceof Promise) {
    return result.finally(() => {
      const duration = performance.now() - start;
      logger.performanceWarn(operation, duration);
    });
  } else {
    const duration = performance.now() - start;
    logger.performanceWarn(operation, duration);
    return result;
  }
}
