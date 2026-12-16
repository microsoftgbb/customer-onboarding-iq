# Microsoft IQ for Global Wealth Management

**Same agent, same model, same question: only the context changes.** A live demo of the four
Microsoft IQs for wealth management at Woodgrove, a fictional bank. An AI agent is only as good as
the context it gets. In five everyday moments, the presenter asks the same question of an agent
without IQ and of the same agent connected to Work IQ, Foundry IQ, Fabric IQ and Web IQ, and the
audience watches a confident, wrong answer become a correct one with sources anyone can check.
Agents draft and check; **people make every decision**.

> [!NOTE]
> Everything here is fictional: people, clients, companies, cases, documents, policies and
> amounts. Woodgrove, Contoso, Fabrikam and Northwind are Microsoft sample names.

## Try it locally

Clone the repository, fork it, or choose **Code > Download ZIP** and extract the archive.
From the project root with Node.js 24.11 or later, run:

```sh
npm ci
npm run dev:mock
```

Open the local URL printed by the server. Mock mode uses scripted answers and needs no cloud
account or sign-in. For live agents, follow [Getting started](docs/getting-started.md) in your
own GitHub repository. This release includes the Foundry and Azure Container Apps version only.

## The story

Elena Fischer founded Fabrikam Robotics AG in Zurich. On 18 March 2026, Contoso Industrial Group
announced that it had bought the company for CHF 48.0m. She moves to Singapore on 1 December 2026,
and her account stays with the Zurich team. She also holds a joint account with her husband,
Thomas, who is its main holder.

Three colleagues meet her case in the same month: Marco Brunner, her client advisor in Zurich;
Sofia Keller, the analyst preparing source-of-wealth case 24-117; and Daniel Tan, a client advisor
in Singapore preparing Raymond Lim's annual review. The demo's reference date is **11 November
2026**. [Read the full use case](docs/use-case.md).

## Five challenges

| # | Challenge | Agent variants | IQs | Outcome |
| --- | --- | --- | --- | --- |
| 1 | Missing client context (Marco) | Without IQ, then with IQ | Work | Asks Elena again for the signed agreement and offers Zurich in January, then thanks her for the agreement received on 7 October and notes her move on 1 December |
| 2 | Current applicable policy (Marco) | Without IQ, with an uploaded v3.2 copy; then with IQ | Foundry, Work | Proof of address "valid" under the old six-month rule, then "no longer valid": three months since 1 November (Client documents guide v4.0 §3.2) |
| 3 | Cross-border requirements (Marco) | Without IQ; with IQ before and after *Country guides* is attached live | Foundry, Work, Web | "Yes to both", then "I don't have an approved country guide for Singapore", then a checklist from the Singapore guide, Elena's own email and one labelled line of public regulator context |
| 4 | Source-of-wealth evidence (Sofia) | Without IQ; no Fabric IQ; with IQ | Foundry, Fabric | CHF 23.0m "unexplained", then CHF 6.2m "missing", then everything matches: CHF 31.2m due and 25.0 + 6.2 received, including the joint account |
| 5 | Review lessons not reused (Daniel) | Without IQ, then with IQ | Foundry | "Complete", then "not yet": add the signed agreement and the register entry, as approved lesson L-2025-014 requires |

## How it works

```mermaid
flowchart LR
  presenter["Presenter"] -->|"signs in"| app["GWM walkthrough<br/>app on Azure Container Apps"]
  app -->|"Foundry Responses API, as the user<br/>case records in every request"| withIq["GWM assistant – with IQ"]
  app --> noFabric["GWM assistant – no Fabric IQ"]
  app --> withoutIq["GWM assistant – without IQ<br/>no tools"]
  withIq -->|"Work IQ"| mail["Outlook mail<br/>the presenter's own"]
  withIq -->|"Foundry IQ"| kb["gwm-knowledge<br/>governed OneLake folders"]
  withIq -->|"Fabric IQ"| map["GWM Client Map<br/>Fabric ontology"]
  withIq -->|"Web IQ"| web["Public regulator context"]
  noFabric -->|"Work IQ"| mail
  noFabric -->|"Foundry IQ"| kb
  noFabric -->|"Web IQ"| web
```

| IQ | What it adds | In the demo |
| --- | --- | --- |
| **Work IQ** | What the team knows: the presenter's own Outlook mail, read-only | Marco's 7 October note on the signed agreement, the 14 October call recap and Elena's 18 October email |
| **Foundry IQ** | What the bank officially says: one knowledge base, `gwm-knowledge`, over governed OneLake folders, with citations | Client documents guide v4.0, the Evidence guide, case 24-117's signed agreement and register extract, and approved review lessons; *Country guides* is attached live |
| **Fabric IQ** | What the data means: the *GWM Client Map* ontology, with the bank's definitions | The client's receipts: joint accounts count, transfers between her own accounts don't |
| **Web IQ** | What the world says: live public context | One line from the regulator's public site in Challenge 3, labelled "Public context, not a bank rule" |

- **One agent, three variants.** The three Foundry prompt agents share byte-identical instructions
  and model settings; only their tools differ. *With IQ* has all four IQ tools, *no Fabric IQ* lacks
  the ontology, and *without IQ* has none, just model knowledge and the files the app says were
  uploaded to it.
- **The user's own identity.** The app forwards the signed-in user's own token, so every agent run
  is theirs. Work IQ and Fabric IQ act as that user, so mailbox permissions and Fabric roles decide
  what each answer may use; Foundry IQ reads the approved folders as the Foundry project.
