import mongoose from 'mongoose';
import { encryptSummary, decryptSummary } from '../utility/encryption.js';

const summarySchema = new mongoose.Schema({
  guildId: {
    type: String,
    required: true,
    index: true
  },
  campaignId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Campaign',
    required: true,
    index: true
  },
  sessionNumber: {
    type: Number,
    required: true
  },
  sessionStart: {
    type: Date,
    required: true
  },
  sessionEnd: {
    type: Date,
    required: true
  },
  encryptedSummary: {
    iv: String,
    encryptedData: String,
    authTag: String
  },
  participants: [{
    userId: String,
    username: String,
    isDM: Boolean
  }],
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Add methods for encryption/decryption
summarySchema.methods.encryptSummary = function(text) {
  this.encryptedSummary = encryptSummary(text);
};

summarySchema.methods.decryptSummary = function() {
  if (!this.encryptedSummary) return null;
  return decryptSummary(this.encryptedSummary);
};

// Add virtual for decrypted summary
summarySchema.virtual('summary').get(function() {
  return this.decryptSummary();
});

// Update the updatedAt timestamp before saving
summarySchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

export default mongoose.models.Summary || mongoose.model('Summary', summarySchema); 