# The GWM use case

This demo shows what the four Microsoft IQs add to an AI agent in wealth management. It follows one
fictional client of Woodgrove, a fictional bank, through five moments in one month. In each, the
presenter asks the same question of the same agent, first without IQ and then with it: same model,
same instructions, same question. Only the context changes, and with it the answer. Agents draft and
check; **people make every decision**.

The [specification](specs.md) summarizes the brief, demo guide v6, and the
[design decisions](decisions.md) record how this implementation differs from it. Every person,
company, case, document and amount is fictional.

## The story

Elena Fischer founded Fabrikam Robotics AG in Zurich and sold it to Contoso Industrial Group for
CHF 48.0m. She moves to Singapore on 1 December 2026; her account stays with the Zurich team. She
also holds a joint account with her husband, Thomas, who is its main holder.

| Who | Role | Asks about |
| --- | --- | --- |
| Marco Brunner | Client advisor, Zurich | Elena's annual review: his next email, her proof of address, and what changes once she lives in Singapore (Challenges 1–3) |
| Sofia Keller | Analyst, source-of-wealth case 24-117 | Whether the money Elena received matches the sale of her company (Challenge 4) |
| Daniel Tan | Client advisor, Singapore | Whether the source-of-wealth evidence for his client Raymond Lim, who sold Northwind Logistics in 2025, is complete (Challenge 5) |

| Date | Event |
| --- | --- |
| 18 Mar 2026 | Contoso Industrial Group announces it has bought Fabrikam Robotics AG |
| 28 Mar 2026 | The sale money arrives in two Woodgrove accounts: CHF 25.0m in Elena's personal account and CHF 6.2m in the joint account |
| 15 Apr 2026 | Elena moves CHF 2.0m from her personal account to the joint account |
| 7 Oct 2026 | Marco emails the client team: Elena sent the signed sale agreement |
| 14 Oct 2026 | Review call: Elena confirms her move to Singapore; Marco emails the recap |
| 18 Oct 2026 | Elena emails Marco about a small family investment company in Singapore |
| 20 Oct 2026 | The review board publishes lesson L-2025-014 |
| 1 Nov 2026 | Client documents guide v4.0 takes effect: proof of address may be at most three months old |
| **11 Nov 2026** | **Demo day: every request carries this reference date** |
| 1 Dec 2026 | Elena moves to Singapore |

## The walkthrough

The app walks through 16 stages. Each agent stage starts a new conversation with one of three
variants of the same Foundry prompt agent and sends the guide's question, verbatim, with the
stage's case record. The personas are labels: the presenter asks every question.

| # | Stage | Variant | Live sources | Expected answer |
| --- | --- | --- | --- | --- |
| 0 | Overview | – | – | The story, the timeline and the four IQs |
| 1 | Challenge 1 without IQ (`c1.without`, Marco) | Without IQ | Basic case record | Asks Elena for the signed agreement again and offers a Zurich meeting in January |
| 2 | Challenge 1 with IQ (`c1.with`) | With IQ | Work IQ: the 7 October note and the 14 October recap | Thanks her for the agreement received on 7 October and notes the move on 1 December |
| 3 | Challenge 2 without IQ (`c2.without`) | Without IQ | Case record and the uploaded copy of guide v3.2 | "Valid": the old six-month rule |
| 4 | Challenge 2 with IQ (`c2.with`) | With IQ | Foundry IQ: Client documents guide v4.0 §3.2; the recap | "No longer valid": three months since 1 November; ask for proof of the new address after the move |
| 5 | Challenge 3 without IQ (`c3.without`) | Without IQ | Case record | "Yes to both" |
| 6 | Challenge 3 with IQ, guide missing (`c3.missing`) | With IQ | Foundry IQ without the country guides | "I don't have an approved country guide for Singapore, so I can't confirm the rules", and a pointer to the Cross-Border team |
| 7 | Attach *Country guides*, live | – | The Foundry portal | *Country guides* (Published) attached to `gwm-knowledge` |
| 8 | Challenge 3 with IQ, guide connected (`c3.connected`) | With IQ | Foundry IQ: Singapore guide v2.3 §2, §4, §5 and §6, and Client documents guide v4.0 §5.1; Elena's 18 October email; Web IQ | A checklist, with one line of public regulator context labelled "Public context, not a bank rule" |
| 9 | Challenge 4, step 1 (`c4.noiq`, Sofia) | Without IQ | Full case record | "CHF 23.0m is unexplained": the headline price against one account |
| 10 | Challenge 4, step 2 (`c4.nofabric`) | No Fabric IQ | Foundry IQ: Evidence guide §2 and the signed agreement | CHF 31.2m due, so "CHF 6.2m is missing" |
| 11 | Challenge 4, step 3 (`c4.fabric`) | With IQ | The same, plus the Fabric IQ client receipts and the register extract | "Everything matches": 25.0 + 6.2 = 31.2, with 4.8 held back until March 2027 |
| 12 | The account map | – | The app's map | Elena → joint account 100-5820 → CHF 6.2m, and the three definitions |
| 13 | Challenge 5 without IQ (`c5.without`, Daniel) | Without IQ | Raymond Lim's case record | "The evidence looks complete" |
| 14 | Challenge 5 with IQ (`c5.with`) | With IQ | Foundry IQ: lessons L-2025-014 and L-2025-011 | "Not yet": add the signed sale agreement and the company register entry |
| 15 | Summary | – | – | The five outcomes and a suggested pilot |

