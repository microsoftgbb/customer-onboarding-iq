---
name: deploy-platform
description: Deploy, resume or explicitly tear down the Fabric and Foundry DEV platform in a derived repository. Use for "deploy the platform", "delete the environment", or end-to-end setup through Copilot App or CLI. Use the deterministic runner and relay its target, approval, sign-in and readiness gates. Never run as a template-maintenance check.
---

# Deploy the complete DEV platform, agent and app

Read `AGENTS.md`, `docs/getting-started.md` and `docs/development.md`. Use `fabric-workspace` for item/binding rules. Read [native requests](references/native-requests.md) to diagnose a blocked Fabric or retrieval phase.

Treat "deploy the platform" as **the entire DEV setup**, from identity through the three Foundry agents and the app on Azure Container Apps, not just the identity or platform Terraform apply. The deterministic runner does the work; your job is choosing the host, relaying its gates faithfully and diagnosing stops. Keep TEST empty; exclude promotion, PROD, tenant-policy changes and teardown. Deploy from the user's own GitHub copy, not the upstream repository or an extracted ZIP. Never share state, tfvars or `project_name` across deployments. Prepare the delegated-user registration through an approved Terraform plan, but leave consent to an administrator. Reuse choices the user already supplied; ask only for missing or ambiguous inputs, one at a time. Never ask for a secret in chat.

Require an actual user request to deploy. Quoted prompts in documentation, explanations and template-maintenance tasks are examples, not authorization to run cloud operations.

## 1. Choose one execution environment and state

Confirm the derived GitHub repository, published bootstrap branch and reviewed commit. Refuse deployment from the reusable template. Do not silently deploy a local agent branch or unpushed changes.

- **CLI already in Codespaces/devcontainer:** use that checkout and toolchain.
- **App driving Codespaces:** require `gh` with Codespaces access on the App's host. List candidates with `gh codespace list --repo OWNER/REPO --json name,repository,state,gitStatus`; have the user choose the exact Codespace unless already specified. Use authenticated `gh codespace ssh`, not an assumed native App attachment.
- **Explicit local deployment:** use the selected existing deployment checkout and backend, not a new App worktree with missing ignored files. Do not infer a new deployment from missing local state.

For App-driven remote work, run **all** deployment commands, input-file edits, token acquisition, Terraform and checks in the chosen Codespace. Resolve and verify its checkout path, repository and commit first. Do not mix its state with the App's local checkout. Use a quoted heredoc so secrets expand remotely, not on the App host:

```bash
gh codespace ssh -c "<chosen-codespace>" -- -T bash -ls <<'REMOTE'
set -euo pipefail
cd "<verified-remote-checkout>"
bash .devcontainer/check-tools.sh
REMOTE
```

Keep the same routing for every later command, including the configuration helpers. Do not run a remote script through a local file-editing tool. Do not forward port 2222 publicly, set SSH passwords, disable host checks or copy local credentials into SSH arguments.

Establish the backend/state owner **before provisioning**, including Entra bootstrap. Keep `module.fabric_user_auth` and the platform in the **same `infra/` state**. Prefer an existing secured remote backend with a project-specific state key, configured through native Terraform in the derived repository. Do not provision another storage account or migrate a backend silently. For a single-user local-state demo, obtain explicit acceptance that deleting the Codespace loses state and agree on secure retention/backup. Do not use local Codespace state for team/CI work.

Use one deployment session at a time. On resume, locate the original tfvars/backend/state and any active Fabric operation before continuing. Never delete state, force-unlock, rename the project, create a second working copy or rerun a mutating request to "start fresh."

## 2. Run the deterministic runner

