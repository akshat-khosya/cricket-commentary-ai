/**
 * Domain-Specific Error Classes
 * 
 * Provides specific error types for different domains in the cricket commentary system.
 * Each error type includes appropriate error codes and context handling.
 */

const AppError = require('./AppError');

/**
 * API-related errors
 */
class APIError extends AppError {
  constructor(message, endpoint, statusCode = 500, context = {}) {
    super(
      message,
      'API_ERROR',
      statusCode,
      true,
      { endpoint, ...context }
    );
  }
}

class APITimeoutError extends AppError {
  constructor(endpoint, timeout, context = {}) {
    super(
      `API request to ${endpoint} timed out after ${timeout}ms`,
      'API_TIMEOUT',
      408,
      true,
      { endpoint, timeout, ...context }
    );
  }
}

class APIRateLimitError extends AppError {
  constructor(endpoint, retryAfter = null, context = {}) {
    super(
      `Rate limit exceeded for ${endpoint}`,
      'API_RATE_LIMIT',
      429,
      true,
      { endpoint, retryAfter, ...context }
    );
  }
}

class APIAuthenticationError extends AppError {
  constructor(endpoint, context = {}) {
    super(
      `Authentication failed for ${endpoint}`,
      'API_AUTH_ERROR',
      401,
      true,
      { endpoint, ...context }
    );
  }
}

/**
 * Configuration errors
 */
class ConfigurationError extends AppError {
  constructor(message, configKey, context = {}) {
    super(
      message,
      'INVALID_CONFIG',
      500,
      false, // Configuration errors are programming errors
      { configKey, ...context }
    );
  }
}

class MissingConfigError extends ConfigurationError {
  constructor(configKey, context = {}) {
    super(
      `Required configuration key '${configKey}' is missing`,
      configKey,
      { required: true, ...context }
    );
  }
}

/**
 * Commentary generation errors
 */
class CommentaryError extends AppError {
  constructor(message, ballId = null, context = {}) {
    super(
      message,
      'COMMENTARY_ERROR',
      500,
      true,
      { ballId, ...context }
    );
  }
}

class CommentaryTimeoutError extends CommentaryError {
  constructor(ballId, timeout, context = {}) {
    super(
      `Commentary generation timed out for ball ${ballId} after ${timeout}ms`,
      ballId,
      { timeout, ...context }
    );
  }
}

class ContextInsufficient extends CommentaryError {
  constructor(ballId, missingData, context = {}) {
    super(
      `Insufficient context for ball ${ballId}: missing ${missingData.join(', ')}`,
      ballId,
      { missingData, ...context }
    );
  }
}

/**
 * Audio processing errors
 */
class AudioError extends AppError {
  constructor(message, audioFile = null, context = {}) {
    super(
      message,
      'AUDIO_ERROR',
      500,
      true,
      { audioFile, ...context }
    );
  }
}

class TTSError extends AudioError {
  constructor(text, provider, context = {}) {
    super(
      `Text-to-speech conversion failed using ${provider}`,
      null,
      { text: text.substring(0, 100), provider, ...context }
    );
  }
}

class AudioFileError extends AudioError {
  constructor(filePath, operation, cause = null, context = {}) {
    super(
      `Audio file ${operation} failed: ${filePath}`,
      filePath,
      { operation, ...context },
      cause
    );
  }
}

/**
 * Match data errors
 */
class MatchDataError extends AppError {
  constructor(message, matchId = null, context = {}) {
    super(
      message,
      'MATCH_DATA_ERROR',
      500,
      true,
      { matchId, ...context }
    );
  }
}

class MatchNotFoundError extends MatchDataError {
  constructor(matchId, context = {}) {
    super(
      `Match ${matchId} not found`,
      matchId,
      { ...context }
    );
  }
}

class InvalidMatchStateError extends MatchDataError {
  constructor(matchId, currentState, expectedState, context = {}) {
    super(
      `Match ${matchId} is in state '${currentState}', expected '${expectedState}'`,
      matchId,
      { currentState, expectedState, ...context }
    );
  }
}

