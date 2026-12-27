/** Three real jobs, filmed on 27 December 2026. What each one says is what happened in that run. */
export const FILMS = [
  {
    id: "bill", say: "Pay papa’s electricity bill",
    about: "A photo of a bill turns into a filled-in website. An orange circle marks the payment box, the person pays, and Kitefall answers with the receipt number.",
    does: "It reads the number off your photo, looks the bill up and gets the payment ready. That took 15 seconds.",
    stops: "The card, the code and the Pay button are yours. It circles the spot and waits.",
  },
  {
    id: "marks", say: "Enter these marks",
    about: "A handwritten register turns into 17 saved rows on a college website. One row is refused and left for the person.",
    does: "It reads the register, types one row and asks. Ten seconds after your second yes, the other 17 were typed.",
    stops: "The site refused 84 out of 70. It left that row for you and didn’t guess.",
  },
  {
    id: "tidy", say: "Clean up my Downloads",
    about: "34 files lie around in a folder. After a yes, 32 of them move into 9 named folders.",
    does: "It looks at every file, makes a plan and shows it to you. Then 32 files went into 9 folders.",
    stops: "Nothing is deleted, and two files it wasn’t sure about stayed put. “Put my Downloads back” undoes it all.",
  },
] as const;
export const FILMS_NOTE = "Real runs on an Ubuntu laptop, filmed on 27 December 2026. Faster parts are marked. Both websites are practice sites, and the bill, the marks and the files are made up. A script played the person. The chat and the pointer are redrawn from each run, and the Downloads folder from the list of what moved.";
