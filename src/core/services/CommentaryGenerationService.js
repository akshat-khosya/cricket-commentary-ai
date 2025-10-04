/**
 * Commentary Generation Service
 * 
 * Main service that orchestrates comprehensive context aggregation, awareness management,
 * and AI-powered commentary generation to produce premium 25-30 second cricket commentary.
 */

const { logger } = require('../../shared/logger/Logger');
const { CommentaryError, AIServiceError } = require('../../shared/errors/DomainErrors');

class CommentaryGenerationService {
  constructor(dependencies) {
    this.contextAggregationService = dependencies.contextAggregationService;
    this.commentaryAwarenessManager = dependencies.commentaryAwarenessManager;
    this.commentaryHistoryManager = dependencies.commentaryHistoryManager;
    this.aiClient = dependencies.aiClient; // OpenAI or similar
    this.config = dependencies.config;
    
    // Commentary generation settings
    this.settings = {
      targetDuration: this.config.get('commentary.targetDuration') || 30, // seconds
      minDuration: this.config.get('commentary.minDuration') || 20,
      maxDuration: this.config.get('commentary.maxDuration') || 35,
      wordRate: this.config.get('commentary.wordRate') || 2.2, // words per second (65-70 words for 29s audio)
      maxTokens: this.config.get('commentary.maxTokens') || 200,
      temperature: this.config.get('commentary.temperature') || 0.8,
      topP: this.config.get('commentary.topP') || 0.9
    };
    
    // Commentary templates and patterns
    this.commentaryTemplates = this.initializeCommentaryTemplates();
    this.contextPriorities = this.initializeContextPriorities();
    
    logger.info('Commentary Generation Service initialized', {
      targetDuration: this.settings.targetDuration,
      wordRate: this.settings.wordRate
    });
  }

  /**
   * Generate comprehensive commentary for a ball
   */
  async generateCommentary(ball, matchContext) {
    const timer = logger.startTimer('generate_commentary');
    const correlationId = logger.getCorrelationId();
    
    try {
      logger.info('Starting commentary generation', {
        ballId: ball.ballId,
        over: ball.over,
        ball: ball.ball,
        significance: ball.significance,
        matchId: matchContext.matchId
      });

      // Step 1: Build comprehensive context
      const comprehensiveContext = await this.contextAggregationService.buildComprehensiveContext(
        ball, 
        matchContext
      );
      
      // Step 2: Get awareness guidance
      const awarenessGuidance = this.commentaryAwarenessManager.getAwarenessGuidance(
        ball, 
        comprehensiveContext
      );
      
      // Step 3: Get history context for better flow
      const historyContext = this.commentaryHistoryManager.buildContextForBall(ball, {
        depth: ball.significance >= 4 ? 'extended' : 'standard'
      });
      
      // Step 4: Generate commentary prompt with history
      const prompt = this.buildCommentaryPrompt(ball, comprehensiveContext, awarenessGuidance, historyContext);
      
      // Step 5: Generate commentary using AI
      const generatedCommentary = await this.generateWithAI(prompt, ball);
      
      // Step 6: Enhance and finalize commentary
      const finalCommentary = this.enhanceCommentary(generatedCommentary, ball, comprehensiveContext);
      
      // Step 7: Update awareness with new commentary
      const commentaryRecord = this.commentaryAwarenessManager.processNewCommentary(
        finalCommentary,
        ball,
        comprehensiveContext
      );
      
      // Step 8: Update history with new commentary
      this.commentaryHistoryManager.addBallToHistory(ball, finalCommentary, {
        contextUsed: awarenessGuidance.emphasis?.freshContexts || [],
        narrativeThemes: this.extractNarrativeThemes(ball, comprehensiveContext),
        contextQuality: comprehensiveContext.metadata?.contextQuality
      });
      
      // Step 9: Build result with metadata
      const result = this.buildCommentaryResult(
        finalCommentary,
        ball,
        comprehensiveContext,
        awarenessGuidance,
        commentaryRecord,
        historyContext
      );
      
      timer.end({ 
        ballId: ball.ballId, 
        commentaryLength: finalCommentary.length,
        wordCount: finalCommentary.split(' ').length,
        contextQuality: comprehensiveContext.metadata.contextQuality,
        success: true 
      });
      
      logger.info('Commentary generation completed', {
        ballId: ball.ballId,
        commentaryPreview: finalCommentary.substring(0, 100) + '...',
        wordCount: result.wordCount,
        estimatedDuration: result.estimatedDuration
      });
      
      return result;
      
    } catch (error) {
      timer.end({ ballId: ball.ballId, success: false });
      logger.error('Commentary generation failed', {
        ballId: ball.ballId,
        matchId: matchContext.matchId
      }, error);
      
      // Return fallback commentary
      return this.generateFallbackCommentary(ball, matchContext);
    }
  }

