/**
 * Configuration Manager
 * 
 * Google-level configuration management with:
 * - Environment-based configuration
 * - Validation and type checking
 * - Secrets management
 * - Configuration hot-reloading
 * - Schema validation
 */

const fs = require('fs');
const path = require('path');
const { MissingConfigError, ConfigurationError, ValidationError } = require('../../shared/errors/DomainErrors');
const { logger } = require('../../shared/logger/Logger');

class ConfigManager {
  constructor(options = {}) {
    this.environment = options.environment || process.env.NODE_ENV || 'development';
    this.configDir = options.configDir || path.join(process.cwd(), 'config');
    this.secretsFile = options.secretsFile || '.env';
    this.schema = this.defineSchema();
    this.config = {};
    this.watchers = new Map();
    
    this.loadConfiguration();
  }

  /**
   * Define configuration schema with validation rules
   */
  defineSchema() {
    return {
      // API Configuration
      api: {
        entitysport: {
          token: { type: 'string', required: true, sensitive: true },
          baseUrl: { type: 'string', required: true, default: 'https://rest.entitysport.com/v2' },
          timeout: { type: 'number', default: 10000, min: 1000, max: 60000 },
          retryAttempts: { type: 'number', default: 3, min: 1, max: 10 },
          retryDelay: { type: 'number', default: 1000, min: 100, max: 10000 }
        },
        openai: {
          apiKey: { type: 'string', required: true, sensitive: true },
          model: { type: 'string', default: 'gpt-4' },
          maxTokens: { type: 'number', default: 350, min: 50, max: 2000 },
          temperature: { type: 'number', default: 0.9, min: 0, max: 2 },
          timeout: { type: 'number', default: 30000, min: 5000, max: 120000 }
        },
        portkey: {
          apiKey: { type: 'string', required: false, sensitive: true },
          baseUrl: { type: 'string', default: 'https://api.portkey.ai' },
          enabled: { type: 'boolean', default: false }
        },
        googleTTS: {
          keyFile: { type: 'string', required: false, sensitive: true },
          voice: {
            languageCode: { type: 'string', default: 'en-IN' },
            name: { type: 'string', default: 'en-IN-Wavenet-D' },
            speakingRate: { type: 'number', default: 1.0, min: 0.25, max: 4.0 }
          },
          timeout: { type: 'number', default: 30000, min: 5000, max: 120000 }
        }
      },

      // Match Configuration
      match: {
        id: { type: 'string', required: true },
        inningNumber: { type: 'number', default: 1, min: 1, max: 4 },
        pollInterval: { type: 'number', default: 5000, min: 1000, max: 30000 },
        competitionId: { type: 'string', required: false }
      },

      // Commentary Configuration
      commentary: {
        style: { 
          type: 'string', 
          default: 'harsha', 
          enum: ['harsha', 'greig', 'professional', 'casual'] 
        },
        targetDuration: { type: 'number', default: 30, min: 10, max: 60 },
        humorLevel: { type: 'number', default: 0.3, min: 0, max: 1 },
        contextDepth: { 
          type: 'string', 
          default: 'comprehensive', 
          enum: ['basic', 'moderate', 'comprehensive', 'premium'] 
        },
        includeStats: { type: 'boolean', default: true },
        includeHistory: { type: 'boolean', default: true },
        includePredictions: { type: 'boolean', default: false }
      },

      // Audio Configuration
      audio: {
        outputDir: { type: 'string', default: './output' },
        format: { type: 'string', default: 'mp3', enum: ['mp3', 'wav', 'ogg'] },
        quality: { type: 'string', default: 'high', enum: ['low', 'medium', 'high'] },
        enableCombining: { type: 'boolean', default: true },
        fadeIn: { type: 'number', default: 0.5, min: 0, max: 5 },
        fadeOut: { type: 'number', default: 0.5, min: 0, max: 5 }
      },

      // Cache Configuration
      cache: {
        enabled: { type: 'boolean', default: true },
        ttl: {
          matchInfo: { type: 'number', default: 300, min: 60, max: 3600 },
          playerData: { type: 'number', default: 1800, min: 300, max: 86400 },
          venueData: { type: 'number', default: 3600, min: 600, max: 86400 },
          commentary: { type: 'number', default: 30, min: 10, max: 300 }
        },
        maxSize: { type: 'number', default: 1000, min: 100, max: 10000 }
      },

      // Logging Configuration
      logging: {
        level: { 
          type: 'string', 
          default: 'info', 
          enum: ['error', 'warn', 'info', 'debug', 'trace'] 
        },
        enableConsole: { type: 'boolean', default: true },
        enableFile: { type: 'boolean', default: false },
        logDir: { type: 'string', default: './logs' },
        correlationId: { type: 'boolean', default: true }
      },

      // Feature Flags
      features: {
        enableAdvancedStats: { type: 'boolean', default: true },
        enableVenueContext: { type: 'boolean', default: true },
        enablePlayerHistory: { type: 'boolean', default: true },
        enableMPLIntegration: { type: 'boolean', default: false },
        enableRealTimeUpdates: { type: 'boolean', default: true },
        enableErrorRecovery: { type: 'boolean', default: true }
      },

      // Performance Configuration
      performance: {
        maxConcurrentRequests: { type: 'number', default: 10, min: 1, max: 50 },
        requestTimeout: { type: 'number', default: 30000, min: 5000, max: 120000 },
        circuitBreakerThreshold: { type: 'number', default: 5, min: 1, max: 20 },
        circuitBreakerTimeout: { type: 'number', default: 60000, min: 10000, max: 300000 }
      }
    };
  }

