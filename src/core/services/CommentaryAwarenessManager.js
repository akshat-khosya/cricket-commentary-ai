/**
 * Commentary Awareness Manager
 * 
 * Manages awareness of previously generated commentary to avoid repetition,
 * ensure narrative flow, and maintain contextual continuity across balls.
 */

const { logger } = require('../../shared/logger/Logger');

class CommentaryAwarenessManager {
  constructor(config = {}) {
    this.maxHistorySize = config.maxHistorySize || 50; // Last 50 commentaries
    this.phraseWindow = config.phraseWindow || 10; // Check last 10 for phrase repetition
    this.contextWindow = config.contextWindow || 20; // Context awareness window
    
    // Commentary history storage
    this.commentaryHistory = [];
    this.usedPhrases = new Set();
    this.mentionedContext = new Map(); // Track when context was last mentioned
    this.narrativeThemes = new Map(); // Track ongoing narrative themes
    
    // Analysis patterns
    this.repetitionPatterns = this.initializeRepetitionPatterns();
    this.narrativeConnectors = this.initializeNarrativeConnectors();
    
    logger.info('Commentary Awareness Manager initialized', {
      maxHistorySize: this.maxHistorySize,
      phraseWindow: this.phraseWindow
    });
  }

  /**
   * Initialize repetition detection patterns
   */
  initializeRepetitionPatterns() {
    return {
      // Common cricket phrases to avoid repeating
      commonPhrases: [
        'brilliant shot', 'excellent bowling', 'perfect timing', 'great placement',
        'magnificent strike', 'superb delivery', 'textbook shot', 'clinical finish',
        'pressure building', 'momentum shifting', 'crucial moment', 'turning point'
      ],
      
      // Statistical phrases
      statisticalPhrases: [
        'leads the tournament', 'averaging', 'strike rate', 'economy rate',
        'venue record', 'head-to-head', 'recent form', 'best figures'
      ],
      
      // Context mentions
      contextTypes: [
        'venue_stats', 'player_venue_record', 'tournament_position', 'head_to_head',
        'weather_conditions', 'pitch_conditions', 'recent_form', 'partnership_details',
        'bowling_figures', 'tournament_stakes', 'player_vs_player'
      ]
    };
  }

  /**
   * Initialize narrative connectors for flow
   */
  initializeNarrativeConnectors() {
    return {
      continuation: [
        'Building on that', 'Following up', 'Continuing the momentum',
        'Adding to the pressure', 'Maintaining the intensity'
      ],
      contrast: [
        'However', 'In contrast', 'On the other hand', 'But now',
        'Switching gears', 'Different approach here'
      ],
      escalation: [
        'Things are heating up', 'Tension mounting', 'Stakes rising',
        'Pressure intensifying', 'Moment of truth approaching'
      ],
      resolution: [
        'That settles it', 'Question answered', 'Breakthrough moment',
        'Game-changer', 'Decisive moment'
      ]
    };
  }

  /**
   * Process new commentary and update awareness
   */
  processNewCommentary(commentary, ball, context) {
    const timestamp = new Date().toISOString();
    
    const commentaryRecord = {
      id: ball.ballId,
      over: ball.over,
      ball: ball.ball,
      commentary: commentary,
      timestamp: timestamp,
      context: this.extractRelevantContext(context),
      significance: ball.significance,
      phrases: this.extractKeyPhrases(commentary),
      mentions: this.extractContextMentions(commentary)
    };

    // Add to history
    this.addToHistory(commentaryRecord);
    
    // Update awareness trackers
    this.updatePhraseTracking(commentaryRecord);
    this.updateContextMentions(commentaryRecord);
    this.updateNarrativeThemes(commentaryRecord);
    
    logger.debug('Commentary processed for awareness', {
      ballId: ball.ballId,
      phrasesExtracted: commentaryRecord.phrases.length,
      contextMentions: commentaryRecord.mentions.length
    });

    return commentaryRecord;
  }

  /**
   * Get awareness guidance for new commentary
   */
  getAwarenessGuidance(ball, context) {
    const guidance = {
      // What to avoid
      avoidance: {
        phrases: this.getRecentPhrases(),
        contexts: this.getRecentlyMentionedContexts(),
        themes: this.getOverusedThemes()
      },
      
      // What to emphasize
      emphasis: {
        freshContexts: this.getFreshContexts(context),
        narrativeContinuity: this.getNarrativeContinuity(ball),
        unusedAngles: this.getUnusedAngles(context)
      },
      
      // Flow suggestions
      flow: {
        connector: this.suggestNarrativeConnector(ball),
        theme: this.suggestNarrativeTheme(ball, context),
        transition: this.suggestTransition(ball)
      },
      
      // Priority guidance
      priority: this.calculatePriorities(ball, context)
    };

    logger.debug('Generated awareness guidance', {
      ballId: ball.ballId,
      avoidancesCount: guidance.avoidance.phrases.length + guidance.avoidance.contexts.length,
      emphasesCount: guidance.emphasis.freshContexts.length,
      suggestedTheme: guidance.flow.theme
    });

    return guidance;
  }

