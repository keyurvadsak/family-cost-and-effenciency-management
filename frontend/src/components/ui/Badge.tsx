import React from 'react';

export type BadgeTone = 'neutral' | 'gold' | 'income' | 'expense' | 'asset' | 'liability' | 'equity';

export interface BadgeProps {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', children, className = '' }: BadgeProps) {
  return <span className={`mh-badge mh-badge-${tone} ${className}`}>{children}</span>;
}

export function accountTypeTone(type?: string): BadgeTone {
  const upper = (type || '').toUpperCase();
  if (upper === 'ASSET' || upper === 'CASH' || upper === 'BANK') return 'asset';
  if (upper === 'LIABILITY') return 'liability';
  if (upper === 'EQUITY') return 'equity';
  if (upper === 'INCOME') return 'income';
  if (upper === 'EXPENSE') return 'expense';
  return 'neutral';
}
