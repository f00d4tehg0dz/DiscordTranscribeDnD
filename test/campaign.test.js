import { jest } from '@jest/globals';
import { setCampaignInfo, removeCampaignInfo, getGuildConfig } from '../utility/database.js';
import { generateSummary } from '../utility/summary.js';
import { Client, GatewayIntentBits } from 'discord.js';
import { formatTime, formatMessageContent, timeSince } from '../utility/formatting.js';
import 'dotenv/config';

// Mock guild and user data
const TEST_GUILD_ID = '519344197074026526';
const TEST_DM_ID = '123456789';
const TEST_CAMPAIGN_NAME = 'Curse of Strahd';

describe('Campaign Management Tests', () => {
    let client;

    beforeAll(async () => {
        // Create Discord client once for all tests
        client = new Client({
            intents: [
                GatewayIntentBits.Guilds,
                GatewayIntentBits.GuildMessages,
                GatewayIntentBits.MessageContent
            ]
        });

        // Login to Discord
        await client.login(process.env.TOKEN);
        await new Promise(resolve => client.once('ready', resolve));
    });

    afterAll(async () => {
        // Clean up Discord client
        if (client) {
            await client.destroy();
        }
    });

    beforeEach(() => {
        // Clear any existing campaign info before each test
        jest.clearAllMocks();
    });

    test('Set campaign name and DM', async () => {
        // Set campaign info
        const result = await setCampaignInfo(TEST_GUILD_ID, TEST_CAMPAIGN_NAME, TEST_DM_ID);
        
        // Verify the result
        expect(result.campaignName).toBe(TEST_CAMPAIGN_NAME);
        expect(result.dmUserId).toBe(TEST_DM_ID);
        expect(result.updatedAt).toBeInstanceOf(Date);
    });

    test('Remove campaign name and DM', async () => {
        // First set campaign info
        await setCampaignInfo(TEST_GUILD_ID, TEST_CAMPAIGN_NAME, TEST_DM_ID);
        
        // Then remove it
        const result = await removeCampaignInfo(TEST_GUILD_ID);
        
        // Verify the result
        expect(result.campaignName).toBe('DnD Campaign Session');
        expect(result.dmUserId).toBeNull();
        expect(result.updatedAt).toBeInstanceOf(Date);
    });

    test('Get guild config with campaign info', async () => {
        // Set campaign info
        await setCampaignInfo(TEST_GUILD_ID, TEST_CAMPAIGN_NAME, TEST_DM_ID);
        
        // Get the config
        const config = await getGuildConfig(TEST_GUILD_ID);
        
        // Verify the config
        expect(config.campaignName).toBe(TEST_CAMPAIGN_NAME);
        expect(config.dmUserId).toBe(TEST_DM_ID);
    });

    test('Campaign name in summary', async () => {
        try {
            // Get the guild and channel
            const guild = await client.guilds.fetch(TEST_GUILD_ID);
            const channel = await guild.channels.fetch('519344197078220804');
            
            // Set up test scenario with campaign name
            const mockActiveRecordings = new Map();
            const mockUsers = {
                [TEST_DM_ID]: 'TestDM',
                'user2': 'Player1',
                'user3': 'Player2'
            };
            
            const recordingState = {
                transcriptions: {},
                sessionStart: new Date(Date.now() - 60 * 60000), // 1 hour ago
                isRecording: true,
                campaignName: TEST_CAMPAIGN_NAME,
                dmUserId: TEST_DM_ID
            };
            
            mockActiveRecordings.set(TEST_GUILD_ID, recordingState);
            
            // Generate and post summary
            const summary = generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
            
            // Post the summary
            await channel.send(`# ${summary.metadata.campaignName}\n\n${summary.text}\n\n*Session Duration: ${summary.metadata.sessionDuration}*`);
            
            // Verify the summary includes campaign name
            expect(summary.metadata.campaignName).toBe(TEST_CAMPAIGN_NAME);
            
            console.log('Test summary with campaign name posted to Discord');
        } catch (error) {
            console.error('Error in campaign name test:', error);
            throw error;
        }
    }, 30000);

    test('DM designation in summary', async () => {
        try {
            // Get the guild and channel
            const guild = await client.guilds.fetch(TEST_GUILD_ID);
            const channel = await guild.channels.fetch('519344197078220804');
            
            // Set up test scenario with DM designation
            const mockActiveRecordings = new Map();
            const mockUsers = {
                [TEST_DM_ID]: 'TestDM',
                'user2': 'Player1',
                'user3': 'Player2'
            };
            
            const recordingState = {
                transcriptions: {
                    [TEST_DM_ID]: [
                        { text: "You enter a dark tavern.", timestamp: new Date() }
                    ],
                    'user2': [
                        { text: "I look around.", timestamp: new Date() }
                    ]
                },
                sessionStart: new Date(Date.now() - 60 * 60000),
                isRecording: true,
                campaignName: TEST_CAMPAIGN_NAME,
                dmUserId: TEST_DM_ID
            };
            
            mockActiveRecordings.set(TEST_GUILD_ID, recordingState);
            
            // Generate summary
            const summary = generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
            
            // Verify DM is properly labeled
            expect(summary.text).toContain('**DM**');
            expect(summary.text).not.toContain('**TestDM**');
            
            // Post the summary
            await channel.send(`# ${summary.metadata.campaignName}\n\n${summary.text}\n\n*Session Duration: ${summary.metadata.sessionDuration}*`);
            
            console.log('Test summary with DM designation posted to Discord');
        } catch (error) {
            console.error('Error in DM designation test:', error);
            throw error;
        }
    }, 30000);

    test('Detailed campaign summary', async () => {
        try {
            // Get the guild and channel
            const guild = await client.guilds.fetch(TEST_GUILD_ID);
            const channel = await guild.channels.fetch('519344197078220804');
            
            // Set up test scenario with detailed campaign
            const mockActiveRecordings = new Map();
            const mockUsers = {
                [TEST_DM_ID]: 'TestDM',
                'user2': 'Player1',
                'user3': 'Player2',
                'user4': 'Player3'
            };
            
            // Create a detailed hour-long session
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
            
            // Generate summary
            const summary = generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
            
            // Split summary into chunks if needed (Discord has 2000 character limit)
            const chunks = [];
            let currentChunk = '';
            const lines = summary.text.split('\n\n');
            
            for (const line of lines) {
                if (currentChunk.length + line.length + 2 > 1900) { // Leave some room for formatting
                    chunks.push(currentChunk);
                    currentChunk = line;
                } else {
                    currentChunk += (currentChunk ? '\n\n' : '') + line;
                }
            }
            if (currentChunk) {
                chunks.push(currentChunk);
            }
            
            // Post each chunk with proper formatting
            for (let i = 0; i < chunks.length; i++) {
                const header = i === 0 ? `# ${summary.metadata.campaignName}\n\n` : '';
                const footer = i === chunks.length - 1 ? `\n\n*Session Duration: ${summary.metadata.sessionDuration}*` : '';
                await channel.send(`${header}${chunks[i]}${footer}`);
            }
            
            console.log('Detailed campaign summary posted to Discord');
        } catch (error) {
            console.error('Error in detailed campaign summary test:', error);
            throw error;
        }
    }, 30000);
}); 