// Phrases to remove from summaries
const UNWANTED_PHRASES = [
  'Thank you for listening!',
  'Thank you for watching!',
  'Thank you for watching! 🙂',
  'Use emojis to indicate the tone of the dialogue, but only when appropriate, but only when they enhance the emotional context or action. Thank you for watching!',
  '🙏🏼',
  'Use the following format for the transcription, but only when appropriate.',
  'Use the following format for the transcription, but only when appropriate, but only when appropriate.',
  'This is a Dungeons & Dragons session with fantasy terms, character names, and role-playing game terminology. Use the following format for the transcription.'
];

function cleanSummaryText(text: string): string {
  if (!text) return '';
  let cleanedText = text;
  
  // Remove unwanted phrases
  UNWANTED_PHRASES.forEach(phrase => {
    cleanedText = cleanedText.replace(phrase, '').trim();
  });
  
  return cleanedText;
}

export async function generateCliffNotes(summaryText: string, additionalRules?: string): Promise<string> {
  try {
    // Validate input
    if (!summaryText || typeof summaryText !== 'string') {
      throw new Error('Invalid summary text provided for cliff notes generation');
    }

    // Clean the summary text first
    const cleanedText = cleanSummaryText(summaryText);
    if (cleanedText.length === 0) {
      throw new Error('Empty summary text provided after cleaning');
    }

    // Check if the text is too long for the API
    if (cleanedText.length > 4000) {
      console.warn('Summary text too long, truncating for cliff notes generation');
      summaryText = cleanedText.substring(0, 4000);
    } else {
      summaryText = cleanedText;
    }

    const systemPrompt = `You are a D&D session summarizer that creates concise, well-structured cliff notes. Focus on key story beats, major decisions, and important discoveries. If the session is a one-shot, focus on the plot and the characters' actions. If the session is a campaign, focus on the campaign's plot and the characters' actions. If the summary is a short, don't make up a story, just say that the session was short.
    
    Add appropriate emojis for different types of actions:
    - ⚔️ for melee attacks and combat
    - 🎯 for ranged attacks
    - 💥 for critical hits and explosions
    - 🛡️ for defensive actions and saving throws
    - 🧙‍♂️ for spellcasting and magic
    - 🎲 for skill checks and ability rolls
    - 💰 for treasure and loot
    - 🏰 for locations and exploration
    - 🤝 for social interactions and diplomacy
    - ❓ for mysteries and discoveries
    - 💀 for death and danger
    - 🎭 for roleplaying moments
    - 🎪 for dramatic events
    - 🏆 for achievements and level-ups
    
    Format the cliff notes with clear sections and use emojis to make the summary more engaging and visually appealing.
    
    IMPORTANT: Do not include any phrases like "Thank you for listening" or "Thank you for watching" in your response.`;

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model: 'gpt-3.5-turbo',
        messages: [
          {
            role: 'system',
            content: systemPrompt
          },
          {
            role: 'user',
            content: `Please create structured cliff notes from this D&D session summary:\n\n${summaryText}${additionalRules ? `\n\nAdditional Rules:\n${additionalRules}` : ''}`
          }
        ],
        temperature: 0.7,
        max_tokens: 500
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(`OpenAI API error: ${response.status} ${errorData.error?.message || response.statusText}`);
    }

    const data = await response.json();
    if (!data.choices?.[0]?.message?.content) {
      throw new Error('Invalid response from OpenAI API');
    }

    const cliffNotes = data.choices[0].message.content.trim();
    if (!cliffNotes) {
      throw new Error('Empty cliff notes generated');
    }

    // Double-check for unwanted phrases in the generated cliff notes
    let cleanedCliffNotes = cliffNotes;
    UNWANTED_PHRASES.forEach(phrase => {
      cleanedCliffNotes = cleanedCliffNotes.replace(phrase, '').trim();
    });

    return cleanedCliffNotes;
  } catch (error) {
    console.error('Error generating cliff notes:', error);
    throw error;
  }
} 