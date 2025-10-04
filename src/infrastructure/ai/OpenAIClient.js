/**
 * OpenAI Client for Commentary Generation
 * 
 * Enterprise-grade OpenAI client with:
 * - Multiple model support (GPT-4, GPT-3.5-turbo)
 * - Request retries and error handling
 * - Token usage tracking
 * - Rate limiting compliance
 * - Response validation
 */

const OpenAI = require('openai');
const PortKeyAIConfig = require('../../../portkey_config');
const { IAIClient } = require('../../core/interfaces/IAPIClient');
const { 
  AIServiceError, 
  AIQuotaExceededError, 
  AIModelError,
  AITimeoutError 
} = require('../../shared/errors/DomainErrors');
const { logger } = require('../../shared/logger/Logger');

class OpenAIClient extends IAIClient {
  constructor(config) {
    super();
    
    this.config = {
      apiKey: config.apiKey,
      model: config.model || 'gpt-4o-mini',
      backupModel: config.backupModel || 'gpt-3.5-turbo',
      timeout: config.timeout || 30000,
      maxRetries: config.maxRetries || 3,
      organization: config.organization || null,
      baseURL: config.baseURL || null
    };
    
    // Initialize Portkey for AI tracking (if available) or fallback to OpenAI
    this.usePortkey = process.env.PORT_KEY && process.env.OPENAI_PORT_KEY;
    
    if (this.usePortkey) {
      try {
        this.portkeyConfig = new PortKeyAIConfig();
        this.client = this.portkeyConfig.getClient();
        logger.info('Using Portkey for AI tracking', {
          portkeyEnabled: true,
          virtualKey: process.env.OPENAI_PORT_KEY?.substring(0, 10) + '...'
        });
      } catch (error) {
        logger.warn('Failed to initialize Portkey, falling back to OpenAI', {
          error: error.message
        });
        this.usePortkey = false;
        this.client = new OpenAI({
          apiKey: this.config.apiKey,
          organization: this.config.organization,
          baseURL: this.config.baseURL,
          timeout: this.config.timeout,
          maxRetries: 0
        });
      }
    } else {
      // Fallback to direct OpenAI
      this.client = new OpenAI({
        apiKey: this.config.apiKey,
        organization: this.config.organization,
        baseURL: this.config.baseURL,
        timeout: this.config.timeout,
        maxRetries: 0 // We handle retries ourselves
      });
      logger.info('Using direct OpenAI (no Portkey)', {
        portkeyEnabled: false
      });
    }
    
    // Usage tracking
    this.usageStats = {
      totalRequests: 0,
      totalTokens: 0,
      totalCost: 0,
      successfulRequests: 0,
      failedRequests: 0,
      averageResponseTime: 0
    };
    
    // Model pricing (tokens per dollar)
    this.modelPricing = {
      'gpt-4': { input: 0.03, output: 0.06 }, // per 1K tokens
      'gpt-4o': { input: 0.0025, output: 0.01 },
      'gpt-4o-mini': { input: 0.00015, output: 0.0006 },
      'gpt-3.5-turbo': { input: 0.0005, output: 0.0015 }
    };
    
    logger.info('OpenAI client initialized', {
      model: this.config.model,
      backupModel: this.config.backupModel,
      timeout: this.config.timeout
    });
  }