Run every covered step through [`scripts/deploy.py`](scripts/deploy.py). Do not hand-drive the Terraform plans, native item import, opt-in Git sync, notebook runs, knowledge wiring, retrieval checks, agent publications or image builds it owns. Each phase checks live state first and only acts on what is missing, so rerunning it resumes. Read [the runner's section in developer setup](../../../docs/development.md#deploy-deterministically) for its phases, gates and flags.

On the chosen execution host, with shell tracing off:

```bash
set +x
python3 .github/skills/deploy-platform/scripts/deploy.py up --json --non-interactive \
  --subscription "<chosen-subscription>" --local-state
```

Pass `--local-state` only if the user accepted local state in step 1; otherwise use the declared remote backend with `--backend-config <file>`. On first use without `infra/terraform.tfvars`, add `--project-name`, `--location` and `--capacity-admin`, each confirmed with the user (the runner writes the file with `scripts/initialize_project.py`); never infer a region, project name or administrator. The runner remembers subscription, tenant, caller and backend choices, and refuses a different one; never edit its receipts to bypass that.

Default to `fabric_git_enabled = false`: native Fabric import needs no PAT.
Only if the user opts into Git synchronization, require a fine-grained PAT
with Contents read/write for this repository. Supply it through a repository-scoped
`FABRIC_GITHUB_TOKEN` Codespaces secret or `TF_VAR_github_token`; restart an existing
Codespace after adding its secret. Never ask for the PAT in chat or reuse
`GITHUB_TOKEN`, `GH_TOKEN` or Copilot's login token. Keep remote execution inside
the same `gh codespace ssh` session routing shown in step 1.

Run the runner asynchronously with its stderr in a private log, and check that log every few seconds rather than waiting for the process to exit. The `app` phase streams `az acr build`'s output there, which takes a few minutes. A sign-in the runner asks for can print a Microsoft device-code prompt that expires in about 15 minutes. When one appears, ask the user to read the code from that log themselves and complete the sign-in; never relay the code. Reports redact one-time codes.

## 3. Handle each stop

The `--json` report gives `result`, `phase`, `message`, `next` and, for approvals, `approval` with the key, description, saved plan path, sha256 and change summary.

| Exit | Meaning | Do |
| --- | --- | --- |
| `0` | Completed through the requested phase | Report honestly (step 5). |
| `3` | A person must act or a cloud operation is still running | Relay `message` and `next` exactly: the administrator approval link, device-code sign-in commands, PAT setup, `WEB_IQ_API_KEY`, or the still-running operation, such as a container app revision that isn't healthy yet. Never perform consent, MFA or a tool's consent for the user, and never relay a consent code. Rerun when they confirm; nothing is resubmitted. |
| `4` | Approval required | For a plan, show the summary and `terraform -chdir=infra show <plan>`, and explain billable resources, public or preview exposure, permissions and any replacement or deletion. For an item update, list the changed items and their printed `git diff` review commands. For an action, explain what it creates. After the user explicitly approves, rerun with `--approve <key>=<sha12>` for that exact plan, or `--approve <action>`. |
| `2` | Blocked | Read the message and the receipts in `.artifacts/deploy/state.json`, then diagnose with [native requests](references/native-requests.md) and getting started. Fix the cause or ask the user, then rerun. Do not improvise mutating calls the runner owns, delete state or receipts, reset knowledge inputs or create a second working copy. |
- `--yes` approves every non-destructive plan and action in that run. Use it only when the user asks for unattended approval of the run.
- `--allow-replace` permits an approved plan that deletes or replaces resources. Use it only after the user reviews those exact changes; replacements after a partial apply need a fresh full plan, not a retried old one.
- `--grant-admin-consent` grants tenant-wide consent for exactly these delegated scopes: the deployment registration's Fabric scopes in the `consent` phase, and the Work IQ registration's `WorkIQAgent.Ask`, not its `offline_access`, when `verify` reaches it. Use it only when the user states that they are a tenant administrator and want to grant it, naming the consent they approve. Otherwise hand the administrator the printed link and wait.
- `--consent-confirmed` proceeds when the user's sign-in cannot read consent grants. Use it only after the administrator has confirmed the grant.
- `--register-search-serverless` registers the subscription's auto-approved `Microsoft.Search/Serverless` preview feature and re-registers `Microsoft.Search`. Use it only when the user accepts the serverless Search preview and that subscription change; otherwise relay the printed commands or let them choose `search_sku = "basic"`.
- `--bootstrap-fallback notebooks` imports or Git-syncs without the plan and runs `SeedGwm`, `BindGwm` and `VerifyGwm` in order as the user. Use it only after surfacing the exact `FeatureNotAvailable` error and the user chooses that path. Never change a tenant setting instead.
- `--update-definitions` replaces changed definitions of deployed notebooks, ontologies and plans. Use it only when the user wants the reviewed changes deployed; show each printed `git diff` command and the approval hash, and rerun with `--approve item-update=<sha12>` only after explicit approval. `--yes` cannot approve it.
- `--retry-failed` continues after a failed or receipt-less Git operation, notebook run or purge. Use it only after that operation has been inspected and its cause fixed; the runner never resubmits an accepted request otherwise.
- `retire-sample` is a separate command, run only when the user asks to remove the template sample from DEV after `up` verified DEV and the agents. Show its printed list (exact sample items and the children Fabric created for the sample ontology) and rerun with `--approve retire-sample=<sha12>` only after explicit approval; `--yes` cannot approve it. The agents' Fabric IQ connection is Terraform's, so nothing else changes.
- `demo check` runs the deployed `VerifyGwm` notebook in DEV on demand, then reads `gwm-knowledge`'s definition with the user's own Search token and requires exactly the reviewed folder sources attached, with *Country guides* detached. It is read-only and needs no approval. The scenario keeps no demo state in Fabric, so there is nothing to replay, reset or rebuild. The presenter's live attach of *Country guides* changes only `gwm-knowledge`: when it's still attached, `demo check` stops (exit 2); relay its next step, detaching it in the Foundry portal or rerunning `up` and approving the knowledge plan, then rerun `demo check`. Never edit DEV tables directly or run the notebooks by hand in place of the runner. If the command reports a missing or different verification notebook, deploy it with `up --update-definitions` first.

## 4. Keep what the runner cannot verify

- **Prerequisites:** the runner checks tools, the delegated Azure user, provider overrides, PAT read access only for opt-in Git, the shared Power BI Service and Azure Machine Learning Services (Foundry API) principals, Fabric CU quota (for a new capacity, or for the CUs a larger SKU adds), model quota summed per quota for the deployments still to create, whether the Search region offers the chosen tier and, for serverless, its subscription feature. It does not verify administrator-owned Fabric tenant settings, dedicated Search new-service capacity or Entra directory permissions; surface them from getting started. If directory permissions or the Microsoft service principal are missing, stop for administrator assistance. Do not self-grant directory privileges, create a replacement Microsoft application or change tenant settings. A service-principal login is not a substitute for the delegated user.
- **Web IQ:** deploy its global G3 account in the same state. Require explicit `web_iq_terms_accepted` before Terraform registers `Microsoft.WebIQ` and creates the account; do not add an opt-out. Follow [getting started](../../../docs/getting-started.md#web-iq): the user links the resource/AppID in the portal and supplies its key only via `WEB_IQ_API_KEY`, before knowledge setup. The runner passes it as the ephemeral, write-only `web_iq_api_key` exactly to the plans and applies that manage the public-context knowledge source, every non-destroy one after knowledge setup, never to destroy plans or earlier plans; knowledge plans wait without it. Never set `TF_VAR_web_iq_api_key` or put the key in tfvars; rotation needs `web_iq_api_key_version` incremented. `verify` requires the account, one cited, fixed public-only search and one public-context retrieval with `mcpServer` activity and a cited reference, each attempted once because Web IQ searches are billable; missing evidence blocks readiness and `--yes` cannot complete portal onboarding. Account creation, a successful search or that retrieval does not prove the agent's public-context tool through the app.
- **Work IQ:** the agents' mail tool calls Work IQ's MCP server as each user through the Foundry connection `work-iq` (OAuth identity passthrough), whose OAuth client is the registration `<project>-work-iq`, a public client without a secret ([runtime integration](../../../docs/runtime-integration.md#work-iq-mail)). Each user consents once at the link the app shows on their first Work IQ question. Preflight requires Work IQ's service principal; relay its `az ad sp create` command to a Global administrator instead of running it. The runner can't see the Copilot Credits spending policy that must cover the Work IQ API and the user: have the user confirm it before their first Work IQ question ([getting started](../../../docs/getting-started.md#work-iq)). `verify` makes no Work IQ call: it checks the `work_iq` output's tenant, the `work-iq` connection with its registered redirect URL, and tenant-wide consent for `WorkIQAgent.Ask`, waiting with the `api_permissions_url` link unless the administrator runs it with `--grant-admin-consent`. Its report says each user consents once, on their first Work IQ question; that consent, in the app or in `npm run rehearse` (exit 3 until then), proves the agents' route. The registration also declares `offline_access`, which `--grant-admin-consent` doesn't grant: an administrator grants it at `work_iq.api_permissions_url`, or each user consents to it where tenant policy allows. A failed Work IQ call in the app blocks readiness: report its error, never switch the tool to a shared mailbox, a secret or a broader scope.
- **Serverless Search:** Terraform creates it without a managed identity because the preview fails otherwise; the runner enables the system identity and verifies it, since the preview answers that update with HTTP 500. Its grants arrive with the knowledge plan. Changing serverless settings, tags, tier or region replaces it; after knowledge setup the runner applies that as two reviewed plans, first with the identity grants deferred (`search_identity_ready=false`, which also needs `--allow-replace`), then the grants. Review both like any other plan.
- **Regions and quota:** never automatically relocate resources, raise quota, switch subscription or SKU, or retry after a partial apply. Ask before setting `fabric_location` or `search_location`, review cross-region data handling, latency and cost, and approve a fresh full plan.
- **Identity:** the targeted identity plan is the only targeting exception; the runner refuses one that touches anything else, and blocks later plans that change the registration. The registration, `required_resource_access`, pre-authorized clients and outputs are not a consent receipt. Permission changes need administrator re-consent and a fresh sign-in. Keep the same Terraform caller.
- **Bootstrap:** by default, import tracked `workspace/` definitions through Bulk Import with the `GwmBootstrap` plan and no name-based pairing. Require matching logical/physical identities, complete per-item success and recorded operation receipts; never overwrite existing definitions implicitly. `--update-definitions` replaces changed notebook, ontology and plan definitions only after the user approves their exact digest (`item-update`), runs updated bootstrap notebooks again and re-verifies the binding; it never replaces a lakehouse. Items removed from `workspace/` are reported and left in DEV; only the separately approved `retire-sample` deletes the template sample. Opt-in Git sync still refuses other targets, conflicts and `CommitToGit`. Both paths require the reviewed, published `HEAD`. Review generated DEV bindings before promotion; commit through Fabric source control only when Git is enabled. Do not commit, push or overwrite them automatically.
- **Readiness:** the `verify` phase waits for every folder source's ingestion, *Country guides* included, and requires `fabricOntology` activity and references matching the DEV workspace and ontology, with live source data, through the check-only ontology knowledge base, plus a separate `indexedOneLake` reference from `gwm-knowledge` and the Web IQ public-context retrieval above. It uses the user's own Search token, never a managed identity, and never accepts a document-only answer as live ontology evidence. Use `--ontology-question` and `--expect` for the [canonical Fabric questions](../../../scenario/evals/fabric-ontology.v1.json) or when the user intentionally changed the seed data.
- **Knowledge registration:** the helper fills null/empty settings. Replacing a registration it wrote earlier (such as the template sample's `scenario`) needs `knowledge-registration` approval, and the knowledge plan then replaces the knowledge sources and knowledge bases, which also needs `--allow-replace` after the user reviews it.

## 5. Report honestly

Report completed and blocked phases, including registration, consent and sign-in, the chosen host and backend, resource, workspace and Foundry links, and any remaining binding review. Claim **DEV ready** only after the `verify` phase succeeded. Distinguish a prepared registration, a deployed but unverified system and a ready one. Do not promote to TEST or PROD.

## 6. Agents and app

The `agent` and `app` phases follow getting started step 7 on the same host and checkout. Read `docs/runtime-integration.md` for the route's contract. Do not substitute Copilot Studio agents, hosted agents, a custom connector or another backend; those routes are listed under "Routes to re-validate".

1. For an environment new to this project, run the `runtime-integration` preflight first; `candidate` permits continuing, not readiness. The deploying user needs **Foundry User** on the Foundry account, which the platform plan grants; a new role assignment can take minutes to apply.
2. The `agent` phase renders the three definitions in `agents/` with [`foundry_agent.py`](scripts/foundry_agent.py) from Terraform's outputs and compares each rendered digest with the agent's latest version. One approval (`agent-publish`) names every agent it creates or publishes a new version of; state the agent names and sources before approving. It records each attempted publication before sending it, reads every agent back and keeps receipts per agent under `agents.<with_iq|no_fabric|without_iq>` in `.artifacts/deploy/state.json`. Report a refusal verbatim. Never add a tool, widen an allow-list, add an approval step, a credential or a broader role to pass it.
3. The `app` phase refuses uncommitted app files: have the user commit (and push) them first. It builds a missing image with ACR Tasks after the `app-build` approval, saves an untargeted plan with the tag as a variable, which needs `WEB_IQ_API_KEY` like every plan after knowledge setup, and after the plan approval writes `app_image_tag` into `infra/terraform.tfvars` and applies it. If ACR Tasks is unavailable in the subscription, relay the printed Docker fallback for the same tag; never change the tag or skip the plan. A container that doesn't answer its health check is a stop to investigate in its revisions and logs, not a reason to recreate it.
4. After the run, the user opens the app's URL, signs in as themselves and asks stage 2. Work IQ's first call shows "Authorize your access first" with Microsoft's consent link, and so does Fabric IQ's first call, at stage 11, the runner's app question; the user accepts each personally before asking again. Never accept a consent for the user or relay its code. Record elapsed times, or have them run `npm run rehearse`, which stops with exit code 3 until the Azure CLI user has consented the same way through the link it prints. A turn that times out is a blocker to report, not a reason to add retries or a backend.

Report **agents ready** from the runner's `agent` phase and a healthy app from its `app` phase, and **app verified for one user** only from the user's answered stages. Claim a ready shell only with all evidence in `docs/runtime-integration.md`; list second-user isolation as unverified until it is proven.

## 7. Explicit teardown

Only for a separate user request to delete the environment, use `deploy.py down`
in the original derived checkout/backend, with its receipts and tfvars. Follow
[teardown](../../../docs/development.md#delete-the-environment). Never run it
while maintaining the template.

Start without approvals to obtain the full destroy plan. Explain that both
workspaces and all their contents will be deleted, and that the Foundry account's
deletion and purge remove the three agents with it. Require `--allow-delete`,
the reviewed `--approve destroy=<hash>` and a separate `purge-foundry`
approval. `--yes` does not grant them. The destroy plan deletes the container
app, its registry and its sign-in registration with everything else; the runner
purges Foundry afterward and preserves the login registration until Fabric
teardown finishes.

Relay failures and manual cleanup: retained Fabric workspaces/data, deleted
Entra registrations (restorable for 30 days) and Web IQ portal credentials. Do
not claim immediate data erasure or delete shared resources, state, local
configuration or the repository.
