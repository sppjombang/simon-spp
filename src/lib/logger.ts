import 'server-only';
import { NextResponse } from 'next/server';

export class DatabaseUnavailableError extends Error {
  readonly code = 'DB_UNAVAILABLE';

  constructor(message = 'Layanan database sedang tidak tersedia.', cause?: unknown) {
    super(message);
    this.name = 'DatabaseUnavailableError';
    if (cause !== undefined) {
      (this as { cause?: unknown }).cause = cause;
    }
  }
}

export class RequestValidationError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'RequestValidationError';
    this.status = status;
  }
}

export function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function serializeError(err: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    const out: Record<string, unknown> = {
      name: err.name,
      message: err.message,
    };
    const anyErr = err as Error & { code?: unknown; cause?: unknown };
    if (anyErr.code !== undefined) out.code = String(anyErr.code);
    if (anyErr.cause instanceof Error) {
      out.cause = { name: anyErr.cause.name, message: anyErr.cause.message };
    }
    return out;
  }
  return { message: String(err) };
}

function writeLog(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta?: Record<string, unknown>
): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(meta || {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function logInfo(event: string, meta?: Record<string, unknown>): void {
  writeLog('info', event, meta);
}

export function logWarn(event: string, meta?: Record<string, unknown>): void {
  writeLog('warn', event, meta);
}

export function logError(
  event: string,
  err: unknown,
  meta?: Record<string, unknown>
): void {
  writeLog('error', event, {
    ...(meta || {}),
    error: serializeError(err),
  });
}

/**
 * Mengembalikan respons error HTTP yang aman tanpa membocorkan detail SQL/stack/env ke klien,
 * sembari mencatat detail penuh ke structured server logs.
 */
export function safeApiError(
  err: unknown,
  options: {
    route: string;
    method?: string;
    requestId?: string;
    fallbackMessage: string;
    status?: number;
  }
): NextResponse {
  const requestId = options.requestId || createRequestId();

  if (err instanceof RequestValidationError) {
    logWarn('api.validation_error', {
      requestId,
      route: options.route,
      method: options.method,
      status: err.status,
      reason: err.message,
    });
    return NextResponse.json(
      { ok: false, message: err.message, requestId },
      { status: err.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (err instanceof DatabaseUnavailableError) {
    logError('api.database_unavailable', err, {
      requestId,
      route: options.route,
      method: options.method,
    });
    return NextResponse.json(
      {
        ok: false,
        message: 'Layanan database sedang tidak tersedia. Silakan coba beberapa saat lagi.',
        requestId,
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  logError('api.unhandled_error', err, {
    requestId,
    route: options.route,
    method: options.method,
  });

  return NextResponse.json(
    {
      ok: false,
      message: options.fallbackMessage,
      requestId,
    },
    { status: options.status ?? 500, headers: { 'Cache-Control': 'no-store' } }
  );
}
