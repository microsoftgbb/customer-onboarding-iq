import { AMOUNT_DUE, AMOUNT_RECEIVED, millions } from '../walkthrough/content.ts'
import { PaymentTable, ReconcileTable } from './Blocks.tsx'

export default function Accounts() {
  return (
    <article className="page">
      <h1 className="title">Where the money went</h1>
      <p className="lead">
        CHF {millions(AMOUNT_DUE)}m was due to Elena from the sale, and CHF {millions(AMOUNT_RECEIVED)}m arrived from outside,
        across her personal account and the joint account she shares with Thomas.
      </p>

      <h2 className="section-title">What was due</h2>
      <ReconcileTable />

      <h2 className="section-title">What arrived</h2>
      <PaymentTable includeOwn />

      <p className="footnote">
        Fabric IQ supplies the bank's definitions: joint accounts count, and Elena's own CHF 2.0m transfer between her
        accounts is not money from outside.
      </p>
    </article>
  )
}
