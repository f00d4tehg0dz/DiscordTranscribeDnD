// Function to generate a consistent color for a username
export function getUsernameColor(username: string, isDM: boolean = false): string {
  if (isDM) {
    // Return a distinct purple color for DMs
    return 'hsl(240, 90%, 70%)';
  }

  // Create a simple hash of the username
  let hash = 0;
  for (let i = 0; i < username.length; i++) {
    hash = username.charCodeAt(i) + ((hash << 5) - hash);
  }

  // Convert hash to a color
  const hue = hash % 360; // Use the full color spectrum
  const saturation = 80 + (hash % 20); // 80-100% saturation
  const lightness = 60 + (hash % 10); // 60-70% lightness

  return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
}

// Function to format text with username colors
export function formatTextWithUsernameColors(text: string, participants: Array<{username: string, isDM: boolean}>): string {
  let formattedText = text;
  
  // Create a map of username to color
  const usernameColors = participants.reduce((acc, participant) => {
    acc[participant.username] = getUsernameColor(participant.username, participant.isDM);
    return acc;
  }, {} as Record<string, string>);

  // First, replace usernames with colored spans
  participants.forEach(participant => {
    const color = usernameColors[participant.username];
    // Match the username and (DM) if present
    const regex = new RegExp(`\\*\\*${participant.username}(?: \\(DM\\))?\\*\\*`, 'g');
    formattedText = formattedText.replace(
      regex,
      `<span style="color: ${color}; font-weight: bold;">${participant.username}${participant.isDM ? ' (DM)' : ''}</span>`
    );
  });

  // Then handle any remaining bold text that isn't a username
  formattedText = formattedText.replace(
    /\*\*(.*?)\*\*/g,
    '<strong>$1</strong>'
  );

  // Handle newlines
  formattedText = formattedText.replace(/\n/g, '<br>');

  return formattedText;
} 