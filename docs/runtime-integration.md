# Runtime integration

The GWM app reaches the four IQs through one route. The app ([`app/`](../app/)), a React
walkthrough with a small Node.js server on Azure Container Apps, signs each user in and forwards
their own Foundry token to three Foundry prompt agents: the variants of one agent. The variants
with IQ call one MCP tool per source; Web IQ sits behind a Foundry IQ knowledge base, and Work IQ
mail calls Work IQ's own MCP server. This page holds the route's contract, its failures and the
evidence for a ready shell. [Architecture](architecture.md) and the
[Foundry line decisions](decisions.md#foundry-line-decisions) explain the route,
[getting started step 7](getting-started.md#7-create-the-agents-and-app) creates it and the
[runtime-integration skill](../.github/skills/runtime-integration/SKILL.md) proves it.

## Runtime at a glance

```mermaid
flowchart LR
  user(["Signed-in user"]) -->|"MSAL sign-in<br/>Foundry token"| app["GWM app<br/>Container Apps"]
  app -->|"Responses API, agent_reference<br/>the user's token"| withIq["With IQ"]
  app -->|"same"| noFabric["No Fabric IQ"]
  app -->|"same"| withoutIq["Without IQ<br/>no tools"]
  withIq -->|"Fabric IQ, as the user"| ontology[("GwmClientMap")]
  withIq -->|"Foundry IQ, project identity"| kb[("gwm-knowledge")]
  noFabric -->|"Foundry IQ, project identity"| kb
  withIq -->|"Web IQ public context"| publicKB[("#lt;project#gt;-public-context")]
  noFabric -->|"Web IQ public context"| publicKB
  withIq -->|"Work IQ mail, read-only<br/>as the user"| workiq["Work IQ MCP server<br/>user's own mailbox"]
  noFabric -->|"Work IQ mail, read-only<br/>as the user"| workiq
  publicKB -->|"project API key"| webiq["Web IQ"]
```

Arrows show invocation; answers return the same way. Every agent run is the signed-in user's, so
Foundry's RBAC applies to them. Fabric IQ exchanges the user's token for its own audience, so Fabric
workspace roles apply to that user. Work IQ answers as the user too: Foundry's `work-iq` connection
calls it with the Work IQ token Foundry keeps for that user since their one-time consent, so mailbox
permissions apply ([Work IQ mail](#work-iq-mail)). The agents read both their knowledge bases as the
project's managed identity, and Web IQ itself is called with the API key that Search holds
([Web IQ](#web-iq)).

## The app's contract

| Hop | Interface | Identity |
| --- | --- | --- |
| Browser -> app server | `GET /api/config` returns the public sign-in settings. `POST /api/turns` with `{ "step": "<step id>", "cid": "<lowercase UUID>" }` answers with newline-delimited JSON events: `tool` for each call as it starts and ends, `heartbeat` every 15 seconds and one `result` | The user's token for `https://ai.azure.com/user_impersonation`, as `Authorization: Bearer` |
| App server -> Foundry | `POST <project endpoint>/openai/v1/responses` with `agent_reference`, `stream: true` and the metadata `cid`, `step` and `variant` | The same token, forwarded |
| *With IQ* -> Fabric IQ | MCP `ask_ontology` on the ontology's endpoint, connection `fabric-gwm` | `UserEntraToken`: the user's token, exchanged for Fabric |
| *With IQ* and *no Fabric IQ* -> Foundry IQ | MCP `knowledge_base_retrieve` on `gwm-knowledge`, connection `knowledge-base` | `ProjectManagedIdentity`, with **Search Index Data Reader** |
| *With IQ* and *no Fabric IQ* -> Web IQ public context | MCP `knowledge_base_retrieve` on `<project>-public-context`, connection `public-context` | `ProjectManagedIdentity`; Search calls Web IQ with its key |
| *With IQ* and *no Fabric IQ* -> Work IQ mail | MCP `fetch` on `https://workiq.svc.cloud.microsoft/mcp`, connection `work-iq` | `OAuth2`, OAuth identity passthrough: the Work IQ token Foundry keeps for each user after their consent, with `WorkIQAgent.Ask` |

The protocol lives in [`app/src/live/protocol.ts`](../app/src/live/protocol.ts), the server in
[`app/server/`](../app/server/). The server builds each prompt from the step ID, with
[`buildPrompt`](../app/src/live/prompt.ts), the case records and the step's question: the browser
can't send free text, choose an agent or name an endpoint. Before it forwards a token, the server
verifies it against the tenant's signing keys: a v1 or v2 issuer for the configured tenant, the
Foundry audience, the app's own client ID as `appid` or `azp`, the `user_impersonation` scope and an
object ID. It forwards nothing else: no Work IQ token or assertion passes through the app. It
calls only the project endpoint and the three agent names in its settings, which
[`app/server/config.ts`](../app/server/config.ts) validates at start; an incomplete configuration
stops the container. It keeps no token and logs one value-free `gwm.agent.turn` line per turn: the
`cid`, step, variant, outcome, elapsed time, Foundry's response ID and each tool's IQ, state and time.

The two knowledge-base tools' server URLs pin `api-version` to Terraform's Search API version,
`2026-08-01-preview`, under which `knowledge_base_retrieve` takes `query_variants`: exactly one
string of at most 400 characters. Foundry handles the MCP transport; a direct test call must send
`Accept: application/json, text/event-stream`, or the server answers `406`.

## Foundry agent route

The three variants share a byte-identical `agent.json` (model and description) and
`instructions.md`; only their `tools/` differ.

| Variant | Agent name | Definition | Tools |
| --- | --- | --- | --- |
| GWM assistant – with IQ | `<project>-gwm-with-iq` | [`agents/gwm-with-iq/`](../agents/gwm-with-iq/) | All four |
| GWM assistant – no Fabric IQ | `<project>-gwm-no-fabric` | [`agents/gwm-no-fabric/`](../agents/gwm-no-fabric/) | All but Fabric IQ |
| GWM assistant – without IQ | `<project>-gwm-without-iq` | [`agents/gwm-without-iq/`](../agents/gwm-without-iq/) | None |

Terraform names the agents in its `foundry_agents` output and supplies everything a definition's
`{{placeholders}}` need: the agent deployment and reasoning effort (`agent_settings`), and each
tool's server URL and connection (`foundry_tool_connections` and `fabric_iq_connections`). A tool
holds exactly the fixed MCP keys, never headers, so no definition can carry a credential: each tool
authenticates through its project connection, and the app supplies no per-request input.

### Publish

The runner's `agent` phase renders each definition with
[`foundry_agent.py`](../.github/skills/deploy-platform/scripts/foundry_agent.py) into the exact body
it sends: `definition` (`kind: prompt`, the model, reasoning effort, instructions and tools),
`description` (the display name) and `metadata`, which records the body's sha256 as
`definition_sha256`. It reads each agent's latest version with the deployer's token for
`https://ai.azure.com/.default`, creates a missing agent (`POST /agents`) or publishes a new version
of a changed one (`POST /agents/<name>/versions`), after one `agent-publish` approval that names
them, and reads them back. A rerun with unchanged definitions publishes nothing. To preview a body
offline:

```sh
python3 .github/skills/deploy-platform/scripts/foundry_agent.py validate
python3 .github/skills/deploy-platform/scripts/foundry_agent.py render \
  --source agents/gwm-with-iq --variant with_iq --values <placeholder-values.json>
```

- Keep braces out of the instructions: they stay byte-identical to the Studio line's, where braces
  fail every publish, and Foundry can read `{{name}}` in instructions as a template variable.
- Each tool allows only its reviewed tools (`allowed_tools`) with `require_approval: never`, because
  the app has no approval step. An empty `allowed_tools` would allow everything a server offers, so
  the runner refuses one.
- The *without IQ* variant has no tools and nothing to connect. A prompt agent has no switch for the
  model's general knowledge, so the shared rules keep every variant to the sources it received.

### Invoke an agent

The server sends the prompt as the request's `input` and reads the event stream: `mcp_list_tools`
(the tools each server offers), each `mcp_call` (its server, tool, arguments and output or error),
`oauth_consent_request` (a consent link) and the final message. It passes each call on to the
browser as it starts and ends, and returns the answer, a consent link or a failure with the tool
calls made so far. A server whose tool list holds none of the allowed tools is reported as a failed
`tools/list`: the agent definition and the server disagree on tool names. Each question starts its
own conversation; the `cid` correlates the browser, the server's log and Foundry's run.

### Traces and telemetry

The app's trace panel is the first record: each tool call with its server, tool, state, time and
shortened arguments, and the run's response ID. Every deployment also traces both halves of a turn
to the Application Insights resource `appi-<prefix>` (`terraform output application_insights`), in
the Log Analytics workspace `log-<prefix>` that holds the container's log lines too
([`infra/monitoring.tf`](../infra/monitoring.tf)):

- **The app.** The server ([`app/server/telemetry.ts`](../app/server/telemetry.ts)) records a request
  span for every request but the health probe and, for each question, an `invoke_agent <agent>`
  client span. It carries the step, variant, `cid`, outcome, failure code and Foundry's response ID,
  with each finished tool call as a `gwm.tool_call` event holding its tool, IQ, state and time. Like
  the log line, these spans hold no question, answer, tool argument, token or user identifier.
- **The agents.** The Foundry project's `app-insights` connection turns on Foundry's server-side
  tracing of every run, as the role `responsesapi`: an `invoke_agent <agent>:<version>` span with a
  `chat <model>` span per model call and an `execute_tool mcp_<server label>.<tool>` span per tool
  call, such as `execute_tool mcp_work_iq_mail.fetch`, with their inputs and outputs. Its spans
  record the asking user's Entra object ID as `user.id`.
- **One trace.** The server sends the `invoke_agent` span's W3C trace context (`traceparent`) with
  the request, and Foundry's trace of the run continues it as that span's child. Application
  Insights' transaction view then shows the request, the agent run and its tool calls together; the
  Foundry portal's **Traces** view lists the runs, and finds one by the response ID the app shows.

To find a turn's trace in the workspace by the response ID the app shows, run
`AppDependencies | where Properties["gen_ai.response.id"] == "<response ID>"` and open its
`OperationId`; the app's span also carries the request tag's `gwm.cid`.

Nothing holds an ingestion key: Application Insights accepts only Entra ID, and the app's
managed identity and the Foundry project's identity publish with **Monitoring Metrics Publisher**.
Foundry's prompts, answers, tool definitions and tool arguments and results go to the
`AppGenAIContent` table, which Terraform protects. Only **Privileged Monitoring Data Reader**
holders can read it, in Application Insights or the Foundry portal, and Terraform grants that role
to the deployer alone; the rest of each trace stays readable to the workspace's readers. Traces
appear within a few minutes. They hold the demo's case data and mail, as the trace panel does: never
paste them into issues, logs or commits.

### Time limits

A turn may take 225 seconds (`TURN_TIMEOUT_MS`), inside Azure Container Apps' 240-second request
limit; the heartbeat keeps the connection open while a slow tool runs. Foundry stops waiting for a
single MCP call after 100 seconds. Fabric IQ dominates: `ask_ontology` takes tens of seconds, and a
cold first query takes longer. A Work IQ `fetch` takes a few seconds
([Work IQ mail](#work-iq-mail)). The demo keeps turns short with one Fabric IQ question per answer,
about the client's precomputed `ClientReceipt` rows, an F16 capacity, the separate `agent` model
deployment at low reasoning effort and a warm-up before the audience ([runbook](runbook.md#preparation)).
The rehearsal times every turn against the Studio line's 120 seconds, so both lines meet the same
bar. A longer turn needs an approved design, not a retry loop.

## IQ tools

| Tool file | Server label | Variants | Target | Connection |
| --- | --- | --- | --- | --- |
| `FabricIQOntology.json` | `fabric_iq_client_map` | With IQ | `GwmClientMap` | `fabric-gwm`, as the user |
| `FoundryIQKnowledge.json` | `foundry_iq_knowledge` | With IQ, no Fabric IQ | `gwm-knowledge` | `knowledge-base`, project identity |
| `WebIQPublicContext.json` | `web_iq_public_context` | With IQ, no Fabric IQ | `<project>-public-context` | `public-context`, project identity |
| `WorkIQMail.json` | `work_iq_mail` | With IQ, no Fabric IQ | Work IQ's MCP server: the user's own mail | `work-iq`, as the user (OAuth identity passthrough) |

Each tool's `server_description` is its Studio `modelDescription`, at most 1,024 characters, so both
lines give the model the same guidance; the [evaluation tests](../scenario/evals/README.md) check
it. Work IQ mail is the exception: it names the one path the tool may `fetch`
([Work IQ mail](#work-iq-mail)). The instructions name the tools as *Work IQ mail*, *Foundry IQ
knowledge*, *Fabric IQ client map* and *Web IQ public context*, and the server labels spell the same
names.

### Fabric IQ ontology

`ask_ontology` returns prose and a table of only the properties a question names, in display form,
after `[CIT:<guid>]` markers and `CorrelationId` and `TimeStamp` metadata that aren't citations. A
question across several entities, or a widened one such as "all entities related to" a client, can
fail after 60–80 seconds with "Invalid JSON response from remote MCP server" and an empty reply, even
on a capacity that has run for hours (NORTHSTAR's live transcripts, 4 November 2026). So the
agent asks one question about one entity: the client's `ClientReceipt` rows by `ClientId`, naming
the properties it needs, such as `PaymentId`, `AccountId`, `HolderRole`, `AmountChf` and
`CountsAsMoneyFromOutside`. Those rows already apply the bank's definitions
([GWM Client Map](ontology-knowledge.md#gwm-client-map)), so the model reads results instead of
joining tables, and Fabric returns only what the user may read. The server also offers
`list_ontology_entities` and `list_ontology_rules`, which the agent doesn't allow.

### Foundry IQ knowledge

`gwm-knowledge` runs at `minimal` reasoning effort with extractive output. Search runs the agent's
question against every attached source and returns the matching passages, each with its file's
`doc_url`, in about a second; `medium` effort with answer synthesis took about five. No model runs
inside Search, so the agent writes the answer and cites it as `[F1 §3.2]`-style markers, taking each
document's title, version and section from the passages: a document's first passage holds its front
matter (title, version, library), and every document states its section numbers, such as
`§3.2 Proof of address`. When a passage points to another document's section as the source of a
rule, as shared definitions do, the agent asks that second question itself. Minimal effort takes the
question as a search intent, not a chat message, which is how `verify` asks it.

### Work IQ mail

The mail tool calls Work IQ's MCP server, `https://workiq.svc.cloud.microsoft/mcp`, through the
project connection `work-iq` ([`infra/foundry.tf`](../infra/foundry.tf),
[decision F12](decisions.md#foundry-line-decisions)). It replaced two earlier routes. Foundry's
`UserEntraToken` exchange fails for the Microsoft 365 Mail MCP server (`mcp_MailTools`, decision
F5): every run of an agent with that tool stopped with "ARA OBO token request failed with status
BadRequest", and Entra's sign-in logs show no token request for it, while the same exchange works
for Fabric IQ. A `workIQ` knowledge source in a knowledge base of its own then answered as the
user, but took over 20 seconds a call (decision F10); that route has been removed.

- **As the user.** The connection uses OAuth identity passthrough (`OAuth2`), so Work IQ answers
  only from what the user may read. Its OAuth client is the deployment's registration
  `<project>-work-iq` ([`infra/work_iq.tf`](../infra/work_iq.tf)), which has no other role: a
  public client without a secret, identifier URI or exposed scope, whose only redirect URI is
  Foundry's consent-service URL (`terraform output work_iq` prints it as `oauth_redirect_url`), so
  the connection holds no secret. The registration declares Work IQ's `WorkIQAgent.Ask` and
  Microsoft Graph's `offline_access`; declaring isn't consent. The first question an agent with
  Work IQ asks for a user returns Foundry's consent link
  ([consent for a tool](#consent-for-a-tool)). The user signs in and consents once; Foundry keeps a
  token per user and connection and refreshes it with `offline_access`. The app neither requests
  nor forwards it.
- **Read-only.** Work IQ's MCP server offers 12 tools, including ones that create, update and
  delete items or act. The tool allows only `fetch`, and its description allows one fixed path and
  no action: `/me/messages?$search="<full name>"&$select=subject,from,receivedDateTime,webLink,body&$top=10`.
  A message's received time is the day the demo mailbox was seeded, so the agents date each fact by
  the date its content states and name the author the content gives.
- **Speed.** Measured in DEV from a client in Central US, three runs each, with single-tool agents
  on the `agent` deployment: `fetch` took 3.3 seconds per agent run, 1.2 of them in the tool. The
  server's `retrieve` took 9.2 seconds and `ask` 21.5
  ([decision F12](decisions.md#foundry-line-decisions)). Through the full agents, in single runs,
  each `fetch` span took 2.9–4.1 seconds and returned the seeded messages, and stages `c1.with` and
  `c2.with` took 17.5 and 10.6 seconds, against 42.9 and 41.0 before the switch.
- **Billing.** Each call consumes Copilot Credits under a spending policy that covers the Work IQ API
  and the user. It needs no per-user Microsoft 365 Copilot licence: Work IQ API access is
  independent of that licensing
  ([Microsoft's overview](https://learn.microsoft.com/microsoft-365/copilot/extensibility/work-iq/#access-and-pricing)).

### Planning and the reply format

Foundry IQ and Web IQ both offer `knowledge_base_retrieve`, so their server labels, descriptions
and the instructions keep document questions off the web: the agent uses Web IQ only for public
regulatory context once an approved country guide is found. Ask one question at a time when you
rehearse, as on stage. A large tool result can make the model drop the reply format; the app's
parser tolerates that: without *Sources* and *Steps* headings, the whole reply is the answer
([reply format](architecture.md#reply-format)). Foundry's agent runtime hands knowledge-base results
to the model as `documents` and invites its own `【1:2†source】` citations: in rehearsal, stage 14's
answer cited only that way. The instructions allow only the reply format's markers.

## Web IQ

Terraform ([`infra/web_iq.tf`](../infra/web_iq.tf)) provisions a global `Microsoft.WebIQ/accounts`
resource (kind `WebIQ.Grounding`, SKU `G3`, statistics off) once `web_iq_terms_accepted = true`. It's
Microsoft-hosted and multi-tenant at a public endpoint, without Private Link, VNet integration or
regional residency. Portal onboarding, AppID linking and the key are manual
([getting started](getting-started.md#web-iq)).

After knowledge setup, Terraform adds the knowledge source `<project>-web` (kind `mcpServer` on
`https://api.microsoft.ai/v3/mcp`, only the `web` tool, the key in a write-only `storedHeaders`
`x-apikey` header) as the only source of the knowledge base `<project>-public-context`. The
`WebIQPublicContext` tool queries that knowledge base, so no document question can trigger a web
search. The key is passage-only and rejects other formats with `auth_content_format_forbidden`; a
source can't pin tool arguments, so the retrieval instructions request `contentFormat` passage.

**Public-only queries.** The key is a project credential, not the user's identity, so only
instructions keep client data out: the tool description and the base's retrieval instructions allow
public regulatory context from official regulators, such as `mas.gov.sg`, and never a person's
name, client detail or case ID. The agent calls Web IQ only after it finds an approved country
guide, and labels the result "Public context, not a bank rule". Check the query in the app's trace
panel, which shows each call's shortened arguments, when you rehearse. Don't add a Web IQ tool with
the key, a backend or browser credentials ([routes to re-validate](#routes-to-re-validate)).

**The key.** It enters only as the sensitive, ephemeral input `web_iq_api_key`, through the source's
`ephemeral_body`, so it never reaches tfvars, state or plans; rotate it with
`web_iq_api_key_version`. The runner supplies it from `WEB_IQ_API_KEY` to every non-destroy plan and
apply from knowledge setup on, and refuses an ambient `TF_VAR_web_iq_api_key`. A plan without the
key, such as plain Terraform, would remove the stored key. `verify` makes one billable public-only
search and one cited public-context retrieval, each attempted once; neither shows that the key
belongs to the deployed account, so confirm that yourself. Never put Web IQ credentials on the
deployment application.

## Authorization and failures

### Sign-in

The app's Entra registration (`<project>-gwm-app`) is a single-page application with redirect URIs
for the app's URL and `http://localhost:3000/`, no secret, and one delegated permission: Azure
Machine Learning Services' `user_impersonation`, the resource behind `https://ai.azure.com`. Each
user consents to it at first sign-in, unless an administrator grants it for everyone at the
`api_permissions_url` that `terraform output app` prints. The browser keeps tokens in session
storage. A user also needs a Foundry role on the project to run an agent: Terraform grants the
deploying user **Foundry User**, and the presenter is that user ([decision N14](decisions.md#northstar-decisions)).

### Consent for a tool

The first time Fabric IQ or Work IQ runs for a user, Foundry needs that user's consent to call the
service as them. The stream carries an `oauth_consent_request`, or the tool's error names a consent
link, and the app shows "Authorize your access first" with that link. The user accepts in the new
tab and asks again. Each user does this once per tool; Foundry IQ and Web IQ never ask. For Work
IQ, the user signs in and consents at the link, and Foundry then keeps the user's token for the
`work-iq` connection and refreshes it. `npm run rehearse` stops with exit code 3 at such a link:
the Azure CLI user opens it, accepts and runs it again. A consent lasts until the user or an
administrator revokes it. Foundry can offer the link even where tenant policy doesn't let users
consent; then accepting fails, and an administrator grants the consent for the organization instead
([Microsoft's guide](https://learn.microsoft.com/azure/foundry/agents/how-to/configure-user-delegation#complete-downstream-consent)):
for Work IQ, `WorkIQAgent.Ask` and `offline_access` at the `api_permissions_url` that
`terraform output work_iq` prints.

### Refusals

| Symptom | Cause | Fix |
| --- | --- | --- |
| The app says to sign in again; the server answered 401 | The token expired, or isn't a Foundry token for this app | Reload the page; MSAL signs in again |
| Foundry refused the question (403) | The user has no Foundry role on the project | Grant **Foundry User** through Terraform; never a broader role |
| Foundry can't find the agent (404) | The agent phase hasn't run, or the settings name another project | Rerun `deploy.py up`; compare `terraform output app_settings` |
| A tool call fails with an authorization error | Missing consent, or the user lacks access to that source | Consent through the app's link; check the user's Fabric workspace role or mailbox |
| A Work IQ stage says "Authorize your access first" | The user hasn't yet consented to the `work-iq` connection; Foundry asks each user once | Open the link, sign in and consent as yourself, then ask again. If consenting fails, tenant policy doesn't let users consent: an administrator grants `WorkIQAgent.Ask` and `offline_access` at `terraform output work_iq`'s `api_permissions_url`. Never consent for another user |
| The Work IQ tool fails after the user's consent | No Copilot Credits spending policy covers the Work IQ API and the user | Check the spending policy ([Work IQ](getting-started.md#work-iq)); `verify` makes no Work IQ call, so it can't. Never switch to a shared mailbox or identity |
| `tools/list` failed for a server | The agent allows tool names the server doesn't offer | Compare the server's `tools/list` with the reviewed definition |
| HTTP 429 during a turn | Model quota | Raise `agent_model.capacity` or `chat_model.capacity` within your quota |

Treat consent and authorization failures as blockers, never as empty answers. To locate one, compare
the *without IQ* variant, which calls no tool, with an IQ variant's turn. Never log tokens, switch to
a shared or key-based identity, grant unreviewed roles, relax the server's token checks or recreate
an agent to hide a failure. On stage, follow the [runbook](runbook.md#recovery).

## Local development boundary

`npm run dev` serves the walkthrough at `http://localhost:3000/` with the same server, against the
deployment that `.env.local` names ([app development](development.md#app-development)). Sign-in
works only on a registered redirect URI: the deployed app's URL or `http://localhost:3000/`. In a
Codespace, open the forwarded port through VS Code's local forwarding, so the browser shows
`localhost:3000`; the `*.app.github.dev` address isn't registered. Keep Codespaces ports private,
and never register a public tunnel's address.

## Evidence required for a ready shell

| Gate | Required evidence |
| --- | --- |
| DEV | The runner's `verify`: ingestion; a `fabricOntology` reference with live data (`PAY-0328-02` into `100-5820`) through the check-only knowledge base ([ontology and knowledge](ontology-knowledge.md#supply-the-end-users-identity-at-query-time)); a cited `indexedOneLake` reference from `gwm-knowledge`; an authenticated Web IQ search and a cited public-context retrieval; administrator consent for the Work IQ registration's `WorkIQAgent.Ask` and the `work-iq` connection with its registered redirect URL, checked without a Work IQ call |
| Agents | The runner's `agent` phase reads back all three agents with their reviewed definitions' digests |
| App | The `app` phase: the container answers its health check and serves this deployment's sign-in registration |
| App to agents | Each variant answers a walkthrough question through the app as the signed-in user, and the trace panel shows the run's response ID |
| Sources | Each tool answers through the app as the trace panel shows: `GwmClientMap` `ClientReceipt` rows as the user, citations from `gwm-knowledge` with a public-only web query, and `work_iq_mail`'s `fetch` returning the user's own mail by the client's name, after the user's consent. A document is never a live fact. |
| Replies | Every walkthrough step returns a Markdown answer with markers, *Sources* and *Steps* within 120 seconds, with the key facts in [`rehearsal.v1.json`](../scenario/evals/rehearsal.v1.json): `npm run rehearse` checks them |
| Authorization | Missing consent, expired sign-in or denied access is an explicit failure, never an answer from another source |
| Isolation | A second user can't reuse the first user's conversation, evidence or consent |
| Repeatability | Rerunning the runner creates no second agent version, image, app, registration, state or bootstrap job |

The runner reports **DEV ready**, **agents ready** and a healthy app; an answer from each variant
through the app gives **app verified for one user**; none is a ready shell. With one account
([decision N14](decisions.md#northstar-decisions)), isolation can't be shown: report the shell as
verified for the presenter, with isolation not demonstrated. Keep evidence private. A deployed
resource, catalog entry, cached sign-in, plausible answer or the preflight's `candidate` result is
not evidence.

## Routes to re-validate

`main` uses only the route above. Re-test another only
in an explicitly chosen environment, and keep this one until a replacement passes every gate.

| Route | Status | Re-test when |
| --- | --- | --- |
| Foundry IQ and Web IQ knowledge bases as the user | Not available: Foundry's MCP connection to a knowledge base uses the project identity | Foundry documents a per-user connection for knowledge-base MCP endpoints |
| Work IQ Mail MCP (`mcp_MailTools`) as the user, with `UserEntraToken` | Blocked: Foundry fails every token exchange for it with "ARA OBO token request failed with status BadRequest" | Foundry's exchange works for Agent 365 servers; then compare its speed with Work IQ's `fetch` |
| The Work IQ MCP server with `UserEntraToken` or `AgentOnBehalfOfUser` | Not chosen: Microsoft doesn't support `UserEntraToken` for this server, and `AgentOnBehalfOfUser`, in preview, needs the agent endpoint's agent-blueprint authorization, which would change the app's sign-in ([decision F3](decisions.md#foundry-line-decisions)) | Microsoft supports `UserEntraToken` for it; for `AgentOnBehalfOfUser`, a reviewed change to sign-in |
| Managed Runtime app -> Foundry Agent Service connector (`shared_azureagentservice` / `InvokeAgent`) | Previously blocked: `IDX10609: Decryption failed` before reaching Foundry | A Managed Runtime release or public issue microsoft/PowerAppsCodeApps#318 reports a fix |
| Hosted agents | Not needed: the agents need no code | A step needs custom orchestration |
| Web IQ as an agent tool with its key, or as a source of `gwm-knowledge` | Not chosen: the key would act for every user, and any document question could trigger a web search | For the tool, Web IQ offers a per-user connection; never as a `gwm-knowledge` source |
