import crypto from 'crypto';

interface EncryptedData {
  iv: string;
  encryptedData: string;
  authTag: string;
}

// Encrypt text using AES-256-GCM
export function encryptSummary(text: string): EncryptedData {
  try {
    const key = process.env.ENCRYPTION_KEY;
    if (!key) {
      throw new Error('ENCRYPTION_KEY environment variable is not set');
    }
    const keyBuffer = Buffer.from(key, 'base64');
    if (keyBuffer.length !== 32) {
      throw new Error('ENCRYPTION_KEY must be 32 bytes (44 base64 characters)');
    }

    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-gcm', keyBuffer, iv);
    
    let encrypted = cipher.update(text, 'utf8', 'base64');
    encrypted += cipher.final('base64');
    
    const authTag = cipher.getAuthTag();

    return {
      iv: iv.toString('base64'),
      encryptedData: encrypted,
      authTag: authTag.toString('base64')
    };
  } catch (error) {
    console.error('Encryption error:', error);
    throw new Error('Failed to encrypt summary: ' + (error instanceof Error ? error.message : 'Unknown error'));
  }
}

// Decrypt text using AES-256-GCM
export function decryptSummary(encrypted: EncryptedData): string {
  try {
    const key = process.env.ENCRYPTION_KEY;
    if (!key) {
      throw new Error('ENCRYPTION_KEY environment variable is not set');
    }
    const keyBuffer = Buffer.from(key, 'base64');
    // if (keyBuffer.length !== 32) {
    //   throw new Error('ENCRYPTION_KEY must be 32 bytes (44 base64 characters)');
    // }
    
    const iv = Buffer.from(encrypted.iv, 'base64');
    const authTag = Buffer.from(encrypted.authTag, 'base64');
    
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuffer, iv);
    decipher.setAuthTag(authTag);
    
    let decrypted = decipher.update(encrypted.encryptedData, 'base64', 'utf8');
    decrypted += decipher.final('utf8');
    
    return decrypted;
  } catch (error) {
    console.error('Decryption error:', error);
    console.error('Encrypted data:', JSON.stringify(encrypted, null, 2));
    throw error;
  }
}

// Test encryption/decryption cycle
export function testEncryptionKey(): boolean {
  try {
    const testString = 'This is a test string for encryption verification';
    const encrypted = encryptSummary(testString);
    const decrypted = decryptSummary(encrypted);
    return decrypted === testString;
  } catch (error) {
    console.error('Error testing encryption key:', error);
    return false;
  }
}

// Format summary text for display
export function formatSummaryText(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>') // Bold
    .replace(/\*(.*?)\*/g, '<em>$1</em>') // Italic
    .replace(/\n\n/g, '<br><br>') // Double newlines
    .replace(/\n/g, '<br>'); // Single newlines
} 