  /**
   * Build comprehensive commentary prompt
   */
  buildCommentaryPrompt(ball, context, guidance, historyContext = null) {
    const promptSections = [];
    
    // System context
    promptSections.push(this.buildSystemPrompt());
    
    // Current ball context
    promptSections.push(this.buildBallContext(ball));
    
    // Match situation
    if (context.currentSituation?.available) {
      promptSections.push(this.buildMatchSituationContext(context.currentSituation));
    }
    
    // Priority contexts based on guidance
    promptSections.push(...this.buildPriorityContexts(context, guidance));
    
    // History context for better flow
    if (historyContext) {
      promptSections.push(this.buildHistoryContextSection(historyContext));
    }
    
    // Awareness guidance
    promptSections.push(this.buildAwarenessSection(guidance));
    
    // Commentary requirements
    promptSections.push(this.buildCommentaryRequirements());
    
    return promptSections.join('\n\n');
  }

  /**
   * Build system prompt for AI
   */
  buildSystemPrompt() {
    return `You are a professional cricket commentator in the style of Tony Greig and Harsha Bhogle, generating premium live commentary with emotion, storytelling, and contextual depth.

Your task is to create engaging, emotionally varied commentary that tells the story behind each ball delivery.

EMOTIONAL VARIATION & TONE:
- Boundaries (4s/6s): Excited, energetic, celebratory tone
- Wickets: Dramatic, suspenseful, analytical of the dismissal
- Dot balls: Calm but insightful, building tension or praising defense
- Close calls: Tense, uncertain, descriptive of the action
- Match pressure: Vary intensity based on run rate, wickets, target

STORYTELLING ELEMENTS:
- Player form: "Smith has been struggling against spin today"
- Match situation: "Just 18 needed from 12 balls now, the pressure is mounting"
- Historical context: "That reminds me of his knock against Australia last year"
- Tactical insights: "The captain brings his field in, sensing a chance"
- Pressure points: "Every dot ball feels like an eternity for the batting side"

COMMENTARY STRUCTURE:
- Start with the immediate action
- Weave in WHY it matters (pressure, form, tactics)
- Add color commentary (pitch conditions, crowd reaction, body language)
- End with forward-looking tension or analysis

Key requirements:
- Generate exactly ${this.settings.targetDuration} seconds worth of commentary (approximately ${Math.round(this.settings.targetDuration * this.settings.wordRate)} words)
- Use natural, conversational cricket commentary language
- Incorporate context as storytelling, not fact-listing
- Create engaging narrative that flows like broadcast commentary
- Focus on the significance and emotion of the moment
- Avoid repetitive phrases and recently mentioned contexts`;
  }

  /**
   * Build ball context section
   */
  buildBallContext(ball) {
    // Handle multiple balls (including missed balls)
    if (ball.isMultiBall && ball.multipleBalls && ball.multipleBalls.length > 1) {
      return this.buildMultiBallContext(ball);
    }

    let context = `CURRENT BALL:
Over: ${ball.over}.${ball.ball}
Ball Type: ${ball.ballType}
Runs Scored: ${ball.runs}
Significance: ${ball.significance}/5`;

    if (ball.batsmanName) {
      context += `\nBatsman: ${ball.batsmanName}`;
    }
    if (ball.bowlerName) {
      context += `\nBowler: ${ball.bowlerName}`;
    }
    if (ball.description) {
      context += `\nDelivery: ${ball.description}`;
    }

    // Add emotional guidance and phrase suggestions
    context += this.addEmotionalGuidance(ball);
    context += this.addPhraseVariations(ball);

    return context;
  }