  /**
   * Load configuration from multiple sources
   */
  loadConfiguration() {
    try {
      logger.info('Loading configuration', { environment: this.environment });

      // 1. Load secrets first (loads .env file)
      this.loadSecrets();

      // 2. Load default configuration
      this.loadDefaults();

      // 3. Load environment-specific configuration
      this.loadEnvironmentConfig();

      // 4. Load environment variables (now they're available from .env)
      this.loadEnvironmentVariables();

      // 5. Validate configuration
      this.validateConfiguration();

      logger.info('Configuration loaded successfully', { 
        environment: this.environment,
        configKeys: Object.keys(this.config)
      });

    } catch (error) {
      logger.error('Failed to load configuration', {}, error);
      throw new ConfigurationError('Configuration loading failed', 'root', { cause: error });
    }
  }

  /**
   * Load default configuration from schema
   */
  loadDefaults() {
    this.config = this.extractDefaults(this.schema);
  }

  /**
   * Extract default values from schema
   */
  extractDefaults(schema, path = '') {
    const defaults = {};
    
    for (const [key, value] of Object.entries(schema)) {
      const currentPath = path ? `${path}.${key}` : key;
      
      if (value.type) {
        // Leaf node with type
        if (value.hasOwnProperty('default')) {
          defaults[key] = value.default;
        }
      } else {
        // Nested object
        defaults[key] = this.extractDefaults(value, currentPath);
      }
    }
    
    return defaults;
  }

  /**
   * Load environment-specific configuration file
   */
  loadEnvironmentConfig() {
    const configFile = path.join(this.configDir, `${this.environment}.json`);
    
    if (fs.existsSync(configFile)) {
      try {
        const envConfig = JSON.parse(fs.readFileSync(configFile, 'utf8'));
        this.config = this.mergeDeep(this.config, envConfig);
        logger.debug('Loaded environment configuration', { file: configFile });
      } catch (error) {
        logger.warn('Failed to load environment configuration', { file: configFile }, error);
      }
    }
  }

