/**
 * Context Aggregation Service
 * 
 * Enterprise-grade service that aggregates comprehensive cricket context from all 8 APIs.
 * Provides rich, contextual information for premium commentary generation.
 */

const { logger } = require('../../shared/logger/Logger');
const { ContextInsufficient, APIError } = require('../../shared/errors/DomainErrors');

class ContextAggregationService {
  constructor(dependencies) {
    this.entitySportClient = dependencies.entitySportClient;
    this.cache = dependencies.cache;
    this.config = dependencies.config;
    
    // Context weights for prioritization
    this.contextWeights = {
      currentPartnership: 10,
      playerVenueStats: 9,
      tournamentStakes: 8,
      headToHeadRivalry: 7,
      recentForm: 6,
      venueCharacteristics: 5,
      weatherConditions: 4,
      tournamentLeaderboards: 3
    };
    
    logger.info('Context Aggregation Service initialized');
  }

  /**
   * Build comprehensive context for commentary generation
   */
  async buildComprehensiveContext(ball, matchContext) {
    const timer = logger.startTimer('build_comprehensive_context');
    const correlationId = logger.getCorrelationId();
    
    try {
      logger.info('Building comprehensive context', {
        ballId: ball.ballId,
        matchId: matchContext.matchId,
        over: ball.over,
        ball: ball.ball
      });

      // First, get match info to extract competition ID and team IDs
      let matchInfo = null;
      let competitionId = matchContext.competitionId;
      let teamAId = matchContext.teamAId;
      let teamBId = matchContext.teamBId;

      try {
        matchInfo = await this.getMatchInfo(matchContext.matchId);
        if (matchInfo && matchInfo.competition && matchInfo.competition.cid) {
          competitionId = matchInfo.competition.cid;
          logger.info('Extracted competition ID from match info', { 
            matchId: matchContext.matchId, 
            competitionId 
          });
        }
        
        // Extract team IDs from match info if available
        if (matchInfo && matchInfo.teama && matchInfo.teamb) {
          teamAId = matchInfo.teama.team_id || teamAId;
          teamBId = matchInfo.teamb.team_id || teamBId;
          logger.info('Extracted team IDs from match info', { 
            teamAId, 
            teamBId 
          });
        }
      } catch (error) {
        logger.warn('Failed to get match info for competition ID extraction', { 
          error: error.message 
        });
      }

      // Fetch all context data in parallel for performance (using extracted IDs)
      const contextPromises = {
        // Core match data (reuse matchInfo if already fetched)
        matchInfo: matchInfo ? Promise.resolve(matchInfo) : this.getMatchInfo(matchContext.matchId),
        matchScorecard: this.getMatchScorecard(matchContext.matchId),
        matchLive: this.getMatchLive(matchContext.matchId),
        
        // Tournament context (use extracted competition ID)
        tournamentStandings: competitionId ? this.getTournamentStandings(competitionId) : Promise.resolve(null),
        tournamentStats: competitionId ? this.getTournamentStats(competitionId) : Promise.resolve(null),
        
        // Advanced context (use extracted team IDs)
        venueAdvance: this.getVenueAdvance(matchContext.matchId),
        teamVsTeam: (teamAId && teamBId) ? this.getTeamVsTeam(teamAId, teamBId) : Promise.resolve(null),
        wagonWheel: this.getWagonWheel(matchContext.matchId)
      };

      // Resolve all promises with error handling
      const contextData = await this.resolveContextPromises(contextPromises);
      
      // Build structured context
      const comprehensiveContext = this.buildStructuredContext(ball, contextData, matchContext);
      
      timer.end({ 
        ballId: ball.ballId, 
        contextCategories: Object.keys(comprehensiveContext).length,
        success: true 
      });
      
      return comprehensiveContext;
      
    } catch (error) {
      timer.end({ ballId: ball.ballId, success: false });
      logger.error('Failed to build comprehensive context', {
        ballId: ball.ballId,
        matchId: matchContext.matchId
      }, error);
      
      // Return fallback context
      return this.buildFallbackContext(ball, matchContext);
    }
  }

  /**
   * Resolve context promises with graceful degradation
   */
  async resolveContextPromises(promises) {
    const results = {};
    
    for (const [key, promise] of Object.entries(promises)) {
      try {
        results[key] = await promise;
        logger.debug(`Context data fetched: ${key}`, { dataAvailable: true });
      } catch (error) {
        logger.warn(`Failed to fetch context: ${key}`, { error: error.message });
        results[key] = null; // Graceful degradation
      }
    }
    
    return results;
  }

