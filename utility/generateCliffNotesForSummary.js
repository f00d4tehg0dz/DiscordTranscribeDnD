import mongoose from 'mongoose';
import { connectDB } from './database.js';
import Summary from '../models/Summary.js';
import { generateCliffNotes } from './summary.js';

// Player name mappings
const PLAYER_NAME_MAPPINGS = {
    'Risen': 'Rhysand',
    'Alphen': 'Elfin',
    'Ilmari': 'Illmuri'
    // Add more mappings as needed
};

// Phrases to remove from summaries
const UNWANTED_PHRASES = [
    'Thank you for listening!',
    'Thank you for watching!',
    'Use emojis to indicate the tone of the dialogue, but only when appropriate, but only when they enhance the emotional context or action. Thank you for watching!',
    '🙏🏼',
    'Use the following format for the transcription, but only when appropriate.',
    'Thank you for watching! 🙂',
    'Use the following format for the transcription, but only when appropriate, but only when appropriate.',
    'This is a Dungeons & Dragons session with fantasy terms, character names, and role-playing game terminology. Use the following format for the transcription.'
];

function cleanSummaryText(text) {
    if (!text) return '';
    let cleanedText = text;
    
    // Remove unwanted phrases
    UNWANTED_PHRASES.forEach(phrase => {
        cleanedText = cleanedText.replace(phrase, '').trim();
    });
    
    // Replace player names
    Object.entries(PLAYER_NAME_MAPPINGS).forEach(([incorrect, correct]) => {
        const regex = new RegExp(`\\b${incorrect}\\b`, 'g');
        cleanedText = cleanedText.replace(regex, correct);
    });
    
    return cleanedText;
}

async function generateCliffNotesForSummary(summaryId) {
    try {
        await connectDB();
        
        // Find the summary by ID
        const summary = await Summary.findById(summaryId);
        if (!summary) {
            throw new Error(`Summary with ID ${summaryId} not found`);
        }

        // Decrypt the summary text
        const decryptedSummary = summary.decryptSummary();
        if (!decryptedSummary) {
            throw new Error('Failed to decrypt summary');
        }

        // Clean the summary text
        const cleanedSummary = cleanSummaryText(decryptedSummary);
        if (!cleanedSummary) {
            throw new Error('Summary is empty after cleaning');
        }

        // Generate new cliff notes
        console.log('Generating cliff notes...');
        const newCliffNotes = await generateCliffNotes(cleanedSummary);
        console.log('Cliff notes generated successfully');

        // Clean the cliff notes
        const cleanedCliffNotes = cleanSummaryText(newCliffNotes);
        if (!cleanedCliffNotes) {
            throw new Error('Cliff notes are empty after cleaning');
        }

        // Encrypt and save both the cleaned summary and cliff notes
        summary.encryptSummary(cleanedSummary);
        summary.encryptCliffNotes(cleanedCliffNotes);
        await summary.save();

        console.log('Summary and cliff notes saved successfully');
        return {
            summary: cleanedSummary,
            cliffNotes: cleanedCliffNotes
        };
    } catch (error) {
        console.error('Error generating cliff notes:', error);
        throw error;
    }
}

// Get the summary ID from command line arguments
const summaryId = process.argv[2];
if (!summaryId) {
    console.error('Please provide a summary ID');
    process.exit(1);
}

generateCliffNotesForSummary(summaryId)
    .then(result => {
        console.log('\nCleaned Summary:');
        console.log(result.summary);
        console.log('\nGenerated Cliff Notes:');
        console.log(result.cliffNotes);
        process.exit(0);
    })
    .catch(error => {
        console.error('Failed to generate cliff notes:', error);
        process.exit(1);
    }); 