  /**
   * Build context for multiple balls including missed balls
   */
  buildMultiBallContext(ball) {
    const balls = ball.multipleBalls;
    const missedBalls = balls.filter(b => b.isMissedEvent);
    const currentBall = balls[balls.length - 1];
    
    let context = `MULTIPLE BALLS SEQUENCE:
Current Ball: Over ${currentBall.over}.${currentBall.ball}
Ball Type: ${currentBall.ballType}
Runs Scored: ${currentBall.runs}
Significance: ${currentBall.significance}/5`;

    if (missedBalls.length > 0) {
      context += `\n\nMISSED BALLS TO COVER:`;
      missedBalls.forEach(missed => {
        context += `\n- Over ${missed.over}.${missed.ball}: ${missed.ballType} (${missed.runs} runs)`;
      });
      context += `\n\nCOMBINED COMMENTARY INSTRUCTION:
- Briefly mention the missed deliveries: "In the previous deliveries..." or "Over the last few balls..."
- Focus mainly on the current ball action
- Create a flowing narrative that covers the sequence
- Don't describe each ball individually - weave them into one story`;
    }

    if (currentBall.batsmanName) {
      context += `\nCurrent Batsman: ${currentBall.batsmanName}`;
    }
    if (currentBall.bowlerName) {
      context += `\nCurrent Bowler: ${currentBall.bowlerName}`;
    }
    if (currentBall.description) {
      context += `\nCurrent Delivery: ${currentBall.description}`;
    }

    // Add emotional guidance for the primary (current) ball
    context += this.addEmotionalGuidance(currentBall);
    context += `\n\nMULTI-BALL GUIDANCE:
- Start with brief context of missed balls
- Focus energy on current ball
- Create seamless narrative flow
- Keep total length to 30 seconds (~66 words)`;

    return context;
  }

  /**
   * Add emotional guidance based on ball type and significance
   */
  addEmotionalGuidance(ball) {
    let guidance = `\n\nEMOTIONAL TONE GUIDANCE:`;
    
    switch (ball.ballType) {
      case 'boundary':
      case 'six':
        guidance += `\n- Use EXCITED, celebratory tone
- Emphasize the shot quality and timing
- Mention pressure release or momentum shift
- Include crowd reaction if significant`;
        break;
      
      case 'wicket':
        guidance += `\n- Use DRAMATIC, analytical tone
- Describe the dismissal in detail
- Analyze the bowling strategy that worked
- Mention impact on team's chances`;
        break;
      
      case 'dot':
      case 'normal':
        if (ball.runs === 0) {
          guidance += `\n- Use CALM but building tension
- Praise bowling accuracy or batting defense
- Mention pressure building or strategy
- Keep engagement despite no runs`;
        } else {
          guidance += `\n- Use BALANCED, analytical tone
- Focus on rotation of strike or tactics
- Mention field placement or game plan
- Build toward next ball anticipation`;
        }
        break;
      
      case 'wide':
      case 'no_ball':
        guidance += `\n- Use CRITICAL but constructive tone
- Analyze pressure on bowler
- Mention extra runs and momentum
- Focus on missed opportunity for bowling team`;
        break;
      
      default:
        guidance += `\n- Use PROFESSIONAL, engaging tone
- Match emotion to ball significance
- Focus on match situation and context`;
    }

    if (ball.significance >= 4) {
      guidance += `\n- HIGH SIGNIFICANCE: Extra drama and analysis needed
- Focus on why this ball matters to the match
- Use more detailed storytelling`;
    }

    return guidance;
  }

  /**
   * Add phrase variations to avoid repetition
   */
  addPhraseVariations(ball) {
    let variations = `\n\nPHRASE VARIATIONS (use these instead of repetitive language):`;
    
    switch (ball.ballType) {
      case 'boundary':
        variations += `\n- Instead of "good shot": magnificent stroke, superb timing, brilliant placement, exquisite drive, perfectly executed, sublime touch
- Instead of "four runs": races to the boundary, finds the gap perfectly, beats the field, pierces the covers, threads the needle`;
        break;
      
      case 'six':
        variations += `\n- Instead of "six": sails over the boundary, clears the rope with ease, massive hit, towering six, into the stands, way over the fielder
- Add power descriptions: muscled over, launches it high, sends it soaring, deposits it deep`;
        break;
      
      case 'dot':
        variations += `\n- Instead of "dot ball": no run, tight bowling, solid defense, watches it carefully, defends solidly, keeps it out
- For pressure: building the pressure, tightening the screws, making every ball count, keeping it tight`;
        break;
      
      case 'wicket':
        variations += `\n- Instead of "wicket": breakthrough, crucial dismissal, falls to, perishes to, departs for, makes the long walk back
- Drama: what a moment, superb bowling, perfectly set up, the trap was laid, persistence pays off`;
        break;
      
      default:
        variations += `\n- General: rotates the strike, nudges it around, works it into the gap, finds a single, keeps the scoreboard ticking
- Transitions: moving on, looking ahead, building pressure, maintaining momentum`;
    }

    return variations;
  }

