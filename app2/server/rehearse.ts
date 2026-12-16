// Rehearse the walkthrough's agent turns without a browser, and compare the Foundry and Copilot Studio lines.
//
//   npm run rehearse                                  every agent step twice, as you, against ../.env.local
//   npm run rehearse -- --step c4.fabric --runs 3     chosen steps
//   npm run rehearse -- --score studio.json           score replies captured from the Copilot Studio line
//   npm run rehearse -- --compare a.json b.json       two results files side by side
//
// Live runs read the app settings (terraform output app_settings, saved as .env.local at the repository root) and ask
// as the Azure CLI's signed-in user, with a token for https://ai.azure.com that stays in memory. Foundry asks each user
// once for consent to Work IQ, as for Fabric IQ: open the link a run prints, accept, then rehearse again. Results hold
// replies with mail links and case data, so they go to the ignored .artifacts/rehearsal/ folder: never commit them.
// Exit codes: 0 all passed, 1 a turn failed its checks, 2 usage error, 3 a tool needs your consent first.
import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createInterface } from 'node:readline/promises'
import { parseArgs, promisify } from 'node:util'
import { AGENT_STEP_IDS } from '../src/live/steps.ts'
import type { StepId } from '../src/live/types.ts'
import { readServerConfig } from './config.ts'
import {
  askStep, compare, readCaptured, readRehearsal, readResults, scoreReply, summarize, type Results, type Scored,
} from './rehearsal.ts'

const ROOT = path.resolve(import.meta.dirname, '../..')
const REHEARSAL = path.join(ROOT, 'scenario/evals/rehearsal.v1.json')
const OUTPUT = path.join(ROOT, '.artifacts/rehearsal')
const FOUNDRY_SCOPE = 'https://ai.azure.com/.default'
// npm runs workspace scripts in app/: paths on the command line are relative to where npm was invoked.
const INVOKED = process.env.INIT_CWD ?? process.cwd()

class Usage extends Error {}

async function json(file: string): Promise<unknown> {
  return JSON.parse(await readFile(path.resolve(INVOKED, file), 'utf8'))
}

async function save(results: Results): Promise<string> {
  await mkdir(OUTPUT, { recursive: true, mode: 0o700 })
  const file = path.join(OUTPUT, `${results.at.replace(/[:.]/g, '-')}-${results.label.replace(/[^\w.-]+/g, '-')}.json`)
  await writeFile(file, `${JSON.stringify(results, null, 2)}\n`, { mode: 0o600 })
  return path.relative(INVOKED, file)
}

async function azureToken(): Promise<string> {
  try {
    const { stdout } = await promisify(execFile)('az', ['account', 'get-access-token', '--scope', FOUNDRY_SCOPE,
      '--query', 'accessToken', '--output', 'tsv'], { timeout: 60_000 })
    const token = stdout.trim()
    if (token.split('.').length === 3) return token
  } catch {
    // Reported below, without the CLI's output.
  }
  throw new Error('Azure CLI could not get a Foundry token for you: sign in with az login as the presenter, then rehearse again.')
}

// c3.missing needs Country guides detached and c3.connected needs it attached, as stage 7 does live.
async function attachBetween(steps: StepId[]): Promise<void> {
  if (!process.stdin.isTTY) {
    throw new Usage('c3.missing and c3.connected need Country guides detached, then attached: rehearse them in two runs.')
  }
  const prompt = createInterface({ input: process.stdin, output: process.stderr })
  await prompt.question(`Attach Country guides to gwm-knowledge in the Foundry portal, as stage 7 does, then press Enter to ask ${steps.join(', ')}. `)
  prompt.close()
}

async function live(values: { step?: string[]; runs?: string; label?: string }, slowMs: number): Promise<Results> {
  const { config, problems } = readServerConfig(process.env)
  if (!config) throw new Usage(`Set the app settings from terraform output app_settings in .env.local:\n- ${problems.join('\n- ')}`)
  const steps = (values.step?.length ? values.step : AGENT_STEP_IDS) as StepId[]
  const unknown = steps.filter((step) => !AGENT_STEP_IDS.includes(step))
  if (unknown.length) throw new Usage(`Unknown step(s): ${unknown.join(', ')}. Steps: ${AGENT_STEP_IDS.join(', ')}.`)
  const runs = Number(values.runs ?? 2)
  if (!Number.isInteger(runs) || runs < 1 || runs > 5) throw new Usage('--runs must be 1 to 5.')
  const rehearsal = readRehearsal(await json(REHEARSAL))
  const ordered = AGENT_STEP_IDS.filter((step) => steps.includes(step))
  const results: Results = { format: 'gwm.rehearsal-results.v1', label: values.label ?? 'foundry', at: new Date().toISOString(), slowMs, replies: [] }
  for (const step of ordered) {
    if (step === 'c3.connected' && ordered.includes('c3.missing')) await attachBetween(ordered.slice(ordered.indexOf(step)))
    // One question at a time, as on stage: each run is a new conversation.
    for (let run = 1; run <= runs; run += 1) {
      process.stderr.write(`${step} run ${run}… `)
      const reply = await askStep(step, run, {
        config,
        token: azureToken,
        onTool: (call) => {
          if (call.state !== 'running') process.stderr.write(`${call.server}${call.state === 'failed' ? ' ✗' : ''} `)
        },
      })
      const scored = scoreReply(rehearsal, reply, slowMs)
      results.replies.push(scored)
      process.stderr.write(`${scored.verdict}\n`)
      if (reply.status === 'needs-consent') {
        process.stderr.write(`${reply.message}\n`)
        return results
      }
    }
  }
  return results
}

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      step: { type: 'string', multiple: true },
      runs: { type: 'string' },
      label: { type: 'string' },
      score: { type: 'string' },
      compare: { type: 'boolean' },
      'slow-seconds': { type: 'string' },
    },
  })
  // The Copilot Studio connector's synchronous limit, so both lines are timed against the same bar.
  const slowMs = Number(values['slow-seconds'] ?? 120) * 1000
  if (!Number.isInteger(slowMs) || slowMs < 10_000) throw new Usage('--slow-seconds must be a whole number from 10.')
  if (values.compare) {
    if (positionals.length !== 2) throw new Usage('--compare takes two results files.')
    const [first, second] = await Promise.all(positionals.map(async (file) => readResults(await json(file))))
    console.log(compare(first, second))
    return 0
  }
  if (positionals.length) throw new Usage(`Unexpected argument: ${positionals[0]}`)
  let results: Results
  if (values.score) {
    const captured = readCaptured(await json(values.score))
    const rehearsal = readRehearsal(await json(REHEARSAL))
    results = {
      format: 'gwm.rehearsal-results.v1', label: values.label ?? captured.label ?? 'captured', at: new Date().toISOString(), slowMs,
      replies: captured.replies.map((reply) => scoreReply(rehearsal, reply, slowMs)),
    }
  } else {
    results = await live(values, slowMs)
  }
  console.log(summarize(results))
  console.log(`Saved ${await save(results)} (holds replies: never commit it).`)
  const verdicts = new Set(results.replies.map((reply: Scored) => reply.status === 'needs-consent' ? 'consent' : reply.verdict))
  return verdicts.has('consent') ? 3 : verdicts.has('fail') || verdicts.has('error') ? 1 : 0
}

main(process.argv.slice(2)).then((code) => {
  process.exitCode = code
}, (error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = error instanceof Usage || (error instanceof TypeError && 'code' in error) ? 2 : 1
})
