/** Real jobs, filmed on 27 December 2026. What each one says is what happened in that run. */
export const FILMS = [
  {
    id: "tidy", say: "Clean up my Downloads",
    about: "34 files lie around in a folder. After a yes, 32 of them move into 9 named folders.",
    does: "It looks at every file, makes a plan and shows it to you. Then 32 files went into 9 folders.",
    stops: "Nothing is deleted, and two files it wasn’t sure about stayed put. “Put my Downloads back” undoes it all.",
  },
] as const;
export const FILMS_NOTE = "A real run on an Ubuntu laptop, filmed on 27 December 2026. Faster parts are marked, and the files are samples. A script gave the yes. The chat and the pointer are redrawn from the run, and the folder from the list of what moved.";
