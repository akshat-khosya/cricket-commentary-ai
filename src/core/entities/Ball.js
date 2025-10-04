/**
 * Ball Entity
 * 
 * Represents a single ball delivery in cricket with all its associated data.
 * Core domain entity for ball-by-ball commentary generation.
 */

const { ValidationError } = require('../../shared/errors/DomainErrors');

class Ball {
  constructor(data = {}) {
    // Basic ball identification
    this.ballId = data.ball_id || data.event_id || data.ballId;
    this.over = parseInt(data.over) || 0;
    this.ball = parseInt(data.ball) || 0;
    
    // Ball outcome - handle various data formats
    const runsValue = data.runs || data.run || data.bat_run || 0;
    this.runs = isNaN(parseInt(runsValue)) ? 0 : parseInt(runsValue);
    this.extras = parseInt(data.extra || data.extras || 0);
    this.isWicket = Boolean(data.is_wicket || data.isWicket || data.event === 'dismissal' || data.event === 'wicket' || data.score === 'w');
    
    // Player information
    this.batsman = this.normalizeBatsman(data.batsman || data.batsman_id);
    this.bowler = this.normalizeBowler(data.bowler || data.bowler_id);
    
    // Score context
    this.score = this.normalizeScore(data.score);
    
    // Ball type flags
    this.isNoball = Boolean(data.noball || data.is_noball);
    this.isWide = Boolean(data.wideball || data.is_wide);
    this.isFour = Boolean(data.four || data.is_four);
    this.isSix = Boolean(data.six || data.is_six);
    
    // Extras detection
    this.byeRuns = parseInt(data.bye_run || 0);
    this.legByeRuns = parseInt(data.legbye_run || 0);
    this.noballRuns = parseInt(data.noball_run || 0);
    this.wideRuns = parseInt(data.wide_run || 0);
    
    // Commentary and event data
    this.commentary = data.commentary || data.text || '';
    this.event = data.event || this.determineEventType();
    this.timestamp = data.timestamp || new Date().toISOString();
    
    // Advanced data
    this.ballType = this.classifyBallType();
    this.significance = this.calculateSignificance();
    this.context = data.context || {};
    
    // Filler content support
    this.isFiller = Boolean(data.isFiller);
    this.fillerType = data.fillerType || null;
    this.mplAdType = data.mplAdType || null;
    this.mplQuestionType = data.mplQuestionType || null;
    this.description = data.description || '';
    
    // Original data for reference
    this.originalData = data;
    
    // Metadata
    this.createdAt = new Date();
    
    this.validate();
  }

  /**
   * Normalize batsman data
   */
  normalizeBatsman(batsmanData) {
    if (!batsmanData) return null;
    
    if (typeof batsmanData === 'string' || typeof batsmanData === 'number') {
      return {
        id: batsmanData,
        name: null,
        shortName: null
      };
    }
    
    return {
      id: batsmanData.pid || batsmanData.batsman_id || batsmanData.id,
      name: batsmanData.name || batsmanData.title || null,
      shortName: batsmanData.short_name || batsmanData.shortName || null
    };
  }

  /**
   * Normalize bowler data
   */
  normalizeBowler(bowlerData) {
    if (!bowlerData) return null;
    
    if (typeof bowlerData === 'string' || typeof bowlerData === 'number') {
      return {
        id: bowlerData,
        name: null,
        shortName: null
      };
    }
    
    return {
      id: bowlerData.pid || bowlerData.bowler_id || bowlerData.id,
      name: bowlerData.name || bowlerData.title || null,
      shortName: bowlerData.short_name || bowlerData.shortName || null
    };
  }

