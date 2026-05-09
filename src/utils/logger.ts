/**
 * 简单的日志工具
 */

type LogLevel = 'info' | 'warn' | 'error' | 'debug';

interface Logger {
  info(message: string, ...args: any[]): void;
  warn(message: string, ...args: any[]): void;
  error(message: string, ...args: any[]): void;
  debug(message: string, ...args: any[]): void;
}

const logLevel: LogLevel = (process.env.LOG_LEVEL as LogLevel) || 'info';

const logLevels: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

function shouldLog(level: LogLevel): boolean {
  return logLevels[level] >= logLevels[logLevel];
}

function formatMessage(level: string, message: string): string {
  const timestamp = new Date().toISOString();
  return `[${timestamp}] [${level.toUpperCase()}] ${message}`;
}

export const logger: Logger = {
  info(message, ...args) {
    if (shouldLog('info')) {
      console.log(formatMessage('info', message), ...args);
    }
  },
  warn(message, ...args) {
    if (shouldLog('warn')) {
      console.warn(formatMessage('warn', message), ...args);
    }
  },
  error(message, ...args) {
    if (shouldLog('error')) {
      console.error(formatMessage('error', message), ...args);
    }
  },
  debug(message, ...args) {
    if (shouldLog('debug')) {
      console.log(formatMessage('debug', message), ...args);
    }
  },
};

export default logger;
