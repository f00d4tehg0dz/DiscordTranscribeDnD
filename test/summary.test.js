import { jest} from '@jest/globals';
import { generateSummary } from '../utility/summary.js';
import { formatMessageContent } from '../utility/formatting.js';

describe('Summary Generation Tests', () => {
    const TEST_GUILD_ID = '519344197074026526';
    const TEST_CAMPAIGN_NAME = 'Test Campaign';
    const TEST_DM_ID = 'dm123';
    
    let mockActiveRecordings;
    let mockUsers;

    beforeEach(() => {
        // Setup mock data
        mockActiveRecordings = new Map();
        mockUsers = {
            [TEST_DM_ID]: 'TestDM',
            'user2': 'Player1',
            'user3': 'Player2'
        };

        const recordingState = {
            transcriptions: {
                [TEST_DM_ID]: [
                    { text: "Welcome to the test campaign.", timestamp: new Date() }
                ],
                'user2': [
                    { text: "I'm ready to play!", timestamp: new Date() }
                ],
                'user3': [
                    { text: "Me too!", timestamp: new Date() }
                ]
            },
            sessionStart: new Date(Date.now() - 60 * 60000),
            isRecording: true,
            campaignName: TEST_CAMPAIGN_NAME,
            dmUserId: TEST_DM_ID
        };

        mockActiveRecordings.set(TEST_GUILD_ID, recordingState);
    });

    test('Basic conversation formatting', async () => {
        const summary = await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        expect(summary).toContain('TestDM (DM)');
        expect(summary).toContain('Player1');
        expect(summary).toContain('Player2');
    });

    test('Message content formatting', () => {
        const messages = [
            { text: "Hello there!", timestamp: new Date() },
            { text: "How are you?", timestamp: new Date() }
        ];
        const formatted = formatMessageContent(messages);
        expect(formatted).toBe("Hello there! How are you?");
    });
}); 