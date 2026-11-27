import React from 'react';

interface StatusLabelProps {
  status: string;
  className?: string;
}

export function StatusLabel({ status, className = '' }: StatusLabelProps) {
  const norm = status.toUpperCase();
  let tone = 'text-slate-600';
  let label = status.replace(/_/g, ' ');

  if (
    norm === 'COMPLETED' ||
    norm === 'APPROVED' ||
    norm === 'PASSED' ||
    norm === 'VERIFIED'
  ) {
    tone = 'text-emerald-700 font-semibold';
  } else if (
    norm === 'PAUSED' ||
    norm === 'AWAITING_EXPERT_REVIEW' ||
    norm === 'UNDER_REVIEW' ||
    norm === 'PARTIALLY_VERIFIED' ||
    norm === 'REVISED'
  ) {
    tone = 'text-amber-700 font-semibold';
  } else if (
    norm === 'FAILED' ||
    norm === 'REJECTED' ||
    norm === 'DISCREPANCIES_FOUND' ||
    norm === 'UNVERIFIED' ||
    norm === 'STATIC_ERROR' ||
    norm === 'TIMEOUT'
  ) {
    tone = 'text-red-700 font-semibold';
  } else if (norm === 'RUNNING' || norm.includes('GENERATION') || norm.includes('ANALYSIS')) {
    tone = 'text-blue-700 font-semibold';
  }

  return <span className={`text-xs tracking-tight tabular-nums ${tone} ${className}`}>{label}</span>;
}
