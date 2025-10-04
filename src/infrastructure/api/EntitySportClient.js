/**
 * EntitySport API Client
 * 
 * Enterprise-grade API client with:
 * - Circuit breaker pattern
 * - Retry logic with exponential backoff
 * - Request/response caching
 * - Comprehensive error handling
 * - Performance monitoring
 * - Rate limiting compliance
 */

const axios = require('axios');
const { IEntitySportClient } = require('../../core/interfaces/IAPIClient');
const { 
  APIError, 
  APITimeoutError, 
  APIRateLimitError, 
  APIAuthenticationError,
  NetworkError 
} = require('../../shared/errors/DomainErrors');
const { logger } = require('../../shared/logger/Logger');

class EntitySportClient extends IEntitySportClient {
  constructor(config, cache = null) {
    super();
    
    this.config = {
      baseUrl: config.baseUrl || 'https://rest.entitysport.com/v2',
      token: config.token,
      timeout: config.timeout || 10000,
      retryAttempts: config.retryAttempts || 3,
      retryDelay: config.retryDelay || 1000,
      maxRetryDelay: config.maxRetryDelay || 10000,
      circuitBreakerThreshold: config.circuitBreakerThreshold || 5,
      circuitBreakerTimeout: config.circuitBreakerTimeout || 60000
    };
    
    this.cache = cache;
    this.circuitBreaker = this.createCircuitBreaker();
    this.requestQueue = [];
    this.isProcessingQueue = false;
    
    // Create axios instance
    this.client = axios.create({
      baseURL: this.config.baseUrl,
      timeout: this.config.timeout,
      headers: {
        'User-Agent': 'CricketCommentary/1.0',
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      }
    });
    
    this.setupInterceptors();
    
    logger.info('EntitySport client initialized', {
      baseUrl: this.config.baseUrl,
      timeout: this.config.timeout,
      circuitBreakerEnabled: true
    });
  }

  /**
   * Create circuit breaker for fault tolerance
   */
  createCircuitBreaker() {
    return {
      state: 'CLOSED', // CLOSED, OPEN, HALF_OPEN
      failureCount: 0,
      lastFailureTime: null,
      
      isOpen() {
        return this.state === 'OPEN' && 
               (Date.now() - this.lastFailureTime) < 60000; // 60 seconds default
      },
      
      recordSuccess() {
        this.failureCount = 0;
        this.state = 'CLOSED';
      },
      
      recordFailure() {
        this.failureCount++;
        this.lastFailureTime = Date.now();
        
        if (this.failureCount >= 5) { // Default threshold
          this.state = 'OPEN';
          logger.warn('Circuit breaker opened', {
            failureCount: this.failureCount,
            threshold: 5
          });
        }
      },
      
      canAttempt() {
        if (this.state === 'CLOSED') return true;
        if (this.state === 'OPEN') {
          if ((Date.now() - this.lastFailureTime) >= 60000) { // 60 seconds
            this.state = 'HALF_OPEN';
            return true;
          }
          return false;
        }
        return true; // HALF_OPEN
      }
    };
  }

  /**
   * Setup request/response interceptors
   */
  setupInterceptors() {
    // Request interceptor
    this.client.interceptors.request.use(
      (config) => {
        // Add correlation ID
        const correlationId = logger.getCorrelationId();
        if (correlationId) {
          config.headers['X-Correlation-ID'] = correlationId;
        }
        
        // Add token only if not already in URL
        if (!config.url.includes('token=')) {
          config.params = config.params || {};
          config.params.token = this.config.token;
        }
        
        logger.debug('API request', {
          method: config.method?.toUpperCase(),
          url: config.url,
          params: this.sanitizeParams(config.params || {})
        });
        
        return config;
      },
      (error) => {
        logger.error('Request interceptor error', {}, error);
        return Promise.reject(error);
      }
    );

    // Response interceptor
    this.client.interceptors.response.use(
      (response) => {
        const duration = Date.now() - response.config._startTime;
        
        logger.logAPICall(
          response.config.method?.toUpperCase(),
          response.config.url,
          response.status,
          duration,
          { responseSize: JSON.stringify(response.data).length }
        );
        
        this.circuitBreaker.recordSuccess();
        return response;
      },
      (error) => {
        const duration = error.config?._startTime ? Date.now() - error.config._startTime : 0;
        const status = error.response?.status || 0;
        
        logger.logAPICall(
          error.config?.method?.toUpperCase() || 'UNKNOWN',
          error.config?.url || 'unknown-url',
          status,
          duration,
          { error: error.message || 'Unknown error' }
        );
        
        this.circuitBreaker.recordFailure();
        return Promise.reject(this.handleError(error));
      }
    );
  }

