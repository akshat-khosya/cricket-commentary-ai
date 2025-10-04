/**
 * Match Entity
 * 
 * Core domain entity representing a cricket match with all its data and behavior.
 * Encapsulates match state, validation, and business rules.
 */

const { ValidationError, InvalidMatchStateError } = require('../../shared/errors/DomainErrors');

class Match {
  constructor(data = {}) {
    this.id = data.id || data.match_id;
    this.title = data.title || '';
    this.shortTitle = data.short_title || data.shortTitle || '';
    this.subtitle = data.subtitle || '';
    this.format = data.format_str || data.format || 'Unknown';
    this.status = data.status_str || data.status || 'Unknown';
    this.statusNote = data.status_note || data.statusNote || '';
    this.startTime = data.date_start || data.startTime || null;
    this.endTime = data.date_end || data.endTime || null;
    
    // Competition information
    this.competition = data.competition ? {
      id: data.competition.cid || data.competition.id,
      title: data.competition.title || '',
      type: data.competition.type || '',
      category: data.competition.category || '',
      season: data.competition.season || ''
    } : null;

    // Teams
    this.teamA = data.teama || data.teamA || null;
    this.teamB = data.teamb || data.teamB || null;

    // Venue information
    this.venue = data.venue ? {
      id: data.venue.venue_id || data.venue.id,
      name: data.venue.name || '',
      location: data.venue.location || '',
      country: data.venue.country || '',
      timezone: data.venue.timezone || ''
    } : null;

    // Weather conditions
    this.weather = data.weather ? {
      type: data.weather.weather || '',
      description: data.weather.weather_desc || '',
      temperature: data.weather.temp || null,
      humidity: data.weather.humidity || null,
      windSpeed: data.weather.wind_speed || null,
      visibility: data.weather.visibility || null,
      clouds: data.weather.clouds || null
    } : null;

    // Pitch conditions
    this.pitch = data.pitch ? {
      condition: data.pitch.pitch_condition || '',
      batting: data.pitch.batting_condition || '',
      paceBowling: data.pitch.pace_bowling_condition || '',
      spinBowling: data.pitch.spine_bowling_condition || ''
    } : null;

    // Toss information
    this.toss = data.toss ? {
      text: data.toss.text || '',
      winner: data.toss.winner || null,
      decision: data.toss.decision || null
    } : null;

    // Match result
    this.result = data.result || '';
    this.winMargin = data.win_margin || data.winMargin || '';
    this.winningTeamId = data.winning_team_id || data.winningTeamId || null;

    // Live data
    this.liveInning = data.live_inning_number || data.liveInning || null;
    this.currentOver = data.current_over || data.currentOver || '';
    this.previousOver = data.previous_over || data.previousOver || '';

    // Additional metadata
    this.verified = data.verified === 'true' || data.verified === true;
    this.commentary = data.commentary === 1 || data.commentary === true;
    this.wagon = data.wagon === 1 || data.wagon === true;

    // Timestamps
    this.createdAt = data.createdAt || new Date();
    this.updatedAt = data.updatedAt || new Date();

    this.validate();
  }

  /**
   * Validate match data
   */
  validate() {
    if (!this.id) {
      throw new ValidationError('Match ID is required', 'id');
    }

    if (!this.title) {
      throw new ValidationError('Match title is required', 'title');
    }

    // Validate date format if provided
    if (this.startTime && !this.isValidDate(this.startTime)) {
      throw new ValidationError('Invalid start time format', 'startTime', this.startTime);
    }

    if (this.endTime && !this.isValidDate(this.endTime)) {
      throw new ValidationError('Invalid end time format', 'endTime', this.endTime);
    }
  }

  /**
   * Check if date is valid
   */
  isValidDate(dateString) {
    const date = new Date(dateString);
    return !isNaN(date.getTime());
  }

  /**
   * Get match display name
   */
  getDisplayName() {
    return this.shortTitle || this.title;
  }

  /**
   * Get formatted match title
   */
  getFormattedTitle() {
    if (this.teamA && this.teamB) {
      return `${this.teamA.short_name || this.teamA.name} vs ${this.teamB.short_name || this.teamB.name}`;
    }
    return this.getDisplayName();
  }

