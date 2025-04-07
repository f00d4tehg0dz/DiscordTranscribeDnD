'use client';

import { useState, useEffect } from 'react';
import { useSession, signIn } from 'next-auth/react';
import { format } from 'date-fns';
import { useInView } from 'react-intersection-observer';

interface Campaign {
  _id: string;
  name: string;
  description?: string;
}

interface Summary {
  _id: string;
  guildId: string;
  campaignId: Campaign;
  sessionNumber: number;
  sessionStart: string;
  sessionEnd: string;
  participants: Array<{
    userId: string;
    username: string;
    isDM: boolean;
  }>;
  summary: string;
}

export default function Home() {
  const { data: session, status } = useSession();
  const [selectedGuild, setSelectedGuild] = useState<string>('');
  const [selectedCampaign, setSelectedCampaign] = useState<string>('');
  const [summaries, setSummaries] = useState<Summary[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const { ref, inView } = useInView();

  useEffect(() => {
    if (selectedGuild) {
      fetchSummaries();
    }
  }, [selectedGuild, selectedCampaign, page]);

  useEffect(() => {
    if (inView && hasMore && !loading) {
      setPage(prev => prev + 1);
    }
  }, [inView, hasMore, loading]);

  const fetchSummaries = async () => {
    if (!selectedGuild) return;
    
    setLoading(true);
    try {
      const params = new URLSearchParams({
        guildId: selectedGuild,
        page: page.toString(),
      });
      
      if (selectedCampaign) {
        params.append('campaignId', selectedCampaign);
      }

      const response = await fetch(`/api/summaries?${params}`);
      const data = await response.json();

      if (page === 1) {
        setSummaries(data.summaries);
        setCampaigns(data.campaigns);
      } else {
        setSummaries(prev => [...prev, ...data.summaries]);
      }

      setHasMore(data.pagination.page < data.pagination.totalPages);
    } catch (error) {
      console.error('Error fetching summaries:', error);
    } finally {
      setLoading(false);
    }
  };

  if (status === 'loading') {
    return <div>Loading...</div>;
  }

  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <button
          onClick={() => signIn('discord')}
          className="rounded bg-[#5865F2] px-4 py-2 text-white hover:bg-[#4752C4]"
        >
          Sign in with Discord
        </button>
      </div>
    );
  }

  return (
    <main className="container mx-auto px-4 py-8">
      <div className="mb-8">
        <h1 className="mb-4 text-2xl font-bold">DnD Session Summaries</h1>
        
        <div className="mb-4">
          <label className="mr-2">Select Server:</label>
          <select
            value={selectedGuild}
            onChange={(e) => {
              setSelectedGuild(e.target.value);
              setSelectedCampaign('');
              setPage(1);
              setSummaries([]);
            }}
            className="rounded border p-2"
          >
            <option value="">Select a server</option>
            {session.guilds?.map((guild) => (
              <option key={guild.id} value={guild.id}>
                {guild.name}
              </option>
            ))}
          </select>
        </div>

        {selectedGuild && (
          <div className="mb-4">
            <label className="mr-2">Select Campaign:</label>
            <select
              value={selectedCampaign}
              onChange={(e) => {
                setSelectedCampaign(e.target.value);
                setPage(1);
                setSummaries([]);
              }}
              className="rounded border p-2"
            >
              <option value="">All Campaigns</option>
              {campaigns.map((campaign) => (
                <option key={campaign._id} value={campaign._id}>
                  {campaign.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="space-y-6">
        {summaries.map((summary) => (
          <div key={summary._id} className="rounded-lg border p-6">
            <div className="mb-4">
              <h2 className="text-xl font-semibold">
                {summary.campaignId.name} - Session {summary.sessionNumber}
              </h2>
              <p className="text-gray-600">
                {format(new Date(summary.sessionStart), 'PPP')}
              </p>
            </div>

            <div className="mb-4">
              <h3 className="font-semibold">Participants:</h3>
              <ul className="list-inside list-disc">
                {summary.participants.map((participant) => (
                  <li key={participant.userId}>
                    {participant.username}
                    {participant.isDM && ' (DM)'}
                  </li>
                ))}
              </ul>
            </div>

            <div className="prose max-w-none">
              <h3 className="font-semibold">Summary:</h3>
              <p className="whitespace-pre-wrap">{summary.summary}</p>
            </div>
          </div>
        ))}

        {loading && <div className="text-center">Loading more...</div>}
        {!loading && hasMore && <div ref={ref} className="h-10" />}
        {!hasMore && summaries.length > 0 && (
          <div className="text-center text-gray-500">No more summaries to load</div>
        )}
      </div>
    </main>
  );
}
