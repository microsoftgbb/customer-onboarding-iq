---
name: fabric-workspace
description: Edit and review Fabric Git items, notebooks, the GWM client map's ontology binding and deployment plans. Use when checking hardcoded workspace references, renaming items, bootstrapping DEV, troubleshooting binding, or promoting a reviewed release through native Fabric pipelines.
---

# Work with portable Fabric items

Read `AGENTS.md` and `docs/ontology-knowledge.md`. Separate repository edits/static checks from live operations. Never deploy or execute notebooks to validate template maintenance.

## Review or customize definitions

1. Inspect `.platform` metadata, deployment-plan group/action references, notebook parameter cells and TMDL together. Preserve logical IDs across environments; do not confuse them with physical workspace/item/SQL endpoint GUIDs.
2. Classify literal values before changing them. Display names (`GwmData`, `GwmClientMap`, `SeedGwm`, `BindGwm`, `VerifyGwm`, `GwmBootstrap`), `dbo`, contract table/column names, lineage tags, `GwmDataLakehouse` and `BootstrapBinding = gwm-v1` are the scenario contract, not leaked deployment configuration. Service/schema URLs are public API contracts, not a deployment target.
3. Keep a fresh template's notebook dependencies empty and its ontology tables without partitions/physical source expressions. Resolve runtime workspace identity and lakehouse IDs in Fabric. Never copy exported DEV attachments, SQL hostnames or OneLake GUID URLs into the reusable template.
4. If renaming items, update `.platform` display names, every notebook's parameter defaults, plan parameters/group dependencies, the runner's `SCENARIO` descriptor in `deploy.py`, relevant messages, the data guide and docs together. Keep folder names understandable and preserve each item's logical ID. Do not rename entity/table mappings or replace lineage tags as a branding operation.
5. For a genuinely different ontology, use its own logical ID, explicit source mappings and binding action. The binder deliberately refuses unknown partitions/expressions; do not weaken that check into a general find/replace engine.
6. Generated `# BEGIN/END GENERATED coiq:<block>` sections in notebooks come from `scenario/workflows/build_fabric_payloads.py`; never edit between the markers. After changing the contract, fixtures or rules, run it and keep `--check` clean. `scenario/workflows/tests/test_workspace.py` holds the ontology TMDL, binder constants and plan references to the table contract.
7. Preserve executable `# PARAMETERS CELL` delimiters. A Markdown heading or language-metadata tag is not a Fabric parameter cell. Keep secrets out of notebook metadata and plan parameters.
8. Preserve insert-only seeding and document writing, schema/non-Delta checks, the read-back verification, current-workspace GUID paths, one seeder per workspace and the explicit Boolean opt-in outside `*-dev`/`*-test`. `SeedGwm` writes every corpus document, drafts and archive included, to `Files/gwm/`; the Terraform folder sources decide which folders count, so never filter the corpus in a notebook. Do not turn bootstrap into drift reconciliation or delete existing content. No notebook replaces rows or documents; the scenario keeps no demo state in Fabric.
9. Preserve the binder's item-generation/logical-ID/entity-marker checks, source lineage tag, scoped SQL refresh results, business-rule round-trip check, bounded polling, throttling handling, unrelated definition parts and unchanged-rerun behavior. Authoring and deployment must be serialized because `updateDefinition` has no conditional-write header.

Parse changed Python and JSON locally, and check that every plan logical ID resolves to the intended `.platform` item. Check group dependencies and every notebook parameter name, not merely YAML syntax. Do not execute notebooks outside the authorized Fabric runtime.

## Bootstrap or promote only when explicitly requested

Confirm the derived repository, reviewed commit, target workspace and caller identity. The runner's `bootstrap` phase imports DEV definitions through native Fabric APIs by default, without a PAT. Git sync is opt-in with `fabric_git_enabled = true`; follow `docs/ontology-knowledge.md#bootstrap-and-binding`. This skill is not an unattended deployment wrapper.

- Run the bundled binder as an authorized Fabric **user**. Service-principal NotebookUtils tokens lack the required scopes; unattended authentication needs a separately designed flow, not a token fallback.
- Attach the reviewed plan explicitly for every operation. Native imports and Git updates use the plan's logical ID (`ByLogicalId`); pipeline deployments use its physical item ID (`ByItemId`). Keep required API fields, poll to completion and surface failed actions.
- Review generated DEV bindings before promotion; export reviewed definitions or commit through source control when Git is enabled. Native pipelines copy live definitions, not a Git checkout or data; freeze the source. Rebind each target to its own lakehouse and verify readiness before exposing it.
- Preserve `ONT_*` binding pins as described in the ontology guide: the SQL database pin is the lakehouse display name, not the SQL endpoint GUID. Bind through the lakehouse's SQL analytics endpoint (`Sql.Database`): Fabric keeps the pins only in that form, strips them from a OneLake (`AzureStorage.DataLake`) expression, and graph materialization needs them. Git-normalized zero/logical IDs and workspace-name placeholders are not runtime readiness evidence.
- Treat target-binding differences separately from business-model revisions. Do not overwrite them with DEV values. Do not automatically delete orphans or resolve Git deletions/conflicts in favor of the incoming source.
- Keep PROD infrastructure/approvals and its non-demo release plan in the derived project. Do not weaken the demo seeding guard.

After successful DEV binding, use physical DEV lakehouse/ontology GUIDs for Terraform's knowledge stage. Native `fabricOntology` retrieval needs the end user's Search-audience token; Search/Foundry managed identities do not substitute for it. Validate `fabricOntology` activity/references and denied access, not just an answer reproduced from the data guide.

Keep SQL metadata, indexing, graph materialization and semantic-model refresh distinct. The binder refreshes only the modeled tables; add explicit bounded readiness actions for additional consumers instead of assuming seed completion makes everything ready. This scenario has no graph; materializing an ontology's graph is a reviewed portal step (Manage graph), not a runner action.
