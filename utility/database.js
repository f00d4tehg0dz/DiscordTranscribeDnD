import mongoose from 'mongoose';
import 'dotenv/config';
import { LRUCache } from 'lru-cache';

// Define the MongoDB connection string from environment variable
const MONGODB_URI = process.env.MONGODB_URI;

// Cache the connection to prevent multiple connections
let cachedConnection = null;

// Create a cache for database queries
const cache = new LRUCache({
    max: 500, // Maximum number of items
    ttl: 1000 * 60 * 5, // 5 minutes
    updateAgeOnGet: true
});

/**
 * Connect to MongoDB
 * @returns {Promise<mongoose.Connection>} - The MongoDB connection
 */
export async function connectDB() {
    if (cachedConnection) {
        return cachedConnection;
    }

    try {
        const conn = await mongoose.connect(process.env.MONGODB_URI, {
            useNewUrlParser: true,
            useUnifiedTopology: true,
            maxPoolSize: 10,
            minPoolSize: 5,
            serverSelectionTimeoutMS: 5000,
            socketTimeoutMS: 45000,
            family: 4
        });

        console.log(`MongoDB Connected: ${conn.connection.host}`);
        
        // Set up error handling
        conn.connection.on('error', (err) => {
            console.error('MongoDB connection error:', err);
        });
        
        conn.connection.on('disconnected', () => {
            console.log('MongoDB disconnected');
            cachedConnection = null;
        });
        
        conn.connection.on('reconnected', () => {
            console.log('MongoDB reconnected');
        });
        
        cachedConnection = conn.connection;
        return cachedConnection;
    } catch (error) {
        console.error(`Error: ${error.message}`);
        process.exit(1);
    }
}

// Cached query function
export async function cachedQuery(model, query, options = {}) {
    const cacheKey = JSON.stringify({ model: model.modelName, query, options });
    const cachedResult = cache.get(cacheKey);
    
    if (cachedResult) {
        return cachedResult;
    }

    const result = await model.find(query, null, options).lean();
    cache.set(cacheKey, result);
    return result;
}

// Optimized findOne with caching
export async function cachedFindOne(model, query, options = {}) {
    const cacheKey = JSON.stringify({ model: model.modelName, query, options, type: 'findOne' });
    const cachedResult = cache.get(cacheKey);
    
    if (cachedResult) {
        return cachedResult;
    }

    const result = await model.findOne(query, null, options).lean();
    cache.set(cacheKey, result);
    return result;
}

// Clear cache for a specific model
export function clearModelCache(modelName) {
    for (const [key, value] of cache.entries()) {
        if (key.includes(`"model":"${modelName}"`)) {
            cache.delete(key);
        }
    }
}

// Optimized bulk operations
export async function bulkWrite(model, operations) {
    try {
        return await model.bulkWrite(operations, { ordered: false });
    } catch (error) {
        console.error('Bulk write error:', error);
        throw error;
    }
}

// Optimized update with cache invalidation
export async function updateWithCache(model, query, update, options = {}) {
    const result = await model.updateOne(query, update, options);
    clearModelCache(model.modelName);
    return result;
}

// Optimized delete with cache invalidation
export async function deleteWithCache(model, query) {
    const result = await model.deleteOne(query);
    clearModelCache(model.modelName);
    return result;
}

// Optimized insert with cache invalidation
export async function insertWithCache(model, doc) {
    const result = await model.create(doc);
    clearModelCache(model.modelName);
    return result;
}

// Export cache for external access if needed
export { cache };

// Create Guild schema
const guildSchema = new mongoose.Schema({
    guildId: { type: String, required: true, unique: true },
    voiceChannelId: { type: String, required: true },
    textChannelId: { type: String },
    summaryInterval: { type: Number, default: 30 * 60 * 1000 }, // Default 30 minutes
    isActive: { type: Boolean, default: true },
    campaignName: { type: String, default: 'DnD Campaign Session' },
    dmUserId: { type: String },
    registeredAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
});

// Create model from schema
const Guild = mongoose.model('Guild', guildSchema);

