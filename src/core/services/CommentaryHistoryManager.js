/**
 * Commentary History Manager
 * 
 * Manages multi-level chat history for better AI commentary generation:
 * - Ball-by-ball history (recent context)
 * - Session summaries (medium context) 
 * - Match narrative (long context)
 * - Phrase/context avoidance
 */

const { logger } = require('../../shared/logger/Logger');

class CommentaryHistoryManager {
  constructor(config = {}) {
    // Configuration
    this.config = {
      maxHistoryBalls: config.maxHistoryBalls || 10,
      maxHistoryTokens: config.maxHistoryTokens || 2000,
      maxSessionBalls: config.maxSessionBalls || 6,
      maxRecentPhrases: config.maxRecentPhrases || 20,
      maxRecentContexts: config.maxRecentContexts || 10,
      sessionSummaryInterval: config.sessionSummaryInterval || 6
    };
    
    // Phase 1: Ball-by-Ball History
    this.ballHistory = [];
    this.fillerHistory = [];
    
    // Phase 2: Phrase/Context Avoidance
    this.recentPhrases = [];
    this.recentContexts = [];
    this.contextUsageCount = new Map();
    
    // Phase 3: Session Summaries
    this.sessionSummaries = [];
    this.currentSessionBalls = [];
    this.lastSummaryBall = 0;
    
    // Phase 4: Match Narrative
    this.matchNarrative = {
      phase: 'powerplay',        // powerplay, middle_overs, death_overs
      keyMoments: [],
      narrativeArc: [],
      playerStories: new Map(),
      recurringThemes: new Set(),
      commentaryStyle: 'building_momentum'
    };
    
    // Real-time tracking
    this.playersActive = new Map();
    this.activeThemes = new Set();
    this.lastBallSignificance = 1;
    
    logger.info('Commentary History Manager initialized', {
      maxHistoryBalls: this.config.maxHistoryBalls,
      maxHistoryTokens: this.config.maxHistoryTokens
    });
  }

  /**
   * Phase 1: Add ball to history with full context
   */
  addBallToHistory(ball, commentary, metadata = {}) {
    const historyEntry = {
      ballId: ball.ballId,
      over: ball.over,
      ball: ball.ball,
      ballType: ball.ballType,
      runs: ball.runs,
      batsman: ball.batsman?.name || 'Unknown',
      bowler: ball.bowler?.name || 'Unknown',
      commentary: commentary,
      significance: ball.significance || 1,
      timestamp: new Date().toISOString(),
      
      // Analysis metadata
      playersMentioned: this.extractPlayersFromCommentary(commentary),
      contextUsed: metadata.contextUsed || [],
      narrativeThemes: metadata.narrativeThemes || [],
      phrases: this.extractKeyPhrases(commentary),
      tokenCount: this.estimateTokenCount(commentary)
    };
    
    // Add to ball history
    this.ballHistory.push(historyEntry);
    this.currentSessionBalls.push(historyEntry);
    
    // Maintain size limits
    if (this.ballHistory.length > this.config.maxHistoryBalls) {
      this.ballHistory.shift();
    }
    
    // Phase 2: Update phrase tracking
    this.updatePhraseTracking(historyEntry);
    
    // Phase 3: Check for session summary
    if (this.shouldCreateSessionSummary()) {
      this.createSessionSummary();
    }
    
    // Phase 4: Update match narrative
    this.updateMatchNarrative(ball, commentary, metadata);
    
    logger.debug('Ball added to commentary history', {
      ballId: ball.ballId,
      over: `${ball.over}.${ball.ball}`,
      historySize: this.ballHistory.length,
      sessionSize: this.currentSessionBalls.length
    });
  }

  /**
   * Add filler to history
   */
  addFillerToHistory(fillerType, commentary, metadata = {}) {
    const fillerEntry = {
      type: fillerType,
      commentary: commentary,
      timestamp: new Date().toISOString(),
      playersMentioned: this.extractPlayersFromCommentary(commentary),
      contextUsed: metadata.contextUsed || [],
      phrases: this.extractKeyPhrases(commentary),
      tokenCount: this.estimateTokenCount(commentary)
    };
    
    this.fillerHistory.push(fillerEntry);
    
    // Keep only recent fillers
    if (this.fillerHistory.length > 5) {
      this.fillerHistory.shift();
    }
    
    // Update phrase tracking
    this.updatePhraseTracking(fillerEntry);
    
    logger.debug('Filler added to commentary history', {
      type: fillerType,
      fillerHistorySize: this.fillerHistory.length
    });
  }

