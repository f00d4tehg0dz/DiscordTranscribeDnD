import DiscordJS from 'discord.js';
const { Client, Collection, Events, GatewayIntentBits, ChannelType, PermissionFlagsBits } = DiscordJS;
import { joinVoiceChannel, VoiceConnectionStatus, EndBehaviorType } from '@discordjs/voice';
import { REST, Routes, SlashCommandBuilder } from 'discord.js';

import * as prism from 'prism-media';
import 'dotenv/config';
import { createWhisperTranscription } from './utility/whisper.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'url';
import { convertToWav } from './utility/convertAudio.js';
import { registerGuild, getGuildConfig, updateSummaryInterval, getAllActiveGuilds, deactivateGuild } from './utility/database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const client = new Client({
	intents: [
		GatewayIntentBits.Guilds,
		GatewayIntentBits.GuildVoiceStates,
		GatewayIntentBits.GuildMessages,
		GatewayIntentBits.MessageContent,
	],
});

client.commands = new Collection();

const token = process.env.TOKEN;
// We'll get these from the database now
// const guildId = process.env.GUILD_ID;
// const voiceChannelId = process.env.VOICE_CHANNEL_ID;

if (!token) {
	console.error('Missing TOKEN environment variable. Please check your .env file.');
	process.exit(1);
}

// Add MongoDB URI to the .env file
if (!process.env.MONGODB_URI) {
	console.warn('MONGODB_URI not set in .env file. Using default local MongoDB connection.');
}

// Track active connections and recordings
const activeConnections = new Map();
const activeRecordings = new Map();
const users = {};
const transcriptions = {};

// Audio buffer management - store audio chunks by user
const audioBuffers = new Map();

client.once(Events.ClientReady, async (c) => {
	console.log(`Ready! Logged in as ${c.user.tag}`);

	// Register global slash commands
	try {
		console.log('Registering global slash commands...');
		const globalCommands = [
			new SlashCommandBuilder()
				.setName('register')
				.setDescription('Register a voice channel for the bot to listen to')
				.addChannelOption(option =>
					option.setName('voicechannel')
						.setDescription('The voice channel to listen to')
						.setRequired(true)
						.addChannelTypes(ChannelType.GuildVoice))
				.addChannelOption(option =>
					option.setName('textchannel')
						.setDescription('The text channel to post summaries to')
						.setRequired(false)
						.addChannelTypes(ChannelType.GuildText)),
			
			new SlashCommandBuilder()
				.setName('help')
				.setDescription('Get help with using the bot'),
				
			new SlashCommandBuilder()
				.setName('unregister')
				.setDescription('Completely remove the bot from your server')
		];
		
		const rest = new REST({ version: '10' }).setToken(token);
		await rest.put(
			Routes.applicationCommands(c.user.id),
			{ body: globalCommands.map(command => command.toJSON()) },
		);
		console.log('Global commands registered successfully');
		
		// Register guild-specific commands for all active guilds
		const activeGuilds = await getAllActiveGuilds();
		for (const guildConfig of activeGuilds) {
			await registerGuildCommands(c.user.id, guildConfig.guildId);
			await setupVoiceConnection(guildConfig.guildId, guildConfig.voiceChannelId);
		}
	} catch (error) {
		console.error('Error registering commands:', error);
	}
});

// Register guild-specific commands
async function registerGuildCommands(clientId, guildId) {
	try {
		const guildCommands = [
			new SlashCommandBuilder()
				.setName('summary')
				.setDescription('Get a summary of the current DnD session'),
			
			new SlashCommandBuilder()
				.setName('interval')
				.setDescription('Set the interval for automatic summaries')
				.addIntegerOption(option => 
					option.setName('minutes')
						.setDescription('Summary interval in minutes')
						.setRequired(true)),
			
			new SlashCommandBuilder()
				.setName('endsession')
				.setDescription('End session and the bot will leave the channel'),
			
			new SlashCommandBuilder()
				.setName('startsession')
				.setDescription('Start the game session and the bot will join the channel')
		];
		
		const rest = new REST({ version: '10' }).setToken(token);
		await rest.put(
			Routes.applicationGuildCommands(clientId, guildId),
			{ body: guildCommands.map(command => command.toJSON()) },
		);
		console.log(`Guild commands registered for ${guildId}`);
	} catch (error) {
		console.error(`Error registering guild commands for ${guildId}:`, error);
	}
}

