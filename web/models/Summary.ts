import mongoose from 'mongoose';
import crypto from 'crypto';

const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');

const encrypt = (text: string) => {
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

const decrypt = (encrypted: { iv: string; encryptedData: string; authTag: string }) => {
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

interface ISummary {
  guildId: string;
  campaignId: mongoose.Types.ObjectId;
  sessionNumber: number;
  sessionStart: Date;
  sessionEnd: Date;
  encryptedSummary: {
    iv: string;
    encryptedData: string;
    authTag: string;
  };
  participants: Array<{
    userId: string;
    username: string;
    isDM: boolean;
  }>;
  createdAt: Date;
}

interface ISummaryMethods {
  encryptSummary(text: string): void;
  decryptSummary(): string | null;
}

type SummaryModel = mongoose.Model<ISummary, {}, ISummaryMethods>;

const SummarySchema = new mongoose.Schema<ISummary, SummaryModel, ISummaryMethods>({
  guildId: {
    type: String,
    required: true,
    index: true,
  },
  campaignId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Campaign',
    required: true,
    index: true,
  },
  sessionNumber: {
    type: Number,
    required: true,
  },
  sessionStart: {
    type: Date,
    required: true,
  },
  sessionEnd: {
    type: Date,
    required: true,
  },
  encryptedSummary: {
    iv: String,
    encryptedData: String,
    authTag: String,
  },
  participants: [{
    userId: String,
    username: String,
    isDM: Boolean,
  }],
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Add methods for encryption/decryption
SummarySchema.methods.encryptSummary = function(text: string) {
  this.encryptedSummary = encrypt(text);
};

SummarySchema.methods.decryptSummary = function() {
  if (!this.encryptedSummary) return null;
  return decrypt(this.encryptedSummary);
};

// Add virtual for decrypted summary
SummarySchema.virtual('summary').get(function() {
  return this.decryptSummary();
});

export default mongoose.models.Summary || mongoose.model<ISummary, SummaryModel>('Summary', SummarySchema); 