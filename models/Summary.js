import mongoose from 'mongoose';
import crypto from 'crypto';

const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');

const encrypt = (text) => {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(ENCRYPTION_KEY, 'hex'), iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();
  return {
    iv: iv.toString('hex'),
    encryptedData: encrypted,
    authTag: authTag.toString('hex')
  };
};

const decrypt = (encrypted) => {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    Buffer.from(ENCRYPTION_KEY, 'hex'),
    Buffer.from(encrypted.iv, 'hex')
  );
  decipher.setAuthTag(Buffer.from(encrypted.authTag, 'hex'));
  let decrypted = decipher.update(encrypted.encryptedData, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
};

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
  this.encryptedSummary = encrypt(text);
};

summarySchema.methods.decryptSummary = function() {
  if (!this.encryptedSummary) return null;
  return decrypt(this.encryptedSummary);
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