# GWM evaluations

> [!IMPORTANT]
> **Fictional demo data.** Woodgrove, its clients, cases, documents and mail are invented for the
> Microsoft IQ demonstration.

What each live agent turn of the Woodgrove GWM walkthrough must say, how to rehearse the turns before
a session and compare them with previously captured replies, and unit
tests for the expectations and for the three [Foundry agent definitions](../../agents/README.md).
The checks support the presenter's judgement; they don't replace it.

| File | Contents |
| --- | --- |
| [`rehearsal.v1.json`](rehearsal.v1.json) | The twelve agent steps (format `gwm.rehearsal.v1`): for each, the variant, the guide's question, the expected outcome, the key facts that must appear, the facts that must not, the marker prefixes and tools it should use and, for a *without IQ* or *no Fabric IQ* step, the guide's baseline error. |
| [`fabric-ontology.v1.json`](fabric-ontology.v1.json) | The canonical Fabric IQ question that the deployment runner's `verify` phase asks the live `GwmClientMap`: Elena Fischer's `ClientReceipt` rows, expecting the joint account `100-5820` and its payment `PAY-0328-02`. It proves Fabric IQ readiness, not the agents. |
| [`tests/`](tests/test_evals.py) | Unit tests for both files and the agent definitions. |

## The rehearsal file

`rehearsal.v1.json` keeps the walkthrough's step ids, in order, with their stage numbers in the app
(the overview, stage 7's live attach, stage 12's account map and the summary have no agent turn).
`variants` names each variant's agent directory, display name, tools and the marker prefixes its
answers can use; `markerKinds` maps each prefix to its source kind, as the app does. Each step has:

| Field | Meaning |
| --- | --- |
| `id`, `stage`, `challenge` | The step id the app and the scripted answers use, its walkthrough stage and its challenge. |
| `variant`, `persona`, `record`, `question` | As in [`app/src/live/steps.ts`](../../app/src/live/steps.ts): the agent that answers, who asks, the case-record block the app sends and the guide's question, verbatim. The tests hold them equal. |
| `setup` | What must be true before the step, such as *Country guides* being detached for `c3.missing`. |
| `outcome` | The guide's expected answer, adapted to the lean design. |
| `baselineError` | For a *without IQ* or *no Fabric IQ* step: the guide's wrong answer, which the step must reproduce for the comparison to work. |
| `keyFacts` | Facts that must appear. Each passes when the answer contains one of its `anyOf` alternatives, ignoring case, or a paraphrase that you would accept on stage. |
| `mustNot` | Facts that must not appear, with indicative `anyOf` phrases. |
| `markers` | Marker prefixes the answer must use, such as `W` for Work IQ mail or `D` for the client map. A marker outside the variant's own list never passes: a *without IQ* answer can only cite `C` and `U`. |
| `tools` | The tools the step should call, as its `Steps` list and the app's trace panel show. |
| `manualChecks` | Anything else to confirm by eye, such as a Web IQ query without names. |

## Rehearse

