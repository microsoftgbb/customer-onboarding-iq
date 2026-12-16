# Ontology and knowledge

*GWM Client Map* (`GwmClientMap`) models Woodgrove's clients, accounts and payments over the
`GwmData` lakehouse in the Fabric DEV workspace `<project>-dev`. Foundry IQ's knowledge base
`gwm-knowledge` indexes the lakehouse's governed document folders. This page covers the model, how
the runner bootstraps and binds it, how Terraform registers the folders and the ontology, and which
identity each retrieval needs. The [scenario](../scenario/README.md) holds the contract, fixtures
and rules behind the data, and [runtime integration](runtime-integration.md) covers the agents'
tools. Ontologies, deployment plans and the ontology knowledge source are preview features.

## Two retrieval paths

```mermaid
flowchart LR
  subgraph fabric["Fabric workspace #lt;project#gt;-dev"]
    files["GwmData Files/gwm<br/>governed folders"]
    tables[("GwmData dbo tables")]
    ontology["GwmClientMap"]
  end
  subgraph search["Azure AI Search"]
    folders["Four folder sources<br/>indexedOneLake, hourly"]
    countries["gwm-country-guides<br/>indexedOneLake, hourly"]
    kb["gwm-knowledge"]
    live["#lt;project#gt;-gwm-ontology<br/>fabricOntology"]
    check["#lt;project#gt;-ontology-check"]
  end
  tables --> ontology
  files -->|"one folder per source"| folders
  files -->|"one folder"| countries
  folders --> kb
  countries -.->|"attached live"| kb
  ontology -->|"queried live as the end user"| live
  live --> check
  kb -->|"Foundry IQ tool: documents"| agents["Agents with IQ"]
  ontology -->|"Fabric IQ tool: live facts"| agents
  check -->|"readiness evidence"| runner["Runner's verify phase"]
```

Arrows show data flow; only the indexed path copies anything ahead of time.

- **Indexed folders.** Each of five `indexedOneLake` sources indexes one folder of the lakehouse's
  `Files` area through its `targetPath`, every hour, with the Search service's managed identity,
  which needs Contributor on the DEV workspace only. Four are attached to `gwm-knowledge`.
  `gwm-country-guides` is created and indexed too, but the presenter attaches it on stage. Drafts and
  archived versions sit in folders that no source points at, so they never reach an index.