  /**
   * Load configuration from environment variables
   */
  loadEnvironmentVariables() {
    const envMapping = {
      // API Keys
      'ENTITYSPORT_TOKEN': 'api.entitysport.token',
      'OPENAI_API_KEY': 'api.openai.apiKey',
      'PORTKEY_API_KEY': 'api.portkey.apiKey',
      'GOOGLE_APPLICATION_CREDENTIALS': 'api.googleTTS.keyFile',
      
      // Match Configuration
      'MATCH_ID': { path: 'match.id', type: 'string' },
      'INNING_NUM': { path: 'match.inningNumber', type: 'number' },
      'COMPETITION_ID': 'match.competitionId',
      
      // Commentary Configuration
      'COMMENTATOR_STYLE': 'commentary.style',
      'HUMOR_LEVEL': 'commentary.humorLevel',
      
      // System Configuration
      'LOG_LEVEL': 'logging.level',
      'NODE_ENV': '_environment'
    };

    for (const [envVar, configPathOrObj] of Object.entries(envMapping)) {
      const value = process.env[envVar];
      if (value !== undefined) {
        if (configPathOrObj === '_environment') {
          this.environment = value;
        } else if (typeof configPathOrObj === 'string') {
          // Simple string path
          this.setNestedValue(this.config, configPathOrObj, this.parseValue(value));
        } else if (typeof configPathOrObj === 'object') {
          // Object with path and type
          const { path: configPath, type } = configPathOrObj;
          let parsedValue = value;
          
          switch (type) {
            case 'string':
              parsedValue = String(value);
              break;
            case 'number':
              parsedValue = parseFloat(value);
              break;
            case 'boolean':
              parsedValue = value === 'true';
              break;
            default:
              parsedValue = this.parseValue(value);
          }
          
          this.setNestedValue(this.config, configPath, parsedValue);
        }
      }
    }
  }

  /**
   * Load secrets from .env file
   */
  loadSecrets() {
    const secretsPath = path.join(process.cwd(), this.secretsFile);
    
    if (fs.existsSync(secretsPath)) {
      try {
        require('dotenv').config({ path: secretsPath });
        logger.debug('Loaded secrets file', { file: secretsPath });
      } catch (error) {
        logger.warn('Failed to load secrets file', { file: secretsPath }, error);
      }
    }
  }

  /**
   * Validate configuration against schema
   */
  validateConfiguration() {
    this.validateObject(this.config, this.schema, '');
  }

  /**
   * Validate object against schema
   */
  validateObject(obj, schema, path) {
    for (const [key, schemaValue] of Object.entries(schema)) {
      const currentPath = path ? `${path}.${key}` : key;
      const value = obj[key];

      if (schemaValue.type) {
        // Leaf node validation
        this.validateValue(value, schemaValue, currentPath);
      } else {
        // Nested object validation
        if (value && typeof value === 'object') {
          this.validateObject(value, schemaValue, currentPath);
        }
      }
    }
  }

  /**
   * Validate individual value
   */
  validateValue(value, schema, path) {
    // Required check
    if (schema.required && (value === undefined || value === null || value === '')) {
      throw new MissingConfigError(path);
    }

    if (value === undefined || value === null) {
      return; // Optional value not provided
    }

    // Type check
    if (!this.isCorrectType(value, schema.type)) {
      throw new ValidationError(
        `Configuration value at '${path}' must be of type ${schema.type}`,
        path,
        value
      );
    }

    // Enum check
    if (schema.enum && !schema.enum.includes(value)) {
      throw new ValidationError(
        `Configuration value at '${path}' must be one of: ${schema.enum.join(', ')}`,
        path,
        value
      );
    }

    // Range checks
    if (typeof value === 'number') {
      if (schema.min !== undefined && value < schema.min) {
        throw new ValidationError(
          `Configuration value at '${path}' must be at least ${schema.min}`,
          path,
          value
        );
      }
      if (schema.max !== undefined && value > schema.max) {
        throw new ValidationError(
          `Configuration value at '${path}' must be at most ${schema.max}`,
          path,
          value
        );
      }
    }
  }

  /**
   * Check if value is of correct type
   */
  isCorrectType(value, expectedType) {
    switch (expectedType) {
      case 'string':
        return typeof value === 'string';
      case 'number':
        return typeof value === 'number' && !isNaN(value);
      case 'boolean':
        return typeof value === 'boolean';
      case 'array':
        return Array.isArray(value);
      case 'object':
        return typeof value === 'object' && value !== null && !Array.isArray(value);
      default:
        return true;
    }
  }

  /**
   * Parse string value to appropriate type
   */
  parseValue(value) {
    if (value === 'true') return true;
    if (value === 'false') return false;
    if (!isNaN(value) && !isNaN(parseFloat(value))) return parseFloat(value);
    return value;
  }

  /**
   * Deep merge two objects
   */
  mergeDeep(target, source) {
    const result = { ...target };
    
    for (const key in source) {
      if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
        result[key] = this.mergeDeep(result[key] || {}, source[key]);
      } else {
        result[key] = source[key];
      }
    }
    