  /**
   * Sanitize parameters for logging
   */
  sanitizeParams(params) {
    const sanitized = { ...params };
    if (sanitized.token) {
      sanitized.token = '[REDACTED]';
    }
    return sanitized;
  }

  /**
   * Handle API errors
   */
  handleError(error) {
    if (error.code === 'ECONNABORTED') {
      return new APITimeoutError(error.config?.url, this.config.timeout);
    }
    
    if (error.response) {
      const status = error.response.status;
      const endpoint = error.config?.url;
      
      switch (status) {
        case 401:
          return new APIAuthenticationError(endpoint, { responseData: error.response.data });
        case 429:
          const retryAfter = error.response.headers['retry-after'];
          return new APIRateLimitError(endpoint, retryAfter, { responseData: error.response.data });
        case 400:
        case 404:
          return new APIError(
            error.response.data?.message || error.response.data?.error || `HTTP ${status} error`,
            endpoint || 'unknown-endpoint',
            status,
            { responseData: error.response.data }
          );
        default:
          return new APIError(
            error.response.data?.message || error.response.data?.error || `API request failed with status ${status}`,
            endpoint || 'unknown-endpoint',
            status,
            { responseData: error.response.data }
          );
      }
    }
    
    if (error.request) {
      return new NetworkError(
        'No response received from server',
        error.config?.url,
        { originalError: error.message }
      );
    }
    
    return new APIError(
      error.message || 'Unknown API error',
      error.config?.url,
      500,
      { originalError: error }
    );
  }

  /**
   * Make request with retry logic and circuit breaker
   */
  async request(method, url, options = {}) {
    if (!this.circuitBreaker.canAttempt()) {
      throw new APIError(
        'Circuit breaker is open',
        url,
        503,
        { circuitBreakerState: this.circuitBreaker.state }
      );
    }

    const config = {
      method,
      url,
      _startTime: Date.now(),
      ...options
    };

    return this.retryRequest(config);
  }

  /**
   * Retry request with exponential backoff
   */
  async retryRequest(config, attempt = 1) {
    try {
      const response = await this.client.request(config);
      
      if (response.data.status !== 'ok') {
        throw new APIError(
          response.data.message || 'API returned non-OK status',
          config.url,
          200,
          { responseData: response.data }
        );
      }
      
      return response.data.response || response.data;
      
    } catch (error) {
      if (attempt >= this.config.retryAttempts) {
        throw error;
      }
      
      // Check if error is retryable
      if (!this.isRetryableError(error)) {
        throw error;
      }
      
      const delay = Math.min(
        this.config.retryDelay * Math.pow(2, attempt - 1),
        this.config.maxRetryDelay
      );
      
      logger.warn('Retrying API request', {
        attempt,
        maxAttempts: this.config.retryAttempts,
        delay,
        url: config.url,
        error: error.message
      });
      
      await this.sleep(delay);
      return this.retryRequest(config, attempt + 1);
    }
  }

  /**
   * Check if error is retryable
   */
  isRetryableError(error) {
    if (error instanceof APITimeoutError) return true;
    if (error instanceof NetworkError) return true;
    if (error instanceof APIRateLimitError) return true;
    if (error instanceof APIError && error.statusCode >= 500) return true;
    return false;
  }

  /**
   * Sleep for specified milliseconds
   */
  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get with caching
   */
  async get(url, options = {}) {
    const cacheKey = options.cacheKey || this.generateCacheKey('GET', url, options.params);
    const cacheTTL = options.cacheTTL || 300; // 5 minutes default
    
    // Try cache first
    if (this.cache && options.useCache !== false) {
      try {
        const cached = await this.cache.get(cacheKey);
        if (cached) {
          logger.debug('Cache hit', { cacheKey, url });
          return cached;
        }
      } catch (error) {
        logger.warn('Cache get failed', { cacheKey, error: error.message });
      }
    }
    
    // Make request
    const data = await this.request('GET', url, options);
    
    // Cache response
    if (this.cache && options.useCache !== false) {
      try {
        await this.cache.set(cacheKey, data, cacheTTL);
        logger.debug('Cached response', { cacheKey, ttl: cacheTTL });
      } catch (error) {
        logger.warn('Cache set failed', { cacheKey, error: error.message });
      }
    }
    
    return data;
  }