// Set up voice connection for a guild
async function setupVoiceConnection(guildId, voiceChannelId) {
	try {
		const guild = client.guilds.cache.get(guildId);
		if (!guild) {
			console.error(`Guild ${guildId} not found.`);
			return false;
		}

		const voiceChannel = guild.channels.cache.get(voiceChannelId);
		if (!voiceChannel || voiceChannel.type !== ChannelType.GuildVoice) {
			console.error(`Voice channel ${voiceChannelId} not found in guild ${guildId}.`);
			return false;
		}

		// Check if we already have an active connection
		if (activeConnections.has(guildId)) {
			const existingConnection = activeConnections.get(guildId);
			if (existingConnection.status === VoiceConnectionStatus.Ready) {
				console.log(`Already connected to voice in guild ${guildId}`);
				return true;
			}
			// Otherwise, disconnect and reconnect
			existingConnection.destroy();
			activeConnections.delete(guildId);
		}

		const connection = joinVoiceChannel({
			channelId: voiceChannel.id,
			guildId: voiceChannel.guild.id,
			adapterCreator: voiceChannel.guild.voiceAdapterCreator,
			selfDeaf: false,
			selfMute: true,
		});

		activeConnections.set(guildId, connection);

		connection.on(VoiceConnectionStatus.Ready, () => {
			console.log(`Ready to listen to audio in guild ${guildId}, channel ${voiceChannelId}!`);
			
			// Initialize recording state for this guild
			if (!activeRecordings.has(guildId)) {
				activeRecordings.set(guildId, {
					isRecording: true,
					sessionStart: new Date(),
					summaryInterval: 30 * 60 * 1000, // Default 30 minutes
					summaryTimer: null,
					transcriptions: {}
				});
				
				// Start the summary timer
				startSummaryTimer(guildId);
			}

			// Set up speaking detection with buffering
			connection.receiver.speaking.on('start', async (userId) => {
				// Get user information if not already cached
				if (!users[userId]) {
					const userInfo = await client.users.fetch(userId);
					users[userId] = userInfo.username ?? 'Unknown User';
				}
				const userName = users[userId];
				console.log(`${userName} started speaking in guild ${guildId}`);

				// Create unique key for this user's audio in this guild
				const bufferKey = `${guildId}_${userId}`;
				
				// Initialize buffer for this user if needed
				if (!audioBuffers.has(bufferKey)) {
					audioBuffers.set(bufferKey, {
						chunks: [],
						lastActivity: Date.now(),
						isProcessing: false
					});
				}

				// Create opus decoder for the audio stream
				const opusDecoder = new prism.opus.Decoder({
					frameSize: 960,
					channels: 1,
					rate: 48000,
				});

				// Subscribe to the user's audio stream with increased silence duration
				const subscription = connection.receiver.subscribe(userId, {
					end: {
						behavior: EndBehaviorType.AfterSilence,
						duration: 1000, // Increased to 1 second of silence
					},
				});

				// Set up a pipeline to collect decoded audio data in memory buffer
				const userBuffer = audioBuffers.get(bufferKey);
				
				// Process opus data
				opusDecoder.on('data', (chunk) => {
					userBuffer.chunks.push(Buffer.from(chunk));
					userBuffer.lastActivity = Date.now();
				});
				
				// Pipe the audio to the decoder
				subscription.pipe(opusDecoder);
				
				// Set a cleanup function when subscription ends
				subscription.once('end', () => {
					console.log(`Speech segment ended for ${userName} in guild ${guildId}`);
					
					// Schedule processing after a delay to allow for multiple segments
					setTimeout(() => processAudioBuffer(bufferKey, userName, guildId), 2000);
				});
			});
		});

		connection.on(VoiceConnectionStatus.Disconnected, () => {
			console.log(`Disconnected from voice in guild ${guildId}`);
			activeConnections.delete(guildId);
			
			// Clean up recording state
			const recordingState = activeRecordings.get(guildId);
			if (recordingState && recordingState.summaryTimer) {
				clearInterval(recordingState.summaryTimer);
			}
			activeRecordings.delete(guildId);
		});

		return true;
	} catch (error) {
		console.error(`Error setting up voice connection for guild ${guildId}:`, error);
		return false;
	}
}

