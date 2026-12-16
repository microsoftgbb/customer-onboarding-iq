# Getting started

This guide deploys and prepares the [GWM demo](use-case.md) on the Foundry line, in a DEV
environment of its own: the Azure and Fabric platform, the seeded *GWM Client Map* and knowledge
folders, three Foundry prompt agents and the app on Azure Container Apps. Use a new `project_name`
and separate state for each environment: reusing another project's state can delete its resources.
The [deterministic runner](development.md#deploy-deterministically) does the
work; you choose the target, sign in, arrange administrator consent and approve every plan and
creation. Deploying creates billable Azure and Fabric resources and uses preview features;
[delete the environment](development.md#delete-the-environment) when you no longer need it.

## Prerequisites

The demo uses one account: the operator deploys it and presents it
([decision N14](decisions.md#northstar-decisions)).

| Need | Owner | Details |
| --- | --- | --- |
| Azure subscription | Subscription owner | A paid subscription in the same Entra tenant as Fabric and Microsoft 365. The operator has **Owner**, or **Contributor** with **Role Based Access Control Administrator** or **User Access Administrator**, and may register resource providers and preview features. |
| Serverless Search feature | Operator | The subscription's auto-approved `Microsoft.Search/Serverless` preview feature. Pass `--register-search-serverless` to the runner, or run `az feature register --namespace Microsoft.Search --name Serverless`, then `az provider register --namespace Microsoft.Search`. |
| Web IQ | Operator; Microsoft representative | Web IQ enabled for the subscription, and its terms accepted ([Web IQ](#web-iq)). |
| Work IQ | Global administrator; billing administrator | The tenant enabled for the Work IQ API, and a Copilot Credits spending policy that covers the Work IQ API and the presenter ([Work IQ](#work-iq)). |
| Entra permissions | Entra administrator | The operator can create and configure app registrations, service principals, owners and pre-authorized clients; subscription ownership doesn't grant this. The tenant has the **Microsoft Power BI Service**, **Azure Machine Learning Services** (`18a66f5f-dbdf-4c17-9dd7-1634712a9cbe`, the resource behind Foundry's tokens) and **Work IQ** (`fdcc1f02-fc51-4226-8753-f668596af7f7`) enterprise applications; preflight checks all three. |
| Administrator consent | Entra administrator | Tenant-wide consent for the deployment registration's declared delegated scopes ([step 3](#administrator-consent-and-sign-in)) and for the Work IQ registration's `WorkIQAgent.Ask` and `offline_access` ([Work IQ](#work-iq)). Where tenant policy doesn't let users consent, also the app's Foundry access and the agents' Fabric IQ access ([sign-in and consent](#sign-in-and-consent)). |
| Fabric tenant settings | Fabric administrator | [**Users can create ontology (preview) items**](https://learn.microsoft.com/fabric/iq/ontology/overview-tenant-settings), [**Users can create deployment plan (preview) items**](https://learn.microsoft.com/fabric/cicd/deployment-plan/how-to-create-deployment-plan), external-app OneLake access and service-principal Fabric APIs. The runner doesn't check them. |
| Fabric permissions | Fabric administrator | The operator can create workspaces, connections and deployment pipelines, and is a capacity administrator through `fabric_capacity_admins`. |
| ACR Tasks | Subscription owner | The subscription allows Azure Container Registry Tasks, which build the app's image. Where it doesn't, build and push the same image with Docker ([step 7](#7-create-the-agents-and-app)). |
| Licenses | Microsoft 365 administrator | For the operator: a Microsoft 365 mailbox for Work IQ. Work IQ API calls are billed as Copilot Credits under the spending policy ([Work IQ](#work-iq)), not through per-user connector licensing. No Copilot Studio, Power Apps or Power Platform licensing is needed on the Foundry line. |
| Region and quota | Operator | One region that offers Fabric, Search agentic retrieval, the serverless Search tier, Azure Container Apps, Container Registry and all three models, with quota for F16's 16 capacity units, the `chat` and `agent` deployments (`gpt-5.4-mini`, 200 + 100 units of one GlobalStandard quota) and the `embedding` deployment. The runner's preflight checks quota and the Search tier; the [runtime preflight](../.github/skills/runtime-integration/SKILL.md) checks the region's resource types. |
| Deployment host | Operator | A Codespace or dev container on your own GitHub copy, with GitHub CLI access ([step 1](#1-prepare-the-deployment-host)). |

## Deployment stages

`python3 .github/skills/deploy-platform/scripts/deploy.py up` runs these stages as phases, in order.
Each run re-verifies the earlier phases, acts only on what's missing and continues until it reaches
a gate, so rerunning `up` resumes.

| # | Stage | Phase | What happens | Gate |
| --- | --- | --- | --- | --- |
| 1 | [Configure](#2-configure) | `config`, `preflight` | Checks the tfvars file, repository, branch, backend, tools, your Azure user, quota, the Search tier and the Web IQ terms | Missing input, sign-in, quota or feature |
| 2 | [Identity](#3-bootstrap-the-fabric-user-auth-application) | `identity` | Plans and applies only `module.fabric_user_auth` | `--approve identity=<sha12>` |
| 3 | [Consent and sign-in](#administrator-consent-and-sign-in) | `consent` | Checks the tenant-wide grant, your scoped sign-in and Fabric reads | Administrator consent; your device-code sign-in |
| 4 | [Platform](#4-provision-the-platform) | `platform` | Plans and applies the capacity, workspaces, pipeline, Foundry, Search and Web IQ; enables the Search identity | `--approve platform=<sha12>` |
| 5 | [Bootstrap DEV](#5-bootstrap-dev) | `bootstrap` | Imports `workspace/` with `GwmBootstrap`, which seeds, binds and verifies DEV | None by default |
| 6 | [Verify binding](#5-bootstrap-dev) | `bootstrap` | Checks that the ontology is bound to this workspace's lakehouse; records both physical GUIDs | Blocks on a missing binding |
| 7 | [Knowledge](#6-complete-knowledge-setup) | `knowledge` | Writes the GUIDs to tfvars; plans and applies the folder sources, knowledge bases, connections and grants | `WEB_IQ_API_KEY`; `--approve knowledge=<sha12>` |
| 8 | [Verify retrieval (DEV ready)](#6-complete-knowledge-setup) | `verify` | Waits for every folder source's ingestion; proves live ontology and cited document retrieval with your token, one Web IQ search and one public-context retrieval | [Web IQ](#web-iq) portal onboarding; missing evidence blocks |
| 9 | [Agents](#7-create-the-agents-and-app) | `agent` | Publishes the three Foundry prompt agents from `agents/` when their reviewed definitions change, and reads them back | `agent-publish` |
| 10 | [App](#7-create-the-agents-and-app) | `app` | Builds the app's image from committed files with ACR Tasks, plans the container app with its tag, records the tag as `app_image_tag` and applies the plan, and checks the app's health and sign-in registration | `app-build`; `--approve app=<sha12>` |

The runner exits with `0` when done, `3` when a person must act or a cloud operation is still
running, `4` when it needs approval, and `2` when blocked. For `3`, do exactly what it prints, then
rerun. For `4`, answer the interactive prompt, or inspect the saved plan with
`terraform -chdir=infra show <plan>` and rerun with `--approve <key>=<sha12>`, the 12-character hash
it prints for that exact plan or change; actions take `--approve <action>`. For `2`, read the
message and the receipts in `.artifacts/deploy/state.json`, fix the cause and rerun. `--yes`
approves the plans and creations of one run, never deletions, replacements (which also need
`--allow-replace`) or definition updates. Add `--retry-failed` only after you inspected and fixed a
failed operation. `up --through <phase>` stops after a phase, and `status` summarizes the receipts
without cloud calls.

## 1. Prepare the deployment host

For [offline mode](../README.md#try-it-locally), a clone or extracted ZIP is enough.
For live deployment, fork this repository or publish the unconfigured source to a new GitHub
repository you control. Use a private copy if your configuration or changes must stay private:
forks of public repositories are public. Never publish local settings or state.

Open a Codespace or clone your copy and open it in a dev container with the tools in
[developer setup](development.md#codespaces-or-a-local-dev-container). Confirm `origin` points
to your copy and `main` is published. A ZIP by itself has no Git history or `origin`.
Use one deployment host, checkout, tfvars file and Terraform state for every stage. Run one
deployment at a time.
Never deploy from a second checkout, and never delete state or receipts to start fresh.

- **Revision:** the runner deploys only the published branch. Bootstrap refuses a checkout whose
  `HEAD` isn't the published head of `github_branch_name`, or whose `workspace/` has uncommitted
  changes, and the app phase builds only committed app files.
- **Sign-in:** sign in as the operator, a delegated user, and select the subscription:

  ```sh
  gh auth login   # only if GitHub CLI isn't signed in
  az login --use-device-code --tenant "<tenant-id>"
  az account set --subscription "<subscription-id>"
  ```

  Keep the same user, tenant and subscription for every stage. The runner refuses another, because a
  different Terraform caller changes application ownership and role assignments.
- **State:** the demo keeps single-user local state on this host, accepted with `--local-state`.
  Back up `infra/terraform.tfstate`, `infra/terraform.tfvars` and `.artifacts/deploy/state.json`
  securely: deleting the Codespace loses them, not the Azure resources. A shared deployment needs a
  secured remote backend instead, passed with `--backend-config <file>`.
- **Shell:** run the runner with `set +x`. Unset `TF_LOG*`, `TF_CLI_ARGS*`, `TF_WORKSPACE`,
  `TF_DATA_DIR`, every `TF_VAR_*` variable and service-principal overrides such as `ARM_CLIENT_ID`
  and `FABRIC_CLIENT_ID`; the runner refuses them.
To deploy through Copilot instead, ask it to deploy the platform: the
[deploy-platform skill](../.github/skills/deploy-platform/SKILL.md) runs the same runner and relays
the same gates.

## 2. Configure

Create the ignored `infra/terraform.tfvars` and record your acceptance of local state. Choose a
unique `project_name` and one region close to the presenter for
every service:

```sh
python3 .github/skills/deploy-platform/scripts/deploy.py up --through config --local-state \
  --project-name "<project-name>" --location "<region>" \
  --capacity-admin "<operator-upn>" --github-branch main
```

The runner fills the six placeholders of
[`infra/terraform.tfvars.example`](../infra/terraform.tfvars.example) from these values and this
checkout's `origin`, and never overwrites existing Terraform inputs or state. The example already
holds the performance profile: `fabric_capacity_sku = "F16"`, `chat_model = { capacity = 200 }` and
`app_image_tag = null`. Then edit the same file before the platform plan:

```hcl
web_iq_terms_accepted = true # change, only after you accept the Web IQ terms
```

Leave `knowledge_lakehouse_id = null`, `knowledge_ontologies = {}` and `app_image_tag = null`: the
knowledge and app phases write them. Leave `fabric_git_enabled = false`: the runner imports
`workspace/` through native Fabric APIs, with no GitHub PAT and no Fabric Git connection. For the
live attach in Challenge 3, add the presenter's Entra object ID, which
`az ad signed-in-user show --query id -o tsv` prints for the signed-in user:

```hcl
knowledge_editor_principal_ids = ["<presenter-object-id>"] # add: Search Service Contributor
```

### Configuration keys

The non-secret values this design fixes; everything else keeps its default. Keep credentials and
tenant and subscription IDs out of Git.

| Key | Where | Value |
| --- | --- | --- |
| `project_name` | `infra/terraform.tfvars` (ignored) | Choose a unique name. Every resource name derives from it; keep it stable. |
| `location` | tfvars | One region for every service, close to the presenter |
| `fabric_capacity_admins` | tfvars | The operator's UPN |
| `github_owner`, `github_repository_name`, `github_branch_name` | tfvars | Your own repository, as in `origin`, and `main` |
| `fabric_capacity_sku` | tfvars | `F16`: Fabric IQ's queries run on the capacity ([decision F7](decisions.md#foundry-line-decisions)) |
| `chat_model` | tfvars | `{ capacity = 200 }`: `gpt-5.4-mini`, GlobalStandard, at 200K tokens and 200 requests per minute instead of the default 10 ([why](#what-gets-deployed)) |
| `agent_model`, `agent_reasoning_effort` | tfvars, optional | The defaults: the agents' own `agent` deployment, `gpt-5.4-mini` at 100 units, and reasoning effort `low` |
| `app` | tfvars, optional | The defaults: 1 vCPU, 2 GiB, one to three replicas. Set `app = { min_replicas = 0 }` between sessions to stop paying for an idle replica |
| `app_image_tag` | tfvars | Written by the app phase: the tag of the image it built. The container app exists only once it's set |
| `web_iq_terms_accepted` | tfvars | `true` |
| `fabric_git_enabled` | tfvars | `false`, the default |
| `knowledge_lakehouse_id`, `knowledge_ontologies` | tfvars | Written by the knowledge phase after binding; the ontology's registration key is `gwm` |
| `knowledge_base_name`, `knowledge_folders` | tfvars, optional | The defaults: `gwm-knowledge` over the four attached folder sources, and *Country guides* created but not attached ([register the folders](ontology-knowledge.md#register-the-folders-and-the-ontology)) |
| `knowledge_editor_principal_ids` | tfvars | The presenter's Entra object ID: **Search Service Contributor**, for the live attach in the Foundry portal |
| `web_iq_api_key_version` | tfvars | `1`; increment it after rotating the Web IQ key |
| `telemetry` | tfvars | Optional: `{ retention_days = 30 }`, how long the workspace keeps logs and traces ([tracing](#tracing)) |
| `WEB_IQ_API_KEY` | The deployment shell's environment only | Never in files, chat or shell history ([Web IQ](#web-iq)) |
| `.env.local` | Repository root (ignored) | Optional, for `npm run dev` and `npm run rehearse`: the output of `terraform -chdir=infra output app_settings` ([app development](development.md#app-development)) |
| Terraform state | `--local-state` | Single-user local state on the deployment host; back it up |

## 3. Bootstrap the Fabric user-auth application

Start the deployment:

```sh
set +x
python3 .github/skills/deploy-platform/scripts/deploy.py up --local-state \
  --subscription "<subscription-id>"
```

After preflight, the identity phase saves a plan targeted only at `module.fabric_user_auth`. It's
the only targeted plan: Fabric can't authenticate until this registration exists and has consent.
Review the Entra-only plan and approve it with `--approve identity=<sha12>`. The runner refuses an
identity plan that touches anything else, and later plans that change the registration.

The plan creates `<project>-fabric-user-auth`, its service principal, the `api://<client-id>`
URI and an `access` scope pre-authorized for Azure CLI and two Power BI clients, all owned by the
Terraform caller. It creates no client secret, application permission, consent grant or tenant
setting. It declares these delegated Power BI Service (Fabric) scopes:

| Operations | Scopes |
| --- | --- |
| Capacity assignment and workspace management | `Capacity.ReadWrite.All`, `Workspace.ReadWrite.All` |
| GitHub credentials connection, for Git synchronization | `Connection.ReadWrite.All` |
| Item access, binding, notebook and plan execution | `Item.ReadWrite.All`, `Item.Execute.All` |
| Git synchronization and binding commits | `Workspace.GitUpdate.All`, `Workspace.GitCommit.All` |
| Deployment pipeline management and promotion | `Pipeline.ReadWrite.All`, `Pipeline.Deploy` |

### Administrator consent and sign-in

The consent phase waits and prints the registration's `api_permissions_url`, which the non-secret
`terraform -chdir=infra output fabric_user_auth` also shows. An Entra administrator opens it,
reviews the declared scopes and selects **Grant admin consent**. An administrator who deploys can
rerun with `--grant-admin-consent` instead, which grants exactly these scopes. If your sign-in can't
read consent grants, rerun with `--consent-confirmed` once the administrator confirms. Terraform
never grants consent.

After consent, sign in with the generated tenant and scope, select the subscription again and rerun
`up`:

```sh
az login --use-device-code \
  --tenant "$(terraform -chdir=infra output -raw fabric_user_auth_tenant_id)" \
  --scope "$(terraform -chdir=infra output -raw fabric_user_auth_scope)"
az account set --subscription "<subscription-id>"
```

The phase then checks the grant, the scoped sign-in and Fabric reads; the platform apply proves
writes. Keep the delegated user: a service principal can't run the bundled notebooks. A change to
the declared permissions needs new consent and a fresh sign-in. On resume, keep the registration in
its original state: a same-named application blocks creation rather than being adopted.

## 4. Provision the platform

Rerun `up`. The platform phase saves an untargeted plan; review it and approve it with
`--approve platform=<sha12>`. It creates the F16 capacity, the `<project>-dev` and `<project>-test`
workspaces, the `<project>-promotion` deployment pipeline, the Foundry account and project with their
`chat`, `agent` and `embedding` deployments, serverless Azure AI Search, the global G3 Web IQ account,
the Work IQ registration and its `work-iq` connection, Application Insights for tracing with its
Foundry connection, and the app's registry, Container Apps environment, identity, Log Analytics
workspace and sign-in registration ([what gets deployed](#what-gets-deployed)). The
container app itself waits for the app phase's image.

Serverless Search fails to provision with a managed identity, so Terraform creates it without one.
The runner then enables its system-assigned identity and verifies it; the preview answers that
update with HTTP 500. The knowledge plan grants the identity its roles. While this preview defect
lasts, changing the service's settings, tags, tier or region replaces it. After knowledge setup,
the runner applies a replacement as two reviewed plans: first with the grants deferred
(`search_identity_ready=false`, which also needs `--allow-replace`), then the grants.

If your tenant limits service-principal Fabric APIs to security groups, have the Fabric
administrator add the Search service's managed identity to an allowed group before knowledge setup.
Search indexes OneLake as that identity.

## 5. Bootstrap DEV

The bootstrap phase follows the platform. It imports the published `workspace/` definitions into
`<project>-dev` through Fabric's Bulk Import Item Definitions API, as you, with the
`GwmBootstrap` deployment plan attached. The plan:

1. Deploys the `GwmData` lakehouse.
2. Deploys and runs `SeedGwm`. It inserts the missing rows of the seven `dbo` tables in the
   [table contract](../scenario/data/contracts/gwm-tables.v1.json) and writes every document of the
   reviewed [knowledge corpus](../scenario/knowledge/README.md) to `Files/gwm/`, then reads both
   back and fails on any difference from the reviewed baseline.
3. Deploys `GwmClientMap`.
4. Deploys and runs `BindGwm`, which binds the ontology to this workspace's lakehouse.
5. Deploys and runs `VerifyGwm`, a read-only check of the tables and documents.

The runner then checks the binding and records the physical lakehouse and ontology GUIDs, not the
`.platform` logical IDs, for knowledge setup. Seeding is insert-only: a rerun writes only missing
rows and documents, never overwrites edits and stops on a document with other content. The
notebooks run as you; never edit DEV tables or run the notebooks by hand instead of the runner.
[Bootstrap and binding](ontology-knowledge.md#bootstrap-and-binding) explains the binding.

| Case | Flag |
| --- | --- |
| The tenant rejects plan attachment (`FeatureNotAvailable`) | `--bootstrap-fallback notebooks` imports without the plan, then runs `SeedGwm`, `BindGwm` and `VerifyGwm` in order. Never change a tenant setting instead. |
| A deployed notebook, ontology or plan differs from the checkout | `--update-definitions`. Review each printed `git diff` command, then approve with `--approve item-update=<sha12>`; `--yes` can't. Lakehouses are never replaced. |
| An import or notebook run failed | Inspect and fix the cause, then rerun with `--retry-failed`. |

## Web IQ

Every deployment includes Web IQ. The platform plan creates its global G3 account. The knowledge
plan adds the knowledge source `<project>-web`, which allows only the Web IQ MCP `web` tool, and
the public-context knowledge base `<project>-public-context`, which the public-context tool of the
*with IQ* and *no Fabric IQ* variants reads. It's separate from `gwm-knowledge`, so a document
question never triggers a web search. Complete these steps before knowledge setup:

1. Before deployment, have Web IQ enabled for the paid subscription; ask your Microsoft
   representative. Azure credits don't work. Accept the
   [Web IQ terms](https://www.microsoft.com/en-us/webiq/webiq-legal), its usage charges, its global
   public endpoint and its public-only query policy, then set `web_iq_terms_accepted = true`
   ([step 2](#2-configure)). Preflight waits until you do.
2. After the platform step, read `terraform -chdir=infra output web_iq`. Sign in to
   [Web IQ Profile Management](https://webiq.microsoft.ai/profiles), select the subscription and the
   deployed resource, finish linking it and select its **Web IQ AppID**.
3. Create a Web Search-enabled API key for that AppID, and supply it to the deployment shell only as
   `WEB_IQ_API_KEY`, without echo or shell history:

   ```sh
   set +x
   printf 'Web IQ key: '
   read -rs WEB_IQ_API_KEY
   printf '\n'
   export WEB_IQ_API_KEY
   ```

Keep the key out of chat, files, tfvars, command arguments and the app. The runner passes it to
Terraform as the ephemeral, write-only `web_iq_api_key` for every plan and apply after knowledge
setup, never for destroy plans or earlier ones. The Web IQ source stores it, Search masks it on
read, and it never enters tfvars, state or plans. Export it in every shell that runs `up` from now
on: without it, the knowledge phase waits. Never set `TF_VAR_web_iq_api_key`; the runner refuses
it. After rotating the key, increment `web_iq_api_key_version`.

The verify phase makes one fixed public-only search and one cited retrieval through the
public-context knowledge base, each attempted once because Web IQ searches are billable. Neither
proves the agents' public-context tool: before relying on it, check stage 8's cited public-context
line in the app ([runtime integration](runtime-integration.md#web-iq)).

## Work IQ

Every deployment includes Work IQ: the mail tool of the *with IQ* and *no Fabric IQ* variants calls
Work IQ's MCP server as each user ([runtime integration](runtime-integration.md#work-iq-mail)). The
platform plan creates the Foundry project connection `work-iq`, with OAuth identity passthrough, and
its OAuth client, the Work IQ registration `<project>-work-iq`: a public client without a secret,
identifier URI or exposed scope, whose only redirect URI is Foundry's consent-service URL, and which
declares Work IQ's `WorkIQAgent.Ask` and Microsoft Graph's `offline_access`. Complete these steps
before the verify phase:

1. Enable the tenant for the Work IQ API once: a Global administrator runs
   `az ad sp create --id fdcc1f02-fc51-4226-8753-f668596af7f7`. A conflict means it's already done;
   preflight checks it.
2. In the [Microsoft 365 admin center](https://admin.microsoft.com), go to **Copilot** >
   **Cost management** and set up usage-based billing for Copilot Credits: a spending policy, billed
   to an Azure subscription, that covers the **Work IQ API** and the presenter. Put the billing
   resource group outside the deployment's, which teardown deletes, and set a monthly limit
   ([Microsoft's guide](https://learn.microsoft.com/copilot/implement/usage-based-billing-copilot-credits-setup)).
   The runner can't read spending policies and makes no Work IQ call: the first Work IQ answer in
   the app shows that the policy covers you.
3. An administrator grants tenant-wide consent for `WorkIQAgent.Ask` and `offline_access` to the
   registration, at the `api_permissions_url` that `terraform -chdir=infra output work_iq` prints;
   `verify` requires the `WorkIQAgent.Ask` consent. An administrator who runs the deployment can
   pass `--grant-admin-consent`: `verify` then grants exactly `WorkIQAgent.Ask` when it reaches it,
   and `offline_access` still needs the link, or each user's consent where tenant policy allows it.

Each user then consents once, in the app: the first question to an agent with Work IQ shows
"Authorize your access first" with Foundry's consent link, as Fabric IQ's first use does
([sign-in and consent](#sign-in-and-consent)). The user signs in and consents; Foundry then keeps a
token per user and connection and refreshes it. `npm run rehearse` stops with exit code 3 until you
have consented the same way through the link it prints. Every Work IQ call consumes Copilot Credits
under the spending policy.

The verify phase makes no Work IQ call, so it consumes no Copilot Credits. It checks that the
`work_iq` output is in the deployment's tenant and names the `work-iq` connection with its
registered redirect URL, and the `WorkIQAgent.Ask` consent of step 3. Your own first-use consent,
in the app or in `npm run rehearse`, proves the agents' route, and stage 2 proves your mailbox's
content ([mail seeding](#mail-seeding)).

## 6. Complete knowledge setup

With `WEB_IQ_API_KEY` exported, rerun `up`. The knowledge phase writes `knowledge_lakehouse_id`,
the `GwmData` lakehouse's physical GUID, and the `gwm` entry of `knowledge_ontologies`, with
`GwmClientMap`'s physical GUID, into `infra/terraform.tfvars`. It then saves an untargeted plan;
approve it with `--approve knowledge=<sha12>`. The plan creates the five folder sources, the
knowledge base `gwm-knowledge` over the four attached ones, the live ontology source in the
check-only knowledge base `<project>-ontology-check`, the public-context objects, the agents'
Foundry IQ, Web IQ and Fabric IQ connections, and the Search identity's grants. Keep these values on
later runs: clearing them plans the removal of the knowledge objects.

The verify phase then proves **DEV ready**, with your own Search token, never a managed identity:

- Every folder source, *Country guides* included, has ingested its folder. Each indexes once when
  it's created, then hourly; the runner waits.
- Live ontology retrieval through the check-only knowledge base returns `fabricOntology` activity
  and references for DEV's workspace and ontology, with live source data: Elena's receipt
  `PAY-0328-02` into the joint account `100-5820`. An answer from a document doesn't count.
- Document retrieval from `gwm-knowledge` cites the bank-instructions source.
- The Web IQ search and the public-context retrieval succeed.
- The Work IQ registration has administrator consent for `WorkIQAgent.Ask`, and the `work-iq`
  connection exists with its redirect URL registered ([Work IQ](#work-iq)). No Work IQ call is made.

Report DEV ready only after `verify` succeeds.
[Two retrieval paths](ontology-knowledge.md#two-retrieval-paths) explains indexed and live
retrieval.

## 7. Create the agents and app

Rerun `up`, with `WEB_IQ_API_KEY` still exported: the app's plan, like every plan after knowledge
setup, carries it. The agent phase publishes the three Foundry prompt agents, and the app phase
builds and deploys the app. Both sign in with your Azure CLI session; there's nothing else to sign
in to.

```sh
set +x
python3 .github/skills/deploy-platform/scripts/deploy.py up
```

The agents are variants of one agent: a byte-identical model setting and instructions, and only
their tools differ ([architecture](architecture.md#components-and-responsibilities)).

| Variant | Agent name | Definition | Tools |
| --- | --- | --- | --- |
| "GWM assistant – with IQ" | `<project>-gwm-with-iq` | [`agents/gwm-with-iq/`](../agents/gwm-with-iq/) | Fabric IQ ontology, Foundry IQ knowledge, Web IQ public context and Work IQ mail |
| "GWM assistant – no Fabric IQ" | `<project>-gwm-no-fabric` | [`agents/gwm-no-fabric/`](../agents/gwm-no-fabric/) | The same, without Fabric IQ |
| "GWM assistant – without IQ" | `<project>-gwm-without-iq` | [`agents/gwm-without-iq/`](../agents/gwm-without-iq/) | None |

The phases do this; don't do it by hand:

| What it does | How | Approval |
| --- | --- | --- |
| Render each definition with Terraform's outputs, and compare its digest with the agent's latest version | `foundry_agent.py`, `GET <project endpoint>/agents/<name>` | None |
| Create each missing agent, or publish a new version of a changed one, then read it back | `POST /agents`, `POST /agents/<name>/versions` | `agent-publish`, naming every agent it changes |
| Build the image from the committed app files, tagged with their digest, unless the registry has it | `az acr build --image gwm-app:<tag> --platform linux/amd64` | `app-build` |
| Plan the container app with the new tag; once you approve, write it as `app_image_tag` in `infra/terraform.tfvars` and apply | `terraform plan -var app_image_tag=<tag>`, `terraform apply` | `--approve app=<sha12>` |
| Check that the app answers `/healthz` and serves this deployment's sign-in registration | `GET /healthz`, `GET /api/config` | None |

A rerun publishes nothing and builds nothing that hasn't changed. Change an agent in its `agents/`
folder or the app in `app/`, commit, and rerun `up`; the app phase refuses uncommitted app files.
Where ACR Tasks isn't available, build and push the tag it printed yourself, then rerun:

```sh
az acr login --name "<registry>"
docker build --platform linux/amd64 --tag "<registry>.azurecr.io/gwm-app:<tag>" .
docker push "<registry>.azurecr.io/gwm-app:<tag>"
```

The app phase reports the app's URL, which `terraform -chdir=infra output app` also prints. A
healthy app isn't an answered question: [step 8](#8-prepare-the-demo) proves that.

### Tracing

Every deployment traces the app and the agents to one Application Insights resource
(`terraform -chdir=infra output application_insights`). The app's server sends a span for each
request and each question, and Foundry's server-side trace of the agent run continues it, so one
transaction holds the request, the run and its tool calls. Open them in the Foundry project's
**Traces** view, which finds a run by the response ID the app shows, or in Application Insights'
transaction search. Traces appear within a few minutes. Foundry's prompts, answers and tool content
sit in a protected table that only you, the deployer, can read ([traces and
telemetry](runtime-integration.md#traces-and-telemetry)).

## 8. Prepare the demo

Complete these steps once, as the presenter, after step 7. Before each session, follow the
runbook's [preparation](runbook.md#preparation); between sessions, keep the F16 capacity paused.

### Demo identities

The operator account is also the presenter ([decision N14](decisions.md#northstar-decisions)).
There's no separate persona account or mail sender, so the demo doesn't demonstrate second-user
isolation.

| Identity | Role | Has | Must not have |
| --- | --- | --- | --- |
| Presenter, the operator account | Deploys; presents in one browser profile; seeds the three emails by sending them to itself | Admin of both workspaces, as their creator; **Search Index Data Reader** on the Search service and **Foundry User** on the Foundry account, through Terraform; **Search Service Contributor**, through `knowledge_editor_principal_ids`, for the live attach; the [licenses](#prerequisites); its own consents for the app, Fabric IQ and Work IQ; coverage by the Work IQ spending policy; the seeded mail | Another person's sign-in or consent |

### Sign-in and consent

Each person signs in and consents as themselves; nobody shares a session. The presenter completes
these steps once, after [mail seeding](#mail-seeding):

1. Open the app's URL (`terraform -chdir=infra output app`) in the browser profile you'll present
   from, and sign in. At first sign-in, consent to the app's access to Microsoft Foundry for you,
   unless an administrator granted it for everyone at the output's `api_permissions_url`.
2. Go to stage 2 and select **Ask agent**. The first time Work IQ runs for you, the stage says
   "Authorize your access first" and links to Microsoft's consent page. Accept in the new tab as
   yourself, then ask again; it asks once ([Work IQ](#work-iq)).
3. Ask stage 11. The first time Fabric IQ runs for you, the stage says "Authorize your access first"
   and links to Microsoft's consent page. Accept in the new tab, then ask again; it asks once. Expect CHF 25.0m + CHF 6.2m =
   CHF 31.2m, including the joint account 100-5820. A live answer can take a minute; the trace panel
   shows each tool call as it runs.

Foundry IQ and Web IQ read their knowledge bases as the project and never ask. A consent lasts until
you or an administrator revoke it, and it doesn't change when the ontology or the Search service
does: the agents follow Terraform's connections.

### Mail seeding

The reviewed templates in
[`scenario/data/work-messages/gwm/`](../scenario/data/work-messages/gwm/) reach the presenter's
mailbox through one manual send, by the presenter to themselves. Each body starts with a line that
marks it as synthetic demo data, and its text states the story's date, so the agent cites the dates
in the text, not the day you sent it.

| Template | Subject | Cited in |
| --- | --- | --- |
| `01-agreement-received.json` | `[GWM demo] Signed sale agreement received – Elena Fischer` | Stage 2 |
| `02-call-recap.json` | `[GWM demo] Recap: review call with Elena Fischer – 14 October 2026` | Stages 2 and 4 |
| `03-family-company-forward.json` | `FW: [GWM demo] Family investment company in Singapore` | Stage 8 |

- Send the three emails once, from Outlook on the web to your own mailbox, copying each subject and
  body from its template. Keep the bodies as written.
- Send them at least 24 hours before the first rehearsal, so Microsoft 365 can index them.
- Never send them to anyone else or to an external address.
- Check that an Outlook search for "Elena Fischer" finds all three.
- Check that stage 2 cites the 7 October email and the 14 October recap.

Work IQ answers only from the signed-in user's own mail. Each email's sender is the presenter, who
sent it, so the agent cites the author the message itself names, such as Marco Brunner.

## What gets deployed

Terraform derives every name from `project_name`; `<suffix>` stands for the random suffix it adds.
The [architecture](architecture.md) shows how the parts fit together. To print physical IDs,
endpoints and Fabric item GUIDs, run these on the deployment host only, and keep their output out
of Git, issues and pull requests:

```sh
terraform -chdir=infra output
python3 .github/skills/deploy-platform/scripts/deploy.py status --json
```

### Azure

| Resource | Name | Terraform address | Outputs |
| --- | --- | --- | --- |
| Resource group | `rg-<project>-<suffix>` | `azurerm_resource_group.main` | `resource_group_name` |
| Fabric capacity, F16 | `fc<project><suffix>` | `azurerm_fabric_capacity.main` | `fabric_capacity_id`, `fabric_capacity_resource_id` |
| Fabric workspaces | `<project>-dev`; `<project>-test`, which stays empty | `fabric_workspace.dev`, `fabric_workspace.test` | `dev_workspace_id`, `dev_workspace_name`, `test_workspace_id`, `test_workspace_name` |
| Fabric deployment pipeline, DEV to TEST | `<project>-promotion` | `fabric_deployment_pipeline.main` | `deployment_pipeline_id`, `deployment_pipeline_stage_ids` |
| Foundry account | `ai-<project>-<suffix>` | `azapi_resource.foundry` | None |
| Foundry project | `<project>-project` | `azapi_resource.foundry_project` | `foundry_project_endpoint`, `foundry_project_id` |
| Model deployments | `chat`: `gpt-5.4-mini`, GlobalStandard, capacity 200; `agent`: `gpt-5.4-mini`, GlobalStandard, capacity 100; `embedding`: `text-embedding-3-small` | `azapi_resource.chat_model`, `azapi_resource.agent_model`, `azapi_resource.embedding_model` | `model_deployments`, `agent_settings` |
| Azure AI Search, serverless | `srch-<project>-<suffix>` | `azapi_resource.search` | `search_endpoint`, `search_management_url` |
| Web IQ account, global, G3 | `<project>-<suffix>` | `azapi_resource.web_iq` | `web_iq` |
| Container registry, Basic | `cr<project><suffix>`, image repository `gwm-app` | `azurerm_container_registry.app` | `container_registry` |
| Container Apps environment, Consumption | `cae-<project>-<suffix>` | `azurerm_container_app_environment.main` | None |
| Container app, once the app phase sets `app_image_tag` | `ca-<project>-<suffix>`: 1 vCPU, 2 GiB, one to three replicas, HTTPS ingress on port 8080 | `azurerm_container_app.app[0]` | `app`, `app_settings` |
| User-assigned identity, to pull the image | `id-<project>-<suffix>-app` | `azurerm_user_assigned_identity.app` | None |
| Log Analytics workspace, for the app's logs and the traces; its `AppGenAIContent` table protected | `log-<project>-<suffix>` | `azurerm_log_analytics_workspace.main`, `azapi_resource_action.protect_genai_content` | `log_analytics_workspace_id` |
| Application Insights, for the app's and the agents' traces, Entra ID ingestion only | `appi-<project>-<suffix>` | `azurerm_application_insights.main` | `application_insights` |
| Entra deployment registration | `<project>-fabric-user-auth` | `module.fabric_user_auth` | `fabric_user_auth`, `fabric_user_auth_tenant_id`, `fabric_user_auth_scope` |
| Entra sign-in registration for the app: a single-page application, no secret | `<project>-gwm-app`, with Azure Machine Learning Services' `user_impersonation` | `azuread_application.app`, `azuread_service_principal.app` | `app` |
| Entra Work IQ registration, the OAuth client of the `work-iq` connection: a public client without a secret, identifier URI or exposed scope; Foundry's consent-service URL is its only redirect URI; declares Work IQ's `WorkIQAgent.Ask` and Microsoft Graph's `offline_access` | `<project>-work-iq` | `azuread_application.work_iq`, `azuread_service_principal.work_iq`, `azuread_application_redirect_uris.work_iq` | `work_iq` |

The `chat` deployment runs at capacity 200 (200K tokens and 200 requests per minute) instead of the
default 10. The public-context knowledge base uses it for query planning and answer synthesis on
every Web IQ call, as does `verify`'s ontology check, and the default returned HTTP 429 during
`verify`. The agents' knowledge base runs at `minimal` effort, which runs no model. The agents run
on their own `agent` deployment, so their turns never wait behind it. GlobalStandard bills per
token, so idle capacity costs nothing.

### Foundry project connections

The agents' MCP tools use these connections.

| Connection | Purpose | Identity | Terraform address | Output |
| --- | --- | --- | --- | --- |
| `knowledge-search` | The Search service, which lets the Foundry portal show its knowledge bases | — | `azapi_resource.search_connection` | None |
| `knowledge-base` | `gwm-knowledge`'s MCP endpoint, for the Foundry IQ tool | Project managed identity | `azapi_resource.knowledge_base_connection` | `foundry_tool_connections` |
| `public-context` | The public-context knowledge base's MCP endpoint, for the Web IQ tool | Project managed identity | `azapi_resource.public_context_connection` | `foundry_tool_connections` |
| `fabric-gwm` | `GwmClientMap`'s ontology endpoint, for the Fabric IQ tool | The signed-in user (`UserEntraToken`) | `azapi_resource.fabric_iq_connection["gwm"]` | `fabric_iq_connections` |
| `work-iq` | Work IQ's MCP server, `https://workiq.svc.cloud.microsoft/mcp`, for the Work IQ tool | The signed-in user, through OAuth identity passthrough (`OAuth2`) with the Work IQ registration as its client; each user consents once | `azapi_resource.work_iq_connection` | `foundry_tool_connections`, `work_iq` |
| `app-insights` | Application Insights, for Foundry's server-side traces of the agents | Project managed identity | `azapi_resource.telemetry_connection` | `application_insights` |

### Role assignments

| Grant | To | On | Terraform address |
| --- | --- | --- | --- |
| Contributor, for OneLake indexing only | Search managed identity | `<project>-dev` | `fabric_workspace_role_assignment.search_onelake_contributor` |
| Cognitive Services User, to call the models | Search managed identity | Foundry account | `azurerm_role_assignment.search_foundry_user` |
| Search Index Data Reader | Foundry project identity | Search service | `azurerm_role_assignment.project_search_reader` |
| Search Index Data Reader | Operator | Search service | `azurerm_role_assignment.deployer_search_reader` |
| Search Service Contributor, for the live attach | `knowledge_editor_principal_ids` | Search service | `azurerm_role_assignment.knowledge_editor_search_contributor` |
| Foundry User, to publish and run the agents | Operator | Foundry account | `azurerm_role_assignment.deployer_foundry_user` |
| AcrPull, to pull the app's image | The app's user-assigned identity | Container registry | `azurerm_role_assignment.app_acr_pull` |
| Monitoring Metrics Publisher, to send traces | The app's user-assigned identity; the Foundry project identity | Application Insights | `azurerm_role_assignment.telemetry_publisher["app"]`, `["project"]` |
| Privileged Monitoring Data Reader, to read Foundry's trace content | Operator | Application Insights; Log Analytics workspace | `azurerm_role_assignment.deployer_telemetry_content_reader["application_insights"]`, `["workspace"]` |

The operator is also Admin of both workspaces, as their creator.

### Knowledge

Search data-plane objects, in `restful_resource` resources.

| Object | Name | Terraform address | Outputs |
| --- | --- | --- | --- |
| Indexed OneLake folder sources, hourly: Bank instructions, Shared definitions, Approved review lessons, Case files and Country guides | `gwm-bank-instructions`, `gwm-shared-definitions`, `gwm-review-lessons`, `gwm-case-files`, `gwm-country-guides` | `restful_resource.knowledge_source["<key>"]` | `knowledge_source_names`, `knowledge_source_status_urls` |
| The agents' knowledge base, over the four attached sources: minimal effort, extractive | `gwm-knowledge` | `restful_resource.knowledge_base` | `knowledge_base_name`, `knowledge_base_mcp_endpoint` |
| Live ontology source, with the end user's token | `<project>-gwm-ontology` | `restful_resource.ontology_source["gwm"]` | `ontology_knowledge_sources`, `knowledge_base_requires_user_token` |
| Check-only knowledge base, over the live ontology source, for `verify` | `<project>-ontology-check` | `restful_resource.ontology_check_base` | `ontology_check_knowledge_base_name` |
| Web IQ source: `mcpServer`, `web` tool only, key stored write-only | `<project>-web` | `restful_resource.public_context_source` | `public_context_knowledge_source_name` |
| Public-context knowledge base, Web IQ only | `<project>-public-context` | `restful_resource.public_context_base` | `public_context_knowledge_base_name` |

### Fabric

In `<project>-dev`; `<project>-test` stays empty.

| Item | Type | Contents |
| --- | --- | --- |
| `GwmData` | Lakehouse | 7 `dbo` tables: `crm_clients`, `crm_cases`, `core_accounts`, `core_account_holders`, `payments_incoming` and `ref_organisations` (baseline), and `client_receipts` (derived). Every corpus document under `Files/gwm/`. |
| `SeedGwm` | Notebook | Insert-only seed of the tables and documents, with read-back checks |
| `BindGwm` | Notebook | Binds `GwmClientMap` to the lakehouse in the current workspace |
| `VerifyGwm` | Notebook | Read-only check of the tables and documents; [`deploy.py demo check`](development.md#demo-check) runs it on demand, before checking that `gwm-knowledge` starts without *Country guides* |
| `GwmClientMap` | Ontology | 6 entities, 8 relationship types and 3 rules: `ClientAccountsIncludeJointHolders`, `MoneyFromOutsideExcludesOwnTransfers` and `AmountsInChf`. No graph. |
| `GwmBootstrap` | Deployment plan | Deploys the items in dependency order and runs the seed, bind and verify notebooks |

### Foundry agents

In the Foundry project, outside Terraform state: the runner's agent phase publishes them, and the
Foundry account's deletion removes them. Terraform names them in its `foundry_agents` output.

| Agent | Details |
| --- | --- |
| `<project>-gwm-with-iq`, "GWM assistant – with IQ" | From `agents/gwm-with-iq/`: `kind: prompt` on the `agent` deployment at reasoning effort `low`. MCP tools, each limited to its allowed tools without approval steps: Fabric IQ ontology (`ask_ontology`), Foundry IQ knowledge and Web IQ public context (`knowledge_base_retrieve`, on `gwm-knowledge` and `<project>-public-context`) and Work IQ mail (`fetch` on Work IQ's MCP server, through `work-iq`). |
| `<project>-gwm-no-fabric`, "GWM assistant – no Fabric IQ" | From `agents/gwm-no-fabric/`. The same, without the Fabric IQ tool. |
| `<project>-gwm-without-iq`, "GWM assistant – without IQ" | From `agents/gwm-without-iq/`. No tools; the same model setting and instructions. |

## Keep in mind

- **Cost:** the F16 capacity bills while it runs. Pause it in the Azure portal when idle, and resume
  it before a runner run or a session. The app's one warm replica bills while it runs; set
  `app = { min_replicas = 0 }` between sessions. Serverless Search bills per use, including each
  folder source's hourly ingestion. The model deployments bill per token. Semantic ranking and
  agentic retrieval have monthly free allowances, then pay-as-you-go. Every Web IQ search is
  billable, and every Work IQ call consumes Copilot Credits. The registry's Basic tier and ACR
  Tasks' build minutes bill too, and Application Insights bills per GB of traces the workspace
  ingests.
- **Preview:** ontology, deployment plans, Foundry IQ, the serverless Search tier, Foundry's MCP
  tool connections, Work IQ and Web IQ are preview features, without an SLA; serverless Search has
  no tier migration. Endpoints, the app's included, are authenticated but public.
- **Identity boundaries:** `<project>-fabric-user-auth` serves only the deploying user, not the
  app's sign-in, which `<project>-gwm-app` handles. Every agent run is the signed-in user's: Fabric
  IQ and Work IQ act as that user, so those sources enforce their own access, while the agents read
  the knowledge bases as the project's managed identity
  ([decision F4](decisions.md#foundry-line-decisions)). Live ontology retrieval through Search needs
  the end user's token; a managed identity doesn't replace it
  ([the end user's identity](ontology-knowledge.md#supply-the-end-users-identity-at-query-time)).
  Search holds the Web IQ key, so the agent's instructions keep names, client details and case IDs
  out of web queries. The app's managed identity only pulls its image and publishes traces; it never
  calls Foundry.
- **State and secrets:** keep state, tfvars, receipts, saved plans and logs out of Git; state can
  hold provider-returned secrets. The Search admin key is read per run and not stored, and the Web
  IQ key never enters state. Commit `infra/.terraform.lock.hcl` when the runner reports new provider
  checksums.
- **Identity lifecycle:** Fabric resources depend on the identity module, so Terraform deletes them
  before the registration. Never target-destroy the module or delete the registration by hand while
  Fabric resources exist.
- **Scope:** TEST stays empty; promotion to TEST or PROD is out of scope for the demo.
- **What the runner doesn't prove:** it doesn't check Fabric tenant settings or Entra directory
  permissions. `verify` proves retrieval as the operator, the `agent` phase proves each agent's
  definition and the `app` phase the container's health; none proves an answer. The presenter
  proves every walkthrough step's answer in the app by rehearsing them
  ([runbook](runbook.md#preparation)). Second-user isolation isn't demonstrated.
- **Teardown:** `deploy.py down` deletes the app, its registry and sign-in registration, both
  workspaces with all their data and every Terraform resource, then purges the Foundry account and
  the three agents in it. It needs `--allow-delete`, the reviewed `--approve destroy=<sha12>` and
  `--approve purge-foundry`; retained workspaces, deleted Entra registrations and Web IQ portal
  credentials need manual cleanup ([delete the environment](development.md#delete-the-environment)).