  /**
   * Generate cache key
   */
  generateCacheKey(method, url, params = {}) {
    const paramsString = Object.keys(params)
      .filter(key => key !== 'token') // Exclude sensitive data
      .sort()
      .map(key => `${key}=${params[key]}`)
      .join('&');
    
    return `entitysport:${method}:${url}:${paramsString}`;
  }

  /**
   * API Methods Implementation
   */

  async getMatchInfo(matchId) {
    const timer = logger.startTimer('entitysport_get_match_info');
    try {
      const data = await this.get(`/matches/${matchId}/info`, {
        cacheKey: `match_info:${matchId}`,
        cacheTTL: 300 // 5 minutes
      });
      timer.end({ matchId, success: true });
      return data;
    } catch (error) {
      timer.end({ matchId, success: false, error: error.message });
      throw error;
    }
  }

  async getMatchScorecard(matchId) {
    const timer = logger.startTimer('entitysport_get_match_scorecard');
    try {
      const data = await this.get(`/matches/${matchId}/scorecard`, {
        cacheKey: `match_scorecard:${matchId}`,
        cacheTTL: 30 // 30 seconds for live data
      });
      timer.end({ matchId, success: true });
      return data;
    } catch (error) {
      timer.end({ matchId, success: false, error: error.message });
      throw error;
    }
  }

  async getMatchLive(matchId) {
    const timer = logger.startTimer('entitysport_get_match_live');
    try {
      const data = await this.get(`/matches/${matchId}/live`, {
        cacheKey: `match_live:${matchId}`,
        cacheTTL: 10, // 10 seconds for real-time data
        useCache: false // Disable cache for live data
      });
      timer.end({ matchId, success: true });
      return data;
    } catch (error) {
      timer.end({ matchId, success: false, error: error.message });
      throw error;
    }
  }

  async getMatchCommentary(matchId, inningNumber) {
    const timer = logger.startTimer('entitysport_get_match_commentary');
    try {
      const data = await this.get(`/matches/${matchId}/innings/${inningNumber}/commentary`, {
        cacheKey: `match_commentary:${matchId}:${inningNumber}`,
        cacheTTL: 30 // 30 seconds
      });
      timer.end({ matchId, inningNumber, success: true });
      return data;
    } catch (error) {
      timer.end({ matchId, inningNumber, success: false, error: error.message });
      throw error;
    }
  }

  async getCompetitionStandings(competitionId) {
    const timer = logger.startTimer('entitysport_get_competition_standings');
    try {
      const data = await this.get(`/competitions/${competitionId}/standings`, {
        cacheKey: `competition_standings:${competitionId}`,
        cacheTTL: 1800 // 30 minutes
      });
      timer.end({ competitionId, success: true });
      return data;
    } catch (error) {
      timer.end({ competitionId, success: false, error: error.message });
      throw error;
    }
  }

  async getCompetitionStats(competitionId, statType) {
    const timer = logger.startTimer('entitysport_get_competition_stats');
    try {
      const data = await this.get(`/competitions/${competitionId}/stats/${statType}`, {
        cacheKey: `competition_stats:${competitionId}:${statType}`,
        cacheTTL: 3600 // 1 hour
      });
      timer.end({ competitionId, statType, success: true });
      return data;
    } catch (error) {
      timer.end({ competitionId, statType, success: false, error: error.message });
      throw error;
    }
  }

  async getVenueAdvance(matchId) {
    const timer = logger.startTimer('entitysport_get_venue_advance');
    try {
      // Note: This is v4 endpoint with complete URL format
      const v4BaseUrl = this.config.baseUrl.replace('/v2', '/v4');
      const fullUrl = `${v4BaseUrl}/matches/${matchId}/advance?token=${this.config.token}`;
      
      // Use direct axios call with complete URL to avoid double token addition
      const response = await axios.get(fullUrl, {
        timeout: this.config.timeout,
        headers: {
          'User-Agent': 'CricketCommentary/1.0',
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'X-Correlation-ID': logger.getCorrelationId()
        }
      });
      
      const data = response.data.status === 'ok' ? response.data.response : response.data;
      timer.end({ matchId, success: true });
      return data;
    } catch (error) {
      timer.end({ matchId, success: false, error: error.message });
      throw this.handleError(error);
    }
  }

