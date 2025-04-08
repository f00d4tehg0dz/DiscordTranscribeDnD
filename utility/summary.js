import { formatTime, formatMessageContent, timeSince } from './formatting.js';
import { connectDB } from './database.js';
import Summary from '../models/Summary.js';
import Campaign from '../models/Campaign.js';
import crypto from 'crypto';

const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY;

if (!ENCRYPTION_KEY) {
  throw new Error('ENCRYPTION_KEY environment variable is not set');
}

// Ensure the key is the correct length (32 bytes for AES-256)
const validateKey = (key) => {
  const keyBuffer = Buffer.from(key, 'base64');
//   if (keyBuffer.length !== 32) {
//     throw new Error('ENCRYPTION_KEY must be 32 bytes (64 hex characters)');
//   }
  return keyBuffer;
};

const encrypt = (text) => {
  try {
    const keyBuffer = validateKey(ENCRYPTION_KEY);
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-gcm', keyBuffer, iv);
    let encrypted = cipher.update(text, 'utf8', 'base64');
    encrypted += cipher.final('base64');
    const authTag = cipher.getAuthTag();
    return {
      iv: iv.toString('base64'),
      encryptedData: encrypted,
      authTag: authTag.toString('base64')
    };
  } catch (error) {
    console.error('Encryption error:', error);
    throw new Error('Failed to encrypt summary: ' + (error instanceof Error ? error.message : 'Unknown error'));
  }
};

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

/**
 * Generates a comprehensive summary from the active recordings and users
 * @param {Map} activeRecordings - Map of active recordings
 * @param {Object} users - Object containing user information
 * @param {string} guildId - The guild ID
 * @param {Date} [fromTime=null] - Optional start time for filtering messages
 * @returns {Object} Summary object containing text and metadata
 */
export async function generateSummary(activeRecordings, users, guildId, fromTime = null) {
    const recordingState = activeRecordings.get(guildId);
    if (!recordingState) {
        console.error('No recording state found for guild:', guildId);
        return { text: '', cliffNotes: '', metadata: {} };
    }
    
    const transcriptions = recordingState.transcriptions || {};
    
    // Check if there are any transcriptions
    const hasTranscriptions = Object.values(transcriptions).some(userTranscriptions => 
        Array.isArray(userTranscriptions) && userTranscriptions.length > 0
    );
    
    if (!hasTranscriptions) {
        console.log('No transcriptions found for guild:', guildId);
        return { text: '', cliffNotes: '', metadata: {} };
    }
    
    const summaryLines = [];
    let relevantTranscriptions = {};
    
    // Add campaign name as header
    const campaignName = recordingState.campaignName || 'DnD Campaign Session';
    summaryLines.push(`# ${campaignName}\n`);
    
    // Filter transcriptions by time if needed
    if (fromTime) {
        Object.entries(transcriptions).forEach(([userId, userTranscriptions]) => {
            relevantTranscriptions[userId] = userTranscriptions.filter(t => t.timestamp >= fromTime);
        });
    } else {
        relevantTranscriptions = transcriptions;
    }
    
    // Process transcriptions in chunks to avoid memory issues
    const CHUNK_SIZE = 1000; // Process 1000 transcriptions at a time
    const allTranscriptionsSorted = [];
    
    // Sort transcriptions by user first to maintain conversation context
    Object.entries(relevantTranscriptions).forEach(([userId, userTranscriptions]) => {
        if (Array.isArray(userTranscriptions)) {
            // Sort user's transcriptions by timestamp
            userTranscriptions.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
            
            // Process in chunks
            for (let i = 0; i < userTranscriptions.length; i += CHUNK_SIZE) {
                const chunk = userTranscriptions.slice(i, i + CHUNK_SIZE);
                chunk.forEach(t => {
                    if (t && t.text && t.timestamp) {
                        allTranscriptionsSorted.push({
                            userId,
                            text: t.text,
                            timestamp: t.timestamp
                        });
                    }
                });
            }
        }
    });
    
    // Sort all transcriptions chronologically
    allTranscriptionsSorted.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
    
    // Group by speaker with timestamps and intelligent paragraph breaks
    let currentSpeaker = null;
    let currentMessages = [];
    let lastTimestamp = null;
    let messageCount = 0;
    
    // Process all transcriptions in chronological order
    for (const t of allTranscriptionsSorted) {
        const userName = users[t.userId] || 'Unknown';
        const formattedTime = formatTime(t.timestamp);
        
        // If new speaker or significant time gap (2 minutes)
        if (currentSpeaker !== t.userId || 
            (lastTimestamp && (t.timestamp.getTime() - lastTimestamp.getTime()) > 120000)) {
            
            // Output previous speaker's content if any
            if (currentMessages.length > 0) {
                // Add formatted messages with appropriate line breaks
                const formattedContent = formatMessageContent(currentMessages);
                const speakerLabel = currentSpeaker === recordingState.dmUserId ? 
                    `**${users[currentSpeaker]} (DM)**` : 
                    `**${users[currentSpeaker]}**`;
                summaryLines.push(`${speakerLabel} (${formatTime(currentMessages[0].timestamp)}):\n${formattedContent}`);
                messageCount++;
            }
            
            // Start new speaker group
            currentSpeaker = t.userId;
            currentMessages = [{text: t.text, timestamp: t.timestamp}];
        } else {
            // Continue with same speaker
            currentMessages.push({text: t.text, timestamp: t.timestamp});
        }
        
        lastTimestamp = t.timestamp;
        
        // Periodically check memory usage
        if (messageCount % 100 === 0) {
            const used = process.memoryUsage();
            console.log(`Memory usage after ${messageCount} messages:`, {
                heapUsed: Math.round(used.heapUsed / 1024 / 1024) + 'MB',
                heapTotal: Math.round(used.heapTotal / 1024 / 1024) + 'MB'
            });
        }
    }
    
    // Don't forget the last speaker
    if (currentMessages.length > 0) {
        const formattedContent = formatMessageContent(currentMessages);
        const speakerLabel = currentSpeaker === recordingState.dmUserId ? 
            `**${users[currentSpeaker]} (DM)**` : 
            `**${users[currentSpeaker]}**`;
        summaryLines.push(`${speakerLabel} (${formatTime(currentMessages[0].timestamp)}):\n${formattedContent}`);
    }
    
    // Add session time information
    const sessionDuration = recordingState.sessionStart ? timeSince(recordingState.sessionStart) : 'unknown duration';
    
    // Generate cliff notes using ChatGPT
    const summaryText = summaryLines.join('\n\n');
    let cliffNotes;
    try {
        console.log('Generating cliff notes...');
        cliffNotes = await generateCliffNotes(summaryText);
        console.log('Cliff notes generated successfully');
    } catch (error) {
        console.error('Failed to generate cliff notes:', error);
        throw error;
    }
    
    const summaryMetadata = {
        users: Object.values(users),
        sessionDuration: sessionDuration,
        timestamp: new Date(),
        campaignName: campaignName,
        messageCount: messageCount
    };

    // Store summary in MongoDB
    try {
        await connectDB();
        
        // Find or create campaign with upsert to handle concurrent operations
        const campaign = await Campaign.findOneAndUpdate(
            { guildId },
            {
                $setOnInsert: {
                    name: campaignName,
                    dmUserId: recordingState.dmUserId
                }
            },
            { 
                upsert: true,
                new: true,
                setDefaultsOnInsert: true
            }
        );
        
        // Get next session number
        const lastSummary = await Summary.findOne({ guildId }).sort({ sessionNumber: -1 });
        const sessionNumber = lastSummary ? lastSummary.sessionNumber + 1 : 1;
        
        // Create new summary document
        const summary = new Summary({
            guildId,
            campaignId: campaign._id,
            sessionNumber,
            sessionStart: recordingState.sessionStart,
            sessionEnd: new Date(),
            participants: Object.entries(users).map(([userId, username]) => ({
                userId,
                username,
                isDM: userId === recordingState.dmUserId
            }))
        });

        // Use the model's methods to encrypt the summary and cliff notes
        console.log('Encrypting summary and cliff notes...');
        console.log('Summary text length:', summaryText.length);
        console.log('Cliff notes length:', cliffNotes.length);
        
        summary.encryptSummary(summaryText);
        summary.encryptCliffNotes(cliffNotes);
        
        console.log('Encryption completed. Verifying data...');
        console.log('encryptedSummary:', summary.encryptedSummary);
        console.log('encryptedCliffNotes:', summary.encryptedCliffNotes);
        
        // Save summary to database
        await summary.save();
        
        console.log('Summary and cliff notes saved to database');
        
        return {
            text: summaryText,
            cliffNotes,
            metadata: summaryMetadata
        };
    } catch (error) {
        console.error('Error saving summary to database:', error);
        throw error;
    }
}

