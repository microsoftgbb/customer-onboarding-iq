import type { ReactNode } from 'react'

const PATHS = {
  arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
  back: <path d="M19 12H5m5-5-5 5 5 5" />,
  spark: <path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3Z" />,
  doc: <><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5Z" /><path d="M14 3v5h5M8 12h8M8 16h6" /></>,
  notes: <path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" />,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.3 8a2.8 2.8 0 0 1 5.4 1c0 2-2.7 2-2.7 4M12 16v.2" /></>,
  full: <path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  check: <path d="m5 12 4 4L19 6" />,
  trace: <><circle cx="5" cy="5" r="2" /><circle cx="19" cy="19" r="2" /><path d="M5 7v7a5 5 0 0 0 5 5h7M12 5h7v7m0-7L9 15" /></>,
  settings: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="3" fill="var(--cp-surface)" /><circle cx="15" cy="17" r="3" fill="var(--cp-surface)" /></>,
  compare: <path d="M12 3v18M3 6h6v12H3zM15 6h6v12h-6z" />,
  replay: <path d="M4 10a8 8 0 1 1 1 8M4 4v6h6" />,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></>,
  graph: <><circle cx="5" cy="12" r="3" /><circle cx="18" cy="5" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8 10 7-4M8 14l7 4" /></>,
  play: <path d="m8 4 12 8-12 8V4Z" />,
  folder: <path d="M3 7V5h7l2 3h9v12H3V7Z" />,
  link: <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  book: <path d="M12 5c-3-2-6-2-10-1v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-4-1-7-1-10 1Zm0 0v15" />,
  globe: <><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18" /></>,
  shield: <path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6Zm-4 10 3 3 5-6" />,
  user: <><circle cx="12" cy="7" r="4" /><path d="M4 21v-3a8 8 0 0 1 16 0v3" /></>,
  account: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18m-14 5h4" /></>,
  bank: <path d="m3 8 9-5 9 5H3Zm2 3v7m7-7v7m7-7v7M3 21h18" />,
  pause: <path d="M8 5v14M16 5v14" />,
  sound: <path d="m11 4-5 4H2v8h4l5 4Zm4 4a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" />,
  muted: <path d="m11 4-5 4H2v8h4l5 4Zm5 5 5 6m-5 0 5-6" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1" /></>,
  moon: <path d="M20.5 14A9 9 0 0 1 10 3a9 9 0 1 0 10.5 11Z" />,
  present: <><rect x="3" y="3" width="18" height="13" rx="2" /><path d="M12 16v5m-4 0h8m-6-15 5 3.5-5 3.5Z" /></>,
  layout: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M8 3v18M8 8h13" /></>,
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof PATHS

export default function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  )
}