  /**
   * Build match situation context
   */
  buildMatchSituationContext(situation) {
    let context = `MATCH SITUATION:
Score: ${situation.score.runs}/${situation.score.wickets} in ${situation.score.overs} overs`;

    if (situation.score.runRate) {
      context += `\nRun Rate: ${situation.score.runRate}`;
    }
    if (situation.score.requiredRunRate) {
      context += `\nRequired Rate: ${situation.score.requiredRunRate}`;
    }

    // Add pressure analysis
    context += this.addPressureAnalysis(situation);

    if (situation.partnership) {
      context += `\n\nCURRENT PARTNERSHIP:
Runs: ${situation.partnership.runs} in ${situation.partnership.balls} balls
Run Rate: ${situation.partnership.runRate}`;
      
      // Add partnership storytelling
      context += this.addPartnershipStory(situation.partnership);
    }

    if (situation.currentBatsmen && situation.currentBatsmen.length > 0) {
      context += `\n\nBATSMEN:`;
      situation.currentBatsmen.forEach(batsman => {
        context += `\n${batsman.name}: ${batsman.runs}(${batsman.balls}) SR: ${batsman.strikeRate}`;
        // Add form analysis
        context += this.addBatsmanFormContext(batsman);
      });
    }

    if (situation.currentBowler) {
      const bowler = situation.currentBowler;
      context += `\n\nCURRENT BOWLER:
${bowler.name}: ${bowler.overs}-${bowler.maidens}-${bowler.runs}-${bowler.wickets} (Econ: ${bowler.economy})`;
      // Add bowling analysis
      context += this.addBowlerAnalysis(bowler);
    }

    return context;
  }

  /**
   * Add pressure analysis to match situation
   */
  addPressureAnalysis(situation) {
    let analysis = `\n\nPRESSURE POINTS:`;
    
    if (situation.score.requiredRunRate && situation.score.runRate) {
      const rrr = parseFloat(situation.score.requiredRunRate);
      const cr = parseFloat(situation.score.runRate);
      
      if (rrr > cr + 2) {
        analysis += `\n- HIGH PRESSURE: Required rate significantly above current rate
- Every dot ball increases the pressure on the batting side
- Need boundaries to release pressure`;
      } else if (rrr > cr) {
        analysis += `\n- BUILDING PRESSURE: Required rate slightly ahead
- Need to accelerate without losing wickets
- Singles and doubles important`;
      } else {
        analysis += `\n- COMFORTABLE POSITION: Ahead of required rate
- Can afford some dot balls
- Bowling team needs wickets`;
      }
    }

    if (situation.score.wickets >= 7) {
      analysis += `\n- TAIL-END PRESSURE: Few wickets in hand
- Every ball crucial for batting team
- One more wicket could change the game`;
    }

    return analysis;
  }

  /**
   * Add partnership storytelling context
   */
  addPartnershipStory(partnership) {
    let story = ``;
    
    if (partnership.runs > 50) {
      story += `\n- STRONG PARTNERSHIP: Building well together
- Taking pressure off each other
- Finding boundaries when needed`;
    } else if (partnership.runs < 10) {
      story += `\n- NEW PARTNERSHIP: Still settling in
- Looking to build understanding
- Crucial phase for both batsmen`;
    }

    return story;
  }

  /**
   * Add batsman form context
   */
  addBatsmanFormContext(batsman) {
    let context = ``;
    
    if (batsman.strikeRate > 150) {
      context += ` (attacking mode)`;
    } else if (batsman.strikeRate < 80) {
      context += ` (playing cautiously)`;
    }
    
    if (batsman.runs > 50) {
      context += ` - well set, looking dangerous`;
    } else if (batsman.runs < 10) {
      context += ` - still getting his eye in`;
    }

    return context;
  }

  /**
   * Add bowler analysis context
   */
  addBowlerAnalysis(bowler) {
    let analysis = ``;
    
    if (bowler.economy > 8) {
      analysis += `\n- Under pressure, going for runs
- Needs to find his line and length
- Captain might consider a change`;
    } else if (bowler.economy < 6) {
      analysis += `\n- Excellent control, building pressure
- Making life difficult for batsmen
- Right on target with his plans`;
    }

    if (bowler.wickets >= 2) {
      analysis += `\n- In great rhythm, dangerous spell
- Batsmen need to be very careful`;
    }

    return analysis;
  }

  /**
   * Build priority contexts based on guidance
   */
  buildPriorityContexts(context, guidance) {
    const sections = [];
    
    // Add high-priority fresh contexts
    const priorities = guidance.priority?.slice(0, 3) || []; // Top 3 priorities
    
    priorities.forEach(priority => {
      switch (priority.type) {
        case 'tournament_stakes':
          if (context.tournamentContext?.available) {
            sections.push(this.buildTournamentContext(context.tournamentContext));
          }
          break;
        case 'historical_rivalry':
          if (context.historicalContext?.available) {
            sections.push(this.buildHistoricalContext(context.historicalContext));
          }
          break;
        case 'player_venue_performance':
          if (context.playerContext?.available) {
            sections.push(this.buildPlayerContext(context.playerContext));
          }
          break;
        case 'current_situation':
          // Already handled in main situation
          break;
      }
    });
    
    // Add venue context if fresh
    if (guidance.emphasis?.freshContexts?.includes('venue_stats') && context.venueContext?.available) {
      sections.push(this.buildVenueContext(context.venueContext));
    }
    
    return sections;
  }

