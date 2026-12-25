# Why one agent leads, some help and one checks

Several agents on one job can make it better or much worse. This page says how Kitefall splits work up, what the research found, and
what we don't know yet.

## The short version

One agent leads each job and does all the writing and pressing. When several separate things must be found out, it sends two to
four helpers at once. When there is something to look at, another agent that didn't make it checks it against your own words.
Everything else stays with one agent.

## What others found, and what we did with it

| The finding | In Kitefall |
|---|---|
| Google compared 180 setups. A lead with helpers was **81% better** on work that can be split up. On work where each step needs the last one, every kind of team was **39 to 70% worse** than one agent ([Google Research](https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/), [paper](https://arxiv.org/abs/2512.08296)). | Helpers only search and read, side by side. A chain of steps stays with one agent. |
| In the same study, mistakes grew **17 times** when agents worked without a lead, and about 4 times with one. | Helpers never talk to each other or to you. Everything goes through the lead. |
| Anthropic's research system, a lead with helpers, did **90% better** than one agent on its own test. Each helper needs its own goal, limits and a set way to answer, and it used about 15 times the tokens of a chat ([Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)). | Every helper gets a goal and a list of what to bring back, and at most 9 steps and 75 seconds. |
| Agents **praise their own work**, even when it is mediocre. A separate, sceptical checker works better, with what "done" means agreed before the work starts ([Anthropic](https://www.anthropic.com/engineering/harness-design-long-running-apps)). | The plan says what must be true at the end. The checker didn't do the work and has to give proof for every point. |
| Several agents help most when **only one of them writes**, and a reviewer finds more when it starts without the writer's history ([Cognition](https://cognition.com/blog/multi-agents-working)). | Only the lead writes. The checker sees the request, the result and the files, and the sandbox gives it the folder to read only. |
| OpenAI's Symphony keeps each job as a **state that survives a restart**, lets jobs wait for others, and stops ones that are stuck ([OpenAI](https://openai.com/index/open-source-codex-orchestration-symphony/)). | Jobs wait for the ones they need. Cut-off work carries on. An agent repeating itself is told so, then has to finish. |

We also read how [Codex](https://github.com/openai/codex), [Magentic-UI](https://github.com/microsoft/magentic-ui),
[deepagents](https://github.com/langchain-ai/deepagents), [goose](https://github.com/block/goose),
[DeerFlow](https://github.com/bytedance/deer-flow) and [OpenClaw](https://github.com/openclaw/openclaw) handle helpers, loops and
interruptions. The code here is our own.

## The parts that are ours

- **A source has to have been seen.** Code, not a model, looks whether the page behind each fact really came up in that helper's reading.
  If it didn't, the lead is told the fact is not confirmed.
- **Carrying on is careful.** After a restart, a job starts again by itself only if it hadn't pressed or typed anything on a website, so
  nothing can be sent twice.
- **The checker can't hold you up.** It has 80 seconds. If it fails, you get the work without a tick instead of waiting.

## What we measured

The same requests, before and after, on one laptop. Each was run only once or twice, so read this as a sign and not as proof.

| Request | Before | After |
|---|---|---|
| Real spending from a messy bank file, as an Excel file with a chart | 108 s, right, stopped once to ask about deleting its own files | 50 s, right, checked, no questions |
| Four password managers on one page, with sources | 149 s, stopped twice to ask, and was longer than the one page asked for | 119 s and 135 s, one page both times, no questions |
| "What is 18% GST on 2,450 rupees?" | No answer, as it wasn't seen as a job | 1 to 2 s |

It isn't free. The password comparison used 340,000 to 550,000 tokens, most of them read again from the cache.

## What we don't know

- How often the checker misses something. It is the same model as the lead, so it can share its blind spots.
- Whether helpers are worth it for two small questions. We leave that choice to the lead.
