# Architecture

One route carries every answer: the app on Azure Container Apps signs the user in and asks three
Foundry prompt agents, the variants of one agent, with that user's own token, and the variants with
IQ call one MCP tool per IQ. Fabric and the knowledge bases are read-only; the app supplies the case
records and keeps nothing. [Design decisions](decisions.md#foundry-line-decisions) explain why, and
[getting started](getting-started.md#what-gets-deployed) lists the deployed resources.

## At a glance

```mermaid
flowchart LR
  subgraph People
    presenter["Presenter<br/>one account"]
  end

  subgraph ACA["Azure Container Apps"]
    app["GWM app<br/>React walkthrough and Node.js server"]
  end

  subgraph Agents["Foundry project"]
    withIq["GWM assistant – with IQ"]
    noFabric["GWM assistant – no Fabric IQ"]
    withoutIq["GWM assistant – without IQ<br/>no tools"]
  end

  subgraph Fabric["Fabric workspace #lt;project#gt;-dev"]
    ontology["GwmClientMap<br/>ontology, 3 rules"]
    lakehouse[("GwmData lakehouse<br/>7 tables and Files/gwm")]
  end

  subgraph Search["Azure AI Search and Foundry"]
    kb["gwm-knowledge<br/>4 folder sources"]
    countries["gwm-country-guides<br/>attached live"]
    publicKB["#lt;project#gt;-public-context<br/>Web IQ only"]
    check["#lt;project#gt;-ontology-check<br/>readiness check only"]
  end

  mailbox["Work IQ MCP server<br/>the user's own mailbox"]
  webiq["Web IQ<br/>public web"]

  presenter -->|"signs in"| app
  app -->|"Responses API, the user's token"| withIq
  app -->|"same"| noFabric
  app -->|"same"| withoutIq
  withIq -->|"Fabric IQ ontology"| ontology
  withIq -->|"Foundry IQ knowledge"| kb
  withIq -->|"Web IQ public context"| publicKB
  withIq -->|"Work IQ mail, read-only, as the user"| mailbox
  noFabric -->|"Foundry IQ knowledge"| kb
  noFabric -->|"Web IQ public context"| publicKB
  noFabric -->|"Work IQ mail, read-only, as the user"| mailbox
  ontology --> lakehouse
  kb -->|"indexed folders"| lakehouse
  kb -.->|"after the live attach"| countries
  countries -->|"indexed folder"| lakehouse
  check -->|"live ontology source"| ontology
  publicKB --> webiq

  classDef structured fill:#e6f3f1,stroke:#087e73,color:#1a202c
  classDef knowledge fill:#e7f0fa,stroke:#0f6cbd,color:#1a202c
  classDef work fill:#efedf8,stroke:#6256bc,color:#1a202c
  classDef public fill:#fbefe6,stroke:#ac510e,color:#1a202c
  class ontology,lakehouse structured
  class kb,countries,check knowledge
  class mailbox work
  class publicKB,webiq public
```

Arrows show invocation: who calls whom. The app's server names the variant on every call, with the
user's token, so one sign-in reaches all three. The colours are the app's IQ colours: green for
Fabric IQ, blue for Foundry IQ, purple for Work IQ and orange for Web IQ. The dashed arrow appears when the presenter attaches *Country guides* on stage.
Only the runner's `verify` phase uses the check-only knowledge base. No arrow leads to a write.

## Components and responsibilities

| Component | Responsibility | Must not own |
| --- | --- | --- |
| Microsoft Fabric (Fabric IQ) | The `GwmData` lakehouse: six baseline tables, the derived `client_receipts` and every corpus document under `Files/gwm/`; `GwmClientMap`, whose `ClientReceipt` rows carry the bank's three definitions. All read-only at demo time. | Answers, drafts, free-form interpretation |
| Foundry IQ (Azure AI Search, Foundry models) | `gwm-knowledge` over four governed folders, the separate *Country guides* source, the public-context knowledge base whose only source is Web IQ, and the runner's check-only ontology knowledge base | Bank data in `gwm-knowledge`; draft or archived documents |
| Work IQ | The presenter's own mail: Marco's note, the call recap and Elena's email | Case facts on its own; sending anything |
| Web IQ | Public regulator context | Decisions; any name, client detail or case ID in a query |
| GWM agent in three variants ([`agents/`](../agents/)) | Foundry prompt agents with one shared instruction set: which tools to call, cited Markdown replies with *Sources* and *Steps*, and refusals | Decisions, writes |
| The app ([`app/`](../app/)) on Azure Container Apps | The 16-stage walkthrough; sign-in; each request's case records and, for *without IQ*, the uploaded-files block, built by its server from the step; the tool calls as they run; reply parsing and safe rendering; the scripted fallback. Its server forwards the user's Foundry token to the three agents only. | Authorization, credentials, business rules, calculations |
| Repository automation ([deployment runner](development.md#deploy-deterministically)) | Runner phases, the insert-only seed, bind and verify notebooks, and evaluations | Duplicate infrastructure |

The variants' MCP tools, each limited to its read-only `allowed_tools`, without approval steps:

| Tool | Server and allowed tools | Target | Identity | With IQ | No Fabric IQ | Without IQ |
| --- | --- | --- | --- | --- | --- | --- |
| `FabricIQOntology` | Fabric's ontology endpoint, `ask_ontology` | `GwmClientMap` | The user | ✓ | | |
| `FoundryIQKnowledge` | The knowledge base's MCP endpoint, `knowledge_base_retrieve` | `gwm-knowledge` | The project | ✓ | ✓ | |
| `WebIQPublicContext` | The knowledge base's MCP endpoint, `knowledge_base_retrieve` | `<project>-public-context` | The project | ✓ | ✓ | |
| `WorkIQMail` | Work IQ's MCP server, `fetch` | One fixed search of the user's own mail by the client's full name | The user, through the `work-iq` connection | ✓ | ✓ | |

The *without IQ* variant has no tools: it answers from what the model knows and what the request
gives it. All three variants share a byte-identical model setting and instructions.
[Runtime integration](runtime-integration.md#iq-tools) covers the tools, their connections and their
failures.

## Runtime sequence

```mermaid
sequenceDiagram
  autonumber
  actor User as Presenter
  participant App as App on Container Apps
  participant Agent as Foundry agent variant
  participant Tools as IQ tools

  User->>App: Sign in, then Ask agent on a walkthrough stage
  App->>App: Check the user's Foundry token; build the tagged request from the step
  App->>Agent: Responses API, streamed: the tag (step, variant, reference date), the case records and the question, as the user
  Agent->>Tools: Only the tools the question needs
  Note over Tools: Fabric IQ ontology and Work IQ mail as the user<br/>Foundry IQ knowledge and Web IQ public context as the project,<br/>Web IQ through the key Search holds
  alt A tool needs the user's consent first
    Tools-->>Agent: A consent request
    Agent-->>App: The consent link
    App-->>User: Authorize your access first, with the link
    User->>App: Accept, then ask again
  else Access in place, or the without-IQ variant
    Tools-->>Agent: Messages, cited passages or rows, or a denial
    App-->>User: Each tool call as it starts and ends
    Agent-->>App: A Markdown answer with markers, then Sources and Steps
    App->>App: Parse markers, sources and steps, and render safe HTML
    App-->>User: The answer, its source chips and steps, the IQs used and the tool calls
  end
  Note over App,Agent: The app stops waiting after 225 seconds, inside Container Apps' 240-second limit
```

Each question starts its own conversation, so no answer leaks into the next. A consent request or a
failed tool is reported as such, never as an answer.

## Data lineage and identity boundaries

```mermaid
flowchart LR
  subgraph Repo["Repository, reviewed"]
    fixtures["Fixtures and receipt rules<br/>scenario/data, scenario/workflows"]
    corpus["Knowledge corpus<br/>scenario/knowledge/gwm"]
    records["Case records<br/>scenario/data/case-records"]
    templates["Mail templates<br/>scenario/data/work-messages/gwm"]
  end

  subgraph Fabric["Fabric workspace #lt;project#gt;-dev"]
    seed["SeedGwm<br/>insert-only"]
    tables[("GwmData tables<br/>6 baseline, 1 derived")]
    files[("GwmData Files/gwm<br/>every document version")]
    bind["BindGwm"]
    ontology["GwmClientMap"]
  end

  subgraph Search["Azure AI Search"]
    folders["Four folder sources<br/>indexed OneLake"]
    countries["gwm-country-guides<br/>indexed OneLake"]
    kb["gwm-knowledge"]
    ontologySource["#lt;project#gt;-gwm-ontology<br/>live ontology"]
    check["#lt;project#gt;-ontology-check"]
    webSource["#lt;project#gt;-web<br/>Web IQ MCP, web tool"]
    publicKB["#lt;project#gt;-public-context"]
  end

  web["Web IQ<br/>public web"]
  mailbox["Presenter's mailbox"]
  app["App requests and replies"]

  fixtures -->|"embedded payload"| seed
  corpus -->|"embedded payload"| seed
  seed -->|"operator, through the runner"| tables
  seed -->|"operator, through the runner"| files
  bind -->|"operator, through the runner"| ontology
  tables --> ontology
  files -->|"Search managed identity, indexing only"| folders
  files -->|"Search managed identity, indexing only"| countries
  folders --> kb
  countries -.->|"attached live"| kb
  ontology -->|"end-user token at query time"| ontologySource
  ontologySource --> check
  web -->|"API key held by Search"| webSource
  webSource --> publicKB
  templates -->|"presenter, one send to themselves"| mailbox
  records -->|"built into the app"| app
  ontology -->|"Fabric IQ tool, end-user Fabric token"| app
  kb -->|"Foundry IQ tool, project identity"| app
  publicKB -->|"Web IQ tool, project identity"| app
  mailbox -->|"Work IQ tool, end-user Work IQ token"| app

  classDef structured fill:#e6f3f1,stroke:#087e73,color:#1a202c
  classDef knowledge fill:#e7f0fa,stroke:#0f6cbd,color:#1a202c
  classDef work fill:#efedf8,stroke:#6256bc,color:#1a202c
  classDef public fill:#fbefe6,stroke:#ac510e,color:#1a202c
  class seed,tables,bind,ontology structured
  class files,folders,countries,kb,ontologySource,check knowledge
  class templates,mailbox work
  class web,webSource,publicKB public
```

Tested rules compute `client_receipts` from the baseline fixtures, and `SeedGwm` writes the seven
tables and every corpus document insert-only, as the operator, through the runner. All versions
reach `Files/gwm/`, drafts and archive included: the knowledge sources decide what counts, because
each one indexes a single folder and no source points at a draft or archive folder. The Search
managed identity reads `Files/gwm/` only to index it.

At query time the agent runs as the end user. Fabric IQ exchanges the user's Foundry token for a
Fabric token, and Work IQ's connection calls Work IQ with the token Foundry keeps for that user
since their one-time consent ([decision F12](decisions.md#foundry-line-decisions)). The knowledge bases
are read as the Foundry project's managed identity, which has **Search Index Data Reader**: Search
never enforced per-document permissions, so the user sees the same documents
([decision F4](decisions.md#foundry-line-decisions)). Search calls Web IQ with the API key it holds,
so the agent keeps names, client details and case IDs out of web queries. The live
ontology source sits in its own check-only knowledge base, never in `gwm-knowledge`, so the
*no Fabric IQ* variant can't find the joint account through Foundry IQ. It needs the user's
Search-audience token, and only the runner's `verify` phase queries it
([ontology and knowledge](ontology-knowledge.md#supply-the-end-users-identity-at-query-time)).

## Reply format

The app sends every question in one tagged request:

```text
[gwm format=v1 cid=<uuid> step=<step id> variant=<with_iq|no_fabric|without_iq> asof=2026-11-11]
Case records (demo):
<the stage's case record>

Files uploaded to this agent:
<the uploaded copy of the guide v3.2, for variant=without_iq only>

Tools in this version: <the variant's tools, or none for variant=without_iq>

Question:
<the guide's question, verbatim>
```

The agent treats `asof` as today, uses the case records as source `[C1]` and the uploaded file as
`[U1]`, uses and mentions only the tools the request names, and replies in Markdown: an answer with
a marker right after each fact, then a *Sources* section with one line per marker and a *Steps*
section listing the tools it used and what each found.

| Marker | Source | IQ |
| --- | --- | --- |
| `[W1]` | An email | Work IQ |
| `[F1 §3.2]` | A document section in `gwm-knowledge` | Foundry IQ |
| `[L1]` | An approved review lesson | Foundry IQ |
| `[D1]` | `ClientReceipt` rows from *GWM Client Map* | Fabric IQ |
| `[Web1]` | A public web page | Web IQ |
| `[C1]` | The request's case records | – |
| `[U1]` | The uploaded file | – |

There's no JSON contract to validate ([decision D11](decisions.md#gwm-decisions)). The app's parser,
[`app/src/live/reply.ts`](../app/src/live/reply.ts), accepts the section headings plain, bold, as
Markdown headings or with a trailing colon, and treats a reply without them as all answer. Its
renderer escapes everything, allows a small Markdown subset, turns markers into IQ-coloured chips and
derives the IQs each answer used from them. The [evaluations](../scenario/evals/README.md) hold each
step's expected key facts.

## Latency

The app waits up to 225 seconds for a turn, and the rehearsal holds every turn to the Studio line's
120 seconds so both lines meet the same bar ([decision F7](decisions.md#foundry-line-decisions)):

- The agents run on their own `agent` deployment, `gpt-5.4-mini` at low reasoning effort, so their
  planning steps stay short and never wait behind the knowledge bases' query planning.
- Foundry runs an answer's tool calls one after another, so each one's latency adds up.
  `gwm-knowledge` runs at `minimal` effort with extractive output, which returns the documents'
  passages in about a second instead of about five with `medium` effort and answer synthesis.
- The chat model deployment runs at capacity 200, because the public-context knowledge base uses it
  for query planning and answer synthesis on every Web IQ call.
- An answer asks the ontology one question, about the client's `ClientReceipt` rows, on an F16
  capacity.
- One app replica stays warm, the server streams each turn as it runs, and the browser loads
  precompressed, cached assets.
- The presenter talks over each wait, and warms up the slowest stages shortly before the audience
  arrives ([runbook](runbook.md#preparation)).

## Where things live

| Path | Contains |
| --- | --- |
| [`infra/`](../infra/) | Terraform: Entra registrations, Fabric capacity and workspaces, Foundry, Search, Web IQ, knowledge registration, the agents' connections, the app's registry, Container Apps environment and container app, and optional agent telemetry |
| [`workspace/`](../workspace/) | Fabric items: the `GwmData` lakehouse, `GwmClientMap`, the `SeedGwm`, `BindGwm` and `VerifyGwm` notebooks and the `GwmBootstrap` deployment plan |
| [`scenario/`](../scenario/README.md) | The data contract, fixtures and receipt rules, the knowledge corpus, case records, mail templates and evaluations |
| [`agents/`](../agents/) | The three Foundry agent variants: [`gwm-with-iq`](../agents/gwm-with-iq/), [`gwm-no-fabric`](../agents/gwm-no-fabric/) and [`gwm-without-iq`](../agents/gwm-without-iq/) |
| [`app/`](../app/) | The app: the walkthrough in [`app/src/walkthrough/`](../app/src/walkthrough/), the live agent layer in [`app/src/live/`](../app/src/live/) and the server in [`app/server/`](../app/server/). The npm workspace root, `index.html` and the image's [`Dockerfile`](../Dockerfile) are at the repository root. |
| [`.github/skills/`](../.github/skills/) | Copilot skills and the deterministic deployment runner |