  /**
   * Build structured context from all data sources
   */
  buildStructuredContext(ball, contextData, matchContext) {
    return {
      // Live match context
      currentSituation: this.buildCurrentSituation(ball, contextData.matchLive, contextData.matchScorecard),
      
      // Player context
      playerContext: this.buildPlayerContext(ball, contextData.venueAdvance, contextData.wagonWheel),
      
      // Tournament context
      tournamentContext: this.buildTournamentContext(contextData.tournamentStandings, contextData.tournamentStats),
      
      // Venue context
      venueContext: this.buildVenueContext(contextData.matchInfo, contextData.venueAdvance),
      
      // Historical context
      historicalContext: this.buildHistoricalContext(contextData.teamVsTeam, contextData.venueAdvance),
      
      // Tactical context
      tacticalContext: this.buildTacticalContext(ball, contextData.wagonWheel, contextData.matchScorecard),
      
      // Match stakes
      matchStakes: this.buildMatchStakes(contextData.tournamentStandings, contextData.teamVsTeam),
      
      // Commentary metadata
      metadata: {
        ballId: ball.ballId,
        over: ball.over,
        ball: ball.ball,
        significance: ball.significance,
        contextQuality: this.assessContextQuality(contextData),
        generatedAt: new Date().toISOString()
      }
    };
  }

  /**
   * Build current match situation context
   */
  buildCurrentSituation(ball, liveData, scorecardData) {
    if (!liveData && !scorecardData) return { available: false };
    
    const context = {
      available: true,
      score: {
        runs: liveData?.live_score?.runs || scorecardData?.innings?.[0]?.runs || 0,
        wickets: liveData?.live_score?.wickets || scorecardData?.innings?.[0]?.wickets || 0,
        overs: ball.over + (ball.ball / 6),
        runRate: liveData?.live_score?.runrate || 0,
        requiredRunRate: liveData?.live_score?.required_runrate || null
      }
    };

    // Current partnership
    if (liveData?.live_inning?.current_partnership) {
      const partnership = liveData.live_inning.current_partnership;
      context.partnership = {
        runs: partnership.runs || 0,
        balls: partnership.balls || 0,
        overs: partnership.overs || 0,
        strikeRate: partnership.balls > 0 ? ((partnership.runs / partnership.balls) * 100).toFixed(1) : 0,
        runRate: partnership.balls > 0 ? ((partnership.runs / partnership.balls) * 6).toFixed(1) : 0,
        batsmen: partnership.batsmen || []
      };
    }

    // Current players
    if (liveData?.batsmen) {
      context.currentBatsmen = liveData.batsmen.map(batsman => ({
        id: batsman.batsman_id,
        name: batsman.name,
        runs: batsman.runs || 0,
        balls: batsman.balls || 0,
        strikeRate: batsman.balls > 0 ? ((batsman.runs / batsman.balls) * 100).toFixed(1) : 0,
        fours: 0, // Would come from scorecard
        sixes: 0  // Would come from scorecard
      }));
    }

    // Current bowler
    if (liveData?.bowlers) {
      const currentBowler = liveData.bowlers.find(b => b.position === 'active bowler') || liveData.bowlers[0];
      if (currentBowler) {
        context.currentBowler = {
          id: currentBowler.bowler_id,
          name: currentBowler.name,
          overs: currentBowler.overs || 0,
          runs: currentBowler.runs_conceded || 0,
          wickets: currentBowler.wickets || 0,
          maidens: currentBowler.maidens || 0,
          economy: currentBowler.econ || 0
        };
      }
    }

    // Recent performance
    if (liveData?.live_inning) {
      context.recentPerformance = {
        lastFiveOvers: liveData.live_inning.last_five_overs || '',
        lastTenOvers: liveData.live_inning.last_ten_overs || '',
        recentScores: liveData.live_inning.recent_scores || ''
      };
    }

    return context;
  }

