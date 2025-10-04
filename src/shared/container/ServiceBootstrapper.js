/**
 * Service Bootstrapper
 * 
 * Configures and initializes all services in the application with proper
 * dependency injection. This is the main entry point for service setup.
 */

const DIContainer = require('./DIContainer');
const { config } = require('../../interface/config/ConfigManager');
const { logger } = require('../logger/Logger');

// Core Services
const ContextAggregationService = require('../../core/services/ContextAggregationService');
const CommentaryAwarenessManager = require('../../core/services/CommentaryAwarenessManager');
const CommentaryGenerationService = require('../../core/services/CommentaryGenerationService');
const CommentaryHistoryManager = require('../../core/services/CommentaryHistoryManager');

// Infrastructure Services
const EntitySportClient = require('../../infrastructure/api/EntitySportClient');
const OpenAIClient = require('../../infrastructure/ai/OpenAIClient');

// Application Services
const GenerateCommentaryUseCase = require('../../application/commentary/GenerateCommentaryUseCase');

// Cache implementation (simple in-memory for now)
class MemoryCache {
  constructor() {
    this.cache = new Map();
    this.timers = new Map();
  }

  async get(key) {
    const item = this.cache.get(key);
    if (!item) return null;
    
    if (Date.now() > item.expires) {
      this.delete(key);
      return null;
    }
    
    return item.value;
  }

  async set(key, value, ttl = 300) {
    const expires = Date.now() + (ttl * 1000);
    this.cache.set(key, { value, expires });
    
    // Set cleanup timer
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key));
    }
    
    const timer = setTimeout(() => {
      this.delete(key);
    }, ttl * 1000);
    
    this.timers.set(key, timer);
  }

  async delete(key) {
    this.cache.delete(key);
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key));
      this.timers.delete(key);
    }
    return true;
  }

  async clear() {
    this.cache.clear();
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }

  async exists(key) {
    return this.cache.has(key) && Date.now() <= this.cache.get(key).expires;
  }
}

class ServiceBootstrapper {
  constructor() {
    this.container = new DIContainer();
    this.isBootstrapped = false;
  }

  /**
   * Bootstrap all services
   */
  async bootstrap() {
    if (this.isBootstrapped) {
      return this.container;
    }
    
    const timer = logger.startTimer('service_bootstrap');
    
    try {
      logger.info('Starting service bootstrap');
      
      // Initialize container with configuration
      this.container.initialize(config);
      
      // Register infrastructure services
      this.registerInfrastructureServices();
      
      // Register core services
      this.registerCoreServices();
      
      // Register application services
      this.registerApplicationServices();
      
      // Validate container
      const validation = this.container.validate();
      if (!validation.valid) {
        throw new Error(`Container validation failed: ${validation.errors.map(e => e.error).join(', ')}`);
      }
      
      this.isBootstrapped = true;
      
      timer.end({ success: true });
      
      logger.info('Service bootstrap completed successfully', {
        servicesRegistered: this.container.getRegisteredServices().total
      });
      
      return this.container;
      
    } catch (error) {
      timer.end({ success: false });
      logger.error('Service bootstrap failed', {}, error);
      throw error;
    }
  }

  /**
   * Register infrastructure layer services
   */
  registerInfrastructureServices() {
    logger.debug('Registering infrastructure services');
    
    // Cache
    this.container.registerFactory('cache', () => new MemoryCache());
    
    // EntitySport API Client
    this.container.registerFactory('entitySportClient', (deps) => {
      const apiConfig = deps.config.get('api.entitysport');
      return new EntitySportClient(apiConfig, deps.cache);
    }, ['cache']);
    
    // OpenAI Client
    this.container.registerFactory('aiClient', (deps) => {
      const aiConfig = deps.config.get('api.openai');
      return new OpenAIClient(aiConfig);
    });
    
    logger.debug('Infrastructure services registered');
  }

  /**
   * Register core domain services
   */
  registerCoreServices() {
    logger.debug('Registering core services');
    
    // Commentary Awareness Manager
    this.container.register(
      'commentaryAwarenessManager',
      CommentaryAwarenessManager,
      [],
      { config: 'commentary.awareness' }
    );
    
    // Commentary History Manager
    this.container.register(
      'commentaryHistoryManager',
      CommentaryHistoryManager,
      [],
      { config: 'commentary.history' }
    );
    
    // Context Aggregation Service
    this.container.register(
      'contextAggregationService',
      ContextAggregationService,
      ['entitySportClient', 'cache']
    );
    
    // Commentary Generation Service
    this.container.register(
      'commentaryGenerationService',
      CommentaryGenerationService,
      ['contextAggregationService', 'commentaryAwarenessManager', 'commentaryHistoryManager', 'aiClient']
    );
    
    logger.debug('Core services registered');
  }

