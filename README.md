# Discord DnD Scribe Bot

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









Based on the current implementation, I can suggest several valuable enhancements for both the Discord bot and web app. Here are my recommendations:
Enhanced Session Management:
Add a /pausesession command to temporarily pause transcription without ending the session
Add a /resumesession command to continue from where you left off
Add a /status command to show current session stats (duration, participants, transcription count)
Add a /notes command for DMs to add manual notes during the session
Improved Transcription Features:
Add support for multiple languages (using Whisper's language detection)
Add a /translate command to translate transcriptions to different languages
Add a /highlight command to mark important moments in the session
Add a /character command to track character names and aliases for better transcription
Web App Enhancements:
Add a search functionality to find specific sessions or content
Add filters for sessions (by date, campaign, DM, etc.)
Add a timeline view of the campaign
Add character profiles and relationship maps
Add a "Session Notes" feature for DMs to add post-session annotations
Add a "Session Stats" dashboard showing participation metrics
Campaign Management:
Add a campaign wiki/compendium feature
Add a quest log/tracker
Add an NPC database
Add a location tracker
Add a loot/inventory tracker
Add a session planning tool for DMs
Social Features:
Add a "Favorite Moments" feature for players to bookmark important scenes
Add a comment system for players to discuss sessions
Add a "Session Recap" feature that generates a social media-friendly summary
Add a "Player Spotlight" feature highlighting notable player actions
AI Enhancements:
Add a "What If?" feature that uses AI to suggest alternative outcomes
Add a "Character Insights" feature that analyzes character development
Add a "Plot Predictions" feature that suggests possible future storylines
Add a "Session Prep" feature that helps DMs prepare for upcoming sessions
Integration Features:
Add D&D Beyond integration for character sheets
Add Roll20 integration for battle maps
Add Spotify integration for background music
Add a dice roller integration
Add a calendar integration for scheduling sessions
Accessibility Features:
Add text-to-speech for session summaries
Add high contrast mode
Add dyslexia-friendly fonts
Add keyboard shortcuts
Add screen reader optimization
Performance Improvements:
Add real-time transcription streaming
Add offline mode for the web app
Add session caching
Add bulk export/import features
Security Enhancements:
Add two-factor authentication
Add role-based access control
Add session encryption
Add audit logging
Add data backup features
Would you like me to elaborate on any of these features or help implement a specific one? I can provide more detailed technical specifications and implementation guidance for any of these enhancements.