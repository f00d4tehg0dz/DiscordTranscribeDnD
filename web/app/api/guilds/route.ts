import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../auth/[...nextauth]/config';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.accessToken) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const response = await fetch('https://discord.com/api/users/@me/guilds', {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
      },
    });

    if (!response.ok) {
      return NextResponse.json({ error: 'Failed to fetch guilds' }, { status: response.status });
    }

    const guilds = await response.json();
    
    // Return only essential guild data
    const filteredGuilds = guilds
      .slice(0, 10) // Limit to 10 guilds
      .map((guild: { id: string; name: string; owner: boolean; permissions: string }) => ({
        id: guild.id,
        name: guild.name,
        owner: guild.owner,
        permissions: guild.permissions
      }));

    return NextResponse.json({ guilds: filteredGuilds });
  } catch (error) {
    console.error('Error fetching guilds:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
} 