  /**
   * Build tournament context
   */
  buildTournamentContext(tournament) {
    if (!tournament.standings || tournament.standings.length === 0) return '';
    
    let context = `TOURNAMENT CONTEXT:`;
    
    const standings = tournament.standings[0]; // First round standings
    if (standings && standings.teams) {
      context += `\nCurrent Standings:`;
      standings.teams.slice(0, 4).forEach((team, index) => {
        context += `\n${index + 1}. ${team.teamName}: ${team.points} pts (${team.won}W ${team.lost}L)`;
      });
    }
    
    return context;
  }

  /**
   * Build historical context
   */
  buildHistoricalContext(historical) {
    if (!historical.headToHead) return '';
    
    const h2h = historical.headToHead;
    let context = `HEAD-TO-HEAD RECORD:
Total Matches: ${h2h.totalMatches}
Team A Wins: ${h2h.team1Wins} (${h2h.team1WinPercent}%)
Team B Wins: ${h2h.team2Wins} (${h2h.team2WinPercent}%)`;

    if (h2h.team1HighestScore !== '0') {
      context += `\nHighest Scores: ${h2h.team1HighestScore} vs ${h2h.team2HighestScore}`;
    }

    return context;
  }

  /**
   * Build player context
   */
  buildPlayerContext(player) {
    let context = '';
    
    if (player.batsmanVenueStats) {
      const stats = player.batsmanVenueStats;
      context += `BATSMAN AT THIS VENUE:
${stats.runs} runs in ${stats.innings} innings
Average: ${stats.average}, Strike Rate: ${stats.strikeRate}
Boundaries: ${stats.fours} fours, ${stats.sixes} sixes`;
    }
    
    if (player.bowlerVenueStats) {
      const stats = player.bowlerVenueStats;
      if (context) context += '\n\n';
      context += `BOWLER AT THIS VENUE:
${stats.wickets} wickets in ${stats.innings} innings
Average: ${stats.average}, Economy: ${stats.economy}`;
    }
    
    if (player.playerVsPlayer) {
      const battle = player.playerVsPlayer;
      if (context) context += '\n\n';
      context += `PLAYER VS PLAYER:
Dismissals: ${battle.dismissals}`;
      if (battle.dismissalTypes) {
        context += `\nDismissal Types: ${battle.dismissalTypes}`;
      }
    }
    
    return context;
  }

  /**
   * Build venue context
   */
  buildVenueContext(venue) {
    let context = '';
    
    if (venue.venue) {
      context += `VENUE: ${venue.venue.name}`;
      if (venue.venue.location) {
        context += `, ${venue.venue.location}`;
      }
    }
    
    if (venue.weather) {
      context += `\n\nWEATHER CONDITIONS:
${venue.weather.type}`;
      if (venue.weather.temperature) {
        context += `, ${venue.weather.temperature}°C`;
      }
      if (venue.weather.description) {
        context += `\n${venue.weather.description}`;
      }
    }
    
    if (venue.pitch) {
      context += `\n\nPITCH CONDITIONS:
${venue.pitch.condition}`;
      if (venue.pitch.batting) {
        context += `\nBatting: ${venue.pitch.batting}`;
      }
    }
    
    if (venue.venueStats) {
      const stats = venue.venueStats;
      context += `\n\nVENUE STATISTICS:
Bat First Wins: ${stats.batFirstWins}
Bowl First Wins: ${stats.bowlFirstWins}`;
    }
    
    return context;
  }

  /**
   * Build awareness section
   */
  buildAwarenessSection(guidance) {
    let section = `COMMENTARY AWARENESS:`;
    
    if (guidance.avoidance?.phrases?.length > 0) {
      section += `\nAVOID these recently used phrases: ${guidance.avoidance.phrases.slice(0, 5).join(', ')}`;
    }
    
    if (guidance.avoidance?.contexts?.length > 0) {
      section += `\nAVOID mentioning these recently covered contexts: ${guidance.avoidance.contexts.map(c => c.context).join(', ')}`;
    }
    
    if (guidance.emphasis?.freshContexts?.length > 0) {
      section += `\nEMPHASIZE these fresh contexts: ${guidance.emphasis.freshContexts.join(', ')}`;
    }
    
    if (guidance.flow?.theme) {
      section += `\nNARRATIVE THEME: ${guidance.flow.theme}`;
    }
    
    if (guidance.flow?.connector) {
      section += `\nCONNECTOR SUGGESTION: "${guidance.flow.connector}"`;
    }
    
    return section;
  }

