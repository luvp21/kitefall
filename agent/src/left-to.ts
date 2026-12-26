/** What still has to happen before something is really off the user's mind. The agent and the board both use this file. */
export const LEFT_KINDS = ["send", "sign", "hand_in", "pay", "buy", "book", "call", "go", "watch", "rest", "other"] as const;
export type LeftKind = (typeof LEFT_KINDS)[number];

type Words = { /** Where there is room. */ long: string; short: string; hinglish: string };
const WORDS: Record<LeftKind, Words> = {
  send: { long: "Written, not sent yet", short: "Not sent yet", hinglish: "Likh diya, bheja nahi" },
  sign: { long: "Ready, not signed yet", short: "Not signed yet", hinglish: "Taiyaar hai, sign baaki" },
  hand_in: { long: "Ready, not handed in yet", short: "Not handed in", hinglish: "Taiyaar hai, jama karna baaki" },
  pay: { long: "Ready, not paid yet", short: "Not paid yet", hinglish: "Taiyaar hai, paise dene baaki" },
  buy: { long: "Picked, not bought yet", short: "Not bought yet", hinglish: "Chun liya, khareeda nahi" },
  book: { long: "Planned, not booked yet", short: "Not booked yet", hinglish: "Plan ho gaya, booking baaki" },
  call: { long: "Ready, not called yet", short: "Not called yet", hinglish: "Taiyaar hai, call baaki" },
  go: { long: "Ready, you still have to go", short: "Not gone yet", hinglish: "Taiyaar hai, jaana baaki" },
  watch: { long: "Ready, not watched yet", short: "Not watched yet", hinglish: "Taiyaar hai, dekhna baaki" },
  rest: { long: "Done, except one thing", short: "One thing left", hinglish: "Ho gaya, bas ek cheez baaki" },
  other: { long: "Your turn", short: "Your turn", hinglish: "Ab tumhari baari" },
};
type Finished = { status: string; stepDoneAt: number | null; result: { yourStep?: { kind?: LeftKind } | null } | null };

/** Done, except for one small thing only the user can do. */
export const isReady = ({ status, stepDoneAt, result }: Finished) => status === "done" && Boolean(result?.yourStep) && stepDoneAt === null;
/** Says what is ready and what isn't, so a letter nobody sent is never called done. */
export const readyWords = ({ result }: Pick<Finished, "result">): Words => WORDS[result?.yourStep?.kind ?? "other"];
export const readKind = (value: unknown): LeftKind | null => LEFT_KINDS.find((kind) => kind === value) ?? null;

/** The step in one line, with how long it takes. Nobody guessed that for what the user simply does themselves, so then it is 0 and not said. */
export const stepLine = (step: { text: string; minutes: number } | null | undefined, most = Infinity) =>
  (step ? `${step.text.length > most ? `${step.text.slice(0, most - 1).trimEnd()}…` : step.text}${step.minutes > 0 ? ` (${step.minutes} min)` : ""}` : "");
