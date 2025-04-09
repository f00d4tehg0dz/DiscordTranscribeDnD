import { formatTime, formatMessageContent, timeSince } from './formatting.js';
import { connectDB, cachedQuery, cachedFindOne, insertWithCache, updateWithCache } from './database.js';
import Summary from '../models/Summary.js';
import Campaign from '../models/Campaign.js';
import { SessionState } from '../models/SessionState.js';
import crypto from 'crypto';
import { client } from '../index.js';
import mongoose from 'mongoose';
import { encrypt } from './encryption.js';
import { generateCliffNotes } from './cliffNotes.js';
    
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY;

// Constants for optimization
const MAX_CONCURRENT_TRANSCRIPTIONS = 5;
const CHUNK_SIZE = 50;
const MAX_RETRIES = 3;
const RETRY_DELAY = 1000;
const MAX_SESSION_DURATION = 8 * 60 * 60 * 1000; // 8 hours in milliseconds
const MEMORY_THRESHOLD = 0.8; // 80% memory usage threshold

// Memory monitoring
let memoryUsage = {
    lastCheck: Date.now(),
    usage: 0
};

// Function to check memory usage
function checkMemoryUsage() {
    const currentUsage = process.memoryUsage().heapUsed / process.memoryUsage().heapTotal;
    memoryUsage = {
        lastCheck: Date.now(),
        usage: currentUsage
    };
    return currentUsage;
}

