/** The app icon, option A "Receipt and total" (plan M6-8), drawn for the welcome screen. */
export function AppIcon({ size = 64 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="Statemint">
      <rect width="100" height="100" rx="22" fill="#14532D" />
      <path d="M28 14h44v66l-5.5 5-5.5-5-5.5 5-5.5-5-5.5 5-5.5-5-5.5 5-5.5-5z" fill="#FAFAF7" />
      <path
        d="M44 24h12 M44 28h12 M44 24c5 0 7 1.6 7 4s-2 4-7 4l8 7"
        stroke="#14532D"
        stroke-width="2.4"
        fill="none"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <path
        d="M36 46h20 M62 46h4 M36 53h16 M62 53h4"
        stroke="#A1A1AA"
        stroke-width="2.4"
        stroke-linecap="round"
      />
      <path d="M36 62h30 M36 66h30" stroke="#18181B" stroke-width="2" />
    </svg>
  );
}
