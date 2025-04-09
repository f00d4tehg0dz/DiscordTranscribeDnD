import { jest } from '@jest/globals';
import { connectDB } from '../utility/database.js';
import mongoose from 'mongoose';
import Summary from '../models/Summary.js';
import Campaign from '../models/Campaign.js';
import { SessionState } from '../models/SessionState.js';
import crypto from 'crypto';

// Mock environment variables
process.env.ENCRYPTION_KEY = crypto.randomBytes(32).toString('base64');

// Mock Discord client
jest.mock('../index.js', () => ({
    client: {
        users: {
            cache: new Map(),
            fetch: jest.fn()
        }
    }
}));

describe('Campaign Tests', () => {
    const TEST_GUILD_ID = 'test-guild';
    const TEST_CAMPAIGN_NAME = 'Test Campaign';
    const TEST_DM_ID = 'test-dm';
    
    let mockActiveRecordings;
    let mockUsers;
    let connection;
    let testSession;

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
            [TEST_DM_ID]: 'TestDM',
            'user2': 'Player1',
            'user3': 'Player2'
        };

        // Create timestamps for the transcriptions
        const baseTime = new Date(Date.now() - 60 * 60000); // 1 hour ago
        const recordingState = {
            transcriptions: {
                [TEST_DM_ID]: [
                    { 
                        text: "Welcome to the test campaign.", 
                        timestamp: new Date(baseTime.getTime() + 1000)
                    },
                    { 
                        text: "Let's begin our adventure!", 
                        timestamp: new Date(baseTime.getTime() + 2000)
                    }
                ],
                'user2': [
                    { 
                        text: "I'm ready to play!", 
                        timestamp: new Date(baseTime.getTime() + 3000)
                    },
                    { 
                        text: "My character is prepared.", 
                        timestamp: new Date(baseTime.getTime() + 4000)
                    }
                ],
                'user3': [
                    { 
                        text: "Me too!", 
                        timestamp: new Date(baseTime.getTime() + 5000)
                    },
                    { 
                        text: "Let's roll for initiative!", 
                        timestamp: new Date(baseTime.getTime() + 6000)
                    }
                ]
            },
            sessionStart: baseTime,
            isRecording: true,
            campaignName: TEST_CAMPAIGN_NAME,
            dmUserId: TEST_DM_ID
        };

        mockActiveRecordings.set(TEST_GUILD_ID, recordingState);

        // Clear database before each test
        await Promise.all([
            Campaign.deleteMany({}),
            Summary.deleteMany({}),
            SessionState.deleteMany({})
        ]);
        
        // Create a test session for some tests
        testSession = new SessionState({
            guildId: TEST_GUILD_ID,
            campaignName: TEST_CAMPAIGN_NAME,
            language: 'en',
            startTime: new Date(),
            status: 'active',
            dmUserId: TEST_DM_ID
        });
        await testSession.save();
    });

    test('Campaign creation and summary generation', async () => {
        const generateSummary = await getGenerateSummary();

        // Create a campaign with required fields
        const campaign = await Campaign.create({
            name: 'Curse of Strahd',
            guildId: '519344197074026526',
            dmUserId: '125661528547524608',
            createdBy: '125661528547524608',
            description: 'Test campaign for testing'
        });

        // Update mock recording state with campaign ID
        mockActiveRecordings.get('519344197074026526').campaignId = campaign._id;

        // Generate summary with the campaign
        const summary = await generateSummary(mockActiveRecordings, mockUsers, '519344197074026526', null, campaign);

        // Verify summary generation and campaign linking
        expect(summary).toBeTruthy();
        expect(summary.text).toBeTruthy();
        expect(summary.cliffNotes).toBeTruthy();
        expect(summary.campaignId).toBeTruthy();
        expect(summary.campaignId.toString()).toBe(campaign._id.toString());
        
        // Verify campaign is linked
        const storedSummary = await Summary.findOne({ guildId: '519344197074026526' });
        expect(storedSummary.campaignId).toBeTruthy();
        expect(storedSummary.campaignId.toString()).toBe(campaign._id.toString());
    });
}); 