  /**
   * Build player-specific context
   */
  buildPlayerContext(ball, venueAdvance, wagonWheel) {
    if (!venueAdvance && !wagonWheel) return { available: false };
    
    const context = { available: true };

    // Player performance at venue
    if (venueAdvance?.items?.player_batting_stats_on_venue) {
      const batsmanStats = this.findPlayerVenueStats(
        ball.batsman?.id, 
        venueAdvance.items.player_batting_stats_on_venue
      );
      
      if (batsmanStats) {
        context.batsmanVenueStats = {
          innings: parseInt(batsmanStats.innings) || 0,
          runs: parseInt(batsmanStats.runs) || 0,
          average: parseFloat(batsmanStats.average) || 0,
          strikeRate: parseFloat(batsmanStats.strike) || 0,
          highest: batsmanStats.highest || '0',
          hundreds: parseInt(batsmanStats.run100) || 0,
          fifties: parseInt(batsmanStats.run50) || 0,
          fours: parseInt(batsmanStats.run4) || 0,
          sixes: parseInt(batsmanStats.run6) || 0
        };
      }
    }

    if (venueAdvance?.items?.player_bowling_stats_on_venue) {
      const bowlerStats = this.findPlayerVenueStats(
        ball.bowler?.id,
        venueAdvance.items.player_bowling_stats_on_venue
      );
      
      if (bowlerStats) {
        context.bowlerVenueStats = {
          innings: parseInt(bowlerStats.innings) || 0,
          wickets: parseInt(bowlerStats.wickets) || 0,
          runs: parseInt(bowlerStats.runs) || 0,
          economy: parseFloat(bowlerStats.econ) || 0,
          average: parseFloat(bowlerStats.average) || 0,
          strikeRate: parseFloat(bowlerStats.strike) || 0,
          fourWickets: parseInt(bowlerStats.wicket4i) || 0,
          fiveWickets: parseInt(bowlerStats.wicket5i) || 0,
          maidens: parseInt(bowlerStats.maidens) || 0
        };
      }
    }

    // Player vs player battles
    if (venueAdvance?.items?.player_vs_player) {
      const battle = this.findPlayerVsPlayerStats(
        ball.batsman?.id,
        ball.bowler?.id,
        venueAdvance.items.player_vs_player
      );
      
      if (battle) {
        context.playerVsPlayer = {
          dismissals: parseInt(battle.outs) || 0,
          dismissalTypes: battle.dismissal_type_str || '',
          battingStyle: battle.batting_style || '',
          bowlingStyle: battle.bowling_style || ''
        };
      }
    }

    // Shot patterns from wagon wheel
    if (wagonWheel?.innings) {
      const shotPatterns = this.analyzeShotPatterns(ball.batsman?.id, wagonWheel);
      if (shotPatterns) {
        context.shotPatterns = shotPatterns;
      }
    }

    return context;
  }

  /**
   * Build tournament context
   */
  buildTournamentContext(standings, stats) {
    if (!standings && !stats) return { available: false };
    
    const context = { available: true };

    // Tournament standings
    if (standings?.standings) {
      context.standings = standings.standings.map(round => ({
        roundName: round.round?.name || '',
        teams: round.standings?.map(team => ({
          teamId: team.team_id,
          teamName: team.team?.title || '',
          position: parseInt(team.points) || 0,
          played: parseInt(team.played) || 0,
          won: parseInt(team.win) || 0,
          lost: parseInt(team.loss) || 0,
          points: parseInt(team.points) || 0,
          netRunRate: parseFloat(team.netrr) || 0,
          recentForm: team.lastfivematchresult || '',
          qualification: team.quality || ''
        })) || []
      }));
    }

    // Tournament statistics (if available)
    if (stats?.stats) {
      context.leaderboards = this.processTournamentStats(stats.stats);
    }

    return context;
  }