  /**
   * Normalize score data
   */
  normalizeScore(scoreData) {
    if (!scoreData) {
      return {
        runs: 0,
        wickets: 0,
        overs: this.over + (this.ball / 6)
      };
    }
    
    if (typeof scoreData === 'number') {
      return {
        runs: scoreData,
        wickets: 0,
        overs: this.over + (this.ball / 6)
      };
    }
    
    return {
      runs: parseInt(scoreData.runs || scoreData.team_runs || 0),
      wickets: parseInt(scoreData.wickets || scoreData.team_wickets || 0),
      overs: parseFloat(scoreData.overs || (this.over + (this.ball / 6)))
    };
  }

  /**
   * Determine event type from ball data
   */
  determineEventType() {
    if (this.isWicket) return 'wicket';
    if (this.isSix) return 'six';
    if (this.isFour) return 'four';
    if (this.isNoball) return 'noball';
    if (this.isWide) return 'wide';
    if (this.runs === 0) return 'dot';
    return 'run';
  }

  /**
   * Classify ball type for commentary (comprehensive like React component)
   */
  classifyBallType() {
    // Handle filler content types
    if (this.isFiller && this.fillerType) {
      return this.fillerType;
    }
    
    // Wicket variations
    if (this.isWicket) {
      if (this.isNoball) return 'wicket_noball';  // Free hit wicket
      return 'wicket';
    }
    
    // No-ball variations
    if (this.isNoball) {
      if (this.isSix) return 'six_noball';
      if (this.isFour) return 'boundary_noball';
      if (this.runs > 0) return 'runs_noball';
      return 'noball';
    }
    
    // Wide variations
    if (this.isWide) {
      if (this.isFour) return 'boundary_wide';
      if (this.runs > 1) return 'runs_wide';
      return 'wide';
    }
    
    // Bye/Leg-bye variations
    if (this.isBye()) {
      if (this.isFour) return 'boundary_bye';
      return 'bye';
    }
    if (this.isLegBye()) {
      if (this.isFour) return 'boundary_legbye';
      return 'legbye';
    }
    
    // Regular boundaries
    if (this.isSix) return 'six';
    if (this.isFour) return 'boundary';
    
    // Regular runs
    if (this.runs === 0) return 'dot';
    if (this.runs === 1) return 'single';
    if (this.runs === 2) return 'double';
    if (this.runs === 3) return 'triple';
    return 'run';
  }

  /**
   * Calculate ball significance for commentary prioritization
   */
  calculateSignificance() {
    // Filler content has different significance logic
    if (this.isFiller) {
      switch (this.fillerType) {
        case 'mpl_ad':
        case 'mpl_opinion_question':
          return 3; // Medium-high significance for commercial content
        case 'match_summary':
        case 'over_summary':
          return 4; // High significance for match analysis
        default:
          return 2; // Standard significance for other filler
      }
    }
    
    let significance = 1; // Base significance
    
    // High significance events
    if (this.isWicket) significance += 4;
    if (this.isSix) significance += 3;
    if (this.isFour) significance += 2;
    
    // Context-based significance
    if (this.over < 6) significance += 1; // Powerplay
    if (this.over >= 16) significance += 2; // Death overs
    if (this.runs === 0 && this.over < 6) significance += 1; // Powerplay dots
    
    // Match situation significance
    if (this.score && this.score.wickets >= 8) significance += 1; // Tail-enders
    
    return Math.min(significance, 5); // Cap at 5
  }

  /**
   * Validate ball data
   */
  validate() {
    if (!this.ballId) {
      throw new ValidationError('Ball ID is required', 'ballId');
    }
    
    if (this.over < 0) {
      throw new ValidationError('Over number cannot be negative', 'over', this.over);
    }
    
    if (this.ball < 1 || this.ball > 6) {
      throw new ValidationError('Ball number must be between 1 and 6', 'ball', this.ball);
    }
    
    if (this.runs < 0) {
      throw new ValidationError('Runs cannot be negative', 'runs', this.runs);
    }
  }

  /**
   * Get over and ball formatted (e.g., "5.3")
   */
  getOverBall() {
    return `${this.over}.${this.ball}`;
  }

