export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="SQX">
      <rect width="32" height="32" rx="7" fill="#D9A441" />
      <text x="16" y="20.5" textAnchor="middle" fontFamily="IBM Plex Sans, Segoe UI, sans-serif" fontSize="11.5" fontWeight="700" fill="#161006" letterSpacing="-0.3">
        SQX
      </text>
    </svg>
  );
}