// Process buffered audio data for a user
async function processAudioBuffer(bufferKey, userName, guildId) {
	const buffer = audioBuffers.get(bufferKey);
	
	// Return if buffer is already being processed or if there's recent activity
	if (buffer.isProcessing || Date.now() - buffer.lastActivity < 1500) {
		return;
	}
	
	// Set processing flag
	buffer.isProcessing = true;
	
	// Check if we have any audio to process
	if (buffer.chunks.length === 0) {
		buffer.isProcessing = false;
		return;
	}
	
	try {
		// Combine all audio chunks
		const combinedBuffer = Buffer.concat(buffer.chunks);
		
		// Only process if we have enough audio data (at least 0.2 seconds at 48000Hz)
		const minLength = 48000 * 0.2 * 2; // Sample rate * min duration * 2 bytes per sample
		
		if (combinedBuffer.length < minLength) {
			console.log(`Audio from ${userName} too short (${combinedBuffer.length} bytes), skipping`);
			buffer.chunks = [];
			buffer.isProcessing = false;
			return;
		}
		
		console.log(`Processing combined audio for ${userName} in guild ${guildId}, size: ${combinedBuffer.length} bytes`);
		
		// Write combined buffer to PCM file
		const filePath = path.join(__dirname, `audio_${guildId}_${bufferKey}.pcm`);
		fs.writeFileSync(filePath, combinedBuffer);
		
		// Convert PCM to WAV format
		const wavFilePath = filePath.replace('.pcm', '.wav');
		await convertToWav(filePath, wavFilePath);
		
		// Send to Whisper API for transcription
		const transcription = await createWhisperTranscription(wavFilePath);
		
		if (transcription && transcription !== '[Transcription failed]' && transcription !== '[Audio too short]') {
			console.log(`${userName}: ${transcription}`);
			storeTranscription(guildId, bufferKey.split('_')[1], transcription);
		}
		else {
			console.log(`Failed to transcribe audio from ${userName} or audio too short`);
		}
		
		// Clean up
		try {
			// Uncomment to enable auto cleanup
			// fs.unlinkSync(filePath);
			// fs.unlinkSync(wavFilePath);
		} catch (err) {
			console.error(`Error cleaning up files: ${err.message}`);
		}
		
		// Clear the buffer
		buffer.chunks = [];
	}
	catch (error) {
		console.error(`Error processing audio buffer for ${userName}:`, error);
	}
	finally {
		// Reset processing flag
		buffer.isProcessing = false;
	}
}

// Store transcription with timestamp
function storeTranscription(guildId, userId, text) {
	// Filter out useless or too-short transcriptions
	if (!text || text.trim().length === 0 || 
	    text === '[Transcription failed]' || 
	    text === '[Audio too short]' ||
	    text === '[No speech detected]') {
		return;
	}
	
	const recordingState = activeRecordings.get(guildId);
	if (!recordingState) return;
	
	if (!recordingState.transcriptions[userId]) {
		recordingState.transcriptions[userId] = [];
	}
	
	recordingState.transcriptions[userId].push({
		text: text,
		timestamp: new Date()
	});
}

