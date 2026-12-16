---
name: scenario-authoring
description: Add or adapt a domain workflow using the template's fixed Fabric, knowledge, Foundry agent and app artifact contract. Use for a new PoC scenario, ontology/seed work package, governed documents, agent instructions or explicit IQ opt-ins. Do not redesign the platform, agent route or app shell.
---

# Author a scenario without redesigning the shell

Read `AGENTS.md`, `docs/development.md#change-the-scenario`, `docs/runtime-integration.md` and
the current project diff. Use `fabric-workspace` for native item/identity rules
and `deploy-platform` only for an explicitly requested deployment.

## Freeze the small domain contract

Resolve the question/workflow, stable business keys, table grain, field types,
calculation ownership, relationships, authoritative document versions and
expected source-backed result. Reuse choices the user supplied. Ask one focused
question for a genuine missing behavioral/design decision, not branding or
folder preferences already prescribed by the template.

Keep the canonical homes: `infra/`, `workspace/`, `scenario/data` (the table
contract, fixtures, case records and mail templates), `scenario/knowledge/gwm`,
`scenario/workflows` (the `gwm` package and the payload generator),
`scenario/evals`, `agents/gwm-with-iq`, `agents/gwm-no-fabric`,
`agents/gwm-without-iq`, `app/src/walkthrough` and `app/src/live`. Do not create
competing root tool/evaluation/service trees or silently add a backend/channel.
Everything is fictional Woodgrove: never write a real customer or bank name. A
different ontology receives new identities; do not turn the sample binder into
unrestricted text substitution.

## Produce one complete work package

1. Author the lakehouse, all native ontology TMDL parts, seeder, schema-specific
   binder and deployment plan together. Preserve native `.platform`/lineage
   identities, executable parameter cells and target-local discovery.
2. Make fictional fixtures reproducible. Put deterministic business calculations
   in governed data/workflow logic, not model instructions. Notebook deployment
   must carry its reviewed payload; repository modules are not a Fabric runtime.
3. Add reviewed Markdown documents under `scenario/knowledge/gwm/<folder>/`,
   with front matter whose `folder` and `status` fit the file's folder and
   numbered section headings agents can cite. The seeder writes every document;
   the Terraform `knowledge_folders` sources decide which folders count, so keep
   drafts and archived versions in their own folders. Never index golden
   answers or raw bundles.
4. Reuse existing Search sources/base lifecycle and register bound physical
   DEV items through the same approved knowledge stage. Do not create duplicate
   resources from a product plugin.
5. Adapt the shared instructions and tool descriptions in all three agent
   variants together: their `agent.json` and `instructions.md` stay
   byte-identical, only `tools/` differ, and the instructions stay under 8,000
   characters, hold no braces and restate no document content. Keep every MCP
   tool read-only, with its exact `allowed_tools` and no approval step. Replies
   stay Markdown with source markers, then *Sources* and *Steps*; change the
   scripted answers in `app/src/live/` and the walkthrough stages in
   `app/src/walkthrough/` with them, on the app's existing server, protocol and
   failure states, preserving source authority and per-user identity.
6. Keep each deciding fact in exactly one source, so the contrasts stay honest:
   the joint account only in Fabric data, the Singapore rules only in the
   country guides and Elena's move only in mail, never in the case records.
   Put each step's expected key facts in `scenario/evals/`. A static fixture is
   not a live model/retrieval proof.

Review the whole dependency graph, not only YAML syntax. Additional graph,
semantic-model and data-agent consumers need their own explicit binding,
refresh/materialization and bounded readiness actions.

## Keep operations and claims bounded

Repository edits/static checks require no live cloud execution. Live work
requires the chosen derived target, reviewed revision, one host/state, exact
plan approvals and the native runtime identity. Never execute a notebook or
deployment test as template maintenance.

Prove the native agent/app route before saying the scenario shell is ready.
An allowed catalog, healthy connection record, green build or SDK-only smoke
is insufficient. Native OBO/decryption, denied-source and safety-service errors
remain blockers; never switch identities, expose tokens or recreate a partially
registered app to get a plausible answer.

Use product skills from `docs/development.md#tooling` for opted-in capabilities, but
retain repository ownership/approval rules. Unsupported capabilities stop for
a design decision rather than becoming scenario-specific improvisation.