  async getTeamVsTeam(team1Id, team2Id) {
    const timer = logger.startTimer('entitysport_get_team_vs_team');
    try {
      // Note: This is v4 endpoint with complete URL format
      const v4BaseUrl = this.config.baseUrl.replace('/v2', '/v4');
      const fullUrl = `${v4BaseUrl}/teams/${team1Id}/advance/${team2Id}?token=${this.config.token}`;
      
      // Use direct axios call with complete URL to avoid double token addition
      const response = await axios.get(fullUrl, {
        timeout: this.config.timeout,
        headers: {
          'User-Agent': 'CricketCommentary/1.0',
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'X-Correlation-ID': logger.getCorrelationId()
        }
      });
      
      const data = response.data.status === 'ok' ? response.data.response : response.data;
      timer.end({ team1Id, team2Id, success: true });
      return data;
    } catch (error) {
      timer.end({ team1Id, team2Id, success: false, error: error.message });
      throw this.handleError(error);
    }
  }

  async getMatchWagonWheel(matchId) {
    const timer = logger.startTimer('entitysport_get_wagon_wheel');
    try {
      const data = await this.get(`/matches/${matchId}/wagons`, {
        cacheKey: `wagon_wheel:${matchId}`,
        cacheTTL: 300 // 5 minutes
      });
      timer.end({ matchId, success: true });
      return data;
    } catch (error) {
      timer.end({ matchId, success: false, error: error.message });
      throw error;
    }
  }

  /**
   * Health check - Use a real endpoint instead of /health
   */
  async isHealthy() {
    try {
      // Use a real API endpoint to check health
      const matchId = process.env.MATCH_ID || '92552';
      await this.get(`/matches/${matchId}/info`, { 
        timeout: 5000,
        useCache: false 
      });
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get client configuration
   */
  getConfig() {
    return {
      baseUrl: this.config.baseUrl,
      timeout: this.config.timeout,
      retryAttempts: this.config.retryAttempts,
      circuitBreakerState: this.circuitBreaker.state,
      circuitBreakerFailures: this.circuitBreaker.failureCount
    };
  }

  /**
   * Get player information
   */
  async getPlayer(playerId) {
    const timer = logger.startTimer('entitysport_get_player');
    try {
      const data = await this.get(`/players/${playerId}`, {
        cacheKey: `player_info:${playerId}`,
        cacheTTL: 3600 // 1 hour
      });
      timer.end({ playerId, success: true });
      return data;
    } catch (error) {
      timer.end({ playerId, success: false, error: error.message });
      throw error;
    }
  }

  /**
   * Get player statistics
   */
  async getPlayerStats(playerId) {
    const timer = logger.startTimer('entitysport_get_player_stats');
    try {
      const data = await this.get(`/players/${playerId}/stats`, {
        cacheKey: `player_stats:${playerId}`,
        cacheTTL: 3600 // 1 hour
      });
      timer.end({ playerId, success: true });
      return data;
    } catch (error) {
      timer.end({ playerId, success: false, error: error.message });
      throw error;
    }
  }

  /**
   * Get player advanced statistics
   */
  async getPlayerAdvancedStats(playerId) {
    const timer = logger.startTimer('entitysport_get_player_advanced_stats');
    try {
      // Note: This is v4 endpoint with complete URL format
      const v4BaseUrl = this.config.baseUrl.replace('/v2', '/v4');
      const fullUrl = `${v4BaseUrl}/players/${playerId}/advancestats?token=${this.config.token}`;
      
      // Use direct axios call with complete URL to avoid double token addition
      const response = await axios.get(fullUrl, {
        timeout: this.config.timeout,
        headers: {
          'User-Agent': 'CricketCommentary/1.0',
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'X-Correlation-ID': logger.getCorrelationId()
        }
      });
      
      const data = response.data.status === 'ok' ? response.data.response : response.data;
      timer.end({ playerId, success: true });
      return data;
    } catch (error) {
      timer.end({ playerId, success: false, error: error.message });
      throw this.handleError(error);
    }
  }

  /**
   * Get ICC rankings
   */
  async getICCRankings() {
    const timer = logger.startTimer('entitysport_get_icc_rankings');
    try {
      const data = await this.get('/iccranks', {
        cacheKey: 'icc_rankings',
        cacheTTL: 7200 // 2 hours
      });
      timer.end({ success: true });
      return data;
    } catch (error) {
      timer.end({ success: false, error: error.message });
      throw error;
    }
  }

  /**
   * Get client statistics
   */
  getStats() {
    return {
      circuitBreaker: {
        state: this.circuitBreaker.state,
        failureCount: this.circuitBreaker.failureCount,
        lastFailureTime: this.circuitBreaker.lastFailureTime
      },
      config: this.getConfig()
    };
  }
}

module.exports = EntitySportClient;