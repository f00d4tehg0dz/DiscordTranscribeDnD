import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import { SessionState } from '../models/SessionState.js';
import { translateText, detectLanguage } from '../utility/whisper.js';
import { getGuildConfig } from '../utility/database.js';
import { generateSummary, splitSummaryForDiscord } from '../utility/summary.js';

// These imports are needed for voice connection functionality
import { client, setupVoiceConnection, activeRecordings, activeConnections } from '../index.js';

export const data = new SlashCommandBuilder()
    .setName('session')
    .setDescription('Manage D&D session recording')
    .addSubcommand(subcommand =>
        subcommand
            .setName('start')
            .setDescription('Start a new session')
            .addStringOption(option =>
                option.setName('campaign')
                    .setDescription('Campaign name')
                    .setRequired(true))
            .addUserOption(option =>
                option.setName('dm')
                    .setDescription('The Dungeon Master for this session')
                    .setRequired(true)))
    .addSubcommand(subcommand =>
        subcommand
            .setName('pause')
            .setDescription('Pause the current session'))
    .addSubcommand(subcommand =>
        subcommand
            .setName('resume')
            .setDescription('Resume the paused session'))
    .addSubcommand(subcommand =>
        subcommand
            .setName('status')
            .setDescription('Get current session status'))
    .addSubcommand(subcommand =>
        subcommand
            .setName('highlight')
            .setDescription('Add a highlight to the current session')
            .addStringOption(option =>
                option.setName('description')
                    .setDescription('Description of the highlight')
                    .setRequired(true)))
    .addSubcommand(subcommand =>
        subcommand
            .setName('translate')
            .setDescription('Translate the session to another language')
            .addStringOption(option =>
                option.setName('language')
                    .setDescription('Target language code (e.g., es, fr, de)')
                    .setRequired(true)))
    .addSubcommand(subcommand =>
        subcommand
            .setName('end')
            .setDescription('End the current session and generate a summary'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels);

export async function execute(interaction) {
    const subcommand = interaction.options.getSubcommand();
    const guildId = interaction.guildId;
    const userId = interaction.user.id;

    try {
        switch (subcommand) {
            case 'start':
                await handleStart(interaction);
                break;
            case 'pause':
                await handlePause(interaction);
                break;
            case 'resume':
                await handleResume(interaction);
                break;
            case 'status':
                await handleStatus(interaction);
                break;
            case 'highlight':
                await handleHighlight(interaction);
                break;
            case 'translate':
                await handleTranslate(interaction);
                break;
            case 'end':
                await handleEnd(interaction);
                break;
        }
    } catch (error) {
        console.error('Session command error:', error);
        await interaction.reply({ content: 'An error occurred while processing your command.', ephemeral: true });
    }
}

async function handleStart(interaction) {
    try {
        // Check if user has admin permissions
        if (!interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) {
            return interaction.reply({ 
                content: 'You need administrator permissions to start a session.', 
                ephemeral: true 
            });
        }
        
        // Get the guild configuration from the database
        const guildConfig = await getGuildConfig(interaction.guildId);
        
        if (!guildConfig) {
            return interaction.reply({ 
                content: 'This server has not been registered yet. Use `/register` first to set up the bot.', 
                ephemeral: true 
            });
        }
        
        // Get campaign name and language from options
        const campaign = interaction.options.getString('campaign');
        const dm = interaction.options.getUser('dm');
        
        // Defer reply while we set up everything
        await interaction.deferReply();
        
        // Check if a session is already active in MongoDB
        const existingSession = await SessionState.findOne({
            guildId: interaction.guildId,
            status: { $in: ['active', 'paused'] }
        });
        
        if (existingSession) {
            return interaction.editReply({
                content: `A session is already active for campaign "${existingSession.campaignName}". Use \`/session status\` to check current session or \`/session pause\` to pause it.`
            });
        }
        
        // Connect to the voice channel
        const success = await setupVoiceConnection(interaction.guildId, guildConfig.voiceChannelId);
        
        if (!success) {
            return interaction.editReply({ 
                content: 'Failed to connect to the voice channel. Please check permissions and try again.'
            });
        }
        
        // Create a new session state in the database
        const sessionState = new SessionState({
            guildId: interaction.guildId,
            campaignName: campaign,
            language: 'en',
            startTime: new Date(),
            status: 'active',
            dmUserId: dm.id
        });

        await sessionState.save();
        
        // Initialize the recording state in activeRecordings
        activeRecordings.set(interaction.guildId, {
            transcriptions: {},
            sessionStart: new Date(),
            isRecording: true,
            campaignName: campaign,
            dmUserId: dm.id
        });
        
        // Find the voice channel to reference in the reply
        const guild = client.guilds.cache.get(interaction.guildId);
        const voiceChannel = guild.channels.cache.get(guildConfig.voiceChannelId);
        
        // Reply with success message
        await interaction.editReply({
            content: `Started new D&D session for campaign "${campaign}" in <#${voiceChannel.id}>. Voice transcription is now active with ${'en'} language detection.\n\nUse \`/session highlight\` to mark important moments and \`/session status\` to check the session status.`
        });

        // Send a public message to the channel
        await interaction.channel.send({
            content: `📝 **Session Started: ${campaign}**\nI'm now recording in ${voiceChannel.name}. Use \`/session end\` when you're finished.`
        });
    } catch (error) {
        console.error('Error starting session:', error);
        
        if (interaction.deferred) {
            await interaction.editReply({ 
                content: 'An error occurred while starting the session. Please try again later.'
            });
        } else {
            await interaction.reply({ 
                content: 'An error occurred while starting the session. Please try again later.', 
                ephemeral: true 
            });
        }
    }
}

async function handlePause(interaction) {
    // Check if user has admin permissions
    if (!interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) {
        return interaction.reply({ 
            content: 'You need administrator permissions to pause a session.', 
            ephemeral: true 
        });
    }

    const sessionState = await SessionState.findOne({
        guildId: interaction.guildId,
        status: 'active'
    });

    if (!sessionState) {
        await interaction.reply({ content: 'No active session found.', ephemeral: true });
        return;
    }

    await sessionState.pauseSession();

    // Pause the recording if it exists
    const recordingState = activeRecordings.get(interaction.guildId);
    if (recordingState) {
        recordingState.isPaused = true;
    }
    
    await interaction.reply({
        content: `Session "${sessionState.campaignName}" paused. Use \`/session resume\` to continue.`,
        ephemeral: false
    });
}

async function handleResume(interaction) {
    // Check if user has admin permissions
    if (!interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) {
        return interaction.reply({ 
            content: 'You need administrator permissions to resume a session.', 
            ephemeral: true 
        });
    }

    const sessionState = await SessionState.findOne({
        guildId: interaction.guildId,
        status: 'paused'
    });

    if (!sessionState) {
        await interaction.reply({ content: 'No paused session found.', ephemeral: true });
        return;
    }

    await sessionState.resumeSession();

    // Resume the recording if it exists
    const recordingState = activeRecordings.get(interaction.guildId);
    if (recordingState) {
        recordingState.isPaused = false;
    }
    
    await interaction.reply({
        content: `Session "${sessionState.campaignName}" resumed. Recording continues.`,
        ephemeral: false
    });
}

async function handleStatus(interaction) {
    const sessionState = await SessionState.findOne({
        guildId: interaction.guildId,
        status: { $in: ['active', 'paused'] }
    });

    if (!sessionState) {
        await interaction.reply({ content: 'No active session found.', ephemeral: true });
        return;
    }

    const duration = sessionState.getSessionDuration();
    const statusMessage = `**Campaign:** ${sessionState.campaignName}\n` +
        `**Status:** ${sessionState.status}\n` +
        `**Duration:** ${formatDuration(duration)}\n` +
        `**Language:** ${sessionState.language}\n` +
        `**Highlights:** ${sessionState.highlights.length}\n` +
        `**Characters:** ${sessionState.characters.length}`;

    await interaction.reply({
        content: statusMessage,
        ephemeral: true
    });
}

async function handleHighlight(interaction) {
    const description = interaction.options.getString('description');
    const sessionState = await SessionState.findOne({
        guildId: interaction.guildId,
        status: { $in: ['active', 'paused'] }
    });

    if (!sessionState) {
        await interaction.reply({ content: 'No active session found.', ephemeral: true });
        return;
    }

    await sessionState.addHighlight({
        timestamp: new Date(),
        description: description,
        addedBy: interaction.user.id
    });

    await interaction.reply({
        content: 'Highlight added to the session.',
        ephemeral: true
    });
}

async function handleTranslate(interaction) {
    const targetLanguage = interaction.options.getString('language');
    const sessionState = await SessionState.findOne({
        guildId: interaction.guildId,
        status: { $in: ['active', 'paused'] }
    });

    if (!sessionState) {
        await interaction.reply({ content: 'No active session found.', ephemeral: true });
        return;
    }

    await interaction.deferReply({ ephemeral: true });

    try {
        const translatedText = await translateText(sessionState.transcription, targetLanguage);
        await interaction.editReply({
            content: `Translation to ${targetLanguage}:\n\n${translatedText}`,
            ephemeral: true
        });
    } catch (error) {
        await interaction.editReply({
            content: 'Failed to translate the session. Please try again later.',
            ephemeral: true
        });
    }
}

async function handleEnd(interaction) {
    // Check if user has admin permissions
    if (!interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) {
        return interaction.reply({ 
            content: 'You need administrator permissions to end the session.', 
            ephemeral: true 
        });
    }
    
    try {
        // Check if there's an active session in memory or database
        const hasActiveConnection = activeConnections.has(interaction.guildId);
        
        // Check for active sessions in MongoDB
        const activeSession = await SessionState.findOne({
            guildId: interaction.guildId,
            status: { $in: ['active', 'paused'] }
        });
        
        if (!hasActiveConnection && !activeSession) {
            return interaction.reply({ 
                content: 'No active session found. Use `/session start` to start a new session.', 
                ephemeral: true 
            });
        }

        // Defer the reply immediately to prevent timeout
        await interaction.deferReply({ ephemeral: false });

        // Get the text channel for posting summaries
        const guildConfig = await getGuildConfig(interaction.guildId);
        let textChannel = null;
        
        if (guildConfig?.textChannelId) {
            textChannel = client.channels.cache.get(guildConfig.textChannelId);
        }
        
        if (!textChannel) {
            textChannel = interaction.channel;
        }

        // Generate final summary before closing
        const recordingState = activeRecordings.get(interaction.guildId);
        let summaryText = 'Session has been ended. Voice recording and transcription have stopped.';
        
        if (recordingState) {
            try {
                const summary = await generateSummary(activeRecordings, client.users, interaction.guildId);
                
                if (summary.text.trim()) {
                    // Split the summary into Discord-friendly chunks
                    const chunks = splitSummaryForDiscord(
                        summary.text,
                        summary.metadata.campaignName,
                        summary.metadata.sessionDuration
                    );
                    
                    // Send each chunk as a separate message to the text channel
                    // for (const chunk of chunks) {
                    //     await textChannel.send(chunk);
                    // }
                    
                    // Send cliff notes if available
                    if (summary.cliffNotes) {
                        await textChannel.send('**Cliff Notes:**\n' + summary.cliffNotes);
                    }
                }
            } catch (summaryError) {
                console.error('Error generating final summary:', summaryError);
                await textChannel.send('An error occurred while generating the final summary. The session has been ended, but the summary may be incomplete.');
            }
        }
        
        // Close voice connection if active
        const connection = activeConnections.get(interaction.guildId);
        if (connection) {
            connection.destroy();
            activeConnections.delete(interaction.guildId);
        }
        
        // Clear recording state
        if (activeRecordings.has(interaction.guildId)) {
            const recordingState = activeRecordings.get(interaction.guildId);
            if (recordingState.summaryTimer) {
                clearInterval(recordingState.summaryTimer);
            }
            activeRecordings.delete(interaction.guildId);
        }
        
        // End the session in MongoDB if it exists
        if (activeSession) {
            await activeSession.endSession();
            summaryText += `\nSession "${activeSession.campaignName}" has been marked as ended in the database.`;
        }
        
        // Edit the deferred reply
        await interaction.editReply(summaryText);
    } catch (error) {
        console.error('Error during session end:', error);
        try {
            if (interaction.deferred) {
                await interaction.editReply({ 
                    content: 'An error occurred during session end. Please check the text channel for the summary.', 
                    ephemeral: true 
                });
            } else {
                await interaction.reply({ 
                    content: 'An error occurred during session end. Please check the text channel for the summary.', 
                    ephemeral: true 
                });
            }
        } catch (replyError) {
            console.error('Error sending reply:', replyError);
        }
    }
}

function formatDuration(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);

    return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
} 