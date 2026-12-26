# Why one agent leads, some help and one checks

Several agents on one job can make it better or much worse. This page says how Kitefall splits work up, what the research found, and
what we don't know yet.

## The short version

One agent leads each job and does all the writing and pressing. When several separate things must be found out, it sends two to
four helpers at once. When there is something to look at, another agent that didn't make it checks it against your own words.
Everything else stays with one agent. What worked is kept for the next job like it.

## What others found, and what we did with it

| The finding | In Kitefall |
|---|---|
| Google compared 180 setups. A lead with helpers was **81% better** on work that can be split up. On work where each step needs the last one, every kind of team was **39 to 70% worse** than one agent ([Google Research](https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/), [paper](https://arxiv.org/abs/2512.08296)). | Helpers only search and read, side by side. A chain of steps stays with one agent. |
| In the same study, mistakes grew **17 times** when agents worked without a lead, and about 4 times with one. | Helpers never talk to each other or to you. Everything goes through the lead. |
| Anthropic's research system, a lead with helpers, did **90% better** than one agent on its own test. Each helper needs its own goal, limits and a set way to answer, and it used about 15 times the tokens of a chat ([Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)). | Every helper gets a goal and a list of what to bring back, and at most 9 steps and 75 seconds. |
| Agents **praise their own work**, even when it is mediocre. A separate, sceptical checker works better, with what "done" means agreed before the work starts ([Anthropic](https://www.anthropic.com/engineering/harness-design-long-running-apps)). | The plan says what must be true at the end. The checker didn't do the work and has to give proof for every point. |
| Several agents help most when **only one of them writes**, and a reviewer finds more when it starts without the writer's history ([Cognition](https://cognition.com/blog/multi-agents-working)). | Only the lead writes. The checker sees the request, the result and the files, and the sandbox gives it the folder to read only. |
| OpenAI's Symphony keeps each job as a **state that survives a restart**, lets jobs wait for others, and stops ones that are stuck ([OpenAI](https://openai.com/index/open-source-codex-orchestration-symphony/)). | Jobs wait for the ones they need. Cut-off work carries on. An agent repeating itself is told so, then has to finish. |
| Hermes Agent **writes a skill** when it works out something hard, and never turns a one-off request into a lasting preference ([Nous Research](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/user-guide/features/skills.md)). | A checked job becomes a skill with its script, in the open [Agent Skills](https://agentskills.io) format. |
| OpenClaw keeps preferences as **short orders**, and a changed one takes the place of the old one, so two never disagree ([OpenClaw](https://github.com/openclaw/openclaw/blob/main/docs/concepts/user-model.md)). | "Documents can be two pages now" replaces "keep documents to one page". |

We also read how [Codex](https://github.com/openai/codex), [Magentic-UI](https://github.com/microsoft/magentic-ui),
[deepagents](https://github.com/langchain-ai/deepagents), [goose](https://github.com/block/goose),
and [DeerFlow](https://github.com/bytedance/deer-flow) handle helpers, loops and interruptions. The code here is our own.

## The parts that are ours

- **A source has to have been seen.** Code, not a model, looks whether the page behind each fact really came up in that helper's reading.
  If it didn't, the lead is told the fact is not confirmed.
- **Only you can teach it your habits.** They are read from your own messages, and code checks that the words are really in there. No
  website, file or other agent has a way in. A correction of one job becomes a habit only after you press "Always".
- **It learns only from work that was checked.** A job has to pass the second agent, and must not have touched a website. That keeps
  mistakes, and orders hidden in a page, from being repeated later.
- **You can see and undo all of it**, on the You page.
- **Carrying on is careful.** After a restart, a job starts again by itself only if it hadn't pressed or typed anything on a website, so
  nothing can be sent twice.
- **The checker can't hold you up.** It has 80 seconds. If it fails, you get the work without a tick instead of waiting.
- **A form is read back, not looked up.** Before you hear that a form is filled in, Kitefall reads the page again and compares each
  text and choice with what it put there. The second agent isn't asked, as it would open the form anew and find it empty.
- **Your yes can be in your own words.** "Theek hai bhej do" or "ஆமா அனுப்பு" counts on the phone. Sarvam Prism gives a probability, and
  below 75% nothing is pressed. A yes with a change in it is not a yes.
- **A second model stands by.** If the work model fails, or says nothing for 12 seconds, a backup takes over in the middle of the job and
  the first one gets another try a minute later. The backup had to pass ten chores. One faster candidate didn't: it obeyed an order
  hidden in an email.
- **It says what it presses.** The model gives the name of a button as well as its number. If the two don't fit, nothing is pressed.

## What we measured

The same requests, before and after, on one laptop. Each was run only once or twice, so read this as a sign and not as proof.

| Request | Before | After |
|---|---|---|
| Real spending from a messy bank file, as an Excel file with a chart | 108 s, right, stopped once to ask about deleting its own files | 50 s, right, checked, no questions |
| Four password managers on one page, with sources | 149 s, stopped twice to ask, and was longer than the one page asked for | 119 s and 135 s, one page both times, no questions |
| "What is 18% GST on 2,450 rupees?" | No answer, as it wasn't seen as a job | 1 to 2 s |

Then the next month's bank file, three times with what it had learned from the first one and three times without. All six had the right
total and passed the check.

| | Time | Tokens |
|---|---|---|
| With what it learned | 67, 83 and 86 s | 231,000 to 354,000 |
| Without | 67, 118 and 147 s | 236,000 to 631,000 |

So it is steadier and usually faster, but one run without it was just as quick. Both sides still had the first month's files in the folder.

It isn't free. The password comparison used 340,000 to 550,000 tokens, most of them read again from the cache.

## What we don't know

- How often the checker misses something. It is the same model as the lead, so it can share its blind spots.
- How much learning helps after many jobs. We have tried it on two kinds of work.
- Whether helpers are worth it for two small questions. We leave that choice to the lead.
