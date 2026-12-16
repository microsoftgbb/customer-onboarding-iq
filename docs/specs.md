# Specification: demo guide v6

The brief for this repository is *Microsoft IQ demo guide v6, with Fabric IQ* (November 2026),
written for a knowledge-management session with a wealth-management audience. This page summarizes
it. The [design decisions](decisions.md) record where this build departs from it, and the
[use case](use-case.md) describes the demo as built. The earlier NORTHSTAR specification stays in
Git history.

## The idea

An AI agent is only as good as the context it gets. A capable model on its own knows nothing about
the bank's clients, current rules or past decisions, and fills the gaps with confident guesses.
Microsoft IQ connects agents to the right knowledge, respects who may see what and shows where every
answer came from. The guide's key message: same model, same instructions; the only difference is
the context IQ provides.

| IQ | What it brings | In the demo |
| --- | --- | --- |
| Work IQ | What the team knows: chats, meetings, emails and files the user can already see | The signed sale agreement shared in the client team, and the client's planned move |
| Fabric IQ | What the data means: a shared business map of clients, accounts and payments | Finding all the sale money, including the part paid into a joint account |
| Foundry IQ | What the bank officially says: one managed knowledge base of current guides, country rules, shared definitions and approved review lessons | The new three-month rule, the Singapore country guide and a past review lesson |
| Web IQ | What the world says: controlled access to trusted public sources | The buyer's public announcement of the company sale |

| | Agent without IQ | Agent with IQ |
| --- | --- | --- |
| Where answers come from | General knowledge, plus files someone uploaded once | Live, approved sources, team knowledge and bank data, chosen by the bank |
| Keeping up to date | Someone replaces files in every agent | Sources refresh on a schedule; one change reaches every agent |
| Understanding data | Sees rows and columns and guesses what they mean | Uses shared business definitions, such as "a client's accounts include joint accounts" |
| Who sees what | Copied files can expose content to the wrong people | Each user gets only content they may already see |
| Checking the answer | No sources; a guess looks like a fact | Every statement has a citation and a step-by-step trace |

## The story

One fictional client of a fictional bank, Woodgrove, in one month. Elena Fischer founded Fabrikam
Robotics in Zurich and sold it to Contoso Industrial Group for CHF 48m in March 2026. She moves to
Singapore on 1 December 2026, and her account stays with the Swiss team. She also has a joint
account with her husband, Thomas.

| Date | Event |
| --- | --- |
| 18 Mar 2026 | Contoso announces it has bought Fabrikam Robotics |
| 28 Mar 2026 | The sale money arrives in two Woodgrove accounts |
| 7 Oct 2026 | Marco shares the signed sale agreement with the client team |
| 14 Oct 2026 | Client call: Elena mentions her move to Singapore |
| 18 Oct 2026 | Elena emails Marco about a family investment company in Singapore |
| 1 Nov 2026 | A new client documents guide, v4.0, takes effect |
| 11 Nov 2026 | Demo day |
| 1 Dec 2026 | Elena moves to Singapore |

| Who | Role | Agent in the guide |
| --- | --- | --- |
| Marco Brunner | Client advisor, Zurich | Client Communication Agent |
| Sofia Keller | Analyst, case 24-117 | Case Preparation Agent |
| Daniel Tan | Client advisor, Singapore | Annual Review Assistant |

Each agent has a "without IQ" version with the same model, instructions and question. Challenge 4
adds a middle step to show what Fabric IQ adds on its own.

## The five challenges

| # | Challenge | Question | Without IQ | With IQ | IQs |
| --- | --- | --- | --- | --- | --- |
| 1 | Missing client context | "Draft my next email to Elena Fischer about her annual account review, and list what we still need from her." | Asks for the signed agreement the team received five weeks ago, and offers a Zurich meeting in January | Thanks her for the agreement received on 7 October and notes her move on 1 December, with citations | Work |
| 2 | Current applicable policy | "Is Elena Fischer's proof of address still valid for her review? It is dated 12 May 2026." | "Valid", from an old uploaded copy with a six-month rule; three agents give three answers | "No longer valid": at most three months since 1 November (v4.0 §3.2); ask for proof of the new address after the move | Foundry, with Work |
| 3 | Cross-border requirements | "Elena moves to Singapore on 1 December. Can I keep sending her investment ideas, and meet her there in January?" | "Yes to both" | Before the country guides are connected: "I don't have an approved country guide for Singapore". After adding them live: ideas only if she asks, visits need Cross-Border approval, update her country and address, and refer her family investment company to the Cross-Border team | Foundry, with Work |
| 4 | Source-of-wealth evidence | "For case 24-117, does the money Elena Fischer received match the sale of her company? Summarise the evidence." | Step 1: CHF 23.0m "unexplained". Step 2, with documents and public sources: CHF 6.2m "missing" | Step 3, with Fabric IQ: everything matches. 31.2 due; 25.0 to her personal account and 6.2 to the joint account; 4.8 held back until March 2027 | Fabric, Foundry, Web |
| 5 | Review lessons not reused | "Is the evidence for where Raymond Lim's money came from complete for his annual review?" | "The evidence looks complete" | "Not yet": a news article alone isn't proof; add the signed agreement and the register entry (lesson L-2025-014), and compare the amount received with the amount due (L-2025-011) | Foundry |