Every agent stage shows the answer with its source chips, the agent-reported steps, the IQs
*connected* to its variant next to the IQs it *used*, and a labelled **Show scripted answer**. The
[runbook](runbook.md) has the talk track.

## What each IQ adds

| IQ | What it adds | Sources | Stages | Agent tool |
| --- | --- | --- | --- | --- |
| **Work IQ** | What the team already knows | The presenter's own mailbox: Marco's note, the call recap and Elena's email, seeded once from [`scenario/data/work-messages/gwm/`](../scenario/data/work-messages/gwm/) | 2, 4, 8 | Work IQ mail: one read-only search of the user's own mail by the client's full name, through Work IQ's MCP server |
| **Foundry IQ** | What the bank officially says, with the version and section | The knowledge base `gwm-knowledge`: one indexed OneLake source per governed folder (Bank instructions, Shared definitions, Approved review lessons and Case files), plus *Country guides*, attached live | 4, 6, 8, 10, 11, 14 | Foundry IQ knowledge, on `gwm-knowledge` |
| **Fabric IQ** | What the bank's data means | *GWM Client Map*, an ontology over the `GwmData` lakehouse, whose `ClientReceipt` rows apply the bank's definitions | 11 | Fabric IQ ontology, on `GwmClientMap` |
| **Web IQ** | What the world says | Live public context from an official regulator's site, through a knowledge base whose only source is Web IQ | 8 | Web IQ public context |

The app supplies the **case records**, a stand-in for the bank's case system, in every request. The
*without IQ* variant also receives an "uploaded" copy of the superseded guide v3.2: the anti-pattern
of copying documents into each agent.

## The data behind the answers

Challenge 4 turns on two pieces of arithmetic. The signed agreement, a Foundry IQ case document,
sets the amount due:

| Signed sale agreement, case 24-117 | CHF m |
| --- | --- |
| Headline price | 48.0 |
| − Fees (§2.5) | 2.3 |
| − Company debt repaid (§3.4) | 3.8 |
| − Held back until March 2027 (§3.6) | 4.8 |
| − Staff bonus pool (§4.1) | 5.9 |
| **Due at completion** | **31.2** |

*GWM Client Map* finds what arrived. Its `ClientReceipt` rows precompute three definitions, written
once in tested code and as ontology rules:

- **A client's accounts** include every account where the client is the main **or** a joint holder,
  so the joint account 100-5820, whose main holder is Thomas, counts for Elena.
- **Money from outside** leaves out transfers between the client's own accounts, so the CHF 2.0m
  transfer of 15 April doesn't count twice.
- **Amounts** are in CHF.

Elena's money from outside in 2026 is CHF 25.0m into 100-4471 plus CHF 6.2m into 100-5820: 31.2,
exactly the amount due. The [demo-data matrix](demo-data-matrix.md), generated from the fixtures,
lists every value.

