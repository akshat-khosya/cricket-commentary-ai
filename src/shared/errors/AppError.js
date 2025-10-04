/**
 * Base Application Error Class
 * 
 * Provides structured error handling with error codes, context, and proper inheritance.
 * All application errors should extend this class for consistent error handling.
 */

class AppError extends Error {
  /**
   * @param {string} message - Error message
   * @param {string} code - Unique error code for identification
   * @param {number} statusCode - HTTP status code equivalent
   * @param {boolean} isOperational - Whether error is operational (expected) or programming bug
   * @param {Object} context - Additional context data
   * @param {Error} cause - Original error that caused this error
   */
  constructor(
    message,
    code = 'UNKNOWN_ERROR',
    statusCode = 500,
    isOperational = true,
    context = {},
    cause = null
  ) {
    super(message);
    
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.context = context;
    this.cause = cause;
    this.timestamp = new Date().toISOString();
    
    // Capture stack trace
    Error.captureStackTrace(this, this.constructor);
  }

  /**
   * Convert error to JSON for logging
   */
  toJSON() {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      statusCode: this.statusCode,
      isOperational: this.isOperational,
      context: this.context,
      timestamp: this.timestamp,
      stack: this.stack,
      cause: this.cause ? {
        name: this.cause.name,
        message: this.cause.message,
        stack: this.cause.stack
      } : null
    };
  }

  /**
   * Create a user-friendly error message
   */
  getUserMessage() {
    // Return sanitized message for end users
    switch (this.code) {
      case 'API_RATE_LIMIT':
        return 'Service is temporarily busy. Please try again in a moment.';
      case 'NETWORK_ERROR':
        return 'Connection problem. Please check your internet connection.';
      case 'INVALID_CONFIG':
        return 'Configuration error. Please check your settings.';
      default:
        return 'An unexpected error occurred. Please try again.';
    }
  }
}

module.exports = AppError;