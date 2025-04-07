import { formatTime, formatMessageContent, timeSince } from './formatting.js';
import { connectDB } from './database.js';
import Summary from '../models/Summary.js';
import Campaign from '../models/Campaign.js';
import crypto from 'crypto';

const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');

const encrypt = (text) => {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(ENCRYPTION_KEY, 'hex'), iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();
  return {
    iv: iv.toString('hex'),
    encryptedData: encrypted,
    authTag: authTag.toString('hex')
  };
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
    if (!recordingState) return { text: '', metadata: {} };
    
    const transcriptions = recordingState.transcriptions;
    const summaryLines = [];
    let relevantTranscriptions = {};
    
    // Filter transcriptions by time if needed
    if (fromTime) {
        Object.entries(transcriptions).forEach(([userId, userTranscriptions]) => {
            relevantTranscriptions[userId] = userTranscriptions.filter(t => t.timestamp >= fromTime);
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
    allTranscriptionsSorted.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
    
    // Group by speaker with timestamps and intelligent paragraph breaks
    let currentSpeaker = null;
    let currentMessages = [];
    let lastTimestamp = null;
    
    // Process all transcriptions in chronological order
    allTranscriptionsSorted.forEach((t, i) => {
        const userName = users[t.userId] || 'Unknown';
        const formattedTime = formatTime(t.timestamp);
        
        // If new speaker or significant time gap (2 minutes)
        if (currentSpeaker !== t.userId || 
            (lastTimestamp && (t.timestamp.getTime() - lastTimestamp.getTime()) > 120000)) {
            
            // Output previous speaker's content if any
            if (currentMessages.length > 0) {
                // Add formatted messages with appropriate line breaks
                const formattedContent = formatMessageContent(currentMessages);
                const speakerLabel = currentSpeaker === recordingState.dmUserId ? '**DM**' : `**${users[currentSpeaker]}**`;
                summaryLines.push(`${speakerLabel} (${formatTime(currentMessages[0].timestamp)}):\n${formattedContent}`);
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
        const speakerLabel = currentSpeaker === recordingState.dmUserId ? '**DM**' : `**${users[currentSpeaker]}**`;
        summaryLines.push(`${speakerLabel} (${formatTime(currentMessages[0].timestamp)}):\n${formattedContent}`);
    }
    
    // Add session time information
    const sessionDuration = recordingState.sessionStart ? timeSince(recordingState.sessionStart) : 'unknown duration';
    
    const summaryText = summaryLines.join('\n\n');
    const summaryMetadata = {
        users: Object.values(users),
        sessionDuration: sessionDuration,
        timestamp: new Date(),
        campaignName: recordingState.campaignName || 'DnD Campaign Session'
    };

    // Store summary in MongoDB
    try {
        await connectDB();
        
        // Find or create campaign
        let campaign = await Campaign.findOne({ guildId });
        if (!campaign) {
            campaign = new Campaign({
                guildId,
                name: recordingState.campaignName || 'DnD Campaign Session',
                dmUserId: recordingState.dmUserId
            });
            await campaign.save();
        }
        
        // Get next session number
        const lastSummary = await Summary.findOne({ guildId }).sort({ sessionNumber: -1 });
        const sessionNumber = lastSummary ? lastSummary.sessionNumber + 1 : 1;
        
        // Create and encrypt summary
        const summary = new Summary({
            guildId,
            campaignId: campaign._id,
            sessionNumber,
            sessionStart: recordingState.sessionStart,
            sessionEnd: new Date(),
            encryptedSummary: encrypt(summaryText),
            participants: Object.entries(users).map(([userId, username]) => ({
                userId,
                username,
                isDM: userId === recordingState.dmUserId
            }))
        });
        await summary.save();
    } catch (error) {
        console.error('Error saving summary to database:', error);
    }

    return {
        text: summaryText,
        metadata: summaryMetadata
    };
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