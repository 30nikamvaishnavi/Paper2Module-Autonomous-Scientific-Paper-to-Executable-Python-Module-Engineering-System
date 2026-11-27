import crypto from 'crypto';

export interface LogContext {
  correlationId?: string;
  workflowId?: string;
  stage?: string;
  agent?: string;
}

export function generateCorrelationId(): string {
  return `cor_${crypto.randomBytes(6).toString('hex')}`;
}

export function logEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  message: string,
  context: LogContext = {},
  extra: Record<string, unknown> = {}
): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    event,
    message,
    ...context,
    ...extra,
  };
  if (level === 'error') {
    console.error(JSON.stringify(entry));
  } else if (level === 'warn') {
    console.warn(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}