- **Checkable answers.** Each reply puts a marker after every fact, such as `[W1]`, `[F1 §3.2]`,
  `[D1]`, `[L1]` or `[Web1]`, then lists its *Sources* and the *Steps* it took. The app turns the
  markers into IQ-coloured chips and shows which IQs each answer actually used.
- **Nothing writes.** The tools are read-only, and no agent approves, sends, submits or changes a
  record.

[Architecture](docs/architecture.md) | [Design decisions](docs/decisions.md)

## Live and scripted

The app is a guided walkthrough of 16 stages: an overview, the five challenges, a live
knowledge step, an account map and a summary. Its twelve agent stages ask the agents live, each in
a new conversation, and show each tool call as it runs. The presenter attaches *Country guides* to `gwm-knowledge` in
the Foundry portal, live. The overview, the account map and the summary are static.

Every agent stage also offers **Show scripted answer**: the demo guide's answer, clearly labelled,
for when a live turn fails or drifts. Mock mode serves the same scripted answers without any
deployment, under an offline label.

## Run it

- **Present:** follow the [runbook](docs/runbook.md) for preparation, the run of show, the live
  attach, recovery and reset.
- **Deploy:** open a Codespace on your own copy and tell Copilot **"Deploy the platform"**, or run the
  [deterministic runner](docs/development.md#deploy-deterministically) yourself.
  [Getting started](docs/getting-started.md) covers prerequisites, approvals and preparing the
  demo. Deployment creates billable Azure and Fabric resources; pause the Fabric capacity when idle.
- **Evaluate:** `npm run rehearse` asks the live agents each question and checks the replies.
  You can also [score and compare saved replies](scenario/evals/README.md#rehearse).
- **Tear down:** [delete the environment](docs/development.md#delete-the-environment) with the
  runner and its approvals.

## Repository map

| Path | Contains |
| --- | --- |
| [`app/`](app/) | The app: the walkthrough in `app/src/walkthrough/`, the live agent layer in `app/src/live/` and the Node.js server in `app/server/`. The image's [`Dockerfile`](Dockerfile) is at the root. |
| [`agents/`](agents/) | The three Foundry prompt agent variants: `gwm-with-iq`, `gwm-no-fabric` and `gwm-without-iq` |
| [`scenario/`](scenario/README.md) | The data contract, fixtures and receipt rules, the knowledge corpus, case records, mail templates and evaluations |
| [`workspace/`](workspace/) | Fabric items: the `GwmData` lakehouse, the `GwmClientMap` ontology, the seed, bind and verify notebooks and the bootstrap plan |
| [`infra/`](infra/) | Terraform: identity, Fabric, Foundry, Azure AI Search, Web IQ, knowledge registration, the agents' connections and the app on Azure Container Apps |
| [`.github/skills/`](.github/skills/) | Copilot skills and the deterministic deployment runner |

## Documentation

| Document | Contents |
| --- | --- |
| [Use case](docs/use-case.md) | The story, the walkthrough, the four IQs, governance and where the demo departs from the guide |
| [Architecture](docs/architecture.md) | Components, runtime sequence, data lineage and the reply format |
| [Design decisions](docs/decisions.md) | The Foundry line decisions F1–F12, the GWM decisions D1–D14 and the NORTHSTAR decisions before them |
| [Getting started](docs/getting-started.md) | Deploy and prepare the demo |
| [Runbook](docs/runbook.md) | Prepare, present, recover and reset |
| [Development](docs/development.md) | Dev environment, the deployment runner, checks and app development |
| [Runtime integration](docs/runtime-integration.md) | The Foundry agent route, the app's contract, IQ tools, consent and troubleshooting |
| [Ontology and knowledge](docs/ontology-knowledge.md) | *GWM Client Map*, its binding, the knowledge folders and live retrieval |
| [Demo-data matrix](docs/demo-data-matrix.md) | Every number and fact in the story, generated from the fixtures |
| [Specification](docs/specs.md) | The brief: demo guide v6, summarized |

## Scope and disclaimer

This is a synthetic demonstration, not a production banking system. It runs on one presenter
account, so it doesn't show different users seeing different content. It uses preview services
(Fabric ontology, Foundry IQ, Foundry's MCP tool connections, serverless Azure AI Search, Web IQ and
Work IQ) that can change without notice. AI output can be wrong: every judgement and decision stays
with people.

The project is provided as is, without warranty or support. Deploying it creates billable
resources, registers Entra applications and needs administrator consent; review every plan before
you approve it, and complete your own security, privacy, compliance and Responsible AI reviews
before any production use. It started from the
[Fabric + Foundry IQ template](https://github.com/microsoftgbb/iq-template).

[Contributing](CONTRIBUTING.md) | [Security](SECURITY.md) | [Support](SUPPORT.md) |
[Code of conduct](CODE_OF_CONDUCT.md) | [MIT license](LICENSE)

## Trademarks

This project may contain trademarks or logos for projects, products, or services. Authorized use of
Microsoft trademarks or logos is subject to and must follow
[Microsoft's Trademark & Brand Guidelines](https://www.microsoft.com/legal/intellectualproperty/trademarks/usage/general).
Use of Microsoft trademarks or logos in modified versions of this project must not cause confusion
or imply Microsoft sponsorship. Any use of third-party trademarks or logos are subject to those
third-party's policies.
