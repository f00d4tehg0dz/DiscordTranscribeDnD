import mongoose from 'mongoose';
import { connectDB } from './database.js';
import Summary from '../models/Summary.js';
import { generateCliffNotes } from './summary.js';
import { config } from 'dotenv';
import path from 'path';

// Load environment variables based on the environment
if (process.env.NODE_ENV === 'development') {
    config({ path: path.resolve(process.cwd(), '.env.local') });
} else {
    config({ path: path.resolve(process.cwd(), '.env') });
}

// Player name mappings
const PLAYER_NAME_MAPPINGS = {
    'Risen': 'Rhysand',
    'Alphen': 'Elfin',
    'Ilmari': 'Illmuri',
    'Smokey': 'Smokey',
    'Ozzy': 'Ozzy',
    'DM': 'DM',
    'Ryzen': 'Rhysand'
};

// Phrases to remove from summaries
const UNWANTED_PHRASES = [
    'Thank you for listening!',
    'Thank you for watching!',
    'Thank you for watching! 🙂',
    'Use emojis to indicate the tone of the dialogue, but only when appropriate, but only when they enhance the emotional context or action. Thank you for watching!',
    '🙏🏼',
    'Use the following format for the transcription, but only when appropriate.',
    'Use the following format for the transcription, but only when appropriate, but only when appropriate.',
    'This is a Dungeons & Dragons session with fantasy terms, character names, and role-playing game terminology. Use the following format for the transcription.',
    'Use emojis to indicate the tone of the dialogue, but only when appropriate.',
    'Use emojis to indicate the tone of the dialogue, but only when appropriate, but not when they enhance the emotional context or action.',
    'Session Summary:',
    'Participants:',
    'Summary:',
    'Cliff Notes:',
    'Thank you for watching.',
];

function cleanSummaryText(text) {
    if (!text) return '';
    let cleanedText = text;
    
    // Remove unwanted phrases
    UNWANTED_PHRASES.forEach(phrase => {
        cleanedText = cleanedText.replace(new RegExp(phrase, 'gi'), '').trim();
    });
    
    // Replace player names
    Object.entries(PLAYER_NAME_MAPPINGS).forEach(([incorrect, correct]) => {
        const regex = new RegExp(`\\b${incorrect}\\b`, 'gi');
        cleanedText = cleanedText.replace(regex, correct);
    });
    
    // Remove multiple consecutive newlines
    cleanedText = cleanedText.replace(/\n{3,}/g, '\n\n');
    
    // Remove leading/trailing whitespace
    cleanedText = cleanedText.trim();
    
    return cleanedText;
}

async function generateCliffNotesForSummary(summaryId) {
    try {
        console.log('Connecting to MongoDB...');
        await connectDB();
        console.log('Connected to MongoDB successfully');

        console.log('Finding summary with ID:', summaryId);
        const summary = await Summary.findById(summaryId);
        if (!summary) {
            throw new Error(`Summary not found with ID: ${summaryId}`);
        }

        console.log('Decrypting summary text...');
        const decryptedText = summary.decryptSummary();
        if (!decryptedText) {
            throw new Error('Failed to decrypt summary text');
        }

        console.log('Cleaning summary text...');
        const cleanedText = cleanSummaryText(decryptedText);
        if (!cleanedText) {
            throw new Error('Summary text is empty after cleaning');
        }

        console.log('Generating cliff notes...');
        const cliffNotes = await generateCliffNotes(cleanedText);
        if (!cliffNotes) {
            throw new Error('Failed to generate cliff notes');
        }

        console.log('Encrypting and saving cliff notes...');
        summary.encryptCliffNotes(cliffNotes);
        await summary.save();

        console.log('Successfully generated and saved cliff notes');
        return cliffNotes;
    } catch (error) {
        console.error('Error generating cliff notes:', error);
        throw error;
    }
}

// Get summary ID from command line arguments
const summaryId = process.argv[2];
if (!summaryId) {
    console.error('Please provide a summary ID as a command line argument');
    process.exit(1);
}

// Run the function
generateCliffNotesForSummary(summaryId)
    .then(cliffNotes => {
        console.log('Generated cliff notes:', cliffNotes);
        process.exit(0);
    })
    .catch(error => {
        console.error('Failed to generate cliff notes:', error);
        process.exit(1);
    }); 