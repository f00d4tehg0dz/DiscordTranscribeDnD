import fs from 'fs';
import FormData from 'form-data';
import axios from 'axios';
import 'dotenv/config';

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
if (!OPENAI_API_KEY) {
	console.error('Missing OpenAI API key. Please set OPENAI_API_KEY in your .env file.');
	process.exit(1);
}

/**
 * Checks if audio file is long enough for Whisper API
 * @param {string} filePath - Path to the audio file
 * @returns {Promise<boolean>} - True if the file is valid and long enough
 */
async function isAudioLongEnough(filePath) {
	try {
		// Verify the file exists and has content
		if (!fs.existsSync(filePath)) {
			return false;
		}

		const stats = fs.statSync(filePath);
		
		// WAV header is 44 bytes, and minimum required audio is about 4800 bytes 
		// (0.1 seconds at 48kHz with 16-bit samples)
		const minWavSize = 4844; 
		
		return stats.size >= minWavSize;
	} catch (error) {
		console.error('Error checking audio file size:', error);
		return false;
	}
}

/**
 * Creates a transcription using OpenAI's Whisper API
 * @param {string} filePath - Path to the WAV audio file to transcribe
 * @returns {Promise<string>} - The transcribed text
 */
export async function createWhisperTranscription(filePath) {
	try {
		// Verify the file exists and has content
		if (!fs.existsSync(filePath)) {
			throw new Error(`File does not exist: ${filePath}`);
		}

		const stats = fs.statSync(filePath);
		if (stats.size === 0) {
			throw new Error(`File is empty: ${filePath}`);
		}

		// Check if the audio file is long enough
		const isLongEnough = await isAudioLongEnough(filePath);
		if (!isLongEnough) {
			console.log(`Audio file is too short (${stats.size} bytes), skipping Whisper API call`);
			return '[Audio too short]';
		}

		console.log(`Sending file to Whisper API, size: ${stats.size} bytes`);
		
		// Create form data with the audio file
		const formData = new FormData();
		formData.append('file', fs.createReadStream(filePath));
		formData.append('model', 'whisper-1');
		// Adding parameters to improve transcription quality for DnD context
		formData.append('language', 'en');
		formData.append('prompt', 'This is a Dungeons & Dragons session with fantasy terms, character names, and role-playing game terminology. Use the following format for the transcription: [Character Name (DISCORD USERNAME)]: [Dialogue]. Use emojis to indicate the tone of the dialogue, but only when appropriate (e.g., 😨 for fear, ⚔️ for combat, 🔮 for magic, etc.). Do not add emojis to every sentence, only when they enhance the emotional context or action.');
		
		// Send request to OpenAI API
		const response = await axios.post(
			'https://api.openai.com/v1/audio/transcriptions',
			formData,
			{
				headers: {
					...formData.getHeaders(),
					Authorization: `Bearer ${OPENAI_API_KEY}`,
				},
				timeout: 30000, // 30 second timeout for longer audio clips
			},
		);
		
		// Check for successful response
		if (response.data && response.data.text) {
			const transcribedText = response.data.text.trim();
			// Check if the transcribed text is empty or contains only non-speech sounds
			if (!transcribedText || 
				transcribedText.match(/^\s*$/) || 
				transcribedText.match(/^\[.*\]$/) ||
				transcribedText.toLowerCase().includes('background noise') ||
				transcribedText.toLowerCase().includes('silence')) {
				console.log('Empty or non-speech audio detected, returning empty result');
				return '[No speech detected]';
			}
			return transcribedText;
		} else {
			console.error('Invalid response from Whisper API:', response.data);
			return '[Transcription failed]';
		}
	}
	catch (error) {
		// Handle audio_too_short error more gracefully
		if (error.response?.data?.error?.code === 'audio_too_short') {
			console.log('Whisper API reports audio too short, skipping');
			return '[Audio too short]';
		}
		
		console.error('Error with Whisper transcription:', error.response?.data || error.message);
		return '[Transcription failed]';
	}
}