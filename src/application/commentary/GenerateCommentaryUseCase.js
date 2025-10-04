/**
 * Generate Commentary Use Case
 * 
 * Application layer orchestrator that coordinates the complete commentary generation workflow.
 * This is the main entry point for generating premium cricket commentary with comprehensive context.
 */

const { logger } = require('../../shared/logger/Logger');
const { ValidationError, UseCaseError } = require('../../shared/errors/DomainErrors');
const Ball = require('../../core/entities/Ball');

class GenerateCommentaryUseCase {
  constructor(dependencies) {
    this.commentaryGenerationService = dependencies.commentaryGenerationService;
    this.audioService = dependencies.audioService; // Optional for TTS
    this.config = dependencies.config;
    
    this.settings = {
      enableAudio: this.config.get('commentary.enableAudio') || false,
      audioFormat: this.config.get('audio.format') || 'mp3',
      audioQuality: this.config.get('audio.quality') || 'high',
      validateInput: this.config.get('commentary.validateInput') !== false,
      cacheResults: this.config.get('commentary.cacheResults') !== false
    };
    
    logger.info('Generate Commentary Use Case initialized', {
      enableAudio: this.settings.enableAudio,
      validateInput: this.settings.validateInput
    });
  }

  /**
   * Execute complete commentary generation workflow
   */
  async execute(request) {
    const timer = logger.startTimer('generate_commentary_use_case');
    const correlationId = logger.setCorrelationId();
    
    try {
      logger.info('Starting commentary generation workflow', {
        ballId: request.ballData?.ballId,
        matchId: request.matchContext?.matchId,
        includeAudio: request.includeAudio || false,
        correlationId
      });

      // Step 1: Validate and transform input
      const { ball, matchContext, options } = await this.validateAndTransformInput(request);
      
      // Step 2: Generate commentary
      const commentaryResult = await this.generateCommentary(ball, matchContext, options);
      
      // Step 3: Generate audio if requested
      let audioResult = null;
      if (options.includeAudio && this.settings.enableAudio && this.audioService) {
        audioResult = await this.generateAudio(commentaryResult, options);
      }
      
      // Step 4: Build comprehensive response
      const response = this.buildResponse(commentaryResult, audioResult, options);
      
      timer.end({ 
        ballId: ball.ballId,
        matchId: matchContext.matchId,
        commentaryLength: commentaryResult.commentary.length,
        audioGenerated: !!audioResult,
        success: true 
      });
      
      logger.info('Commentary generation workflow completed', {
        ballId: ball.ballId,
        wordCount: commentaryResult.wordCount,
        estimatedDuration: commentaryResult.estimatedDuration,
        contextQuality: commentaryResult.contextQuality,
        audioGenerated: !!audioResult
      });
      
      return response;
      
    } catch (error) {
      timer.end({ 
        ballId: request.ballData?.ballId,
        matchId: request.matchContext?.matchId,
        success: false 
      });
      
      logger.error('Commentary generation workflow failed', {
        ballId: request.ballData?.ballId,
        matchId: request.matchContext?.matchId,
        correlationId
      }, error);
      
      throw new UseCaseError(
        'Commentary generation workflow failed',
        'GenerateCommentaryUseCase',
        { 
          ballId: request.ballData?.ballId,
          matchId: request.matchContext?.matchId,
          originalError: error.message 
        }
      );
    }
  }

  /**
   * Validate and transform input data
   */
  async validateAndTransformInput(request) {
    if (this.settings.validateInput) {
      this.validateRequest(request);
    }
    
    // Transform ball data to Ball entity
    const ball = Ball.fromAPIResponse(request.ballData);
    
    // Validate match context
    const matchContext = this.validateMatchContext(request.matchContext);
    
    // Process options
    const options = {
      includeAudio: request.includeAudio || false,
      audioVoice: request.audioVoice || null,
      audioSpeed: request.audioSpeed || 1.0,
      priority: request.priority || 'normal',
      customInstructions: request.customInstructions || null,
      experimentalFeatures: request.experimentalFeatures || false,
      ...request.options
    };
    
    logger.debug('Input validated and transformed', {
      ballId: ball.ballId,
      matchId: matchContext.matchId,
      options: options
    });
    
    return { ball, matchContext, options };
  }

