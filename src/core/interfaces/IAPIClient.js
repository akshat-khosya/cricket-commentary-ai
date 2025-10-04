/**
 * API Client Interface
 * 
 * Defines contracts for external API integrations.
 * All API clients must implement these interfaces for dependency inversion.
 */

/**
 * Base API Client Interface
 */
class IAPIClient {
  /**
   * Make an API request
   * @param {string} method - HTTP method
   * @param {string} url - API endpoint URL
   * @param {Object} options - Request options
   * @returns {Promise<Object>} API response
   */
  async request(method, url, options = {}) {
    throw new Error('IAPIClient.request() must be implemented');
  }

  /**
   * Get client health status
   * @returns {Promise<boolean>} Health status
   */
  async isHealthy() {
    throw new Error('IAPIClient.isHealthy() must be implemented');
  }

  /**
   * Get client configuration
   * @returns {Object} Client configuration
   */
  getConfig() {
    throw new Error('IAPIClient.getConfig() must be implemented');
  }
}

/**
 * EntitySport API Client Interface
 */
class IEntitySportClient extends IAPIClient {
  /**
   * Get match information
   * @param {string} matchId - Match ID
   * @returns {Promise<Object>} Match information
   */
  async getMatchInfo(matchId) {
    throw new Error('IEntitySportClient.getMatchInfo() must be implemented');
  }

  /**
   * Get match scorecard
   * @param {string} matchId - Match ID
   * @returns {Promise<Object>} Match scorecard
   */
  async getMatchScorecard(matchId) {
    throw new Error('IEntitySportClient.getMatchScorecard() must be implemented');
  }

  /**
   * Get live match data
   * @param {string} matchId - Match ID
   * @returns {Promise<Object>} Live match data
   */
  async getMatchLive(matchId) {
    throw new Error('IEntitySportClient.getMatchLive() must be implemented');
  }

  /**
   * Get match commentary
   * @param {string} matchId - Match ID
   * @param {number} inningNumber - Inning number
   * @returns {Promise<Array>} Commentary data
   */
  async getMatchCommentary(matchId, inningNumber) {
    throw new Error('IEntitySportClient.getMatchCommentary() must be implemented');
  }

  /**
   * Get competition standings
   * @param {string} competitionId - Competition ID
   * @returns {Promise<Object>} Competition standings
   */
  async getCompetitionStandings(competitionId) {
    throw new Error('IEntitySportClient.getCompetitionStandings() must be implemented');
  }

  /**
   * Get competition statistics
   * @param {string} competitionId - Competition ID
   * @param {string} statType - Statistic type
   * @returns {Promise<Object>} Competition statistics
   */
  async getCompetitionStats(competitionId, statType) {
    throw new Error('IEntitySportClient.getCompetitionStats() must be implemented');
  }

  /**
   * Get venue advance data
   * @param {string} matchId - Match ID
   * @returns {Promise<Object>} Venue advance data
   */
  async getVenueAdvance(matchId) {
    throw new Error('IEntitySportClient.getVenueAdvance() must be implemented');
  }

  /**
   * Get team vs team data
   * @param {string} team1Id - Team 1 ID
   * @param {string} team2Id - Team 2 ID
   * @returns {Promise<Object>} Team vs team data
   */
  async getTeamVsTeam(team1Id, team2Id) {
    throw new Error('IEntitySportClient.getTeamVsTeam() must be implemented');
  }

  /**
   * Get match wagon wheel data
   * @param {string} matchId - Match ID
   * @returns {Promise<Object>} Wagon wheel data
   */
  async getMatchWagonWheel(matchId) {
    throw new Error('IEntitySportClient.getMatchWagonWheel() must be implemented');
  }
}

/**
 * AI Service Client Interface
 */
class IAIClient extends IAPIClient {
  /**
   * Generate commentary using AI
   * @param {Object} options - Generation options
   * @param {string} options.prompt - Commentary prompt
   * @param {number} options.maxTokens - Maximum tokens to generate
   * @param {number} options.temperature - Temperature for generation
   * @param {number} options.topP - Top-p for generation
   * @param {string} options.ballId - Ball ID for tracking
   * @returns {Promise<string>} Generated commentary
   */
  async generateCommentary(options = {}) {
    throw new Error('IAIClient.generateCommentary() must be implemented');
  }

