/**
 * Dependency Injection Container
 * 
 * Enterprise-grade DI container that manages service lifecycle,
 * dependency resolution, and configuration injection.
 */

const { logger } = require('../logger/Logger');
const { ContainerError } = require('../errors/DomainErrors');

class DIContainer {
  constructor() {
    this.services = new Map();
    this.singletons = new Map();
    this.factories = new Map();
    this.config = null;
    this.isInitialized = false;
    
    logger.info('DI Container created');
  }

  /**
   * Initialize container with configuration
   */
  initialize(config) {
    if (this.isInitialized) {
      throw new ContainerError('Container already initialized');
    }
    
    this.config = config;
    this.isInitialized = true;
    
    logger.info('DI Container initialized');
  }

  /**
   * Register a service with its dependencies
   */
  register(name, serviceClass, dependencies = [], options = {}) {
    if (!this.isInitialized) {
      throw new ContainerError('Container not initialized');
    }
    
    const registration = {
      serviceClass,
      dependencies,
      singleton: options.singleton !== false, // Default to singleton
      initialized: false,
      config: options.config || null
    };
    
    this.services.set(name, registration);
    
    logger.debug('Service registered', {
      name,
      dependencies: dependencies,
      singleton: registration.singleton
    });
    
    return this;
  }

  /**
   * Register a factory function
   */
  registerFactory(name, factory, dependencies = [], options = {}) {
    if (!this.isInitialized) {
      throw new ContainerError('Container not initialized');
    }
    
    const registration = {
      factory,
      dependencies,
      singleton: options.singleton !== false,
      initialized: false
    };
    
    this.factories.set(name, registration);
    
    logger.debug('Factory registered', {
      name,
      dependencies: dependencies,
      singleton: registration.singleton
    });
    
    return this;
  }

  /**
   * Register a singleton instance
   */
  registerInstance(name, instance) {
    if (!this.isInitialized) {
      throw new ContainerError('Container not initialized');
    }
    
    this.singletons.set(name, instance);
    
    logger.debug('Instance registered', { name });
    
    return this;
  }

  /**
   * Resolve a service by name
   */
  resolve(name) {
    if (!this.isInitialized) {
      throw new ContainerError('Container not initialized');
    }
    
    // Check singletons first
    if (this.singletons.has(name)) {
      return this.singletons.get(name);
    }
    
    // Check services
    if (this.services.has(name)) {
      return this.resolveService(name);
    }
    
    // Check factories
    if (this.factories.has(name)) {
      return this.resolveFactory(name);
    }
    
    throw new ContainerError(`Service '${name}' not found`);
  }

  /**
   * Resolve a service class
   */
  resolveService(name) {
    const registration = this.services.get(name);
    
    // Return singleton if already created
    if (registration.singleton && registration.initialized && this.singletons.has(name)) {
      return this.singletons.get(name);
    }
    
    try {
      // Resolve dependencies
      const dependencies = this.resolveDependencies(registration.dependencies);
      
      // Create service instance
      const ServiceClass = registration.serviceClass;
      const instance = new ServiceClass(dependencies);
      
      // Cache singleton
      if (registration.singleton) {
        this.singletons.set(name, instance);
        registration.initialized = true;
      }
      
      logger.debug('Service resolved', {
        name,
        singleton: registration.singleton,
        dependencyCount: registration.dependencies.length
      });
      
      return instance;
      
    } catch (error) {
      throw new ContainerError(
        `Failed to resolve service '${name}': ${error.message}`,
        { serviceName: name, cause: error }
      );
    }
  }

