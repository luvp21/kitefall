/** The kite: four panels of cloth. It is drawn the same wherever it flies. */
export const MarkCloth = () => (
  <>
    <path d="M21.5 2.5 9.2 4.6 12.6 11.4Z" fill="var(--mark-1)" />
    <path d="M21.5 2.5 19.4 14.8 12.6 11.4Z" fill="var(--mark-2)" />
    <path d="M9.2 4.6 6.9 17.1 12.6 11.4Z" fill="var(--mark-2)" />
    <path d="M19.4 14.8 6.9 17.1 12.6 11.4Z" fill="var(--mark-3)" />
  </>
);
/** The kite and one loose string. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <MarkCloth />
      <path d="M6.9 17.1C5.2 18.6 6.6 20 5 21.2 4 22 2.900 21.700 2.400 21" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
export const Brand = ({ href = "/" }: { href?: string }) => <a className="brand" href={href}><Mark />Kitefall</a>;