// Generate a comprehensive summary
export function generateSummary(guildId, fromTime = null) {
	const recordingState = activeRecordings.get(guildId);
	if (!recordingState) return { text: '', metadata: {} };
	
	const transcriptions = recordingState.transcriptions;
	const summaryLines = [];
	let relevantTranscriptions = {};
	
	// Filter transcriptions by time if needed
	if (fromTime) {
		Object.entries(transcriptions).forEach(([userId, userTranscriptions]) => {
			relevantTranscriptions[userId] = userTranscriptions.filter(t => t.timestamp > fromTime);
		});
	} else {
		relevantTranscriptions = transcriptions;
	}
	
	// Sort all transcriptions chronologically
	const allTranscriptionsSorted = [];
	Object.entries(relevantTranscriptions).forEach(([userId, userTranscriptions]) => {
		userTranscriptions.forEach(t => {
			allTranscriptionsSorted.push({
				userId,
				text: t.text,
				timestamp: t.timestamp
			});
		});
	});
	
	// Sort by timestamp
	allTranscriptionsSorted.sort((a, b) => a.timestamp - b.timestamp);
	
	// Group by speaker with timestamps and intelligent paragraph breaks
	let currentSpeaker = null;
	let currentMessages = [];
	let lastTimestamp = null;
	
	// Process all transcriptions in chronological order
	allTranscriptionsSorted.forEach((t, i) => {
		const userName = users[t.userId];
		const formattedTime = formatTime(t.timestamp);
		
		// If new speaker or significant time gap (2 minutes)
		if (currentSpeaker !== t.userId || 
			(lastTimestamp && (t.timestamp - lastTimestamp) > 120000)) {
			
			// Output previous speaker's content if any
			if (currentMessages.length > 0) {
				// Add formatted messages with appropriate line breaks
				const formattedContent = formatMessageContent(currentMessages);
				summaryLines.push(`**${users[currentSpeaker]}** (${formatTime(currentMessages[0].timestamp)}):\n${formattedContent}`);
			}
			
			// Start new speaker group
			currentSpeaker = t.userId;
			currentMessages = [{text: t.text, timestamp: t.timestamp}];
		} else {
			// Continue with same speaker
			currentMessages.push({text: t.text, timestamp: t.timestamp});
		}
		
		lastTimestamp = t.timestamp;
	});
	
	// Don't forget the last speaker
	if (currentMessages.length > 0) {
		const formattedContent = formatMessageContent(currentMessages);
		summaryLines.push(`**${users[currentSpeaker]}** (${formatTime(currentMessages[0].timestamp)}):\n${formattedContent}`);
	}
	
	// Add session time information
	const sessionDuration = recordingState.sessionStart ? timeSince(recordingState.sessionStart) : 'unknown duration';
	
	return {
		text: summaryLines.join('\n\n'),
		metadata: {
			users: Object.values(users),
			sessionDuration: sessionDuration,
			timestamp: new Date()
		}
	};
}

// Format timestamp for display
function formatTime(timestamp) {
	const date = new Date(timestamp);
	return date.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
}

// Format message content with appropriate line breaks
function formatMessageContent(messages) {
	// Join messages with appropriate breaks
	let formattedText = '';
	
	messages.forEach((message, i) => {
		const text = message.text.trim();
		
		// Skip empty messages
		if (!text) return;
		
		// Check if this should be a new paragraph
		const isParagraphBreak = shouldBreakParagraph(text, i > 0 ? messages[i-1].text : '');
		
		if (i === 0) {
			formattedText = text;
		} else if (isParagraphBreak) {
			formattedText += `\n\n${text}`;
		} else {
			formattedText += ` ${text}`;
		}
	});
	
	return formattedText;
}

