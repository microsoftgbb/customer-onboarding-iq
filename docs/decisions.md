# Design decisions

The [specification](specs.md) summarizes the brief, demo guide v6 for Woodgrove Global Wealth
Management. Where it and this repository's runtime rules ([AGENTS.md](../AGENTS.md),
[runtime integration](runtime-integration.md)) differ, the repository's rules win. This page
records how the demo implements the brief, and why.

This public release contains only the Foundry implementation on `main`. References to earlier
branches (`v1`, `v2`, `v3` and `northstar`) document the design history, not branches to check
out or environments to reuse.

The project previously implemented NORTHSTAR, a customer-onboarding demo. The GWM decisions retarget
it to guide v6 and supersede the [NORTHSTAR decisions](#northstar-decisions) where they differ; those
stay below as history. On `main`, the [Foundry line decisions](#foundry-line-decisions) replace
the Copilot Studio agents and the Managed Runtime app with Foundry prompt agents and a Node.js app
on Azure Container Apps, and supersede the GWM decisions where they differ; the Copilot Studio line
stays on `v3` ([decision D14](#gwm-decisions)).

## Foundry line decisions

Made on 6 November 2026, to run the same demo on Foundry and Azure Container Apps side by side with
the Copilot Studio line, which moved to `v3` when this line became `main` (D14). The scenario, data,
knowledge, questions and walkthrough don't change.

| # | Decision | Choice | Not chosen | Why |
| --- | --- | --- | --- | --- |
| F1 | Agent runtime | Three Foundry prompt agents (`kind: prompt`) in the deployment's Foundry project, one per variant, asked through the Responses API with an `agent_reference` | Copilot Studio agents (D1, kept on `v3`); hosted agents; the Foundry Agent Service connector | A prompt agent is a reviewed, declarative definition: model, instructions and MCP tools. Each IQ is a native Foundry MCP tool. The app's own server calls Foundry, so the connector's `IDX10609` failure ([routes not chosen](#routes-not-chosen)) doesn't apply. Studio stays on `v3` for the comparison. |
| F2 | App runtime | The same React walkthrough with a small Node.js server, one container image on Azure Container Apps | Copilot Managed Runtime (D10, kept on `v3`); App Service; Static Web Apps with Functions | One process serves the app and streams each turn with its tool calls as they happen. Container Apps' 240-second request limit fits a 225-second turn, a managed identity pulls the image, and there's no Power Platform environment, PAC or `ms` CLI. |
| F3 | Sign-in | The browser signs in with MSAL and gets a token for `https://ai.azure.com/user_impersonation`; the server checks it and forwards it to the one configured project | A confidential client doing on-behalf-of; the app's managed identity calling the agents | Every agent run is the signed-in user's, so Foundry's RBAC and each tool's own permissions apply to that user. The app holds no secret, and its registration declares only that delegated scope. |
| F4 | Tool identity | Fabric IQ runs as the signed-in user (`UserEntraToken`), and so does Work IQ (OAuth identity passthrough, F12); each user consents to each once, through the link the app shows. The agents read their knowledge bases as the project's managed identity, which has **Search Index Data Reader** | Per-user Search tokens for the knowledge bases, as the Studio line's Foundry IQ connection does | Foundry's MCP connection to a knowledge base uses the project identity. Search RBAC never enforced per-document permissions (D4), so what the agents can read doesn't change; Search's logs show the project instead of the user. Fabric IQ and mail stay per-user, where their permissions matter. |
| F5 | Work IQ | Superseded by F10. Was: the Microsoft 365 Mail MCP server (`mcp_MailTools`) with `UserEntraToken`, allowing only `SearchMessages` and `GetMessage` | The unified Work IQ MCP server | Foundry's exchange fails for the Mail server (F10). |
| F6 | Instructions and tools | The Studio instructions verbatim, except the Work IQ mail rule (F12), plus one rule that replaces the `ProhibitedAction` topic and one that rules out Foundry's own `【1:2†source】` citations; each tool's description is its Studio `modelDescription`, except Work IQ mail's | Rewriting the instructions for Foundry | The comparison should measure the platform, not a prompt change. Prompt agents have no topics: the app reports failures and consent requests itself, which `Fallback` and `ConnectionProof` did on Studio. |
| F7 | Speed | A separate `agent` deployment (`gpt-5.4-mini`, GlobalStandard, 100 units) at reasoning effort `low`; `gwm-knowledge` at `minimal` retrieval effort with extractive output; `chat_model` at 200 units; an F16 capacity in the example configuration; one always-warm replica with 1 vCPU and 2 GiB; streamed turns; precompressed, immutable static assets | A larger model or higher reasoning effort; `medium` retrieval effort with answer synthesis; scaling to zero; F2 to F8 | An answer chains two to four tool calls, which Foundry runs one after another, so each step's latency adds up, and low effort keeps planning short. Minimal retrieval effort returns the documents' passages in about a second, against about five with medium effort and synthesis (measured in DEV); the agent writes the answer and asks the second question a pointer needs. The agents never wait behind query planning on the chat deployment. Fabric IQ queries run on the capacity, where more capacity units mean less throttling. A warm replica avoids a cold start in front of the audience. |
| F8 | Deployment | The runner's `agent` phase publishes a new agent version only when its rendered definition's digest changes. Its `app` phase builds the image from committed files with ACR Tasks, tags it with their digest and applies a reviewed Terraform plan | Agents in Terraform; a local Docker build; deploying from CI | Agents are project objects without a Terraform resource, and the digest makes a rerun publish nothing that's unchanged. ACR Tasks needs no Docker on the deployment host. One runner keeps one set of approvals. |
| F10 | Work IQ route | Superseded by F12. Was: Work IQ through Foundry IQ, a `workIQ` knowledge source in its own knowledge base, `<project>-work-context`, at minimal effort with extractive output. Search acted as a deployment registration, `<project>-work-iq`, through a federated credential, and exchanged the user's assertion for that registration, which the app sent with each question as a structured input, for Work IQ's `WorkIQAgent.Ask` | The Mail MCP server with `UserEntraToken` (F5); the unified Work IQ MCP server with `AgentOnBehalfOfUser` or a custom OAuth app | Foundry failed every exchange for `mcp_MailTools` with "ARA OBO token request failed with status BadRequest", and Entra's sign-in logs showed no request, while the same exchange worked for Fabric IQ. The knowledge source answered as the user with no secret and no per-user consent, but its source returns Microsoft 365 Copilot's synthesized answer, and it took a median 21.6 seconds per Work IQ call through the agents (F12). The route has since been removed. |
| F9 | Side by side | Deploy this line as its own environment: its own `project_name`, state, capacity and workspaces, seeded by the same notebooks. Compare the lines with `npm run rehearse` | Adding the Foundry agents and app to the Studio line's DEV and state (now on `v3`, D14) | Each line's plans would delete the other's resources. The same data, knowledge and questions keep the comparison fair. The rehearsal scores this line's live answers and replies captured from the Studio line with the same checks, and shows both side by side. |
| F11 | Tracing | One Application Insights resource for the app and the agents, in every deployment, accepting only Entra ID. The app's server sends value-free OpenTelemetry spans with its managed identity: a request span, and an `invoke_agent` span per question with its tool calls as events. It passes that span's W3C trace context to Foundry, whose server-side tracing, through a project connection with the project identity, continues it. Foundry's content lands in the protected `AppGenAIContent` table, which only the deployer reads | The Azure Monitor OpenTelemetry distro's automatic instrumentation; ingestion keys; tracing as an option | The server is one bundled ES module without `node_modules`, which automatic instrumentation can't hook; manual spans stay value-free, like the log line. Without keys, only the two identities can send telemetry. Foundry's traces hold prompts, mail and case content, so their content table is deny-by-default. Foundry continues the app's trace context: one trace holds both. |
| F12 | Work IQ route | The mail tool calls Work IQ's MCP server, `https://workiq.svc.cloud.microsoft/mcp`, as each user, through the project connection `work-iq` with OAuth identity passthrough (`OAuth2`). Its OAuth client is the deployment's registration `<project>-work-iq`: a public client with Foundry's redirect URL and no secret, which declares Work IQ's `WorkIQAgent.Ask` and Microsoft Graph's `offline_access`. The tool allows only `fetch`, and its description fixes one path: the user's messages that match the client's full name | The `workIQ` knowledge source (F10); `retrieve` or `ask` on the same server; `OAuth2` with a client secret; `AgentOnBehalfOfUser`; `UserEntraToken`; the Responses API with the tool inline ([routes not chosen](#routes-not-chosen)) | Measured in DEV from a client in Central US, three runs each, with single-tool agents on the `agent` deployment: `fetch` took 3.3 seconds per agent run (1.2 in the tool), `retrieve` 9.2, `ask` 21.5 and the knowledge base 22.7 (20.6 in the tool), because its `workIQ` source returns Microsoft 365 Copilot's synthesized answer, the same content as `ask`. After the switch, stages `c1.with` and `c2.with` took 17.5 and 10.6 seconds through the full agents (single runs), against 42.9 and 41.0 before. A public client needs no secret. Each user consents once through the app's link, as for Fabric IQ, and Foundry refreshes the token. Work IQ's server also offers tools that create, update, delete or act; only `fetch`, on one fixed path, keeps the tool read-only. Billing doesn't change. The earlier knowledge-base route has been removed. |

F1 supersedes D1, F2 supersedes D10's runtime (not its walkthrough), F6 adapts D3, F7 supersedes
D12, F10 supersedes F5 and F12 supersedes F10. F7 and F12 give timings measured in DEV;
`npm run rehearse` times every turn.

### Foundry line consequences

- The three variants differ only in their `tools/`: `agent.json` and `instructions.md` are
  byte-identical. The *without IQ* variant has no tools. Studio's switch for the model's general
  knowledge has no Foundry equivalent, so the shared rules do that work in every variant, as they
  already did: cite only sources received in the conversation, and never fill a gap from memory.
- The first use of Fabric IQ, and of Work IQ, asks each user for consent: the stage says
  "Authorize your access first" and links to Microsoft's consent page. Foundry IQ and Web IQ never
  ask. An administrator grants the deployment's registration `WorkIQAgent.Ask` and `offline_access`
  once; each user still signs in once through the link, and Foundry keeps and refreshes that user's
  token.
- Work IQ's MCP server offers tools that act as well as read, so the mail tool allows only `fetch`,
  and its description fixes one search of the user's messages by the client's full name; the Studio
  line keeps `SearchMessages` and `GetMessage`.
- The app shows the tool calls Foundry reports, with their timings and shortened arguments, and the
  run's response ID. Application Insights holds the same turn as one trace: the app's request and
  `invoke_agent` spans, continued by Foundry's trace of the run (F11).
- A turn may take up to 225 seconds, instead of the Studio connector's 120, and each MCP call up to
  Foundry's 100 seconds. The rehearsal still times turns against 120 seconds, so both lines are
  measured against the same bar.
- Teardown is one reviewed destroy plan: it deletes the app, its registry and sign-in registration,
  and the Foundry account with the agents in it, which the runner then purges.

## GWM decisions

Confirmed on 4 November 2026: the leanest real implementation, with every agent answer live.

| # | Decision | Choice | Not chosen | Why |
| --- | --- | --- | --- | --- |
| D1 | Agent runtime | Copilot Studio agents behind the app | Foundry agents, as the guide draws them | App → Foundry Agent Service is blocked ([routes not chosen](#routes-not-chosen)). The Studio route is the only one proven with per-user identity on every source, and it reuses the runner's agent phase, consent and checks. |
| D2 | Environment and code line | Replace the earlier NORTHSTAR scenario with GWM | Maintaining parallel scenarios in one environment | Keep one scenario per environment. The Foundry line requires a separate deployment and state (F9). |
| D3 | Agents | One Studio agent definition in three variants, with one shared instruction set: *with IQ*, *no Fabric IQ* and *without IQ* | Three role agents (client communication, case preparation, annual review), each with its own variants | Same model, same instructions, same question: only the tools differ. Marco, Sofia and Daniel are app labels, and the app shows the IQs each answer used, from its citations. |
| D4 | Knowledge | Governed OneLake folders: one `indexedOneLake` source per folder through `targetPath`, refreshed hourly | SharePoint libraries as remote or indexed knowledge sources | The proven path. Remote SharePoint sources need Microsoft 365 Copilot licensing, and indexed ones an Entra app with SharePoint permissions and administrator consent. Search RBAC controls access, not per-document permissions. |
| D5 | Live moment | Attach the pre-indexed *Country guides* source to `gwm-knowledge` in the Foundry portal | Creating and indexing the source on stage; a backup knowledge base as Plan B | No indexing wait. Reset by removing the source in the portal or re-applying the knowledge plan. Plan B is the scripted answer. |
| D6 | Work IQ | Mail only: three seeded emails, searched by the client's full name | Teams channel posts and a meeting recap through the Teams tool | No new tool or per-user consent. The Teams post and the meeting recap become dated emails. |
| D7 | Fabric IQ | The existing ontology tool on a repository-built *GWM Client Map*, with precomputed `ClientReceipt` rows | Fabric data agents, such as the guide's *Client Data Agent* | New tables, ontology and notebooks through the runner, and no data agents to build, publish and connect. One single-entity question avoids the ontology tool's failures on cross-entity questions. |
| D8 | Web IQ | Live public regulator context in Challenge 3, step 8 | A trusted-site allow-list with demo pages for the buyer's news and the company register; Web IQ in Challenge 4 | Web IQ can't find fictional companies and has no managed allow-list. Challenge 4's register extract becomes a case document in Foundry IQ. |
| D9 | Case records | An app-supplied case-record block in every request, plus an "uploaded files" block for *without IQ* | A case-records knowledge source; a file uploaded to the Studio agent | The baselines need no connector or consent. Document contents, such as the agreement and the register extract, live in Foundry IQ, so the baseline sees only 48.0 against 25.0. |
| D10 | App | Port the interactive click-through into the app: a 16-stage walkthrough with live answers | Adapting the NORTHSTAR case shell; the click-through as an offline page | The click-through is the target look. Its scripted answers become a labelled fallback and the mock mode. |
| D11 | Reply format | Markdown with `[W1]`-style markers, then a *Sources* list and a *Steps* list | A structured JSON reply contract, like NORTHSTAR's `coiq.response.v2` | Tolerant parsing, with no contract to break. The markers become IQ-coloured chips, and the app derives the IQs used from them. |
| D12 | Agent model | Copilot Studio's default model, GPT Chat Latest: no model hint in the agent definitions | Pinning GPT-5 Chat | GPT-5 Chat retires on 12 November 2026. In a scripted rehearsal the default model followed the instructions more consistently: stage 11 matched 31.2 with the joint account and the 4.8 holdback in 6 of 6 runs, and the *without IQ* baselines in stages 9 and 13 held in 3 of 3. IQ answers take 45–85 s instead of 20–50 s, so each tool is called once per question and `GetMessage` only when the search summary isn't enough. |
| D13 | Code line | Promote the GWM demo to `main`; keep the earlier demos on `v1` (the Hart onboarding demo, formerly `main`) and `v2` (NORTHSTAR, formerly `northstar`) | Keeping the GWM demo on `northstar` | One default branch for the current demo. `main` keeps its history through a merge that takes the GWM tree, so nothing is force-pushed, and each earlier demo stays deployable from its own branch. |
| D14 | Code line | Promote the Foundry line (Foundry prompt agents and the Node.js app on Azure Container Apps) to `main`; keep the Copilot Studio and Managed Runtime line on `v3` | Keeping the Foundry line on its own branch | Confirmed on 6 November 2026. One default branch for the current demo. `main` keeps its history through the merge, so nothing is force-pushed; the Studio line stays deployable from `v3`, and `npm run rehearse`'s `--score` and `--compare` still compare replies captured from the Studio line's deployment. |

[Where the demo departs from the guide](use-case.md#where-the-demo-departs-from-the-guide) lists
what these decisions change in the talk track.

### GWM consequences

- The three variants differ only in their `actions/`: their instructions and topics are
  byte-identical. The *without IQ* variant has no tools, keeps model knowledge on and needs no
  connections; the runner's agent phase and `studio_agent.py` accept such a zero-tool agent.
- Each deciding fact lives in exactly one source: the joint account and its payment only in Fabric
  data, the Singapore rules only in the country guides and Elena's move only in mail. The shared
  instructions restate no document content, so each contrast between variants stays honest.
- `gwm-knowledge` has no live ontology source, or step 2 of Challenge 4 would find the joint
  account. The runner proves live ontology retrieval through a separate check-only knowledge base.
- Every request carries the reference date, 11 November 2026, so Challenge 2's three-month rule
  gives the same answer on any day.
- The connector returns text only, so the app shows the steps the agent reports. Studio's activity
  remains the tool-level record.
- Live answers vary. Each agent stage has a labelled scripted answer, and rehearsal checks every
  step's key facts.

## NORTHSTAR decisions

The NORTHSTAR onboarding demo's decisions, as recorded before the GWM retarget. Their **GWM status**
says which still hold. References to specification sections point to the earlier NORTHSTAR brief,
which Git history keeps.

### What NORTHSTAR kept, simplified and cut

| The NORTHSTAR specification asked for | This implementation | Why |
| --- | --- | --- |
| A Foundry orchestrator | The published Copilot Studio agent orchestrates, with one `Invoker` tool per IQ | App → Foundry Agent Service is blocked (`IDX10609`). The Studio route is the only one proven with per-user identity on every source ([routes not chosen](#routes-not-chosen)). |
| A separate review agent | A second published Studio agent with only the Foundry IQ tool on the **same** knowledge base. The app calls it through its existing Copilot Studio connection. | `ExecuteCopilotAsyncV2` takes the agent schema per call (`generated/services/MicrosoftCopilotStudioService.ts`), so no new connector is needed. |
| Workflow state and safe writes saved in Fabric | Fabric holds the read-only baseline and every deterministic result. Proposed updates, narrative drafts, specialist queries and evidence requests are **per-user session drafts** in the app, listed in an Activity tab. | Fabric IQ is read-only. A write path (user data function, SQL database or Dataverse) would add a backend, permissions and a reset job, and show no IQ. |
| Seed and reset | Insert-only seed. **Reset** is a presenter button that clears the signed-in user's drafts. There is no reset or replay notebook. | Nothing in Fabric changes during the demo. |
| 18 intents | 8 agent intents; the rest are views or app-local actions | Drawers, coverage and traces are views of one reply. Writes are local. |
| Retrieval trace | A governed trace plan in Fabric (one subquery and filter set per requirement), plus the citations the agent returned, labeled "agent-reported" | The connector returns text only, so the app can't observe tool calls. |
| Coverage, applicability and claim classes | Deterministic, computed by tested pure functions and stored in Fabric | Specification §4.3 and §4.4. The model explains these results; it doesn't decide them. |
| Web IQ corroboration | Live Web IQ for **real** public regulatory context (cross-border journey). The company-sale "public announcement" is a labeled synthetic document in the knowledge base. | Web IQ can't find a fictional company. The specification allows deterministic fixtures (§6.1). |
| Work IQ messages and meetings | Work IQ Mail, read-only tools. Meeting notes arrive as the relationship manager's follow-up mail. | One connector, proven through the app. Synthetic meeting transcripts aren't practical. |
| A separate Copilot entry point (Teams or Microsoft 365 Copilot) | The app only. Its case assistant region is the agent. | A channel isn't an IQ, and it would add a publish step and another per-user consent. |
| Documents and Activity tabs "where supported" | Activity (session audit of safe writes); no Documents tab | — |
| Presenter identity switch (§10.1) and the unauthorized-identity check (§3, §21) | None: one account, the presenter (N14). The governance close shows the refusal, the presenter's own `Invoker` connections, and the citations and IQ badges on every answer. | Managed Runtime can't switch identity inside the app, and a second account, browser profile and mail sender add setup. The trade-off is no live isolation proof. |
| 8 diagrams | Mermaid diagrams in the architecture page | — |
| Health checks and evaluations | Unit tests, golden reply checks and the presenter's **Warm up and validate** (live, as the presenter) | — |

Out of scope: visual regression, an Entra case-team group, graph materialization, Activator,
document extraction, a Teams channel and the specification's §20 extensions.

### NORTHSTAR decision record

| # | Decision | Choice | Not chosen | GWM status |
| --- | --- | --- | --- | --- |
| N1 | Code line | A long-lived `northstar` branch in this repository | A new repository: organization setup and a Managed Apps GitHub App installation | Kept (D2), then moved to `v2` (D13) |
| N2 | Environment | Dedicated DEV with separate state | Sharing resources across scenarios | Superseded by F9 |
| N3 | Orchestration | The onboarding agent orchestrates with four tools: Fabric IQ ontology, Foundry IQ knowledge, Web IQ public context and Work IQ mail | A Foundry orchestrator: blocked route | Kept: the *with IQ* variant orchestrates the same four tools |
| N4 | Review agent | A second Studio agent with Foundry IQ only, on the same knowledge base and app connection | A Foundry portal agent; dropping the second agent | Changed by D3: three variants of one agent |
| N5 | Safe writes | Per-user session drafts in the app, with Activity and one-click **Reset** | An Outlook draft for the evidence request; persistence in Fabric or Dataverse | Changed by D10: the walkthrough keeps no drafts |
| N6 | Work IQ scope | Mail, read-only tools (`SearchMessages` and `GetMessage`); meeting notes as mail | Adding Calendar or Teams | Changed by D6: the same read-only mail tools, with three seeded emails searched by the client's name |
| N7 | Web IQ | Live public regulatory context in the cross-border journey, through a public-context knowledge base whose only source is Web IQ; a synthetic public announcement for the company sale | Fixtures only | Changed by D8 |
| N8 | Latency | **Every journey live on click**, with concurrent Requirements turns, a warm-up before the audience and per-turn budgets | Preloading the Fabric-backed journeys | Changed by D10: every agent stage live, with a scripted fallback |
| N9 | Earlier scenario code | Removed from this branch; it stays in history | Keeping it as labeled extension work | Changed by D2: NORTHSTAR is retired from this branch and stays in history |
| N10 | Presenter account | **The operator account**, with every Work IQ search scoped to the case ID | A dedicated presenter account | Kept, with mail searched by the client's full name (D6) |
| N11 | UI fidelity | Built from specification §10 with the existing design tokens | Pixel-matching supplied screens | Changed by D10 |
| N12 | Canonical case | The NORTHSTAR case `NSW-001` | — | Changed: the story in the [use case](use-case.md) and the [demo-data matrix](demo-data-matrix.md) |
| N13 | Cuts | Everything listed under [what NORTHSTAR kept, simplified and cut](#what-northstar-kept-simplified-and-cut) | — | Changed: the use case's [out of scope](use-case.md#out-of-scope) list |
| N14 | Demo identities | **One account, the presenter.** The governance close shows the refusal, the presenter's own `Invoker` connections and the citations and IQ badges on every answer; the presenter sends the synthetic mail to their own mailbox. Simpler setup, but second-user isolation isn't demonstrated. The app and evaluations keep their colleague checks as optional. | A colleague without case access in a second browser profile; a counterpart sender account | Kept |
| N15 | Scripted run: spotlight renderer | Driver.js 1.10, MIT, about 9 kB; the app's own director decides when to move on | React Joyride; Shepherd.js and Intro.js (AGPL or commercial licenses); hosted demo platforms | Superseded by D10: the walkthrough steps through its stages itself |
| N16 | Scripted run: presenter notes | The pop-out console; docked for rehearsals | Docked only; printed notes | Superseded by D10: Say/Do/Land notes in the walkthrough's footer |
| N17 | Scripted run: what Next does | Performs the cue's click or journey, a one-key demo | Highlight only | Superseded by D10: Next asks the stage's agent, then moves on |
| N18 | Scripted run: audience captions | On, short, mostly on reveals and chapters | Spotlight only; or off | Superseded by D10 |
| N19 | Scripted run: source of truth | The script drives the app; a test keeps the runbook's beats in step | Generating the runbook from the script | Superseded by D10: the stage registry and its tests |
| N20 | Scripted run: starting it | **Open the scripted run** in the presenter panel | Presenter mode always scripted | Superseded by D10 |
| N21 | Scripted run: trims | Offered at 30 seconds behind, in a fixed order, never an IQ | Automatic; or never | Superseded by D10: each stage's scripted answer is the fallback |
| N22 | Scripted run: loading | Bundled, inert until presenter mode starts it | A lazy chunk | Superseded by D10 |
| N23 | Data-source links | Printed by `deploy.py links` from the Terraform outputs and loaded by the presenter at runtime | Baked into the DEV build from an ignored file | Retired with the NORTHSTAR app: the walkthrough links to the portals directly |

[Architecture](architecture.md#components-and-responsibilities) lists what each component owns and
must not own.

### NORTHSTAR consequences

- All four IQs use the one route proven with per-user identity on every source, and both agents
  deploy through the runner's agent phase. Foundry Agent Service isn't used.
- Fabric IQ turns can take tens of seconds, and the connector stops waiting at 120 seconds. So each
  intent makes one Fabric call over precomputed tables, DEV runs F8, the two Requirements turns run
  concurrently, and the presenter warms up before the audience arrives.
- The connector returns text only, so the app can't observe tool calls. Its retrieval trace is the
  governed plan stored in Fabric, plus the citations the agent reported, labeled as agent-reported.
- Work IQ uses the per-workload Mail MCP tool. The Mail server advertises tools that send, reply,
  forward and delete, so the agent definition enables only `SearchMessages` and `GetMessage`, and
  `studio_agent.py check` asserts exactly those.
- Web IQ has no delegated identity: Search stores its API key write-only, never in Terraform state.
  Instructions keep client data out of web queries, and evaluations check the actual query.
- Drafts are per-user app state, never written to Fabric or a system of record, so reset is one
  click and needs no reset job.
- The presenter's mailbox can hold other mail. Scoping every Work IQ search to the case ID keeps it
  out of the brief.

### Other NORTHSTAR options not chosen

| Decision | Not chosen | Why |
| --- | --- | --- |
| N4 | A Foundry portal agent as the review agent, or no second agent | The app can't call Foundry agents, and the specification requires two agents that share one approved lesson |
| N5 | An Outlook draft for the evidence request; drafts persisted in Fabric or Dataverse | A write path adds a backend, permissions and a reset job, and shows no IQ |
| N6 | Adding Calendar or Teams | Each adds a connector and another per-user consent, and synthetic meeting transcripts aren't practical |
| N7 | Fixtures only for public context | Web IQ wouldn't run live |
| N10 | A dedicated presenter account | It would need its own roles, licenses, connections and seeded mail, which the operator account already has |

## Routes not chosen

| Option | Result | Why not chosen |
| --- | --- | --- |
| App → Foundry Agent Service connector | Blocked: `IDX10609` token-decryption failure | Not usable. The Foundry line's app calls Foundry's REST API from its own server instead (F1). |
| App → Studio agent → connected Foundry agent (Activity protocol) | The Foundry agent answers inside Studio, but the app receives an empty reply | Answers never reach the app |
| App → Studio agent → "Invoke Agent" tool → Foundry prompt agent | Works synchronously for one user | Two models per answer, a pinned agent version, Foundry agent lifecycle work in the runner, and documents read as the project's managed identity |
| Foundry orchestrator for everything, including Work IQ | Needs admin consent for the agent's own identity, or a custom OAuth app with a client secret | Tenant and credential decisions |
| GitHub Copilot harness agent with the unified Work IQ tool | The Studio connector refuses harness agents, and the tool needs a Copilot Credits billing plan | Not reachable from the app |
| Foundry agent → Work IQ MCP server with `UserEntraToken` | — | Microsoft doesn't support `UserEntraToken` for the Work IQ MCP server |
| Foundry agent → Work IQ MCP server with `AgentOnBehalfOfUser` | — | Preview, and it needs the agent endpoint's agent-blueprint authorization, which would change the app's sign-in (F3) |
| App → Responses API with the Work IQ tool inline and the user's own Work IQ token | Works: 3.2 seconds per run | Gives up the stored, reviewed agent definitions (F1, F8) |
| Web IQ source inside the case knowledge base | — | Any case question could trigger a public web search |
| Web IQ as a Studio MCP tool with an API key | — | Maker credentials, an exception to the `Invoker`-only rule |

[Runtime integration](runtime-integration.md#routes-to-re-validate) lists what would have to change
before any of these routes is reconsidered.