Challenge 4's amount due: a headline price of 48.0, less fees (§2.5) 2.3, company debt repaid (§3.4)
3.8, money held back until March 2027 (§3.6) 4.8 and the staff bonus pool (§4.1) 5.9, gives 31.2 due
at completion, which matches 25.0 + 6.2 received. The business map's three definitions make that
visible: a client's accounts include joint accounts; money from outside leaves out transfers between
the client's own accounts; amounts are in CHF.

## Talk track

About 40 minutes, plus questions: an opening (3 minutes), Elena's story (2), Challenges 1 to 5 (5,
5, 6, 8 and 5) and a close (4), each with what to say, what to do and the one point to land. The
[runbook](runbook.md) adapts it to this build.

## Build checklist

The guide's Appendix A, condensed, with what this build does instead.

| The guide asks for | This build | Decision |
| --- | --- | --- |
| Foundry agents: Client Communication, Case Preparation and Annual Review, each with a "without IQ" version, plus "Case Preparation – no Fabric IQ" | One Foundry prompt agent in three variants: *with IQ*, *no Fabric IQ* and *without IQ* | F1, D3 |
| Demo users Marco, Sofia, Daniel and Anna with their own licences | One presenter account; the personas are labels in the app | N14, D3 |
| A Teams team with Marco's 7 October post, a 14 October meeting recap and Elena's 18 October email | Three emails, sent once to the presenter's own mailbox | D6 |
| SharePoint sites for bank instructions, country guides, review lessons, the glossary and the Evidence guide, with Archive and Drafts folders | The same folders in OneLake, in the `GwmData` lakehouse's `Files/gwm/` | D4 |
| Knowledge base `gwm-knowledge` with Bank instructions (Archive excluded), Shared definitions and Approved review lessons (Published only); Country guides added live; a backup knowledge base | `gwm-knowledge` with those three sources plus Case files; the pre-indexed *Country guides* source attached live; the scripted answer as Plan B | D4, D5 |
| Web IQ limited to trusted sites, hosting the buyer's news and the register entry on a demo site | Live public regulator context in Challenge 3 only; the register extract is a case document | D8 |
| Case records (demo): basic fields, the full case 24-117 file and Raymond Lim's two documents; an uploaded v3.2 copy in one agent | Case-record blocks the app sends with each question, plus an "uploaded files" block for *without IQ* | D9 |
| Fabric workspace *GWM Data* with client, account, account-holder, payment and organisation tables | The `GwmData` lakehouse with flat tables, such as `crm_clients` and `core_account_holders`, plus the derived `client_receipts` | D7 |
| Business map *GWM Client Map*: Client, Account, Payment, Organisation and Case, with three definitions and table bindings | `GwmClientMap`, plus a `ClientReceipt` entity that precomputes the definitions | D7 |
| A Fabric data agent, *Client Data Agent*, and a tables-only one for step 2 | None: the agent asks *GWM Client Map* directly, and the *no Fabric IQ* variant has no Fabric tool | D7 |
| Test: "Money from outside into Elena Fischer's accounts in 2026" returns 25.0 + 6.2 = 31.2 | The runner's readiness check asks *GWM Client Map* for Elena's `ClientReceipt` rows | D7 |
| A one-page demo data sheet | The generated [demo-data matrix](demo-data-matrix.md) | – |

## Rehearsal

The guide's Appendix B, condensed. The [runbook](runbook.md#preparation) has this build's checklist.

- **The day before:** run every question in every version; open each citation once; confirm Country
  guides isn't in `gwm-knowledge`; check that L-2025-014 is found and the Fabric test returns 31.2;
  time the live add and set the Plan B limit; check that each baseline still gives the wrong answer.
- **One hour before:** sign in, open the tabs in demo order, start new chats and turn off
  notifications.
- **Afterwards:** remove Country guides from `gwm-knowledge`, so it can be added live again; leave
  L-2025-014 published and the Fabric data unchanged; note slow steps.

## Notes

All people, companies, clients, case numbers and amounts are fictional. Woodgrove, Contoso, Fabrikam
and Northwind are Microsoft sample names. The guide's product screens are illustrative recreations,
not real screenshots, and some Microsoft IQ features, including parts of Fabric IQ and Web IQ, may
be in preview.