  /**
   * Build commentary requirements
   */
  buildCommentaryRequirements() {
    return `COMMENTARY REQUIREMENTS:
- Generate approximately ${Math.round(this.settings.targetDuration * this.settings.wordRate)} words (${this.settings.targetDuration} seconds at ${this.settings.wordRate} words/second)
- Use natural, flowing broadcast commentary language with emotion
- Match tone to ball significance: excited for boundaries, dramatic for wickets, analytical for dot balls
- Incorporate context as storytelling: "WHY this matters" not "WHAT happened"
- Add color commentary: pressure, body language, crowd reaction, tactical moves
- Use varied vocabulary: avoid repeating "good shot", "dot ball" - use alternatives
- Create narrative flow: setup → action → significance → forward tension
- End with compelling transition that builds anticipation for next ball
- Sound like Tony Greig/Harsha Bhogle: insightful, engaging, emotionally intelligent

EXAMPLE APPROACHES:
- Boundary: "Magnificent stroke! That's exactly what [player] needed after those three dot balls..."
- Dot ball: "Superb bowling, keeping it tight when every run counts. You can see the pressure building..."
- Wicket: "Oh, what a breakthrough! The bowling change has worked perfectly, and [team] are right back in this..."

Generate the commentary now:`;
  }

  /**
   * Build history context section for AI prompt
   */
  buildHistoryContextSection(historyContext) {
    let section = `COMMENTARY HISTORY & FLOW:`;
    
    // Recent balls for context
    if (historyContext.history?.recentBalls?.length > 0) {
      section += `\nRecent Balls:`;
      historyContext.history.recentBalls.forEach((ball, index) => {
        section += `\n${index + 1}. ${ball.over} - ${ball.event} | "${ball.commentary}"`;
      });
    }
    
    // Current session summary
    if (historyContext.history?.currentSession) {
      const session = historyContext.history.currentSession;
      section += `\n\nCurrent Session: ${session.ballsInSession} balls, ${session.runsInSession} runs`;
      if (session.keyEvents?.length > 0) {
        section += `\nKey Events: ${session.keyEvents.join(', ')}`;
      }
    }
    
    // Match narrative
    if (historyContext.history?.matchNarrative) {
      const narrative = historyContext.history.matchNarrative;
      section += `\n\nMatch Phase: ${narrative.phase}`;
      section += `\nCommentary Style: ${narrative.commentaryStyle}`;
      
      if (narrative.activeThemes?.length > 0) {
        section += `\nActive Themes: ${narrative.activeThemes.join(', ')}`;
      }
      
      if (narrative.keyMoments?.length > 0) {
        section += `\nRecent Key Moments: ${narrative.keyMoments.map(m => `${m.player} ${m.event}`).join(', ')}`;
      }
    }
    
    // Avoidance guidance from history
    if (historyContext.constraints) {
      if (historyContext.constraints.avoidPhrases?.length > 0) {
        section += `\n\nAVOID REPEATING these recent phrases: ${historyContext.constraints.avoidPhrases.slice(0, 5).join(', ')}`;
      }
      
      if (historyContext.constraints.avoidContexts?.length > 0) {
        section += `\nAVOID REPEATING these recent contexts: ${historyContext.constraints.avoidContexts.slice(0, 3).join(', ')}`;
      }
    }
    
    section += `\n\nMAINTAIN FLOW: Build naturally on the recent commentary while bringing fresh perspective.`;
    
    return section;
  }

  /**
   * Extract narrative themes from ball and context
   */
  extractNarrativeThemes(ball, context) {
    const themes = [];
    
    // Ball-specific themes
    if (ball.significance >= 4) themes.push('high_pressure');
    if (ball.ballType === 'boundary' || ball.ballType === 'six') themes.push('aggressive_batting');
    if (ball.ballType === 'wicket') themes.push('bowling_breakthrough');
    if (ball.runs === 0) themes.push('tight_bowling');
    
    // Context-based themes
    if (context.currentSituation?.score?.requiredRunRate > 10) themes.push('pressure_chase');
    if (context.currentSituation?.score?.wickets >= 7) themes.push('tail_end_batting');
    if (ball.over <= 6) themes.push('powerplay_aggression');
    if (ball.over >= 16) themes.push('death_overs');
    
    // Partnership themes
    if (context.currentSituation?.partnership?.runs >= 50) themes.push('solid_partnership');
    
    return themes;
  }

