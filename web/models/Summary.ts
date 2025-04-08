import mongoose from 'mongoose';
import { decryptSummary } from '@/lib/encryption';

interface ISummary {
  guildId: string;
  campaignId?: mongoose.Types.ObjectId;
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

type SummaryModel = mongoose.Model<ISummary, object, ISummaryMethods>;

const SummarySchema = new mongoose.Schema<ISummary, SummaryModel, ISummaryMethods>({
  guildId: {
    type: String,
    required: true,
    index: true,
  },
  campaignId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Campaign',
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
SummarySchema.methods.decryptSummary = function() {
  if (!this.encryptedSummary) return null;
  return decryptSummary(this.encryptedSummary);
};

// Add virtual for decrypted summary
SummarySchema.virtual('summary').get(function() {
  return this.decryptSummary();
});

export default mongoose.models.Summary || mongoose.model<ISummary, SummaryModel>('Summary', SummarySchema); 