import { jest } from '@jest/globals';
import { connectDB } from '../utility/database.js';
import mongoose from 'mongoose';
import Summary from '../models/Summary.js';
import Campaign from '../models/Campaign.js';
import { SessionState } from '../models/SessionState.js';
import crypto from 'crypto';

// Mock environment variables
process.env.ENCRYPTION_KEY = crypto.randomBytes(32).toString('base64');

describe('Database Storage Tests', () => {
    // Import generateSummary dynamically when needed
    async function getGenerateSummary() {
        const { generateSummary } = await import('../utility/summary.js');
        return generateSummary;
    }

    const TEST_GUILD_ID = '519344197074026526';
    const TEST_CAMPAIGN_NAME = 'Test Campaign';
    const TEST_DM_ID = 'dm123';
    
    let mockActiveRecordings;
    let mockUsers;
    let testSession;

    beforeAll(async () => {
        try {
            // Connect to the database
            await connectDB();
        } catch (error) {
            console.error('Failed to connect to MongoDB:', error);
            throw error;
        }
    }, 10000);

    afterAll(async () => {
        try {
            // Close the database connection
            await mongoose.connection.close();
        } catch (error) {
            console.error('Failed to close MongoDB connection:', error);
            throw error;
        }
    }, 10000);

    beforeEach(async () => {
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

        // Clear database before each test
        try {
            await Summary.deleteMany({});
            await Campaign.deleteMany({});
            await SessionState.deleteMany({});
            
            // Create a test session for some tests
            testSession = new SessionState({
                guildId: TEST_GUILD_ID,
                campaignName: TEST_CAMPAIGN_NAME,
                language: 'en',
                startTime: new Date(),
                status: 'active'
            });
            await testSession.save();
        } catch (error) {
            console.error('Failed to clear database:', error);
            throw error;
        }
    }, 10000);

    test('Summary is stored with encryption', async () => {
        const generateSummary = await getGenerateSummary();
        const summary = await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        const storedSummary = await Summary.findOne({ guildId: TEST_GUILD_ID });
        
        expect(storedSummary).toBeTruthy();
        expect(storedSummary.encryptedSummary).toBeTruthy();
        expect(storedSummary.encryptedSummary.iv).toBeTruthy();
        expect(storedSummary.encryptedSummary.encryptedData).toBeTruthy();
        expect(storedSummary.encryptedSummary.authTag).toBeTruthy();
    }, 10000);

    test('Summary is linked to active session when available', async () => {
        const generateSummary = await getGenerateSummary();
        const summary = await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        const storedSummary = await Summary.findOne({ guildId: TEST_GUILD_ID });
        
        expect(storedSummary).toBeTruthy();
        expect(storedSummary.sessionId).toBeTruthy();
        expect(storedSummary.sessionId.toString()).toBe(testSession._id.toString());
    }, 10000);

    test('Summary is linked to campaign as fallback when no session exists', async () => {
        // Delete the test session to test fallback behavior
        await SessionState.deleteMany({});
        
        const generateSummary = await getGenerateSummary();
        const summary = await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        const storedSummary = await Summary.findOne({ guildId: TEST_GUILD_ID }).populate('campaignId');
        const campaign = await Campaign.findOne({ guildId: TEST_GUILD_ID });
        
        expect(storedSummary.campaignId).toBeTruthy();
        expect(campaign).toBeTruthy();
        expect(campaign.name).toBe(TEST_CAMPAIGN_NAME);
        expect(campaign.dmUserId).toBe(TEST_DM_ID);
    }, 10000);

    test('Session numbers are sequential', async () => {
        const generateSummary = await getGenerateSummary();
        // Generate first summary
        await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        
        // Update mock data for second summary
        mockActiveRecordings.get(TEST_GUILD_ID).transcriptions[TEST_DM_ID].push(
            { text: "Let's continue our adventure.", timestamp: new Date() }
        );
        
        // Generate second summary
        await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        
        const summaries = await Summary.find({ guildId: TEST_GUILD_ID }).sort({ sessionNumber: 1 });
        expect(summaries.length).toBe(2);
        expect(summaries[0].sessionNumber).toBe(1);
        expect(summaries[1].sessionNumber).toBe(2);
    }, 10000);

    test('Participant information is stored correctly', async () => {
        const generateSummary = await getGenerateSummary();
        const summary = await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        const storedSummary = await Summary.findOne({ guildId: TEST_GUILD_ID });
        
        expect(storedSummary.participants).toHaveLength(3);
        expect(storedSummary.participants.find(p => p.userId === TEST_DM_ID).isDM).toBe(true);
        expect(storedSummary.participants.map(p => p.userId)).toEqual(
            expect.arrayContaining([TEST_DM_ID, 'user2', 'user3'])
        );
    }, 10000);
    
    test('User names are properly handled even when undefined', async () => {
        // Create a mock recording with undefined user
        const problematicUserID = 'undefinedUser';
        mockActiveRecordings.get(TEST_GUILD_ID).transcriptions[problematicUserID] = [
            { text: "This user is not in the users object.", timestamp: new Date() }
        ];
        
        const generateSummary = await getGenerateSummary();
        const summary = await generateSummary(mockActiveRecordings, mockUsers, TEST_GUILD_ID);
        
        // Check that summary contains a fallback name for the undefined user
        expect(summary.text).toContain(`User-${problematicUserID.substring(0, 6)}`);
    }, 10000);
}); 