// Function to process transcriptions in parallel with rate limiting
async function processTranscriptions(transcriptions, users) {
    const results = [];
    const chunks = [];
    
    // Split transcriptions into chunks for parallel processing
    for (let i = 0; i < transcriptions.length; i += CHUNK_SIZE) {
        chunks.push(transcriptions.slice(i, i + CHUNK_SIZE));
    }
    
    // Process chunks in parallel with rate limiting
    for (let i = 0; i < chunks.length; i += MAX_CONCURRENT_TRANSCRIPTIONS) {
        const currentChunks = chunks.slice(i, i + MAX_CONCURRENT_TRANSCRIPTIONS);
        const chunkResults = await Promise.all(
            currentChunks.map(chunk => processChunk(chunk, users))
        );
        results.push(...chunkResults);
        
        // Check memory usage and pause if needed
        if (checkMemoryUsage() > MEMORY_THRESHOLD) {
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
    }
    
    return results.join('\n');
}

// Function to process a single chunk of transcriptions
async function processChunk(chunk, users) {
    return chunk.map(([userId, data]) => {
        const user = users.get(userId);
        const username = user ? user.username : 'Unknown User';
        return `[${new Date(data.timestamp).toLocaleTimeString()}] ${username}: ${data.text}`;
    }).join('\n');
}

// Ensure the key is the correct length (32 bytes for AES-256)
const validateKey = (key) => {
  const keyBuffer = Buffer.from(key, 'base64');
//   if (keyBuffer.length !== 32) {
//     throw new Error('ENCRYPTION_KEY must be 32 bytes (64 hex characters)');
//   }
  return keyBuffer;
};

// Function to get a Discord username from user ID
async function getUsernameFromDiscord(userId) {
  try {
    // First, check if we can find the user in cache
    let user = client.users.cache.get(userId);
    
    // If not in cache, try to fetch from API
    if (!user) {
      try {
        user = await client.users.fetch(userId, { force: true });
      } catch (fetchError) {
        console.error(`Error fetching user details for ${userId}:`, fetchError);
        return null;
      }
    }
    
    if (user) {
      return user.username;
    }
    
    return null;
  } catch (error) {
    console.error(`Error getting username for ${userId}:`, error);
    return null;
  }
}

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
 * @param {Object} [campaign=null] - Optional campaign object
 * @returns {Object} Summary object containing text and metadata
 */
export async function generateSummary(activeRecordings, users, guildId) {
    try {
        // Validate required parameters
        if (!activeRecordings || !users || !guildId) {
            throw new Error('Missing required parameters for summary generation');
        }

        // Get recording state with caching
        const recordingState = activeRecordings.get(guildId);
        if (!recordingState) {
            throw new Error('No active recording found for this guild');
        }

        // Check session duration
        const sessionDuration = Date.now() - recordingState.sessionStart;
        if (sessionDuration > MAX_SESSION_DURATION) {
            console.warn('Session duration exceeds maximum recommended duration');
        }

        // Check for transcriptions with retry mechanism
        let transcriptions = recordingState.transcriptions;
        let retryCount = 0;

        while (!transcriptions || Object.keys(transcriptions).length === 0) {
            if (retryCount >= MAX_RETRIES) {
                console.log('No transcriptions found after retries');
                return null;
            }
            await new Promise(resolve => setTimeout(resolve, RETRY_DELAY));
            transcriptions = recordingState.transcriptions;
            retryCount++;
        }

        // Get or create campaign with caching
        let campaign = await cachedFindOne(Campaign, { 
            guildId, 
            name: recordingState.campaignName 
        });

        if (!campaign) {
            campaign = await insertWithCache(Campaign, {
                guildId,
                name: recordingState.campaignName,
                dmUserId: recordingState.dmUserId
            });
        }

        // Process transcriptions in parallel with rate limiting
        const allTranscriptions = Object.entries(transcriptions)
            .sort((a, b) => a[1].timestamp - b[1].timestamp);

        const summaryText = await processTranscriptions(allTranscriptions, users);

        // Generate cliff notes
        const cliffNotes = await generateCliffNotes(summaryText);

        // Encrypt the data
        const encryptedSummary = encrypt(summaryText);
        const encryptedCliffNotes = encrypt(cliffNotes);

        // Create and save summary with optimized database operations
        const summary = await insertWithCache(Summary, {
            guildId,
            campaignId: campaign._id,
            summary: encryptedSummary,
            cliffNotes: encryptedCliffNotes,
            sessionStart: recordingState.sessionStart,
            sessionEnd: new Date(),
            status: 'completed',
            duration: sessionDuration
        });

        // Update session state
        await updateWithCache(SessionState, 
            { guildId, status: 'in_progress' },
            { 
                $set: { 
                    status: 'completed',
                    endTime: new Date(),
                    transcription: encryptedSummary
                }
            }
        );

        return {
            summary: summaryText,
            cliffNotes,
            sessionStart: recordingState.sessionStart,
            sessionEnd: new Date(),
            duration: sessionDuration
        };

    } catch (error) {
        console.error('Error generating summary:', error);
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
    try {
        // Validate inputs
        if (!summaryText || typeof summaryText !== 'string') {
            throw new Error('Invalid summary text provided');
        }
        if (!campaignName || typeof campaignName !== 'string') {
            throw new Error('Invalid campaign name provided');
        }
        if (!sessionDuration || typeof sessionDuration !== 'string') {
            throw new Error('Invalid session duration provided');
        }

        // Sanitize inputs
        const sanitizedText = summaryText.trim();
        const sanitizedCampaignName = campaignName.trim();
        const sanitizedDuration = sessionDuration.trim();

        if (sanitizedText.length === 0) {
            throw new Error('Empty summary text provided');
        }

        const chunks = [];
        let currentChunk = '';
        const lines = sanitizedText.split('\n\n');
        
        // Process each line
        for (const line of lines) {
            const lineLength = line.length;
            
            // If adding this line would exceed Discord's limit
            if (currentChunk.length + lineLength + 2 > 1900) {
                // If the current chunk is not empty, save it
                if (currentChunk) {
                    chunks.push(currentChunk);
                    currentChunk = '';
                }
                
                // If a single line is too long, split it
                if (lineLength > 1900) {
                    const words = line.split(' ');
                    let tempLine = '';
                    for (const word of words) {
                        if (tempLine.length + word.length + 1 > 1900) {
                            chunks.push(tempLine);
                            tempLine = word;
                        } else {
                            tempLine += (tempLine ? ' ' : '') + word;
                        }
                    }
                    if (tempLine) {
                        currentChunk = tempLine;
                    }
                } else {
                    currentChunk = line;
                }
            } else {
                currentChunk += (currentChunk ? '\n\n' : '') + line;
            }
        }
        
        // Add the last chunk if it exists
        if (currentChunk) {
            chunks.push(currentChunk);
        }
        
        // Format each chunk with headers and footers
        return chunks.map((chunk, i) => {
            const header = i === 0 ? '' : '';
            const footer = i === chunks.length - 1 ? `\n\n*Session Duration: ${sanitizedDuration}*` : '';
            return `${header}${chunk}${footer}`;
        });
    } catch (error) {
        console.error('Error splitting summary for Discord:', error);
        throw error;
    }
} 