- **Live ontology.** `<project>-gwm-ontology` is a native
  [`fabricOntology` knowledge source](https://learn.microsoft.com/azure/search/agentic-knowledge-source-how-to-fabric-ontology).
  It queries Fabric at retrieval time and creates no index, so no table rows reach Search. Each query
  needs the end user's own token ([below](#supply-the-end-users-identity-at-query-time)). It belongs
  to the check-only knowledge base `<project>-ontology-check`, never to `gwm-knowledge`: there,
  the *no Fabric IQ* variant would find the joint account through Foundry IQ, and Challenge 4 would
  lose its middle step. Only the runner's `verify` phase queries it.

| Source | Folder under `Files/` | In `gwm-knowledge` |
| --- | --- | --- |
| `gwm-bank-instructions` | `gwm/bank-instructions/current` | Yes |
| `gwm-shared-definitions` | `gwm/shared-definitions` | Yes |
| `gwm-review-lessons` | `gwm/review-lessons/published` | Yes |
| `gwm-case-files` | `gwm/case-files` | Yes |
| `gwm-country-guides` | `gwm/country-guides/published` | No: attached live |

No source indexes `gwm/bank-instructions/archive`, `gwm/review-lessons/drafts`,
`gwm/country-guides/drafts` or `gwm/country-guides/archive`. The agents retrieve documents through
their Foundry IQ tool, as the Foundry project, and live facts through the Fabric IQ tool, as the
signed-in user ([IQ tools](runtime-integration.md#iq-tools)). Public context has its own knowledge
base ([Web IQ](runtime-integration.md#web-iq)).

## GWM Client Map

[`workspace/GwmClientMap.Ontology`](../workspace/GwmClientMap.Ontology) is a
[new-experience TMDL definition](https://learn.microsoft.com/rest/api/fabric/articles/item-management/definitions/ontology-definition)
with stable logical and lineage IDs. Its tables mirror the
[table contract](../scenario/data/contracts/gwm-tables.v1.json) column for column, and its property
names are the PascalCase column names, such as `CountsAsMoneyFromOutside` for
`counts_as_money_from_outside`:

| Table | Kind | Entity (key) | Holds |
| --- | --- | --- | --- |
| `crm_clients` | Baseline | `Client` (`ClientId`) | Elena Fischer, Thomas Fischer and Raymond Lim, with segment, domicile, relationship manager and booking centre |
| `crm_cases` | Baseline | `Case` (`CaseId`) | Source-of-wealth case 24-117 and annual review 26-031 |
| `core_accounts` | Baseline | `Account` (`AccountId`) | Personal account 100-4471 and joint account 100-5820, with each one's main holder |
| `core_account_holders` | Baseline | None: it binds *Holds Account* | Each holder of each account, with the role `main` or `joint` |
| `payments_incoming` | Baseline | `Payment` (`PaymentId`) | The two payments from Contoso on 28 March and the own transfer of 15 April |
| `ref_organisations` | Baseline | `Organisation` (`OrganisationId`) | Contoso Industrial Group, Fabrikam Robotics AG and Northwind Logistics |
| `client_receipts` | Derived | `ClientReceipt` (`ReceiptId`) | One row per payment into an account a client holds, as main or joint holder: the role, sender, amount in CHF and whether it counts as money from outside, with the reason |

Tested rules in [`scenario/workflows/gwm/`](../scenario/workflows/gwm/) compute `client_receipts`
from the baseline; Fabric stores the result and computes nothing. Eight relationship types follow the
contract's references: *Holds Account* (client to account), *Concerns Client* (case to client),
*Received Into Account*, *Sent By Organisation* and *Transferred From Account* (from a payment), and
*Receipt For Client*, *Receipt For Account* and *Receipt For Payment*. Three business rules state the
bank's definitions in natural language. They don't execute; agents read them with
`list_ontology_rules`.

| Rule | States |
| --- | --- |
| `ClientAccountsIncludeJointHolders` | A client's accounts are every account the client holds, as main or joint holder, so a payment into a joint account counts for each holder. |
| `MoneyFromOutsideExcludesOwnTransfers` | Money from outside is every payment into the client's accounts except a transfer from another account the same client holds. |
| `AmountsInChf` | Every amount is in Swiss francs, and totals add and compare only these amounts. |

So the agent asks one question about one entity: the client's `ClientReceipt` rows by `ClientId`.
For Elena, `CL-1001`, they are CHF 25.0m into 100-4471 as main holder and CHF 6.2m into 100-5820 as
joint holder, both money from outside, and the CHF 2.0m own transfer into 100-5820, which isn't. For
Thomas, `CL-1002`, the same transfer counts, because 100-4471 isn't his account.

Every entity binds each column of its table, has a key and carries the binder's marker,
`annotation BootstrapBinding = gwm-v1`. A property name shared by several entities has one data
type, as Fabric requires, and no property uses `Decimal`, which graph doesn't support: amounts are
`double` in the ontology. No graph is materialized: the runner never does it, **Manage graph** is a
portal step outside the demo, and the app's account map stands in for the Explore view. In Git the
tables have no partitions, so the definition holds no workspace's SQL endpoint, and the ontology
isn't query-ready until `BindGwm` binds it.

## Bootstrap and binding

The runner's `bootstrap` phase imports the tracked `workspace/` definitions of the reviewed,
published revision through
[Bulk Import Item Definitions](https://learn.microsoft.com/rest/api/fabric/core/items/bulk-import-item-definitions),
with the Azure user's Fabric token and **no PAT**. It disables pairing by name
(`allowPairingByName: false`) and attaches the incoming `GwmBootstrap`
[deployment plan](https://learn.microsoft.com/fabric/cicd/deployment-plan/deployment-plan-overview)
by logical ID. It checks every item's logical and physical identity, records operation receipts and
requires every per-item result to succeed. A rerun imports only missing items and never overwrites
data, definitions or bindings. Only an approved `--update-definitions` replaces changed notebook,
ontology and plan definitions; the updated notebooks then run again, and the binder rebinds. A
lakehouse is never replaced. [Deploy deterministically](development.md#deploy-deterministically)
covers the phase's gates.

The plan runs seed -> bind -> verify, each group depending on the one before:

| Group | Action |
| --- | --- |
| [`GwmData`](../workspace/GwmData.Lakehouse) | Deploys the schema-enabled lakehouse, default schema `dbo`. Git holds no data. |
| [`SeedGwm`](../workspace/SeedGwm.Notebook/notebook-content.py) | Inserts the seven tables, writes every corpus document to `Files/gwm/` and reads both back. |
| [`GwmClientMap`](../workspace/GwmClientMap.Ontology) | Deploys the unbound ontology with its entities, relationships and rules. |
| [`BindGwm`](../workspace/BindGwm.Notebook/notebook-content.py) | Refreshes the tables' SQL metadata and binds the ontology to this workspace's lakehouse. |
| [`VerifyGwm`](../workspace/VerifyGwm.Notebook/notebook-content.py) | Checks the tables against the derived expectations and that every document is present, without writing. |

`deploy.py demo check` runs `VerifyGwm` again on demand, then checks that `gwm-knowledge` starts the
session without *Country guides* ([demo check](development.md#demo-check)).
If the tenant rejects plan attachment with `FeatureNotAvailable`, the user can choose the runner's
`--bootstrap-fallback notebooks`, which imports without the plan and runs the three notebooks in
order as the user. Git synchronization is opt-in, and the demo doesn't use it: with
`fabric_git_enabled = true` and a fine-grained PAT with Contents read and write, the runner connects
DEV to the repository's `workspace/` folder and syncs it with the same plan attached, refusing
conflicts and commits from Fabric. TEST stays empty: promotion through the DEV/TEST deployment
pipeline is out of scope.

The runner reports items removed from `workspace/` and leaves them in DEV.

### Insert-only seeding

`SeedGwm` writes only to the `GwmData` lakehouse of its current workspace, never to a saved
workspace ID or a default lakehouse attachment. It refuses workspaces whose names don't end in `-dev`
or `-test` unless a run sets the Boolean `allow_other_workspaces=true`; the plan passes `false`. That
guard protects demo data; it isn't an authorization boundary.

Every contract table is written under `Tables/dbo/` insert-only: missing keys are added and existing
rows kept. Every corpus document, drafts and archived versions included, is written to
`Files/gwm/<folder>/<file>` the same way; the knowledge sources decide which folders count. An
existing document with other content, an incompatible schema, a non-Delta path or a failed write
stops the run. The seeder then reads everything back and fails on any difference from the reviewed
baseline. So a changed fixture or document never reaches existing DEV data: the read-back and
`VerifyGwm` name the row or document, and the fix is a reviewed data migration, never a weaker
check. Serialize seed runs per workspace.

### Bind to the current workspace

`BindGwm` is deliberately schema-specific, not a general TMDL rewriter:

- **Identity.** It resolves `GwmData` and `GwmClientMap` by name in the current workspace, one match
  each, and requires the ontology's logical ID and new-experience generation from the item metadata,
  not the exported `.platform`, which can carry a placeholder. Every entity must carry the
  `BootstrapBinding = gwm-v1` marker, and the source expression its lineage tag.
- **SQL metadata.** It waits for the lakehouse's SQL analytics endpoint, refreshes metadata for only
  the seven modeled `dbo` tables and checks every per-table result.
- **Binding.** It adds one Direct Lake partition per table, with expression source
  `GwmDataLakehouse`, writes that expression and pins the `ONT_*` annotations, then reads the
  definition back and prints the lakehouse and ontology GUIDs.
- **Safety.** `updateDefinition` replaces the whole definition without a conditional-write header,
  so the binder rereads it just before updating and fails if it changed. It also fails if the update
  changed the business rules, and warns when the export has none: restore missing rules from Git in a
  reviewed update. It keeps unrelated parts, refuses custom partitions and expressions, leaves a
  correctly bound ontology untouched, and never seeds data or materializes a graph.

It runs as an authorized Fabric **user** with the runtime's `notebookutils` credential, so no token is
in Git or Terraform. That user needs workspace Contributor or higher and permission to read items,
refresh SQL metadata and write ontology definitions. Service-principal NotebookUtils tokens
[lack the needed Fabric scopes](https://learn.microsoft.com/fabric/data-engineering/notebookutils/notebookutils-credentials#considerations),
and the binder never falls back to other credentials. Its deadline is 15 minutes by default
(`timeout_seconds`), with polling that honors throttling. Serialize deployment and ontology
authoring, and inspect a failed or timed-out operation before rerunning it.

### Bind through the SQL analytics endpoint

The `GwmDataLakehouse` expression reads the lakehouse's SQL analytics endpoint:
`Sql.Database("<endpoint host>", "<endpoint GUID>")` in an M `let ... in ...` block. Every partition
carries the `ONT_*` pins for that lakehouse:

| Pin | Value |
| --- | --- |
| `ONT_WorkspaceId`, `ONT_WorkspaceName` | The current workspace |
| `ONT_ItemId`, `ONT_ItemKind`, `ONT_ItemName` | The physical **lakehouse** GUID, `Lakehouse` and the lakehouse's display name |
| `ONT_SqlEndpoint` | The SQL endpoint host |
| `ONT_SqlDatabase` | The lakehouse's **display name**, not the SQL endpoint GUID, which appears only in the expression and the metadata refresh |
| `ONT_PinnedAtUtc` | When the pins were written; kept on an unchanged rerun |

Fabric keeps these pins only with the `Sql.Database` form: it strips all but `ONT_PinnedAtUtc` from an
`AzureStorage.DataLake` (OneLake) expression. Queries still work without the pins, but Fabric then
can't identify the source's item kind, and graph materialization reports every entity as
*Unsupported Data Source*. So the binder writes the SQL form, requires every pin on read-back and
replaces a OneLake expression. Fabric stores the expression with ALM tokens,
`Sql.Database("ONT_ALM_SQL_ENDPOINT", "ONT_ALM_SQL_DATABASE-Lakehouse:<workspace>:<lakehouse>")`,
which it resolves from the pins. The binder and the runner's binding check treat that form as bound
when its tokens name this workspace's lakehouse and every pin matches.

### Review the generated binding

The runner checks the binding after `bootstrap`. To review it yourself, decode the live definition
from the default Get Definition endpoint: an explicit `format=TMDL` can be rejected, and model-level
annotations can be missing while entity-level ones survive. Confirm:

- one Direct Lake partition per table, on schema `dbo`, with expression source `GwmDataLakehouse`;
- ALM tokens and pins that name this workspace's `GwmData` lakehouse;
- the three rules and every entity's `BootstrapBinding` marker;
- a data-backed answer in Fabric to the
  [readiness question](#supply-the-end-users-identity-at-query-time).

Keep `workspace/GwmClientMap.Ontology` unbound: a live export holds this workspace's GUIDs and
endpoint, and the binder recreates the binding in every workspace. Fabric Git, if enabled, normalizes
`ONT_WorkspaceId` to a zero GUID, `ONT_ItemId` to the lakehouse's logical ID and `ONT_WorkspaceName`
to a placeholder. Those are Git representations, not runtime values, and an unchanged export is no
proof of readiness.

## Register the folders and the ontology

The runner's `knowledge` phase writes the physical DEV GUIDs it discovers into the ignored
`infra/terraform.tfvars` with its
[knowledge helper](../.github/skills/deploy-platform/scripts/configure_knowledge.py), then runs a
reviewed plan and apply:

```hcl
knowledge_lakehouse_id = "<dev-GwmData-lakehouse-guid>"
knowledge_ontologies = {
  gwm = {
    ontology_id = "<dev-GwmClientMap-guid>"
    description = "The Woodgrove GWM client map: clients, cases, accounts with their main and joint holders, incoming payments, organisations and ClientReceipt rows, one per payment into an account a client holds, with the holder role, the amount in CHF and whether it counts as money from outside."
  }
}
```

Terraform looks up both items in DEV without owning them; an ID from another workspace fails the
lookup. It creates one `indexedOneLake` source per entry of `knowledge_folders`, named
`gwm-<key>`, the knowledge base `gwm-knowledge` (`knowledge_base_name`) over the attached ones, the
live ontology source `<project>-gwm-ontology` in the check-only knowledge base
`<project>-ontology-check`, and the [public-context objects](runtime-integration.md#web-iq). The
description helps the retrieval model choose the source.

`knowledge_folders` sets each source's display name, folder and attachment. Its `target_path` is
relative to the lakehouse's `Files` area, without a `Files/` prefix: `gwm/case-files` indexes
`Files/gwm/case-files`. Search hands it to the OneLake indexer as the lakehouse subfolder to read.
An override replaces the whole default map in [`infra/variables.tf`](../infra/variables.tf). The
knowledge base's instructions keep answers to approved documents, cite each one's title, version and
section, and say when nothing covers the question.

Keep these values on later runs: clearing them plans the removal of the knowledge objects, not a
pause. Removing the `gwm` entry removes only its Search registration, never the ontology or its data,
and a changed ontology parameter updates the source in place without an index rebuild. The outputs
`knowledge_base_name`, `knowledge_source_names`, `ontology_check_knowledge_base_name` and
`ontology_knowledge_sources` name the objects. Registration doesn't prove that a user can query the
ontology or that a folder has finished indexing.

A presenter attaches `gwm-country-guides` in the Foundry portal with their own Entra token, so
their object ID goes in `knowledge_editor_principal_ids`, which grants
**Search Service Contributor** on the Search service. That role manages every Search object, so
grant it only to people who edit knowledge live. The next knowledge plan detaches the source again,
because Terraform owns the base's source list.

## Supply the end user's identity at query time

| Layer | Requirement |
| --- | --- |
| Caller -> knowledge base | Normal Search authentication; an Entra caller needs `Search Index Data Reader`. |
| Knowledge base -> ontology | An **end-user** token for `https://search.azure.com/.default` in `x-ms-query-source-authorization`. Search exchanges it for a Fabric token on the user's behalf, and Fabric returns only what that user may read. |

Search and Fabric must share an Entra tenant, the Fabric ontology tenant settings must be on, and the
delegated flow may need tenant consent. A managed identity never substitutes for the end-user token,
and retrieval inherits nothing from the seeding identity or Search's Contributor grant. The
`fabric_user_auth` registration serves the deployment user, not a runtime sign-in.

A direct retrieval request to the check-only knowledge base carries both headers:

```http
POST <search-endpoint>/knowledgebases/<project>-ontology-check/retrieve?api-version=2026-08-01-preview
Authorization: ******
x-ms-query-source-authorization: <end-user-search-audience-access-token>
Content-Type: application/json

{
  "messages": [
    {
      "role": "user",
      "content": [
        {
          "type": "text",
          "text": "Using the live GwmClientMap, which ClientReceipt rows have the ClientId value \"CL-1001\"? Return each PaymentId, AccountId, HolderRole, AmountChf and CountsAsMoneyFromOutside."
        }
      ]
    }
  ]
}
```

Tokens are per-request values, never configuration in tfvars, Terraform or source control. Acquire
the user's token through an approved sign-in flow, never from a chat prompt, protect logs, and refuse
an ontology query when the identity is missing.

The runner's `verify` phase acquires the deployer's own Search token in memory and sends it in both
headers, to the knowledge base that the `ontology_check_knowledge_base_name` output names. The agents
never send this header: they get live facts from the Fabric IQ tool and documents from the Foundry IQ
tool.

This is the runner's readiness question. For the seeded data it returns Elena's three receipts,
among them `PAY-0328-02` into the joint account `100-5820`, the facts the runner expects. Require an
`activity` entry and `references` of type `fabricOntology` with the expected workspace and ontology
IDs: an answer reproduced from a document is not ontology evidence. Surface a denied or failed
source instead of substituting documents. The single-account demo
([decision N14](decisions.md#northstar-decisions)) doesn't show a user without Fabric access being
denied.