Rehearse the day before a session, as the [runbook](../../docs/runbook.md#preparation) schedules,
once DEV is ready (`deploy.py demo check` passes), the three demo emails are in your mailbox and
you have given your consents in the app.

1. Confirm that *Country guides* is **not** attached to `gwm-knowledge`.
2. Ask each agent step **twice**, one question at a time; each ask starts a new conversation. Ask
   `c3.missing` twice, attach *Country guides* as stage 7 does, then ask `c3.connected` twice. Use
   the live app, not mock mode, or the headless rehearsal below.
3. Judge each run against its step in `rehearsal.v1.json`, and note the elapsed time. Keep notes and
   captured replies outside the repository or under the ignored `.artifacts/` folder: replies hold
   mail links and case data, so never commit them.
4. [Reset](../../docs/runbook.md#reset-afterwards): remove *Country guides* from `gwm-knowledge`
   again.

### Headless and side by side

`npm run rehearse` asks the steps without a browser, through the app server's own prompt builder and
Foundry client ([`app/server/rehearsal.ts`](../../app/server/rehearsal.ts)), as your Azure CLI user,
against the deployment that `.env.local` names
([app development](../../docs/development.md#app-development)). It asks every step twice, in
walkthrough order, pauses before `c3.connected` for you to attach *Country guides*, and scores each
reply with the checks below. It records the tools Foundry ran, from its stream, and each turn's
time, and saves the results under the ignored `.artifacts/rehearsal/`.

```sh
npm run rehearse                                   # every step, twice
npm run rehearse -- --step c4.fabric --runs 3      # chosen steps
npm run rehearse -- --score studio-replies.json --label studio
npm run rehearse -- --compare .artifacts/rehearsal/<foundry>.json .artifacts/rehearsal/<studio>.json
```

If you have a separate Copilot Studio implementation, capture its replies to the
same steps in a file such as
`{"label": "studio", "replies": [{"step": "c1.with", "text": "<reply>", "elapsedMs": 41000}]}`,
outside the repository, and score them with `--score`: the same checks, without the tools check,
because that line's connector returns text only. `--compare` then shows each step's passes and
median time for both. Both lines are timed against the Studio connector's 120 seconds
(`--slow-seconds` changes it). The command exits with `0` when every turn passes, `1` when one
fails, `2` on a usage error and `3` when a tool first needs your consent: open the printed link,
accept, and run it again.

## When to use the scripted answer

Every agent stage in the app offers a labelled **Show scripted answer**. Decide per stage from the
two rehearsal runs:

- **Both runs pass:** run the stage live. If it fails on the day, ask once more, then use the
  scripted answer ([recovery](../../docs/runbook.md#recovery)).
- **One run fails:** rehearse it a third time; if that fails too, plan the scripted answer.
- **Both runs fail,** or the turn times out twice: use the scripted answer on the day.
- **A baseline answers correctly** in either run (a *without IQ* or *no Fabric IQ* step without its
  baseline error): use the scripted answer, because the comparison no longer shows anything. The
  likeliest are `c3.without` and `c5.without`, where general knowledge can stand in for the bank's
  guides. A case-record change belongs in
  [`scenario/data/case-records/gwm.json`](../data/case-records/gwm.json), within its leak rules; never
  add document content to the shared instructions to make a baseline fail.
- **`c3.missing` finds the Singapore guide:** *Country guides* is still attached. Remove it and ask
  again.
- **`c4.nofabric` finds the joint account:** something outside Fabric leaked it. Use the scripted
  answer and investigate after the session.

## Run the tests

From the repository root (CI runs this in the Python job):

```sh
python3 -B -m unittest discover -s scenario/evals/tests
```

They check, with the standard library only:

- **The rehearsal file:** its schema; the twelve steps in walkthrough order, with their stages; a
  baseline error exactly for the *without IQ* and *no Fabric IQ* steps; markers and tools that the
  step's variant has; and no phrase that is both required and forbidden.
- **The app's steps:** each question, variant, record and persona equals
  [`app/src/live/steps.ts`](../../app/src/live/steps.ts), read with a regular expression.
- **The Fabric question:** the runner's readiness question asks for the `ClientReceipt` rows of
  `"CL-1001"`, expects `PAY-0328-02` and `100-5820`, and names only properties that the agent's
  Fabric IQ tool also names.
- **The agent definitions:** only the three variant directories, with byte-identical `agent.json`
  and `instructions.md` and no Studio files; `agent.json` holding exactly the display name,
  `kind: prompt`, the model and the reasoning effort, so no structured inputs; exactly each
  variant's tools, each an MCP tool with exactly the fixed keys, so no headers, its server label,
  server URL and connection placeholders, its exact `allowed_tools` and no approval step; the Work
  IQ tool allowing only `fetch`, its description naming the one fixed mail-search path and ruling
  out any action; descriptions within 1,024 characters; only placeholders that the runner's
  `foundry_agent.py` fills, and no credentials.
- **The instructions:** at most 8,000 characters, with no braces; they open with the tools each kind
  of question needs, carry the rules and the refusal that replaces Studio's `ProhibitedAction`
  topic, define the `Sources` and `Steps` sections and every marker prefix, and restate no document
  content or story facts, such as `100-5820`, "joint", "3 months" or `L-2025-014`.

The scorer behind `npm run rehearse` has its own tests in the app's suite
([`app/tests/rehearsal.test.ts`](../../app/tests/rehearsal.test.ts)): every scripted answer passes
its step, and missing facts, forbidden phrases, foreign markers, missing tools and slow turns fail.

## What isn't checked

- **Live behaviour.** Only a live run shows what an agent answers, and only for that turn. The
  runner's [`demo check`](../../docs/development.md#demo-check) proves the platform, not the answers.
- **Tool calls on the Studio line.** Its connector returns text only: the reply's `Steps` list and
  Studio's activity show which tools ran. On the Foundry line, Foundry's stream records them.
- **Answer quality.** You judge the wording, the draft's tone and whether each citation supports its
  fact. The `anyOf` phrases are an aid, not a verdict.
- **Web IQ content.** Public pages change, so only the label and the query's hygiene matter.
