import React from 'react';
import { formatSummaryText } from '@/lib/encryption';

interface SummaryDisplayProps {
  text: string;
  className?: string;
}

export default function SummaryDisplay({ text, className = '' }: SummaryDisplayProps) {
  const formattedText = formatSummaryText(text);

  return (
    <div 
      className={`prose prose-invert max-w-none ${className}`}
      dangerouslySetInnerHTML={{ __html: formattedText }}
    />
  );
} 