  /**
   * Validate request structure
   */
  validateRequest(request) {
    if (!request) {
      throw new ValidationError('Request is required');
    }
    
    if (!request.ballData) {
      throw new ValidationError('Ball data is required');
    }
    
    if (!request.matchContext) {
      throw new ValidationError('Match context is required');
    }
    
    // Validate ball data structure
    const requiredBallFields = ['ballId', 'over', 'ball', 'ballType'];
    for (const field of requiredBallFields) {
      if (request.ballData[field] === undefined || request.ballData[field] === null) {
        throw new ValidationError(`Ball data missing required field: ${field}`);
      }
    }
    
    // Validate match context structure
    const requiredMatchFields = ['matchId'];
    for (const field of requiredMatchFields) {
      if (request.matchContext[field] === undefined || request.matchContext[field] === null) {
        throw new ValidationError(`Match context missing required field: ${field}`);
      }
    }
    
    // Validate ball ID format
    if (typeof request.ballData.ballId !== 'string' || request.ballData.ballId.length === 0) {
      throw new ValidationError('Ball ID must be a non-empty string');
    }
    
    // Validate over and ball numbers
    if (typeof request.ballData.over !== 'number' || request.ballData.over < 1) {
      throw new ValidationError('Over must be a positive number');
    }
    
    if (typeof request.ballData.ball !== 'number' || request.ballData.ball < 1 || request.ballData.ball > 6) {
      throw new ValidationError('Ball must be a number between 1 and 6');
    }
    
    // Validate ball type
    const validBallTypes = ['normal', 'boundary', 'six', 'wicket', 'wide', 'no_ball', 'bye', 'leg_bye', 'dot'];
    if (!validBallTypes.includes(request.ballData.ballType)) {
      throw new ValidationError(`Invalid ball type: ${request.ballData.ballType}`);
    }
    
    logger.debug('Request validation passed', {
      ballId: request.ballData.ballId,
      matchId: request.matchContext.matchId
    });
  }

  /**
   * Validate match context
   */
  validateMatchContext(matchContext) {
    const validated = {
      matchId: matchContext.matchId,
      competitionId: matchContext.competitionId || null,
      teamAId: matchContext.teamAId || null,
      teamBId: matchContext.teamBId || null,
      venue: matchContext.venue || null,
      format: matchContext.format || 'unknown',
      season: matchContext.season || null
    };
    
    // Additional context validation
    if (matchContext.teamAId && matchContext.teamBId && matchContext.teamAId === matchContext.teamBId) {
      throw new ValidationError('Team A and Team B cannot be the same');
    }
    
    return validated;
  }

  /**
   * Generate commentary using the commentary generation service
   */
  async generateCommentary(ball, matchContext, options) {
    const timer = logger.startTimer('use_case_generate_commentary');
    
    try {
      // Apply custom instructions if provided
      if (options.customInstructions) {
        logger.info('Applying custom instructions', {
          ballId: ball.ballId,
          instructions: options.customInstructions.substring(0, 100)
        });
      }
      
      // Set priority context if specified
      if (options.priority === 'high') {
        logger.info('High priority commentary generation', {
          ballId: ball.ballId
        });
      }
      
      const result = await this.commentaryGenerationService.generateCommentary(ball, matchContext);
      
      timer.end({ 
        ballId: ball.ballId,
        wordCount: result.wordCount,
        success: true 
      });
      
      return result;
      
    } catch (error) {
      timer.end({ ballId: ball.ballId, success: false });
      throw error; // Re-throw for handling at use case level
    }
  }

  /**
   * Generate audio from commentary text
   */
  async generateAudio(commentaryResult, options) {
    const timer = logger.startTimer('use_case_generate_audio');
    
    try {
      logger.info('Generating audio for commentary', {
        ballId: commentaryResult.ballId,
        textLength: commentaryResult.commentary.length,
        voice: options.audioVoice,
        speed: options.audioSpeed
      });
      
      const audioOptions = {
        voice: options.audioVoice || 'default',
        speed: options.audioSpeed || 1.0,
        format: this.settings.audioFormat,
        quality: this.settings.audioQuality
      };
      
      const audioResult = await this.audioService.generateAudio(
        commentaryResult.commentary,
        audioOptions
      );
      
      timer.end({ 
        ballId: commentaryResult.ballId,
        audioSize: audioResult.size || 0,
        success: true 
      });
      
      return audioResult;
      
    } catch (error) {
      timer.end({ ballId: commentaryResult.ballId, success: false });
      
      logger.warn('Audio generation failed, continuing without audio', {
        ballId: commentaryResult.ballId,
        error: error.message
      });
      
      // Don't fail the entire use case for audio generation errors
      return null;
    }
  }

