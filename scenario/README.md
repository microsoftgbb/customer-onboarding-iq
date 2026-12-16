# Woodgrove GWM scenario

> [!IMPORTANT]
> **Synthetic demo data.** Woodgrove is a fictional bank. Every person, company, account,
> payment, document, rule and event here is invented for the Microsoft IQ demonstration, and none
> of it is real policy, guidance or advice.

This folder holds the domain contract of the Woodgrove Global Wealth Management (GWM) demo: the
lakehouse table contract, the frozen story's fixtures, the case records the app sends, the
governed knowledge corpus, the Work IQ mail templates, the tested rules behind every number and
the rehearsal expectations. Fabric, the agents and the app consume these files; none of them
re-implement the rules. The [demo data sheet](../docs/demo-data-matrix.md) lists every canonical
value, generated from these sources.

| Path | Contents |
| --- | --- |
| [`data/contracts/gwm-tables.v1.json`](data/contracts/gwm-tables.v1.json) | `coiq.gwm-tables.v1`: the seven Delta tables of the `GwmData` lakehouse, six baseline and the derived `client_receipts`, with grain, key, typed columns, enumerations, references and row checks. Amounts are `decimal(18,2)`; `core_account_holders` has the composite key (`account_id`, `client_id`). The source for Spark schemas, fixture validation and the table checks of the *GWM Client Map* ontology. |
| [`data/fixtures/gwm/`](data/fixtures/gwm/) | One file per baseline table (`crm_clients`, `crm_cases`, `core_accounts`, `core_account_holders`, `payments_incoming`, `ref_organisations`) and the `sale_terms` catalog, sharing the as-of date 2026-11-11. |
| [`data/case-records/gwm.json`](data/case-records/gwm.json) | The case-record blocks the app sends with each question, in the shape of `CaseRecords` in [`app/src/live/types.ts`](../app/src/live/types.ts): `basic` (Marco's client profile), `full` (Sofia's case 24-117), `raymond` (Daniel's annual review), and `uploadedFiles`, the old v3.2 guide that only *without IQ* requests carry. |
| [`knowledge/gwm/`](knowledge/gwm/) | The governed corpus Foundry IQ indexes, one OneLake folder per knowledge source: Markdown documents with front matter, archived and draft versions included. |
| [`data/work-messages/gwm/`](data/work-messages/gwm/) | The three Work IQ mail templates the presenter sends to their own mailbox once, by hand. They're never published to the knowledge base. |
| [`workflows/gwm/`](workflows/gwm/) | Standard-library rules: the table contract, client receipts and the amount due, the corpus rules, and the lakehouse's derived tables with their read-back check. |
| [`workflows/build_fabric_payloads.py`](workflows/build_fabric_payloads.py) | Embeds the contract, fixtures, corpus and the `gwm` package in `SeedGwm` and `VerifyGwm` between `coiq:` markers, because notebooks cannot import repository modules. |
| [`workflows/render_matrix.py`](workflows/render_matrix.py) | Generates the [demo data sheet](../docs/demo-data-matrix.md) from the fixtures, the rules, the case records, the mail templates, the app's step registry and the corpus front matter. |
| [`workflows/tests/`](workflows/tests/) | Unit tests for all of the above, the leak rules, static checks of the [`workspace/`](../workspace/) items against the contract, and the notebooks' binding and publishing logic. |
| [`evals/`](evals/README.md) | The rehearsal expectations for the twelve agent steps, the runner's Fabric IQ readiness question and tests of the agent definitions. |

## The frozen story

The demo world is frozen on **11 November 2026**: the fixtures' `as_of_date`, and the `asof` the app
sends with every question, so every answer stays the same on every demo day.

- **Client and sale:** Elena Fischer (`CL-1001`) founded Fabrikam Robotics AG in Zurich and sold
  it to Contoso Industrial Group for a headline price of CHF 48.0m (announced 18 March 2026). She
  moves to Singapore on 1 December 2026, and her account stays with the Zurich team.
- **Accounts:** her personal account `100-4471`, where she is main holder, and the joint account
  `100-5820` with her husband Thomas Fischer (`CL-1002`), where Thomas is main holder and Elena
  joint holder. Both are CHF accounts booked in Zurich.
- **Payments:** on 28 March 2026 Contoso paid CHF 25.0m into `100-4471` (`PAY-0328-01`) and
  CHF 6.2m into `100-5820` (`PAY-0328-02`); on 15 April 2026 Elena moved CHF 2.0m from `100-4471`
  to `100-5820` (`PAY-0415-01`).
- **Sale terms** (the signed agreement in case 24-117): 48.0 less fees 2.3 (§2.5), company debt
  repaid 3.8 (§3.4), 4.8 held back until March 2027 (§3.6) and the staff bonus pool 5.9 (§4.1)
  leaves **CHF 31.2m due at completion**. Received from outside: 25.0 + 6.2 = **31.2**, so
  everything matches; the 2.0 own transfer isn't money from outside, and 4.8 is still to come.
- **People:** Marco Brunner (client advisor, Zurich); Sofia Keller (analyst, owner of case 24-117,
  opened 1 October 2026); Daniel Tan (client advisor, Singapore), preparing case 26-031, the annual
  review of Raymond Lim (`CL-2001`), who sold Northwind Logistics in 2025.
- **Documents:** Elena's proof of address is dated 12 May 2026. The Client documents guide v4.0,
  effective 1 November 2026, allows 3 months; v3.2, now archived, allowed 6. Lesson L-2025-014,
  published 20 October 2026, says a news article alone is not proof of a company sale.

## Rules computed in code, not prompts

| Module | Result |
| --- | --- |
| `contracts.py` | Validates the table contract and its rows, builds Spark schemas (`DECIMAL(18,2)` amounts), keys and Delta merge conditions (composite for `core_account_holders`), and converts rows to and from Spark. Rows in contract form hold dates as ISO strings, decimals as strings with two decimals and booleans as `bool`. |
| `receipts.py` | `client_receipts`: one row per payment into an account the client holds, applying the three definitions below. `amount_due`: the price less every deduction, CHF 31.2m. `money_from_outside`: what a client received from outside in a year, CHF 31.2m for Elena in 2026. |
| `knowledge.py` | `documents`: every corpus document with its `Files/gwm/...` path, validating the front matter; a corpus that breaks a rule is refused, never written. |
| `lakehouse.py` | `derive_tables`: the seven tables `SeedGwm` writes, validated against the contract. `check_read_back`: the problems `SeedGwm` and `VerifyGwm` find in what they read back, compared by key. |

The three definitions, which the ontology also states as rules (`ClientAccountsIncludeJointHolders`,
`MoneyFromOutsideExcludesOwnTransfers` and `AmountsInChf`):

1. A client's accounts are all accounts the client holds, as main or as joint holder.
2. A payment counts as money from outside unless it's an own transfer from another account the
   same client holds. The 2.0m transfer is Elena's own, but it counts for Thomas, who doesn't hold
   `100-4471`.
3. Amounts are in CHF, at the rate on the day the money arrived.

`SeedGwm` writes every table insert-only, adding missing keys and keeping existing rows, and writes
every corpus document to `Files/gwm/<folder>/<file>` insert-only, refusing changed bytes. It then
reads both back: `check_read_back` requires the rows that `derive_tables` computes, and each
document must match its reviewed text. A difference is reported, never repaired.

Every output is evidence for a person to review; nothing approves, sends, submits or changes a
record.

## The knowledge corpus

Each document lives at `knowledge/gwm/<folder>/<doc_id>_v<version>.md`, which is also its path
under `Files/` in the lakehouse. It starts with simple front matter, `key: value` lines only:

```yaml
---
doc_id: CDG
version: "4.0"
title: Client documents guide
library: Bank instructions
folder: bank-instructions/current
status: published            # published | archived | draft
effective_from: 2026-11-01
effective_to: null           # a date, or null
owner: Client Documentation team
citation: Client documents guide v4.0
---
```

`gwm.knowledge` enforces the rules: every key is present, and only the effective dates may be null;
`folder` is the file's folder; a folder ending in `/archive` holds only archived documents, one
ending in `/drafts` only drafts, and every other folder published ones; `(doc_id, version)` is
unique; and the file name is `<doc_id>_v<version>.md`. The body starts with the notice
"Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy."
and uses numbered section headings, such as `## §3.2 Proof of address`, so agents can cite
sections.

Every document is written to the lakehouse, but only some folders are knowledge sources, each
`indexedOneLake` with an hourly schedule:

| Folder under `Files/gwm/` | Knowledge source | In `gwm-knowledge` |
| --- | --- | --- |
| `bank-instructions/current` | `gwm-bank-instructions` | Yes |
| `shared-definitions` | `gwm-shared-definitions` | Yes |
| `review-lessons/published` | `gwm-review-lessons` | Yes |
| `case-files` | `gwm-case-files` | Yes |
| `country-guides/published` | `gwm-country-guides` | No: attached live in step 7 |
| `*/archive`, `*/drafts` | None | Never indexed |

## Leak rules

The contrasts between the agent variants are honest only if each fact lives in one place. The
tests check the corpus, the mail templates and the case records against these rules:

- **The joint account `100-5820` and the CHF 6.2m payment appear only in Fabric data**: the
  `GwmData` tables and the *GWM Client Map*. No document, mail or case record mentions a joint
  account, so step 10 (*no Fabric IQ*) can't find the money, and step 11 needs Fabric IQ.
- **Singapore's rules appear only in the country guides.** No other document, mail or case record
  states them, so step 6 must say it has no approved guide until *Country guides* is attached.
- **Elena's move appears only in Work IQ mail.** The case records don't know about it, so only the
  *with IQ* answers can mention it.

The case records may name what the case system knows: the client, the case, the stated sale price,
the documents filed and the CHF 25.0m payment into her personal account.

## Commands

From the repository root:

```sh
python3 -B -m unittest discover -s scenario/workflows/tests
python3 -B -m unittest discover -s scenario/evals/tests          # rehearsal expectations and agent definitions
python3 -B scenario/workflows/build_fabric_payloads.py --check   # CI: generated notebook blocks are current
python3 -B scenario/workflows/build_fabric_payloads.py           # rewrite them after changing a source
python3 -B scenario/workflows/render_matrix.py --check           # CI: the demo data sheet is current
python3 -B scenario/workflows/render_matrix.py                   # rewrite it
npm run dev:mock                                                 # the app with its labelled scripted answers
```

## Changing fixtures, documents and the contract

- Seeding is insert-only: an existing DEV row or document is never overwritten, so a changed
  fixture or document doesn't reach existing DEV data. The seed's read-back check and `VerifyGwm`
  (`deploy.py demo check`) report it instead; correct it with a reviewed data migration, never by
  weakening the check. Publish a changed document as a new version, a new file, not an edit.
- A story number lives in several places: change the fixtures, the signed agreement
  (`SPA-24-117`), the case records and the mail together. The tests compare them.
- An added table or column bumps the contract's minor version. Renames, removals and type changes
  need a new contract and new ontology identities. Change `workspace/GwmClientMap.Ontology/` with
  the contract: its tables mirror the contract column for column, with decimals as `double`
  properties, because graph in Fabric has no Decimal type.
- Keep `workflows/gwm/` standard-library-only Python 3.10 syntax: Fabric runs the embedded copy,
  not this folder. Regenerate the notebook payloads and the data sheet after any change.