    return result;
  }

  /**
   * Set nested value using dot notation
   */
  setNestedValue(obj, path, value) {
    const keys = path.split('.');
    let current = obj;
    
    for (let i = 0; i < keys.length - 1; i++) {
      if (!current[keys[i]]) {
        current[keys[i]] = {};
      }
      current = current[keys[i]];
    }
    
    current[keys[keys.length - 1]] = value;
  }

  /**
   * Get configuration value
   */
  get(path, defaultValue = undefined) {
    const keys = path.split('.');
    let current = this.config;
    
    for (const key of keys) {
      if (current && typeof current === 'object' && key in current) {
        current = current[key];
      } else {
        return defaultValue;
      }
    }
    
    return current;
  }

  /**
   * Set configuration value (runtime)
   */
  set(path, value) {
    this.setNestedValue(this.config, path, value);
    
    // Validate the new value
    try {
      const pathParts = path.split('.');
      let schemaNode = this.schema;
      for (const part of pathParts) {
        if (schemaNode[part]) {
          schemaNode = schemaNode[part];
        } else {
          break;
        }
      }
      
      if (schemaNode.type) {
        this.validateValue(value, schemaNode, path);
      }
    } catch (error) {
      logger.warn('Runtime configuration change validation failed', { path, value }, error);
    }
    
    logger.debug('Configuration value updated', { path, value: this.isSensitive(path) ? '[REDACTED]' : value });
  }

  /**
   * Check if configuration path is sensitive
   */
  isSensitive(path) {
    const keys = path.split('.');
    let current = this.schema;
    
    for (const key of keys) {
      if (current && current[key]) {
        current = current[key];
      } else {
        return false;
      }
    }
    
    return current.sensitive === true;
  }

  /**
   * Get sanitized configuration (for logging)
   */
  getSanitized() {
    return this.sanitizeObject(this.config, this.schema, '');
  }

  /**
   * Sanitize object by hiding sensitive values
   */
  sanitizeObject(obj, schema, path) {
    if (!obj || typeof obj !== 'object') {
      return obj;
    }
    
    const sanitized = {};
    
    for (const [key, value] of Object.entries(obj)) {
      const currentPath = path ? `${path}.${key}` : key;
      const schemaValue = schema[key];
      
      if (schemaValue && schemaValue.sensitive) {
        sanitized[key] = '[REDACTED]';
      } else if (schemaValue && !schemaValue.type) {
        sanitized[key] = this.sanitizeObject(value, schemaValue, currentPath);
      } else {
        sanitized[key] = value;
      }
    }
    
    return sanitized;
  }

  /**
   * Reload configuration
   */
  reload() {
    logger.info('Reloading configuration');
    this.loadConfiguration();
  }

  /**
   * Watch configuration file for changes
   */
  watch(callback) {
    const configFile = path.join(this.configDir, `${this.environment}.json`);
    
    if (fs.existsSync(configFile)) {
      const watcher = fs.watchFile(configFile, (curr, prev) => {
        logger.info('Configuration file changed, reloading');
        try {
          this.reload();
          if (callback) callback(null, this.config);
        } catch (error) {
          logger.error('Failed to reload configuration', {}, error);
          if (callback) callback(error);
        }
      });
      
      this.watchers.set(configFile, watcher);
    }
  }

  /**
   * Stop watching configuration files
   */
  unwatch() {
    for (const [file, watcher] of this.watchers) {
      fs.unwatchFile(file);
      logger.debug('Stopped watching configuration file', { file });
    }
    this.watchers.clear();
  }

  /**
   * Get environment
   */
  getEnvironment() {
    return this.environment;
  }

  /**
   * Check if running in development
   */
  isDevelopment() {
    return this.environment === 'development';
  }

  /**
   * Check if running in production
   */
  isProduction() {
    return this.environment === 'production';
  }

  /**
   * Check if running in test
   */
  isTest() {
    return this.environment === 'test';
  }
}

// Create default instance
const defaultConfig = new ConfigManager();

module.exports = {
  ConfigManager,
  config: defaultConfig,
  createConfig: (options) => new ConfigManager(options)
};