  /**
   * Generate commentary using AI
   */
  async generateWithAI(prompt, ball) {
    const timer = logger.startTimer('ai_commentary_generation');
    
    try {
      logger.debug('Sending prompt to AI', {
        ballId: ball.ballId,
        promptLength: prompt.length,
        maxTokens: this.settings.maxTokens
      });
      
      const response = await this.aiClient.generateCommentary({
        prompt: prompt,
        maxTokens: this.settings.maxTokens,
        temperature: this.settings.temperature,
        topP: this.settings.topP,
        ballId: ball.ballId
      });
      
      timer.end({ ballId: ball.ballId, success: true });
      
      if (!response || !response.trim()) {
        throw new CommentaryError('AI generated empty commentary', ball.ballId);
      }
      
      return response.trim();
      
    } catch (error) {
      timer.end({ ballId: ball.ballId, success: false });
      
      if (error instanceof AIServiceError) {
        throw error;
      }
      
      throw new CommentaryError(
        'Failed to generate commentary with AI',
        ball.ballId,
        { originalError: error.message }
      );
    }
  }

  /**
   * Enhance and validate generated commentary
   */
  enhanceCommentary(commentary, ball, context) {
    let enhanced = commentary;
    
    // Basic cleanup
    enhanced = enhanced.replace(/\n{3,}/g, '\n\n'); // Remove excessive line breaks
    enhanced = enhanced.replace(/\s{2,}/g, ' '); // Remove excessive spaces
    enhanced = enhanced.trim();
    
    // Ensure it ends properly
    if (!enhanced.match(/[.!?]$/)) {
      enhanced += '.';
    }
    
    // Word count validation
    const wordCount = enhanced.split(' ').length;
    const targetWords = Math.round(this.settings.targetDuration * this.settings.wordRate);
    
    if (wordCount < targetWords * 0.7) {
      logger.warn('Commentary too short', {
        ballId: ball.ballId,
        wordCount,
        targetWords,
        commentary: enhanced.substring(0, 100)
      });
    } else if (wordCount > targetWords * 1.5) {
      logger.warn('Commentary too long', {
        ballId: ball.ballId,
        wordCount,
        targetWords
      });
      
      // Don't truncate mid-sentence - find last complete sentence instead
      const sentences = enhanced.match(/[^.!?]*[.!?]/g) || [];
      if (sentences.length > 1) {
        // Keep full sentences that fit within reasonable limit
        let finalCommentary = '';
        let currentWords = 0;
        const maxWords = Math.round(targetWords * 1.4);
        
        for (const sentence of sentences) {
          const sentenceWords = sentence.trim().split(' ').length;
          if (currentWords + sentenceWords <= maxWords) {
            finalCommentary += sentence;
            currentWords += sentenceWords;
          } else {
            break;
          }
        }
        
        if (finalCommentary.length > 0) {
          enhanced = finalCommentary.trim();
        }
      }
      // If still too long, keep original (don't cut mid-sentence)
    }
    
    return enhanced;
  }

  /**
   * Build comprehensive result object
   */
  buildCommentaryResult(commentary, ball, context, guidance, commentaryRecord, historyContext = null) {
    const wordCount = commentary.split(' ').length;
    const estimatedDuration = Math.round(wordCount / this.settings.wordRate);
    
    return {
      // Core commentary
      commentary: commentary,
      
      // Metadata
      ballId: ball.ballId,
      over: ball.over,
      ball: ball.ball,
      
      // Metrics
      wordCount: wordCount,
      estimatedDuration: estimatedDuration,
      targetDuration: this.settings.targetDuration,
      
      // Quality indicators
      contextQuality: context.metadata.contextQuality,
      awarenessScore: this.calculateAwarenessScore(guidance),
      
      // Context summary
      contextsUsed: this.extractUsedContexts(guidance),
      freshContextsIncluded: guidance.emphasis?.freshContexts || [],
      
      // Timing
      generatedAt: new Date().toISOString(),
      
      // References for awareness
      commentaryRecordId: commentaryRecord.id,
      
      // Debug info (in development)
      debug: process.env.NODE_ENV === 'development' ? {
        contextAvailable: Object.keys(context).filter(k => context[k]?.available),
        guidanceSummary: {
          avoidanceCount: (guidance.avoidance?.phrases?.length || 0) + (guidance.avoidance?.contexts?.length || 0),
          emphasisCount: guidance.emphasis?.freshContexts?.length || 0,
          suggestedTheme: guidance.flow?.theme
        }
      } : undefined
    };
  }

