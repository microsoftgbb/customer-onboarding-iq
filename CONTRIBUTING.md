# Contributing

This repository holds Customer Onboarding IQ, now the Woodgrove Global Wealth Management demo of the
four Microsoft IQs on one fictional client's month; the [README](README.md) describes it. Read
[AGENTS.md](AGENTS.md) before you change anything: its rules apply to people and Copilot alike. This
project follows the [Microsoft Open Source Code of Conduct](CODE_OF_CONDUCT.md).

## Branches and pull requests

- Fork the repository and create a short-lived branch from `main` for each focused change.
- Open the pull request against `main` and fill in the
  [pull request template](.github/pull_request_template.md). Say what you couldn't verify: static
  checks don't prove cloud permissions, preview availability, quota or ingestion.
- Merging into `main` requires passing CI and approval from another reviewer with write access.
- Extend the [repository skills](.github/skills/) and the deployment runner rather than adding
  parallel scripts. Don't upgrade providers, tools or dependencies in an unrelated change, and
  update the docs with any behavior change.

## Run the checks

CI runs the static checks on every pull request: Terraform formatting and validation; the runner,
preflight, scenario workflow and evaluation tests; the generated notebook payloads and demo-data
matrix; the app's lint, build and tests; the app image's build and start; and shell syntax. Run them locally first; the commands are
in [run the checks](docs/development.md#run-the-checks). The built app carries the scripted answers
and case records by design, so there's no disclosure check: keep everything in them fictional.

### npm lockfile

`package-lock.json` must resolve every package from `https://registry.npmjs.org/`; CI rejects other
hosts. If your npm configuration uses an Azure Artifacts mirror, normalize the lockfile after
changing dependencies. The integrity hashes don't change, and npm still routes these URLs through
your configured registry.

```sh
node -e 'const fs=require("fs"),f="package-lock.json";fs.writeFileSync(f,fs.readFileSync(f,"utf8").replace(/("resolved": ")https:\/\/[^"]+?\/_packaging\/[^"\/]+\/npm\/registry\//g,"$1https://registry.npmjs.org/"))'
```

## Never commit

- Credentials, tokens or keys, including the Web IQ key.
- Real tfvars, such as `infra/terraform.tfvars`, or `.env` files.
- Terraform state, `.terraform/` or saved plans.
- `.artifacts/`: the runner's receipts and the rehearsal's results.
- `.env.local`, even though its app settings aren't secret: it names your deployment.
- Debug logs.
- Captured live replies, agent traces or Studio transcripts from rehearsals: they hold mail links
  and tenant details.
- A real customer or bank name: the demo's world is the fictional Woodgrove.
- Tenant, subscription or physical Fabric IDs.

Keep `.platform` logical IDs, TMDL lineage tags and binding markers unchanged: they're portable
identities, not deployment IDs. If you commit a secret by mistake, rotate it first; deleting the
file doesn't remove it from Git history.

## Test changes live

Static checks can't prove deployment behavior. Deploy only from your own repository and checkout,
at the published head of `main`, using the runner and its approvals; see
[deploy deterministically](docs/development.md#deploy-deterministically).
Never run a live `plan`, `apply`, `destroy`, deployment or notebook by hand as a test. To try app
changes before merging, use mock mode, or `npm run dev` against DEV's agents, which deploys nothing;
see [app development](docs/development.md#app-development). Share only redacted evidence in a pull
request.

## Report security issues

Report them as [SECURITY.md](SECURITY.md) describes, never in a public issue.