  /**
   * Resolve a factory
   */
  resolveFactory(name) {
    const registration = this.factories.get(name);
    
    // Return singleton if already created
    if (registration.singleton && registration.initialized && this.singletons.has(name)) {
      return this.singletons.get(name);
    }
    
    try {
      // Resolve dependencies
      const dependencies = this.resolveDependencies(registration.dependencies);
      
      // Call factory function
      const instance = registration.factory(dependencies);
      
      // Cache singleton
      if (registration.singleton) {
        this.singletons.set(name, instance);
        registration.initialized = true;
      }
      
      logger.debug('Factory resolved', {
        name,
        singleton: registration.singleton,
        dependencyCount: registration.dependencies.length
      });
      
      return instance;
      
    } catch (error) {
      throw new ContainerError(
        `Failed to resolve factory '${name}': ${error.message}`,
        { factoryName: name, cause: error }
      );
    }
  }

  /**
   * Resolve dependencies array
   */
  resolveDependencies(dependencies) {
    const resolved = {};
    
    for (const dependency of dependencies) {
      if (typeof dependency === 'string') {
        // Simple service name
        resolved[dependency] = this.resolve(dependency);
      } else if (typeof dependency === 'object') {
        // Service with alias
        const { name, as } = dependency;
        resolved[as || name] = this.resolve(name);
      } else {
        throw new ContainerError(`Invalid dependency format: ${dependency}`);
      }
    }
    
    // Always include config
    resolved.config = this.config;
    
    return resolved;
  }

  /**
   * Check if service is registered
   */
  has(name) {
    return this.services.has(name) || this.factories.has(name) || this.singletons.has(name);
  }

  /**
   * Get all registered service names
   */
  getRegisteredServices() {
    const services = Array.from(this.services.keys());
    const factories = Array.from(this.factories.keys());
    const instances = Array.from(this.singletons.keys());
    
    return {
      services,
      factories,
      instances,
      total: services.length + factories.length + instances.length
    };
  }

  /**
   * Validate all services can be resolved
   */
  validate() {
    const results = {
      valid: true,
      errors: [],
      warnings: [],
      services: {}
    };
    
    logger.info('Validating container services');
    
    // Check all services
    for (const [name] of this.services) {
      try {
        this.resolve(name);
        results.services[name] = { status: 'ok' };
      } catch (error) {
        results.valid = false;
        results.errors.push({ service: name, error: error.message });
        results.services[name] = { status: 'error', error: error.message };
      }
    }
    
    // Check all factories
    for (const [name] of this.factories) {
      try {
        this.resolve(name);
        results.services[name] = { status: 'ok' };
      } catch (error) {
        results.valid = false;
        results.errors.push({ factory: name, error: error.message });
        results.services[name] = { status: 'error', error: error.message };
      }
    }
    
    if (results.valid) {
      logger.info('Container validation successful', {
        servicesValidated: Object.keys(results.services).length
      });
    } else {
      logger.error('Container validation failed', {
        errors: results.errors.length,
        warnings: results.warnings.length
      });
    }
    
    return results;
  }

  /**
   * Get container statistics
   */
  getStats() {
    return {
      initialized: this.isInitialized,
      registered: {
        services: this.services.size,
        factories: this.factories.size,
        instances: this.singletons.size
      },
      singletons: {
        created: Array.from(this.services.values()).filter(s => s.initialized).length +
                 Array.from(this.factories.values()).filter(f => f.initialized).length
      }
    };
  }

  /**
   * Reset container (for testing)
   */
  reset() {
    this.services.clear();
    this.singletons.clear();
    this.factories.clear();
    this.config = null;
    this.isInitialized = false;
    
    logger.info('DI Container reset');
  }

  /**
   * Dispose container and cleanup resources
   */
  dispose() {
    logger.info('Disposing DI Container');
    
    // Call dispose on services that support it
    for (const [name, instance] of this.singletons) {
      if (instance && typeof instance.dispose === 'function') {
        try {
          instance.dispose();
          logger.debug('Service disposed', { name });
        } catch (error) {
          logger.warn('Error disposing service', { name, error: error.message });
        }
      }
    }
    
    this.reset();
  }
}

module.exports = DIContainer;