  /**
   * Extract relevant context for tracking
   */
  extractRelevantContext(context) {
    return {
      venue: context.venueContext?.venue?.name || null,
      partnership: context.currentSituation?.partnership?.runs || null,
      playerVenueStats: Boolean(context.playerContext?.batsmanVenueStats),
      tournamentPosition: Boolean(context.tournamentContext?.standings),
      headToHead: Boolean(context.historicalContext?.headToHead),
      weatherMention: Boolean(context.venueContext?.weather),
      tacticalPhase: context.tacticalContext?.phase || null
    };
  }

  /**
   * Extract key phrases from commentary
   */
  extractKeyPhrases(commentary) {
    const phrases = [];
    const text = commentary.toLowerCase();
    
    // Extract common cricket phrases
    this.repetitionPatterns.commonPhrases.forEach(phrase => {
      if (text.includes(phrase.toLowerCase())) {
        phrases.push(phrase);
      }
    });
    
    // Extract statistical phrases
    this.repetitionPatterns.statisticalPhrases.forEach(phrase => {
      if (text.includes(phrase.toLowerCase())) {
        phrases.push(phrase);
      }
    });
    
    // Extract specific mentions
    const venueMatch = text.match(/at\s+(\w+(?:\s+\w+)*)/);
    if (venueMatch) phrases.push(`venue_mention_${venueMatch[1]}`);
    
    const playerMatch = text.match(/(\w+(?:\s+\w+)*)\s+averages/);
    if (playerMatch) phrases.push(`player_average_${playerMatch[1]}`);
    
    return phrases;
  }

  /**
   * Extract context mentions from commentary
   */
  extractContextMentions(commentary) {
    const mentions = [];
    const text = commentary.toLowerCase();
    
    // Venue stats mentions
    if (text.includes('at this venue') || text.includes('ground') || text.includes('stadium')) {
      mentions.push('venue_stats');
    }
    
    // Tournament mentions
    if (text.includes('tournament') || text.includes('points') || text.includes('standings')) {
      mentions.push('tournament_position');
    }
    
    // Head-to-head mentions
    if (text.includes('head-to-head') || text.includes('last meeting') || text.includes('encounters')) {
      mentions.push('head_to_head');
    }
    
    // Player records
    if (text.includes('career') || text.includes('record') || text.includes('best figures')) {
      mentions.push('player_records');
    }
    
    // Weather/conditions
    if (text.includes('weather') || text.includes('conditions') || text.includes('pitch')) {
      mentions.push('conditions');
    }
    
    return mentions;
  }

  /**
   * Add commentary to history with size management
   */
  addToHistory(commentaryRecord) {
    this.commentaryHistory.push(commentaryRecord);
    
    // Maintain max history size
    if (this.commentaryHistory.length > this.maxHistorySize) {
      const removed = this.commentaryHistory.shift();
      this.cleanupOldData(removed);
    }
  }

  /**
   * Update phrase tracking
   */
  updatePhraseTracking(commentaryRecord) {
    commentaryRecord.phrases.forEach(phrase => {
      this.usedPhrases.add(phrase);
    });
    
    // Clean up old phrases (keep only recent ones)
    if (this.commentaryHistory.length >= this.phraseWindow) {
      const oldRecord = this.commentaryHistory[this.commentaryHistory.length - this.phraseWindow - 1];
      if (oldRecord) {
        oldRecord.phrases.forEach(phrase => {
          this.usedPhrases.delete(phrase);
        });
      }
    }
  }

  /**
   * Update context mention tracking
   */
  updateContextMentions(commentaryRecord) {
    commentaryRecord.mentions.forEach(mention => {
      this.mentionedContext.set(mention, {
        lastMentioned: commentaryRecord.timestamp,
        ballId: commentaryRecord.id,
        count: (this.mentionedContext.get(mention)?.count || 0) + 1
      });
    });
  }

