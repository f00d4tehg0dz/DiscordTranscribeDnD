import { Suspense } from 'react';
import Link from 'next/link';
import { getServerSession } from 'next-auth';
import { authOptions } from './api/auth/[...nextauth]/config';
import { connectDB } from '@/lib/mongodb';
import { registerModels } from '@/lib/models';
import { format } from 'date-fns';
import { formatTextWithUsernameColors } from '@/lib/colors';
import RealmSelector from '@/components/RealmSelector';
import mongoose from 'mongoose';
import { cache } from 'react';
import CampaignSelector from '@/components/CampaignSelector';
import { Types, Document } from 'mongoose';
import { Metadata } from 'next';
import CliffNotesRegeneratorWrapper from '@/components/CliffNotesRegeneratorWrapper';

interface Participant {
  userId: string;
  username: string;
  isDM: boolean;
}

interface SummaryData {
  summaries: Array<{
    _id: string;
    campaignId?: {
      _id: string;
      name: string;
    } | null;
    sessionId?: {
      _id: string;
    } | null;
    sessionNumber: number;
    sessionStart: string;
    participants: Participant[];
    cliffNotes: string;
    summary: string;
  }>;
  page: number;
  totalPages: number;
}

interface Campaign {
  _id: string;
  name: string;
  guildId: string;
  dmUserId: string;
  sessionNumber: number;
  createdAt: string;
  updatedAt: string;
}

interface MongooseCampaign extends Document {
  _id: Types.ObjectId;
  name: string;
  guildId: string;
  dmUserId: string;
  sessionNumber: number;
  createdAt: string;
  updatedAt: string;
  __v: number;
}

// Cache the database connection and register models
const getCachedConnection = cache(async () => {
  const conn = await connectDB();
  await registerModels();
  return conn;
});

// Cache the summaries fetch
const getCachedSummaries = cache(async (guildId: string, campaignId?: string, page = 1, limit = 10): Promise<SummaryData> => {
  await getCachedConnection();
  
  const query: { guildId: string; campaignId?: string } = { guildId };
  if (campaignId) {
    query.campaignId = campaignId;
  }

  const skip = (page - 1) * limit;
  const summaries = await mongoose.models.Summary.find(query)
    .sort({ sessionNumber: -1 })
    .skip(skip)
    .limit(limit)
    .populate('campaignId')
    .populate('sessionId');

  const total = await mongoose.models.Summary.countDocuments(query);
  
  const convertedSummaries = summaries.map((summary) => {
    // Use the virtual getters to get decrypted content
    const decryptedSummary = summary.summary;
    const decryptedCliffNotes = summary.cliffNotes;
    
    return {
      _id: summary._id.toString(),
      campaignId: summary.campaignId ? {
        _id: summary.campaignId._id.toString(),
        name: summary.campaignId.name
      } : null,
      sessionId: summary.sessionId ? {
        _id: summary.sessionId._id.toString()
      } : null,
      sessionNumber: summary.sessionNumber,
      sessionStart: summary.sessionStart,
      participants: summary.participants,
      cliffNotes: decryptedCliffNotes || '',
      summary: decryptedSummary || ''
    };
  });
  
  return {
    summaries: convertedSummaries,
    page,
    totalPages: Math.ceil(total / limit)
  };
});

// Cache the campaigns fetch
const getCachedCampaigns = cache(async (guildId: string): Promise<Campaign[]> => {
  await getCachedConnection();
  const campaigns = await mongoose.models.Campaign.find({ guildId }).lean();
  return campaigns.map((campaign) => {
    const typedCampaign = campaign as unknown as MongooseCampaign;
    return {
      _id: typedCampaign._id.toString(),
      name: typedCampaign.name,
      guildId: typedCampaign.guildId,
      dmUserId: typedCampaign.dmUserId,
      sessionNumber: typedCampaign.sessionNumber,
      createdAt: typedCampaign.createdAt,
      updatedAt: typedCampaign.updatedAt
    };
  });
});

export const metadata: Metadata = {
  title: 'DnD Scribe',
  description: 'DnD Scribe is a Discord Bot and Web App that allows you to create and view summaries of your DnD sessions.',
};

type PageProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