  /**
   * Register application layer services
   */
  registerApplicationServices() {
    logger.debug('Registering application services');
    
    // Generate Commentary Use Case
    this.container.register(
      'generateCommentaryUseCase',
      GenerateCommentaryUseCase,
      ['commentaryGenerationService'],
      { config: 'application.commentary' }
    );
    
    logger.debug('Application services registered');
  }

  /**
   * Get container instance
   */
  getContainer() {
    if (!this.isBootstrapped) {
      throw new Error('Services not bootstrapped. Call bootstrap() first.');
    }
    return this.container;
  }

  /**
   * Get specific service
   */
  getService(name) {
    return this.getContainer().resolve(name);
  }

  /**
   * Health check for all services
   */
  async healthCheck() {
    if (!this.isBootstrapped) {
      return { healthy: false, reason: 'Services not bootstrapped' };
    }
    
    const results = {
      healthy: true,
      services: {},
      timestamp: new Date().toISOString()
    };
    
    try {
      // Check EntitySport client
      const entitySportClient = this.getService('entitySportClient');
      results.services.entitySport = {
        healthy: await entitySportClient.isHealthy(),
        config: entitySportClient.getConfig()
      };
      
      // Check AI client
      const aiClient = this.getService('aiClient');
      results.services.ai = {
        healthy: await aiClient.isHealthy(),
        config: aiClient.getConfig()
      };
      
      // Check use case
      const useCase = this.getService('generateCommentaryUseCase');
      const useCaseHealth = await useCase.isHealthy();
      results.services.generateCommentary = useCaseHealth;
      
      // Overall health
      results.healthy = Object.values(results.services).every(s => 
        s.healthy || s.canContinue
      );
      
    } catch (error) {
      results.healthy = false;
      results.error = error.message;
    }
    
    return results;
  }

  /**
   * Get service statistics
   */
  getStats() {
    if (!this.isBootstrapped) {
      return { bootstrapped: false };
    }
    
    const stats = {
      bootstrapped: true,
      container: this.container.getStats(),
      services: {}
    };
    
    try {
      // Commentary generation service stats
      const commentaryService = this.getService('commentaryGenerationService');
      stats.services.commentary = commentaryService.getStats();
      
      // AI client stats
      const aiClient = this.getService('aiClient');
      stats.services.ai = aiClient.getUsageStats();
      
      // Use case stats
      const useCase = this.getService('generateCommentaryUseCase');
      stats.services.useCase = useCase.getStats();
      
    } catch (error) {
      stats.error = error.message;
    }
    
    return stats;
  }

  /**
   * Reset all services (for testing)
   */
  async reset() {
    if (this.container) {
      this.container.dispose();
    }
    this.container = new DIContainer();
    this.isBootstrapped = false;
    
    logger.info('Service bootstrapper reset');
  }

  /**
   * Shutdown and cleanup
   */
  async shutdown() {
    logger.info('Shutting down services');
    
    if (this.container) {
      this.container.dispose();
    }
    
    this.isBootstrapped = false;
    
    logger.info('Services shutdown complete');
  }

  /**
   * Test complete system
   */
  async test() {
    if (!this.isBootstrapped) {
      await this.bootstrap();
    }
    
    logger.info('Running system test');
    
    try {
      // Test use case
      const useCase = this.getService('generateCommentaryUseCase');
      const testResult = await useCase.test();
      
      // Test health check
      const healthResult = await this.healthCheck();
      
      // Get stats
      const stats = this.getStats();
      
      return {
        success: testResult.success && healthResult.healthy,
        useCase: testResult,
        health: healthResult,
        stats: stats,
        message: 'System test completed'
      };
      
    } catch (error) {
      logger.error('System test failed', {}, error);
      
      return {
        success: false,
        error: error.message,
        message: 'System test failed'
      };
    }
  }
}

// Export singleton instance
const serviceBootstrapper = new ServiceBootstrapper();

module.exports = {
  ServiceBootstrapper,
  bootstrap: () => serviceBootstrapper.bootstrap(),
  getContainer: () => serviceBootstrapper.getContainer(),
  getService: (name) => serviceBootstrapper.getService(name),
  healthCheck: () => serviceBootstrapper.healthCheck(),
  getStats: () => serviceBootstrapper.getStats(),
  test: () => serviceBootstrapper.test(),
  shutdown: () => serviceBootstrapper.shutdown(),
  reset: () => serviceBootstrapper.reset()
};