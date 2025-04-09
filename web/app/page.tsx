'use client';

import { useState, useEffect } from 'react';
import { useSession, signIn } from 'next-auth/react';
import { format } from 'date-fns';
import { useInView } from 'react-intersection-observer';
import { formatTextWithUsernameColors } from '@/lib/colors';

interface Campaign {
  _id: string;
  name: string;
  description?: string;
}

interface Summary {
  _id: string;
  guildId: string;
  campaignId?: Campaign;
  sessionNumber: number;
  sessionStart: string;
  sessionEnd: string;
  participants: Array<{
    userId: string;
    username: string;
    isDM: boolean;
  }>;
  summary: string;
  cliffNotes: string;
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

  const handleCampaignChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const campaignId = event.target.value;
    setSelectedCampaign(campaignId);
    setPage(1);
    setSummaries([]);
    
    // Update URL with campaign ID
    const url = new URL(window.location.href);
    url.searchParams.set('guildId', selectedGuild);
    url.searchParams.set('campaignId', campaignId);
    window.history.pushState({}, '', url.toString());
    
    // Fetch summaries for the selected campaign
    fetchSummaries();
  };

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <div className="text-white font-serif text-xl animate-pulse">Loading your adventure...</div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <div className="text-center p-8 bg-[#1a1a1a] rounded-lg shadow-2xl border border-white/10 backdrop-blur-sm">
          <h1 className="text-3xl font-serif text-white mb-6">Dungeons & Dragons Session Summaries</h1>
          <button
            onClick={() => signIn('discord')}
            className="bg-[#8b5cf6] hover:bg-[#7c3aed] text-white px-6 py-3 rounded-lg font-serif text-lg transition-all duration-200 hover:scale-105"
          >
            Begin Your Adventure
          </button>
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-[#0a0a0a] py-8 px-4">
      <div className="max-w-6xl mx-auto">
        <div className="mb-8 bg-[#1a1a1a] p-6 rounded-lg shadow-2xl border border-white/10 backdrop-blur-sm">
          <h1 className="text-3xl font-serif text-white mb-6">Dungeons & Dragons Session Summaries</h1>
          
          <div className="mb-4">
            <label className="block text-white font-serif mb-2">Select Your Realm:</label>
            <select
              value={selectedGuild}
              onChange={(e) => {
                setSelectedGuild(e.target.value);
                setSelectedCampaign('');
                setPage(1);
                setSummaries([]);
              }}
              className="w-full p-2 rounded-lg border border-white/20 bg-[#2a2a2a] font-serif text-white focus:ring-2 focus:ring-[#8b5cf6]/50 focus:border-transparent transition-all duration-200 hover:border-[#8b5cf6]/30"
            >
              <option value="">Choose a realm...</option>
              {session.guilds?.map((guild) => (
                <option key={guild.id} value={guild.id}>
                  {guild.name}
                </option>
              ))}
            </select>
          </div>

          {selectedGuild && (
            <div className="mb-4">
              <label className="block text-white font-serif mb-2">Select Your Campaign:</label>
              <select
                value={selectedCampaign || ''}
                onChange={handleCampaignChange}
                className="w-full p-2 rounded-lg border border-white/20 bg-[#2a2a2a] font-serif text-white focus:ring-2 focus:ring-[#8b5cf6]/50 focus:border-transparent transition-all duration-200 hover:border-[#8b5cf6]/30"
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
            <div key={summary._id} className="bg-[#1a1a1a] p-6 rounded-lg shadow-2xl border border-white/10 backdrop-blur-sm hover:border-[#8b5cf6]/30 transition-all duration-200">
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

              {/* Cliff Notes Section */}
              <div className="mb-6 bg-[#2a2a2a] p-4 rounded-lg border border-white/10">
                <h3 className="font-serif text-white text-lg mb-3">Cliff Notes</h3>
                <div 
                  className="text-white/90 font-serif whitespace-pre-wrap"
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
                    className="text-white/90 font-serif whitespace-pre-wrap"
                    dangerouslySetInnerHTML={{ 
                      __html: formatTextWithUsernameColors(
                        summary.summary,
                        summary.participants
                      )
                    }}
                  />
                </div>
              </div>
            </div>
          ))}

          {loading && (
            <div className="text-center py-8">
              <div className="text-white font-serif animate-pulse">Loading more adventures...</div>
            </div>
          )}
          {!loading && hasMore && <div ref={ref} className="h-10" />}
          {!hasMore && summaries.length > 0 && (
            <div className="text-center text-white/80 font-serif py-8">
              No more adventures to recount
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
