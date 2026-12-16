# Developer guide

Set up the toolchain, deploy and tear down the DEV environment with the deterministic runner, and
change the app and the scenario safely. `main` runs the GWM demo on Foundry prompt agents and Azure
Container Apps. Earlier runtime comparisons in the [design decisions](decisions.md) are historical.
[Getting started](getting-started.md) walks through a first deployment; this page is the reference
behind it.

## Codespaces or a local dev container

Create a Codespace on your copy's `main` branch (**Code > Codespaces > Create codespace**), or open a
local checkout in VS Code with Docker and run **Dev Containers: Reopen in Container**. Deploy only
from one dedicated deployment Codespace: it holds the ignored `infra/terraform.tfvars`, the
Terraform state and the runner's receipts. Any other Codespace or container works for development.

The [dev container](../.devcontainer/devcontainer.json) includes Azure CLI, Terraform, Git (2.27.0
or later), GitHub CLI, the standalone GitHub Copilot CLI (`copilot`, not the retired `gh copilot`
extension), Python 3.12 or later with venv, Node.js 24 (24.11.0 or later) and npm, jq, ripgrep and
an SSH server for `gh codespace ssh`. It needs no Docker: ACR Tasks builds the app's image.

The image build installs the tools. The base image, Terraform, Copilot and the
[Copilot packages](#tooling) are pinned, and Copilot is checksum-verified. The post-create command
runs [`check-tools.sh`](../.devcontainer/check-tools.sh), which only checks versions and plugin
registrations. Container start never updates packages, starts MCP servers, signs in, runs
Terraform, deploys or runs notebooks. Spark, Delta and NotebookUtils run only in Fabric, and no
Fabric CLI, fabric-cicd or azd is needed.

Sign in separately, when you need to:

```sh
gh auth login    # only if GitHub CLI isn't signed in
copilot          # from the repository root; use /login if prompted
az login --use-device-code --tenant "<tenant-id>"
az account set --subscription "<subscription-name-or-id>"
```

After administrator consent for the deployment registration
([step 3](getting-started.md#3-bootstrap-the-fabric-user-auth-application)), sign in with its
generated scope:

```sh
az login --use-device-code \
  --tenant "$(terraform -chdir=infra output -raw fabric_user_auth_tenant_id)" \
  --scope "$(terraform -chdir=infra output -raw fabric_user_auth_scope)"
az account set --subscription "<subscription-name-or-id>"
```

Copilot needs a Copilot subscription and your organization's permission. A Codespaces-provided
GitHub token can read the repository but can't make Copilot requests; see
[Copilot CLI authentication](https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/authenticate-copilot-cli).
The app signs you in in the browser. Never put tokens in dev container files or paste them into
chat.

## Tooling

The dev container installs these official Copilot packages for the `vscode` user, from reviewed
commits of [microsoft/azure-skills](https://github.com/microsoft/azure-skills),
[microsoft/work-iq](https://github.com/microsoft/work-iq) and
[microsoft/skills-for-fabric](https://github.com/microsoft/skills-for-fabric):

| Package | Adds |
| --- | --- |
| `azure@azure-skills` | Azure skills, including `microsoft-foundry`, and the Azure MCP server, pinned as `azmcp` |
| `foundry-iq-skills@azure-skills` | The `foundry-iq` skill; no MCP server of its own |
| `workiq@work-iq` | The Work IQ skill and its hosted MCP server |
| `microsoft-365-agents-toolkit@work-iq` | Declarative-agent, UI widget and evaluation skills |
| `fabric-skills@fabric-collection` | Fabric and Fabric IQ skills, with hosted Fabric IQ, semantic-model and SQL-endpoint MCP servers |

The [IQ plugin feature](../.devcontainer/features/iq-plugins/install.sh) pins the five packages and
Azure MCP. To update a pin, change it there and rebuild the container; don't turn on marketplace
auto-update. `check-tools.sh` confirms that all five packages are installed and enabled, without
starting an MCP server.

These packages serve the coding assistant, not the demo. Installing them doesn't sign in, accept
terms, grant consent or enable anything in the agents or the app: the agents' tools are the
reviewed Foundry connections in Terraform, not these MCP servers.
Work IQ MCP needs its own user authorization and tenant consent; never query mail to check the
toolchain. Fabric MCP access doesn't show that the ontology is bound or ready. Product skills reuse
this repository's Terraform state and runner, never a parallel azd or Bicep platform.

Copilot App or CLI on another host needs its own packages: run
`/plugin marketplace add <owner>/<repository>` for each source, then `/plugin install <package>`.
These follow each marketplace's current revision, not the container's pins.

## Build and deploy the app

The app's source is in [`app/`](../app/): the React walkthrough and its Node.js server. The
repository root holds the npm workspace (`package.json`, `package-lock.json`), `index.html` and the
image's [`Dockerfile`](../Dockerfile) with its allowlist [`.dockerignore`](../.dockerignore). The
runner's [`app` phase](#deploy-deterministically) builds and deploys it; don't add another hosting
route.

- **Build:** `npm run build` type-checks the app and its server, builds the client into `app/dist`,
  with precompressed Brotli and gzip copies, and bundles the server with its dependencies into one
  module, `app/dist-server/main.mjs`. The image's build stage runs `npm ci` and that build; its
  runtime stage copies only the two outputs onto a distroless, non-root Node.js 24 image, without a
  shell, package manager or `node_modules`.
- **Configuration:** the server reads `FOUNDRY_PROJECT_ENDPOINT`, `ENTRA_TENANT_ID`,
  `ENTRA_CLIENT_ID`, `AGENT_WITH_IQ`, `AGENT_NO_FABRIC` and `AGENT_WITHOUT_IQ`, and optionally
  `PORT` (8080) and `TURN_TIMEOUT_MS` (225000). None is a
  secret: Terraform sets them on the container app, and `terraform -chdir=infra output app_settings`
  prints them. On the container app Terraform also sets `APPLICATIONINSIGHTS_CONNECTION_STRING`,
  `AZURE_CLIENT_ID` (the app's managed identity, which sends the traces) and `APP_VERSION` (the
  image tag), which turn on [tracing](runtime-integration.md#traces-and-telemetry); local runs,
  `npm run dev` included, trace nothing. An incomplete or
  invalid configuration stops the container at start.
- **Deployment:** the `app` phase tags the image with the digest of the committed build inputs, so
  only an app change builds and deploys a new revision. ACR Tasks builds it in the registry; the
  container app pulls it with its user-assigned identity. Commit an app change before `up`.
- **Sizing:** the `app` variable sets the replica's vCPU and memory and the replica range. One
  replica stays warm by default; set `min_replicas = 0` between sessions to stop paying for it.
- **Security:** the server sets a strict content security policy and security headers, serves only
  the built files, refuses path traversal and verifies each user's Foundry token before forwarding
  it ([runtime integration](runtime-integration.md#the-apps-contract)). It holds no secret.
- **Ports:** `npm run dev` serves on 3000, the image on 8080. Keep Codespaces ports private.

To build and run the image yourself, write the app settings to the ignored `.env.local`, then map
the container to port 3000, the registered local sign-in address:

```sh
terraform -chdir=infra output -json app_settings \
  | jq -r 'to_entries[] | "\(.key)=\(.value)"' > .env.local
docker build --tag gwm-app .
docker run --rm --publish 3000:8080 --env-file .env.local gwm-app
```

Where your network blocks `registry.npmjs.org`, add `--build-arg NPM_REGISTRY=<npm mirror URL>` to
the build; npm routes the lockfile's URLs through it, and the lockfile keeps the public URLs
([npm lockfile](../CONTRIBUTING.md#npm-lockfile)).

## App development

From the repository root:

| Command | Runs |
| --- | --- |
| `npm run dev` | The server with Vite's dev middleware at `http://localhost:3000/`, against the deployment that `.env.local` names: sign in, then every agent stage asks the agents live, as you |
| `npm run dev:mock` | Vite in mock mode at `http://localhost:3000/`: the walkthrough with the scripted answers instead of the agents, under the label "Offline mode". It needs no sign-in or agent. |
| `npm start` | The built server from `app/dist-server`, on port 8080, with the same settings |
| `npm run rehearse` | Every agent step, asked headlessly as your Azure CLI user and scored against the rehearsal file ([rehearse](../scenario/evals/README.md#rehearse)) |
| `npm run lint`, `npm run build`, `npm test` | ESLint; the type check and production build into `app/dist` and `app/dist-server`; the unit tests |

`app2/` is an independent copy for UI iteration, with its own source, server, tests and HTML entry.
Run `npm run dev:app2` or `npm run dev:app2:mock` instead of the original app on port 3000.
`npm run build:app2` builds into `app2/dist` and `app2/dist-server`; `npm run start:app2`
starts that build. Root lint and test commands cover both apps. The default build and Container
Apps deployment still use `app/`.

GitHub Actions runs static checks only. It does not deploy either app. To deploy the platform,
agents and `app/`, use `deploy.py` in [your own repository](getting-started.md#1-prepare-the-deployment-host).

For `npm run dev`, write `.env.local` from `terraform output app_settings`, as in
[build and deploy the app](#build-and-deploy-the-app). Sign-in works only at a registered address:
`http://localhost:3000/` or the deployed app's URL. In a Codespace, open port 3000 through VS Code's
local forwarding, so the browser shows `localhost:3000`
([local development boundary](runtime-integration.md#local-development-boundary)).

### The playable walkthrough

The landing screen is a five-chapter journey. Its chapter beacons open the existing stages;
**Begin the review** starts at the first question. The context toolkit and client core open
the existing evidence panels, and **Elena's story and timeline** retains the full introduction.
**Present** hides the chapter sidebar without changing the conversation, connected variant or
current answer; browser full screen remains a separate control.

The theme, motion and optional sound controls are presentation preferences, not agent settings.
Sound starts off and only plays after the user enables it. Motion respects the system's reduced-motion
setting, can be paused, and stops when a graph is offscreen or the page is hidden. Chapter transitions
can be skipped and never submit an agent request. There are no scores or rewards for financial
decisions.

The context reveal names only IQs cited in the displayed answer, and distinguishes live answers
from the labelled scripted fallback. The Country guides transfer animation runs only after the
presenter confirms attachment in the existing confirmation dialog; it does not attach a source
or bypass that dialog.

The journey and account map use a shared, dependency-free WebGL renderer in
`app/src/walkthrough/graph.ts`. Stationary routes remain SVG; WebGL animates a single particle
batch whose endpoints are uploaded only at initialization or selection changes, not every frame.
Canvas size changes use `ResizeObserver` measurements and do not reset an unchanged backing store.
The pointer camera measures its stationary frame on entry, scrolling or resizing, then damps its
motion once per animation frame without reading the moving graph's bounds. Pausing freezes the
particle phase instead of jumping to a different position. The same relationships remain available
when WebGL is unavailable. Account and payment buttons remain keyboard-accessible in either mode. The map
includes main and joint holdings, with own transfers drawn as a separate dashed path; **Replay the
joint-account link** changes only the visual selection. It never queries or changes Fabric.
The existing live request layer, explicit scripted-answer labels, connection recovery and source
attachment confirmation are unchanged.

Chapter and context cues use compositor-friendly opacity/transform animations with retained final
frames, so delayed dismissal timers cannot flash a finished overlay back onto the screen. The
navy/mint light and dark themes keep separate Work, Foundry, Fabric and Web IQ colors, always paired
with their names and source markers. Keep text contrast at least 4.5:1 and control/focus contrast
at least 3:1 when changing these tokens.

Keep these boundaries:

- **Walkthrough and live layer:** [`app/src/walkthrough/`](../app/src/walkthrough/) holds the 16
  stages' logic and content, and [`app/src/components/`](../app/src/components/) their React
  components. [`app/src/live/`](../app/src/live/) holds the step registry (`steps.ts`, with each
  step's variant, case record and the guide's question), the request builder (`prompt.ts`), the
  wire protocol (`protocol.ts`), its stream reader (`stream.ts`), one agent turn (`turn.ts`), the
  reply parser and safe renderer (`reply.ts`), the sign-in (`auth.ts`), the agent client
  (`client.ts`) and the scripted answers (`scripted.ts`). The UI calls only that layer. The case
  records come from [`scenario/data/case-records/gwm.json`](../scenario/data/case-records/gwm.json),
  through `records.ts`.
- **Server:** [`app/server/`](../app/server/) reads and validates its settings (`config.ts`),
  verifies tokens (`auth.ts`), handles a turn (`turn.ts`), streams it from Foundry (`foundry.ts`,
  `sse.ts`) and serves the built files (`static.ts`); `main.ts` and `dev.ts` start it. The browser
  sends only a step ID and a correlation ID: the server builds the request with the same
  `prompt.ts` and calls the agent its settings name for the step's variant, each question in a new
  conversation.
- **Sign-in:** `auth.ts` loads MSAL only when the live app starts, signs in with a redirect and
  keeps tokens in session storage. Outside mock mode the app reads its sign-in settings from the
  server's `/api/config`.
- **Mock mode:** the app loads its mock module,
  [`app/src/mock/client.ts`](../app/src/mock/client.ts), only behind the literal
  `import.meta.env.MODE === 'mock'` comparison, so production builds drop it. Keep that comparison literal. Mock mode uses a mock identity and answers every stage with its
  scripted answer after a short delay.
- **Scripted fallback:** every agent stage's **Show scripted answer** renders the guide's answer
  from `scripted.ts`, labelled "Scripted answer from the demo guide". The scripted answers use the
  agents' reply format, so the same parser and renderer show them. The app bundle carries the
  scripted answers and the case records by design: everything in them is fictional.
- **Reply format:** the agents reply in Markdown with source markers, then *Sources* and *Steps*
  ([reply format](architecture.md#reply-format)). The renderer escapes everything and allows only a
  small Markdown subset, so a reply can never inject HTML. Change the agents' instructions, the
  scripted answers and the parser's tests together.
- **Tests:** `npm test` runs `node --test` on `app/tests/*.test.ts` with Node's type stripping. The
  tests import the pure modules and the server directly, such as `config.ts`, the live layer's
  `steps.ts`, `prompt.ts`, `protocol.ts`, `reply.ts` and `scripted.ts`, and `app/server/`'s modules
  with fake Foundry streams and signing keys, so keep them free of React and Vite-only APIs, import
  them with explicit `.ts` paths, and keep all TypeScript erasable (`erasableSyntaxOnly`). Only
  `auth.ts` imports MSAL.

## Deploy deterministically

[`deploy.py`](../.github/skills/deploy-platform/scripts/deploy.py) deploys the whole DEV
environment, the three agent variants and the app, with native tools and no AI agent. Copilot's
"Deploy the platform" runs the same runner, so both paths create the same resources behind the same
gates. Run it only in the deployment checkout, at the published head of `main`, and never against
another environment's state ([decision F9](decisions.md#foundry-line-decisions)).

On first use, create `infra/terraform.tfvars`:

```sh
python3 .github/skills/deploy-platform/scripts/deploy.py up --through config --local-state \
  --project-name "<project-name>" --location "<azure-region>" \
  --capacity-admin "<user-principal-name>" --github-branch main
```

The `config` phase calls
[`initialize_project.py`](../.github/skills/deploy-platform/scripts/initialize_project.py), which
fills the placeholders of [`terraform.tfvars.example`](../infra/terraform.tfvars.example) and
refuses existing tfvars or state. Without `--github-branch`, it uses the repository's default
branch. Set the [configuration keys](getting-started.md#configuration-keys) in the new file,
including `web_iq_terms_accepted = true` once you accept the Web IQ terms. Then deploy:

```sh
set +x
python3 .github/skills/deploy-platform/scripts/deploy.py up \
  --subscription "<subscription-id-or-name>"
```

`--local-state` accepts single-user local Terraform state, which exists only in the deployment
Codespace: back it up. For shared use, declare a secured remote backend in `infra/` and pass
`--backend-config <file>` instead. The runner records the subscription, tenant, caller and backend
in ignored `.artifacts/deploy/state.json` and refuses a different one, so later runs need only
`up`.

The configuration phase evaluates inputs with `terraform console`. Remote backends can print
state-lock acquisition and release notices around its value; the runner ignores those notices,
but still stops on a failed evaluation or invalid value.

| Phase | Does | Stops for |
| --- | --- | --- |
| `config` | Checks the repository, branch and tfvars; creates tfvars on first use | Missing first-use flags |
| `preflight` | Checks tools, the Azure user and subscription, provider overrides, Web IQ terms and API, the Power BI, Foundry API and Work IQ service principals, Fabric CU quota, model quota summed per quota for the deployments still to create, the Search tier and its feature, and PAT access only for opt-in Git | Sign-in, missing input, quota or feature |
| `identity` | Saves a plan targeted only at `module.fabric_user_auth`, then applies it | Plan approval |
| `consent` | Reads the tenant-wide grant, then checks the scoped sign-in and Fabric reads | Administrator consent; device-code sign-in |
| `platform` | Saves an untargeted plan and applies it; enables and verifies the serverless Search identity, which Terraform can't set | Plan approval |
| `bootstrap` | Imports `workspace/` at the published `HEAD` through native Fabric APIs with the `GwmBootstrap` plan; while the binding is unverified, runs `SeedGwm`, `BindGwm` and `VerifyGwm` in order (the seeder and verifier only until they first complete), and any updated notebook again | Conflicting identities; changed definitions without an approved `--update-definitions`; a refused plan attachment |
| `knowledge` | Writes the physical DEV lakehouse and ontology GUIDs into tfvars with [`configure_knowledge.py`](../.github/skills/deploy-platform/scripts/configure_knowledge.py); saves a plan and applies it. A plan that creates or replaces serverless Search applies in two plans: grants deferred, then granted once the identity exists. | `knowledge-registration` and plan approvals; a missing `WEB_IQ_API_KEY` |
| `verify` | Waits for every folder source's ingestion, *Country guides* included; proves live ontology retrieval through the check-only knowledge base and document retrieval through `gwm-knowledge` with your own token, one public Web IQ search and one public-context retrieval; checks the Work IQ registration's `WorkIQAgent.Ask` consent and the `work-iq` connection, without a Work IQ call | Running ingestion; Web IQ portal steps or credentials; Work IQ consent; missing evidence |
| `agent` | Renders the three definitions from Terraform's outputs with [`foundry_agent.py`](../.github/skills/deploy-platform/scripts/foundry_agent.py), compares each digest with the agent's latest version, creates or publishes only what changed, and reads them back | `agent-publish` approval; a Foundry role for the deployer |
| `app` | Computes the image tag from the committed build inputs, builds a missing image with ACR Tasks, saves an untargeted plan with that tag, writes it as `app_image_tag` into tfvars once the plan is approved, applies it, then checks `/healthz` and the served sign-in registration | Uncommitted app files; `app-build` and plan approvals; a missing `WEB_IQ_API_KEY` |

| Command | Does |
| --- | --- |
| `up [--through <phase>]` | Runs the phases in order, re-verifying earlier ones, until done, the given phase or a gate. No gate can be skipped. |
| `status [--json]` | Summarizes the receipts without cloud calls |
| `demo check` | Runs `VerifyGwm` in DEV and checks that `gwm-knowledge` starts without *Country guides*, read-only; see [demo check](#demo-check) |
| `down` | Deletes the environment; see [delete the environment](#delete-the-environment) |
| `retire-sample` | Deletes the retired sample items that `RETIRED_SAMPLE` in `deploy.py` lists, after `--approve retire-sample=<sha256-prefix>`. A DEV deployed from this repository never held them, so it finds nothing to delete. |

| Exit | Meaning |
| --- | --- |
| `0` | Done through the requested phase |
| `1` | Usage error |
| `2` | Blocked: fix the cause from the message and the receipts, then rerun |
| `3` | A person must act, or a cloud operation is still running: follow the printed link or command, then rerun |
| `4` | Approval required: approve interactively, or rerun with `--approve` |

| `--approve` | Approves |
| --- | --- |
| `identity`, `platform`, `knowledge` or `app` `=<sha256-prefix>` | That exact saved plan; inspect it with `terraform -chdir=infra show <plan>` |
| `item-update=<sha256-prefix>` | Replacing the changed definitions that `--update-definitions` lists |
| `knowledge-registration` | Replacing a knowledge registration the helper wrote earlier; the knowledge plan then replaces its source and base, which also needs `--allow-replace` |
| `agent-publish` | Creating every missing agent and publishing a new version of every changed one |
| `app-build` | Building the app's image for the printed tag with ACR Tasks |
| `destroy=<sha256-prefix>`, `purge-foundry` | The teardown steps |
| `retire-sample=<sha256-prefix>` | The printed `retire-sample` list |

`--yes` approves this run's plans, publications and builds. It never approves `destroy`,
`purge-foundry`, `item-update` or `retire-sample`, and a plan that deletes or replaces resources
also needs `--allow-replace`. These choices are explicit, never automatic:

| Flag | Use when |
| --- | --- |
| `--grant-admin-consent` | You're a tenant administrator and grant consent yourself, for exactly these delegated scopes: the deployment registration's Fabric scopes, and the Work IQ registration's `WorkIQAgent.Ask`, not its `offline_access`, when `verify` reaches it. Otherwise the runner prints the administrator's approval link and waits. |
| `--consent-confirmed` | An administrator confirmed consent, but your sign-in can't read the tenant's grants. |
| `--register-search-serverless` | You accept registering the subscription's auto-approved `Microsoft.Search/Serverless` preview feature, and re-registering `Microsoft.Search`, for the default Search tier. Otherwise the runner prints the commands, or you set `search_sku = "basic"`. |
| `--bootstrap-fallback notebooks` | The tenant rejects plan attachment (`FeatureNotAvailable`): import the same definitions without it, then run `SeedGwm`, `BindGwm` and `VerifyGwm` as you, in order. |
| `--update-definitions` | You want deployed notebooks, the ontology or the plan replaced with the reviewed commit's; see [change the scenario](#change-the-scenario). |
| `--retry-failed` | You inspected and fixed a failed or unconfirmed operation. Without it, the runner never resubmits an accepted request. |
| `--allow-replace` | You reviewed a plan that deletes or replaces resources. |

Other options: `--non-interactive` stops with exit 3 or 4 instead of prompting; `--json` prints a
machine-readable report; `--timeout-minutes` sets each phase's observation window (default 30);
`--tenant` names the expected Entra tenant; `--ontology-question`, `--document-question` and the
repeatable `--expect` change the readiness evidence.

`.artifacts/deploy/state.json` holds the target, each phase's result, pending plans, operation
receipts, each agent's receipts under `agents.<with_iq|no_fabric|without_iq>` (its name, version
and definition digest) and the app's under `app` (its image builds, URL and tag). Every phase checks
live state before acting, so rerunning `up` resumes: it observes an accepted Fabric operation or an
active notebook run instead of submitting another, and plans afresh after a failed apply. Never
edit or delete receipts to get past a check.

**Web IQ.** `preflight` requires `web_iq_terms_accepted = true` and the pinned accounts API. From
the `knowledge` phase on, every plan and apply, the `app` phase's included, also manages the
public-context knowledge source, which stores the Web IQ key write-only: the runner passes
`WEB_IQ_API_KEY` to exactly those plans and applies, never to destroy plans, and waits without it. Rotate the key by incrementing
`web_iq_api_key_version`. `verify` makes one public-only Web IQ search and one cited retrieval
through the public-context knowledge base. Both are billable and never retried automatically.
Missing portal onboarding waits; API errors or missing citations block. See
[Web IQ setup](getting-started.md#web-iq) and the [public-context route](runtime-integration.md#web-iq).

**Fabric items.** Fabric GitHub synchronization is off (`fabric_git_enabled = false`). Native
import uses your Fabric token and no PAT, keeps `.platform` identities, imports only missing items,
checks each item's result and never overwrites live data or bindings. A changed notebook, ontology
or plan stops the run until you approve its update with `--update-definitions`; a lakehouse
definition is never replaced. Items removed from `workspace/` are reported and left in DEV. Review
the generated DEV binding before any promotion; see
[review the generated binding](ontology-knowledge.md#review-the-generated-binding).

**Agents.** [`foundry_agent.py`](../.github/skills/deploy-platform/scripts/foundry_agent.py)
lists the three variants and their directories. It refuses a definition with unknown placeholders,
inlined instructions or tools, a tool with other keys, an approval step or an empty allow-list, or
shared files that differ between the variants. The `agent` phase fills each definition from
Terraform's `foundry_agents`, `agent_settings`, `foundry_tool_connections` and
`fabric_iq_connections` outputs, records the rendered body's sha256 in the agent's metadata and
compares it with the latest version's, so a rerun publishes nothing that's unchanged. It reads
every agent back before reporting it ready, and records an attempted publication before sending it,
so a rerun observes it instead of repeating it blindly. Preview a body offline with
`foundry_agent.py render`.

**App.** The `app` phase builds only committed files: it refuses uncommitted changes to the image's
inputs, the `APP_BUILD_PATHS` in `deploy.py`. Their content digest at `HEAD` is the image tag, so an
unchanged app builds nothing and plans no new revision. It plans with the tag as a variable and
writes it into exactly one `app_image_tag` line of `infra/terraform.tfvars` only after you approve
that plan, so an earlier phase's full plan never deploys an image you haven't approved; it refuses a
tfvars file without that line before it builds anything. An apply discards every other phase's saved
plan, which Terraform would refuse as stale; the next run plans those afresh.

**Refusals.** The runner refuses a different Git target, conflicts, non-additive incoming changes,
any commit other than your pushed `HEAD`, a service-principal sign-in, Terraform debug logging
(`TF_LOG*`), ambient overrides (`TF_CLI_ARGS*`, `TF_WORKSPACE`, `TF_DATA_DIR` and any `TF_VAR_*`
but `TF_VAR_github_token`, so supply the Web IQ key only as `WEB_IQ_API_KEY`). It never prints or
stores tokens. People still give consent, MFA sign-ins and each user's tool consent in the app, so
the runner isn't unattended CI. `up` never promotes, shares or deletes; only `down` and
`retire-sample` delete, each after its own approval.

### Demo check

```sh
python3 .github/skills/deploy-platform/scripts/deploy.py demo check
```

`demo check` runs the deployed `VerifyGwm` notebook in DEV, as the deploying user: it checks that
the tables match the derived expectations and that every corpus document is present. Once that
passes, it checks the session's starting point: it reads `gwm-knowledge`'s definition with your own
Search token and requires exactly the reviewed folder sources attached, with *Country guides*
detached. It's read-only, changes nothing and needs no approval.

The scenario keeps no demo state in Fabric, so there's nothing to replay, reset or rebuild there.
The live attach changes only `gwm-knowledge`. If *Country guides* is still attached from a
rehearsal, `demo check` stops with exit 2: detach it in the Foundry portal, or rerun `up` and
approve the knowledge plan, which restores the reviewed sources, then run `demo check` again
([reset](runbook.md#reset-afterwards)).

- It needs a bootstrapped DEV, and stops when `VerifyGwm` is missing or differs from your checkout.
  Deploy it first with `up --update-definitions`.
- Its notebook run belongs to it until it finishes. Rerunning an unfinished check observes that run
  instead of submitting another, and a failed run needs `--retry-failed`. No command adopts another
  command's runs.

## Delete the environment

Run teardown in the deployment checkout, with its tfvars, backend and
`.artifacts/deploy/state.json`. Sign in as the original Azure user, select the recorded
subscription, and keep Fabric consent until Terraform finishes.

```sh
python3 .github/skills/deploy-platform/scripts/deploy.py down --non-interactive
# Inspect the saved destroy plan it printed:
terraform -chdir=infra show "<plan-path>"
python3 .github/skills/deploy-platform/scripts/deploy.py down --non-interactive \
  --allow-delete --approve "destroy=<sha256-prefix>" --approve purge-foundry
```

| Order | Deletes |
| --- | --- |
| 1 | Everything in Terraform state: the container app, its environment, registry, identity and sign-in registration, knowledge bases and sources, Search ingestion assets, the DEV and TEST workspaces with all their data, the pipeline, connections, capacity, Foundry with the three agents in its project, Web IQ, Application Insights with the traces in its workspace, role assignments and the deployment identity. Two destroy-time actions in the plan also delete the Failure Anomalies alert rule that Azure creates beside Application Insights and, if Azure created it there, the Smart Detection action group, which would otherwise keep the resource group from being deleted. Azure reuses a subscription's existing Smart Detection action group, so one in another resource group is left alone |
| 2 | The soft-deleted Foundry account, by its recorded subscription, resource group, name and location |

`down` checks the repository, caller and targets, without quota or readiness probes. It never runs
a targeted destroy, changes tenant policy or deletes local files. `--yes` can't approve either of
its approvals. Rerun it after a sign-in, an approval or an unfinished operation; use
`--retry-failed` only after inspecting an unconfirmed purge. A failed Terraform apply needs a fresh
plan and hash. The runner keeps a teardown inventory, without secrets, across partial deletion.

Clean up by hand:

- As a Fabric tenant admin, permanently delete the reported DEV and TEST workspaces in
  **OneLake catalog > Govern > Workspaces**.
  [Workspace retention](https://learn.microsoft.com/en-us/fabric/admin/workspace-retention) delays
  data erasure, and
  [OneLake keeps data for seven days after permanent item deletion](https://learn.microsoft.com/en-us/fabric/admin/item-recovery#permanently-delete-a-recoverable-item).
- Microsoft Entra keeps the deleted app registrations under **Deleted applications** for 30 days;
  restore or permanently delete them there.
- Revoke the Web IQ keys, and remove the portal AppID and profile.
- Keep state and receipts until cleanup is confirmed. GitHub, backend storage, local files, tenant
  settings, licenses and service-retained backups or audit records remain.

## Deploy from one prompt

In the deployment Codespace, start `copilot` in the terminal, or open the repository in Copilot App
with GitHub CLI access to that Codespace. Say **"Deploy the platform"**; in App, add
**"Use my Codespace `<name>`"**, or Copilot asks which one. Copilot loads
[`deploy-platform`](../.github/skills/deploy-platform/SKILL.md), runs the
[runner](#deploy-deterministically) and relays its gates. Interactive mode helps with the first
sign-ins and approvals.

It's one guided request, not an unattended deployment. You still:

- Choose the target, and approve each plan, definition update, agent publication and image build.
- Arrange administrator consent, in the portal or with `--grant-admin-consent`; see
  [prerequisites](getting-started.md#prerequisites).
- Sign in to Azure yourself. Copilot can guide device-code sign-in but can't do your MFA.
- Set `WEB_IQ_API_KEY` on the deployment host after portal AppID linking, before knowledge setup;
  see [Web IQ](getting-started.md#web-iq).
- Have the Copilot Credits spending policy cover the Work IQ API and the presenter before the first
  Work IQ question; see [Work IQ](getting-started.md#work-iq).
- Sign in to the app and give your own consent for its tools.
- Back up local state: deleting the Codespace loses it, but not the Azure resources.

Never paste a key or token into chat. Quota, preview availability and role propagation can still
stop a run. Opt-in Git synchronization also needs a fine-grained PAT with Contents read and write,
as the repository-scoped `FABRIC_GITHUB_TOKEN`
[Codespaces secret](https://docs.github.com/en/codespaces/managing-your-codespaces/managing-your-account-specific-secrets-for-github-codespaces)
(restart the Codespace after adding it) or as `TF_VAR_github_token`; never reuse Copilot's login or
the Codespaces `GITHUB_TOKEN`.

Copilot App runs on its own host; the dev container doesn't move its sessions. It reaches the
Codespace through GitHub's authenticated
[Codespaces SSH](https://docs.github.com/en/codespaces/developing-in-a-codespace/using-github-codespaces-with-github-cli#ssh-into-a-codespace),
so every tool, credential, tfvars file and state file stays in the Codespace. Don't publish port
2222, set an SSH password or disable host-key verification. If App can't reach the Codespace, use
the CLI in the Codespace instead of deploying from another checkout.

After a failed or paused run, say **"Resume deployment in the same Codespace and backend."** The
runner checks state and receipts instead of resubmitting work. Copilot reports **DEV ready** only
after document retrieval, live ontology retrieval, a public Web IQ search and a public-context
retrieval succeed, then continues with the agents and app. TEST stays empty; promotion is a
separate request.

## Change the scenario

The GWM story's data, rules and documents are versioned files. Fabric, the agents and the app
consume them; none of them re-implements a rule. [`scenario/README.md`](../scenario/README.md)
describes every file, and the
[`scenario-authoring` skill](../.github/skills/scenario-authoring/SKILL.md) guides Copilot through
a change.

| To change | Edit | Keep in step |
| --- | --- | --- |
| Tables and columns | [`gwm-tables.v1.json`](../scenario/data/contracts/gwm-tables.v1.json) | `workspace/GwmClientMap.Ontology/`, whose tables mirror the contract column for column. An added table or column bumps the minor version; a rename, removal or type change needs a new contract and new ontology identities. |
| Story data | [`scenario/data/fixtures/gwm/`](../scenario/data/fixtures/gwm/) | Insert-only seeding, below |
| Receipt rules | [`scenario/workflows/gwm/`](../scenario/workflows/gwm/) | Standard library and Python 3.10 syntax only: Fabric runs the embedded copy. The ontology's three rules state the same definitions. |
| Knowledge corpus | [`scenario/knowledge/gwm/`](../scenario/knowledge/README.md) | Front matter whose `folder` is the file's folder and whose `status` fits it: `archived` in an archive folder, `draft` in a drafts folder, `published` elsewhere. Correct a published document with a new version. `knowledge_folders` in Terraform decides which folders count. |
| Case records | [`scenario/data/case-records/gwm.json`](../scenario/data/case-records/gwm.json) | The app's request builder and its tests |
| Mail | [`scenario/data/work-messages/gwm/`](../scenario/data/work-messages/gwm/) | The presenter's mailbox, through the manual [mail seeding](getting-started.md#mail-seeding). Mail never reaches the knowledge base. |
| Agents | [`agents/gwm-with-iq/`](../agents/gwm-with-iq/), [`agents/gwm-no-fabric/`](../agents/gwm-no-fabric/), [`agents/gwm-without-iq/`](../agents/gwm-without-iq/) | Byte-identical `agent.json` and `instructions.md` in all three, which a test enforces; instructions of at most 8,000 characters that restate no document content and hold no braces; every tool read-only, with its exact `allowed_tools` and no approval step ([IQ tools](runtime-integration.md#iq-tools)). |
| Reply format | The agents' shared instructions and [`app/src/live/reply.ts`](../app/src/live/reply.ts) | The scripted answers in `app/src/live/scripted.ts` and the app tests |
| Evaluations | [`scenario/evals/`](../scenario/evals/README.md) | Each step's expected key facts in `rehearsal.v1.json`, by the step IDs in `app/src/live/steps.ts` |
| Fabric items | [`workspace/`](../workspace/) | The [`fabric-workspace` skill](../.github/skills/fabric-workspace/SKILL.md), and the runner's `SCENARIO` descriptor in `deploy.py`, which names the items, the plan, the knowledge registration and the readiness questions and facts. Display names stay unique: the runner keys items by them. |
| App | [`app/`](../app/) | [App development](#app-development) |

Three facts each live in one source, so every contrast between the variants stays honest: the joint
account and its payment appear only in Fabric data, the Singapore rules only in the country guides,
and Elena's move only in mail. Keep them out of the case records, the other documents and the
agents' instructions.

The `GwmBootstrap` plan runs in a fixed order, set by its group dependencies: the `GwmData`
lakehouse; `SeedGwm`, which seeds the seven tables, writes every corpus document to `Files/gwm/` and
reads both back; the `GwmClientMap` definition; `BindGwm`, which binds it to this workspace's
lakehouse; and the read-only `VerifyGwm`. The runner's `knowledge` and `verify` phases then register
the bound items and prove retrieval.

Notebooks can't import repository modules, so `SeedGwm` and `VerifyGwm` carry the contract,
fixtures, documents and rules as generated code between `# BEGIN GENERATED coiq:<block>` and
`# END GENERATED coiq:<block>` markers. Never edit between them. After any scenario change,
regenerate the notebook blocks and the [demo-data matrix](demo-data-matrix.md), and commit both:

```sh
python3 scenario/workflows/build_fabric_payloads.py
python3 scenario/workflows/render_matrix.py
```

CI runs both with `--check` and fails when either is stale. Never edit the matrix by hand.

Seeding is insert-only: the seeder adds missing rows and documents and never overwrites one. A
changed fixture therefore doesn't reach existing DEV rows; the seeder's read-back check and the
[demo check](#demo-check) report the difference. Correct DEV with a reviewed data migration, never
by weakening a check. If a change alters the facts that the runner's readiness questions expect,
update `SCENARIO` and its tests, or pass `--ontology-question` and `--expect` with a question from
[`fabric-ontology.v1.json`](../scenario/evals/fabric-ontology.v1.json).

Deploy a merged change from the deployment checkout, at the published head of `main`.
For changed notebooks, ontology or plan, add `--update-definitions`:

```sh
python3 .github/skills/deploy-platform/scripts/deploy.py up --update-definitions
```

The runner lists each changed item with a `git diff` command to review it, and prints the hash to
approve with `--approve item-update=<sha256-prefix>`; `--yes` can't approve it. It never replaces a
lakehouse, runs updated bootstrap notebooks again and re-verifies the binding. Changed agent
definitions and app files need only `up`: the `agent` phase publishes new agent versions after the
`agent-publish` approval, and the `app` phase builds and deploys a new image after `app-build` and
the app plan's approval.

Never change `.platform` logical IDs, TMDL lineage tags or binding markers: they're portable identities, not deployment IDs, so never run a global GUID or text
replacement.

## Run the checks

[CI](../.github/workflows/ci.yml) runs these static checks on every pull request, with a read-only
token, no secrets and no cloud access. Run them locally first:

```sh
# Terraform, from infra/
terraform init -backend=false -input=false -lockfile=readonly
terraform fmt -check -recursive
terraform validate

# Python, from the repository root
python3 -B -m unittest discover -s .github/skills/deploy-platform/tests
python3 -B -m unittest discover -s .github/skills/runtime-integration/tests
python3 -B -m unittest discover -s scenario/workflows/tests
python3 -B -m unittest discover -s scenario/evals/tests
python3 -B scenario/workflows/build_fabric_payloads.py --check
python3 -B scenario/workflows/render_matrix.py --check

# App, from the repository root
npm ci
npm run lint
npm run build
npm test

# App image, from the repository root, where Docker is available
docker build --tag gwm-app:check .

# Shell scripts, from the repository root
git ls-files -z '*.sh' | xargs -0 -n1 bash -n
```

The runner and helper tests mock every native command and HTTP call. CI also parses every tracked
Python file without running it, rejects `package-lock.json` URLs outside
`https://registry.npmjs.org/` (see [npm lockfile](../CONTRIBUTING.md#npm-lockfile)), and builds the
app's image, starts it with placeholder settings and checks its health endpoint and its refusal of
an unauthenticated turn. In the
deployment checkout, whose `infra/` holds tfvars and state, run the Terraform checks on a copy of
the Terraform source only, as the
[`template-maintenance` skill](../.github/skills/template-maintenance/SKILL.md) describes. Static
checks can't prove cloud permissions, preview availability, quota or ingestion, and a live `plan`,
`apply`, deployment or notebook run is never a test.

## Use the repository skills

Start `copilot` at the repository root, or open the repository in Copilot App.
[`AGENTS.md`](../AGENTS.md) holds the always-on rules, and [`.github/skills/`](../.github/skills)
holds the task procedures, a
[supported skills location for App and CLI](https://docs.github.com/en/copilot/concepts/agents/about-agent-skills).
Nothing needs a global installation.

| Skill | Use it to |
| --- | --- |
| [`deploy-platform`](../.github/skills/deploy-platform/SKILL.md) | Deploy, resume or tear down DEV, the three Foundry agents and the app through the runner, relaying its approvals and sign-ins |
| [`fabric-workspace`](../.github/skills/fabric-workspace/SKILL.md) | Edit or review Fabric items, notebooks, the ontology binding and the deployment plan |
| [`runtime-integration`](../.github/skills/runtime-integration/SKILL.md) | Preflight the agent and app route read-only, and prove its readiness evidence |
| [`scenario-authoring`](../.github/skills/scenario-authoring/SKILL.md) | Change the story's data, documents, rules, agents or evaluations within the fixed layout |
| [`template-maintenance`](../.github/skills/template-maintenance/SKILL.md) | Statically validate infrastructure, tooling and guidance changes, without cloud calls |

The `deploy-platform` [`scripts/`](../.github/skills/deploy-platform/scripts/) hold the runner, the
first-use initializer (`initialize_project.py`), the knowledge helper (`configure_knowledge.py`)
and the Foundry agent helper (`foundry_agent.py`). The runner's `config` phase calls the initializer
when `infra/terraform.tfvars` is missing. To run it yourself, see its `--help`; `--dry-run`
validates the inputs without writing a file.

In the CLI, `/skills list` lists the skills and `/skills reload` picks up edits; in App, use
**Customize > Skills**. Skills are instructions, not permission to deploy or skip approvals. Keep
cross-task rules in `AGENTS.md`, procedures in their skill and explanations in these docs; never
add session notes, deployment IDs or credentials to them.
