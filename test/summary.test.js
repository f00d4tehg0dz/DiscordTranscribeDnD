import { jest } from '@jest/globals';
import { generateSummary } from '../utility/summary.js';
import { Client, GatewayIntentBits } from 'discord.js';
import { formatTime, formatMessageContent, timeSince } from '../utility/formatting.js';
import 'dotenv/config';

// Create Discord client
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
    ]
});

// Mock the activeRecordings Map and users object
const mockActiveRecordings = new Map();
const mockUsers = {};

// Helper function to create test transcriptions
function createTestTranscription(userId, text, minutesAgo = 0) {
    return {
        text,
        timestamp: new Date(Date.now() - minutesAgo * 60000)
    };
}

// Helper function to setup a test scenario
function setupTestScenario(guildId, scenario) {
    const recordingState = {
        transcriptions: {},
        sessionStart: new Date(Date.now() - 60 * 60000), // 1 hour ago
        isRecording: true
    };

    // Add users to mockUsers
    Object.keys(scenario.users).forEach(userId => {
        mockUsers[userId] = scenario.users[userId];
    });

    // Add transcriptions
    Object.entries(scenario.transcriptions).forEach(([userId, messages]) => {
        recordingState.transcriptions[userId] = messages.map(msg => 
            createTestTranscription(userId, msg.text, msg.minutesAgo)
        );
    });

    mockActiveRecordings.set(guildId, recordingState);
}

// Test scenarios
const testScenarios = {
    basicConversation: {
        users: {
            'user1': 'DM',
            'user2': 'Player1',
            'user3': 'Player2'
        },
        transcriptions: {
            'user1': [
                { text: "You enter a dark, musty tavern. The air is thick with the smell of ale and roasted meat.", minutesAgo: 30 },
                { text: "What do you do?", minutesAgo: 29 },
                { text: "As you scan the room, you notice a hooded figure in the corner.", minutesAgo: 25 },
                { text: "They seem to be watching you intently.", minutesAgo: 24 }
            ],
            'user2': [
                { text: "I look around the tavern for any suspicious characters.", minutesAgo: 28 },
                { text: "I want to see if anyone is watching us.", minutesAgo: 27 }
            ],
            'user3': [
                { text: "I'll order a drink at the bar while keeping an eye on the door.", minutesAgo: 26 }
            ]
        }
    },
    combatScenario: {
        users: {
            'user1': 'DM',
            'user2': 'Fighter',
            'user3': 'Wizard'
        },
        transcriptions: {
            'user1': [
                { text: "The goblin draws its rusty sword and charges at you!", minutesAgo: 20 },
                { text: "Roll for initiative!", minutesAgo: 19 }
            ],
            'user2': [
                { text: "I got a 15 on initiative.", minutesAgo: 18 },
                { text: "I'll attack the goblin with my longsword.", minutesAgo: 17 },
                { text: "That's a 19 to hit!", minutesAgo: 16 }
            ],
            'user3': [
                { text: "I'll cast Magic Missile at the goblin.", minutesAgo: 15 },
                { text: "Three darts of force energy shoot from my fingers!", minutesAgo: 14 }
            ]
        }
    },
    roleplayHeavy: {
        users: {
            'user1': 'DM',
            'user2': 'Rogue',
            'user3': 'Bard'
        },
        transcriptions: {
            'user1': [
                { text: "The shopkeeper eyes you suspiciously.", minutesAgo: 10 },
                { text: "What brings you to my humble establishment?", minutesAgo: 9 }
            ],
            'user2': [
                { text: "I lean casually against the counter.", minutesAgo: 8 },
                { text: "Just browsing, my good man. That's a fine collection of lockpicks you have there.", minutesAgo: 7 }
            ],
            'user3': [
                { text: "I strum my lute softly in the background.", minutesAgo: 6 },
                { text: "Perhaps we could make a deal? We're in the market for some... specialized tools.", minutesAgo: 5 }
            ]
        }
    }
};