/**
 * Validation errors
 */
class ValidationError extends AppError {
  constructor(message, field = null, value = null, context = {}) {
    super(
      message,
      'VALIDATION_ERROR',
      400,
      true,
      { field, value, ...context }
    );
  }
}

class RequiredFieldError extends ValidationError {
  constructor(field, context = {}) {
    super(
      `Required field '${field}' is missing or empty`,
      field,
      null,
      { required: true, ...context }
    );
  }
}

class InvalidFormatError extends ValidationError {
  constructor(field, value, expectedFormat, context = {}) {
    super(
      `Field '${field}' has invalid format. Expected: ${expectedFormat}`,
      field,
      value,
      { expectedFormat, ...context }
    );
  }
}

/**
 * Network and connectivity errors
 */
class NetworkError extends AppError {
  constructor(message, url = null, context = {}) {
    super(
      message,
      'NETWORK_ERROR',
      500,
      true,
      { url, ...context }
    );
  }
}

class ConnectionError extends NetworkError {
  constructor(url, cause = null, context = {}) {
    super(
      `Failed to connect to ${url}`,
      url,
      { ...context },
      cause
    );
  }
}

/**
 * Container-related errors
 */
class ContainerError extends AppError {
  constructor(message, context = {}) {
    super(
      message,
      'CONTAINER_ERROR',
      500,
      false,
      context
    );
  }
}

class ServiceRegistrationError extends ContainerError {
  constructor(serviceName, reason, context = {}) {
    super(
      `Failed to register service '${serviceName}': ${reason}`,
      { serviceName, reason, ...context }
    );
  }
}

class ServiceResolutionError extends ContainerError {
  constructor(serviceName, reason, context = {}) {
    super(
      `Failed to resolve service '${serviceName}': ${reason}`,
      { serviceName, reason, ...context }
    );
  }
}

/**
 * Use case errors
 */
class UseCaseError extends AppError {
  constructor(message, useCase, context = {}) {
    super(
      message,
      'USE_CASE_ERROR',
      500,
      true,
      { useCase, ...context }
    );
  }
}

/**
 * AI Service errors
 */
class AIServiceError extends AppError {
  constructor(message, service, context = {}) {
    super(
      message,
      'AI_SERVICE_ERROR',
      500,
      true,
      { service, ...context }
    );
  }
}

class AIQuotaExceededError extends AIServiceError {
  constructor(service, message = 'AI service quota exceeded') {
    super(message, service, { errorType: 'quota_exceeded' });
  }
}

class AIModelError extends AIServiceError {
  constructor(message, model, context = {}) {
    super(message, 'AI', { model, errorType: 'model_error', ...context });
  }
}

class AITimeoutError extends AIServiceError {
  constructor(service, timeout) {
    super(`AI service timeout after ${timeout}ms`, service, { 
      timeout, 
      errorType: 'timeout' 
    });
  }
}

module.exports = {
  AppError,
  
  // API Errors
  APIError,
  APITimeoutError,
  APIRateLimitError,
  APIAuthenticationError,
  
  // Configuration Errors
  ConfigurationError,
  MissingConfigError,
  
  // Commentary Errors
  CommentaryError,
  CommentaryTimeoutError,
  ContextInsufficient,
  
  // Audio Errors
  AudioError,
  TTSError,
  AudioFileError,
  
  // Match Data Errors
  MatchDataError,
  MatchNotFoundError,
  InvalidMatchStateError,
  
  // Validation Errors
  ValidationError,
  RequiredFieldError,
  InvalidFormatError,
  
  // Network Errors
  NetworkError,
  ConnectionError,
  
  // Container Errors
  ContainerError,
  ServiceRegistrationError,
  ServiceResolutionError,
  
  // Use Case Errors
  UseCaseError,
  
  // AI Service Errors
  AIServiceError,
  AIQuotaExceededError,
  AIModelError,
  AITimeoutError
};