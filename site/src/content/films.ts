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

/** The films on the showcase page, cut from recordings of real runs. `say` is the message, sometimes a little shorter than it was sent. */
export const CLIPS = [
  {
    name: "On real websites",
    clips: [
      { id: "train", say: "Book a train to Mumbai, AC 3 Tier", did: "It finds the train, fills in the passenger, says no to the insurance and is on the payment page after 1:34. Signing in, the CAPTCHA and paying are yours." },
      { id: "cart", say: "Put these in my Amazon cart", did: "All six things on a photo of a shopping list are in the cart after 2:31. Buying is up to you." },
      { id: "dentist", say: "Find a dentist in Kothrud and book Saturday morning", did: "It picks a clinic on the map, fills in its booking form for 10 o’clock, and asks before it agrees to any terms." },
      { id: "admission", say: "Find the M.Tech enquiry form of a university in Pune and fill it in", did: "It looks through several universities’ websites, finds the form and fills it in. It was told not to send it, so it didn’t." },
      { id: "internship", say: "Fill in this internship form and attach my resume", did: "It attaches the file, answers the questions and shows you what it filled in before anything is submitted." },
      { id: "plan", say: "Which Jio plan is the cheapest for 2 GB a day?", did: "It opens one kind of plan after the other on Jio’s website. The answer that day: ₹349 for 28 days." },
    ],
  },
  {
    name: "With your files",
    clips: [
      { id: "form", say: "Fill in this form, and leave the signature", did: "It reads a photo of a paper form, asks for the address it doesn’t know, and writes the answers on the lines. You sign." },
      { id: "register", say: "Type this register into a sheet", did: "All 18 rows of a class register, from a photo to a spreadsheet in 39 seconds." },
      { id: "report", say: "Turn these expenses into a short report with charts", did: "Two months of spending become a three-page Word report with four charts, in 1:59." },
      { id: "slides", say: "Make slides from this syllabus, one for each unit", did: "Seven slides in 1:04: a title, the four units, a chart of the marks and a recap." },
      { id: "lecture", say: "Make notes from this YouTube lecture", did: "Ten topics in order, each with a link to its moment in the video, and eight questions to test yourself. Done in 1:36." },
      { id: "tidy", say: "Clean up my Downloads", did: "After your yes, 32 files go into nine folders. Nothing is deleted, and you can put it all back." },
    ],
  },
] as const;
export type Clip = (typeof CLIPS)[number]["clips"][number];