  /**
   * Build comprehensive response
   */
  buildResponse(commentaryResult, audioResult, options) {
    const response = {
      // Commentary data
      commentary: {
        text: commentaryResult.commentary,
        ballId: commentaryResult.ballId,
        over: commentaryResult.over,
        ball: commentaryResult.ball,
        wordCount: commentaryResult.wordCount,
        estimatedDuration: commentaryResult.estimatedDuration,
        targetDuration: commentaryResult.targetDuration
      },
      
      // Quality metrics
      quality: {
        contextQuality: commentaryResult.contextQuality,
        awarenessScore: commentaryResult.awarenessScore,
        overallScore: this.calculateOverallQuality(commentaryResult)
      },
      
      // Context information
      context: {
        contextsUsed: commentaryResult.contextsUsed,
        freshContextsIncluded: commentaryResult.freshContextsIncluded,
        fallback: commentaryResult.fallback || false
      },
      
      // Metadata
      metadata: {
        generatedAt: commentaryResult.generatedAt,
        correlationId: logger.getCorrelationId(),
        processingTime: null, // Will be filled by timer
        version: '2.0.0'
      }
    };
    
    // Add audio data if available
    if (audioResult) {
      response.audio = {
        available: true,
        format: audioResult.format,
        size: audioResult.size,
        duration: audioResult.duration,
        filePath: audioResult.filePath || null,
        url: audioResult.url || null,
        voice: audioResult.voice,
        speed: audioResult.speed
      };
    } else if (options.includeAudio) {
      response.audio = {
        available: false,
        requested: true,
        error: 'Audio generation failed or not configured'
      };
    }
    
    // Add debug information in development
    if (process.env.NODE_ENV === 'development' && commentaryResult.debug) {
      response.debug = commentaryResult.debug;
    }
    
    return response;
  }

  /**
   * Calculate overall quality score
   */
  calculateOverallQuality(commentaryResult) {
    let score = 0;
    let factors = 0;
    
    // Context quality (40% weight)
    if (commentaryResult.contextQuality !== undefined) {
      score += commentaryResult.contextQuality * 0.4;
      factors += 0.4;
    }
    
    // Awareness score (30% weight)
    if (commentaryResult.awarenessScore !== undefined) {
      score += commentaryResult.awarenessScore * 0.3;
      factors += 0.3;
    }
    
    // Duration accuracy (20% weight)
    const targetWords = Math.round(commentaryResult.targetDuration * 2.5); // Assuming 2.5 words/second
    const wordAccuracy = Math.max(0, 100 - Math.abs(commentaryResult.wordCount - targetWords) * 2);
    score += wordAccuracy * 0.2;
    factors += 0.2;
    
    // Fallback penalty (10% weight)
    if (!commentaryResult.fallback) {
      score += 100 * 0.1;
    }
    factors += 0.1;
    
    return factors > 0 ? Math.round(score / factors) : 50;
  }

  /**
   * Get use case statistics
   */
  getStats() {
    const commentaryStats = this.commentaryGenerationService.getStats();
    
    return {
      useCase: {
        name: 'GenerateCommentaryUseCase',
        version: '2.0.0'
      },
      settings: this.settings,
      commentary: commentaryStats,
      audioEnabled: this.settings.enableAudio && !!this.audioService
    };
  }

  /**
   * Health check for the use case
   */
  async isHealthy() {
    try {
      // Check core commentary service
      if (!this.commentaryGenerationService) {
        return { healthy: false, reason: 'Commentary generation service not available' };
      }
      
      // Check audio service if enabled
      if (this.settings.enableAudio && this.audioService) {
        const audioHealthy = await this.audioService.isHealthy();
        if (!audioHealthy) {
          logger.warn('Audio service unhealthy, but use case can continue without audio');
        }
      }
      
      return { healthy: true };
      
    } catch (error) {
      logger.error('Use case health check failed', {}, error);
      return { 
        healthy: false, 
        reason: error.message,
        canContinue: true // Use case might still work in degraded mode
      };
    }
  }

  /**
   * Test the complete workflow with sample data
   */
  async test() {
    const sampleRequest = {
      ballData: {
        ballId: 'test_001',
        over: 5,
        ball: 3,
        ballType: 'boundary',
        runs: 4,
        batsmanName: 'Test Batsman',
        bowlerName: 'Test Bowler',
        description: 'Driven through covers for four',
        significance: 3
      },
      matchContext: {
        matchId: 'test_match_001',
        competitionId: 'test_comp_001',
        teamAId: 'team_a',
        teamBId: 'team_b',
        format: 'T20'
      },
      includeAudio: false,
      options: {
        priority: 'normal'
      }
    };
    
    logger.info('Running use case test');
    
    try {
      const result = await this.execute(sampleRequest);
      
      logger.info('Use case test successful', {
        commentaryLength: result.commentary.text.length,
        qualityScore: result.quality.overallScore
      });
      
      return {
        success: true,
        result: result,
        message: 'Use case test completed successfully'
      };
      
    } catch (error) {
      logger.error('Use case test failed', {}, error);
      
      return {
        success: false,
        error: error.message,
        message: 'Use case test failed'
      };
    }
  }
}

module.exports = GenerateCommentaryUseCase;