  /**
   * Get model information
   * @returns {Object} Model information
   */
  getModelInfo() {
    throw new Error('IAIClient.getModelInfo() must be implemented');
  }

  /**
   * Get usage statistics
   * @returns {Object} Usage statistics
   */
  getUsageStats() {
    throw new Error('IAIClient.getUsageStats() must be implemented');
  }
}

/**
 * Text-to-Speech Client Interface
 */
class ITTSClient extends IAPIClient {
  /**
   * Convert text to speech
   * @param {string} text - Text to convert
   * @param {Object} options - TTS options
   * @returns {Promise<Buffer>} Audio buffer
   */
  async synthesize(text, options = {}) {
    throw new Error('ITTSClient.synthesize() must be implemented');
  }

  /**
   * Get available voices
   * @returns {Promise<Array>} Available voices
   */
  async getVoices() {
    throw new Error('ITTSClient.getVoices() must be implemented');
  }

  /**
   * Get voice configuration
   * @returns {Object} Voice configuration
   */
  getVoiceConfig() {
    throw new Error('ITTSClient.getVoiceConfig() must be implemented');
  }
}

/**
 * Cache Interface
 */
class ICache {
  /**
   * Get value from cache
   * @param {string} key - Cache key
   * @returns {Promise<any>} Cached value or null
   */
  async get(key) {
    throw new Error('ICache.get() must be implemented');
  }

  /**
   * Set value in cache
   * @param {string} key - Cache key
   * @param {any} value - Value to cache
   * @param {number} ttl - Time to live in seconds
   * @returns {Promise<void>}
   */
  async set(key, value, ttl = 300) {
    throw new Error('ICache.set() must be implemented');
  }

  /**
   * Delete value from cache
   * @param {string} key - Cache key
   * @returns {Promise<boolean>} Success status
   */
  async delete(key) {
    throw new Error('ICache.delete() must be implemented');
  }

  /**
   * Clear all cache
   * @returns {Promise<void>}
   */
  async clear() {
    throw new Error('ICache.clear() must be implemented');
  }

  /**
   * Check if key exists in cache
   * @param {string} key - Cache key
   * @returns {Promise<boolean>} Existence status
   */
  async exists(key) {
    throw new Error('ICache.exists() must be implemented');
  }
}

/**
 * Audio Storage Interface
 */
class IAudioStorage {
  /**
   * Save audio file
   * @param {string} filename - File name
   * @param {Buffer} audioData - Audio data
   * @param {Object} metadata - File metadata
   * @returns {Promise<string>} File path
   */
  async saveAudio(filename, audioData, metadata = {}) {
    throw new Error('IAudioStorage.saveAudio() must be implemented');
  }

  /**
   * Get audio file
   * @param {string} filename - File name
   * @returns {Promise<Buffer>} Audio data
   */
  async getAudio(filename) {
    throw new Error('IAudioStorage.getAudio() must be implemented');
  }

  /**
   * Delete audio file
   * @param {string} filename - File name
   * @returns {Promise<boolean>} Success status
   */
  async deleteAudio(filename) {
    throw new Error('IAudioStorage.deleteAudio() must be implemented');
  }

  /**
   * List audio files
   * @param {Object} filter - Filter criteria
   * @returns {Promise<Array>} File list
   */
  async listAudio(filter = {}) {
    throw new Error('IAudioStorage.listAudio() must be implemented');
  }

  /**
   * Get audio file metadata
   * @param {string} filename - File name
   * @returns {Promise<Object>} File metadata
   */
  async getAudioMetadata(filename) {
    throw new Error('IAudioStorage.getAudioMetadata() must be implemented');
  }
}

module.exports = {
  IAPIClient,
  IEntitySportClient,
  IAIClient,
  ITTSClient,
  ICache,
  IAudioStorage
};