  /**
   * Update narrative theme tracking
   */
  updateNarrativeThemes(commentaryRecord) {
    // Detect narrative themes
    const themes = this.detectNarrativeThemes(commentaryRecord);
    
    themes.forEach(theme => {
      const existing = this.narrativeThemes.get(theme) || { count: 0, lastUsed: null };
      this.narrativeThemes.set(theme, {
        count: existing.count + 1,
        lastUsed: commentaryRecord.timestamp,
        ballId: commentaryRecord.id
      });
    });
  }

  /**
   * Detect narrative themes in commentary
   */
  detectNarrativeThemes(commentaryRecord) {
    const themes = [];
    const text = commentaryRecord.commentary.toLowerCase();
    
    // Pressure themes
    if (text.includes('pressure') || text.includes('crucial') || text.includes('critical')) {
      themes.push('pressure_narrative');
    }
    
    // Momentum themes
    if (text.includes('momentum') || text.includes('flow') || text.includes('rhythm')) {
      themes.push('momentum_narrative');
    }
    
    // Partnership themes
    if (text.includes('partnership') || text.includes('building') || text.includes('stand')) {
      themes.push('partnership_narrative');
    }
    
    // Tactical themes
    if (text.includes('field') || text.includes('bowling change') || text.includes('strategy')) {
      themes.push('tactical_narrative');
    }
    
    // Record/milestone themes
    if (text.includes('record') || text.includes('milestone') || text.includes('achievement')) {
      themes.push('milestone_narrative');
    }
    
    return themes;
  }

  /**
   * Get recently used phrases to avoid
   */
  getRecentPhrases() {
    return Array.from(this.usedPhrases);
  }

  /**
   * Get recently mentioned contexts
   */
  getRecentlyMentionedContexts() {
    const recent = [];
    const cutoffTime = new Date(Date.now() - 10 * 60 * 1000); // 10 minutes ago
    
    for (const [context, data] of this.mentionedContext.entries()) {
      if (new Date(data.lastMentioned) > cutoffTime) {
        recent.push({
          context,
          lastMentioned: data.lastMentioned,
          count: data.count
        });
      }
    }
    
    return recent;
  }

  /**
   * Get overused themes
   */
  getOverusedThemes() {
    const overused = [];
    const recentBalls = Math.min(this.commentaryHistory.length, 10);
    
    for (const [theme, data] of this.narrativeThemes.entries()) {
      if (data.count > recentBalls * 0.3) { // Used in >30% of recent balls
        overused.push(theme);
      }
    }
    
    return overused;
  }

  /**
   * Get fresh contexts to emphasize
   */
  getFreshContexts(context) {
    const fresh = [];
    const cutoffTime = new Date(Date.now() - 5 * 60 * 1000); // 5 minutes ago
    
    // Check which contexts haven't been mentioned recently
    const availableContexts = [
      { key: 'venue_stats', available: Boolean(context.venueContext?.venueStats) },
      { key: 'player_venue_record', available: Boolean(context.playerContext?.batsmanVenueStats) },
      { key: 'tournament_position', available: Boolean(context.tournamentContext?.standings) },
      { key: 'head_to_head', available: Boolean(context.historicalContext?.headToHead) },
      { key: 'weather_conditions', available: Boolean(context.venueContext?.weather) },
      { key: 'recent_form', available: Boolean(context.historicalContext?.recentFormAtVenue) }
    ];
    
    availableContexts.forEach(ctx => {
      if (ctx.available) {
        const lastMention = this.mentionedContext.get(ctx.key);
        if (!lastMention || new Date(lastMention.lastMentioned) < cutoffTime) {
          fresh.push(ctx.key);
        }
      }
    });
    
    return fresh;
  }

  /**
   * Get narrative continuity suggestions
   */
  getNarrativeContinuity(ball) {
    if (this.commentaryHistory.length === 0) {
      return { type: 'opening', suggestion: 'Start with match situation' };
    }
    
    const lastCommentary = this.commentaryHistory[this.commentaryHistory.length - 1];
    const ballsGap = ball.ballId - lastCommentary.id;
    
    if (ballsGap === 1) {
      return { type: 'continuation', suggestion: 'Continue the narrative flow' };
    } else if (ballsGap > 5) {
      return { type: 'reset', suggestion: 'Reset context and situation' };
    } else {
      return { type: 'bridge', suggestion: 'Bridge the gap with situation update' };
    }
  }