/**
 * Generates cliff notes from the full summary using ChatGPT
 * @param {string} summaryText - The complete session summary
 * @returns {Promise<string>} Concise cliff notes version of the summary
 */
export async function generateCliffNotes(summaryText) {
    try {
        const response = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`
            },
            body: JSON.stringify({
                model: 'gpt-3.5-turbo',
                messages: [
                    {
                        role: 'system',
                        content: 'You are a D&D session summarizer that creates concise, well-structured cliff notes. Focus on key story beats, major decisions, and important discoveries.'
                    },
                    {
                        role: 'user',
                        content: `Please create structured cliff notes from this D&D session summary:\n\n${summaryText}`
                    }
                ],
                temperature: 0.7,
                max_tokens: 500
            })
        });

        if (!response.ok) {
            throw new Error(`OpenAI API error: ${response.statusText}`);
        }

        const data = await response.json();
        if (!data.choices?.[0]?.message?.content) {
            throw new Error('Invalid response from OpenAI API');
        }

        return data.choices[0].message.content.trim();
    } catch (error) {
        console.error('Error generating cliff notes:', error);
        throw error;
    }
}

/**
 * Splits a summary into Discord-friendly chunks
 * @param {string} summaryText - The full summary text
 * @param {string} campaignName - The campaign name
 * @param {string} sessionDuration - The session duration
 * @returns {Array} Array of formatted message chunks
 */
export function splitSummaryForDiscord(summaryText, campaignName, sessionDuration) {
    const chunks = [];
    let currentChunk = '';
    const lines = summaryText.split('\n\n');
    
    for (const line of lines) {
        if (currentChunk.length + line.length + 2 > 1900) { // Leave room for formatting
            chunks.push(currentChunk);
            currentChunk = line;
        } else {
            currentChunk += (currentChunk ? '\n\n' : '') + line;
        }
    }
    if (currentChunk) {
        chunks.push(currentChunk);
    }
    
    // Format each chunk with headers and footers
    return chunks.map((chunk, i) => {
        const header = i === 0 ? `# ${campaignName}\n\n` : '';
        const footer = i === chunks.length - 1 ? `\n\n*Session Duration: ${sessionDuration}*` : '';
        return `${header}${chunk}${footer}`;
    });
} 