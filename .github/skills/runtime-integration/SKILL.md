---
name: runtime-integration
description: Preflight the shipped Foundry agent and Azure Container Apps route, prove its remaining readiness evidence, or re-validate a blocked agent route in an explicitly chosen derived project. Use before promising an end-to-end IQ shell. Distinguish deployed resources from authenticated, data-backed readiness; never provision as template maintenance.
---

# Prove the runtime path first

Read `AGENTS.md`, `docs/runtime-integration.md`, `docs/development.md` and
`docs/ontology-knowledge.md`. This is a bounded integration procedure, not a
deployment wrapper. The `deploy-platform` runner's `agent` and `app` phases publish
the three Foundry agent variants and deploy the app; use this skill for the
preflight, the remaining shell evidence and the re-validation of blocked routes.

## 1. Choose the proof target

Require an explicitly chosen derived repository, reviewed revision, execution
host, Azure subscription/tenant and region. A disposable proof still creates
billable resources and Entra registrations. Do not borrow another project's
resources, connections or state without approval. Never reuse a different deployment's state.

Keep commands, configuration edits and state on that host. Use `deploy-platform`
for infrastructure, Fabric bootstrap, the agents and the app, preserving its
consent, saved-plan and state gates. A local single-user proof needs explicit
state-retention acceptance; team/CI use requires secured remote state.

## 2. Check the actual native route

Run from the selected checkout, supplying the chosen values:

```sh
python3 .github/skills/runtime-integration/scripts/preflight_runtime.py \
  --repository "<owner>/<derived-repository>" \
  --subscription-id "<chosen-subscription-guid>" \
  --tenant-id "<chosen-tenant-guid>" \
  --location "<chosen-region>"
```

The helper only reads native metadata. It checks the repository, Node, Git and
Azure CLI versions, the selected Azure user/tenant, the tenant's Microsoft
Foundry API principal (Azure Machine Learning Services) and its enabled
`user_impersonation` scope, and that the region offers Foundry accounts,
Container Apps environments and container registries. It does not sign in,
register a provider, write configuration, read state, retrieve a secret or
provision, and it never prints native authentication output. A failed probe
must be investigated; no empty result is an acceptable fallback.

It also checks Fabric's authoritative regional CU quota before any provisioning,
in `--fabric-location` (default: `--location`). Supply `--fabric-capacity-sku`
for the SKU you'll deploy, such as the example configuration's F16. Require the
available CUs to cover that exact SKU; zero or unknown quota is not "unlimited".
Model quota, Search's new-service capacity and ACR Tasks still need their own
checks; the deployment runner's preflight checks model quota. Keep one common
region by default; service-specific overrides require approval and a fresh full
plan, especially after a partial deployment.

Treat `status: "candidate"` as permission to investigate this route, **not**
application readiness or permission to provision. `fabric_git_token_available`
reports only environment-variable presence, never permission or write access.

## 3. Verify the deployed boundary

After the runner's `app` phase, confirm what it reported, read-only:

- `terraform -chdir=infra output app` names the URL, the image tag and the sign-in
  registration; `/healthz` answers and `/api/config` returns that registration's
  client ID. The image tag equals the content digest of the committed app files.
- The container app's environment matches `terraform output app_settings`: one
  project endpoint and the three agent names. It holds no secret.
- The registration is a single-page application with only the app's URL and
  `http://localhost:3000/` as redirect URIs and only the Foundry API's delegated
  `user_impersonation` permission.

A healthy container is not an answered question.

## 4. Prove identity, retrieval and isolation

Sign in to the app as the user under test, in a normal browser on the app's URL
(or `localhost:3000` through private forwarding). Never copy a token into a
prompt, tool argument, configuration file, log or chat.

- **Each turn runs as the user.** The server forwards only a token whose issuer,
  audience, tenant, client and scope it verified; its tests prove the refusals.
  Never relax the checks to make a call pass.
- **Consent.** The first Fabric IQ call and the first Work IQ call each return a
  consent link, which the app shows as "Authorize your access first". The user
  accepts it personally; Work IQ then runs as that user through the `work-iq`
  OAuth connection, and the app forwards only the user's Foundry token. Report a
  missing consent as required user action, never as an empty answer, and never
  accept it for them.
- **Sources.** Prove each tool through the app's trace panel and the reply: the
  `fabric_iq_client_map` call returning `GwmClientMap`'s `ClientReceipt` rows as
  the user, `foundry_iq_knowledge` citations from `gwm-knowledge`, a public-only
  `web_iq_public_context` query and `work_iq_mail`'s `fetch` returning the user's
  own mail by the client's name. Foundry IQ and Web IQ run as the project
  identity by design
  ([decision F4](../../../docs/decisions.md#foundry-line-decisions)); say so when
  you report.
- **Tool names.** If a server's `tools/list` is reported as failed, the agent's
  `allowed_tools` and the server disagree. Compare the server's tool names and
  change the reviewed definition; never widen the allow-list to all tools.
- **Time.** Record each turn's time, or run `npm run rehearse`. A turn that
  exceeds the app's 225 seconds, or a tool call that Foundry stops after 100
  seconds, is a blocker to report, not a reason to add retries or a backend.

Application Insights holds each turn as one trace: the app's request and
`invoke_agent` spans, continued by Foundry's spans of the run. The Foundry
portal's **Traces** view finds a run by the response ID the app shows. Foundry's
trace content is in the protected `AppGenAIContent` table, which only the
deployer reads; never widen that role, and never paste traces into issues, logs
or commits.

Require all evidence in `docs/runtime-integration.md` before saying **shell
ready**. With one account, report the shell as verified for the presenter, with
isolation not demonstrated. If the route cannot preserve the required identity,
report the blocked capability and request an explicit design decision; do not
add a custom backend, a credential or a tenant policy change as a workaround.