  /**
   * Get unused angles for commentary
   */
  getUnusedAngles(context) {
    const angles = [];
    
    // Check for unused statistical angles
    if (context.playerContext?.shotPatterns && !this.wasRecentlyMentioned('shot_patterns')) {
      angles.push('shot_patterns_analysis');
    }
    
    if (context.tacticalContext && !this.wasRecentlyMentioned('tactical_analysis')) {
      angles.push('tactical_situation');
    }
    
    if (context.matchStakes && !this.wasRecentlyMentioned('match_stakes')) {
      angles.push('tournament_implications');
    }
    
    return angles;
  }

  /**
   * Suggest narrative connector
   */
  suggestNarrativeConnector(ball) {
    if (this.commentaryHistory.length === 0) return null;
    
    const lastRecord = this.commentaryHistory[this.commentaryHistory.length - 1];
    
    // Determine connector type based on context
    if (ball.significance > lastRecord.significance) {
      return this.getRandomConnector('escalation');
    } else if (ball.ballType === 'wicket') {
      return this.getRandomConnector('resolution');
    } else if (ball.over !== lastRecord.over) {
      return this.getRandomConnector('continuation');
    } else {
      return this.getRandomConnector('contrast');
    }
  }

  /**
   * Suggest narrative theme
   */
  suggestNarrativeTheme(ball, context) {
    // Avoid overused themes
    const overusedThemes = this.getOverusedThemes();
    
    const availableThemes = ['pressure_narrative', 'momentum_narrative', 'partnership_narrative', 'tactical_narrative', 'milestone_narrative']
      .filter(theme => !overusedThemes.includes(theme));
    
    // Choose theme based on ball significance and context
    if (ball.significance >= 4 && availableThemes.includes('pressure_narrative')) {
      return 'pressure_narrative';
    }
    
    if (context.currentSituation?.partnership && availableThemes.includes('partnership_narrative')) {
      return 'partnership_narrative';
    }
    
    return availableThemes[0] || 'general_narrative';
  }

  /**
   * Suggest transition approach
   */
  suggestTransition(ball) {
    if (this.commentaryHistory.length === 0) {
      return 'direct'; // Start directly with the ball
    }
    
    const lastRecord = this.commentaryHistory[this.commentaryHistory.length - 1];
    
    if (ball.over !== lastRecord.over) {
      return 'new_over'; // Transition to new over
    } else if (ball.significance >= 4) {
      return 'dramatic'; // Build drama for significant balls
    } else {
      return 'smooth'; // Smooth transition
    }
  }

  /**
   * Calculate context priorities
   */
  calculatePriorities(ball, context) {
    const priorities = [];
    
    // High priority: Fresh important contexts
    const freshContexts = this.getFreshContexts(context);
    if (freshContexts.includes('tournament_position')) {
      priorities.push({ type: 'tournament_stakes', priority: 9 });
    }
    if (freshContexts.includes('head_to_head')) {
      priorities.push({ type: 'historical_rivalry', priority: 8 });
    }
    
    // Medium priority: Player performance
    if (context.playerContext?.batsmanVenueStats && !this.wasRecentlyMentioned('player_venue_record')) {
      priorities.push({ type: 'player_venue_performance', priority: 7 });
    }
    
    // Current situation always relevant
    priorities.push({ type: 'current_situation', priority: 6 });
    
    return priorities.sort((a, b) => b.priority - a.priority);
  }

  /**
   * Helper methods
   */
  
  wasRecentlyMentioned(contextKey, minutesAgo = 5) {
    const cutoff = new Date(Date.now() - minutesAgo * 60 * 1000);
    const mention = this.mentionedContext.get(contextKey);
    return mention && new Date(mention.lastMentioned) > cutoff;
  }

  getRandomConnector(type) {
    const connectors = this.narrativeConnectors[type] || [];
    return connectors[Math.floor(Math.random() * connectors.length)];
  }

  cleanupOldData(removedRecord) {
    // Clean up phrase tracking
    removedRecord.phrases.forEach(phrase => {
      this.usedPhrases.delete(phrase);
    });
  }

  /**
   * Generate awareness summary for logging
   */
  getAwarenessSummary() {
    return {
      historySize: this.commentaryHistory.length,
      trackedPhrases: this.usedPhrases.size,
      trackedContexts: this.mentionedContext.size,
      activeThemes: this.narrativeThemes.size,
      recentlyMentioned: this.getRecentlyMentionedContexts().length
    };
  }

  /**
   * Reset awareness (for new match)
   */
  reset() {
    this.commentaryHistory = [];
    this.usedPhrases.clear();
    this.mentionedContext.clear();
    this.narrativeThemes.clear();
    
    logger.info('Commentary awareness reset');
  }
}

module.exports = CommentaryAwarenessManager;