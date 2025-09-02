import mongoose from 'mongoose';
import { connectDB } from './utility/database.js';
import { Campaign } from './models/Campaign.js';
import { Summary } from './models/Summary.js';
import { decryptSummary, encryptSummary } from './utility/encryption.js';
import 'dotenv/config';

// Unwanted phrases to remove from summaries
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
    '[Lorelei (LUNA)]:',
    'context',
    '(DISCORD USERNAME):',
    '[Aris (DISCORD USERNAME)]:',
    'Please reattach the audio file',
    '[Character Name (DISCORD USERNAME)]:',
    '[Luna (MoonlitMystic)]:',
    '[Character Name]:',
    '[Template (DISCORD USERNAME)]:',
    '[Arthur (DISCORD USERNAME)]:',
    '[Liam (DISCORD USERNAME)]:',
    '[Adventurer (USERNAME):',
    '[[Sorcerer (DISCORD USERNAME)]:',
    '[Sir Gareth (DISCORD USERNAME)]:',
    '[Player 1 (DISCORD USERNAME)]:',
    '[Zarix (DISCORD USERNAME)]:',
    '[Athena (DISCORD USERNAME)]:',
    '[DM (DISCORD USERNAME)]:',
    '[Character Name (DISCORD USERNAME)]: [Dialogue].'
];

/**
 * Clean text by removing unwanted phrases
 * @param {string} text - Text to clean
 * @returns {string} - Cleaned text
 */
function cleanText(text) {
    if (!text) return text;
    
    let cleanedText = text;
    
    // Remove unwanted phrases
    UNWANTED_PHRASES.forEach(phrase => {
        // Use global case-insensitive replacement
        const regex = new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
        cleanedText = cleanedText.replace(regex, '').trim();
    });
    
    // Remove multiple consecutive newlines and extra spaces
    cleanedText = cleanedText.replace(/\n{3,}/g, '\n\n');
    cleanedText = cleanedText.replace(/\s{3,}/g, ' ');
    
    // Remove leading/trailing whitespace
    cleanedText = cleanedText.trim();
    
    return cleanedText;
}

/**
 * Main cleanup function
 */
async function cleanupLogs() {
    try {
        console.log('🔗 Connecting to MongoDB...');
        await connectDB();
        console.log('✅ Connected to MongoDB successfully');

        // Find "The Shattered Obelisk" campaign
        console.log('🔍 Looking for "The Shattered Obelisk" campaign...');
        const campaign = await Campaign.findOne({ 
            name: { $regex: /The Shattered Obelisk/i }
        });

        if (!campaign) {
            console.log('❌ Campaign "The Shattered Obelisk" not found in database');
            console.log('📋 Available campaigns:');
            const allCampaigns = await Campaign.find({}, 'name guildId');
            allCampaigns.forEach(c => {
                console.log(`  - ${c.name} (Guild: ${c.guildId})`);
            });
            return;
        }

        console.log(`✅ Found campaign: ${campaign.name} (ID: ${campaign._id})`);
        console.log(`   Guild ID: ${campaign.guildId}`);

        // Find all summaries for this campaign
        console.log('🔍 Finding summaries for this campaign...');
        const summaries = await Summary.find({ campaignId: campaign._id });
        
        console.log(`📊 Found ${summaries.length} summaries to process`);

        let processedCount = 0;
        let modifiedCount = 0;
        let errorCount = 0;

        for (const summary of summaries) {
            try {
                processedCount++;
                console.log(`\n📝 Processing summary ${processedCount}/${summaries.length} (ID: ${summary._id})`);
                
                let modified = false;
                
                // Process main summary
                if (summary.encryptedSummary) {
                    try {
                        const decryptedSummary = decryptSummary(summary.encryptedSummary);
                        const cleanedSummary = cleanText(decryptedSummary);
                        
                        if (cleanedSummary !== decryptedSummary) {
                            console.log('   🧹 Cleaning main summary...');
                            summary.encryptedSummary = encryptSummary(cleanedSummary);
                            modified = true;
                            
                            // Show what was removed (first 100 chars of difference)
                            const removedText = decryptedSummary.replace(cleanedSummary, '[REMOVED]');
                            if (removedText.length > 100) {
                                console.log(`   📄 Sample of removed content: ${removedText.substring(0, 100)}...`);
                            }
                        }
                    } catch (decryptError) {
                        console.error(`   ❌ Error decrypting main summary: ${decryptError.message}`);
                        errorCount++;
                        continue;
                    }
                }

                // Process cliff notes
                if (summary.encryptedCliffNotes) {
                    try {
                        const decryptedCliffNotes = decryptSummary(summary.encryptedCliffNotes);
                        const cleanedCliffNotes = cleanText(decryptedCliffNotes);
                        
                        if (cleanedCliffNotes !== decryptedCliffNotes) {
                            console.log('   🧹 Cleaning cliff notes...');
                            summary.encryptedCliffNotes = encryptSummary(cleanedCliffNotes);
                            modified = true;
                        }
                    } catch (decryptError) {
                        console.error(`   ❌ Error decrypting cliff notes: ${decryptError.message}`);
                        errorCount++;
                        continue;
                    }
                }

                // Save if modified
                if (modified) {
                    await summary.save();
                    modifiedCount++;
                    console.log('   ✅ Summary updated and saved');
                } else {
                    console.log('   ℹ️  No unwanted phrases found');
                }

            } catch (error) {
                console.error(`   ❌ Error processing summary ${summary._id}: ${error.message}`);
                errorCount++;
            }
        }

        // Final statistics
        console.log('\n📊 Cleanup Summary:');
        console.log(`   Total summaries processed: ${processedCount}`);
        console.log(`   Summaries modified: ${modifiedCount}`);
        console.log(`   Errors encountered: ${errorCount}`);
        console.log(`   Success rate: ${((processedCount - errorCount) / processedCount * 100).toFixed(1)}%`);

        if (modifiedCount > 0) {
            console.log('\n✅ Cleanup completed successfully!');
        } else {
            console.log('\n🎉 No unwanted phrases were found in any summaries!');
        }

    } catch (error) {
        console.error('💥 Fatal error during cleanup:', error);
    } finally {
        // Close MongoDB connection
        if (mongoose.connection.readyState === 1) {
            await mongoose.connection.close();
            console.log('\n🔌 MongoDB connection closed');
        }
    }
}

