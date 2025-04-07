# Discord DnD Transcription Bot

A Discord bot for transcribing DnD sessions using OpenAI Whisper API and generating summaries.

## Features
https://discord.com/oauth2/authorize?client_id=879500808536870952
- Real-time voice transcription in Discord voice channels
- Automatic summaries at configurable intervals
- Slash commands for generating on-demand summaries
- Multi-server support with MongoDB integration
- Server-specific configuration via simple commands
- Saves transcriptions to files for record-keeping

## Setup

1. Clone the repository
2. Install dependencies: `npm install`
3. Create a `.env` file with the following variables:
   - TOKEN: Your Discord bot token
   - OPENAI_API_KEY: Your OpenAI API key
   - MONGODB_URI: Your MongoDB connection string (defaults to localhost if not provided)
4. Start the bot: `npm start`

## Usage

### Server Setup
1. Invite the bot to your server
2. Use `/register` to specify a voice channel for the bot to listen to
3. Optionally specify a text channel for posting summaries

### Commands
- `/register [voicechannel] [textchannel]` - Register a voice channel for the bot to monitor
- `/summary` - Get a summary of the current DnD session
- `/interval [minutes]` - Set how often automatic summaries are generated
- `/unregister` - Remove the bot from your server
- `/help` - Get help with using the bot

## How It Works

1. When users speak in the registered voice channel, the bot records their audio
2. The audio is sent to OpenAI's Whisper API for transcription
3. Transcriptions are stored with timestamps and speaker information
4. At regular intervals, the bot generates summaries of recent conversations
5. Summaries are both saved to files and posted to Discord

## Requirements

- Node.js 16+
- ffmpeg installed on your system
- MongoDB (local or cloud instance)
- Discord bot with proper permissions
- OpenAI API key with access to Whisper API

## Privacy Notice

This bot records audio from voice channels and sends it to OpenAI's servers for transcription. Make sure all users are aware of this when using the bot.