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




Discord Bot (The Listener and Recorder)
What it does:
Joins voice channels in Discord servers
Listens to people talking during D&D sessions
Records the audio and converts it to text (transcription)
Keeps track of who's talking and when
Generates summaries of the session
Creates quick "cliff notes" of important moments
How it works:
When someone starts a session with /startsession, the bot joins the voice channel
It records everyone's voice and breaks it into small chunks
Uses OpenAI's Whisper AI to turn speech into text
When the session ends with /endsession, it:
Creates a full summary of everything that happened
Makes a shorter version with just the important parts
Saves everything securely in a database
Web App (The Story Viewer)
What it does:
Shows all your D&D session summaries in a nice format
Lets you browse through different campaigns
Displays who was in each session
Shows both the full summary and the quick cliff notes
Keeps everything organized by campaign and session number
How it works:
You log in with your Discord account
It shows you all the servers you're in
You can pick a server and see all its D&D sessions
Everything is stored securely and encrypted
The interface is designed to be easy to read and navigate
Security Features:
All summaries are encrypted before being stored
Only people in the Discord server can see the summaries
Your data is protected with strong encryption
The bot and web app work together securely
Special Features:
For Long Sessions:
Can handle sessions lasting 5+ hours
Breaks down long recordings into manageable chunks
Keeps track of memory usage to prevent crashes
Cleans up temporary files automatically
For Better Organization:
Automatically labels the Dungeon Master (DM)
Keeps track of all participants
Organizes sessions by campaign
Numbers sessions automatically
For Better Reading:
Formats the text to be easy to read
Highlights important moments
Shows who said what
Includes timestamps and session duration
Think of it like having a really smart assistant who:
Sits in on your D&D game and takes notes
Writes down everything that happens
Picks out the most important parts
Stores everything in a magic book (database)
Lets you read it all later in a nice, organized way
The bot is like the note-taker, and the web app is like the magic book where you can read all the stories later!