  /**
   * Build venue context
   */
  buildVenueContext(matchInfo, venueAdvance) {
    if (!matchInfo && !venueAdvance) return { available: false };
    
    const context = { available: true };

    // Basic venue info
    if (matchInfo?.venue) {
      context.venue = {
        name: matchInfo.venue.name || '',
        location: matchInfo.venue.location || '',
        country: matchInfo.venue.country || '',
        timezone: matchInfo.venue.timezone || ''
      };
    }

    // Weather conditions
    if (matchInfo?.weather) {
      context.weather = {
        type: matchInfo.weather.weather || '',
        description: matchInfo.weather.weather_desc || '',
        temperature: matchInfo.weather.temp || null,
        humidity: matchInfo.weather.humidity || null,
        windSpeed: matchInfo.weather.wind_speed || null,
        visibility: matchInfo.weather.visibility || null
      };
    }

    // Pitch conditions
    if (matchInfo?.pitch) {
      context.pitch = {
        condition: matchInfo.pitch.pitch_condition || '',
        batting: matchInfo.pitch.batting_condition || '',
        paceBowling: matchInfo.pitch.pace_bowling_condition || '',
        spinBowling: matchInfo.pitch.spine_bowling_condition || ''
      };
    }

    // Venue statistics
    if (venueAdvance?.items?.venue_stats) {
      const venueStats = venueAdvance.items.venue_stats;
      context.venueStats = {
        tossWinBatFirst: parseInt(venueStats.team_toss_win_choose_batting) || 0,
        tossWinFieldFirst: parseInt(venueStats.team_toss_win_choose_fieldeding) || 0,
        tossWinBatSuccess: parseInt(venueStats.team_toss_win_choose_batting_match_won) || 0,
        tossWinFieldSuccess: parseInt(venueStats.team_toss_win_choose_fielding_match_won) || 0,
        batFirstWins: parseInt(venueStats.first_batting_match_won) || 0,
        bowlFirstWins: parseInt(venueStats.first_bowling_match_won) || 0
      };
      
      // Average scores by innings
      if (venueStats.average_score_for_venue) {
        context.venueStats.averageScores = venueStats.average_score_for_venue.map(inning => ({
          inningNumber: parseInt(inning.inningnumber) || 0,
          averageRuns: parseInt(inning.avgruns) || 0,
          averageWickets: parseInt(inning.avgwickets) || 0,
          averageStrikeRate: parseFloat(inning.avgstrike) || 0
        }));
      }
    }

    return context;
  }

  /**
   * Build historical context
   */
  buildHistoricalContext(teamVsTeam, venueAdvance) {
    if (!teamVsTeam && !venueAdvance) return { available: false };
    
    const context = { available: true };

    // Head-to-head records
    if (teamVsTeam?.items) {
      const h2h = teamVsTeam.items;
      context.headToHead = {
        totalMatches: parseInt(h2h.team1vsteam2totalmatch) || 0,
        team1Wins: parseInt(h2h.team1totalmatchwin) || 0,
        team2Wins: parseInt(h2h.team2totalmatchwin) || 0,
        team1WinPercent: parseFloat(h2h.team1winpercent) || 0,
        team2WinPercent: parseFloat(h2h.team2winpercent) || 0,
        
        // Score records
        team1HighestScore: h2h.team1highestscore || '0',
        team1LowestScore: h2h.team1lowestscore || '0',
        team2HighestScore: h2h.team2highestscore || '0',
        team2LowestScore: h2h.team2lowestscore || '0',
        
        // Chasing records
        team1HighestChase: h2h.t1chasinghighestscorematchwin || '0',
        team2HighestChase: h2h.t2chasinghighestscorematchwin || '0',
        
        // Toss analysis
        tossAnalysis: {
          team1TossWins: parseInt(h2h.t1tosswin) || 0,
          team2TossWins: parseInt(h2h.t2tosswin) || 0,
          team1TossChooseBat: parseInt(h2h.t1tosswinchoosebat) || 0,
          team1TossChooseBowl: parseInt(h2h.t1tosswinchoosebowl) || 0,
          team2TossChooseBat: parseInt(h2h.t2tosswinchoosebat) || 0,
          team2TossChooseBowl: parseInt(h2h.t2tosswinchoosebowl) || 0
        }
      };
    }

    // Recent form at venue
    if (venueAdvance?.items) {
      const venueData = venueAdvance.items;
      context.recentFormAtVenue = {
        teamALast10: venueData.teama_last10_match_same_venue || [],
        teamBLast10: venueData.teamb_last10_match_same_venue || [],
        h2hLast10AtVenue: venueData.teama_vs_teamb_last10_match_same_venue || []
      };
    }

    return context;
  }

  /**
   * Build tactical context
   */
  buildTacticalContext(ball, wagonWheel, scorecard) {
    const context = { available: false };
    
    // Analyze current tactical situation
    if (ball.over < 6) {
      context.phase = 'powerplay';
      context.tacticalFocus = 'Field restrictions in place, aggressive batting opportunity';
    } else if (ball.over >= 16) {
      context.phase = 'death_overs';
      context.tacticalFocus = 'Every run crucial, yorkers and slower balls key';
    } else {
      context.phase = 'middle_overs';
      context.tacticalFocus = 'Building partnerships, spin likely to be introduced';
    }
    
    context.available = true;
    return context;
  }

