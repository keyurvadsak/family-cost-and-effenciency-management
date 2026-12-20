interface AvatarProps {
  name: string;
  size?: number;
  tone?: 'ink' | 'gold' | 'maroon';
}

export function Avatar({ name, size = 34, tone = 'ink' }: AvatarProps) {
  const bg =
    tone === 'gold'
      ? 'var(--gold-tint)'
      : tone === 'maroon'
      ? 'var(--maroon-tint)'
      : 'var(--ink)';
  const fg =
    tone === 'gold'
      ? 'var(--gold)'
      : tone === 'maroon'
      ? 'var(--maroon)'
      : '#FFFFFF';

  const initial = (name || '?').trim().charAt(0).toUpperCase();

  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: 'var(--radius-full)',
        background: bg,
        color: fg,
        border: tone === 'gold' ? '1px solid var(--gold-border)' : '1px solid transparent',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 700,
        fontSize: Math.max(11, Math.round(size * 0.42)),
        flexShrink: 0,
      }}
    >
      {initial}
    </span>
  );
}
