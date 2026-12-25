const base = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const MicIcon = () => <svg {...base}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>;
export const StopIcon = () => <svg {...base}><rect x="7" y="7" width="10" height="10" rx="1" fill="currentColor" /></svg>;
export const SpeakerIcon = ({ isOn }: { isOn: boolean }) => (
  <svg {...base}><path d="M4 9v6h4l5 4V5L8 9H4z" />{isOn ? <path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" /> : <path d="m17 9 5 6M22 9l-5 6" />}</svg>
);