/**
 * Preview mode - shows what would be cleaned without making changes
 */
async function previewCleanup() {
    try {
        console.log('👁️  PREVIEW MODE - No changes will be made');
        console.log('🔗 Connecting to MongoDB...');
        await connectDB();

        const campaign = await Campaign.findOne({ 
            name: { $regex: /The Shattered Obelisk/i }
        });

        if (!campaign) {
            console.log('❌ Campaign "The Shattered Obelisk" not found');
            return;
        }

        console.log(`✅ Found campaign: ${campaign.name}`);

        const summaries = await Summary.find({ campaignId: campaign._id });
        console.log(`📊 Found ${summaries.length} summaries to analyze`);

        let foundIssues = 0;

        for (let i = 0; i < summaries.length; i++) {
            const summary = summaries[i];
            console.log(`\n📝 Analyzing summary ${i + 1}/${summaries.length}`);

            // Check main summary
            if (summary.encryptedSummary) {
                try {
                    const decryptedSummary = decryptSummary(summary.encryptedSummary);
                    const cleanedSummary = cleanText(decryptedSummary);
                    
                    if (cleanedSummary !== decryptedSummary) {
                        foundIssues++;
                        console.log('   🚨 Found unwanted phrases in main summary');
                        
                        // Show which phrases were found
                        UNWANTED_PHRASES.forEach(phrase => {
                            if (decryptedSummary.toLowerCase().includes(phrase.toLowerCase())) {
                                console.log(`      - Found: "${phrase}"`);
                            }
                        });
                    }
                } catch (error) {
                    console.log('   ❌ Error decrypting main summary');
                }
            }

            // Check cliff notes
            if (summary.encryptedCliffNotes) {
                try {
                    const decryptedCliffNotes = decryptSummary(summary.encryptedCliffNotes);
                    const cleanedCliffNotes = cleanText(decryptedCliffNotes);
                    
                    if (cleanedCliffNotes !== decryptedCliffNotes) {
                        foundIssues++;
                        console.log('   🚨 Found unwanted phrases in cliff notes');
                    }
                } catch (error) {
                    console.log('   ❌ Error decrypting cliff notes');
                }
            }

            if (foundIssues === 0) {
                console.log('   ✅ No issues found');
            }
        }

        console.log(`\n📊 Preview Summary: ${foundIssues} summaries have unwanted phrases`);

    } catch (error) {
        console.error('💥 Error during preview:', error);
    } finally {
        if (mongoose.connection.readyState === 1) {
            await mongoose.connection.close();
        }
    }
}

// Main execution
async function main() {
    const args = process.argv.slice(2);
    
    if (args.includes('--preview') || args.includes('-p')) {
        await previewCleanup();
    } else if (args.includes('--help') || args.includes('-h')) {
        console.log('🧹 Log Cleanup Tool for "The Shattered Obelisk" Campaign');
        console.log('');
        console.log('Usage:');
        console.log('  node cleanup_logs.js           - Run cleanup (makes changes)');
        console.log('  node cleanup_logs.js --preview - Preview mode (no changes)');
        console.log('  node cleanup_logs.js --help    - Show this help');
        console.log('');
        console.log('This tool removes unwanted phrases from encrypted summaries in MongoDB.');
    } else {
        console.log('🧹 Starting cleanup of "The Shattered Obelisk" campaign logs...');
        console.log('⚠️  This will modify your database. Run with --preview first to see what will be changed.');
        console.log('');
        
        // Ask for confirmation
        if (!args.includes('--force')) {
            console.log('❓ Are you sure you want to proceed? Add --force to skip this prompt.');
            process.exit(0);
        }
        
        await cleanupLogs();
    }
}

// Run the script
main().catch(console.error); 