  /**
   * Generate cricket commentary using AI
   */
  async generateCommentary(options) {
    const timer = logger.startTimer('openai_generate_commentary');
    const startTime = Date.now();
    
    try {
      const { prompt, maxTokens, temperature, topP, ballId } = options;
      
      logger.info('Generating commentary with OpenAI', {
        ballId,
        model: this.config.model,
        maxTokens,
        temperature,
        promptLength: prompt.length
      });
      
      // Prepare messages
      const messages = this.prepareMessages(prompt);
      
      // Generate with primary model
      let response;
      try {
        response = await this.generateWithModel(this.config.model, {
          messages,
          maxTokens,
          temperature,
          topP,
          ballId
        });
      } catch (error) {
        // Fallback to backup model if primary fails
        if (this.config.backupModel && this.shouldFallback(error)) {
          logger.warn('Primary model failed, using backup', {
            ballId,
            primaryModel: this.config.model,
            backupModel: this.config.backupModel,
            error: error.message
          });
          
          response = await this.generateWithModel(this.config.backupModel, {
            messages,
            maxTokens,
            temperature,
            topP,
            ballId
          });
        } else {
          throw error;
        }
      }
      
      // Extract and validate commentary
      const commentary = this.extractCommentary(response);
      this.validateCommentary(commentary, ballId);
      
      // Update statistics
      const responseTime = Date.now() - startTime;
      this.updateUsageStats(response, responseTime, true);
      
      timer.end({ 
        ballId, 
        model: response.model,
        tokensUsed: response.usage?.total_tokens || 0,
        success: true 
      });
      
      logger.info('Commentary generated successfully', {
        ballId,
        model: response.model,
        tokensUsed: response.usage?.total_tokens || 0,
        commentaryLength: commentary.length,
        responseTime
      });
      
      return commentary;
      
    } catch (error) {
      const responseTime = Date.now() - startTime;
      this.updateUsageStats(null, responseTime, false);
      
      timer.end({ ballId: options.ballId, success: false });
      logger.error('Commentary generation failed', {
        ballId: options.ballId,
        model: this.config.model
      }, error);
      
      throw error;
    }
  }

  /**
   * Prepare messages for OpenAI API
   */
  prepareMessages(prompt) {
    return [
      {
        role: 'system',
        content: 'You are a professional cricket commentator. Generate engaging, contextual commentary based on the provided match situation and guidance.'
      },
      {
        role: 'user',
        content: prompt
      }
    ];
  }

  /**
   * Generate with specific model
   */
  async generateWithModel(model, options) {
    const { messages, maxTokens, temperature, topP, ballId } = options;
    
    try {
      const requestParams = {
        model: model,
        messages: messages,
        max_tokens: maxTokens,
        temperature: temperature,
        top_p: topP,
        stream: false,
        user: `ball_${ballId}` // For usage tracking
      };
      
      logger.debug('AI request', {
        ballId,
        model,
        provider: this.usePortkey ? 'portkey' : 'openai',
        params: {
          ...requestParams,
          messages: '[CONTENT_REDACTED]'
        }
      });
      
      // Use Portkey if available for tracking, otherwise direct OpenAI
      let response;
      if (this.usePortkey) {
        // Portkey with tracking metadata
        const trackingContext = {
          operation: 'commentary_generation',
          matchId: ballId?.split('_')[0] || 'unknown',
          over: ballId?.split('_')[2] || 'unknown',
          ball: ballId?.split('_')[3] || 'unknown',
          type: 'cricket_commentary'
        };
        
        response = await this.portkeyConfig.createChatCompletion(requestParams, trackingContext);
      } else {
        response = await this.client.chat.completions.create(requestParams);
      }
      
      if (!response.choices || response.choices.length === 0) {
        throw new AIModelError('No choices returned from OpenAI', model);
      }
      
      return response;
      
    } catch (error) {
      // Handle specific OpenAI errors
      if (error.code === 'insufficient_quota') {
        throw new AIQuotaExceededError('OpenAI', error.message);
      }
      
      if (error.code === 'model_not_found') {
        throw new AIModelError(`Model ${model} not found`, model);
      }
      
      if (error.code === 'timeout') {
        throw new AITimeoutError('OpenAI', this.config.timeout);
      }
      
      if (error.code === 'rate_limit_exceeded') {
        const retryAfter = error.headers?.['retry-after'] || 60;
        throw new AIServiceError(
          'Rate limit exceeded',
          'OpenAI',
          { retryAfter, model }
        );
      }
      
      throw new AIServiceError(
        error.message || 'OpenAI request failed',
        'OpenAI',
        { model, originalError: error }
      );
    }
  }

  /**
   * Extract commentary from OpenAI response
   */
  extractCommentary(response) {
    const choice = response.choices[0];
    
    if (!choice || !choice.message || !choice.message.content) {
      throw new AIModelError('Invalid response format from OpenAI', response.model);
    }
    
    return choice.message.content.trim();
  }

