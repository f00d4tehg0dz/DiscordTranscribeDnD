import { jest, beforeAll, afterAll } from '@jest/globals';
import crypto from 'crypto';
import 'dotenv/config';

// Mock environment variables
process.env.ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');