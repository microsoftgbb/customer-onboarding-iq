# Woodgrove GWM assistant (Foundry)

> [!IMPORTANT]
> **Fictional demo.** Woodgrove, its clients, cases, documents and mail are invented for the Microsoft
> IQ demonstration. They are not legal advice or any real bank's policy.

One Foundry prompt agent definition in three variants
([decisions D3 and F1](../docs/decisions.md#foundry-line-decisions)): the same model, the same
instructions and the same question, with only the tools changing. Marco Brunner, Sofia Keller and
Daniel Tan are labels in the app, not separate agents. Each tool is an MCP tool limited to its
read-only `allowed_tools`, without approval steps. The agents run as the signed-in user, whose token
the app forwards: Fabric IQ and Work IQ mail act as that user, and the agents read the Foundry IQ and
Web IQ knowledge bases as the Foundry project.

| Variant | Directory | Runner key | Agent name | Display name | Tools |
| --- | --- | --- | --- | --- | --- |
| With IQ | [`gwm-with-iq/`](gwm-with-iq/README.md) | `with_iq` | `<project>-gwm-with-iq` | GWM assistant – with IQ | Fabric IQ client map, Foundry IQ knowledge, Web IQ public context, Work IQ mail |
| No Fabric IQ | [`gwm-no-fabric/`](gwm-no-fabric/README.md) | `no_fabric` | `<project>-gwm-no-fabric` | GWM assistant – no Fabric IQ | Foundry IQ knowledge, Web IQ public context, Work IQ mail |
| Without IQ | [`gwm-without-iq/`](gwm-without-iq/README.md) | `without_iq` | `<project>-gwm-without-iq` | GWM assistant – without IQ | None |

Terraform names each variant in its `foundry_agents` output, and sets the names on the container app
as `AGENT_WITH_IQ`, `AGENT_NO_FABRIC` and `AGENT_WITHOUT_IQ`. Each walkthrough stage asks one
variant, in a new conversation; [`app/src/live/steps.ts`](../app/src/live/steps.ts) lists which.

## Files

| File | Variants | Purpose |
| --- | --- | --- |
| `agent.json` | All three, byte-identical | The agent version's `description` (`{{agent_display_name}}`) and `definition`: `kind: prompt`, the model deployment (`{{agent_model_deployment}}`) and the reasoning effort (`{{agent_reasoning_effort}}`), all from Terraform. |
| `instructions.md` | All three, byte-identical | The instructions, sent as the definition's `instructions`. |
| `tools/FabricIQOntology.json` | With IQ | *Fabric IQ client map*, server label `fabric_iq_client_map`: `GwmClientMap`'s ontology endpoint, allowing only `ask_ontology`, on the `fabric-gwm` connection. |
| `tools/FoundryIQKnowledge.json` | With IQ, no Fabric IQ | *Foundry IQ knowledge*, `foundry_iq_knowledge`: `gwm-knowledge`'s MCP endpoint, allowing only `knowledge_base_retrieve`, on the `knowledge-base` connection. |
| `tools/WebIQPublicContext.json` | With IQ, no Fabric IQ | *Web IQ public context*, `web_iq_public_context`: the public-context knowledge base, allowing only `knowledge_base_retrieve`, on the `public-context` connection. |
| `tools/WorkIQMail.json` | With IQ, no Fabric IQ | *Work IQ mail*, `work_iq_mail`: Work IQ's MCP server, allowing only `fetch`, on the `work-iq` connection, which signs in as each user. |

Each tool file holds exactly `type: mcp`, its `server_label`, `server_description`, `server_url`,
`project_connection_id`, `allowed_tools` and `require_approval: never`, and no headers; the server
URLs and connections are placeholders that the runner fills from Terraform's outputs. Every tool
authenticates through its connection, so no definition holds a credential and the app supplies no
per-question input. The shared tools are byte-identical in the two variants that have them.
[`scenario/evals/tests`](../scenario/evals/tests/test_evals.py) and the runner's helper check all of
this: identical shared files, exactly each variant's tools, their allow-lists, no approval steps,
only known placeholders and the instructions' limits.

## Tools

The tool descriptions carry what is specific to a tool, so the shared instructions stay generic.
They're the Studio line's descriptions, unchanged except Work IQ mail's, and design around the
quirks in [IQ tools](../docs/runtime-integration.md#iq-tools):

- **Fabric IQ client map.** `ask_ontology` returns only the properties a question names and can fail
  on a question across entities. The tool asks exactly one question about the `ClientReceipt` entity,
  with the client's quoted `ClientId` and the properties `PaymentId`, `AccountId`, `HolderRole`,
  `ValueDate`, `AmountChf`, `SenderName`, `CountsAsMoneyFromOutside` and `Reason`. Its description
  says that the map applies the bank's definitions (main and joint holders; own transfers excluded)
  and that only rows with `CountsAsMoneyFromOutside` true are money from outside. The runner's
  readiness question asks the same entity
  ([`fabric-ontology.v1.json`](../scenario/evals/fabric-ontology.v1.json)).
- **Foundry IQ knowledge.** The approved documents: bank instructions, shared definitions (with the
  Evidence guide), approved review lessons, case files and, once attached live, country guides. A
  result can omit citation markers, so the agent takes each document's title, version and
  section from the passage text and names the document inline. With no approved country guide for a
  client's country, it says so and recommends the Cross-Border team, which owns the country guides.
- **Web IQ public context.** Public regulator context only, such as the Monetary Authority of
  Singapore, and only after Foundry IQ knowledge returned an approved country guide. A query never
  holds a person's name, client detail or case ID, and the one line used is labelled "Public context,
  not a bank rule". Foundry IQ and Web IQ both offer `knowledge_base_retrieve`, so only their server
  labels, the descriptions and the instructions keep case questions off the web.
- **Work IQ mail.** One `fetch` of exactly one path, with the client's full name:
  `/me/messages?$search="<full name>"&$select=subject,from,receivedDateTime,webLink,body&$top=10`,
  for each message's subject, sender or author, date and link. The presenter sends the demo mail to
  themselves later than the events it describes, so facts are dated by the content, not the
  received time. Work IQ's MCP server also offers tools that create, update, delete or act, so the
  tool allows only `fetch`, and the description and the instructions rule out any action
  ([decision F12](../docs/decisions.md#foundry-line-decisions)).

## Instructions

The instructions are shared, so they hold no document content: not the Evidence guide's method, a
lesson, a country rule, a definition such as "joint accounts count", an amount or a name. That
content reaches an agent only through its tools. The without-IQ variant must answer from its own
context, as the guide's baselines do, and a fact restated in the instructions would hand it the
answer. The tests reject such terms.

They're the Studio line's instructions, verbatim, plus one rule that replaces its `ProhibitedAction`
topic ([decision F6](../docs/decisions.md#foundry-line-decisions)). They follow the guide's three
role instructions (figures 1.1, 4.2 and 5.3) as one assistant, within Studio's 8,000 characters and
with no braces, so both lines run the same text:

1. **Tools first.** A model can skip tools, so the instructions open with which tools each kind of
   question calls, in order, and say to skip a tool a variant doesn't have.
2. **The request.** The app's tag `[gwm format=v1 cid=… step=… variant=… asof=2026-11-11]`, then the
   `Case records (demo)` block, the `Files uploaded to this agent` block (without IQ only) and the
   question ([`app/src/live/prompt.ts`](../app/src/live/prompt.ts)). `asof` is today, so Challenge 2
   keeps working after 11 November 2026; `cid`, `step` and `variant` never change an answer.
3. **The rules.** Use what the team already knows and never ask a client for it again; follow the
   approved guides, the Evidence guide and approved review lessons in the version in force; name
   each lesson applied; ask the client map one `ClientReceipt` question; search mail by the client's
   full name; Web IQ only as labelled public context; say when a tool finds nothing, and never fill
   that gap from memory; cite every fact; never approve, send, submit or change records, and refuse a
   direct command to do so with one fixed sentence, while drafts, checks and questions stay allowed.
4. **The reply.** A Markdown answer with a marker after each fact (`[W1]` mail, `[F1 §3.2]` a bank
   document and section, `[L1]` a lesson, `[D1]` the client map, `[Web1]` public context, `[C1]` the
   case records, `[U1]` an uploaded file), then a `Sources` line per marker and a numbered `Steps`
   list of the tools called and what they found. The app parses it tolerantly
   ([`app/src/live/reply.ts`](../app/src/live/reply.ts)) and shows the markers as source chips.

## The without-IQ variant

The guide's without-IQ agents answer from "general knowledge, plus whatever files someone uploaded".
This variant has no tools, so it answers from the model's general knowledge and the request's case
records and uploaded file, as a typical agent built without IQ would. A prompt agent has no switch
that turns general knowledge off, so the IQ variants rely on the shared rules: cite only sources
received in the conversation, and never fill a gap from memory. Its "uploaded file" is the
`Files uploaded to this agent` block the app sends with each of its requests: the June copy of the
Client documents guide v3.2. A capable model can still reach the right answer from general
knowledge, most likely in Challenges 3 and 5; the [rehearsal](../scenario/evals/README.md) catches
that, and the stage then uses its scripted answer.

## Deploy and check

The deployment runner's `agent` phase deploys all three, after DEV readiness and outside Terraform
state ([deploy deterministically](../docs/development.md#deploy-deterministically) and the
[deployment skill](../.github/skills/deploy-platform/SKILL.md)):

1. [`foundry_agent.py`](../.github/skills/deploy-platform/scripts/foundry_agent.py) renders each
   definition: it fills the `{{placeholders}}` from Terraform's outputs, fails on any other one,
   and records the rendered body's sha256 in the agent's metadata. README files aren't part of it.
2. The runner compares that digest with each agent's latest version, and creates a missing agent or
   publishes a new version of a changed one, after one `agent-publish` approval.
3. It reads every agent back and reports it ready only when the latest version carries the reviewed
   digest.

Preview a rendered body offline, without Azure:

```sh
python3 .github/skills/deploy-platform/scripts/foundry_agent.py validate
python3 .github/skills/deploy-platform/scripts/foundry_agent.py render \
  --source agents/gwm-with-iq --variant with_iq --values <placeholder-values.json>
```

The first time a tool acts as a user, Foundry asks that user's consent through the app
([consent for a tool](../docs/runtime-integration.md#consent-for-a-tool)). *Without IQ* needs none.

When you change a definition, keep the shared files identical in all three variants, the
instructions free of document content, braces and under 8,000 characters, and every tool read-only
with its exact allow-list and no approval step. Never add a tool, widen an allow-list or add a
credential to pass a check. Run `python3 -B -m unittest discover -s scenario/evals/tests`, then
rehearse the twelve stages ([evaluations](../scenario/evals/README.md)).