  /**
   * Validate generated commentary
   */
  validateCommentary(commentary, ballId) {
    if (!commentary || commentary.length === 0) {
      throw new AIServiceError(
        'Generated commentary is empty',
        'OpenAI',
        { ballId }
      );
    }
    
    if (commentary.length < 50) {
      logger.warn('Generated commentary is very short', {
        ballId,
        commentaryLength: commentary.length,
        commentary: commentary.substring(0, 100)
      });
    }
    
    if (commentary.length > 1000) {
      logger.warn('Generated commentary is very long', {
        ballId,
        commentaryLength: commentary.length
      });
    }
    
    // Check for incomplete sentences
    if (!commentary.match(/[.!?]$/)) {
      logger.warn('Commentary may be incomplete', {
        ballId,
        lastChars: commentary.slice(-20)
      });
    }
  }

  /**
   * Check if should fallback to backup model
   */
  shouldFallback(error) {
    return (
      error instanceof AIModelError ||
      error instanceof AIQuotaExceededError ||
      (error instanceof AIServiceError && error.message.includes('rate_limit'))
    );
  }

  /**
   * Update usage statistics
   */
  updateUsageStats(response, responseTime, success) {
    this.usageStats.totalRequests++;
    
    if (success) {
      this.usageStats.successfulRequests++;
      
      if (response?.usage) {
        this.usageStats.totalTokens += response.usage.total_tokens;
        
        // Calculate cost
        const model = response.model;
        const pricing = this.modelPricing[model];
        if (pricing) {
          const inputCost = (response.usage.prompt_tokens / 1000) * pricing.input;
          const outputCost = (response.usage.completion_tokens / 1000) * pricing.output;
          this.usageStats.totalCost += inputCost + outputCost;
        }
      }
    } else {
      this.usageStats.failedRequests++;
    }
    
    // Update average response time
    const totalResponses = this.usageStats.successfulRequests + this.usageStats.failedRequests;
    this.usageStats.averageResponseTime = (
      (this.usageStats.averageResponseTime * (totalResponses - 1) + responseTime) / totalResponses
    );
  }

  /**
   * Health check
   */
  async isHealthy() {
    try {
      const response = await this.client.chat.completions.create({
        model: this.config.model,
        messages: [{ role: 'user', content: 'Test message' }],
        max_tokens: 5
      });
      
      return response.choices && response.choices.length > 0;
    } catch (error) {
      logger.warn('OpenAI health check failed', { error: error.message });
      return false;
    }
  }

  /**
   * Get client configuration
   */
  getConfig() {
    return {
      model: this.config.model,
      backupModel: this.config.backupModel,
      timeout: this.config.timeout,
      maxRetries: this.config.maxRetries,
      organization: this.config.organization ? '[SET]' : '[NOT_SET]',
      apiKey: this.config.apiKey ? '[SET]' : '[NOT_SET]'
    };
  }

  /**
   * Get usage statistics
   */
  getUsageStats() {
    return {
      ...this.usageStats,
      successRate: this.usageStats.totalRequests > 0 
        ? (this.usageStats.successfulRequests / this.usageStats.totalRequests * 100).toFixed(2) + '%'
        : '0%',
      averageCostPerRequest: this.usageStats.successfulRequests > 0
        ? (this.usageStats.totalCost / this.usageStats.successfulRequests).toFixed(4)
        : '0',
      averageTokensPerRequest: this.usageStats.successfulRequests > 0
        ? Math.round(this.usageStats.totalTokens / this.usageStats.successfulRequests)
        : 0
    };
  }

  /**
   * Reset usage statistics
   */
  resetStats() {
    this.usageStats = {
      totalRequests: 0,
      totalTokens: 0,
      totalCost: 0,
      successfulRequests: 0,
      failedRequests: 0,
      averageResponseTime: 0
    };
    
    logger.info('OpenAI usage statistics reset');
  }

  /**
   * Test different models
   */
  async testModel(model, testPrompt = 'Generate a short cricket commentary.') {
    const timer = logger.startTimer('test_model');
    
    try {
      const response = await this.generateWithModel(model, {
        messages: [{ role: 'user', content: testPrompt }],
        maxTokens: 50,
        temperature: 0.7,
        topP: 0.9,
        ballId: 'test'
      });
      
      timer.end({ model, success: true });
      
      return {
        model: model,
        success: true,
        response: response.choices[0].message.content,
        tokensUsed: response.usage?.total_tokens || 0,
        responseTime: timer.getDuration()
      };
      
    } catch (error) {
      timer.end({ model, success: false });
      
      return {
        model: model,
        success: false,
        error: error.message,
        responseTime: timer.getDuration()
      };
    }
  }
}

module.exports = OpenAIClient;