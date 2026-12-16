// The case-record blocks the app sends with each question (contract §12). The JSON import is type-checked
// against CaseRecords at build time.
import records from '../../../scenario/data/case-records/gwm.json' with { type: 'json' }
import type { CaseRecords } from './types.ts'

export const CASE_RECORDS: CaseRecords = records