async function HomeContent({ searchParams }: PageProps) {
  const session = await getServerSession(authOptions);
  const resolvedSearchParams = await searchParams;
  
  if (!session) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <div className="text-center p-8 bg-[#1a1a1a] rounded-lg shadow-2xl border border-white/10 backdrop-blur-sm">
          <h1 className="text-3xl font-serif text-white mb-6">Dungeons & Dragons Session Summaries</h1>
          <Link
            href="/api/auth/signin"
            className="bg-[#8b5cf6] hover:bg-[#7c3aed] text-white px-6 py-3 rounded-lg font-serif text-lg transition-all duration-200 hover:scale-105"
          >
            Begin Your Adventure
          </Link>
        </div>
      </div>
    );
  }

  // Get search params
  const guildId = resolvedSearchParams.guildId as string;
  const campaignId = resolvedSearchParams.campaignId as string;
  const page = parseInt(resolvedSearchParams.page as string) || 1;
  const limit = 10;

  let summariesData: SummaryData | undefined;
  let campaigns: Campaign[] | undefined;

  if (guildId) {
    [summariesData, campaigns] = await Promise.all([
      getCachedSummaries(guildId, campaignId, page, limit),
      getCachedCampaigns(guildId)
    ]);
  }

  return (
    <main className="min-h-screen bg-[#0a0a0a] py-8 px-4">
      <div className="max-w-6xl mx-auto">
        <div className="mb-8 bg-[#1a1a1a] p-6 rounded-lg shadow-2xl border border-white/10 backdrop-blur-sm">
          <h1 className="text-3xl font-serif text-white mb-6">Dungeons & Dragons Session Summaries</h1>
          
          <Suspense fallback={<div className="text-white">Loading...</div>}>
            <div className="mb-4">
              <label className="block text-white font-serif mb-2">Select Your Realm:</label>
              <RealmSelector 
                guilds={session.guilds || []} 
                selectedGuildId={guildId} 
              />
            </div>

            {guildId && (
              <div className="mb-4">
                <label className="block text-white font-serif mb-2">Select Your Campaign:</label>
                <CampaignSelector 
                  campaigns={campaigns || []} 
                  selectedCampaignId={campaignId} 
                  guildId={guildId}
                />
              </div>
            )}

            <div className="space-y-6">
              {!summariesData && guildId && (
                <div className="text-center py-8">
                  <div className="text-white font-serif">Loading adventures...</div>
                </div>
              )}

              {summariesData?.summaries.length === 0 && (
                <div className="text-center py-8">
                  <div className="text-white font-serif">No adventures found for this realm.</div>
                </div>
              )}

              {summariesData?.summaries.map((summary) => (
                <div key={summary._id} className="bg-[#1a1a1a] p-6 rounded-lg shadow-2xl border border-white/10 backdrop-blur-sm hover:border-[#8b5cf6]/30 transition-all duration-200">
                   <CliffNotesRegeneratorWrapper
                    campaigns={campaigns as Campaign[]}
                    selectedCampaignId={summary.campaignId?._id}
                    selectedSessionNumber={summary.sessionNumber}
                  />
                  <div className="mb-4">
                    <h2 className="text-2xl font-serif text-white">
                      {summary.campaignId ? `${summary.campaignId.name} - ` : ''}Session {summary.sessionNumber}
                    </h2>
                    <p className="text-white/80 font-serif">
                      {format(new Date(summary.sessionStart), 'PPP')}
                    </p>
                  </div>

                  <div className="mb-4">
                    <h3 className="font-serif text-white text-lg mb-2">Adventurers Present:</h3>
                    <ul className="flex flex-wrap gap-2">
                      {summary.participants.map((participant) => (
                        <li 
                          key={participant.userId}
                          className={`px-3 py-1 rounded-full text-sm font-serif transition-all duration-200 ${
                            participant.isDM 
                              ? 'bg-[#8b5cf6]/10 text-white border border-[#8b5cf6]/30 hover:bg-[#8b5cf6]/20' 
                              : 'bg-[#2a2a2a] text-white/80 border border-white/20 hover:bg-[#2a2a2a]/80'
                          }`}
                        >
                          {participant.username}
                          {participant.isDM && ' (Dungeon Master)'}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mb-6 bg-[#2a2a2a] p-4 rounded-lg border border-white/10">
                    <h3 className="font-serif text-white text-lg mb-3">Cliff Notes</h3>
                    <div 
                      className="font-serif whitespace-pre-wrap"
                      dangerouslySetInnerHTML={{ 
                        __html: formatTextWithUsernameColors(
                          summary.cliffNotes,
                          summary.participants
                        )
                      }}
                    />
                  </div>

                  <div className="prose max-w-none">
                    <h3 className="font-serif text-white text-lg mb-2">Session Summary:</h3>
                    <div className="bg-[#2a2a2a] p-4 rounded-lg border border-white/10">
                      <div 
                        className="font-serif whitespace-pre-wrap"
                        dangerouslySetInnerHTML={{ 
                          __html: formatTextWithUsernameColors(
                            summary.summary,
                            summary.participants
                          )
                        }}
                      />
                    </div>
                  </div>

                  {campaigns && (
                    <CliffNotesRegeneratorWrapper
                      campaigns={campaigns}
                      selectedCampaignId={summary.campaignId?._id}
                      selectedSessionNumber={summary.sessionNumber}
                    />
                  )}
                </div>
              ))}

              {summariesData && summariesData.page < summariesData.totalPages && (
                <div className="text-center py-8">
                  <Link
                    href={`?guildId=${guildId}&campaignId=${campaignId}&page=${page + 1}`}
                    className="bg-[#8b5cf6] hover:bg-[#7c3aed] text-white px-6 py-3 rounded-lg font-serif text-lg transition-all duration-200 hover:scale-105"
                  >
                    Load More Adventures
                  </Link>
                </div>
              )}
            </div>
          </Suspense>
        </div>
      </div>
    </main>
  );
}

export default async function Home({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">Loading...</div>}>
      <HomeContent searchParams={searchParams} />
    </Suspense>
  );
}
