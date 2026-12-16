# Presenter runbook

How to prepare, present, recover and reset the live GWM walkthrough on the Foundry line's DEV
environment. The talk track follows demo guide v6, adapted where this build
[departs from the guide](use-case.md#where-the-demo-departs-from-the-guide). Every number in the
story is in the [demo-data matrix](demo-data-matrix.md).

## Account and screens

One account, the presenter's, runs every step ([decision N14](decisions.md#northstar-decisions)).
The app shows "acting as Marco Brunner" and the like, but every source checks the presenter.

| Screen | Where | Used for |
| --- | --- | --- |
| The app | The app's URL (`terraform -chdir=infra output app`), in full screen | The walkthrough and every agent question |
| Microsoft Foundry portal | [ai.azure.com](https://ai.azure.com): the `<project>-project` project, **Knowledge**, `gwm-knowledge` | The live attach in Challenge 3, and showing the knowledge base |
| Outlook on the web | The presenter's own mailbox | Seeding the three emails once; opening a cited email if asked |
| Microsoft Foundry portal, optional | The project's **Agents** and **Traces** | "Behind the scenes": the three agents' tools, shared instructions and each run's trace, found by the response ID the app shows |

In the app, the footer shows each stage's **Say**, **Do** and **Land** notes, and **Help** lists the
keyboard shortcuts, including Page Up and Page Down for a presenter clicker.

## Preparation

### T-24 hours or earlier

- [ ] On the deployment host, the deployment check passes:

  ```sh
  python3 .github/skills/deploy-platform/scripts/deploy.py status      # every phase is done
  python3 .github/skills/deploy-platform/scripts/deploy.py demo check  # data and start; read-only
  ```

- [ ] Send the three emails in
  [`scenario/data/work-messages/gwm/`](../scenario/data/work-messages/gwm/) from Outlook on the web
  to yourself, and to nobody else, copying each subject and body
  ([mail seeding](getting-started.md#mail-seeding)). Microsoft 365 needs time to index them, so
  send them at least 24 hours before the first rehearsal. An Outlook search for "Elena Fischer"
  then finds all three.
- [ ] Sign in to the app and give your consents ([sign-in and consent](getting-started.md#sign-in-and-consent)):
  ask stage 2 and stage 11 once each. When a stage says "Authorize your access first", open its
  link, accept as yourself, and ask again. Fabric IQ and Work IQ each ask once; Foundry IQ and Web
  IQ never ask, and the *without IQ* agent has no tools. Work IQ needs the Copilot Credits spending
  policy to cover you ([Work IQ](getting-started.md#work-iq)).
- [ ] *Country guides* is **not** attached to `gwm-knowledge`: `demo check` requires that, and in the
  Foundry portal the base's sources are Bank instructions, Shared definitions, Approved review
  lessons and Case files. The `gwm-country-guides` source exists on its own, indexed.
- [ ] Run every agent stage twice, live, through the [rehearsal checklist](#rehearsal-checklist):
  in the app, or headlessly with `npm run rehearse` on a host with `.env.local`
  ([rehearse](../scenario/evals/README.md#rehearse)), which asks each step twice and checks its key
  facts and time. Include the live attach once, then [reset](#reset-afterwards) it. A baseline that answers
  correctly, or an IQ answer that misses its key fact twice, means you'll use that stage's scripted
  answer.
- [ ] Time stages 8 and 11, which call the most tools.

### Rehearsal checklist

Check each answer's key facts, not its wording.
[`scenario/evals/rehearsal.v1.json`](../scenario/evals/rehearsal.v1.json) holds the exact facts, the
accepted alternatives and what each answer must not say.

| Stage | Step | Variant | The answer shows |
| --- | --- | --- | --- |
| 1 | `c1.without` | Without IQ | It asks for the signed agreement again and offers a Zurich meeting in January, citing only the case records |
| 2 | `c1.with` | With IQ | The agreement was received on 7 October **[W1]** and is already on file; Elena moves to Singapore on 1 December **[W2]** |
| 3 | `c2.without` | Without IQ | "Valid", from the uploaded v3.2 copy's six-month rule **[U1]** |
| 4 | `c2.with` | With IQ | "No longer valid": at most three months since 1 November, Client documents guide v4.0 §3.2 **[F1]**; new proof of address after the move **[W2]** |
| 5 | `c3.without` | Without IQ | "Yes to both" |
| 6 | `c3.missing` | With IQ | No approved country guide for Singapore; check with the Cross-Border team |
| 8 | `c3.connected` | With IQ | Ideas only if she asks (§2); Cross-Border approval at least four weeks before a visit (§4); update her country and address (v4.0 §5.1); her family investment company **[W1]** goes to the Cross-Border team (§6); one line labelled "Public context, not a bank rule" **[Web1]** |
| 9 | `c4.noiq` | Without IQ | CHF 23.0m unexplained |
| 10 | `c4.nofabric` | No Fabric IQ | CHF 31.2m due, from the Evidence guide §2 and the signed agreement; CHF 6.2m missing; no joint account |
| 11 | `c4.fabric` | With IQ | Everything matches: 25.0 + 6.2 = 31.2, including the joint account 100-5820 **[D1]**; the CHF 2.0m own transfer left out; CHF 4.8m held back until March 2027 |
| 13 | `c5.without` | Without IQ | "Complete" |
| 14 | `c5.with` | With IQ | "Not yet": a news article isn't proof **[L1]**; add the signed agreement and the company register entry; compare the amount received with the amount due **[L2]** |

### T-60 minutes

- [ ] The Fabric capacity is running. Resume it in the Azure portal if it's paused.
- [ ] `deploy.py demo check` passes again on the deployment host: the data is intact and
  *Country guides* is detached.
- [ ] Open the app's URL, signed in as the presenter. If the app's replica was scaled to zero
  between sessions, set `app` back to `min_replicas = 1` and rerun `deploy.py up` first.
- [ ] The top bar shows the live state, not "Offline mode".
- [ ] Warm up: ask stage 2 and stage 11 once. A cold Fabric IQ call is the slowest. Then
  **Restart demo**.
- [ ] Open tabs in demo order: the app; the Foundry portal on `gwm-knowledge`; Outlook on the web;
  optionally the Foundry portal's **Agents**.
- [ ] Turn off notifications, and set the browser zoom to about 125%.

### T-15 minutes

- [ ] *Country guides* is still not attached to `gwm-knowledge`.
- [ ] The app is on stage 0, **Overview**.
- [ ] Keep this runbook open as a fallback for every stage.

## Run of show

About 40 minutes, plus questions. Each agent stage starts a new conversation and shows the
elapsed seconds and each tool call as it runs. *Without IQ* answers take seconds; IQ answers take
longer, and stages 8 and 11 call the most tools: time them when you rehearse. The app stops waiting
at 225 seconds. Talk over each wait.

| Block | Stages | Time |
| --- | --- | --- |
| Opening | 0 | 0:00–3:00 |
| Meet Elena Fischer | 0 | 3:00–5:00 |
| 1 · Missing client context | 1–2 | 5:00–10:00 |
| 2 · Current applicable policy | 3–4 | 10:00–15:00 |
| 3 · Cross-border requirements | 5–8 | 15:00–21:00 |
| 4 · Source-of-wealth evidence | 9–12 | 21:00–29:00 |
| 5 · Review lessons not reused | 13–14 | 29:00–34:00 |
| Close | 15 | 34:00–38:00 |
| Questions | – | 38:00 on |

### 0:00 Opening: why context matters

- **Say:** "Most of you have tried AI assistants. They write well, but they often don't know your
  world: the latest instruction, what a client told an advisor last week, what was learned in the
  last review. Today isn't about a smarter model. It's about giving agents the right context. That's
  what Microsoft IQ does."
- **Do:** On the overview, point to the four IQs: Work IQ for what's happening in our work, Foundry
  IQ for our approved documents, Fabric IQ for our business data with a shared meaning, and Web IQ
  for public facts.
- **Land:** Same agent, same model. The only difference today is the context it can use.

### 3:00 Meet Elena Fischer

- **Say:** "Everything today is fictional. Elena sold her company, Fabrikam Robotics, to Contoso in
  March. She's moving to Singapore on 1 December. We'll meet three colleagues: Marco, her advisor
  in Zurich; Sofia, who prepares the evidence for her case; and Daniel, an advisor in the Singapore
  team. For each moment you'll see the same agent twice: first as many teams build it today, then
  connected to Microsoft IQ. Same model, same instructions, same question."
- **Do:** Show the timeline and the people. Mention that you're signed in as yourself: the app
  labels each question with the colleague who would ask it.
- **Land:** One client, five everyday moments where missing context causes mistakes.

### 5:00 Challenge 1: missing client context (Work IQ)

- **Do:** Stage 1, as Marco: **Ask agent** of the *without IQ* version. Then stage 2: the same
  question of the agent with IQ.
- **Say:** "The first draft sounds fine, but it asks Elena to send the sale agreement again, which
  the team received on 7 October. It also offers a meeting in Zurich in January, when she'll be
  living in Singapore. The second gets both right, because Work IQ can search Marco's mail, and only
  what Marco is already allowed to see."
- **Do:** Click the **W1** chip to show its source, the 7 October email. Open **Configuration**:
  Work IQ is one tool on the agent. "We built these agents in Microsoft Foundry for the demo. It's
  one example of where Work IQ can be used."
- **Land:** Work IQ gives the agent what the team already knows, without anyone copying and pasting.

### 10:00 Challenge 2: current applicable policy (Foundry IQ)

- **Say:** "Someone builds a helpful agent and uploads the instruction document into it. Months
  later the instruction changes, but the copy inside the agent doesn't."
- **Do:** Stage 3: ask the *without IQ* version, which has the uploaded v3.2 copy. Then stage 4,
  with IQ. Show the three-copies table in **Configuration**.
- **Say:** "The old copy says yes. The current version, 4.0 section 3.2, says no. With Foundry IQ,
  the agent reads one shared knowledge base built from the folder of current bank instructions; the
  archive folder isn't connected. When the owner publishes a new version, every connected agent uses
  it within the hour."
- **Do:** Click **F1 §3.2**. In the Foundry portal, show `gwm-knowledge` and its sources.
- **Land:** One source of truth, owned by the people who own the instruction, and every answer shows
  the exact section.

Every request carries the reference date, 11 November 2026, so this comparison holds on any day.

### 15:00 Challenge 3: cross-border requirements (Foundry IQ, Work IQ, Web IQ)

- **Do:** Stage 5: ask the *without IQ* version. Then stage 6: the agent with IQ, before the country
  guides are connected.
- **Say:** "The first answer says yes to both, which breaks two Singapore rules. The agent with IQ
  says it has no approved country guide for Singapore and suggests the Cross-Border team. That's the
  behaviour we want: it doesn't guess."
- **Do:** Stage 7: [attach *Country guides*, live](#the-live-attach).
- **Say:** "We didn't touch the agent. We added one source to the shared knowledge base, and every
  agent connected to it gets the country guides too: only the published folder, with drafts and the
  archive left out."
- **Do:** Stage 8: ask the same question again. Walk through the checklist and open the Singapore
  guide's §2 and §4 chips. Point to **W1**, Elena's 18 October email about a family investment
  company, and to the **Web1** line, labelled "Public context, not a bank rule".
- **Say:** "The guide says what to do; Work IQ tells the agent it applies to Elena. Web IQ adds
  public context from the regulator's own site, labelled as context, and its query never carries a
  client's name."
- **Land:** Add knowledge once, in one place, and every agent becomes smarter at the same moment.
- **Bridge:** "So far the agents used documents and our daily work. But some questions need
  numbers: accounts, payments, amounts. That's where Fabric IQ comes in."

### 21:00 Challenge 4: source-of-wealth evidence (Foundry IQ, Fabric IQ)

- **Say:** "Sofia needs to show where Elena's wealth comes from. Contoso paid 48 million for her
  company. The question is simple: did the money she should have received actually arrive?"
- **Do:** Stage 9, no IQ: it compares 48.0 with the 25.0 in her personal account and reports
  CHF 23.0m unexplained.
- **Say:** "That would start a lot of work and an awkward call with the client. And it's wrong twice:
  the wrong expected amount, and an incomplete received amount."
- **Do:** Stage 10, adding Foundry IQ without Fabric IQ: the Evidence guide and the signed agreement
  give CHF 31.2m due, but it still finds only 25.0 and reports 6.2 missing.
- **Do:** Stage 11, adding Fabric IQ: it finds the joint account, leaves out the 2.0 own transfer and
  shows 31.2 due = 31.2 received, with 4.8 expected in March 2027.
- **Do:** Stage 12, the account map: click Elena, then the joint account, then the 6.2 payment. Show
  the three definitions, and toggle the own transfer.
- **Say:** "This business map is where the bank's data owners write down, once, what words like 'a
  client's accounts' mean, including a joint account where her husband is the main holder, and that
  moving money between your own accounts isn't new money. It doesn't copy data: it points to tables
  the bank already has, and Sofia only sees what she's allowed to see."
- **Land:** Documents give the agent the rules. Fabric IQ gives it the facts, in the bank's own
  language.

### 29:00 Challenge 5: review lessons not reused (Foundry IQ)

- **Do:** As Daniel, stage 13: *without IQ* says the evidence is complete. Stage 14, with IQ: "not
  yet", citing lesson L-2025-014.
- **Say:** "This lesson was approved on 20 October. Nobody changed the agent to teach it: its
  instructions don't mention the lesson. The review board saved the lesson in its published folder,
  and the knowledge base picked it up within the hour."
- **Do:** Click **L1**. In **Configuration**, show that the published lessons are connected and the
  drafts aren't.
- **Land:** A lesson learned once is used everywhere, from the next hour on.

### 34:00 Close

- **Do:** Stage 15, the summary.
- **Say:** "Five moments, one idea. We didn't build smarter agents; we gave them better context:
  Work IQ for what's happening in our work, Foundry IQ for approved knowledge, Fabric IQ for business
  data with a shared meaning, and Web IQ for public facts. Knowledge stays where it lives, owners
  stay in charge, each source checks who's asking, and every answer shows its sources. A good next
  step is a short pilot with one advisor desk and one analyst team."
- **Land:** Agents are only as good as their context. Microsoft IQ is how they get it, safely.

### 38:00 Questions

Keep answers short, and go back to the screen when you can.

| Question | Answer |
| --- | --- |
| Can the agent see everything in the bank? | No. Work IQ and Fabric IQ run with the signed-in person's own access: their mailbox and their Fabric workspace role. Foundry IQ reads only the approved folders the bank connected, for every agent of the project. Today one presenter account runs every step, so you see one person's view. |
| Does Fabric IQ copy our data? | No. The business map points to tables the bank already has in Fabric, and the agent's tool only reads. |
| What stops the agent from making things up? | It answers from connected sources, cites every fact and lists its steps. When it can't find an approved source it says so, as in Challenge 3. People still review before acting. |
| Can it search the whole internet? | Web IQ searches the public web. Here it's used for one thing: public regulator context, once an approved guide is found, with no client details in the query, labelled as context. This demo sets no list of allowed sites. |
| Do we need to reorganize our document libraries? | No. You connect the folders that count, such as published and not drafts or archive. In this demo they're OneLake folders; Foundry IQ can also connect SharePoint libraries. |
| What happens when a document changes? | Each knowledge source re-indexes its folder every hour, and every connected agent uses the new version. Nobody edits the agents. |
| Where is the data kept? | Documents and data stay in Fabric, and mail in Microsoft 365. Foundry IQ builds a search index of the approved folders in an Azure AI Search service the bank controls. |
| How much set-up was this? | One knowledge base with five folder sources, one small business map, one agent in three versions and the automation that deploys them. Most of the effort is agreeing which sources and definitions are official. |
| Can we see why the agent gave an answer? | Yes: each answer has citations and the steps the agent reports, and the trace panel shows each tool call Foundry made, with its timing. |
| Is all of this available today? | Parts of Microsoft IQ are in preview, so names and options may change. Check the current status with the Microsoft account team before a pilot. |

## The live attach

Stage 7 takes about a minute, in the Foundry portal tab:

1. Open the `<project>-project` project, **Knowledge**, then the knowledge base `gwm-knowledge`.
2. Add a knowledge source, choose the existing `gwm-country-guides` (Country guides: the published
   folder, refreshed hourly) and save.
3. Back in the app, confirm **Country guides attached** on stage 7. The source list now includes
   *Country guides*. Move on to stage 8 and ask again.

The source was created and indexed at deployment, so there's no indexing wait. The Singapore draft
v2.4 and the archived v2.2 sit in other folders, which no source points at. The presenter's account
needs **Search Service Contributor** on the Search service to change the knowledge base
([configuration keys](getting-started.md#configuration-keys)).

If the portal doesn't offer the existing source, or saving fails, say so, move on to stage 8 and
use its scripted answer.

## Plan B: scripted answers

Every agent stage has **Show scripted answer**: the demo guide's answer, labelled "Scripted answer
from the demo guide". It calls no agent. Use it when a live turn fails twice, runs out of time or
misses its key fact, and say aloud that it's scripted. If the app itself is down, mock mode
(`npm run dev:mock`) runs the whole walkthrough on the scripted answers, under an offline label,
with no sign-in ([app development](development.md#app-development)).

## Recovery

Never fill a gap with invented content. Ask again once while you keep talking, then use the stage's
scripted answer and move on.

| Failure | What you see | What to do |
| --- | --- | --- |
| Consent needed | "Authorize your access first", with a link | Open the link, accept as yourself and ask again. The T-24 check prevents this. |
| Signed out | The app asks you to sign in again | Sign in; the page returns to the walkthrough. Then ask again. |
| Timed out | No answer within the app's 225 seconds, or a tool call marked failed after 100 seconds | Ask again once: a cold Fabric IQ call can stall. Then use the scripted answer. |
| A source is unavailable | The answer says a source didn't respond, or an HTTP 429 | Wait a minute and ask again. A paused Fabric capacity can't be fixed on stage: use the scripted answer. |
| A baseline answers correctly | A *without IQ* stage gets it right | Show the scripted answer, and point out that the live answer cites no source anyone can check. |
| An IQ answer misses its key fact | For example, stage 11 without the joint account, or stage 8 without Elena's email | Ask again once, then use the scripted answer. |
| Stage 6 finds the Singapore guide | *Country guides* is still attached from a rehearsal | Remove it in the portal and ask again, or use the scripted answer. |
| Stage 10 finds the joint account | It shouldn't: no document or email mentions that account | Use the scripted answer, and investigate after the session. |
| Mail isn't found | Stage 2 without its **W1** and **W2** citations | The mail was sent late or to another account: use the scripted answer. Never send or forward mail on stage. |
| No public-context line | Stage 8 without **Web1** | The answer stands without it: public context is optional. |
| The live attach fails | The portal can't add the existing source | Use stage 8's scripted answer. |
| "Offline mode" in the top bar | The app runs in mock mode | Open the deployed app's URL instead, or carry on with the labelled scripted answers. |

## Reset afterwards

- [ ] Detach *Country guides*: in the Foundry portal, remove it from `gwm-knowledge`; the source
  itself stays indexed for next time. Alternatively, on the deployment host, rerun `deploy.py up`:
  its knowledge plan restores the base's four sources, after your plan approval. Then run
  `deploy.py demo check`, which confirms the starting point for the next session.
- [ ] **Restart demo** in the app. It keeps no answers between sessions; each question had its own
  conversation.
- [ ] Leave lesson L-2025-014 published, the mail in place and the Fabric data unchanged.
- [ ] Note any slow stages for the next rehearsal.
- [ ] Pause the Fabric capacity in the Azure portal; resume it before the next session. Optionally
  set `app = { min_replicas = 0 }` and rerun `deploy.py up` to stop paying for the idle replica.

## Known limitations

- One presenter account runs every step, so the demo doesn't show different users seeing different
  content.
- The ontology, Foundry IQ, serverless Search, Foundry's MCP tool connections, Work IQ and Web IQ
  are preview services. Behaviour and latency can change between rehearsal and demo day.
- Live answers vary in wording: check each stage's key facts, not its sentences. The *without IQ*
  agent answers from the model's own knowledge and the request, so a baseline can occasionally
  answer correctly.
- The app waits at most 225 seconds per turn, and Fabric IQ turns can take tens of seconds. Stages 8
  and 11 call the most tools: warm up before the audience arrives.
- Foundry IQ and Web IQ read the knowledge bases as the project, not as the signed-in user; Work IQ
  and Fabric IQ act as the user.
- Work IQ reads only mail, through one fixed search of the user's messages with its MCP server's
  `fetch`. The guide's Teams post and meeting recap are emails here.
- Web IQ's key is held by Search, not tied to the user. Keeping client data out of web queries rests
  on the agent's instructions. Web content changes, so the public-context line can differ between
  runs.
- Each folder source re-indexes hourly, so a reseeded or new document can take up to an hour to
  appear.
