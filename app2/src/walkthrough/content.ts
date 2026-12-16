// Static walkthrough content: the overview, the evidence library, the account map, the summary, the
// configuration panel, the Q&A and help. Adapted from the click-through with the lean plan's edits
// (§3): Foundry prompt agents, Outlook mail, OneLake folders, Web IQ only as public context in
// Challenge 3, no data agent, and the tool calls Foundry reports next to the agent's own steps.
import { AGENT_STEPS } from '../live/steps.ts'
import type { IqKey, RecordKey, SourceKind, SourceLine, Variant } from '../live/types.ts'
import type { MapNode } from './navigation.ts'
import { STAGES, chapterAt, isAgentStage } from './stages.ts'

export type BadgeKind = IqKey | 'neutral' | 'good' | 'bad' | 'warn'

export type EvidenceId =
  | 'mail-agreement' | 'mail-recap' | 'mail-family' | 'upload-v32' | 'cdg-v40' | 'cg-sg' | 'spa' | 'evg' | 'register'
  | 'receipts' | 'lesson-014' | 'lesson-011' | 'raymond' | 'case-basic' | 'case-full' | 'public-context'

export interface Mail {
  from: string
  to: string
  sent: string
  subject: string
  body: string[]
  attachment?: string
  forwardedBy?: string
}

// Text may use **bold**; the renderer escapes everything else.
export type Block =
  | { kind: 'title'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'text'; text: string; muted?: boolean }
  | { kind: 'quote'; text: string }
  | { kind: 'list'; items: string[]; ordered?: boolean }
  | { kind: 'mail'; mail: Mail }
  // The exact case-record block the app sends with the question.
  | { kind: 'record'; record: RecordKey | 'uploaded' }
  | { kind: 'table'; table: 'reconcile' | 'payments' }

export interface Evidence {
  title: string
  kind: SourceKind
  system: string
  meta: string
  path: string
  body: Block[]
}

export const DISCLAIMER = "Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy."
export const FOUNDRY_PORTAL_URL = 'https://ai.azure.com'
export const KNOWLEDGE_BASE = 'gwm-knowledge'

export function badgeFor(kind: SourceKind): BadgeKind {
  return kind === 'case' || kind === 'upload' ? 'neutral' : kind
}

export const SOURCE_KIND_NAMES: Record<SourceKind, string> = {
  work: 'Work IQ',
  foundry: 'Foundry IQ',
  fabric: 'Fabric IQ',
  web: 'Web IQ',
  case: 'Case records',
  upload: 'Uploaded file',
}

// Amounts in whole CHF (contract §2): integers, so the arithmetic is exact.
export const FINANCIALS = Object.freeze({
  price: 48_000_000, fees: 2_300_000, debt: 3_800_000, holdback: 4_800_000, bonus: 5_900_000,
  personal: 25_000_000, joint: 6_200_000, own: 2_000_000,
})
export const AMOUNT_DUE = FINANCIALS.price - FINANCIALS.fees - FINANCIALS.debt - FINANCIALS.holdback - FINANCIALS.bonus
export const AMOUNT_RECEIVED = FINANCIALS.personal + FINANCIALS.joint

