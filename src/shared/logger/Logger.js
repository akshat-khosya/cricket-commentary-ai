/**
 * Structured Logger with Google-level logging standards
 * 
 * Provides comprehensive logging with:
 * - Structured JSON output
 * - Correlation IDs for request tracing
 * - Performance metrics
 * - Error context capture
 * - Environment-based log levels
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class Logger {
  constructor(options = {}) {
    // Log levels (RFC 5424 compliant) - Define first!
    this.levels = {
      error: 0,
      warn: 1,
      info: 2,
      debug: 3,
      trace: 4
    };
    
    this.service = options.service || 'cricket-commentary';
    this.environment = options.environment || process.env.NODE_ENV || 'development';
    this.logLevel = this.parseLogLevel(options.logLevel || process.env.LOG_LEVEL || 'info');
    this.enableConsole = options.enableConsole !== false;
    this.enableFile = options.enableFile || false;
    this.logDir = options.logDir || './logs';
    this.correlationId = null;

    // Ensure log directory exists if file logging is enabled
    if (this.enableFile) {
      this.ensureLogDirectory();
    }
  }

  /**
   * Parse log level from string
   */
  parseLogLevel(level) {
    const normalizedLevel = level.toLowerCase();
    if (this.levels.hasOwnProperty(normalizedLevel)) {
      return this.levels[normalizedLevel];
    }
    return this.levels.info; // Default to info
  }

  /**
   * Ensure log directory exists
   */
  ensureLogDirectory() {
    try {
      if (!fs.existsSync(this.logDir)) {
        fs.mkdirSync(this.logDir, { recursive: true });
      }
    } catch (error) {
      console.error('Failed to create log directory:', error);
    }
  }

  /**
   * Set correlation ID for request tracing
   */
  setCorrelationId(id = null) {
    this.correlationId = id || crypto.randomUUID();
    return this.correlationId;
  }

  /**
   * Get current correlation ID
   */
  getCorrelationId() {
    return this.correlationId;
  }

  /**
   * Create structured log entry
   */
  createLogEntry(level, message, context = {}, error = null) {
    const timestamp = new Date().toISOString();
    const entry = {
      timestamp,
      level,
      service: this.service,
      environment: this.environment,
      message,
      correlationId: this.correlationId,
      ...context
    };

    // Add error details if provided
    if (error) {
      entry.error = {
        name: error.name,
        message: error.message,
        code: error.code || 'UNKNOWN',
        stack: error.stack,
        context: error.context || {}
      };

      // Add cause if it exists
      if (error.cause) {
        entry.error.cause = {
          name: error.cause.name,
          message: error.cause.message,
          stack: error.cause.stack
        };
      }
    }

    return entry;
  }

  /**
   * Write log entry to outputs
   */
  writeLog(entry) {
    const jsonLog = JSON.stringify(entry);

    // Console output
    if (this.enableConsole) {
      if (this.environment === 'development') {
        // Pretty print for development
        this.prettyPrintLog(entry);
      } else {
        // JSON for production
        console.log(jsonLog);
      }
    }

    // File output
    if (this.enableFile) {
      this.writeToFile(jsonLog, entry.level);
    }
  }

  /**
   * Pretty print log for development
   */
  prettyPrintLog(entry) {
    const colors = {
      error: '\x1b[31m',   // Red
      warn: '\x1b[33m',    // Yellow
      info: '\x1b[36m',    // Cyan
      debug: '\x1b[35m',   // Magenta
      trace: '\x1b[37m',   // White
      reset: '\x1b[0m'     // Reset
    };

    const color = colors[entry.level] || colors.info;
    const timestamp = entry.timestamp.substring(11, 23); // Extract time part
    
    let output = `${color}[${timestamp}] ${entry.level.toUpperCase()}: ${entry.message}${colors.reset}`;
    
    // Add correlation ID if present
    if (entry.correlationId) {
      output += ` (${entry.correlationId.substring(0, 8)})`;
    }

    // Add context if present
    const contextKeys = Object.keys(entry).filter(key => 
      !['timestamp', 'level', 'service', 'environment', 'message', 'correlationId', 'error'].includes(key)
    );
    
    if (contextKeys.length > 0) {
      const context = {};
      contextKeys.forEach(key => context[key] = entry[key]);
      output += `\n  Context: ${JSON.stringify(context, null, 2)}`;
    }

    // Add error details if present
    if (entry.error) {
      output += `\n  Error: ${entry.error.name}: ${entry.error.message}`;
      if (entry.error.code !== 'UNKNOWN') {
        output += ` (${entry.error.code})`;
      }
    }

    console.log(output);
  }

  /**
   * Write log to file
   */
  writeToFile(jsonLog, level) {
    try {
      const date = new Date().toISOString().split('T')[0];
      const filename = path.join(this.logDir, `${this.service}-${date}.log`);
      fs.appendFileSync(filename, jsonLog + '\n');

      // Also write errors to separate error log
      if (level === 'error') {
        const errorFilename = path.join(this.logDir, `${this.service}-errors-${date}.log`);
        fs.appendFileSync(errorFilename, jsonLog + '\n');
      }
    } catch (error) {
      console.error('Failed to write to log file:', error);
    }
  }

  /**
   * Check if log level should be written
   */
  shouldLog(level) {
    return this.levels[level] <= this.logLevel;
  }

  /**
   * Log methods
   */
  error(message, context = {}, error = null) {
    if (!this.shouldLog('error')) return;
    const entry = this.createLogEntry('error', message, context, error);
    this.writeLog(entry);
  }

  warn(message, context = {}) {
    if (!this.shouldLog('warn')) return;
    const entry = this.createLogEntry('warn', message, context);
    this.writeLog(entry);
  }

  info(message, context = {}) {
    if (!this.shouldLog('info')) return;
    const entry = this.createLogEntry('info', message, context);
    this.writeLog(entry);
  }

  debug(message, context = {}) {
    if (!this.shouldLog('debug')) return;
    const entry = this.createLogEntry('debug', message, context);
    this.writeLog(entry);
  }

  trace(message, context = {}) {
    if (!this.shouldLog('trace')) return;
    const entry = this.createLogEntry('trace', message, context);
    this.writeLog(entry);
  }

  /**
   * Performance logging
   */
  startTimer(operation) {
    const startTime = process.hrtime.bigint();
    return {
      end: (context = {}) => {
        const endTime = process.hrtime.bigint();
        const duration = Number(endTime - startTime) / 1000000; // Convert to milliseconds
        
        this.info(`Operation completed: ${operation}`, {
          operation,
          duration_ms: Math.round(duration * 100) / 100, // Round to 2 decimal places
          performance: true,
          ...context
        });
        
        return duration;
      }
    };
  }

  /**
   * API call logging
   */
  logAPICall(method, url, statusCode, duration, context = {}) {
    const level = statusCode >= 400 ? 'error' : 'info';
    const safeMethod = method || 'UNKNOWN';
    const safeUrl = url || 'unknown-url';
    
    this[level](`API ${safeMethod} ${safeUrl}`, {
      api: {
        method: safeMethod,
        url: safeUrl,
        statusCode: statusCode || 0,
        duration_ms: duration || 0
      },
      ...context
    });
  }

  /**
   * Commentary generation logging
   */
  logCommentaryGeneration(ballId, success, duration, context = {}) {
    const level = success ? 'info' : 'error';
    this[level](`Commentary generation ${success ? 'completed' : 'failed'} for ball ${ballId}`, {
      commentary: {
        ballId,
        success,
        duration_ms: duration
      },
      ...context
    });
  }

  /**
   * Audio processing logging
   */
  logAudioProcessing(operation, filename, success, duration, context = {}) {
    const level = success ? 'info' : 'error';
    this[level](`Audio ${operation} ${success ? 'completed' : 'failed'}: ${filename}`, {
      audio: {
        operation,
        filename,
        success,
        duration_ms: duration
      },
      ...context
    });
  }
}

// Create default logger instance
const defaultLogger = new Logger();

module.exports = {
  Logger,
  logger: defaultLogger,
  createLogger: (options) => new Logger(options)
};