  /**
   * Phase 2: Extract key phrases from commentary
   */
  extractKeyPhrases(commentary) {
    const phrases = [];
    
    // Common cricket commentary patterns
    const patterns = [
      /\b(brilliant|magnificent|outstanding|spectacular|excellent)\s+\w+/gi,
      /\b(drives?|cuts?|pulls?|hooks?|sweeps?)\s+(through|to|towards)\s+\w+/gi,
      /\b(what\s+a\s+\w+|that's\s+\w+|absolutely\s+\w+)/gi,
      /\b(finds?\s+the\s+\w+|beats?\s+the\s+\w+|past\s+the\s+\w+)/gi,
      /\b(pressure\s+\w+|momentum\s+\w+|crucial\s+\w+)/gi
    ];
    
    patterns.forEach(pattern => {
      const matches = commentary.match(pattern);
      if (matches) {
        phrases.push(...matches.map(m => m.toLowerCase().trim()));
      }
    });
    
    return [...new Set(phrases)]; // Remove duplicates
  }

  /**
   * Extract player names from commentary
   */
  extractPlayersFromCommentary(commentary) {
    const players = [];
    
    // Simple extraction based on capitalized words
    // In production, this would use a player name database
    const words = commentary.split(/\s+/);
    const capitalizedWords = words.filter(word => 
      /^[A-Z][a-z]+$/.test(word) && word.length > 2
    );
    
    return capitalizedWords.slice(0, 3); // Limit to 3 potential names
  }

  /**
   * Phase 2: Update phrase and context tracking
   */
  updatePhraseTracking(entry) {
    // Add phrases to recent list
    entry.phrases.forEach(phrase => {
      this.recentPhrases.push({
        phrase: phrase,
        timestamp: entry.timestamp,
        ballId: entry.ballId || entry.type
      });
    });
    
    // Add contexts to recent list
    entry.contextUsed.forEach(context => {
      this.recentContexts.push({
        context: context,
        timestamp: entry.timestamp,
        ballId: entry.ballId || entry.type
      });
      
      // Update usage count
      const count = this.contextUsageCount.get(context) || 0;
      this.contextUsageCount.set(context, count + 1);
    });
    
    // Maintain size limits
    if (this.recentPhrases.length > this.config.maxRecentPhrases) {
      this.recentPhrases = this.recentPhrases.slice(-this.config.maxRecentPhrases);
    }
    
    if (this.recentContexts.length > this.config.maxRecentContexts) {
      this.recentContexts = this.recentContexts.slice(-this.config.maxRecentContexts);
    }
  }

  /**
   * Phase 3: Check if session summary should be created
   */
  shouldCreateSessionSummary() {
    return this.currentSessionBalls.length >= this.config.sessionSummaryInterval;
  }

  /**
   * Phase 3: Create session summary
   */
  createSessionSummary() {
    if (this.currentSessionBalls.length === 0) return;
    
    const summary = {
      ballRange: {
        start: this.currentSessionBalls[0],
        end: this.currentSessionBalls[this.currentSessionBalls.length - 1]
      },
      overRange: this.getOverRange(this.currentSessionBalls),
      keyEvents: this.extractKeyEvents(this.currentSessionBalls),
      narrativeThemes: this.extractSessionThemes(this.currentSessionBalls),
      playersHighlighted: this.extractSessionPlayers(this.currentSessionBalls),
      totalRuns: this.calculateSessionRuns(this.currentSessionBalls),
      wickets: this.calculateSessionWickets(this.currentSessionBalls),
      dominantNarrative: this.identifyDominantNarrative(this.currentSessionBalls),
      timestamp: new Date().toISOString()
    };
    
    this.sessionSummaries.push(summary);
    
    // Keep only recent summaries
    if (this.sessionSummaries.length > 5) {
      this.sessionSummaries.shift();
    }
    
    // Reset current session
    this.currentSessionBalls = [];
    this.lastSummaryBall = summary.ballRange.end.ballId;
    
    logger.info('Session summary created', {
      overRange: summary.overRange,
      keyEvents: summary.keyEvents.length,
      summariesCount: this.sessionSummaries.length
    });
  }

  /**
   * Phase 4: Update match narrative
   */
  updateMatchNarrative(ball, commentary, metadata) {
    // Update match phase based on overs
    const newPhase = this.determineMatchPhase(ball.over);
    if (newPhase !== this.matchNarrative.phase) {
      this.matchNarrative.narrativeArc.push(`phase_change_to_${newPhase}`);
      this.matchNarrative.phase = newPhase;
    }
    
    // Track key moments
    if (ball.significance >= 4) {
      this.matchNarrative.keyMoments.push({
        over: ball.over,
        ball: ball.ball,
        event: ball.ballType,
        player: ball.batsman?.name || ball.bowler?.name,
        significance: ball.significance,
        timestamp: new Date().toISOString()
      });
      
      // Limit key moments
      if (this.matchNarrative.keyMoments.length > 10) {
        this.matchNarrative.keyMoments.shift();
      }
    }
    
    // Update player stories
    this.updatePlayerStories(ball, commentary);
    
    // Update recurring themes
    if (metadata.narrativeThemes) {
      metadata.narrativeThemes.forEach(theme => {
        this.matchNarrative.recurringThemes.add(theme);
      });
    }
    
    // Update commentary style based on match situation
    this.matchNarrative.commentaryStyle = this.determineCommentaryStyle(ball);
  }

  /**
   * Build context for AI commentary generation
   */
  buildContextForBall(ball, options = {}) {
    const contextDepth = options.depth || 'standard';
    const context = {
      // Phase 1: Recent balls
      recentBalls: this.getRecentBalls(this.getContextDepth(contextDepth)),
      
      // Phase 2: Avoidance lists
      avoidance: {
        phrases: this.getRecentPhrases(10),
        contexts: this.getRecentContexts(5),
        overusedContexts: this.getOverusedContexts()
      },
      
      // Phase 3: Session context
      currentSession: this.getCurrentSessionSummary(),
      recentSessions: this.getRecentSessionSummaries(2),
      
      // Phase 4: Match narrative
      matchNarrative: {
        phase: this.matchNarrative.phase,
        keyMoments: this.matchNarrative.keyMoments.slice(-3),
        activeThemes: Array.from(this.matchNarrative.recurringThemes).slice(-5),
        commentaryStyle: this.matchNarrative.commentaryStyle,
        playerStories: this.getRelevantPlayerStories(ball)
      },
      
      // Meta information
      ballSignificance: ball.significance,
      contextQuality: this.calculateContextQuality()
    };
    
    return this.formatContextForAI(context, options);
  }

  /**
   * Build context for filler commentary
   */
  buildContextForFiller(fillerType, options = {}) {
    const context = {
      // Recent commentary for flow
      recentCommentary: this.getRecentBalls(3),
      lastFillers: this.getRecentFillers(2),
      
      // Avoidance
      avoidance: {
        phrases: this.getRecentPhrases(5),
        contexts: this.getRecentContexts(3),
        recentPlayers: this.getRecentlyMentionedPlayers()
      },
      
      // Match context based on filler type
      matchContext: this.getFillerSpecificContext(fillerType),
      
      // Narrative flow
      narrativeFlow: {
        currentTheme: this.getCurrentDominantTheme(),
        commentaryStyle: this.matchNarrative.commentaryStyle,
        transitionNeeded: this.needsNarrativeTransition()
      }
    };
    
    return this.formatContextForAI(context, options);
  }

  /**
   * Helper methods for context extraction
   */
  getRecentBalls(count) {
    return this.ballHistory.slice(-count).map(entry => ({
      over: `${entry.over}.${entry.ball}`,
      event: `${entry.batsman} ${entry.ballType} (${entry.runs} runs)`,
      commentary: entry.commentary.substring(0, 100) + '...',
      significance: entry.significance
    }));
  }

  getRecentPhrases(count) {
    return this.recentPhrases
      .slice(-count)
      .map(p => p.phrase);
  }

  getRecentContexts(count) {
    return this.recentContexts
      .slice(-count)
      .map(c => c.context);
  }

  getOverusedContexts() {
    return Array.from(this.contextUsageCount.entries())
      .filter(([context, count]) => count >= 3)
      .map(([context]) => context);
  }

  getCurrentSessionSummary() {
    if (this.currentSessionBalls.length === 0) return null;
    
    return {
      ballsInSession: this.currentSessionBalls.length,
      runsInSession: this.calculateSessionRuns(this.currentSessionBalls),
      keyEvents: this.extractKeyEvents(this.currentSessionBalls)
    };
  }

  getRecentSessionSummaries(count) {
    return this.sessionSummaries.slice(-count);
  }

  /**
   * Utility methods
   */
  determineMatchPhase(over) {
    if (over <= 6) return 'powerplay';
    if (over <= 15) return 'middle_overs';
    return 'death_overs';
  }

  determineCommentaryStyle(ball) {
    const phase = this.matchNarrative.phase;
    const significance = ball.significance;
    
    if (significance >= 4) return 'high_intensity';
    if (phase === 'death_overs') return 'building_tension';
    if (phase === 'powerplay') return 'aggressive_start';
    return 'steady_build';
  }

  calculateContextQuality() {
    const factors = {
      historyDepth: Math.min(this.ballHistory.length / 10, 1),
      sessionData: this.sessionSummaries.length > 0 ? 1 : 0.5,
      narrativeRichness: Math.min(this.matchNarrative.keyMoments.length / 5, 1),
      avoidanceData: Math.min(this.recentPhrases.length / 10, 1)
    };
    
    return Math.round(Object.values(factors).reduce((a, b) => a + b) / 4 * 100);
  }

  estimateTokenCount(text) {
    // Rough estimate: 1 token ≈ 4 characters
    return Math.ceil(text.length / 4);
  }

  // Session analysis helpers
  getOverRange(balls) {
    if (balls.length === 0) return '';
    const first = balls[0];
    const last = balls[balls.length - 1];
    return first.over === last.over ? 
      `Over ${first.over}` : 
      `Overs ${first.over}-${last.over}`;
  }

  extractKeyEvents(balls) {
    return balls
      .filter(ball => ball.significance >= 3)
      .map(ball => `${ball.batsman} ${ball.ballType}`)
      .slice(0, 3);
  }

  calculateSessionRuns(balls) {
    return balls.reduce((total, ball) => total + (ball.runs || 0), 0);
  }

  calculateSessionWickets(balls) {
    return balls.filter(ball => ball.ballType === 'wicket').length;
  }

  extractSessionThemes(balls) {
    const themes = new Set();
    balls.forEach(ball => {
      if (ball.narrativeThemes) {
        ball.narrativeThemes.forEach(theme => themes.add(theme));
      }
    });
    return Array.from(themes);
  }

  extractSessionPlayers(balls) {
    const players = new Set();
    balls.forEach(ball => {
      if (ball.batsman && ball.batsman !== 'Unknown') players.add(ball.batsman);
      if (ball.bowler && ball.bowler !== 'Unknown') players.add(ball.bowler);
    });
    return Array.from(players);
  }

  identifyDominantNarrative(balls) {
    const wickets = this.calculateSessionWickets(balls);
    const runs = this.calculateSessionRuns(balls);
    const boundaries = balls.filter(b => b.runs >= 4).length;
    
    if (wickets >= 2) return 'bowling_dominance';
    if (boundaries >= 3) return 'batting_dominance';
    if (runs >= 15) return 'run_fest';
    if (runs <= 3) return 'tight_bowling';
    return 'balanced_contest';
  }

  updatePlayerStories(ball, commentary) {
    const playerName = ball.batsman?.name || ball.bowler?.name;
    if (!playerName || playerName === 'Unknown') return;
    
    if (!this.matchNarrative.playerStories.has(playerName)) {
      this.matchNarrative.playerStories.set(playerName, {
        name: playerName,
        mentionCount: 0,
        keyMoments: [],
        narrativeRole: 'supporting'
      });
    }
    
    const story = this.matchNarrative.playerStories.get(playerName);
    story.mentionCount++;
    
    if (ball.significance >= 3) {
      story.keyMoments.push({
        over: ball.over,
        ball: ball.ball,
        event: ball.ballType,
        significance: ball.significance
      });
      
      // Limit key moments per player
      if (story.keyMoments.length > 3) {
        story.keyMoments.shift();
      }
    }
    
    // Determine narrative role
    if (story.mentionCount >= 5) {
      story.narrativeRole = 'protagonist';
    } else if (story.mentionCount >= 3) {
      story.narrativeRole = 'key_player';
    }
  }

  getContextDepth(depth) {
    switch (depth) {
      case 'minimal': return 2;
      case 'standard': return 5;
      case 'extended': return 8;
      case 'full': return this.config.maxHistoryBalls;
      default: return 5;
    }
  }

  formatContextForAI(context, options = {}) {
    // Format the context object into a structured prompt for AI
    const formatted = {
      instruction: "Use this commentary history to generate contextual, flowing commentary that avoids repetition:",
      history: context,
      constraints: {
        avoidPhrases: context.avoidance?.phrases || [],
        avoidContexts: context.avoidance?.contexts || [],
        maintainFlow: true,
        respectNarrative: true
      }
    };
    
    return formatted;
  }

  /**
   * Filler-specific context methods
   */
  getFillerSpecificContext(fillerType) {
    switch (fillerType) {
      case 'match_summary':
        return {
          keyMoments: this.matchNarrative.keyMoments,
          phase: this.matchNarrative.phase,
          recentSessions: this.sessionSummaries.slice(-2)
        };
      case 'player_analysis':
        return {
          recentPlayerMentions: this.getRecentlyMentionedPlayers(),
          playerStories: Array.from(this.matchNarrative.playerStories.values())
        };
      case 'over_summary':
        return {
          currentSession: this.getCurrentSessionSummary(),
          recentBalls: this.ballHistory.slice(-6)
        };
      default:
        return {};
    }
  }

  getRecentlyMentionedPlayers() {
    const recentBalls = this.ballHistory.slice(-5);
    const players = new Set();
    recentBalls.forEach(ball => {
      ball.playersMentioned.forEach(player => players.add(player));
    });
    return Array.from(players);
  }

  getCurrentDominantTheme() {
    const recentBalls = this.ballHistory.slice(-3);
    const themes = new Map();
    
    recentBalls.forEach(ball => {
      ball.narrativeThemes.forEach(theme => {
        themes.set(theme, (themes.get(theme) || 0) + 1);
      });
    });
    
    let dominantTheme = 'balanced_play';
    let maxCount = 0;
    themes.forEach((count, theme) => {
      if (count > maxCount) {
        maxCount = count;
        dominantTheme = theme;
      }
    });
    
    return dominantTheme;
  }

  needsNarrativeTransition() {
    // Check if recent commentary has been too focused on one theme
    const recentThemes = this.ballHistory.slice(-3)
      .flatMap(ball => ball.narrativeThemes);
    
    const uniqueThemes = new Set(recentThemes);
    return uniqueThemes.size <= 1 && recentThemes.length >= 3;
  }

  getRecentFillers(count) {
    return this.fillerHistory.slice(-count);
  }

  getRelevantPlayerStories(ball) {
    const relevantPlayers = [
      ball.batsman?.name,
      ball.bowler?.name
    ].filter(name => name && name !== 'Unknown');
    
    const stories = [];
    relevantPlayers.forEach(playerName => {
      if (this.matchNarrative.playerStories.has(playerName)) {
        stories.push(this.matchNarrative.playerStories.get(playerName));
      }
    });
    
    return stories;
  }

  /**
   * Reset for new match
   */
  reset() {
    this.ballHistory = [];
    this.fillerHistory = [];
    this.recentPhrases = [];
    this.recentContexts = [];
    this.contextUsageCount.clear();
    this.sessionSummaries = [];
    this.currentSessionBalls = [];
    this.lastSummaryBall = 0;
    
    this.matchNarrative = {
      phase: 'powerplay',
      keyMoments: [],
      narrativeArc: [],
      playerStories: new Map(),
      recurringThemes: new Set(),
      commentaryStyle: 'building_momentum'
    };
    
    logger.info('Commentary History Manager reset for new match');
  }

  /**
   * Get statistics for monitoring
   */
  getStats() {
    return {
      ballHistory: this.ballHistory.length,
      fillerHistory: this.fillerHistory.length,
      sessionSummaries: this.sessionSummaries.length,
      recentPhrases: this.recentPhrases.length,
      recentContexts: this.recentContexts.length,
      playerStories: this.matchNarrative.playerStories.size,
      recurringThemes: this.matchNarrative.recurringThemes.size,
      matchPhase: this.matchNarrative.phase,
      contextQuality: this.calculateContextQuality()
    };
  }
}

module.exports = CommentaryHistoryManager;