describe('Summary Generation Tests', () => {
    beforeEach(() => {
        // Clear mocks before each test
        mockActiveRecordings.clear();
        Object.keys(mockUsers).forEach(key => delete mockUsers[key]);
    });

    test('Basic conversation formatting', () => {
        setupTestScenario('testGuild1', testScenarios.basicConversation);
        const summary = generateSummary(mockActiveRecordings, mockUsers, 'testGuild1');
        
        // Check if summary contains expected formatting
        expect(summary.text).toContain('**DM**');
        expect(summary.text).toContain('**Player1**');
        expect(summary.text).toContain('**Player2**');
        
        // Check for proper paragraph breaks
        expect(summary.text).toMatch(/\n\n/g);
        
        // Check for chronological order
        const dmIndex = summary.text.indexOf('**DM**');
        const player1Index = summary.text.indexOf('**Player1**');
        const player2Index = summary.text.indexOf('**Player2**');
        expect(dmIndex).toBeLessThan(player1Index);
        expect(player1Index).toBeLessThan(player2Index);
    });

    test('Combat scenario formatting', () => {
        setupTestScenario('testGuild2', testScenarios.combatScenario);
        const summary = generateSummary(mockActiveRecordings, mockUsers, 'testGuild2');
        
        // Check for proper action formatting
        expect(summary.text.toLowerCase()).toContain('roll for initiative');
        expect(summary.text.toLowerCase()).toContain('attack the goblin');
        expect(summary.text.toLowerCase()).toContain('cast magic missile');
        
        // Check for proper speaker separation
        expect(summary.text).toMatch(/Fighter.*Wizard/s);
    });

    test('Roleplay heavy formatting', () => {
        setupTestScenario('testGuild3', testScenarios.roleplayHeavy);
        const summary = generateSummary(mockActiveRecordings, mockUsers, 'testGuild3');
        
        // Check for proper dialog formatting
        expect(summary.text.toLowerCase()).toContain('what brings you to my humble establishment');
        expect(summary.text.toLowerCase()).toContain('just browsing, my good man');
        
        // Check for action descriptions
        expect(summary.text.toLowerCase()).toContain('lean casually against the counter');
        expect(summary.text.toLowerCase()).toContain('strum my lute softly');
    });

    test('Time-based filtering', () => {
        setupTestScenario('testGuild4', testScenarios.basicConversation);
        const fromTime = new Date(Date.now() - 25 * 60000); // 25 minutes ago
        const summary = generateSummary(mockActiveRecordings, mockUsers, 'testGuild4', fromTime);
        
        // Should only include messages from the last 25 minutes
        expect(summary.text.toLowerCase()).not.toContain('you enter a dark, musty tavern');
        expect(summary.text.toLowerCase()).toContain('hooded figure in the corner');
    });
});

// Add test command to post summary to Discord
async function postTestSummaryToDiscord() {
    try {
        // Login to Discord
        await client.login(process.env.TOKEN);
        
        // Wait for client to be ready
        await new Promise(resolve => client.once('ready', resolve));
        
        // Get the guild and channel
        const guild = await client.guilds.fetch('519344197074026526');
        const channel = await guild.channels.fetch('519344197078220804');
        
        // Setup test scenario
        setupTestScenario('testGuild1', testScenarios.basicConversation);
        const summary = generateSummary(mockActiveRecordings, mockUsers, 'testGuild1');
        
        // Post the summary with campaign name
        await channel.send(`# ${summary.metadata.campaignName}\n\n${summary.text}\n\n*Session Duration: ${summary.metadata.sessionDuration}*`);
        
        console.log('Test summary posted to Discord');
    } catch (error) {
        console.error('Error posting test summary to Discord:', error);
    } finally {
        // Logout
        client.destroy();
    }
}

// Add test for posting to Discord
test('Post summary to Discord', async () => {
    await postTestSummaryToDiscord();
}, 30000); // 30 second timeout 