/** The kite: four panels of cloth. The logo adds its loose string. */
export function Mark({ size = 26, hasString = true }: { size?: number | string; hasString?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21.5 2.5 9.2 4.6 12.6 11.4Z" fill="#f0683d" /><path d="M21.5 2.5 19.4 14.8 12.6 11.4Z" fill="#d63f12" />
      <path d="M9.2 4.6 6.9 17.1 12.6 11.4Z" fill="#d63f12" /><path d="M19.4 14.8 6.9 17.1 12.6 11.4Z" fill="#a82e0b" />
      {hasString && <path d="M6.9 17.1C5.2 18.6 6.6 20 5 21.2 4 22 2.9 21.7 2.4 21" fill="none" stroke="#d63f12" strokeWidth="1.5" strokeLinecap="round" />}
    </svg>
  );
}