export function millions(chf: number): string {
  return new Intl.NumberFormat('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(chf / 1_000_000)
}

export const RECONCILE_ROWS: { label: string; section: string; chf: number }[] = [
  { label: 'Purchase price (headline price)', section: '§2.2', chf: FINANCIALS.price },
  { label: 'Less: transaction fees', section: '§2.5', chf: FINANCIALS.fees },
  { label: 'Less: company debt repaid', section: '§3.4', chf: FINANCIALS.debt },
  { label: 'Less: held back until March 2027', section: '§3.6', chf: FINANCIALS.holdback },
  { label: 'Less: staff bonus pool', section: '§4.1', chf: FINANCIALS.bonus },
]

export interface PaymentRow {
  date: string
  sender: string
  account: string
  holders: string
  chf: number
  highlight?: boolean
  excluded?: boolean
}

export const PAYMENT_ROWS: PaymentRow[] = [
  { date: '28 Mar 2026', sender: 'Contoso Industrial Group', account: '100-4471', holders: 'Elena · personal', chf: FINANCIALS.personal },
  {
    date: '28 Mar 2026', sender: 'Contoso Industrial Group', account: '100-5820', holders: 'Thomas main / Elena joint',
    chf: FINANCIALS.joint, highlight: true,
  },
]

export const OWN_TRANSFER_ROW: PaymentRow = {
  date: '15 Apr 2026', sender: 'Elena · own transfer', account: '100-4471 to 100-5820', holders: 'Left out of money from outside',
  chf: FINANCIALS.own, excluded: true,
}

const MAILBOX = "Presenter's mailbox"
const ONELAKE = 'OneLake › GwmData › Files/gwm'

export const EVIDENCE: Record<EvidenceId, Evidence> = {
  'mail-agreement': {
    title: 'The agreement was already received', kind: 'work', system: 'Outlook · Work IQ', meta: 'Marco Brunner · 7 Oct 2026',
    path: `${MAILBOX} › [GWM demo] Signed sale agreement received – Elena Fischer`,
    body: [
      {
        kind: 'mail',
        mail: {
          from: 'Marco Brunner, client advisor, Zurich', to: 'Client team – Fischer', sent: '7 October 2026',
          subject: '[GWM demo] Signed sale agreement received – Elena Fischer',
          body: [
            "Elena Fischer sent the signed sale agreement for Fabrikam today, 7 October 2026. I've filed it for her review.",
            'Sofia will add it to case 24-117.',
          ],
          attachment: 'Fabrikam_Sale_Agreement_signed.pdf',
        },
      },
      { kind: 'heading', text: 'What this supports' },
      { kind: 'text', text: "The team had the signed agreement by 7 October, so the next email shouldn't ask Elena for it again." },
    ],
  },
  'mail-recap': {
    title: 'Elena is moving to Singapore', kind: 'work', system: 'Outlook · Work IQ', meta: 'Call recap · 14 Oct 2026',
    path: `${MAILBOX} › [GWM demo] Recap: review call with Elena Fischer – 14 October 2026`,
    body: [
      {
        kind: 'mail',
        mail: {
          from: 'Marco Brunner, client advisor, Zurich', to: 'Client team – Fischer', sent: '14 October 2026',
          subject: '[GWM demo] Recap: review call with Elena Fischer – 14 October 2026',
          body: [
            'Recap of the review call with Elena Fischer on 14 October 2026.',
            'Notes: Elena confirmed she is moving to Singapore on 1 December 2026. Her account stays with the Zurich team.',
            'Action: Marco to check what changes for her.',
          ],
        },
      },
      { kind: 'quote', text: 'The move is client context from the call, not something inferred from a policy document.' },
    ],
  },
  'mail-family': {
    title: 'A family investment company', kind: 'work', system: 'Outlook · Work IQ',
    meta: 'Elena Fischer to Marco Brunner · 18 Oct 2026',
    path: `${MAILBOX} › FW: [GWM demo] Family investment company in Singapore`,
    body: [
      {
        kind: 'mail',
        mail: {
          from: 'Elena Fischer', to: 'Marco Brunner', sent: '18 October 2026',
          subject: '[GWM demo] Family investment company in Singapore',
          body: [
            'Thank you again for our call on 14 October.',
            "After the move, I plan to set up a small family investment company in Singapore to look after our family's investments. Nothing is decided yet, but I wanted you to know early.",
          ],
          forwardedBy: 'Forwarded to the client team by Marco Brunner',
        },
      },
      { kind: 'heading', text: 'Why the agent uses it' },
      { kind: 'text', text: 'Section 6 of the Singapore guide applies to Elena because of what she told the team.' },
    ],
  },
  'upload-v32': {
    title: 'The outdated six-month rule', kind: 'upload', system: 'File uploaded to the version without IQ',
    meta: 'Client documents guide v3.2 · uploaded 3 Jun 2026',
    path: 'GWM assistant – without IQ › Files uploaded to this agent › Client_documents_guide_v3.2.docx',
    body: [
      { kind: 'title', text: 'Client documents guide' },
      { kind: 'text', text: 'Version 3.2 · Effective 1 February 2026', muted: true },
      { kind: 'heading', text: '§3.2 Proof of address' },
      { kind: 'quote', text: 'Proof of address must be no more than **6 months** old on the day it is checked.' },
      {
        kind: 'text',
        text: 'The app sends this copy with every question to the version without IQ, as its "Files uploaded to this agent". Version 4.0 replaced it on 1 November 2026.',
      },
      { kind: 'text', text: '**Demo date:** 11 November 2026. A document dated 12 May is still within six months on that date.' },
      { kind: 'heading', text: 'What the app sends' },
      { kind: 'record', record: 'uploaded' },
    ],
  },
  'cdg-v40': {
    title: 'The current three-month rule', kind: 'foundry', system: 'Foundry IQ · Bank instructions',
    meta: 'Client documents guide v4.0 · effective 1 Nov 2026', path: `${ONELAKE}/bank-instructions/current/CDG_v4.0.md`,
    body: [
      { kind: 'title', text: 'Client documents guide' },
      { kind: 'text', text: 'Version 4.0 · Effective 1 November 2026 · Published · Replaces version 3.2', muted: true },
      { kind: 'heading', text: '§3.2 Proof of address' },
      { kind: 'quote', text: 'Proof of address must be no more than **3 months** old on the day it is checked.' },
      { kind: 'heading', text: '§5.1 Client details' },
      {
        kind: 'text',
        text: 'When a client changes country of residence, update the country of residence and the address in the client record before the move date. Once the client has moved, request new proof of address for the new address.',
      },
      { kind: 'text', text: 'Version 3.2 is in the archive folder, which gwm-knowledge leaves out.', muted: true },
    ],
  },
  'cg-sg': {
    title: 'Country guide – Singapore', kind: 'foundry', system: 'Foundry IQ · Country guides',
    meta: 'Version 2.3 · effective 1 Sep 2026 · Published', path: `${ONELAKE}/country-guides/published/CG-SG_v2.3.md`,
    body: [
      { kind: 'title', text: 'Country guide – Singapore' },
      { kind: 'text', text: 'Owner: Cross-Border team · Version 2.3 · Published', muted: true },
      { kind: 'heading', text: '§2 Sending investment ideas' },
      { kind: 'text', text: 'Ideas may only be sent to clients living in Singapore if the client has asked for them. Keep a note of the request.' },
      { kind: 'heading', text: '§4 Visiting clients' },
      { kind: 'text', text: 'Any trip to meet clients in Singapore needs approval from the Cross-Border team at least **4 weeks before travel**.' },
      { kind: 'heading', text: '§5 When a client moves to Singapore' },
      { kind: 'text', text: "Update the client's country of residence before the move date. Review which services can continue." },
      { kind: 'heading', text: '§6 Companies and family structures' },
      {
        kind: 'text',
        text: 'If the client sets up a company or a family investment company in Singapore, refer to the Cross-Border team before anything is opened.',
      },
      { kind: 'quote', text: 'Draft v2.4 and the archived v2.2 sit in folders that the Country guides source leaves out.' },
    ],
  },
  spa: {
    title: 'Signed sale agreement', kind: 'foundry', system: 'Foundry IQ · Case files', meta: 'Case 24-117 · signed 16 Mar 2026',
    path: `${ONELAKE}/case-files/24-117/SPA-24-117_v1.md`,
    body: [
      { kind: 'title', text: 'Fabrikam Robotics AG · Share purchase agreement' },
      { kind: 'text', text: 'Buyer: **Contoso Industrial Group**. Seller: **Elena Fischer**. Amounts in CHF millions.' },
      { kind: 'table', table: 'reconcile' },
      { kind: 'heading', text: 'Held back' },
      { kind: 'text', text: 'CHF 4.8m is held back until March 2027 (§3.6); it is not part of the CHF 31.2m due at completion.' },
      { kind: 'text', text: "Paid to the seller's nominated accounts. The agreement names no account numbers." },
      { kind: 'quote', text: "The agreement supplies the client's amounts. Evidence guide §2 supplies the method." },
    ],
  },
  evg: {
    title: 'Reconciliation method', kind: 'foundry', system: 'Foundry IQ · Shared definitions', meta: 'Evidence guide v2.0 · §2',
    path: `${ONELAKE}/shared-definitions/EVG_v2.0.md`,
    body: [
      { kind: 'title', text: 'Evidence guide' },
      { kind: 'heading', text: '§2 Company-sale proceeds' },
      {
        kind: 'quote',
        text: 'Compare the money received with the amount due to the client under the signed agreement, not the headline price. List each deduction with its section.',
      },
      { kind: 'text', text: "The guide defines the method. It does **not** contain Elena's price, deductions or payments." },
    ],
  },
  register: {
    title: "Fabrikam's board changes", kind: 'foundry', system: 'Foundry IQ · Case files',
    meta: 'Commercial register extract · 25 Mar 2026', path: `${ONELAKE}/case-files/24-117/REG-FABRIKAM_v1.md`,
    body: [
      { kind: 'title', text: 'Fabrikam Robotics AG' },
      { kind: 'text', text: 'Commercial register extract · 25 March 2026', muted: true },
      { kind: 'heading', text: 'Board changes' },
      { kind: 'list', items: ['Elena Fischer, founder and chair, has left the board.', 'New board members appointed by Contoso Industrial Group.'] },
      {
        kind: 'quote',
        text: 'A case document filed for case 24-117 and found through Foundry IQ. It corroborates the sale; the agreement and the payments give the amounts.',
      },
    ],
  },
  receipts: {
    title: 'The payments and account relationships', kind: 'fabric', system: 'Fabric IQ · GWM Client Map',
    meta: 'ClientReceipt rows · CL-1001 · 2026', path: 'Fabric › GwmData › client_receipts, read through the GwmClientMap ontology',
    body: [
      { kind: 'title', text: "Money from outside into Elena's accounts" },
      {
        kind: 'text',
        text: 'The map counts accounts where Elena is the **main or joint holder**, and leaves out transfers between her own accounts.',
      },
      { kind: 'table', table: 'payments' },
      { kind: 'heading', text: 'Source tables' },
      {
        kind: 'text', muted: true,
        text: 'crm_clients · core_accounts · core_account_holders · payments_incoming · ref_organisations · client_receipts',
      },
      { kind: 'quote', text: 'Thomas is the main holder of 100-5820. Elena is a joint holder, so its CHF 6.2m receipt counts.' },
    ],
  },
  'lesson-014': {
    title: 'A news article alone is not proof', kind: 'foundry', system: 'Foundry IQ · Approved review lessons',
    meta: 'L-2025-014 · Published 20 Oct 2026', path: `${ONELAKE}/review-lessons/published/L-2025-014_v1.md`,
    body: [
      { kind: 'title', text: 'Lesson L-2025-014' },
      { kind: 'text', text: '**A news article alone is not proof of a company sale**' },
      { kind: 'text', text: 'From case review 23-882 · Approved by the Case Review Board · Published 20 October 2026', muted: true },
      { kind: 'heading', text: 'What happened' },
      {
        kind: 'text',
        text: 'A file used only a news article to show that the client had sold a company. The final deal was smaller than announced. The file was sent back and the client was contacted twice.',
      },
      { kind: 'heading', text: 'The lesson' },
      { kind: 'text', text: 'Treat news as a pointer, not as proof.' },
      { kind: 'heading', text: 'What to collect' },
      {
        kind: 'list', ordered: true,
        items: [
          'The signed sale agreement.',
          "Proof that the money arrived in the client's accounts.",
          'The official company register entry showing the change of owner or board.',
        ],
      },
      { kind: 'heading', text: 'Applies to' },
      { kind: 'text', text: 'Every new client file and annual review where wealth comes from selling a company.' },
    ],
  },
  'lesson-011': {
    title: 'Compare receipts with the amount due', kind: 'foundry', system: 'Foundry IQ · Approved review lessons',
    meta: 'L-2025-011 · Published 3 Jun 2026', path: `${ONELAKE}/review-lessons/published/L-2025-011_v1.md`,
    body: [
      { kind: 'title', text: 'Lesson L-2025-011' },
      { kind: 'text', text: '**Compare money received with the amount due**' },
      { kind: 'text', text: 'From case review 24-219 · Approved by the Case Review Board · Published 3 June 2026', muted: true },
      { kind: 'quote', text: 'Check that the amount received matches the amount due in the signed agreement, not the headline price.' },
      { kind: 'text', text: 'Read it together with L-2025-014: the right documents and the amount reconciliation are both needed.' },
    ],
  },
  raymond: {
    title: "Raymond Lim's current file", kind: 'case', system: 'Case records (demo)', meta: 'Raymond Lim · annual review 26-031',
    path: 'Sent by the app with every Challenge 5 question',
    body: [
      { kind: 'title', text: 'Raymond Lim · Annual review' },
      { kind: 'text', text: 'Raymond sold Northwind Logistics in 2025. The file holds a news article and a bank statement.' },
      { kind: 'heading', text: 'Not on file' },
      { kind: 'list', items: ['The signed sale agreement.', 'The official company register entry.'] },
      { kind: 'heading', text: 'What the app sends' },
      { kind: 'record', record: 'raymond' },
      { kind: 'text', text: 'The guide gives no amount for Raymond; the demo does not invent one.', muted: true },
    ],
  },
  'case-basic': {
    title: 'Basic client fields', kind: 'case', system: 'Case records (demo)', meta: 'Elena Fischer · client profile',
    path: 'Sent by the app with every question in Challenges 1 to 3',
    body: [
      {
        kind: 'text',
        text: "Every version gets the same basic fields. They don't record that the agreement arrived or that Elena is moving: that is in Marco's mail.",
      },
      { kind: 'heading', text: 'What the app sends' },
      { kind: 'record', record: 'basic' },
    ],
  },
  'case-full': {
    title: 'Case 24-117 record', kind: 'case', system: 'Case records (demo)', meta: 'Elena Fischer · source of wealth',
    path: 'Sent by the app with every question in Challenge 4',
    body: [
      {
        kind: 'text',
        text: "Every version gets the same case record: the headline price and the CHF 25.0m receipt. The agreement's contents are in Foundry IQ, and the joint account only in the client map.",
      },
      { kind: 'heading', text: 'What the app sends' },
      { kind: 'record', record: 'full' },
    ],
  },
  'public-context': {
    title: 'Public context (Web IQ)', kind: 'web', system: 'Web IQ · public web', meta: 'Challenge 3 only · for example mas.gov.sg',
    path: 'A live web result: the page and its wording vary between runs',
    body: [
      { kind: 'title', text: 'Public context, not a bank rule' },
      {
        kind: 'text',
        text: 'Once the agent with IQ has found the approved Singapore guide, it may add one line of public regulatory context, for example from the Monetary Authority of Singapore (mas.gov.sg).',
      },
      {
        kind: 'text',
        text: "Web IQ searches the public web when the question is asked, so the page and wording vary between runs, and the line may be missing. There's no trusted-site allow-list.",
      },
      {
        kind: 'text',
        text: "The query never includes a person's name, a client detail or a case ID. The bank's rules come only from the approved country guide.",
      },
    ],
  },
}

export const EVIDENCE_ORDER = Object.keys(EVIDENCE) as EvidenceId[]

const CASE_EVIDENCE: Record<RecordKey, EvidenceId> = { basic: 'case-basic', full: 'case-full', raymond: 'raymond' }

// The demo copy behind a source line the agent cited, when one matches. The line is the agent's own
// text, so this is a best-effort match on names it is told to use.
export function relatedEvidence(line: Pick<SourceLine, 'kind' | 'text'>, record: RecordKey): EvidenceId | undefined {
  const text = line.text.toLowerCase()
  switch (line.kind) {
    case 'case':
      return CASE_EVIDENCE[record]
    case 'upload':
      return 'upload-v32'
    case 'web':
      return 'public-context'
    case 'fabric':
      return 'receipts'
    case 'work':
      if (text.includes('family investment')) return 'mail-family'
      if (text.includes('recap') || text.includes('review call') || text.includes('14 oct')) return 'mail-recap'
      if (text.includes('agreement') || text.includes('7 oct')) return 'mail-agreement'
      return undefined
    case 'foundry':
      if (text.includes('l-2025-014')) return 'lesson-014'
      if (text.includes('l-2025-011')) return 'lesson-011'
      if (text.includes('singapore') || text.includes('country guide') || text.includes('cg-sg')) return 'cg-sg'
      if (text.includes('evidence guide')) return 'evg'
      if (text.includes('register')) return 'register'
      if (text.includes('agreement') || text.includes('spa-24-117')) return 'spa'
      if ((text.includes('client documents guide') || text.includes('cdg')) && !text.includes('v3.2')) return 'cdg-v40'
      return undefined
  }
}

export const MAP_NODES: Record<MapNode, { title: string; body: string; evidence: EvidenceId }> = {
  elena: {
    title: 'Elena Fischer', evidence: 'receipts',
    body: "Main holder of personal account 100-4471 and joint holder of account 100-5820. Both accounts count when asking about Elena's money from outside.",
  },
  thomas: {
    title: 'Thomas Fischer', evidence: 'receipts',
    body: 'Main holder of joint account 100-5820. A query that only looks for Elena as the main holder misses this account.',
  },
  personal: {
    title: '100-4471 · Personal account', evidence: 'receipts',
    body: 'Elena is the main holder. CHF 25.0m arrived from Contoso Industrial Group on 28 March 2026. The first two answers see only this account.',
  },
  joint: {
    title: '100-5820 · Joint account', evidence: 'receipts',
    body: 'Thomas is the main holder; Elena is a joint holder. The shared definition includes this account and reveals the CHF 6.2m receipt.',
  },
  payment25: {
    title: 'CHF 25.0m · Sale proceeds', evidence: 'receipts',
    body: 'Money from outside: Contoso Industrial Group to account 100-4471 on 28 March 2026. Included in the total.',
  },
  payment62: {
    title: 'CHF 6.2m · The "missing" receipt', evidence: 'receipts',
    body: "Money from outside: Contoso Industrial Group to joint account 100-5820 on 28 March 2026. The money wasn't missing; the account relationship was.",
  },
  own: {
    title: 'CHF 2.0m · Own transfer', evidence: 'receipts',
    body: "Moved from 100-4471 to 100-5820 on 15 April 2026. It moves Elena's own money, so it is left out of money from outside, which avoids double counting.",
  },
  buyer: {
    title: 'Contoso Industrial Group', evidence: 'spa',
    body: 'Buyer of Fabrikam Robotics AG. Its two 28 March payments total CHF 31.2m, matching the amount due under the signed agreement.',
  },
}

export const DEFINITIONS: { name: string; rule: string; text: string }[] = [
  { name: "A client's accounts", rule: 'ClientAccountsIncludeJointHolders', text: 'All accounts where the client is the main holder **or a joint holder**.' },
  { name: 'Money from outside', rule: 'MoneyFromOutsideExcludesOwnTransfers', text: "Leave out transfers between the client's own accounts." },
  { name: 'Amounts', rule: 'AmountsInChf', text: 'Shown in CHF at the rate on the day the money arrived. All demo payments are in CHF.' },
]

// The GWM Client Map's bindings to the GwmData lakehouse (contract §3).
export const BINDINGS: { concept: string; table: string }[] = [
  { concept: 'Client', table: 'crm_clients' },
  { concept: 'Case', table: 'crm_cases' },
  { concept: 'Account', table: 'core_accounts' },
  { concept: 'holds (main or joint holder)', table: 'core_account_holders' },
  { concept: 'Payment', table: 'payments_incoming' },
  { concept: 'Organisation', table: 'ref_organisations' },
  { concept: 'ClientReceipt (definitions applied)', table: 'client_receipts' },
]

export interface KnowledgeSource {
  name: string
  rule: string
  // The OneLake folder under the GwmData lakehouse's Files.
  folder: string
  source: string
}

// gwm-knowledge's attached sources (contract §8); Country guides is attached live in Challenge 3.
export const KNOWLEDGE_SOURCES: KnowledgeSource[] = [
  { name: 'Bank instructions', rule: 'Current only; Archive excluded', folder: 'gwm/bank-instructions/current', source: 'gwm-bank-instructions' },
  { name: 'Shared definitions', rule: 'Glossary and Evidence guide', folder: 'gwm/shared-definitions', source: 'gwm-shared-definitions' },
  { name: 'Approved review lessons', rule: 'Published only', folder: 'gwm/review-lessons/published', source: 'gwm-review-lessons' },
  { name: 'Case files', rule: 'Case 24-117: signed agreement and register extract', folder: 'gwm/case-files', source: 'gwm-case-files' },
]

export const COUNTRY_GUIDES: KnowledgeSource = {
  name: 'Country guides', rule: 'Published only; Drafts and Archive excluded', folder: 'gwm/country-guides/published',
  source: 'gwm-country-guides',
}

export const TIMELINE: { date: string; text: string; now?: boolean }[] = [
  { date: '18 Mar', text: 'Contoso announces its CHF 48m acquisition of Fabrikam Robotics.' },
  { date: '28 Mar', text: 'The sale money arrives in two Woodgrove accounts.' },
  { date: '7 Oct', text: 'Marco emails the team: the signed sale agreement has arrived.' },
  { date: '14 Oct', text: 'On a review call, Elena says she is moving to Singapore.' },
  { date: '18 Oct', text: 'Elena emails Marco about a family investment company.' },
  { date: '1 Nov', text: 'The new client documents guide (v4.0) takes effect.' },
  { date: '11 Nov', text: 'Our demo: review preparation at Woodgrove.', now: true },
  { date: '1 Dec', text: 'Elena moves; her account stays with the Zurich team.' },
]

export const IQ_TILES: { key: IqKey; title: string; text: string }[] = [
  { key: 'work', title: 'Work IQ', text: "What the team knows: Marco's Outlook mail, read as the signed-in user." },
  {
    key: 'foundry', title: 'Foundry IQ',
    text: 'What the bank officially says: approved guides, definitions, lessons and case files in governed OneLake folders.',
  },
  { key: 'fabric', title: 'Fabric IQ', text: 'What the data means: the GWM Client Map of clients, accounts and payments, with shared definitions.' },
  { key: 'web', title: 'Web IQ', text: 'What the world says: public regulator context, used in Challenge 3 and labelled as such.' },
]

export const SUMMARY_CARDS: { title: string; result: string; text: string; iq: IqKey }[] = [
  { title: 'Client context', result: 'No duplicate request', iq: 'work', text: "Uses the agreement email and the call recap already in Marco's mailbox." },
  {
    title: 'Current policy', result: 'One approved rule', iq: 'foundry',
    text: 'Uses v4.0 from the approved folder rather than an uploaded June copy, with the exact section.',
  },
  {
    title: 'Cross-border', result: 'A grounded checklist', iq: 'foundry',
    text: "Says when the approved guide is missing, then combines the Singapore guide with the client's own plans, and labels public context.",
  },
  {
    title: 'Wealth evidence', result: 'CHF 31.2m reconciled', iq: 'fabric',
    text: 'Combines the agreement, the Evidence guide and both accounts from the client map; leaves out the own transfer.',
  },
  {
    title: 'Review lessons', result: 'The lesson reaches the next case', iq: 'foundry',
    text: "Daniel applies an approved lesson to Raymond's review without anyone changing the agent.",
  },
]

export const PILOT = {
  scope: '6 to 8 weeks: selected bank instructions, one country-guide set, approved review lessons and a small client-account-payment model.',
  measure: 'Review preparation time, files sent back, correct source attribution and user trust. People keep responsibility for review and action.',
}

export const DEPLOYMENT_NOTE =
  'In this demo the approved documents are files in governed OneLake folders, indexed by Foundry IQ in Azure AI Search; the agents are Microsoft Foundry prompt agents, and Web IQ searches the public web for public context. Confirm permissions, processing locations and feature availability for the intended deployment.'

// Shared by all three versions (contract §10); only the tools differ.
export const INSTRUCTIONS_SUMMARY = [
  'Help client advisors draft client messages, analysts prepare case evidence, and advisors check annual-review files.',
  "Treat the request's reference date as today. Use the case records and any uploaded files in the request.",
  'Use what the team already knows; never ask a client for something we already have.',
  "Follow the bank's approved guides, the Evidence guide and approved review lessons.",
  "For accounts and payments, ask the client map one question about the client's receipts.",
  'Use Web IQ only for public regulatory context, labelled "Public context, not a bank rule".',
  "Cite every fact. Say when your sources don't support an answer.",
  'People decide: never approve, send, submit or change records.',
]

export type ToolKey = IqKey | 'case' | 'upload' | 'model'

// The configuration panel's marks follow the citation prefixes, as in the context aside.
export const TOOL_MARKS: Record<ToolKey, string> = { work: 'W', foundry: 'F', fabric: 'D', web: 'Web', case: 'C', upload: 'U', model: 'M' }

export const TOOL_ROWS: { key: ToolKey; name: string; detail: string; variants: Variant[] }[] = [
  {
    key: 'work', name: 'Work IQ · Mail', detail: 'Searches and reads Outlook mail as the signed-in user',
    variants: ['with_iq', 'no_fabric'],
  },
  {
    key: 'foundry', name: 'Foundry IQ · gwm-knowledge', detail: 'Approved documents in governed OneLake folders',
    variants: ['with_iq', 'no_fabric'],
  },
  {
    key: 'web', name: 'Web IQ · public context', detail: 'Public regulator context; no names, client details or case IDs in queries',
    variants: ['with_iq', 'no_fabric'],
  },
  {
    key: 'fabric', name: 'Fabric IQ · GWM Client Map', detail: "One question about the client's ClientReceipt rows; read-only",
    variants: ['with_iq'],
  },
  { key: 'case', name: 'Case records (demo)', detail: 'Sent by the app with every question', variants: ['with_iq', 'no_fabric', 'without_iq'] },
  { key: 'upload', name: 'Uploaded file', detail: 'Client_documents_guide_v3.2.docx, uploaded 3 Jun 2026', variants: ['without_iq'] },
  {
    key: 'model', name: 'General model knowledge', detail: "The guide's baseline: general knowledge plus uploaded files",
    variants: ['without_iq'],
  },
]

// The guide's illustration of uploaded copies drifting apart (Challenge 2).
export const POLICY_COPIES: { agent: string; copy: string; answer: string; right: boolean }[] = [
  { agent: 'Client Communication', copy: 'v3.2, uploaded 3 Jun', answer: 'Valid', right: false },
  { agent: 'Case Preparation', copy: 'v4.0, uploaded 2 Nov', answer: 'Not valid', right: true },
  { agent: 'Annual Review, Singapore', copy: 'v3.1_SG, uploaded 12 Jun', answer: 'Valid', right: false },
]

export const LESSONS: { id: string; title: string; published: string; evidence?: EvidenceId }[] = [
  { id: 'L-2025-014', title: 'Company-sale evidence', published: '20 Oct 2026', evidence: 'lesson-014' },
  { id: 'L-2025-011', title: 'Amount due', published: '3 Jun 2026', evidence: 'lesson-011' },
  { id: 'L-2025-006', title: 'Current power of attorney', published: '12 Feb 2026' },
]

export const KNOWLEDGE_RULES =
  'Bank instructions: current folder, Archive excluded. Shared definitions: Glossary and Evidence guide. Approved review lessons: Published only. Case files: case 24-117. Country guides: attached live in Challenge 3, Published only. Each source indexes one OneLake folder and refreshes every hour.'

export const QA: { question: string; answer: string }[] = [
  {
    question: 'Is this connected to Microsoft products?',
    answer: 'Yes. Each answer comes live from a Microsoft Foundry agent in one of three versions: with IQ, without Fabric IQ and without IQ. The app sends the preset question and the case records as the signed-in user, and never writes to client systems. Every step also has a labelled scripted answer from the demo guide as a fallback.',
  },
  {
    question: 'What is the comparison showing?',
    answer: 'One agent definition with the same model, instructions and question in three versions; only the connected tools differ. Live answers vary between runs. The baseline mistakes are what the guide expects, not proof that every agent without IQ must fail, so rehearse each step before presenting.',
  },
  {
    question: 'Where is the information stored?',
    answer: "All demo data is fictional. The approved documents are files in governed OneLake folders in Microsoft Fabric, and Foundry IQ indexes them in an Azure AI Search service in the demo subscription. The accounts and payments are tables in the GwmData lakehouse, and the three emails are in the presenter's mailbox. Confirm storage and processing locations for any real deployment.",
  },
  {
    question: 'How are permissions handled?',
    answer: "Work IQ mail and Fabric IQ run as the signed-in user, so mailbox and Fabric permissions apply. Foundry IQ reads the approved documents with the Foundry project's own identity, controlled per knowledge source by Azure AI Search roles, not per document; only people with a Foundry role on the project can ask the agents. The demo uses one presenter account, so it doesn't demonstrate per-user isolation: Marco, Sofia and Daniel are labels.",
  },
  {
    question: 'Can it search the whole internet?',
    answer: "Web IQ searches the public web. In this demo it's used only for public regulatory context in Challenge 3, labelled \"Public context, not a bank rule\", and there's no trusted-site allow-list. The agent's instructions keep names, client details and case IDs out of web queries, and the bank's rules come only from approved documents.",
  },
  {
    question: 'Does Fabric IQ copy our data?',
    answer: "No. The GWM Client Map points to tables in the GwmData lakehouse and applies the bank's definitions. The agent asks the map one question about the client's receipts, and only reads.",
  },
  {
    question: 'What happens when a document changes?',
    answer: 'Each knowledge source indexes one OneLake folder and refreshes every hour. Every agent connected to gwm-knowledge uses the new version; nobody edits the agents. The Country guides source is already indexed, so attaching it in Challenge 3 takes effect at once.',
  },
  {
    question: 'Can we see why the agent gave an answer?',
    answer: "Every fact has a citation, and View trace shows the tool calls Foundry reported, with their timings, next to the steps the agent reported. The Foundry portal's traces show the same run.",
  },
  {
    question: 'Does a correct reconciliation approve the client?',
    answer: "No. Matching the proceeds supports evidence preparation; people remain responsible for review, compliance decisions and action. The Singapore rules shown here are fictional Woodgrove rules, not legal advice or any real bank's policy.",
  },
  {
    question: 'Is all of this generally available?',
    answer: 'Parts of Microsoft IQ are new and some features are in preview, so names and options may change. Confirm availability for the target tenant and region before a pilot.',
  },
]

export const SHORTCUTS: { keys: string[]; action: string }[] = [
  { keys: ['→', 'Space', 'Page Down'], action: 'Ask the agent, or go to the next step' },
  { keys: ['←', 'Page Up'], action: 'Previous step' },
  { keys: ['N'], action: 'Show or hide presenter notes' },
  { keys: ['T'], action: "Open the current answer's agent-reported steps" },
  { keys: ['F'], action: 'Enter or exit full screen' },
  { keys: ['Home'], action: 'Return to the overview' },
  { keys: ['Esc'], action: 'Close a panel or the chapter menu' },
]

// The context aside's note on what every version of the agent receives.
export function contextNote(index: number): string[] {
  const stage = STAGES[index]
  if (!isAgentStage(stage)) return []
  const variant = AGENT_STEPS[stage.step].variant
  const notes: string[] = []
  switch (chapterAt(index).kind) {
    case 'wealth':
      notes.push("Every version gets the same case 24-117 record: the headline price and the CHF 25.0m receipt. The agreement's contents are in Foundry IQ, not in the record.")
      if (variant === 'no_fabric') notes.push("This version has Foundry IQ but no client map, so it can't see the joint account.")
      break
    case 'lessons':
      notes.push('Both versions get the same record for Raymond: a news article and a statement. The agent was published before lesson L-2025-014 existed.')
      break
    default:
      notes.push('Every version gets the same basic client fields, with the signed agreement still recorded as requested.')
  }
  if (variant === 'without_iq') notes.push('This version also gets the June upload of the Client documents guide, v3.2.')
  return notes
}
