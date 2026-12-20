interface BrandLogoProps {
  size?: number;
  withWordmark?: boolean;
  onDark?: boolean;
}

export function BrandLogo({ size = 36, withWordmark = false, onDark = false }: BrandLogoProps) {
  const inkStroke = onDark ? '#E8EFF1' : '#0F2A33';
  const maroonFill = onDark ? '#C85A6C' : '#7A2433';
  const goldStroke = onDark ? '#D4A853' : '#B8893A';
  const leafFill = onDark ? '#7EA650' : '#587833';

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={{ flexShrink: 0 }}
      >
        <path
          d="M36 10.5 A22.5 22.5 0 0 1 48 48.5"
          stroke={goldStroke}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M23 51 C14 40.5 14 25 23 15.5 C26.5 11.8 31.5 9.5 36.5 8.5"
          stroke={inkStroke}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path d="M18.5 31.5 C14.5 27.5 13 22 15 17" stroke={inkStroke} strokeWidth="2.2" strokeLinecap="round" />
        <path d="M21 22.5 C25 18.5 31 17 36.5 18" stroke={inkStroke} strokeWidth="2" strokeLinecap="round" />
        <ellipse cx="14" cy="21" rx="2.6" ry="1.4" transform="rotate(-35 14 21)" fill={leafFill} />
        <ellipse cx="20" cy="14" rx="2.6" ry="1.4" transform="rotate(-15 20 14)" fill={leafFill} />
        <ellipse cx="28" cy="10" rx="2.6" ry="1.4" transform="rotate(12 28 10)" fill={leafFill} />
        <ellipse cx="35" cy="14.5" rx="2.4" ry="1.3" transform="rotate(20 35 14.5)" fill={leafFill} />
        <ellipse cx="40" cy="18.5" rx="2.4" ry="1.3" transform="rotate(30 40 18.5)" fill={leafFill} />

        {/* Family figures */}
        <circle cx="28.5" cy="26.5" r="3.6" fill={inkStroke} />
        <path d="M22.5 49 C22.2 38.5 25.5 33.8 30.5 34.5 C33.5 35 35.5 37.5 34.5 49 Z" fill={inkStroke} />
        <circle cx="38.5" cy="29" r="3.2" fill={maroonFill} />
        <path d="M32.5 49 C33.5 38.8 37.2 35.5 41.8 36.2 C44.5 36.8 45.8 40.5 44 49 Z" fill={maroonFill} />
        <circle cx="30" cy="40.5" r="2.1" fill={inkStroke} />
        <circle cx="36.5" cy="41.5" r="2" fill={maroonFill} />
        <path d="M11 51 Q32 47 53 51" stroke={inkStroke} strokeWidth="2.2" strokeLinecap="round" />
      </svg>

      {withWordmark && (
        <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
          <span
            style={{
              fontFamily: 'var(--font-heading)',
              fontWeight: 700,
              fontSize: '0.98rem',
              color: onDark ? '#FFFFFF' : 'var(--text-primary)',
              letterSpacing: '-0.01em',
            }}
          >
            વડસક પરિવાર
          </span>
          <span
            style={{
              fontSize: '0.64rem',
              fontWeight: 600,
              letterSpacing: '0.09em',
              textTransform: 'uppercase',
              color: goldStroke,
            }}
          >
            Together, Always
          </span>
        </div>
      )}
    </div>
  );
}
