import type { ReactNode } from 'react'
import type { BadgeKind } from '../walkthrough/content.ts'

export default function Badge({ kind = 'neutral', children }: { kind?: BadgeKind; children: ReactNode }) {
  return <span className={`badge ${kind}`}>{children}</span>
}
