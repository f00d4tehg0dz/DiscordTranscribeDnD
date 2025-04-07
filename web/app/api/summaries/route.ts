import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { connectDB } from '@/lib/mongodb';
import Summary from '@/models/Summary';
import Campaign from '@/models/Campaign';

export async function GET(request: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const guildId = searchParams.get('guildId');
    const campaignId = searchParams.get('campaignId');
    const page = parseInt(searchParams.get('page') || '1');
    const limit = 10;

    if (!guildId) {
      return NextResponse.json({ error: 'Guild ID is required' }, { status: 400 });
    }

    // Check if user has access to this guild
    const userGuilds = session.guilds || [];
    const hasAccess = userGuilds.some(guild => guild.id === guildId);
    
    if (!hasAccess) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    await connectDB();

    // Get campaigns for the guild
    const campaigns = await Campaign.find({ guildId });
    
    // Build query for summaries
    const query: any = { guildId };
    if (campaignId) {
      query.campaignId = campaignId;
    }

    // Get paginated summaries
    const skip = (page - 1) * limit;
    const summaries = await Summary.find(query)
      .sort({ sessionStart: -1 })
      .skip(skip)
      .limit(limit)
      .populate('campaignId');

    // Get total count for pagination
    const total = await Summary.countDocuments(query);

    return NextResponse.json({ 
      summaries,
      campaigns,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Error fetching summaries:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
} 