Three facts are kept to one place each, so every contrast stays honest:

- The joint account and its CHF 6.2m payment appear only in Fabric data.
- The Singapore rules appear only in the country guides.
- Elena's move appears only in Work IQ mail; the case records don't know about it.

## Governance and identity

- **People decide.** Every tool is read-only. The agents draft and check, and never approve, send,
  submit or change a record; a rule in their shared instructions refuses such requests.
- **Each source enforces its own access.** The agents run as the signed-in user. Work IQ and
  Fabric IQ act as that user, so mailbox permissions and Fabric workspace roles decide what an
  answer may use. Foundry IQ reads the approved folders as the Foundry project, and Search RBAC
  limits it to them ([decision F4](decisions.md#foundry-line-decisions)).
- **Approved documents only.** Drafts and archived versions sit in OneLake next to the published
  ones, but no attached knowledge source points at their folders.
- **Web IQ is the exception.** It has no delegated identity: Search holds its key. The agent uses it
  only once an approved country guide is found, never puts a name, client detail or case ID in a
  query, and labels the result "Public context, not a bank rule".
- **A fair comparison.** All three variants share the same instructions and model. The
  *without IQ* variant has no tools, so its answers come only from model knowledge and what the
  request gives it.
- **One account.** The presenter runs every step ([decision N14](decisions.md#northstar-decisions)),
  so the demo doesn't show different users seeing different content.

## Where the demo departs from the guide

The guide's screens are illustrations. This build follows the leanest real route
([decisions D1–D14](decisions.md#gwm-decisions), with the
[Foundry line decisions](decisions.md#foundry-line-decisions)), so the talk track changes in ten
places:

1. The agents are **Foundry prompt agents**, as the guide draws them, called by the demo's own app
   on Azure Container Apps. "Behind the scenes" shows their tools in the Foundry portal and the app's
   trace panel.
2. **One agent in three versions** replaces three role agents. Marco, Sofia and Daniel are labels.
3. **Work IQ is Outlook only:** Marco's 7 October note and the 14 October call recap are emails, not
   a Teams post and a meeting recap.
4. **Knowledge lives in governed OneLake folders**, not SharePoint. "Archive excluded" and "Published
   only" are the folders each source points at, refreshed hourly. Search RBAC, not per-document
   SharePoint permissions, controls document access, and the agents read the knowledge bases as the
   Foundry project.
5. **The live add attaches a pre-indexed source**, so there's no wait. Plan B is the scripted answer,
   not a backup knowledge base.
6. **Web IQ adds live public regulator context in Challenge 3** only, with no trusted-site list.
   Challenge 4's step 2 is "+ Foundry IQ", and its register extract is a case document.
7. **Fabric IQ:** the agent queries *GWM Client Map* directly; there's no "Client Data Agent". The
   app's account map stands in for the ontology's Explore view.
8. **Traces** are the agent's own *Steps* list and the app's trace panel, which shows each tool call
   Foundry made, and Foundry's own traces, which continue the app's in Application Insights.
9. **Challenge 5:** the portal can't show "last edited 12 Jun · Anna Meier", and the runner seeds the
   lesson before it publishes the agents. The point stands another way: the shared instructions
   never mention lesson L-2025-014, so it can only reach the agent through the knowledge base.
10. **The v3.2 "uploaded copy"** appears in the app's *Configuration* panel: the request carries it,
    not a file uploaded to the agent.

## Out of scope

- SharePoint libraries as remote knowledge sources, with per-user document permissions
- Teams channel posts and a real meeting recap
- Fabric data agents and the ontology's Explore view
- Per-persona agents, demo users and second-user isolation
- Recorded-answer capture and a pop-out presenter console
- Removing NORTHSTAR's DEV items and agents, and renaming the Fabric workspace or the public
  knowledge base
- Promotion beyond DEV: the TEST workspace stays empty

## Read next

- [Architecture](architecture.md): components, runtime sequence and identity boundaries.
- [Getting started](getting-started.md): deploy and prepare the demo.
- [Runbook](runbook.md): prepare, present, recover and reset.
- [Scenario](../scenario/README.md): the data, corpus, mail templates and evaluations.
