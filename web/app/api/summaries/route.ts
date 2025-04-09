import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { connectDB } from '@/lib/mongodb';
import Summary from '@/models/Summary';
import Campaign from '@/models/Campaign';
import { SessionState } from '@/models/SessionState';
import { authOptions } from '../auth/[...nextauth]/config';
import { decryptSummary } from '@/lib/encryption';

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    console.log('Session in API route:', session);

    if (!session) {
      console.log('No session found');
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const guildId = searchParams.get('guildId');
    const campaignId = searchParams.get('campaignId');
    //const sessionId = searchParams.get('sessionId');
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '10');

    if (!guildId) {
      return NextResponse.json({ error: 'Guild ID is required' }, { status: 400 });
    }

    // Check if user has access to this guild
    const userGuilds = session.guilds || [];
    console.log('User guilds:', userGuilds);
    console.log('Requested guild ID:', guildId);
    
    const hasAccess = userGuilds.some(guild => guild.id === guildId);
    console.log('Has access:', hasAccess);
    
    if (!hasAccess) {
      return NextResponse.json({ 
        error: 'Access denied',
        details: {
          requestedGuildId: guildId,
          userGuilds: userGuilds.map(g => g.id)
        }
      }, { status: 403 });
    }

    console.log('Connecting to MongoDB...');
    await connectDB();
    console.log('Connected to MongoDB');

    // Get campaigns for the guild
    console.log('Fetching campaigns for guild:', guildId);
    const sessions = await SessionState.find({ guildId });
    const campaigns = [...new Set(sessions.map(session => session.campaignName))]
      .map(name => ({
        _id: name, // Using campaign name as ID since we're not using the Campaign collection
        name: name,
        guildId: guildId
      }));
    console.log('Found campaigns:', campaigns.length);

    // Get active sessions for the guild
    console.log('Fetching active sessions for guild:', guildId);
    const sessionsActive = await SessionState.find({ 
      guildId,
      status: 'active'
    });
    console.log('Found active sessions:', sessionsActive.length);

    // Build query for summaries
    const query: { guildId: string; campaignId?: string } = { guildId };
    if (campaignId) {
      // First try to find the campaign by ID
      const campaign = await Campaign.findOne({ 
        guildId, 
        _id: campaignId 
      });
      
      if (!campaign) {
        // If not found by ID, try to find by name
        const campaignByName = await Campaign.findOne({ 
          guildId, 
          name: campaignId 
        });
        if (campaignByName) {
          query.campaignId = campaignByName._id;
        }
      } else {
        query.campaignId = campaign._id;
      }
    }

    // Calculate pagination
    const skip = (page - 1) * limit;

    // Find summaries for the guild
    console.log('Fetching summaries with query:', query);
    const summaries = await Summary.find(query)
      .sort({ sessionNumber: -1 })
      .skip(skip)
      .limit(limit)
      .populate('campaignId')
      .populate('sessionId');
    console.log('Found summaries:', summaries.length);

    // Decrypt summaries using the model's decrypt method
    const decryptedSummaries = summaries.map(summary => {
      try {
        console.log('Summary data before decryption:', {
          iv: summary.encryptedSummary.iv,
          authTag: summary.encryptedSummary.authTag,
          encryptedData: summary.encryptedSummary.encryptedData.substring(0, 100) + '...'
        });
        const decryptedText = decryptSummary(summary.encryptedSummary);
        const decryptedCliffNotes = summary.encryptedCliffNotes ? decryptSummary(summary.encryptedCliffNotes) : null;
        if (!decryptedText) {
          console.error('Failed to decrypt summary:', summary._id);
          return null;
        }
        return {
          ...summary.toObject(),
          summary: decryptedText,
          cliffNotes: decryptedCliffNotes
        };
      } catch (error) {
        console.error('Error decrypting summary:', error);
        console.error('Summary data:', summary.toObject());
        return null;
      }
    }).filter(Boolean);

    // Get total count for pagination
    const total = await Summary.countDocuments(query);
    console.log('Total summaries:', total);

    return NextResponse.json({
      summaries: decryptedSummaries,
      campaigns,
      sessions: sessionsActive,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Error fetching summaries:', error);
    return NextResponse.json(
      { error: 'Failed to fetch summaries' },
      { status: 500 }
    );
  }
} 