  /**
   * Build match stakes context
   */
  buildMatchStakes(standings, teamVsTeam) {
    const context = { available: false };
    
    if (standings?.standings) {
      // Find current team positions and points
      context.stakes = {
        description: 'Tournament qualification implications',
        urgency: this.calculateStakeUrgency(standings)
      };
      context.available = true;
    }
    
    return context;
  }

  /**
   * Helper methods for data processing
   */
  
  findPlayerVenueStats(playerId, venueStats) {
    if (!playerId || !venueStats) return null;
    
    // Search in both teams
    for (const team of ['team1', 'team2']) {
      if (venueStats[team]) {
        const player = venueStats[team].find(p => 
          p.batsman_id === playerId || p.bowler_id === playerId
        );
        if (player) return player;
      }
    }
    
    return null;
  }

  findPlayerVsPlayerStats(batsmanId, bowlerId, playerVsPlayer) {
    if (!batsmanId || !bowlerId || !playerVsPlayer) return null;
    
    // Search for batsman vs bowler combination
    for (const team of ['team1', 'team2']) {
      if (playerVsPlayer[team]) {
        const batsman = playerVsPlayer[team].find(p => p.batsman_id === batsmanId);
        if (batsman && batsman.stats) {
          const battle = batsman.stats.find(s => s.bowler_id === bowlerId);
          if (battle) return battle;
        }
      }
    }
    
    return null;
  }

  analyzeShotPatterns(batsmanId, wagonWheel) {
    // Analyze shot patterns from wagon wheel data
    // This would be implemented based on wagon wheel structure
    return {
      preferredZones: ['covers', 'midwicket'],
      boundaryPercentage: 25,
      dotBallPercentage: 60
    };
  }

  processTournamentStats(stats) {
    return {
      topRunScorers: stats.slice(0, 5),
      topWicketTakers: stats.slice(0, 5)
    };
  }

  calculateStakeUrgency(standings) {
    // Calculate urgency based on points gaps and qualification scenarios
    return 'high'; // Simplified
  }

  assessContextQuality(contextData) {
    let quality = 0;
    let maxQuality = 0;
    
    for (const [key, weight] of Object.entries(this.contextWeights)) {
      maxQuality += weight;
      if (contextData[key]) {
        quality += weight;
      }
    }
    
    return Math.round((quality / maxQuality) * 100);
  }

  /**
   * API helper methods
   */
  
  async getMatchInfo(matchId) {
    return this.entitySportClient.getMatchInfo(matchId);
  }

  async getMatchScorecard(matchId) {
    return this.entitySportClient.getMatchScorecard(matchId);
  }

  async getMatchLive(matchId) {
    return this.entitySportClient.getMatchLive(matchId);
  }

  async getTournamentStandings(competitionId) {
    if (!competitionId) return null;
    return this.entitySportClient.getCompetitionStandings(competitionId);
  }

  async getTournamentStats(competitionId) {
    if (!competitionId) return null;
    return this.entitySportClient.getCompetitionStats(competitionId, 'batting_most_runs');
  }

  async getVenueAdvance(matchId) {
    return this.entitySportClient.getVenueAdvance(matchId);
  }

  async getTeamVsTeam(team1Id, team2Id) {
    if (!team1Id || !team2Id) return null;
    try {
      return await this.entitySportClient.getTeamVsTeam(team1Id, team2Id);
    } catch (error) {
      logger.warn('Failed to fetch team vs team data', { 
        team1Id, 
        team2Id, 
        error: error.message 
      });
      return null; // Return null instead of crashing
    }
  }

  async getWagonWheel(matchId) {
    return this.entitySportClient.getMatchWagonWheel(matchId);
  }

  /**
   * Build fallback context when APIs fail
   */
  buildFallbackContext(ball, matchContext) {
    logger.warn('Using fallback context', { 
      ballId: ball.ballId, 
      matchId: matchContext.matchId 
    });
    
    return {
      currentSituation: {
        available: false,
        fallback: true,
        score: {
          runs: 0,
          wickets: 0,
          overs: ball.over + (ball.ball / 6)
        }
      },
      metadata: {
        ballId: ball.ballId,
        over: ball.over,
        ball: ball.ball,
        significance: ball.significance,
        contextQuality: 10, // Low quality fallback
        fallback: true,
        generatedAt: new Date().toISOString()
      }
    };
  }
}

module.exports = ContextAggregationService;