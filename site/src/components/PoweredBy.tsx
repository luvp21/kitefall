import css from "./PoweredBy.module.css";

/** Sarvam's own wordmark, unchanged. Its brand rules want it plain black on light, and never next to its symbol. */
export function PoweredBy() {
  return (
    <a className={css.badge} href="https://www.sarvam.ai">
      Powered by
      <img src="/brand/sarvam-wordmark.svg" alt="Sarvam AI" width={82} height={13} />
      <i aria-hidden="true" />
      <img className={css.flag} src="/brand/flag-india.svg" alt="from India" width={21} height={14} />
    </a>
  );
}