  /**
   * Check if match is live
   */
  isLive() {
    return this.status?.toLowerCase().includes('live') || this.status?.toLowerCase() === 'ongoing';
  }

  /**
   * Check if match is completed
   */
  isCompleted() {
    return this.status?.toLowerCase().includes('completed') || this.status?.toLowerCase() === 'finished';
  }

  /**
   * Check if match is scheduled
   */
  isScheduled() {
    return this.status?.toLowerCase().includes('scheduled') || this.status?.toLowerCase() === 'upcoming';
  }

  /**
   * Get match phase based on current state
   */
  getMatchPhase() {
    if (this.isCompleted()) return 'completed';
    if (this.isScheduled()) return 'scheduled';
    if (this.isLive()) return 'live';
    return 'unknown';
  }

  /**
   * Get team by ID
   */
  getTeamById(teamId) {
    if (this.teamA && (this.teamA.team_id === teamId || this.teamA.tid === teamId)) {
      return this.teamA;
    }
    if (this.teamB && (this.teamB.team_id === teamId || this.teamB.tid === teamId)) {
      return this.teamB;
    }
    return null;
  }

  /**
   * Get opposing team
   */
  getOpposingTeam(teamId) {
    if (this.teamA && (this.teamA.team_id === teamId || this.teamA.tid === teamId)) {
      return this.teamB;
    }
    if (this.teamB && (this.teamB.team_id === teamId || this.teamB.tid === teamId)) {
      return this.teamA;
    }
    return null;
  }

  /**
   * Get match context for commentary
   */
  getCommentaryContext() {
    const context = {
      match: {
        id: this.id,
        title: this.getFormattedTitle(),
        format: this.format,
        status: this.status,
        phase: this.getMatchPhase()
      }
    };

    if (this.venue) {
      context.venue = {
        name: this.venue.name,
        location: this.venue.location,
        country: this.venue.country
      };
    }

    if (this.weather) {
      context.weather = {
        type: this.weather.type,
        temperature: this.weather.temperature,
        conditions: this.weather.description
      };
    }

    if (this.pitch) {
      context.pitch = {
        condition: this.pitch.condition,
        batting: this.pitch.batting,
        bowling: `Pace: ${this.pitch.paceBowling}, Spin: ${this.pitch.spinBowling}`
      };
    }

    if (this.competition) {
      context.competition = {
        name: this.competition.title,
        type: this.competition.type,
        category: this.competition.category
      };
    }

    if (this.toss) {
      context.toss = {
        winner: this.getTeamById(this.toss.winner)?.name || 'Unknown',
        decision: this.toss.decision === 1 ? 'bat' : 'bowl',
        text: this.toss.text
      };
    }

    return context;
  }

  /**
   * Update match data
   */
  update(data = {}) {
    // Update mutable fields
    if (data.status) this.status = data.status;
    if (data.status_note) this.statusNote = data.status_note;
    if (data.live_inning_number) this.liveInning = data.live_inning_number;
    if (data.current_over) this.currentOver = data.current_over;
    if (data.previous_over) this.previousOver = data.previous_over;
    if (data.result) this.result = data.result;
    if (data.win_margin) this.winMargin = data.win_margin;
    if (data.winning_team_id) this.winningTeamId = data.winning_team_id;

    this.updatedAt = new Date();
    this.validate();
  }

  /**
   * Convert to JSON
   */
  toJSON() {
    return {
      id: this.id,
      title: this.title,
      shortTitle: this.shortTitle,
      subtitle: this.subtitle,
      format: this.format,
      status: this.status,
      statusNote: this.statusNote,
      startTime: this.startTime,
      endTime: this.endTime,
      competition: this.competition,
      teamA: this.teamA,
      teamB: this.teamB,
      venue: this.venue,
      weather: this.weather,
      pitch: this.pitch,
      toss: this.toss,
      result: this.result,
      winMargin: this.winMargin,
      winningTeamId: this.winningTeamId,
      liveInning: this.liveInning,
      currentOver: this.currentOver,
      previousOver: this.previousOver,
      verified: this.verified,
      commentary: this.commentary,
      wagon: this.wagon,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt
    };
  }

  /**
   * Create from API response
   */
  static fromAPIResponse(apiData) {
    return new Match(apiData);
  }
}

module.exports = Match;