  /**
   * Calculate awareness score
   */
  calculateAwarenessScore(guidance) {
    let score = 100;
    
    // Penalize for not following avoidance guidance
    const avoidanceItems = (guidance.avoidance?.phrases?.length || 0) + (guidance.avoidance?.contexts?.length || 0);
    if (avoidanceItems > 5) score -= 10;
    
    // Reward for using fresh contexts
    const freshContexts = guidance.emphasis?.freshContexts?.length || 0;
    if (freshContexts > 0) score += freshContexts * 5;
    
    return Math.max(0, Math.min(100, score));
  }

  /**
   * Extract used contexts from guidance
   */
  extractUsedContexts(guidance) {
    const contexts = [];
    
    if (guidance.priority) {
      contexts.push(...guidance.priority.slice(0, 3).map(p => p.type));
    }
    
    if (guidance.emphasis?.freshContexts) {
      contexts.push(...guidance.emphasis.freshContexts);
    }
    
    return [...new Set(contexts)]; // Remove duplicates
  }

  /**
   * Generate fallback commentary when main generation fails
   */
  generateFallbackCommentary(ball, matchContext) {
    logger.warn('Generating fallback commentary', {
      ballId: ball.ballId,
      matchId: matchContext.matchId
    });
    
    const fallbackTemplates = [
      `Over ${ball.over}.${ball.ball}, ${ball.batsmanName || 'the batsman'} ${this.getBallDescription(ball)}. ${this.getBasicSituation(ball)}.`,
      `And that's ${ball.runs} ${ball.runs === 1 ? 'run' : 'runs'} from the delivery. ${ball.batsmanName || 'The batsman'} ${this.getBallDescription(ball)} as we continue in over ${ball.over}.`,
      `${ball.bowlerName || 'The bowler'} delivers, ${ball.batsmanName || 'the batsman'} ${this.getBallDescription(ball)}. ${ball.runs} ${ball.runs === 1 ? 'run' : 'runs'} added to the total.`
    ];
    
    const template = fallbackTemplates[Math.floor(Math.random() * fallbackTemplates.length)];
    
    return {
      commentary: template,
      ballId: ball.ballId,
      over: ball.over,
      ball: ball.ball,
      wordCount: template.split(' ').length,
      estimatedDuration: Math.round(template.split(' ').length / this.settings.wordRate),
      targetDuration: this.settings.targetDuration,
      contextQuality: 10, // Low quality fallback
      awarenessScore: 50,
      contextsUsed: ['basic_situation'],
      freshContextsIncluded: [],
      generatedAt: new Date().toISOString(),
      fallback: true
    };
  }

  /**
   * Helper methods
   */
  
  getBallDescription(ball) {
    switch (ball.ballType) {
      case 'boundary': return 'finds the boundary';
      case 'six': return 'launches it for six';
      case 'wicket': return 'is dismissed';
      case 'dot': return 'defends solidly';
      case 'single': return 'takes a quick single';
      case 'double': return 'picks up a couple';
      default: return 'plays the delivery';
    }
  }

  getBasicSituation(ball) {
    if (ball.significance >= 4) return 'A crucial moment in this match';
    if (ball.significance >= 3) return 'Important delivery in this phase';
    return 'The game continues';
  }

  initializeCommentaryTemplates() {
    return {
      openingTemplates: [
        'Over {over}.{ball}, {bowler} charges in...',
        '{batsman} on strike as {bowler} prepares to bowl...',
        'Here comes {bowler}, bowling to {batsman}...'
      ],
      
      situationTemplates: [
        'With the score at {score}, this is a crucial phase...',
        'The partnership building nicely at {partnership_runs}...',
        'Pressure mounting as the required rate climbs...'
      ],
      
      conclusionTemplates: [
        'And that delivery sums up the contest beautifully.',
        'Another chapter written in this fascinating match.',
        'The game ebbs and flows with every delivery.'
      ]
    };
  }

  initializeContextPriorities() {
    return {
      high: ['current_situation', 'tournament_stakes', 'match_stakes'],
      medium: ['player_venue_performance', 'historical_rivalry', 'partnership_dynamics'],
      low: ['weather_conditions', 'venue_characteristics', 'tournament_leaderboards']
    };
  }

  /**
   * Get service statistics
   */
  getStats() {
    const awareness = this.commentaryAwarenessManager.getAwarenessSummary();
    
    return {
      settings: this.settings,
      awareness: awareness,
      templates: {
        available: Object.keys(this.commentaryTemplates).length
      }
    };
  }

  /**
   * Reset service state (for new match)
   */
  reset() {
    this.commentaryAwarenessManager.reset();
    logger.info('Commentary Generation Service reset');
  }
}

module.exports = CommentaryGenerationService;