import { jest } from '@jest/globals';
import { connectDB } from '../utility/database.js';
import mongoose from 'mongoose';
import Campaign from '../web/models/Campaign';

// Import generateSummary dynamically when needed
async function getGenerateSummary() {
    const { generateSummary } = await import('../utility/summary.js');
    return generateSummary;
}

describe('Campaign Tests', () => {
    const TEST_GUILD_ID = 'testGuild123';
    const TEST_CAMPAIGN_NAME = 'Curse of Strahd';
    const TEST_DM_ID = 'dm123';
    
    let mockActiveRecordings;
    let mockUsers;
    let connection;

    beforeAll(async () => {
        // Connect to the database
        connection = await connectDB();
    }, 100);

    afterAll(async () => {
        // Close the database connection
        await mongoose.connection.close();
    }, 100);

    beforeEach(async () => {
        // Setup mock data
        mockActiveRecordings = new Map();
        mockUsers = {
            [TEST_DM_ID]: 'TestDM',
            'user2': 'Player1',
            'user3': 'Player2',
            'user4': 'Player3'
        };

        const recordingState = {
            transcriptions: {
                [TEST_DM_ID]: [
                    { text: "The party stands at the gates of Barovia, the mist swirling ominously around them. The air is thick with an unnatural chill.", timestamp: new Date(Date.now() - 60 * 60000) },
                    { text: "As you step through the gates, the mist parts briefly to reveal a desolate landscape. The road ahead is lined with dead trees, their branches like skeletal fingers reaching for the sky.", timestamp: new Date(Date.now() - 55 * 60000) },
                    { text: "In the distance, you see a small village. The buildings are in disrepair, and the streets are eerily quiet.", timestamp: new Date(Date.now() - 50 * 60000) },
                    { text: "As you approach the village square, you notice a group of villagers gathered around a gallows. A man in a black cloak stands before them, speaking in a language you don't understand.", timestamp: new Date(Date.now() - 45 * 60000) },
                    { text: "The man turns to face you, his eyes glowing red. 'Welcome to Barovia, travelers. I am Strahd von Zarovich.'", timestamp: new Date(Date.now() - 40 * 60000) },
                    { text: "The villagers scatter as Strahd raises his hand. Dark energy crackles around his fingers.", timestamp: new Date(Date.now() - 35 * 60000) },
                    { text: "Roll for initiative!", timestamp: new Date(Date.now() - 30 * 60000) },
                    { text: "Strahd's form begins to dissolve into mist. 'We will meet again, adventurers. Until then, enjoy your stay in my domain.'", timestamp: new Date(Date.now() - 25 * 60000) },
                    { text: "The village elder approaches you. 'You must be careful. Strahd has been watching this village for centuries.'", timestamp: new Date(Date.now() - 20 * 60000) },
                    { text: "The sun begins to set, casting long shadows across the village. The elder points to a large mansion on the hill. 'That is Castle Ravenloft. It is said that Strahd's power is strongest there.'", timestamp: new Date(Date.now() - 15 * 60000) },
                    { text: "As night falls, you hear the howling of wolves in the distance. The elder offers you shelter in his home for the night.", timestamp: new Date(Date.now() - 10 * 60000) }
                ],
                'user2': [
                    { text: "I draw my sword and step forward. 'We mean you no harm, but we will defend ourselves if necessary.'", timestamp: new Date(Date.now() - 38 * 60000) },
                    { text: "I cast Shield of Faith on myself, preparing for combat.", timestamp: new Date(Date.now() - 32 * 60000) },
                    { text: "After the encounter, I approach the elder. 'Tell us more about this Strahd character. What do we need to know?'", timestamp: new Date(Date.now() - 18 * 60000) }
                ],
                'user3': [
                    { text: "I ready my bow and scan the area for any hidden threats.", timestamp: new Date(Date.now() - 42 * 60000) },
                    { text: "I cast Hunter's Mark on Strahd and take a shot at him.", timestamp: new Date(Date.now() - 33 * 60000) },
                    { text: "I ask the elder, 'Are there any safe places in this village? Somewhere we can rest and gather information?'", timestamp: new Date(Date.now() - 12 * 60000) }
                ],
                'user4': [
                    { text: "I cast Detect Magic to see if there are any magical auras in the area.", timestamp: new Date(Date.now() - 48 * 60000) },
                    { text: "I prepare to cast Magic Missile at Strahd if he makes any hostile moves.", timestamp: new Date(Date.now() - 36 * 60000) },
                    { text: "I examine the village's magical wards and protections. 'These wards are ancient, but they're weakening.'", timestamp: new Date(Date.now() - 8 * 60000) }
                ]
            },
            sessionStart: new Date(Date.now() - 60 * 60000),
            isRecording: true,
            campaignName: TEST_CAMPAIGN_NAME,
            dmUserId: TEST_DM_ID
        };

        mockActiveRecordings.set(TEST_GUILD_ID, recordingState);

        // Clear database before each test
        await Campaign.deleteMany({});
    }, 10000);

    test('Campaign name is included in summary', async () => {
        const generateSummary = await getGenerateSummary();
        const summary = await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        expect(summary).toContain(TEST_CAMPAIGN_NAME);
    }, 10000);

    test('DM is properly labeled in summary', async () => {
        const generateSummary = await getGenerateSummary();
        const summary = await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        expect(summary).toContain('TestDM (DM)');
    }, 10000);

    test('Detailed campaign session is properly formatted', async () => {
        const generateSummary = await getGenerateSummary();
        const summary = await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        
        // Check for key narrative elements
        expect(summary).toContain('gates of Barovia');
        expect(summary).toContain('Strahd von Zarovich');
        expect(summary).toContain('Castle Ravenloft');
        
        // Check for player actions
        expect(summary).toContain('draw my sword');
        expect(summary).toContain('cast Hunter\'s Mark');
        expect(summary).toContain('cast Detect Magic');
        
        // Check for proper formatting of dialogue
        expect(summary).toContain('"We mean you no harm"');
        expect(summary).toContain('"You must be careful"');
    }, 10000);
}); 