  /**
   * Get ball description
   */
  getDescription() {
    const batsmanName = this.batsman?.shortName || this.batsman?.name || 'Batsman';
    const bowlerName = this.bowler?.shortName || this.bowler?.name || 'Bowler';
    
    let description = `${bowlerName} to ${batsmanName}`;
    
    if (this.isWicket) {
      description += ' - WICKET!';
    } else if (this.isSix) {
      description += ' - SIX!';
    } else if (this.isFour) {
      description += ' - FOUR!';
    } else if (this.runs === 0) {
      description += ' - dot ball';
    } else {
      description += ` - ${this.runs} run${this.runs === 1 ? '' : 's'}`;
    }
    
    return description;
  }

  /**
   * Check if ball is a boundary
   */
  isBoundary() {
    return this.isFour || this.isSix;
  }

  /**
   * Check if ball is an extra
   */
  isExtra() {
    return this.isNoball || this.isWide || this.extras > 0 || this.isBye() || this.isLegBye();
  }

  /**
   * Check if ball is a bye
   */
  isBye() {
    return this.byeRuns > 0;
  }

  /**
   * Check if ball is a leg bye
   */
  isLegBye() {
    return this.legByeRuns > 0;
  }

  /**
   * Check if ball is legal (counts toward over completion)
   */
  isLegal() {
    return !this.isNoball && !this.isWide;
  }

  /**
   * Get runs off the bat (excluding extras)
   */
  getRunsOffBat() {
    if (this.isWide) return 0; // Wide balls don't count runs off bat
    return this.runs - this.extras;
  }

  /**
   * Get total runs (including extras)
   */
  getTotalRuns() {
    return this.runs + this.extras;
  }

  /**
   * Check if this ball ends the over
   */
  endsOver() {
    return this.ball === 6 && !this.isWide && !this.isNoball;
  }

  /**
   * Get commentary context
   */
  getCommentaryContext() {
    return {
      ball: {
        id: this.ballId,
        over: this.over,
        ball: this.ball,
        runs: this.runs,
        type: this.ballType,
        significance: this.significance
      },
      players: {
        batsman: this.batsman,
        bowler: this.bowler
      },
      score: this.score,
      situation: {
        isWicket: this.isWicket,
        isBoundary: this.isBoundary(),
        isExtra: this.isExtra(),
        endsOver: this.endsOver()
      }
    };
  }

  /**
   * Convert to JSON
   */
  toJSON() {
    return {
      ballId: this.ballId,
      over: this.over,
      ball: this.ball,
      runs: this.runs,
      extras: this.extras,
      isWicket: this.isWicket,
      batsman: this.batsman,
      bowler: this.bowler,
      score: this.score,
      isNoball: this.isNoball,
      isWide: this.isWide,
      isFour: this.isFour,
      isSix: this.isSix,
      commentary: this.commentary,
      event: this.event,
      timestamp: this.timestamp,
      ballType: this.ballType,
      significance: this.significance,
      context: this.context,
      isFiller: this.isFiller,
      fillerType: this.fillerType,
      mplAdType: this.mplAdType,
      mplQuestionType: this.mplQuestionType,
      description: this.description,
      createdAt: this.createdAt
    };
  }

  /**
   * Create from API response
   */
  static fromAPIResponse(apiData) {
    return new Ball(apiData);
  }

  /**
   * Create from commentary data
   */
  static fromCommentaryData(commentaryData) {
    return new Ball({
      ball_id: commentaryData.event_id,
      over: commentaryData.over,
      ball: commentaryData.ball,
      runs: commentaryData.run || 0,
      batsman_id: commentaryData.batsman_id,
      bowler_id: commentaryData.bowler_id,
      commentary: commentaryData.commentary || commentaryData.text,
      timestamp: commentaryData.timestamp,
      event: commentaryData.event,
      noball: commentaryData.noball,
      wideball: commentaryData.wideball,
      four: commentaryData.four,
      six: commentaryData.six
    });
  }
}

module.exports = Ball;