// Determine if we should create a paragraph break between messages
function shouldBreakParagraph(currentText, previousText) {
	// If no previous text, no need for break
	if (!previousText) return false;
	
	// If current text starts with paragraph indicators
	if (/^(([A-Z][a-z]+ )?[A-Z][a-z]+ says:|"[A-Z]|I |We |The |Then |After |Before |Meanwhile|Suddenly)/i.test(currentText)) {
		return true;
	}
	
	// If previous text ends with strong punctuation
	if (/[.!?]\s*$/.test(previousText)) {
		// If current text starts with capital letter, likely new thought
		if (/^[A-Z]/.test(currentText)) {
			return true;
		}
	}
	
	// If there's a scene transition or character action
	if (/^\*|^\[.*\]$|^-/.test(currentText)) {
		return true;
	}
	
	return false;
}

// Helper function to format time elapsed
function timeSince(date) {
	const seconds = Math.floor((new Date() - date) / 1000);
	
	const intervals = {
		hour: 3600,
		minute: 60,
		second: 1
	};
	
	const parts = [];
	for (const [name, secondsInUnit] of Object.entries(intervals)) {
		const value = Math.floor(seconds / secondsInUnit);
		if (value > 0) {
			parts.push(`${value} ${name}${value !== 1 ? 's' : ''}`);
			break;
		}
	}
	
	return parts.join(', ');
}

// Start the summary timer for a guild
async function startSummaryTimer(guildId) {
	const recordingState = activeRecordings.get(guildId);
	if (!recordingState) return;
	
	if (recordingState.summaryTimer) {
		clearInterval(recordingState.summaryTimer);
	}
	
	// Get guild configuration from the database
	const guildConfig = await getGuildConfig(guildId);
	if (guildConfig && guildConfig.summaryInterval) {
		recordingState.summaryInterval = guildConfig.summaryInterval;
	}
	
	// Find the text channel to post summaries
	let textChannelId = null;
	if (guildConfig && guildConfig.textChannelId) {
		textChannelId = guildConfig.textChannelId;
	}
	
	const guild = client.guilds.cache.get(guildId);
	let textChannel = null;
	
	if (textChannelId) {
		textChannel = guild.channels.cache.get(textChannelId);
	}
	
	// If no text channel is configured or it's not valid, try to find one
	if (!textChannel) {
		textChannel = guild.channels.cache.find(channel => 
			channel.type === ChannelType.GuildText && 
			channel.name.toLowerCase().includes('transcription'));
		
		// If still no channel, try to use the first text channel we can post to
		if (!textChannel) {
			textChannel = guild.channels.cache.find(channel => 
				channel.type === ChannelType.GuildText && 
				channel.permissionsFor(guild.members.me).has(PermissionFlagsBits.SendMessages));
		}
	}
	
	if (!textChannel) {
		console.warn(`No suitable text channel found in guild ${guildId}. Summaries will not be posted.`);
	}
	
	recordingState.summaryTimer = setInterval(async () => {
		if (!recordingState.isRecording) return;
		
		const lastInterval = new Date(Date.now() - recordingState.summaryInterval);
		const summary = generateSummary(guildId, lastInterval);
		
		if (summary.text.trim()) {
			const intervalMinutes = recordingState.summaryInterval / 60000;
			const header = `## Session Summary (Last ${intervalMinutes} minutes)\n\n`;
			const footer = `\n\n*Session duration: ${summary.metadata.sessionDuration}*`;
			const fullMessage = header + summary.text + footer;
			
			if (textChannel) {
				textChannel.send(fullMessage)
					.then(() => console.log(`Posted interval summary to Discord in guild ${guildId}`))
					.catch(err => console.error(`Failed to post summary in guild ${guildId}:`, err));
			}
			
			// Also save to a file with timestamp
			const summaryFilePath = path.join(__dirname, `summary_${guildId}_${Date.now()}.txt`);
			fs.writeFileSync(summaryFilePath, fullMessage);
			console.log(`Saved summary to ${summaryFilePath}`);
		}
	}, recordingState.summaryInterval);
}

// Handle slash commands
client.on(Events.InteractionCreate, async interaction => {
	if (!interaction.isCommand()) return;
	
	const { commandName, guildId } = interaction;
	
	if (commandName === 'register') {
		// Check if user has admin permissions
		if (!interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) {
			return interaction.reply({ 
				content: 'You need administrator permissions to register the bot.', 
				ephemeral: true 
			});
		}

		const voiceChannel = interaction.options.getChannel('voicechannel');
		const textChannel = interaction.options.getChannel('textchannel');
		
		// Make sure it's a voice channel
		if (voiceChannel.type !== ChannelType.GuildVoice) {
			return interaction.reply({ 
				content: 'Please select a voice channel.', 
				ephemeral: true 
			});
		}
		
		try {
			// Register in database
			await registerGuild(
				interaction.guildId, 
				voiceChannel.id, 
				textChannel ? textChannel.id : null
			);
			
			// Register guild-specific commands
			await registerGuildCommands(client.user.id, interaction.guildId);
			
			// Connect to the voice channel
			const success = await setupVoiceConnection(interaction.guildId, voiceChannel.id);
			
			if (success) {
				const disclaimer = `
# DnD Transcription Bot Registered

This bot will listen to voice conversations in <#${voiceChannel.id}> and create transcriptions and summaries ${textChannel ? `in <#${textChannel.id}>` : ''}.

**Important Privacy Notice:**
- Voice conversations will be recorded and sent to OpenAI's Whisper API for transcription
- Transcriptions are stored locally and in memory for summary generation
- Use \`/startsession\` to start a new DnD session
- Use \`/summary\` to get a full summary of the session
- Use \`/interval\` to change how often automatic summaries are generated
- Use \`/endsession\` to end the current session
`;
				
				await interaction.reply(disclaimer);
			} else {
				await interaction.reply({ 
					content: 'Failed to connect to the voice channel. Please check permissions and try again.', 
					ephemeral: true 
				});
			}
		} catch (error) {
			console.error('Error during registration:', error);
			await interaction.reply({ 
				content: 'An error occurred during registration. Please try again later.', 
				ephemeral: true 
			});
		}
	}
	else if (commandName === 'help') {
		const helpMessage = `
# DnD Transcription Bot Help

This bot transcribes voice conversations and generates summaries for DnD sessions.

**Setup:**
- Use \`/register\` to set up the bot on your server
- Select a voice channel for the bot to listen to
- Optionally select a text channel for summaries

**Commands:**
- \`/startsession\` - Start the DnD session and join the voice channel
- \`/endsession\` - End the current session and leave the voice channel
- \`/summary\` - Get a complete summary of the current session
- \`/interval [minutes]\` - Set how often automatic summaries are generated
- \`/unregister\` - Completely remove the bot from your server

**How it works:**
The bot uses OpenAI's Whisper API to transcribe voice conversations in real-time.
`;
		
		await interaction.reply(helpMessage);
	}
	else if (commandName === 'summary') {
		const recordingState = activeRecordings.get(guildId);
		if (!recordingState) {
			return interaction.reply({ 
				content: 'No active recording session found. Register the bot first with `/register`.', 
				ephemeral: true 
			});
		}
		
		const summary = generateSummary(guildId);
		if (summary.text.trim()) {
			// Split the summary into Discord-friendly chunks
			const chunks = splitSummaryForDiscord(
				summary.text,
				summary.metadata.campaignName,
				summary.metadata.sessionDuration
			);
			
			// Send each chunk as a separate message
			for (let i = 0; i < chunks.length; i++) {
				if (i === 0) {
					// First message can be a reply
					await interaction.reply(chunks[i]);
				} else {
					// Subsequent messages need to be sent to the channel
					await interaction.channel.send(chunks[i]);
				}
			}
		} else {
			await interaction.reply('No transcriptions available yet.');
		}
	}
	else if (commandName === 'interval') {
		const recordingState = activeRecordings.get(interaction.guildId);
		if (!recordingState) {
			return interaction.reply({ 
				content: 'No active recording session found. Register the bot first with `/register`.', 
				ephemeral: true 
			});
		}
		
		const minutes = interaction.options.getInteger('minutes');
		if (minutes && minutes > 0) {
			recordingState.summaryInterval = minutes * 60 * 1000;
			
			// Update the database
			await updateSummaryInterval(interaction.guildId, minutes);
			
			// Restart timer with new interval
			startSummaryTimer(interaction.guildId);
			
			await interaction.reply(`Summary interval set to ${minutes} minutes.`);
		} else {
			await interaction.reply('Please provide a valid interval in minutes.');
		}
	}
	else if (commandName === 'startsession') {
		try {
			// Get the guild configuration from the database
			const guildConfig = await getGuildConfig(interaction.guildId);
			
			if (!guildConfig) {
				return interaction.reply({ 
					content: 'This server has not been registered yet. Use `/register` first to set up the bot.', 
					ephemeral: true 
				});
			}
			
			// Check if a session is already active
			if (activeConnections.has(interaction.guildId)) {
				return interaction.reply({ 
					content: 'A session is already active. Use `/endsession` first to end the current session.', 
					ephemeral: true 
				});
			}
			
			// Connect to the voice channel
			const success = await setupVoiceConnection(interaction.guildId, guildConfig.voiceChannelId);
			
			if (success) {
				// Find the voice channel
				const guild = client.guilds.cache.get(interaction.guildId);
				const voiceChannel = guild.channels.cache.get(guildConfig.voiceChannelId);
				
				await interaction.reply(`DnD session started in <#${voiceChannel.id}>. Voice transcription is now active. Use \`/endsession\` when you're done.`);
			} else {
				await interaction.reply({ 
					content: 'Failed to connect to the voice channel. Please check permissions and try again.', 
					ephemeral: true 
				});
			}
		} catch (error) {
			console.error('Error starting session:', error);
			await interaction.reply({ 
				content: 'An error occurred while starting the session. Please try again later.', 
				ephemeral: true 
			});
		}
	}
	else if (commandName === 'endsession') {
		// Check if user has admin permissions
		if (!interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) {
			return interaction.reply({ 
				content: 'You need administrator permissions to end the session.', 
				ephemeral: true 
			});
		}
		
		try {
			// Check if there's an active session
			if (!activeConnections.has(interaction.guildId)) {
				return interaction.reply({ 
					content: 'No active session found. Use `/startsession` to start a new session.', 
					ephemeral: true 
				});
			}
			
			// Close voice connection if active
			const connection = activeConnections.get(interaction.guildId);
			connection.destroy();
			activeConnections.delete(interaction.guildId);
			
			// Clear recording state
			if (activeRecordings.has(interaction.guildId)) {
				const recordingState = activeRecordings.get(interaction.guildId);
				if (recordingState.summaryTimer) {
					clearInterval(recordingState.summaryTimer);
				}
				activeRecordings.delete(interaction.guildId);
			}
			
			// No need to deactivate in database, just end the session
			// await deactivateGuild(interaction.guildId);
			
			await interaction.reply('Session has been ended. Voice recording and transcription have stopped.');
		} catch (error) {
			console.error('Error during session end:', error);
			await interaction.reply({ 
				content: 'An error occurred during session end. Please try again later.', 
				ephemeral: true 
			});
		}
	}
	else if (commandName === 'unregister') {
		// Check if user has admin permissions
		if (!interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) {
			return interaction.reply({ 
				content: 'You need administrator permissions to unregister the bot.', 
				ephemeral: true 
			});
		}
		
		try {
			// End any active sessions first
			if (activeConnections.has(interaction.guildId)) {
				const connection = activeConnections.get(interaction.guildId);
				connection.destroy();
				activeConnections.delete(interaction.guildId);
			}
			
			if (activeRecordings.has(interaction.guildId)) {
				const recordingState = activeRecordings.get(interaction.guildId);
				if (recordingState.summaryTimer) {
					clearInterval(recordingState.summaryTimer);
				}
				activeRecordings.delete(interaction.guildId);
			}
			
			// Deactivate in database
			await deactivateGuild(interaction.guildId);
			
			// Remove guild-specific commands
			try {
				const rest = new REST({ version: '10' }).setToken(token);
				await rest.put(
					Routes.applicationGuildCommands(client.user.id, interaction.guildId),
					{ body: [] } // Empty array to remove all guild commands
				);
			} catch (cmdError) {
				console.error('Error removing guild commands:', cmdError);
			}
			
			await interaction.reply('Bot has been completely unregistered from this server. All commands and functionality have been removed.');
		} catch (error) {
			console.error('Error during unregistration:', error);
			await interaction.reply({ 
				content: 'An error occurred during unregistration. Please try again later.', 
				ephemeral: true 
			});
		}
	}
});

// When the bot joins a new guild, send a welcome message
client.on(Events.GuildCreate, async guild => {
	try {
		// Find a suitable channel to send the welcome message
		const channel = guild.channels.cache.find(channel => 
			channel.type === ChannelType.GuildText && 
			channel.permissionsFor(guild.members.me).has(PermissionFlagsBits.SendMessages));
		
		if (channel) {
			const welcomeMessage = `
# DnD Transcription Bot

Thank you for adding me to your server! I can transcribe your DnD sessions and create summaries.

To get started:
1. Use \`/register\` to set up which voice channel I should listen to
2. Use \`/startsession\` to start your DnD session and I'll join the voice channel
3. I'll create transcriptions and periodic summaries automatically
4. When finished, use \`/endsession\` to end the session

For more information, use \`/help\`
`;
			
			await channel.send(welcomeMessage);
		}
	} catch (error) {
		console.error(`Error sending welcome message to guild ${guild.id}:`, error);
	}
});

client.login(token);