# Cricket Commentary Generator

An AI-powered cricket commentary generation system that produces professional-quality, contextual commentary for live cricket matches using real-time data from EntitySport API and OpenAI's language models.

## Overview

This project generates broadcast-quality cricket commentary (25-30 seconds per ball) with comprehensive context awareness, historical tracking, and natural flow. The system follows clean architecture principles with dependency injection and modular design.

## Features

- **Real-time Commentary Generation**: AI-powered commentary using OpenAI GPT models
- **Live Match Integration**: Fetches live match data from EntitySport API
- **Context Awareness**: Tracks match context, player stats, and historical events
- **Audio Generation**: Converts commentary to speech using Google Cloud Text-to-Speech
- **Intelligent Caching**: Response caching with circuit breaker pattern
- **Comprehensive Error Handling**: Robust error management and retry logic
- **Commentary History Management**: Prevents repetitive commentary with awareness tracking

## Architecture

The project follows a clean architecture pattern with clear separation of concerns:

```
src/
├── application/       # Use cases and application logic
│   └── commentary/    # Commentary generation use cases
├── core/             # Domain entities and business logic
│   ├── entities/     # Domain models (Match, Ball)
│   ├── interfaces/   # Abstract interfaces
│   └── services/     # Core business services
│       ├── CommentaryGenerationService.js
│       ├── ContextAggregationService.js
│       ├── CommentaryAwarenessManager.js
│       └── CommentaryHistoryManager.js
├── infrastructure/   # External service implementations
│   ├── ai/          # AI client implementations (OpenAI)
│   └── api/         # API clients (EntitySport)
├── interface/       # Configuration and entry points
│   └── config/      # Configuration management
└── shared/          # Shared utilities
    ├── container/   # Dependency injection container
    ├── errors/      # Custom error classes
    └── logger/      # Logging utilities
```

## Prerequisites

- Node.js (v14 or higher)
- EntitySport API token
- OpenAI API key
- Google Cloud credentials (for text-to-speech)

## Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd CricketCommentary
```

2. Install dependencies:
```bash
npm install
```

3. Set up environment variables (see Configuration section below)

4. Place your Google Cloud credentials JSON file in the `credentials/` directory

## Configuration

Create a `.env` file in the root directory with the following variables:

```env
# EntitySport API Configuration
ENTITYSPORT_TOKEN=your_entitysport_api_token

# OpenAI API Configuration
OPENAI_API_KEY=your_openai_api_key

# Match Configuration
MATCH_ID=90698
INNING_NUM=2

# Commentator Style (options: harsha, greig)
COMMENTATOR_STYLE=harsha

# Portkey Configuration (optional)
OPENAI_PORT_KEY=your_portkey_project_id
PORT_KEY=your_portkey_api_key

# Google Cloud Configuration
GOOGLE_APPLICATION_CREDENTIALS=./credentials/google-cloud-credentials.json
```

See `.env.example` for a template.

## Usage

The project uses npm scripts for different modes:

```bash
# Start live commentary
npm start

# Run in fresh mode
npm run fresh

# Run live commentary
npm run live
```

## Key Components

### CommentaryGenerationService
Orchestrates the entire commentary generation process, including context aggregation, AI generation, and awareness management.

### ContextAggregationService
Aggregates match context from multiple sources (live data, player stats, historical events) to provide rich context for commentary.

### EntitySportClient
Enterprise-grade API client with circuit breaker pattern, retry logic, caching, and comprehensive error handling.

### OpenAIClient
Manages AI commentary generation with configurable parameters and response validation.

## Dependencies

- **@google-cloud/text-to-speech**: Google Cloud TTS for audio generation
- **axios**: HTTP client for API requests
- **dotenv**: Environment variable management
- **openai**: OpenAI API client
- **portkey-ai**: Optional AI gateway for enhanced monitoring

## Development

### Project Structure

- Clean architecture with dependency injection
- Domain-driven design principles
- Comprehensive error handling with custom error classes
- Structured logging with correlation IDs
- Service container for dependency management

### Error Handling

The system includes custom error classes for different scenarios:
- `APIError`, `APITimeoutError`, `APIRateLimitError`
- `CommentaryError`, `AIServiceError`
- `NetworkError`, `ConfigurationError`

## Audio Output

Generated audio files are stored in the `audio/` directory. The system creates separate audio files for each ball and maintains metadata in JSON format.

## Contributing

1. Follow the existing architecture patterns
2. Maintain clean separation of concerns
3. Write comprehensive error handling
4. Add logging for important operations
5. Update documentation for significant changes

## License

ISC

## Author

Cricket Commentary Generator Team
