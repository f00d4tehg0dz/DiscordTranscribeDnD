import mongoose from 'mongoose';
import { connectDB } from './database.js';
import Summary from '../models/Summary.js';
import { generateCliffNotes } from './summary.js';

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

        // Generate new cliff notes
        console.log('Generating cliff notes...');
        const newCliffNotes = await generateCliffNotes(decryptedSummary);
        console.log('Cliff notes generated successfully');

        // Encrypt and save the new cliff notes
        summary.encryptCliffNotes(newCliffNotes);
        await summary.save();

        console.log('Cliff notes saved successfully');
        return newCliffNotes;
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
    .then(cliffNotes => {
        console.log('\nGenerated Cliff Notes:');
        console.log(cliffNotes);
        process.exit(0);
    })
    .catch(error => {
        console.error('Failed to generate cliff notes:', error);
        process.exit(1);
    }); 