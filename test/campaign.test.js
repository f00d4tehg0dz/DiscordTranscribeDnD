import { jest } from '@jest/globals';
import { connectDB } from '../utility/database.js';
import mongoose from 'mongoose';
import Campaign from '../models/Campaign.js';
import fs from 'fs';
import path from 'path';
import Summary from '../models/Summary.js';

// Import generateSummary dynamically when needed
async function getGenerateSummary() {
    const { generateSummary } = await import('../utility/summary.js');
    return generateSummary;
}

// Mock the fetch function
global.fetch = jest.fn((url) => {
  if (url === 'https://api.openai.com/v1/chat/completions') {
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({
        choices: [{
          message: {
            content: `Key Events:
• Party arrived at the gates of Barovia
• Met Strahd von Zarovich
• Explored the village

Major Decisions:
• Decided to investigate the village
• Agreed to help the villagers

Important Discoveries:
• Castle Ravenloft is Strahd's domain
• Village is under Strahd's control

Notable Combat:
• Brief encounter with Strahd
• No major combat occurred

Next Session Hooks:
• Investigate Castle Ravenloft
• Learn more about Strahd's history`
          }
        }]
      })
    });
  }
  return Promise.reject(new Error('Unexpected fetch call'));
});

describe('Campaign Tests', () => {
    const TEST_GUILD_ID = '519344197074026526';
    const TEST_CAMPAIGN_NAME = 'Curse of Strahd';
    const TEST_DM_ID = '1337';
    
    let mockActiveRecordings;
    let mockUsers;
    let connection;

    beforeAll(async () => {
        // Connect to the database
        connection = await connectDB();
    });

    afterAll(async () => {
        // Close the database connection
        await mongoose.connection.close();
    });

    beforeEach(async () => {
        // Setup mock data
        mockActiveRecordings = new Map();
        mockUsers = {
            [TEST_DM_ID]: 'Ozzy',
            'user2': 'f00d',
            'user3': 'Illmuri',
            'user4': 'Smokey'
        };

        const recordingState = {
            transcriptions: {
                [TEST_DM_ID]: [
                    { text: "The party stands at the gates of Barovia, the mist swirling ominously around them. The air is thick with an unnatural chill. 😨", timestamp: new Date(Date.now() - 60 * 60000) },
                    { text: "As you step through the gates, the mist parts briefly to reveal a desolate landscape. The road ahead is lined with dead trees, their branches like skeletal fingers reaching for the sky.", timestamp: new Date(Date.now() - 55 * 60000) },
                    { text: "In the distance, you see a small village. The buildings are in disrepair, and the streets are eerily quiet. 👻", timestamp: new Date(Date.now() - 50 * 60000) },
                    { text: "As you approach the village square, you notice a group of villagers gathered around a gallows. A man in a black cloak stands before them, speaking in a language you don't understand.", timestamp: new Date(Date.now() - 45 * 60000) },
                    { text: "The man turns to face you, his eyes glowing red. 'Welcome to Barovia, travelers. I am Strahd von Zarovich.' 😈", timestamp: new Date(Date.now() - 40 * 60000) },
                    { text: "The villagers scatter as Strahd raises his hand. Dark energy crackles around his fingers.", timestamp: new Date(Date.now() - 35 * 60000) },
                    { text: "Roll for initiative! ⚔️", timestamp: new Date(Date.now() - 30 * 60000) },
                    { text: "Strahd's form begins to dissolve into mist. 'We will meet again, adventurers. Until then, enjoy your stay in my domain.' 👋", timestamp: new Date(Date.now() - 25 * 60000) },
                    { text: "The village elder approaches you. 'You must be careful. Strahd has been watching this village for centuries.'", timestamp: new Date(Date.now() - 20 * 60000) },
                    { text: "The sun begins to set, casting long shadows across the village. The elder points to a large mansion on the hill. 'That is Castle Ravenloft. It is said that Strahd's power is strongest there.' 🏰", timestamp: new Date(Date.now() - 15 * 60000) },
                    { text: "As night falls, you hear the howling of wolves in the distance. The elder offers you shelter in his home for the night. 🌙", timestamp: new Date(Date.now() - 10 * 60000) }
                ],
                'user2': [
                    { text: "I draw my sword and step forward. 'We mean you no harm, but we will defend ourselves if necessary.' ⚔️", timestamp: new Date(Date.now() - 38 * 60000) },
                    { text: "I cast Shield of Faith on myself, preparing for combat. ✨", timestamp: new Date(Date.now() - 32 * 60000) },
                    { text: "After the encounter, I approach the elder. 'Tell us more about this Strahd character. What do we need to know?'", timestamp: new Date(Date.now() - 18 * 60000) }
                ],
                'user3': [
                    { text: "I ready my bow and scan the area for any hidden threats. 🏹", timestamp: new Date(Date.now() - 42 * 60000) },
                    { text: "I cast Hunter's Mark on Strahd and take a shot at him.", timestamp: new Date(Date.now() - 33 * 60000) },
                    { text: "I ask the elder, 'Are there any safe places in this village? Somewhere we can rest and gather information?' 🏠", timestamp: new Date(Date.now() - 12 * 60000) }
                ],
                'user4': [
                    { text: "I cast Detect Magic to see if there are any magical auras in the area. 🔮", timestamp: new Date(Date.now() - 48 * 60000) },
                    { text: "I prepare to cast Magic Missile at Strahd if he makes any hostile moves.", timestamp: new Date(Date.now() - 36 * 60000) },
                    { text: "I examine the village's magical wards and protections. 'These wards are ancient, but they're weakening.' 🛡️", timestamp: new Date(Date.now() - 8 * 60000) }
                ]
            },
            sessionStart: new Date(Date.now() - 60 * 60000),
            isRecording: true,
            campaignName: TEST_CAMPAIGN_NAME,
            dmUserId: TEST_DM_ID
        };

        mockActiveRecordings.set(TEST_GUILD_ID, recordingState);

        // Clear database before each test
        await Promise.all([
            // Campaign.deleteMany({}),
            // Summary.deleteMany({})
        ]);
    });

    test('Campaign name is included in summary', async () => {
        const generateSummary = await getGenerateSummary();
        const { text } = await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        expect(text).toContain(TEST_CAMPAIGN_NAME);
    });

    test('DM is properly labeled in summary', async () => {
        const generateSummary = await getGenerateSummary();
        const { text } = await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        expect(text).toContain('Ozzy (DM)');
    });

    test('Detailed campaign session is properly formatted', async () => {
        const generateSummary = await getGenerateSummary();
        const { text } = await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        
        // Check for key narrative elements
        expect(text).toContain('gates of Barovia');
        expect(text).toContain('Strahd von Zarovich');
        expect(text).toContain('Castle Ravenloft');
        
        // Check for player actions
        expect(text).toContain('draw my sword');
        expect(text).toContain('cast Hunter\'s Mark');
        expect(text).toContain('cast Detect Magic');
        
        // Check for proper formatting of dialogue
        expect(text).toContain("We mean you no harm");
        expect(text).toContain("You must be careful");
    });

    test('Output MongoDB entries to file', async () => {
        const generateSummary = await getGenerateSummary();
        await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);

        // Get all entries from MongoDB
        const campaigns = await Campaign.find({});
        const summaries = await mongoose.model('Summary').find({}).populate('campaignId');

        // Create output object
        const output = {
            campaigns: campaigns.map(campaign => ({
                _id: campaign._id.toString(),
                guildId: campaign.guildId,
                name: campaign.name,
                dmUserId: campaign.dmUserId,
                createdAt: campaign.createdAt,
                updatedAt: campaign.updatedAt
            })),
            summaries: summaries.map(summary => {
                // Safely handle null campaignId
                const campaignId = summary.campaignId ? summary.campaignId._id.toString() : null;
                
                return {
                    _id: summary._id.toString(),
                    guildId: summary.guildId,
                    campaignId: campaignId,
                    sessionNumber: summary.sessionNumber,
                    sessionStart: summary.sessionStart,
                    sessionEnd: summary.sessionEnd,
                    participants: summary.participants,
                    createdAt: summary.createdAt,
                    encryptedSummary: {
                        iv: summary.encryptedSummary.iv,
                        authTag: summary.encryptedSummary.authTag,
                        encryptedData: summary.encryptedSummary.encryptedData.substring(0, 100) + '...' // Truncate for readability
                    }
                };
            })
        };

        // Write to output.json
        const outputPath = path.join(process.cwd(), 'output.json');
        fs.writeFileSync(outputPath, JSON.stringify(output, null, 2));

        // Log the entries to console
        console.log('MongoDB Entries:');
        console.log(JSON.stringify(output, null, 2));

        // Verify that we have data
        expect(campaigns.length).toBeGreaterThan(0);
        expect(summaries.length).toBeGreaterThan(0);
    });

    test('Summary includes cliff notes', async () => {
        const generateSummary = await getGenerateSummary();
        const { text, cliffNotes } = await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        
        // Verify cliff notes are generated
        expect(cliffNotes).toBeTruthy();
        expect(cliffNotes.length).toBeGreaterThan(0);
        
        // Verify cliff notes contain key information
        expect(cliffNotes).toContain('Barovia');
        expect(cliffNotes).toContain('Strahd');
        expect(cliffNotes).toContain('village');
        
        // Verify cliff notes are more concise than full summary
        expect(cliffNotes.length).toBeLessThan(text.length);
    }, 10000); // Increase timeout to 10 seconds

    test('Cliff notes are stored in database', async () => {
        const generateSummary = await getGenerateSummary();
        const { cliffNotes } = await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        
        const storedSummary = await Summary.findOne({ guildId: TEST_GUILD_ID });
        if (!storedSummary) {
            throw new Error('No summary found in database');
        }
        
        console.log('Stored summary:', JSON.stringify(storedSummary, null, 2));
        
        expect(storedSummary.encryptedCliffNotes).toBeTruthy();
        expect(storedSummary.encryptedCliffNotes.iv).toBeTruthy();
        expect(storedSummary.encryptedCliffNotes.encryptedData).toBeTruthy();
        expect(storedSummary.encryptedCliffNotes.authTag).toBeTruthy();
        
        // Verify cliff notes can be decrypted
        const decryptedCliffNotes = storedSummary.decryptCliffNotes();
        expect(decryptedCliffNotes).toBeTruthy();
        expect(decryptedCliffNotes.length).toBeGreaterThan(0);
        expect(decryptedCliffNotes).toEqual(cliffNotes);
    }, 10000); // Increase timeout to 10 seconds
}); 