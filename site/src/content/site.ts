const host = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const SITE = {
  name: "Kitefall",
  url: host,
  repo: "https://github.com/luvp21/bada-bhai",
  title: "Kitefall: you put it off, it gets it done",
  headline: "You put it off. Kitefall gets it done",
  description: "Send Kitefall your everyday tasks, from your phone or your laptop. It does them in Chrome and your files, up to four jobs at once, and asks before anything final. For Ubuntu and macOS.",
} as const;
export const PAGES = [{ href: "/try", label: "Try it" }, { href: "/showcase", label: "Showcase" }, { href: "/install", label: "Install" }, { href: "/safety", label: "Safety" }] as const;
/** The message behind the showcase run, a little shorter than it was sent. */
export const NOTE = "Yaar kab se taal raha hoon. Internship ka form bhar do, naam Asha Verma, 2027 mein graduate, remote. 50 hazaar ke andar laptop compare karo. Passport renew ke documents dekh lo. Aur Mumbai se Goa ki sabse fast train kaunsi hai.";
