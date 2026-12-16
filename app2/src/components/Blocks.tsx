import { Fragment } from 'react'
import { CASE_RECORDS } from '../live/records.ts'
import type { RecordKey } from '../live/types.ts'
import {
  AMOUNT_DUE, AMOUNT_RECEIVED, OWN_TRANSFER_ROW, PAYMENT_ROWS, RECONCILE_ROWS, millions, type Block, type Mail,
} from '../walkthrough/content.ts'
import Icon from './Icon.tsx'

// Renders **bold** spans; React escapes the rest.
export function Rich({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g)
  return <>{parts.map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : <Fragment key={index}>{part}</Fragment>))}</>
}

// The exact block the app sends with the question.
export function RecordText({ record }: { record: RecordKey | 'uploaded' }) {
  const block = record === 'uploaded' ? CASE_RECORDS.uploadedFiles : CASE_RECORDS.records[record]
  return (
    <figure className="record">
      <figcaption>{block.title}</figcaption>
      <pre>{block.text}</pre>
    </figure>
  )
}

export function ReconcileTable() {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Signed agreement</th><th>Section</th><th className="n">CHF m</th></tr></thead>
        <tbody>
          {RECONCILE_ROWS.map((row) => (
            <tr key={row.section}><td>{row.label}</td><td>{row.section}</td><td className="n">{millions(row.chf)}</td></tr>
          ))}
          <tr className="total"><td>Due to Elena at completion</td><td>§5.2</td><td className="n">{millions(AMOUNT_DUE)}</td></tr>
        </tbody>
      </table>
    </div>
  )
}

export function PaymentTable({ includeOwn = false }: { includeOwn?: boolean }) {
  const rows = includeOwn ? [...PAYMENT_ROWS, OWN_TRANSFER_ROW] : PAYMENT_ROWS
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Date / sender</th><th>Receiving account</th><th className="n">CHF m</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.date}-${row.account}`} className={row.excluded ? 'excluded' : row.highlight ? 'highlight' : undefined}>
              <td>{row.date}<br /><span className="small muted">{row.sender}</span></td>
              <td>{row.account}<br /><span className="small muted">{row.holders}</span></td>
              <td className="n">{millions(row.chf)}</td>
            </tr>
          ))}
          <tr className="total"><td colSpan={2}>Money from outside, from the sale</td><td className="n">{millions(AMOUNT_RECEIVED)}</td></tr>
        </tbody>
      </table>
    </div>
  )
}

function MailView({ mail }: { mail: Mail }) {
  return (
    <div className="mail">
      {mail.forwardedBy && <p className="mail-forward">{mail.forwardedBy}</p>}
      <dl className="mail-head">
        <dt>From</dt><dd>{mail.from}</dd>
        <dt>To</dt><dd>{mail.to}</dd>
        <dt>Sent</dt><dd>{mail.sent}</dd>
        <dt>Subject</dt><dd>{mail.subject}</dd>
      </dl>
      {mail.body.map((line) => <p key={line}><Rich text={line} /></p>)}
      {mail.attachment && <span className="attachment"><Icon name="doc" />{mail.attachment}</span>}
    </div>
  )
}

function BlockView({ block }: { block: Block }) {
  switch (block.kind) {
    case 'title':
      return <h3>{block.text}</h3>
    case 'heading':
      return <h4>{block.text}</h4>
    case 'text':
      return <p className={block.muted ? 'muted small' : undefined}><Rich text={block.text} /></p>
    case 'quote':
      return <div className="document-quote"><Rich text={block.text} /></div>
    case 'list': {
      const items = block.items.map((item) => <li key={item}><Rich text={item} /></li>)
      return block.ordered ? <ol>{items}</ol> : <ul>{items}</ul>
    }
    case 'mail':
      return <MailView mail={block.mail} />
    case 'record':
      return <RecordText record={block.record} />
    case 'table':
      return block.table === 'reconcile' ? <ReconcileTable /> : <PaymentTable includeOwn />
  }
}

export default function Blocks({ blocks }: { blocks: Block[] }) {
  return <>{blocks.map((block, index) => <BlockView key={index} block={block} />)}</>
}
