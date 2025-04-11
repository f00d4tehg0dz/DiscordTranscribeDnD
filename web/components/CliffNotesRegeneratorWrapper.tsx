'use client';

import { useState } from 'react';
import CliffNotesRegenerator from './CliffNotesRegenerator';

interface CliffNotesRegeneratorWrapperProps {
  campaigns: Array<{
    _id: string;
    name: string;
  }>;
  selectedCampaignId?: string;
  selectedSessionNumber?: number;
}

export default function CliffNotesRegeneratorWrapper({ 
  campaigns,
  selectedCampaignId,
  selectedSessionNumber
}: CliffNotesRegeneratorWrapperProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRegenerate = async (rules: string, campaignId: string, sessionNumber: number) => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/summaries/regenerate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          campaignId,
          sessionNumber,
          rules,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to regenerate cliff notes');
      }

      // Refresh the page to show updated cliff notes
      window.location.reload();
    } catch (err) {
      console.error('Error regenerating cliff notes:', err);
      setError('Failed to regenerate cliff notes. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <CliffNotesRegenerator
      onRegenerate={handleRegenerate}
      isLoading={isLoading}
      error={error}
      campaigns={campaigns}
      selectedCampaignId={selectedCampaignId}
      selectedSessionNumber={selectedSessionNumber}
    />
  );
} 