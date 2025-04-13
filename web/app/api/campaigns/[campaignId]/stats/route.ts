import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import Summary from '@/models/Summary';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/config';

interface Params {
  campaignId: string;
}

interface Participant {
  userId: string;
  username: string;
  isDM: boolean;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Params }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { campaignId } = params;

    if (!campaignId) {
      return NextResponse.json({ error: 'Campaign ID is required' }, { status: 400 });
    }

    await connectDB();

    // Get all summaries for this campaign
    const summaries = await Summary.find({ campaignId }).sort({ sessionStart: 1 });

    if (!summaries.length) {
      return NextResponse.json(
        { error: 'No summaries found for this campaign' },
        { status: 404 }
      );
    }

    // Calculate total sessions
    const totalSessions = summaries.length;

    // Calculate total play time
    let totalPlayTime = 0;
    const participantStats = new Map<string, { sessionsAttended: number; participationRate: number }>();
    const monthlySessionCounts = new Map<string, number>();

    summaries.forEach(summary => {
      // Calculate total play time
      const sessionDuration = new Date(summary.sessionEnd).getTime() - new Date(summary.sessionStart).getTime();
      totalPlayTime += sessionDuration;

      // Track participant attendance
      summary.participants.forEach((participant: Participant) => {
        const stats = participantStats.get(participant.username) || {
          sessionsAttended: 0,
          participationRate: 0
        };
        stats.sessionsAttended++;
        stats.participationRate = (stats.sessionsAttended / totalSessions) * 100;
        participantStats.set(participant.username, stats);
      });

      // Track monthly session counts
      const month = new Date(summary.sessionStart).toLocaleString('default', { month: 'long', year: 'numeric' });
      monthlySessionCounts.set(month, (monthlySessionCounts.get(month) || 0) + 1);
    });

    const averageSessionLength = totalSessions > 0 ? totalPlayTime / totalSessions : 0;

    return NextResponse.json({
      totalSessions,
      averageSessionLength,
      totalPlayTime,
      participantStats: Array.from(participantStats.entries()).map(([name, stats]) => ({
        name,
        ...stats
      })),
      monthlySessionCounts: Array.from(monthlySessionCounts.entries()).map(([month, sessions]) => ({
        month,
        sessions
      }))
    });
  } catch (error) {
    console.error('Error fetching campaign stats:', error);
    return NextResponse.json(
      { error: 'Failed to fetch campaign stats' },
      { status: 500 }
    );
  }
} 