// The MCP tool calls Foundry reported for a turn: live while the agent works, and in the trace afterwards.
import { SERVER_IQ } from '../live/protocol.ts'
import type { ToolCall } from '../live/types.ts'
import { toolName } from '../walkthrough/connections.ts'
import { formatElapsed } from '../walkthrough/turns.ts'
import Badge from './Badge.tsx'

function status(call: ToolCall): string {
  if (call.state === 'running') return 'running…'
  if (call.state === 'failed') return 'failed'
  return call.ms === undefined ? 'done' : formatElapsed(call.ms, true)
}

export default function ToolCalls({ calls, label }: { calls: ToolCall[]; label: string }) {
  if (!calls.length) return null
  return (
    <ul className="tool-progress" aria-label={label}>
      {calls.map((call) => (
        <li key={call.id}>
          <Badge kind={call.state === 'failed' ? 'bad' : SERVER_IQ[call.server] ?? 'neutral'}>{toolName(call)} · {status(call)}</Badge>
        </li>
      ))}
    </ul>
  )
}
