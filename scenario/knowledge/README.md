> Fictional Woodgrove content for a demonstration; nothing here is legal advice or any real bank's policy.

# GWM knowledge corpus

The governed documents that Foundry IQ indexes for the Woodgrove Global Wealth Management (GWM)
demo. Every person, company, document and rule is fictional. Each folder under `gwm/` stands for a
governed library folder: the owner publishes by putting the approved version in the right folder,
and a knowledge source indexes whole folders, never single documents.

## Folders and knowledge sources

SeedGwm writes each document to the GwmData lakehouse at the same path under `Files/`:
`gwm/bank-instructions/current/CDG_v4.0.md` becomes
`Files/gwm/bank-instructions/current/CDG_v4.0.md`. Terraform's `knowledge_folders` variable in
[`infra/variables.tf`](../../infra/variables.tf) turns a folder into an `indexedOneLake` knowledge
source, `gwm-<key>`, whose `targetPath` is the folder relative to `Files/`, refreshed hourly. Only
attached sources are part of the `gwm-knowledge` knowledge base that the agents query.

| Folder | Documents | Knowledge source | In `gwm-knowledge` |
| --- | --- | --- | --- |
| `gwm/bank-instructions/current` | `CDG` 4.0 Client documents guide · `AOG` 2.7 Account opening guide · `CCG` 5.1 Client communication guide | `gwm-bank-instructions` (Bank instructions) | Attached |
| `gwm/bank-instructions/archive` | `CDG` 3.2, replaced by 4.0 on 1 November 2026 | None | Never indexed |
| `gwm/shared-definitions` | `GLOSSARY` 1.4 Glossary · `EVG` 2.0 Evidence guide | `gwm-shared-definitions` (Shared definitions) | Attached |
| `gwm/review-lessons/published` | `L-2025-014` · `L-2025-011` · `L-2025-006` | `gwm-review-lessons` (Approved review lessons) | Attached |
| `gwm/review-lessons/drafts` | `L-2026-D01` to `L-2026-D04`, version 0.1 | None | Never indexed |
| `gwm/case-files/24-117` | `SPA-24-117` signed sale agreement · `REG-FABRIKAM` commercial register extract | `gwm-case-files` (Case files, over all of `gwm/case-files`) | Attached |
| `gwm/country-guides/published` | `CG-SG` 2.3 · `CG-HK` 3.0 · `CG-UK` 4.1 | `gwm-country-guides` (Country guides) | **Not attached**: created and indexed in advance; the presenter attaches it live in the Foundry portal in Challenge 3 |
| `gwm/country-guides/drafts` | `CG-SG` 2.4, a draft under review | None | Never indexed |
| `gwm/country-guides/archive` | `CG-SG` 2.2, superseded by 2.3 | None | Never indexed |

Archive and draft folders are never sources. They exist so that the demo can show what stays out: an
agent with the knowledge base can't find the six-month rule of `CDG` 3.2 or an unapproved lesson.

## Document format

Each document is `gwm/<folder>/<doc_id>_v<version>.md`: Markdown with front matter of simple
`key: value` lines, in this order.

| Key | Meaning |
| --- | --- |
| `doc_id` | The stable document ID, such as `CDG` or `L-2025-014` |
| `version` | The version as a quoted string, such as `"4.0"` |
| `title` | The title, repeated as the body's H1 |
| `library` | The library the document belongs to, such as `Bank instructions` |
| `folder` | Its folder under `gwm/`, such as `bank-instructions/current` |
| `status` | `published`, `archived` or `draft` |
| `effective_from` | The ISO date it applies from; for a draft, the proposed date |
| `effective_to` | The ISO date it stopped applying, or `null` while it applies |
| `owner` | The owning team or person |
| `citation` | How answers cite it, such as `Client documents guide v4.0` |

`gwm.knowledge.documents` in [`scenario/workflows/gwm/`](../workflows/) enforces the rules:

- `folder` equals the file's folder under `gwm/`;
- a folder ending in `/archive` holds only `archived` documents, one ending in `/drafts` only
  `draft` documents, and every other folder only `published` ones;
- `(doc_id, version)` is unique;
- the file name is `<doc_id>_v<version>.md`.

The body follows the same pattern in every document:

- the one-line notice "Fictional Woodgrove document for a demonstration; not legal advice or any
  real bank's policy.";
- an H1 equal to `title`, then an identity line starting `Document <doc_id>, version <version>`
  with the dates, owner and status, so every retrieved passage carries its identity;
- numbered section headings, such as `## §3.2 Proof of address`, so that answers cite sections,
  for example `[F1 §3.2]`;
- archived and draft documents say so in bold before their first section.

## Publishing

[`scenario/workflows/build_fabric_payloads.py`](../workflows/build_fabric_payloads.py) embeds the
documents under `gwm/` in the notebooks as `GWM_KNOWLEDGE`. After any change here, run it, then check
with `python3 -B scenario/workflows/build_fabric_payloads.py --check` and
`python3 -B -m unittest discover -s scenario/workflows/tests`.

SeedGwm publishes every document, archived and draft ones included, to `Files/gwm/...`. Publishing
is insert-only: a missing file is written, an identical file is left alone, and a file with different
bytes at the same path stops the run. VerifyGwm checks, read-only, that every document is present
and unchanged. So never edit a published document: publish a new version under a new file name.
Seeding never deletes, so retiring an old version from an indexed folder in the lakehouse is a
separate, approved step; until then its source keeps indexing it.

## Leak rules

The demo's comparisons only hold if each fact lives in exactly one place:

- **Accounts and payments live only in the Fabric data.** No document names an account number, an
  account a client holds with another person or an amount received. The signed agreement only says
  that the amount due at completion is "paid to the seller's nominated accounts", and the glossary
  doesn't define which accounts count as a client's: that definition belongs to the GWM Client Map.
- **Country rules live only in the country guides.** Bank instructions, definitions, lessons and case
  files stay country-neutral; the Client communication guide only says to check the approved
  country guide, or the Cross-Border team when there is none.
- **Client plans and life events, such as a change of country, live only in Work IQ mail.** No
  document mentions them, and the app's case records don't either.

## What never belongs here

- Anything under `gwm/` that isn't a corpus document: the payload builder treats every Markdown file
  there, other than a README, as a document, and a knowledge source indexes everything in its folder.
  Keep notes about the corpus in this README.
- Mail: the Work IQ templates live in
  [`scenario/data/work-messages/gwm/`](../data/work-messages/gwm/) and reach the presenter's
  mailbox only by hand.
- Fabric data and the app's case records:
  [`scenario/data/fixtures/gwm/`](../data/fixtures/gwm/) and
  [`scenario/data/case-records/gwm.json`](../data/case-records/gwm.json).
- Expected answers and evaluation cases: [`scenario/evals/`](../evals/).
- Real client data, real bank or customer names, exports, mirrored mailboxes and credentials.
