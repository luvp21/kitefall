/** The kite: four panels of cloth and one loose string. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21.5 2.5 9.2 4.6 12.6 11.4Z" fill="#f0683d" />
      <path d="M21.5 2.5 19.4 14.8 12.6 11.4Z" fill="#d63f12" />
      <path d="M9.2 4.6 6.9 17.1 12.6 11.4Z" fill="#d63f12" />
      <path d="M19.4 14.8 6.9 17.1 12.6 11.4Z" fill="#a82e0b" />
      <path d="M6.9 17.1C5.2 18.6 6.6 20 5 21.2 4 22 2.900 21.700 2.400 21" fill="none" stroke="#15212e" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
export const Brand = ({ href = "/" }: { href?: string }) => <a className="brand" href={href}><Mark />Kitefall</a>;