/**
 * Register a new guild or update an existing one
 * @param {string} guildId - Discord guild ID
 * @param {string} voiceChannelId - Voice channel to monitor
 * @param {string} textChannelId - Text channel for posting summaries
 * @returns {Promise<Object>} - The created or updated guild document
 */
export async function registerGuild(guildId, voiceChannelId, textChannelId = null) {
    try {
        // Try to find the guild first
        const existingGuild = await Guild.findOne({ guildId });
        
        if (existingGuild) {
            // Update existing guild
            existingGuild.voiceChannelId = voiceChannelId;
            if (textChannelId) existingGuild.textChannelId = textChannelId;
            existingGuild.isActive = true;
            existingGuild.updatedAt = Date.now();
            await existingGuild.save();
            return existingGuild;
        } else {
            // Create new guild
            const newGuild = new Guild({
                guildId,
                voiceChannelId,
                textChannelId
            });
            await newGuild.save();
            return newGuild;
        }
    } catch (error) {
        console.error('Error registering guild:', error);
        throw error;
    }
}

/**
 * Get guild configuration
 * @param {string} guildId - Discord guild ID
 * @returns {Promise<Object|null>} - Guild document or null if not found
 */
export async function getGuildConfig(guildId) {
    try {
        return await Guild.findOne({ guildId });
    } catch (error) {
        console.error('Error getting guild config:', error);
        return null;
    }
}

/**
 * Update guild summary interval
 * @param {string} guildId - Discord guild ID
 * @param {number} intervalMinutes - Summary interval in minutes
 * @returns {Promise<Object|null>} - Updated guild document or null if failed
 */
export async function updateSummaryInterval(guildId, intervalMinutes) {
    try {
        const guild = await Guild.findOne({ guildId });
        if (!guild) return null;
        
        guild.summaryInterval = intervalMinutes * 60 * 1000; // Convert to milliseconds
        guild.updatedAt = Date.now();
        await guild.save();
        return guild;
    } catch (error) {
        console.error('Error updating summary interval:', error);
        return null;
    }
}

/**
 * Get all active guilds
 * @returns {Promise<Array>} - Array of active guild documents
 */
export async function getAllActiveGuilds() {
    try {
        // Ensure database connection is established
        await connectDB();
        return await Guild.find({ isActive: true });
    } catch (error) {
        console.error('Error getting active guilds:', error);
        return [];
    }
}

/**
 * Deactivate a guild
 * @param {string} guildId - Discord guild ID
 * @returns {Promise<boolean>} - Success status
 */
export async function deactivateGuild(guildId) {
    try {
        const guild = await Guild.findOne({ guildId });
        if (!guild) return false;
        
        guild.isActive = false;
        guild.updatedAt = Date.now();
        await guild.save();
        return true;
    } catch (error) {
        console.error('Error deactivating guild:', error);
        return false;
    }
}

/**
 * Set campaign name and DM for a guild
 * @param {string} guildId - Discord guild ID
 * @param {string} campaignName - Name of the campaign
 * @param {string} dmUserId - Discord user ID of the DM
 * @returns {Promise<Object>} - The updated guild document
 */
export async function setCampaignInfo(guildId, campaignName, dmUserId) {
    try {
        const guild = await Guild.findOne({ guildId });
        if (!guild) {
            throw new Error('Guild not found');
        }

        guild.campaignName = campaignName;
        guild.dmUserId = dmUserId;
        guild.updatedAt = new Date();
        await guild.save();
        return guild;
    } catch (error) {
        console.error('Error setting campaign info:', error);
        throw error;
    }
}

/**
 * Remove campaign name and DM for a guild
 * @param {string} guildId - Discord guild ID
 * @returns {Promise<Object>} - The updated guild document
 */
export async function removeCampaignInfo(guildId) {
    try {
        const guild = await Guild.findOne({ guildId });
        if (!guild) {
            throw new Error('Guild not found');
        }

        guild.campaignName = 'DnD Campaign Session';
        guild.dmUserId = null;
        guild.updatedAt = new Date();
        await guild.save();
        return guild;
    } catch (error) {
        console.error('Error removing campaign info:', error);
        throw error;
    }
} 