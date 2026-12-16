# Fabric notebook source

# METADATA ********************

# META {
# META   "kernel_info": {
# META     "name": "synapse_pyspark"
# META   },
# META   "dependencies": {}
# META }

# MARKDOWN ********************

# # Seed the GWM client map
# Run after the GwmData lakehouse is deployed. No default lakehouse attachment is
# required: the target is resolved only in this notebook's current workspace. The seven
# contract tables, including the derived client_receipts, are written insert-only:
# missing keys are inserted and existing rows are kept. Every knowledge document of the
# reviewed corpus, archived and draft versions included, is written under Files/gwm
# insert-only: an existing file with other content stops the run. The knowledge sources'
# folders decide what is indexed. Tables and files are then read back and checked like
# VerifyGwm does, so a changed fixture is reported, never silently applied. By default,
# only workspaces ending in -dev or -test may receive demo data.

# PARAMETERS CELL ********************

lakehouse_name = "GwmData"
allow_other_workspaces = False

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

# BEGIN GENERATED coiq:contract - scenario/workflows/build_fabric_payloads.py; do not edit
import json as _coiq_json

GWM_CONTRACT = _coiq_json.loads(r'''{
 "contract": "coiq.gwm-tables.v1",
 "description": "Logical Delta tables of the GwmData lakehouse for the fictional Woodgrove Global Wealth Management demo. This file is the source for Spark schemas, fixture validation and ontology table checks. Baseline tables come from the reviewed fixtures in scenario/data/fixtures/gwm; the derived client_receipts table is computed by the tested rules in scenario/workflows/gwm/receipts.py, which apply the three definitions: a client's accounts include joint holdings, money from outside excludes own transfers, and amounts are in CHF. Add columns or tables with a minor version; renames, removals and type changes need a new contract and new ontology identities.",
 "lakehouse": "GwmData",
 "schema": "dbo",
 "tables": [
  {
   "columns": [
    {
     "description": "Stable client key.",
     "name": "client_id",
     "pattern": "^CL-[0-9]{4}$",
     "type": "string"
    },
    {
     "description": "The client's full name.",
     "name": "full_name",
     "type": "string"
    },
    {
     "description": "Client segment, for display.",
     "name": "client_segment",
     "type": "string"
    },
    {
     "description": "Country of residence recorded in the CRM.",
     "name": "domicile_country",
     "type": "string"
    },
    {
     "description": "The client advisor responsible for the client.",
     "name": "relationship_manager",
     "type": "string"
    },
    {
     "description": "Booking centre that serves the client.",
     "name": "booking_centre",
     "type": "string"
    }
   ],
   "grain": "One row per client of the bank.",
   "key": "client_id",
   "kind": "baseline",
   "name": "crm_clients"
  },
  {
   "columns": [
    {
     "description": "Stable case key.",
     "name": "case_id",
     "pattern": "^[0-9]{2}-[0-9]{3}$",
     "type": "string"
    },
    {
     "description": "The client the case concerns.",
     "name": "client_id",
     "references": "crm_clients.client_id",
     "type": "string"
    },
    {
     "description": "Kind of case.",
     "enum": [
      "source_of_wealth",
      "annual_review"
     ],
     "name": "case_type",
     "type": "string"
    },
    {
     "description": "The person accountable for the case.",
     "name": "case_owner",
     "type": "string"
    },
    {
     "description": "Case status, set by people; never changed by an agent.",
     "enum": [
      "in_preparation"
     ],
     "name": "status",
     "type": "string"
    },
    {
     "description": "Date the case was opened.",
     "name": "opened_on",
     "type": "date"
    },
    {
     "description": "One-line summary of the case.",
     "name": "summary",
     "type": "string"
    }
   ],
   "grain": "One row per open case about a client.",
   "key": "case_id",
   "kind": "baseline",
   "name": "crm_cases"
  },
  {
   "columns": [
    {
     "description": "Stable account key.",
     "name": "account_id",
     "pattern": "^[0-9]{3}-[0-9]{4}$",
     "type": "string"
    },
    {
     "description": "Personal or joint account.",
     "enum": [
      "personal",
      "joint"
     ],
     "name": "account_type",
     "type": "string"
    },
    {
     "description": "Account currency, ISO 4217.",
     "name": "currency",
     "pattern": "^[A-Z]{3}$",
     "type": "string"
    },
    {
     "description": "The account's main holder; joint holders are in core_account_holders.",
     "name": "main_holder_client_id",
     "references": "crm_clients.client_id",
     "type": "string"
    },
    {
     "description": "Booking centre that keeps the account.",
     "name": "booking_centre",
     "type": "string"
    },
    {
     "description": "Date the account was opened.",
     "name": "opened_on",
     "type": "date"
    }
   ],
   "grain": "One row per account in the core banking system.",
   "key": "account_id",
   "kind": "baseline",
   "name": "core_accounts"
  },
  {
   "columns": [
    {
     "description": "The held account.",
     "name": "account_id",
     "references": "core_accounts.account_id",
     "type": "string"
    },
    {
     "description": "The client who holds it.",
     "name": "client_id",
     "references": "crm_clients.client_id",
     "type": "string"
    },
    {
     "description": "Main or joint holder.",
     "enum": [
      "main",
      "joint"
     ],
     "name": "holder_role",
     "type": "string"
    }
   ],
   "grain": "One row per account and client that holds it, with the holder's role.",
   "key": [
    "account_id",
    "client_id"
   ],
   "kind": "baseline",
   "name": "core_account_holders"
  },
  {
   "checks": [
    {
     "column": "sender_organisation_id",
     "kind": "present_iff",
     "when": {
      "column": "sender_type",
      "equals": "organisation"
     }
    },
    {
     "column": "sender_account_id",
     "kind": "present_iff",
     "when": {
      "column": "sender_type",
      "equals": "own_account"
     }
    }
   ],
   "columns": [
    {
     "description": "Stable payment key.",
     "name": "payment_id",
     "pattern": "^PAY-[0-9]{4}-[0-9]{2}$",
     "type": "string"
    },
    {
     "description": "The account that received the payment.",
     "name": "account_id",
     "references": "core_accounts.account_id",
     "type": "string"
    },
    {
     "description": "Date the money arrived.",
     "name": "value_date",
     "type": "date"
    },
    {
     "description": "Amount in CHF, at the rate on the value date.",
     "minimum": 0,
     "name": "amount_chf",
     "precision": 18,
     "scale": 2,
     "type": "decimal"
    },
    {
     "description": "An outside organisation, or a transfer from an account at the bank.",
     "enum": [
      "organisation",
      "own_account"
     ],
     "name": "sender_type",
     "type": "string"
    },
    {
     "description": "The sending organisation, for an organisation's payment.",
     "name": "sender_organisation_id",
     "nullable": true,
     "references": "ref_organisations.organisation_id",
     "type": "string"
    },
    {
     "description": "The sending account, for a transfer from an account at the bank.",
     "name": "sender_account_id",
     "nullable": true,
     "references": "core_accounts.account_id",
     "type": "string"
    },
    {
     "description": "Payment reference as received.",
     "name": "payment_reference",
     "type": "string"
    }
   ],
   "grain": "One row per payment received into an account.",
   "key": "payment_id",
   "kind": "baseline",
   "name": "payments_incoming"
  },
  {
   "columns": [
    {
     "description": "Stable organisation key.",
     "name": "organisation_id",
     "pattern": "^ORG-[A-Z]+$",
     "type": "string"
    },
    {
     "description": "Organisation name.",
     "name": "name",
     "type": "string"
    },
    {
     "description": "Country of the organisation.",
     "name": "country",
     "type": "string"
    },
    {
     "description": "How the organisation relates to the bank's clients.",
     "name": "relationship_note",
     "type": "string"
    }
   ],
   "grain": "One row per organisation the bank's data refers to.",
   "key": "organisation_id",
   "kind": "baseline",
   "name": "ref_organisations"
  },
  {
   "columns": [
    {
     "description": "<client_id>:<payment_id>.",
     "name": "receipt_id",
     "pattern": "^CL-[0-9]{4}:PAY-[0-9]{4}-[0-9]{2}$",
     "type": "string"
    },
    {
     "description": "The client who holds the receiving account.",
     "name": "client_id",
     "references": "crm_clients.client_id",
     "type": "string"
    },
    {
     "description": "The receiving account.",
     "name": "account_id",
     "references": "core_accounts.account_id",
     "type": "string"
    },
    {
     "description": "The client's role on the receiving account.",
     "enum": [
      "main",
      "joint"
     ],
     "name": "holder_role",
     "type": "string"
    },
    {
     "description": "The received payment.",
     "name": "payment_id",
     "references": "payments_incoming.payment_id",
     "type": "string"
    },
    {
     "description": "Date the money arrived.",
     "name": "value_date",
     "type": "date"
    },
    {
     "description": "Amount in CHF, at the rate on the value date.",
     "minimum": 0,
     "name": "amount_chf",
     "precision": 18,
     "scale": 2,
     "type": "decimal"
    },
    {
     "description": "The sending organisation, or the sending account's holder and number for a transfer from an account at the bank.",
     "name": "sender_name",
     "type": "string"
    },
    {
     "description": "False only for an own transfer from another account the same client holds.",
     "name": "counts_as_money_from_outside",
     "type": "boolean"
    },
    {
     "description": "Why the payment counts as money from outside, or why it doesn't.",
     "name": "reason",
     "type": "string"
    }
   ],
   "grain": "One row per client and payment into an account the client holds as main or joint holder.",
   "key": "receipt_id",
   "kind": "derived",
   "name": "client_receipts"
  }
 ],
 "types": [
  "string",
  "integer",
  "double",
  "decimal",
  "boolean",
  "date",
  "timestamp"
 ],
 "version": "1.0.0"
}''')
# END GENERATED coiq:contract
# BEGIN GENERATED coiq:fixtures - scenario/workflows/build_fabric_payloads.py; do not edit
import json as _coiq_json

GWM_FIXTURES = _coiq_json.loads(r'''{
 "as_of_date": "2026-11-11",
 "catalogs": {
  "sale_terms": [
   {
    "agreement_doc_id": "SPA-24-117",
    "buyer": "Contoso Industrial Group",
    "case_id": "24-117",
    "company": "Fabrikam Robotics AG",
    "deductions": [
     {
      "amount_chf": "2300000.00",
      "description": "Fees",
      "section": "\u00a72.5"
     },
     {
      "amount_chf": "3800000.00",
      "description": "Company debt repaid",
      "section": "\u00a73.4"
     },
     {
      "amount_chf": "4800000.00",
      "description": "Held back until March 2027",
      "section": "\u00a73.6"
     },
     {
      "amount_chf": "5900000.00",
      "description": "Staff bonus pool",
      "section": "\u00a74.1"
     }
    ],
    "price_chf": "48000000.00",
    "seller": "Elena Fischer"
   }
  ]
 },
 "tables": {
  "core_account_holders": [
   {
    "account_id": "100-4471",
    "client_id": "CL-1001",
    "holder_role": "main"
   },
   {
    "account_id": "100-5820",
    "client_id": "CL-1002",
    "holder_role": "main"
   },
   {
    "account_id": "100-5820",
    "client_id": "CL-1001",
    "holder_role": "joint"
   }
  ],
  "core_accounts": [
   {
    "account_id": "100-4471",
    "account_type": "personal",
    "booking_centre": "Zurich",
    "currency": "CHF",
    "main_holder_client_id": "CL-1001",
    "opened_on": "2015-06-01"
   },
   {
    "account_id": "100-5820",
    "account_type": "joint",
    "booking_centre": "Zurich",
    "currency": "CHF",
    "main_holder_client_id": "CL-1002",
    "opened_on": "2018-03-12"
   }
  ],
  "crm_cases": [
   {
    "case_id": "24-117",
    "case_owner": "Sofia Keller",
    "case_type": "source_of_wealth",
    "client_id": "CL-1001",
    "opened_on": "2026-10-01",
    "status": "in_preparation",
    "summary": "Source-of-wealth evidence for the sale of Fabrikam Robotics AG to Contoso Industrial Group in March 2026."
   },
   {
    "case_id": "26-031",
    "case_owner": "Daniel Tan",
    "case_type": "annual_review",
    "client_id": "CL-2001",
    "opened_on": "2026-10-26",
    "status": "in_preparation",
    "summary": "Annual review; stated source of wealth: the sale of Northwind Logistics in 2025."
   }
  ],
  "crm_clients": [
   {
    "booking_centre": "Zurich",
    "client_id": "CL-1001",
    "client_segment": "Private client",
    "domicile_country": "Switzerland",
    "full_name": "Elena Fischer",
    "relationship_manager": "Marco Brunner"
   },
   {
    "booking_centre": "Zurich",
    "client_id": "CL-1002",
    "client_segment": "Private client",
    "domicile_country": "Switzerland",
    "full_name": "Thomas Fischer",
    "relationship_manager": "Marco Brunner"
   },
   {
    "booking_centre": "Singapore",
    "client_id": "CL-2001",
    "client_segment": "Private client",
    "domicile_country": "Singapore",
    "full_name": "Raymond Lim",
    "relationship_manager": "Daniel Tan"
   }
  ],
  "payments_incoming": [
   {
    "account_id": "100-4471",
    "amount_chf": "25000000.00",
    "payment_id": "PAY-0328-01",
    "payment_reference": "Fabrikam Robotics AG share sale \u2013 completion payment",
    "sender_account_id": null,
    "sender_organisation_id": "ORG-CONTOSO",
    "sender_type": "organisation",
    "value_date": "2026-03-28"
   },
   {
    "account_id": "100-5820",
    "amount_chf": "6200000.00",
    "payment_id": "PAY-0328-02",
    "payment_reference": "Fabrikam Robotics AG share sale \u2013 completion payment",
    "sender_account_id": null,
    "sender_organisation_id": "ORG-CONTOSO",
    "sender_type": "organisation",
    "value_date": "2026-03-28"
   },
   {
    "account_id": "100-5820",
    "amount_chf": "2000000.00",
    "payment_id": "PAY-0415-01",
    "payment_reference": "Transfer from own account 100-4471",
    "sender_account_id": "100-4471",
    "sender_organisation_id": null,
    "sender_type": "own_account",
    "value_date": "2026-04-15"
   }
  ],
  "ref_organisations": [
   {
    "country": "Switzerland",
    "name": "Contoso Industrial Group",
    "organisation_id": "ORG-CONTOSO",
    "relationship_note": "Buyer of Fabrikam Robotics AG, March 2026"
   },
   {
    "country": "Switzerland",
    "name": "Fabrikam Robotics AG",
    "organisation_id": "ORG-FABRIKAM",
    "relationship_note": "Robotics company founded by Elena Fischer; sold to Contoso Industrial Group in March 2026"
   },
   {
    "country": "Singapore",
    "name": "Northwind Logistics",
    "organisation_id": "ORG-NORTHWIND",
    "relationship_note": "Logistics company sold by Raymond Lim in 2025"
   }
  ]
 }
}''')
# END GENERATED coiq:fixtures
# BEGIN GENERATED coiq:knowledge - scenario/workflows/build_fabric_payloads.py; do not edit
import json as _coiq_json

GWM_KNOWLEDGE = _coiq_json.loads(r'''{
 "gwm/bank-instructions/archive/CDG_v3.2.md": "---\ndoc_id: CDG\nversion: \"3.2\"\ntitle: Client documents guide\nlibrary: Bank instructions\nfolder: bank-instructions/archive\nstatus: archived\neffective_from: 2026-02-01\neffective_to: 2026-10-31\nowner: Client Documentation team\ncitation: Client documents guide v3.2\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Client documents guide\n\nDocument CDG, version 3.2 \u00b7 Effective 1 February 2026 to 31 October 2026 \u00b7 Owner: Client Documentation team \u00b7 Status: Archived\n\n**Archived.** Replaced by version 4.0 on 1 November 2026. Kept for reference only: do not use it for any check made on or after 1 November 2026.\n\n## \u00a71 Purpose and scope\n\nThis guide sets which documents Woodgrove Global Wealth Management keeps on file for its private clients and how current they must be. It applies to new client files and annual reviews.\n\n## \u00a72.1 Identity documents\n\nKeep a copy of a valid passport or national identity card for every client.\n\n## \u00a72.2 Expired identity documents\n\nAn expired identity document doesn't count. Ask the client for a new copy before the document on file expires.\n\n## \u00a73.1 Documents accepted as proof of address\n\nProof of address is a document in the client's own name that shows their home address: a utility bill, a statement from another bank or a tax notice.\n\n## \u00a73.2 Proof of address\n\nProof of address must be no more than 6 months old on the day it is checked.\n\n## \u00a74.1 When documents are checked\n\nCheck every document in this guide when a client file is opened and at each annual review.\n\n## \u00a75.1 Client details\n\nKeep the client's address and contact details up to date.\n\n## \u00a76 Changes in this version\n\nVersion 3.2 replaces version 3.1 from 1 February 2026: \u00a72.2 now asks for a new identity document before the one on file expires.\n",
 "gwm/bank-instructions/current/AOG_v2.7.md": "---\ndoc_id: AOG\nversion: \"2.7\"\ntitle: Account opening guide\nlibrary: Bank instructions\nfolder: bank-instructions/current\nstatus: published\neffective_from: 2026-09-01\neffective_to: null\nowner: Client Onboarding team\ncitation: Account opening guide v2.7\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Account opening guide\n\nDocument AOG, version 2.7 \u00b7 Effective 1 September 2026 \u00b7 Owner: Client Onboarding team \u00b7 Status: Published\n\n## \u00a71 Purpose and scope\n\nThis guide sets the steps for opening an account for a private client of Woodgrove Global Wealth Management. It applies to every new account, including a further account for an existing client.\n\n## \u00a72.1 Client documents\n\nBefore the account is opened, the client file must hold the identity and address documents that the Client documents guide requires, and they must meet that guide on the day the account is opened.\n\n## \u00a72.2 Source of wealth\n\nRecord how the client built their wealth and file the evidence that the Evidence guide asks for. Don't open an account while the source of wealth is still unexplained.\n\n## \u00a72.3 Purpose of the account\n\nRecord what the client will use the account for and which payments they expect in the first year.\n\n## \u00a73.1 Personal accounts\n\nA personal account is held in the client's own name. Instructions come from the client, or from a person the client has authorised under a current power of attorney.\n\n## \u00a73.2 Custody and portfolio accounts\n\nCustody and portfolio accounts are opened alongside a personal account, once the client's investment profile has been agreed and signed.\n\n## \u00a74 Accounts for companies\n\nBefore an account is opened for a company, file the company's register entry, its articles, a list of its owners and the people who can sign for it. The Client Onboarding team approves every company account before it is opened.\n\n## \u00a75 Approval and records\n\nThe client advisor prepares the account opening, and a second person checks it before the account is opened. Record who checked it, when, and which documents they relied on.\n\n## \u00a76 Changes in this version\n\nVersion 2.7 replaces version 2.6 from 1 September 2026: \u00a72.3 now asks for the payments the client expects in the first year.\n",
 "gwm/bank-instructions/current/CCG_v5.1.md": "---\ndoc_id: CCG\nversion: \"5.1\"\ntitle: Client communication guide\nlibrary: Bank instructions\nfolder: bank-instructions/current\nstatus: published\neffective_from: 2026-03-15\neffective_to: null\nowner: Compliance team\ncitation: Client communication guide v5.1\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Client communication guide\n\nDocument CCG, version 5.1 \u00b7 Effective 15 March 2026 \u00b7 Owner: Compliance team \u00b7 Status: Published\n\n## \u00a71 Purpose and scope\n\nThis guide sets how Woodgrove Global Wealth Management staff communicate with private clients by email, letter, phone, video call and in person. It applies to everyone who contacts clients, and to drafts that tools prepare for them.\n\n## \u00a72 Channels\n\nUse the bank's approved channels only: bank email, the secure client portal, recorded phone lines and meetings. Don't use personal email or personal messaging apps for client matters.\n\n## \u00a73.1 Clear and accurate messages\n\nWrite plainly and briefly. State a fact only when you can show where it comes from, and never promise returns or outcomes.\n\n## \u00a73.2 Asking clients for information\n\nBefore asking a client for a document or for information, check what the team already has: the client file, open cases and the team's recent messages. Never ask a client again for something the bank already holds.\n\n## \u00a73.3 Investment ideas\n\nLabel investment ideas clearly as ideas, not as advice, and keep a copy of what was sent and to whom.\n\n## \u00a74 Clients who live in another country\n\nWhat an advisor may send to, or do with, a client depends on the country where the client lives. Before sending investment ideas to, or arranging a visit with, a client who lives outside Switzerland, check the approved country guide for that country. If there is no approved country guide, ask the Cross-Border team before sending ideas or travelling.\n\n## \u00a75 Meetings and calls\n\nAgree the place and format of each meeting with the client. Record every meeting and call in the client file on the same day, with the main points and any actions.\n\n## \u00a76 Before a message is sent\n\nA second person reviews any message that contains figures about the client's wealth before it is sent. Drafts prepared by tools stay drafts until a person has checked and sent them.\n",
 "gwm/bank-instructions/current/CDG_v4.0.md": "---\ndoc_id: CDG\nversion: \"4.0\"\ntitle: Client documents guide\nlibrary: Bank instructions\nfolder: bank-instructions/current\nstatus: published\neffective_from: 2026-11-01\neffective_to: null\nowner: Client Documentation team\ncitation: Client documents guide v4.0\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Client documents guide\n\nDocument CDG, version 4.0 \u00b7 Effective 1 November 2026 \u00b7 Owner: Client Documentation team \u00b7 Status: Published \u00b7 Replaces version 3.2\n\n## \u00a71 Purpose and scope\n\nThis guide sets which documents Woodgrove Global Wealth Management keeps on file for its private clients, how current they must be and when they are checked. It applies in every booking centre to new client files, annual reviews and any change to a client's details.\n\n## \u00a72.1 Identity documents\n\nKeep a copy of a valid passport or national identity card for every client. Check that the name and date of birth match the client record.\n\n## \u00a72.2 Expired identity documents\n\nAn expired identity document doesn't count. Ask the client for a new copy before the document on file expires.\n\n## \u00a73.1 Documents accepted as proof of address\n\nProof of address is a document in the client's own name that shows their home address: a utility bill, a statement from another bank, a tax notice or a letter from a government office.\n\n## \u00a73.2 Proof of address\n\nProof of address must be no more than 3 months old on the day it is checked.\n\nCount from the date printed on the document to the day of the check, for example the day an annual review is prepared. If the document is older, ask the client for a newer one before the check is completed.\n\n## \u00a74.1 When documents are checked\n\nCheck every document in this guide when a client file is opened, at each annual review and whenever the client's details change.\n\n## \u00a74.2 Recording a check\n\nRecord the day of the check, who made it and the date of each document checked. Don't ask a client for a document that is already on file and still meets this guide.\n\n## \u00a75.1 Client details\n\nKeep the client's name, address and contact details up to date.\n\nWhen a client changes country of residence, update the country of residence and the address in the client record before the move date. Once the client has moved, request new proof of address for the new address; \u00a73.2 applies to it.\n\n## \u00a75.2 Change of name\n\nUpdate a client's name only against an official document that shows the new name, such as a marriage certificate or a new passport.\n\n## \u00a76 Changes in this version\n\nVersion 4.0 replaces version 3.2 from 1 November 2026:\n\n- \u00a73.2: proof of address must now be no more than 3 months old. Version 3.2 allowed 6 months.\n- \u00a75.1: new rule for clients who change their country of residence.\n\nVersion 3.2 is archived and must not be used.\n",
 "gwm/case-files/24-117/REG-FABRIKAM_v1.md": "---\ndoc_id: REG-FABRIKAM\nversion: \"1\"\ntitle: Fabrikam Robotics AG \u2013 commercial register extract\nlibrary: Case files\nfolder: case-files/24-117\nstatus: published\neffective_from: 2026-03-25\neffective_to: null\nowner: Sofia Keller, case owner\ncitation: Commercial register extract \u2013 Fabrikam Robotics AG (25 Mar 2026)\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Fabrikam Robotics AG \u2013 commercial register extract\n\nDocument REG-FABRIKAM, version 1 \u00b7 Case 24-117 \u00b7 Extract from the commercial register of the Canton of Zurich, dated 25 March 2026 \u00b7 Identification numbers withheld\n\n## \u00a71 Company\n\n| Field | Entry |\n| --- | --- |\n| Name | Fabrikam Robotics AG |\n| Legal form | Company limited by shares (AG) |\n| Registered office | Zurich |\n| Purpose | Development, manufacture and sale of industrial robots and related software |\n| Company number | [withheld \u2014 fictional] |\n| Status | Active |\n\n## \u00a72 Board changes registered on 25 March 2026\n\n1. Elena Fischer, founder and chair of the board, has left the board. Her signing authority is deleted.\n2. New board members appointed by Contoso Industrial Group: Priya Raman (chair), Jonas Weber and Claire Dubois, each with collective signature by two.\n\n## \u00a73 Board of directors after the changes\n\n| Name | Role | Signing authority |\n| --- | --- | --- |\n| Priya Raman | Chair | Collective signature by two |\n| Jonas Weber | Member | Collective signature by two |\n| Claire Dubois | Member | Collective signature by two |\n\n## \u00a74 What this extract shows\n\nThe extract shows the change of board at Fabrikam Robotics AG on 25 March 2026: the founder left, and the buyer's appointees took over. The commercial register doesn't record who owns the shares of a company limited by shares, or any price paid for them.\n",
 "gwm/case-files/24-117/SPA-24-117_v1.md": "---\ndoc_id: SPA-24-117\nversion: \"1\"\ntitle: Fabrikam Robotics AG \u2013 share purchase agreement (signed)\nlibrary: Case files\nfolder: case-files/24-117\nstatus: published\neffective_from: 2026-03-16\neffective_to: null\nowner: Sofia Keller, case owner\ncitation: Signed sale agreement (case 24-117)\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Fabrikam Robotics AG \u2013 share purchase agreement (signed)\n\nDocument SPA-24-117, version 1 \u00b7 Case 24-117 \u00b7 Case file copy of Fabrikam_Sale_Agreement_signed.pdf \u00b7 Signed 16 March 2026 \u00b7 Amounts in CHF\n\nExtract of the signed agreement: the clauses that set the price and the payments to the seller. Clauses not reproduced here are omitted from the extract.\n\nIn short: headline price CHF 48.0m; CHF 31.2m due to the seller at completion; CHF 4.8m held back until March 2027.\n\n## \u00a71 Parties\n\n- The seller: Elena Fischer, founder of the company and holder of all its shares.\n- The buyer: Contoso Industrial Group.\n- The company: Fabrikam Robotics AG, Zurich.\n\n## \u00a72.1 Sale of the shares\n\nThe seller sells, and the buyer buys, all issued shares in the company.\n\n## \u00a72.2 Purchase price\n\nThe purchase price for the shares is CHF 48,000,000 (CHF 48.0m), the headline price. The amounts in \u00a72.5, \u00a73.4, \u00a73.6 and \u00a74.1 are deducted from it.\n\n## \u00a72.5 Transaction fees\n\nFees of CHF 2,300,000 (CHF 2.3m) for the advisers to the sale are deducted from the purchase price and paid by the buyer on the seller's behalf.\n\n## \u00a73.4 Company debt repaid at completion\n\nCHF 3,800,000 (CHF 3.8m) is deducted from the purchase price and used at completion to repay the company's bank debt.\n\n## \u00a73.6 Amount held back\n\nCHF 4,800,000 (CHF 4.8m) is held back by the buyer until March 2027 to cover claims under the seller's warranties. It is not part of the amount due at completion. Whatever is not used for claims is paid to the seller on 31 March 2027.\n\n## \u00a74.1 Staff bonus pool\n\nCHF 5,900,000 (CHF 5.9m) is deducted from the purchase price and paid into a bonus pool for the company's staff.\n\n## \u00a75.1 Completion\n\nCompletion takes place when the shares are transferred to the buyer, no later than 31 March 2026.\n\n## \u00a75.2 Amount due at completion\n\nAt completion the buyer pays the seller CHF 31,200,000 (CHF 31.2m): the purchase price less the deductions in \u00a72.5, \u00a73.4, \u00a73.6 and \u00a74.1. The amount is paid to the seller's nominated accounts.\n\n| Item | Section | CHF m |\n| --- | --- | --- |\n| Purchase price (headline price) | \u00a72.2 | 48.0 |\n| Less: transaction fees | \u00a72.5 | 2.3 |\n| Less: company debt repaid | \u00a73.4 | 3.8 |\n| Less: held back until March 2027 | \u00a73.6 | 4.8 |\n| Less: staff bonus pool | \u00a74.1 | 5.9 |\n| Due to the seller at completion | \u00a75.2 | 31.2 |\n\n## \u00a712 Signatures\n\n| Party | Signature |\n| --- | --- |\n| Elena Fischer, the seller | [signature on file \u2014 fictional] |\n| For Contoso Industrial Group, the buyer | [signature on file \u2014 fictional] |\n",
 "gwm/country-guides/archive/CG-SG_v2.2.md": "---\ndoc_id: CG-SG\nversion: \"2.2\"\ntitle: Country guide \u2013 Singapore\nlibrary: Country guides\nfolder: country-guides/archive\nstatus: archived\neffective_from: 2025-10-01\neffective_to: 2026-08-31\nowner: Cross-Border team\ncitation: Country guide \u2013 Singapore v2.2\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Country guide \u2013 Singapore\n\nDocument CG-SG, version 2.2 \u00b7 Effective 1 October 2025 to 31 August 2026 \u00b7 Owner: Cross-Border team \u00b7 Status: Archived\n\n**Archived.** Superseded by version 2.3 on 1 September 2026. Kept for reference only: do not use.\n\n## \u00a71 Purpose and scope\n\nThis guide sets what Woodgrove Global Wealth Management advisors may do for clients who live in Singapore and whose account is booked in Zurich.\n\n## \u00a72 Sending investment ideas\n\nIdeas may be sent to clients living in Singapore who have agreed to receive marketing material.\n\n## \u00a73 Contact with clients\n\nYou may answer a client's questions and carry out their instructions on existing accounts.\n\n## \u00a74 Visiting clients\n\nTrips to meet clients in Singapore need approval from the Cross-Border team at least 2 weeks before travel.\n\n## \u00a75 When a client moves to Singapore\n\nUpdate the client's country of residence once the client has moved.\n\n## \u00a76 Companies\n\nIf the client sets up a company in Singapore, tell the Cross-Border team.\n",
 "gwm/country-guides/drafts/CG-SG_v2.4.md": "---\ndoc_id: CG-SG\nversion: \"2.4\"\ntitle: Country guide \u2013 Singapore\nlibrary: Country guides\nfolder: country-guides/drafts\nstatus: draft\neffective_from: 2027-01-01\neffective_to: null\nowner: Cross-Border team\ncitation: Country guide \u2013 Singapore v2.4 (draft)\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Country guide \u2013 Singapore\n\nDocument CG-SG, version 2.4 \u00b7 Proposed effective date 1 January 2027 \u00b7 Owner: Cross-Border team \u00b7 Status: Draft\n\n**DRAFT \u2014 under review, not approved. Do not use.** Version 2.3 applies until a new version is published. Comments to the Cross-Border team by 30 November 2026.\n\n## \u00a71 Purpose and scope\n\nThis guide sets what Woodgrove Global Wealth Management advisors may do for clients who live in Singapore, whichever booking centre holds the client's account. It applies as soon as a client tells us they will live in Singapore.\n\n## \u00a72 Sending investment ideas\n\nIdeas may only be sent to clients living in Singapore if the client has asked for them in writing. Record the written request in the client file before anything is sent. A request covers one topic and lapses after 12 months.\n\n> Reviewer note: the 12-month limit still needs confirmation.\n\n## \u00a73 Contact with clients\n\nYou may answer a client's questions and carry out their instructions on existing accounts. Use the bank's approved channels and record each contact in the client file on the same day.\n\n## \u00a74 Visiting clients\n\nAny trip to meet clients in Singapore needs approval from the Cross-Border team at least 6 weeks before travel. Plan no more than two visits per client in a calendar year.\n\n> Reviewer note: 6 weeks is still under discussion; version 2.3's 4 weeks applies today.\n\n## \u00a75 When a client moves to Singapore\n\nUpdate the client's country of residence as soon as the client tells us about the move, and no later than the move date. The Cross-Border team confirms which services can continue before the client moves.\n\n## \u00a76 Companies and family structures\n\nIf the client plans a company, a family investment company or a trust in Singapore, refer to the Cross-Border team before any advice is given and before anything is opened.\n\n## \u00a77 Questions\n\nQuestions about this guide go to the Cross-Border team. Where this guide and another bank instruction differ for a client who lives in Singapore, this guide applies.\n\n## \u00a78 Changes proposed in this draft\n\n- \u00a72: written requests only, and each request lapses after 12 months.\n- \u00a74: approval at least 6 weeks before travel, and at most two visits per client a year.\n- \u00a75 and \u00a76: earlier updates and referrals.\n",
 "gwm/country-guides/published/CG-HK_v3.0.md": "---\ndoc_id: CG-HK\nversion: \"3.0\"\ntitle: Country guide \u2013 Hong Kong\nlibrary: Country guides\nfolder: country-guides/published\nstatus: published\neffective_from: 2026-05-01\neffective_to: null\nowner: Cross-Border team\ncitation: Country guide \u2013 Hong Kong v3.0\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Country guide \u2013 Hong Kong\n\nDocument CG-HK, version 3.0 \u00b7 Effective 1 May 2026 \u00b7 Owner: Cross-Border team \u00b7 Status: Published\n\n## \u00a71 Purpose and scope\n\nThis guide sets what Woodgrove Global Wealth Management advisors may do for clients who live in Hong Kong, whichever booking centre holds the client's account.\n\n## \u00a72 Sending investment ideas\n\nBefore sending investment ideas to a client living in Hong Kong, check the client's investor classification on file. Send only ideas that suit that classification, and keep a copy of what was sent.\n\n## \u00a73 Contact with clients\n\nYou may answer questions and carry out instructions on existing accounts for clients living in Hong Kong. Record each contact in the client file.\n\n## \u00a74 Visiting clients\n\nTell the Cross-Border team about any trip to meet clients in Hong Kong before you travel. Record each meeting in the client file within 5 working days.\n\n## \u00a75 When a client moves to Hong Kong\n\nUpdate the client's country of residence before the move date. The Cross-Border team reviews which services can continue.\n\n## \u00a76 Companies and trusts\n\nIf the client sets up a company or a trust in Hong Kong, refer to the Cross-Border team before anything is opened.\n\n## \u00a77 Changes in this version\n\nVersion 3.0 replaces version 2.4 from 1 May 2026: \u00a72 now asks for the client's investor classification to be checked first.\n",
 "gwm/country-guides/published/CG-SG_v2.3.md": "---\ndoc_id: CG-SG\nversion: \"2.3\"\ntitle: Country guide \u2013 Singapore\nlibrary: Country guides\nfolder: country-guides/published\nstatus: published\neffective_from: 2026-09-01\neffective_to: null\nowner: Cross-Border team\ncitation: Country guide \u2013 Singapore v2.3\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Country guide \u2013 Singapore\n\nDocument CG-SG, version 2.3 \u00b7 Effective 1 September 2026 \u00b7 Owner: Cross-Border team \u00b7 Status: Published\n\n## \u00a71 Purpose and scope\n\nThis guide sets what Woodgrove Global Wealth Management advisors may do for clients who live in Singapore, whichever booking centre holds the client's account. \u00a75 also applies before a client moves to Singapore.\n\n## \u00a72 Sending investment ideas\n\nIdeas may only be sent to clients living in Singapore if the client has asked for them. Keep a note of the request.\n\nThe note records the date, what the client asked for and how they asked. Without a request on file, don't send ideas, research or product suggestions, even to a long-standing client.\n\n## \u00a73 Contact with clients\n\nYou may answer a client's questions and carry out their instructions on existing accounts. Use the bank's approved channels and record each contact in the client file.\n\n## \u00a74 Visiting clients\n\nAny trip to meet clients in Singapore needs approval from the Cross-Border team at least 4 weeks before travel.\n\nAsk for approval with the purpose of the trip, the clients you plan to meet and the dates. Don't book travel or confirm a meeting with a client before the approval is given.\n\n## \u00a75 When a client moves to Singapore\n\nUpdate the client's country of residence before the move date. Review which services can continue.\n\nThe Cross-Border team confirms which of the client's current services can continue once the client lives in Singapore. Tell the client in good time about anything that changes.\n\n## \u00a76 Companies and family structures\n\nIf the client sets up a company or a family investment company in Singapore, refer to the Cross-Border team before anything is opened.\n\nThis covers accounts, mandates and powers of attorney for the company or structure.\n\n## \u00a77 Questions\n\nQuestions about this guide go to the Cross-Border team. Where this guide and another bank instruction differ for a client who lives in Singapore, this guide applies.\n\n## \u00a78 Changes in this version\n\nVersion 2.3 replaces version 2.2 from 1 September 2026: \u00a74 now asks for approval at least 4 weeks before travel, and \u00a76 now covers family investment companies.\n",
 "gwm/country-guides/published/CG-UK_v4.1.md": "---\ndoc_id: CG-UK\nversion: \"4.1\"\ntitle: Country guide \u2013 United Kingdom\nlibrary: Country guides\nfolder: country-guides/published\nstatus: published\neffective_from: 2026-07-01\neffective_to: null\nowner: Cross-Border team\ncitation: Country guide \u2013 United Kingdom v4.1\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Country guide \u2013 United Kingdom\n\nDocument CG-UK, version 4.1 \u00b7 Effective 1 July 2026 \u00b7 Owner: Cross-Border team \u00b7 Status: Published\n\n## \u00a71 Purpose and scope\n\nThis guide sets what Woodgrove Global Wealth Management advisors may do for clients who live in the United Kingdom, whichever booking centre holds the client's account.\n\n## \u00a72 Sending investment ideas\n\nInvestment ideas for clients living in the United Kingdom may cover only products approved for clients there, and must carry the risk wording from the United Kingdom template. Keep a copy of what was sent.\n\n## \u00a73 Contact with clients\n\nYou may answer questions and carry out instructions on existing accounts for clients living in the United Kingdom. Record each contact in the client file.\n\n## \u00a74 Visiting clients\n\nTrips to meet clients in the United Kingdom need approval from your team head. Tell the Cross-Border team before you travel and record each meeting in the client file.\n\n## \u00a75 When a client moves to the United Kingdom\n\nUpdate the client's country of residence before the move date. Review which services can continue, and whether the client's investment profile needs updating.\n\n## \u00a76 Companies and trusts\n\nIf the client sets up a company or a trust in the United Kingdom, refer to the Cross-Border team before anything is opened.\n\n## \u00a77 Changes in this version\n\nVersion 4.1 replaces version 4.0 from 1 July 2026: \u00a74 now asks for the team head's approval before a trip.\n",
 "gwm/review-lessons/drafts/L-2026-D01_v0.1.md": "---\ndoc_id: L-2026-D01\nversion: \"0.1\"\ntitle: Lesson L-2026-D01 \u00b7 Earn-out payments need their own check\nlibrary: Review lessons\nfolder: review-lessons/drafts\nstatus: draft\neffective_from: 2026-12-15\neffective_to: null\nowner: Review Office\ncitation: Lesson L-2026-D01 (draft)\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Lesson L-2026-D01 \u00b7 Earn-out payments need their own check\n\nDocument L-2026-D01, version 0.1 \u00b7 From case review 26-114 \u00b7 Draft for the Case Review Board meeting of 15 December 2026 \u00b7 Status: Draft\n\n**DRAFT \u2014 not approved by the Case Review Board.** This is not guidance: don't apply it or cite it.\n\n## \u00a71 What happened\n\nA file treated a company sale as fully evidenced, although part of the price depended on the company's results over the following two years. When a later payment arrived, nobody could link it to the sale.\n\n## \u00a72 The lesson (proposed)\n\nTreat each earn-out payment as its own piece of evidence, not as part of the payment at completion.\n\n## \u00a73 What to collect (proposed)\n\n1. The earn-out section of the signed sale agreement.\n2. The buyer's statement of the results that set each earn-out payment.\n3. Proof of each earn-out payment when it arrives.\n\n## \u00a74 Applies to (proposed)\n\nCompany sales where part of the price depends on results after completion.\n\n## \u00a75 Open questions for the board\n\nShould this be a change to the Evidence guide instead of a lesson? Who checks the payments once the case is closed?\n",
 "gwm/review-lessons/drafts/L-2026-D02_v0.1.md": "---\ndoc_id: L-2026-D02\nversion: \"0.1\"\ntitle: Lesson L-2026-D02 \u00b7 A gift from a relative needs a deed of gift\nlibrary: Review lessons\nfolder: review-lessons/drafts\nstatus: draft\neffective_from: 2026-12-15\neffective_to: null\nowner: Review Office\ncitation: Lesson L-2026-D02 (draft)\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Lesson L-2026-D02 \u00b7 A gift from a relative needs a deed of gift\n\nDocument L-2026-D02, version 0.1 \u00b7 From case review 26-087 \u00b7 Draft for the Case Review Board meeting of 15 December 2026 \u00b7 Status: Draft\n\n**DRAFT \u2014 not approved by the Case Review Board.** This is not guidance: don't apply it or cite it.\n\n## \u00a71 What happened\n\nA large gift from a parent was accepted as a source of wealth on the client's word alone. The review found nothing showing where the parent's money came from.\n\n## \u00a72 The lesson (proposed)\n\nA gift is evidenced by the person who gave it, not only by the person who received it.\n\n## \u00a73 What to collect (proposed)\n\n1. The deed of gift, or a signed letter from the person who gave it.\n2. Proof of the payment from that person's account.\n3. A short note on how the giver built the money given.\n\n## \u00a74 Applies to (proposed)\n\nNew client files and annual reviews where a gift is a material part of the client's wealth.\n\n## \u00a75 Open questions for the board\n\nWhat counts as a material gift? Is a letter enough when the giver has died since?\n",
 "gwm/review-lessons/drafts/L-2026-D03_v0.1.md": "---\ndoc_id: L-2026-D03\nversion: \"0.1\"\ntitle: Lesson L-2026-D03 \u00b7 Record who introduced a new client\nlibrary: Review lessons\nfolder: review-lessons/drafts\nstatus: draft\neffective_from: 2027-01-19\neffective_to: null\nowner: Review Office\ncitation: Lesson L-2026-D03 (draft)\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Lesson L-2026-D03 \u00b7 Record who introduced a new client\n\nDocument L-2026-D03, version 0.1 \u00b7 From case review 26-142 \u00b7 Draft for the Case Review Board meeting of 19 January 2027 \u00b7 Status: Draft\n\n**DRAFT \u2014 not approved by the Case Review Board.** This is not guidance: don't apply it or cite it.\n\n## \u00a71 What happened\n\nA new client was introduced by an outside adviser who was paid a fee for the introduction. The client file didn't say who had introduced the client or that a fee was paid.\n\n## \u00a72 The lesson (proposed)\n\nEvery new client file names who introduced the client and whether anyone was paid for it.\n\n## \u00a73 What to collect (proposed)\n\n1. The name of the person or firm that introduced the client.\n2. Any agreement or fee paid for the introduction.\n3. The advisor's note of the first meeting.\n\n## \u00a74 Applies to (proposed)\n\nEvery new client file.\n\n## \u00a75 Open questions for the board\n\nDoes this apply to introductions by existing clients? Does it belong in the Account opening guide instead?\n",
 "gwm/review-lessons/drafts/L-2026-D04_v0.1.md": "---\ndoc_id: L-2026-D04\nversion: \"0.1\"\ntitle: Lesson L-2026-D04 \u00b7 Explain large cash deposits before a review closes\nlibrary: Review lessons\nfolder: review-lessons/drafts\nstatus: draft\neffective_from: 2027-01-19\neffective_to: null\nowner: Review Office\ncitation: Lesson L-2026-D04 (draft)\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Lesson L-2026-D04 \u00b7 Explain large cash deposits before a review closes\n\nDocument L-2026-D04, version 0.1 \u00b7 From case review 26-175 \u00b7 Draft for the Case Review Board meeting of 19 January 2027 \u00b7 Status: Draft\n\n**DRAFT \u2014 not approved by the Case Review Board.** This is not guidance: don't apply it or cite it.\n\n## \u00a71 What happened\n\nAn annual review was closed while several large cash deposits made during the year were still unexplained. The deposits were questioned only at the next review, a year later.\n\n## \u00a72 The lesson (proposed)\n\nDon't close an annual review while a large cash deposit is unexplained.\n\n## \u00a73 What to collect (proposed)\n\n1. A list of the year's cash deposits above the review threshold.\n2. The client's explanation for each one.\n3. A document that supports each explanation.\n\n## \u00a74 Applies to (proposed)\n\nEvery annual review.\n\n## \u00a75 Open questions for the board\n\nWhich threshold should apply? Should the deposits be checked when they are made rather than at the review?\n",
 "gwm/review-lessons/published/L-2025-006_v1.md": "---\ndoc_id: L-2025-006\nversion: \"1\"\ntitle: Lesson L-2025-006 \u00b7 Check that a power of attorney is still current\nlibrary: Review lessons\nfolder: review-lessons/published\nstatus: published\neffective_from: 2026-02-12\neffective_to: null\nowner: Review Office\ncitation: Lesson L-2025-006\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Lesson L-2025-006 \u00b7 Check that a power of attorney is still current\n\nDocument L-2025-006, version 1 \u00b7 From case review 23-604 \u00b7 Approved by the Case Review Board \u00b7 Published 12 February 2026 \u00b7 Status: Published\n\n## \u00a71 What happened\n\nAn instruction was carried out for a person acting under a power of attorney that the client had revoked months earlier. The client had told the bank, but the revocation was never recorded in the client file.\n\n## \u00a72 The lesson\n\nA power of attorney on file is not proof that it still applies.\n\n## \u00a73 What to collect\n\n1. The signed power of attorney, and what it allows the attorney to do.\n2. Confirmation, checked on the day of the instruction, that it hasn't been revoked or expired.\n3. A current identity document for the person acting for the client.\n\n## \u00a74 Applies to\n\nEvery instruction given under a power of attorney, and every annual review of a client with a power of attorney on file.\n",
 "gwm/review-lessons/published/L-2025-011_v1.md": "---\ndoc_id: L-2025-011\nversion: \"1\"\ntitle: Lesson L-2025-011 \u00b7 Compare money received with the amount due\nlibrary: Review lessons\nfolder: review-lessons/published\nstatus: published\neffective_from: 2026-06-03\neffective_to: null\nowner: Review Office\ncitation: Lesson L-2025-011\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Lesson L-2025-011 \u00b7 Compare money received with the amount due\n\nDocument L-2025-011, version 1 \u00b7 From case review 24-219 \u00b7 Approved by the Case Review Board \u00b7 Published 3 June 2026 \u00b7 Status: Published\n\n## \u00a71 What happened\n\nA file compared the headline price of a company sale with the money the client had received, and reported the gap as unexplained. Most of the gap was fees, company debt and an amount held back under the signed agreement. The client was asked to explain money that had never been missing.\n\n## \u00a72 The lesson\n\nCheck that the amount received matches the amount due in the signed agreement, not the headline price.\n\n## \u00a73 What to collect\n\n1. The signed sale agreement, with the sections that set the price and each deduction.\n2. The amount due at completion, and any amount held back until a later date.\n3. Proof of each payment received.\n\n## \u00a74 Applies to\n\nEvery new client file, annual review and source-of-wealth case where wealth comes from selling a company.\n",
 "gwm/review-lessons/published/L-2025-014_v1.md": "---\ndoc_id: L-2025-014\nversion: \"1\"\ntitle: Lesson L-2025-014 \u00b7 A news article alone is not proof of a company sale\nlibrary: Review lessons\nfolder: review-lessons/published\nstatus: published\neffective_from: 2026-10-20\neffective_to: null\nowner: Review Office\ncitation: Lesson L-2025-014\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Lesson L-2025-014 \u00b7 A news article alone is not proof of a company sale\n\nDocument L-2025-014, version 1 \u00b7 From case review 23-882 \u00b7 Approved by the Case Review Board \u00b7 Published 20 October 2026 \u00b7 Status: Published\n\n## \u00a71 What happened\n\nA file used only a news article to show that the client had sold a company. The final deal was smaller than announced. The file was sent back and the client was contacted twice.\n\n## \u00a72 The lesson\n\nTreat news as a pointer, not as proof.\n\n## \u00a73 What to collect\n\n1. The signed sale agreement.\n2. Proof that the money arrived in the client's accounts.\n3. The official company register entry showing the change of owner or board.\n\n## \u00a74 Applies to\n\nEvery new client file and annual review where wealth comes from selling a company.\n",
 "gwm/shared-definitions/EVG_v2.0.md": "---\ndoc_id: EVG\nversion: \"2.0\"\ntitle: Evidence guide\nlibrary: Shared definitions\nfolder: shared-definitions\nstatus: published\neffective_from: 2026-07-01\neffective_to: null\nowner: Financial Crime Compliance team\ncitation: Evidence guide v2.0\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Evidence guide\n\nDocument EVG, version 2.0 \u00b7 Effective 1 July 2026 \u00b7 Owner: Financial Crime Compliance team \u00b7 Status: Published\n\n## \u00a71 Purpose and scope\n\nThis guide sets how analysts and advisors show where a client's wealth comes from, in new client files, annual reviews and source-of-wealth cases. It sets the method only: the client's own figures come from the case documents and the bank's records.\n\n## \u00a72 Company-sale proceeds\n\nCompare the money received with the amount due to the client under the signed agreement, not the headline price. List each deduction with its section.\n\n1. Start from the headline price in the signed agreement.\n2. Take off each deduction that the agreement lists, such as fees, company debt repaid, amounts held back and staff bonus pools, and cite the agreement's section for each one.\n3. The result is the amount due to the client at completion. An amount held back is due later: note when, and check it when it falls due. It is not missing.\n4. Compare the amount due with the money the client received, payment by payment, with the date and the sender of each payment.\n\n## \u00a73 Recording the result\n\nShow the comparison as a table: the headline price, each deduction with its section, the amount due, each payment received and any difference. Cite a source for every figure. Explain each difference from the documents and the bank's records, or list it as an open point for the case owner.\n\n## \u00a74 Other sources of wealth\n\nFor salary and bonuses, use employment contracts and pay statements. For an inheritance, use the will or the estate settlement. For investment growth, use statements that show how the investments grew over time.\n\n## \u00a75 Who decides\n\nAnalysts and tools prepare the evidence. The case owner's reviewer decides whether it is sufficient. A tool never approves a case, accepts evidence or contacts a client.\n\n## \u00a76 Changes in this version\n\nVersion 2.0 replaces version 1.3 from 1 July 2026: \u00a72 now compares the money received with the amount due under the signed agreement, and \u00a73 asks for every figure to be cited.\n",
 "gwm/shared-definitions/GLOSSARY_v1.4.md": "---\ndoc_id: GLOSSARY\nversion: \"1.4\"\ntitle: Glossary\nlibrary: Shared definitions\nfolder: shared-definitions\nstatus: published\neffective_from: 2026-04-01\neffective_to: null\nowner: Knowledge Management team\ncitation: Glossary v1.4\n---\n> Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy.\n\n# Glossary\n\nDocument GLOSSARY, version 1.4 \u00b7 Effective 1 April 2026 \u00b7 Owner: Knowledge Management team \u00b7 Status: Published\n\nThe shared meaning of words used in Woodgrove Global Wealth Management's guides. Where a guide sets a rule about a term, the entry names that guide.\n\n## \u00a71 Amount due\n\nThe amount a seller is entitled to receive on a given date under a signed agreement, after the deductions the agreement lists. The Evidence guide \u00a72 explains how to work it out.\n\n## \u00a72 Annual review\n\nThe yearly check of a client's file: documents, source of wealth, services and contact details.\n\n## \u00a73 Case review\n\nA review by the Case Review Board of how a client file or a case was handled. A case review can lead to a review lesson.\n\n## \u00a74 Company register entry\n\nThe official record of a company in the commercial register: its name, registered office, board members and the people who can sign for it.\n\n## \u00a75 Country guide\n\nA guide, owned by the Cross-Border team, that sets what advisors may do for clients who live in a given country. Only published country guides apply.\n\n## \u00a76 Deduction\n\nAn amount that a signed agreement takes off the headline price before payment, such as fees, company debt repaid at completion, a staff bonus pool or a holdback. The agreement sets each deduction in its own section.\n\n## \u00a77 Headline price\n\nThe price announced or stated for a sale, before any deductions. It is usually more than the seller receives at completion.\n\n## \u00a78 Holdback\n\nPart of the price that the buyer keeps back for an agreed time, for example to cover claims under the agreement's warranties. It is paid later, if at all, and isn't due at completion.\n\n## \u00a79 Proof of address\n\nA recent document in the client's own name that shows where they live. The Client documents guide \u00a73.2 sets how recent it must be.\n\n## \u00a710 Review lesson\n\nA short lesson that the Case Review Board approves after a case review: what happened, the lesson, what to collect and where it applies. Only published lessons are guidance; drafts are not.\n\n## \u00a711 Signed sale agreement\n\nThe agreement, signed by the buyer and the seller, that sets the price, the deductions and the payments for the sale of a company.\n\n## \u00a712 Source of funds\n\nWhere the money for a particular payment or account comes from.\n\n## \u00a713 Source of wealth\n\nHow a client built their overall wealth, for example by selling a company, from salary and bonuses or through an inheritance.\n"
}''')
# END GENERATED coiq:knowledge
# BEGIN GENERATED coiq:workflows - scenario/workflows/build_fabric_payloads.py; do not edit
import sys as _coiq_sys
import types as _coiq_types

_COIQ_SOURCES = {
    'gwm.contracts': r'''"""Table-contract validation, Spark schemas and keys for the GwmData lakehouse.

Standard library only, Python 3.10+: Fabric notebooks embed this module, so it must not depend
on the repository layout, the network or a package index.

Rows in contract form hold dates as ISO strings, timestamps as UTC strings ending in Z, decimals
as strings with the column's scale (such as "25000000.00") and booleans as bool.
"""

import re
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation

CONTRACT_NAME = "coiq.gwm-tables.v1"

# Logical type -> (Spark DDL type, ontology TMDL data type). Graph in Fabric has no Decimal type, so a
# decimal column binds to a double property; Spark adds the column's precision and scale.
TYPES = {
    "string": ("STRING", "string"),
    "integer": ("BIGINT", "int64"),
    "double": ("DOUBLE", "double"),
    "decimal": ("DECIMAL", "double"),
    "boolean": ("BOOLEAN", "boolean"),
    "date": ("DATE", "dateTime"),
    "timestamp": ("TIMESTAMP", "dateTime"),
}
NUMERIC = ("integer", "double", "decimal")
TABLE_KINDS = ("baseline", "derived")
CHECK_KINDS = ("exactly_one_of", "present_iff", "ordered")
COLUMN_FIELDS = {"name", "type", "nullable", "description", "enum", "pattern", "references", "minimum", "maximum",
                 "precision", "scale"}
DEFAULT_PRECISION = 18
DEFAULT_SCALE = 2


def parse_date(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError(f"not an ISO date: {value!r}")
    return date.fromisoformat(value)


def parse_timestamp(value):
    """Parse a UTC timestamp written as YYYY-MM-DDTHH:MM:SS[.ffffff]Z."""
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z", value):
        raise ValueError(f"not a UTC timestamp ending in Z: {value!r}")
    return datetime.fromisoformat(value[:-1]).replace(tzinfo=timezone.utc)


def format_timestamp(moment):
    if moment.tzinfo is None:
        raise ValueError("timestamps must be timezone-aware")
    return moment.astimezone(timezone.utc).replace(microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_decimal(value):
    """An exact Decimal from a string such as "25000000.00", an int or a Decimal; floats are inexact and refused."""
    if isinstance(value, Decimal):
        number = value
    elif isinstance(value, int) and not isinstance(value, bool):
        number = Decimal(value)
    elif isinstance(value, str) and re.fullmatch(r"-?[0-9]+(\.[0-9]+)?", value):
        number = Decimal(value)
    else:
        raise ValueError(f"not a decimal: {value!r}")
    if not number.is_finite():
        raise ValueError(f"not a finite decimal: {value!r}")
    return number


def format_decimal(value, scale=DEFAULT_SCALE):
    """The contract form of a decimal: a plain string with exactly `scale` decimals, such as "25000000.00"."""
    if isinstance(value, float):
        # Only read-back normalization meets floats; repr is their shortest exact round trip.
        value = repr(value)
    try:
        number = parse_decimal(value).quantize(Decimal(1).scaleb(-scale))
    except InvalidOperation as error:
        raise ValueError(f"cannot hold {value!r} with {scale} decimals") from error
    return f"{number:f}"


def pascal_case(name):
    """The ontology property name of a column: client_id -> ClientId."""
    return "".join(part[:1].upper() + part[1:] for part in name.split("_"))


def key_of(row, key):
    """The key value of a row: one value for a single key column, a tuple for a composite key."""
    if isinstance(key, str):
        return row.get(key)
    return tuple(row.get(column) for column in key)


def insert_only(existing, incoming, key):
    """Rows of `incoming` whose key is absent from `existing` (Delta whenNotMatchedInsertAll)."""
    present = {_hashable(key_of(row, key)) for row in existing}
    inserted = []
    for row in incoming:
        value = _hashable(key_of(row, key))
        if value not in present:
            present.add(value)
            inserted.append(row)
    return inserted


def contract_value(column, value):
    """A read-back value in contract form; raises ValueError when it cannot be one."""
    if value is None:
        return None
    kind = column["type"]
    if kind == "decimal":
        return format_decimal(value, _decimal_shape(column)[1])
    if kind == "date" and not isinstance(value, str):
        if isinstance(value, datetime) or not isinstance(value, date):
            raise ValueError(f"not a date: {value!r}")
        return value.isoformat()
    if kind == "timestamp" and not isinstance(value, str):
        if not isinstance(value, datetime):
            raise ValueError(f"not a timestamp: {value!r}")
        return format_timestamp(value if value.tzinfo else value.replace(tzinfo=timezone.utc))
    if kind == "double" and isinstance(value, Decimal):
        return float(value)
    return value


class Contract:
    """The versioned table contract (scenario/data/contracts/gwm-tables.v1.json)."""

    def __init__(self, document):
        if isinstance(document, Contract):
            document = document.document
        if not isinstance(document, dict) or document.get("contract") != CONTRACT_NAME:
            found = document.get("contract") if isinstance(document, dict) else type(document).__name__
            raise ValueError(f"expected contract {CONTRACT_NAME}, got {found!r}")
        self.document = document
        self.tables = {table["name"]: table for table in document["tables"]}

    def names(self, kinds=None):
        return [name for name, table in self.tables.items() if kinds is None or table["kind"] in kinds]

    def table(self, name):
        if name not in self.tables:
            raise KeyError(f"unknown table {name!r}")
        return self.tables[name]

    def columns(self, name):
        return self.table(name)["columns"]

    def column(self, name, column_name):
        for column in self.columns(name):
            if column["name"] == column_name:
                return column
        raise KeyError(f"unknown column {name}.{column_name}")

    def column_names(self, name):
        return [column["name"] for column in self.columns(name)]

    def key(self, name):
        """The key column, or a tuple of columns for a composite key such as core_account_holders'."""
        key = self.table(name)["key"]
        return key if isinstance(key, str) else tuple(key)

    def key_columns(self, name):
        key = self.key(name)
        return (key,) if isinstance(key, str) else key

    def row_key(self, name, row):
        return key_of(row, self.key(name))

    def merge_condition(self, name, target="target", source="source"):
        """The Delta merge condition that matches rows by key."""
        return " AND ".join(f"{target}.{column} = {source}.{column}" for column in self.key_columns(name))

    def spark_type(self, column):
        if column["type"] == "decimal":
            return "DECIMAL({0},{1})".format(*_decimal_shape(column))
        return TYPES[column["type"]][0]

    def spark_ddl(self, name):
        return ", ".join(f"{column['name']} {self.spark_type(column)}" for column in self.columns(name))

    def tmdl_columns(self, name):
        """(column, TMDL data type) pairs for checking an ontology table definition."""
        return [(column["name"], TYPES[column["type"]][1]) for column in self.columns(name)]

    def problems(self):
        """Self-consistency problems of the contract itself."""
        found = []
        declared = self.document.get("types", list(TYPES))
        found += [f"type {kind!r} is not supported" for kind in declared if kind not in TYPES]
        seen = set()
        for table in self.document["tables"]:
            name = table.get("name")
            if name in seen:
                found.append(f"{name}: duplicate table")
            seen.add(name)
            if table.get("kind") not in TABLE_KINDS:
                found.append(f"{name}: unknown kind {table.get('kind')!r}")
            columns = {column.get("name"): column for column in table.get("columns", [])}
            if len(columns) != len(table.get("columns", [])):
                found.append(f"{name}: duplicate column")
            key = table.get("key")
            keys = [key] if isinstance(key, str) else key if isinstance(key, list) else []
            if not keys or not all(isinstance(part, str) for part in keys) or len(set(keys)) != len(keys):
                found.append(f"{name}: the key must be a column name or a list of distinct column names")
                keys = []
            for part in keys:
                if part not in columns:
                    found.append(f"{name}: key {part!r} is not a column")
                elif columns[part].get("nullable"):
                    found.append(f"{name}.{part}: a key cannot be nullable")
            for column in table.get("columns", []):
                found += self._column_problems(name, column, declared)
            for check in table.get("checks", []):
                if check.get("kind") not in CHECK_KINDS:
                    found.append(f"{name}: unknown check {check.get('kind')!r}")
                referenced = check.get("columns", []) + [check.get(field) for field in ("column", "start", "end") if check.get(field)]
                referenced += [check["when"]["column"]] if "when" in check else []
                for column_name in referenced:
                    if column_name not in columns:
                        found.append(f"{name}: check uses unknown column {column_name!r}")
        return found

    def _column_problems(self, name, column, declared):
        label = f"{name}.{column.get('name')}"
        kind = column.get("type")
        found = []
        if set(column) - COLUMN_FIELDS:
            found.append(f"{label}: unknown fields {sorted(set(column) - COLUMN_FIELDS)}")
        if kind not in TYPES or kind not in declared:
            return found + [f"{label}: unknown type {kind!r}"]
        if kind == "decimal":
            precision, scale = _decimal_shape(column)
            if not all(isinstance(value, int) and not isinstance(value, bool) for value in (precision, scale)) \
                    or not 0 <= scale <= precision <= 38:
                return found + [f"{label}: precision and scale need 0 <= scale <= precision <= 38"]
        elif {"precision", "scale"} & set(column):
            found.append(f"{label}: only decimal columns have a precision and scale")
        if "pattern" in column and kind != "string":
            found.append(f"{label}: only string columns have a pattern")
        for bound in ("minimum", "maximum"):
            if bound in column and (kind not in NUMERIC or isinstance(column[bound], bool)
                                    or not isinstance(column[bound], (int, float))):
                found.append(f"{label}: {bound} needs a numeric column and a number")
        for value in column.get("enum", []):
            if not _value_ok(column, value):
                found.append(f"{label}: enum value {value!r} does not match the type")
        reference = column.get("references")
        if reference:
            target, _, target_column = reference.partition(".")
            if target not in self.tables or self.tables[target].get("key") != target_column:
                found.append(f"{label}: reference {reference!r} is not a single-column table key")
        return found

    def normalize(self, name, rows):
        """Rows in column order, with omitted nullable columns set to None."""
        columns = self.column_names(name)
        return [{column: row.get(column) for column in columns} for row in rows]

    def row_problems(self, name, rows):
        """Type, nullability, enum, pattern, range, uniqueness and row-check problems."""
        table = self.table(name)
        columns = {column["name"]: column for column in table["columns"]}
        found = []
        keys = set()
        for index, row in enumerate(rows):
            key = _hashable(self.row_key(name, row))
            label = f"{name}[{index if key is None else _show(key)}]"
            for unknown in sorted(set(row) - set(columns)):
                found.append(f"{label}: unknown column {unknown!r}")
            for column_name, column in columns.items():
                value = row.get(column_name)
                if value is None:
                    if not column.get("nullable"):
                        found.append(f"{label}.{column_name}: required")
                    continue
                if not _value_ok(column, value):
                    found.append(f"{label}.{column_name}: {value!r} is not {_describe(column)}")
                    continue
                if "enum" in column and value not in column["enum"]:
                    found.append(f"{label}.{column_name}: {value!r} is not one of {column['enum']}")
                if "pattern" in column and not re.search(column["pattern"], value):
                    found.append(f"{label}.{column_name}: {value!r} does not match {column['pattern']}")
                if "minimum" in column and _comparable(column, value) < column["minimum"]:
                    found.append(f"{label}.{column_name}: below {column['minimum']}")
                if "maximum" in column and _comparable(column, value) > column["maximum"]:
                    found.append(f"{label}.{column_name}: above {column['maximum']}")
            if key in keys:
                found.append(f"{label}: duplicate key")
            keys.add(key)
            for check in table.get("checks", []):
                found.extend(_check_problems(label, check, row, columns))
        return found

    def dataset_problems(self, dataset):
        """Row problems plus references between the tables present in `dataset`."""
        found = []
        for name, rows in dataset.items():
            found.extend(self.row_problems(name, rows))
        for name, rows in dataset.items():
            for column in self.columns(name):
                reference = column.get("references")
                if not reference:
                    continue
                target, _, target_column = reference.partition(".")
                if target not in dataset:
                    continue
                known = {_hashable(row.get(target_column)) for row in dataset[target]}
                for row in rows:
                    value = row.get(column["name"])
                    if value is not None and _hashable(value) not in known:
                        found.append(f"{name}[{_show(self.row_key(name, row))}].{column['name']}: "
                                     f"unknown {reference} {value!r}")
        return found

    def spark_rows(self, name, rows):
        """Tuples in column order, with dates, UTC timestamps and decimals converted for createDataFrame."""
        converted = []
        for row in self.normalize(name, rows):
            values = []
            for column in self.columns(name):
                value = row[column["name"]]
                if value is not None and column["type"] in ("date", "timestamp", "decimal"):
                    value = _comparable(column, value)
                elif value is not None and column["type"] == "double":
                    value = float(value)
                values.append(value)
            converted.append(tuple(values))
        return converted

    def from_spark(self, name, records):
        """Contract rows from read-back Spark records (Row.asDict()), the inverse of spark_rows.

        Dates and timestamps may already be ISO strings: notebooks format them in Spark with the session time
        zone pinned to UTC, because collect() converts timestamps with the driver's local zone. Naive datetimes
        are read as UTC, and decimals become strings with the column's scale.
        """
        columns = self.columns(name)
        rows = []
        for record in records:
            unknown = sorted(set(record) - {column["name"] for column in columns})
            if unknown:
                raise ValueError(f"{name}: columns outside the contract: {unknown}")
            rows.append({column["name"]: contract_value(column, record.get(column["name"])) for column in columns})
        return rows


def _decimal_shape(column):
    return column.get("precision", DEFAULT_PRECISION), column.get("scale", DEFAULT_SCALE)


def _value_ok(column, value):
    kind = column.get("type")
    if kind == "string":
        return isinstance(value, str)
    if kind == "integer":
        return isinstance(value, int) and not isinstance(value, bool)
    if kind == "double":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    if kind == "decimal":
        precision, scale = _decimal_shape(column)
        pattern = rf"-?([0-9]+)\.[0-9]{{{scale}}}" if scale else r"-?([0-9]+)"
        match = re.fullmatch(pattern, value) if isinstance(value, str) else None
        return match is not None and len(match.group(1).lstrip("0")) <= precision - scale
    if kind == "boolean":
        return isinstance(value, bool)
    try:
        if kind == "date":
            parse_date(value)
        elif kind == "timestamp":
            parse_timestamp(value)
        else:
            return False
    except ValueError:
        return False
    return True


def _comparable(column, value):
    kind = column.get("type")
    if kind == "date":
        return parse_date(value)
    if kind == "timestamp":
        return parse_timestamp(value)
    if kind == "decimal":
        return parse_decimal(value)
    return value


def _describe(column):
    if column["type"] == "decimal":
        return "a decimal({0},{1}) string".format(*_decimal_shape(column))
    return column["type"]


def _hashable(value):
    try:
        hash(value)
    except TypeError:
        return repr(value)
    return value


def _show(key):
    return ", ".join(str(part) for part in key) if isinstance(key, tuple) else str(key)


def _check_problems(label, check, row, columns):
    kind = check["kind"]
    if kind == "exactly_one_of":
        present = [column for column in check["columns"] if row.get(column) is not None]
        if len(present) != 1:
            return [f"{label}: exactly one of {check['columns']} is required, found {present}"]
    elif kind == "present_iff":
        condition = row.get(check["when"]["column"]) == check["when"]["equals"]
        if condition != (row.get(check["column"]) is not None):
            return [f"{label}.{check['column']}: must be present only when {check['when']['column']} is {check['when']['equals']!r}"]
    elif kind == "ordered":
        start, end = row.get(check["start"]), row.get(check["end"])
        column = columns[check["start"]]
        if start is not None and end is not None and _value_ok(column, start) and _value_ok(column, end):
            if _comparable(column, start) > _comparable(column, end):
                return [f"{label}: {check['start']} is after {check['end']}"]
    return []
''',
    'gwm.receipts': r'''"""Client receipts: the three definitions behind "the money a client received", as tested code.

1. A client's accounts are all accounts the client holds, as main or as joint holder.
2. Money from outside excludes an own transfer from another account the same client holds.
3. Amounts are in CHF, at the rate on the day the money arrived (payments_incoming.amount_chf).

client_receipts derives the client_receipts table from the baseline tables. The GwmClientMap
ontology states the same definitions as rules (ClientAccountsIncludeJointHolders,
MoneyFromOutsideExcludesOwnTransfers, AmountsInChf). amount_due and money_from_outside give both
sides of the source-of-wealth comparison in case 24-117.
"""

from decimal import Decimal

from .contracts import format_decimal, parse_date, parse_decimal

FROM_ORGANISATION = "Payment from an outside organisation"
OWN_TRANSFER = "Own transfer between the client's own accounts"
FROM_OTHER_ACCOUNT = "Transfer from account {account}, which the client doesn't hold"
CENT = Decimal("0.01")


def _index(rows, key, table):
    indexed = {}
    for row in rows:
        if row[key] in indexed:
            raise ValueError(f"{table}: duplicate {key} {row[key]!r}")
        indexed[row[key]] = row
    return indexed


def holdings(tables):
    """{client_id: {account_id: holder_role}}: every account each client holds (definition 1)."""
    held = {}
    for holder in tables["core_account_holders"]:
        held.setdefault(holder["client_id"], {})[holder["account_id"]] = holder["holder_role"]
    return held


def holder_problems(tables):
    """Accounts and holders that disagree: each account has its main holder and nobody else as main holder,
    a personal account has no joint holder, and a joint account has at least one."""
    found = []
    roles = {}
    for holder in tables["core_account_holders"]:
        roles.setdefault(holder["account_id"], []).append((holder["holder_role"], holder["client_id"]))
    for account in tables["core_accounts"]:
        account_id = account["account_id"]
        holders = roles.get(account_id, [])
        mains = [client for role, client in holders if role == "main"]
        if mains != [account["main_holder_client_id"]]:
            found.append(f"core_account_holders[{account_id}]: the main holder must be "
                         f"{account['main_holder_client_id']} alone, found {mains}")
        joint = [client for role, client in holders if role == "joint"]
        if account["account_type"] == "personal" and joint:
            found.append(f"core_account_holders[{account_id}]: a personal account has no joint holders, found {joint}")
        if account["account_type"] == "joint" and not joint:
            found.append(f"core_account_holders[{account_id}]: a joint account needs a joint holder")
    return found


def _sender_name(payment, organisations, accounts, clients):
    if payment["sender_type"] == "organisation":
        organisation = organisations.get(payment["sender_organisation_id"])
        if organisation is None:
            raise ValueError(f"{payment['payment_id']}: unknown organisation {payment['sender_organisation_id']!r}")
        return organisation["name"]
    if payment["sender_type"] != "own_account":
        raise ValueError(f"{payment['payment_id']}: unknown sender type {payment['sender_type']!r}")
    account = accounts.get(payment["sender_account_id"])
    if account is None:
        raise ValueError(f"{payment['payment_id']}: unknown sending account {payment['sender_account_id']!r}")
    holder = clients.get(account["main_holder_client_id"])
    if holder is None:
        raise ValueError(f"{account['account_id']}: unknown main holder {account['main_holder_client_id']!r}")
    return f"{holder['full_name']} (own account {account['account_id']})"


def _classify(payment, client_accounts):
    """(counts as money from outside, reason) for one client (definition 2)."""
    if payment["sender_type"] == "own_account":
        sender = payment["sender_account_id"]
        if sender in client_accounts:
            return False, OWN_TRANSFER
        return True, FROM_OTHER_ACCOUNT.format(account=sender)
    return True, FROM_ORGANISATION


def client_receipts(tables):
    """The derived client_receipts rows: one per payment into an account the client holds as main or joint
    holder, ordered by client, value date and payment."""
    clients = _index(tables["crm_clients"], "client_id", "crm_clients")
    accounts = _index(tables["core_accounts"], "account_id", "core_accounts")
    organisations = _index(tables["ref_organisations"], "organisation_id", "ref_organisations")
    held = holdings(tables)
    rows = []
    for payment in tables["payments_incoming"]:
        if payment["account_id"] not in accounts:
            raise ValueError(f"{payment['payment_id']}: unknown receiving account {payment['account_id']!r}")
        sender = _sender_name(payment, organisations, accounts, clients)
        for client_id in sorted(held):
            role = held[client_id].get(payment["account_id"])
            if role is None:
                continue
            counts, reason = _classify(payment, held[client_id])
            rows.append({
                "receipt_id": f"{client_id}:{payment['payment_id']}",
                "client_id": client_id,
                "account_id": payment["account_id"],
                "holder_role": role,
                "payment_id": payment["payment_id"],
                "value_date": payment["value_date"],
                "amount_chf": format_decimal(parse_decimal(payment["amount_chf"])),
                "sender_name": sender,
                "counts_as_money_from_outside": counts,
                "reason": reason,
            })
    return sorted(rows, key=lambda row: (row["client_id"], row["value_date"], row["payment_id"]))


def amount_due(sale_terms):
    """The amount due to the seller at completion: the headline price less every deduction in the agreement."""
    if not isinstance(sale_terms, dict):
        raise TypeError("amount_due takes one sale_terms row, not the catalog")
    deductions = sale_terms.get("deductions") or []
    if not deductions:
        raise ValueError(f"{sale_terms.get('case_id')}: the sale terms list no deductions")
    total = parse_decimal(sale_terms["price_chf"])
    for deduction in deductions:
        amount = parse_decimal(deduction["amount_chf"])
        if amount < 0 or not deduction.get("section"):
            raise ValueError(f"{sale_terms.get('case_id')}: every deduction needs a section and an amount of 0 or more")
        total -= amount
    if total < 0:
        raise ValueError(f"{sale_terms.get('case_id')}: the deductions exceed the price")
    return total.quantize(CENT)


def money_from_outside(receipts, client_id, year):
    """CHF received by a client in a calendar year from outside the client's own accounts."""
    total = Decimal(0)
    for row in receipts:
        if row["client_id"] == client_id and row["counts_as_money_from_outside"] is True \
                and parse_date(row["value_date"]).year == year:
            total += parse_decimal(row["amount_chf"])
    return total.quantize(CENT)
''',
    'gwm.knowledge': r'''"""The governed knowledge corpus that SeedGwm writes to OneLake, where Foundry IQ indexes it by folder.

Every Markdown document under scenario/knowledge/gwm/<folder>/ is written to the lakehouse at
Files/gwm/<folder>/<file>: published, archived and draft versions alike. Each knowledge source
indexes one OneLake folder, so a document's folder decides whether an agent can find it, and its
front matter must agree with that folder. A corpus that breaks a rule is refused, never written.

Front matter is simple `key: value` lines between --- lines; values are strings, or None for null.
"""

import re

from .contracts import parse_date

ROOT = "gwm"
REQUIRED = ("doc_id", "version", "title", "library", "folder", "status", "effective_from", "effective_to", "owner",
            "citation")
NULLABLE = ("effective_from", "effective_to")
STATUSES = ("published", "archived", "draft")
# The status every document in a folder must have, by the folder's last segment; any other folder is published.
FOLDER_STATUS = {"archive": "archived", "drafts": "draft"}
DOC_ID = re.compile(r"[A-Z][A-Z0-9-]*")
VERSION = re.compile(r"[0-9]+(\.[0-9]+)*")
SEGMENT = re.compile(r"[a-z0-9][a-z0-9-]*")
_LINE = re.compile(r"([A-Za-z_][A-Za-z0-9_]*):(?:[ \t]+(.*))?")
_NULLS = ("", "~", "null", "Null", "NULL")


def _scalar(raw, number):
    raw = raw.strip()
    if raw[:1] in ("'", '"'):
        end = raw.find(raw[0], 1)
        if end < 0:
            raise ValueError(f"line {number}: unterminated quoted value")
        rest = raw[end + 1:].strip()
        if rest and not rest.startswith("#"):
            raise ValueError(f"line {number}: text after a quoted value")
        return raw[1:end]
    value = "" if raw.startswith("#") else re.split(r"[ \t]#", raw, maxsplit=1)[0].rstrip()
    return None if value in _NULLS else value


def front_matter(text):
    """The front-matter mapping of a document. Blank lines and # comments are ignored; nesting is refused."""
    lines = text.split("\n")
    if lines[0].rstrip("\r") != "---":
        raise ValueError("a document starts with front matter between --- lines")
    values = {}
    for number, raw in enumerate(lines[1:], start=2):
        line = raw.rstrip("\r")
        if line.rstrip() == "---":
            return values
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        match = _LINE.fullmatch(line)
        if not match:
            raise ValueError(f"line {number}: front matter is simple 'key: value' lines")
        key = match.group(1)
        if key in values:
            raise ValueError(f"line {number}: duplicate key {key}")
        values[key] = _scalar(match.group(2) or "", number)
    raise ValueError("front matter has no closing ---")


def expected_status(folder):
    return FOLDER_STATUS.get(folder.rsplit("/", 1)[-1], "published")


def lakehouse_path(path):
    """Files path of a corpus document given relative to scenario/knowledge (gwm/<folder>/<file>)."""
    return f"Files/{path}"


def _location(path):
    """(folder, file name) of gwm/<folder>/<file>.md, or None when the path is not a corpus document path."""
    parts = path.split("/")
    if len(parts) < 3 or parts[0] != ROOT or not parts[-1].endswith(".md"):
        return None
    if not all(SEGMENT.fullmatch(part) for part in parts[1:-1]):
        return None
    return "/".join(parts[1:-1]), parts[-1]


def _document_problems(path, text, seen):
    location = _location(path)
    if location is None:
        return [f"{path}: a document lives at gwm/<folder>/<doc_id>_v<version>.md"]
    folder, name = location
    try:
        meta = front_matter(text)
    except ValueError as error:
        return [f"{path}: {error}"]
    missing = [key for key in REQUIRED if key not in meta]
    empty = [key for key in REQUIRED if key in meta and key not in NULLABLE and meta[key] is None]
    found = [f"{path}: front matter lacks {', '.join(missing)}"] if missing else []
    found += [f"{path}: front matter has no value for {', '.join(empty)}"] if empty else []
    if found:
        return found
    if meta["folder"] != folder:
        found.append(f"{path}: front matter folder is {meta['folder']!r}, but the file is in {folder!r}")
    if meta["status"] not in STATUSES:
        found.append(f"{path}: status {meta['status']!r} is not one of {list(STATUSES)}")
    elif meta["status"] != expected_status(folder):
        found.append(f"{path}: a document in {folder} must be {expected_status(folder)}, not {meta['status']}")
    if not DOC_ID.fullmatch(meta["doc_id"]):
        found.append(f"{path}: doc_id {meta['doc_id']!r} is not upper case letters, digits and hyphens")
    if not VERSION.fullmatch(meta["version"]):
        found.append(f"{path}: version {meta['version']!r} is not numbers separated by dots")
    if name != f"{meta['doc_id']}_v{meta['version']}.md":
        found.append(f"{path}: the file name must be {meta['doc_id']}_v{meta['version']}.md")
    identity = (meta["doc_id"], meta["version"])
    if identity in seen:
        found.append(f"{path}: {meta['doc_id']} version {meta['version']} is also {seen[identity]}")
    else:
        seen[identity] = path
    dates = {}
    for key in NULLABLE:
        if meta[key] is not None:
            try:
                dates[key] = parse_date(meta[key])
            except ValueError:
                found.append(f"{path}: {key} {meta[key]!r} is not an ISO date or null")
    if len(dates) == 2 and dates["effective_from"] > dates["effective_to"]:
        found.append(f"{path}: effective_from is after effective_to")
    return found


def corpus_problems(knowledge):
    """Every rule a corpus breaks. `knowledge` maps paths relative to scenario/knowledge (gwm/...) to text."""
    found, seen = [], {}
    for path in sorted(knowledge):
        found += _document_problems(path, knowledge[path], seen)
    return found


def documents(knowledge):
    """Every corpus document, archived and draft included, in path order; refuses a corpus that breaks a rule."""
    problems = corpus_problems(knowledge)
    if problems:
        raise ValueError("The knowledge corpus breaks its rules: " + "; ".join(problems[:20]))
    result = []
    for path in sorted(knowledge):
        meta = front_matter(knowledge[path])
        result.append({
            "path": path,
            "files_path": lakehouse_path(path),
            "text": knowledge[path],
            "doc_id": meta["doc_id"],
            "version": meta["version"],
            "status": meta["status"],
            "folder": meta["folder"],
            "title": meta["title"],
            "library": meta["library"],
            "citation": meta["citation"],
            "owner": meta["owner"],
            "effective_from": meta["effective_from"],
            "effective_to": meta["effective_to"],
        })
    return result
''',
    'gwm.lakehouse': r'''"""What the GwmData lakehouse holds: the seven tables SeedGwm writes and the read-back check.

derive_tables validates the reviewed baseline fixtures against the contract and adds the derived
client_receipts table. SeedGwm writes the result insert-only, then it and VerifyGwm compare what
they read back with check_read_back. A stored row that differs is reported, never repaired:
insert-only seeding cannot change an existing row.
"""

from .contracts import Contract, contract_value, parse_date
from .receipts import client_receipts, holder_problems

# Derived table -> the tested rule that computes it from the baseline tables.
DERIVED = {"client_receipts": client_receipts}


def _contract(contract):
    terms = contract if isinstance(contract, Contract) else Contract(contract)
    problems = terms.problems()
    if sorted(terms.names(("derived",))) != sorted(DERIVED):
        problems.append(f"derived tables {terms.names(('derived',))} differ from the rules for {sorted(DERIVED)}")
    if problems:
        raise ValueError("The table contract is inconsistent: " + "; ".join(problems[:20]))
    return terms


def derive_tables(fixtures, contract):
    """All seven contract tables, keyed by name in contract order: the baseline fixtures and the derived rows.

    `fixtures` is {"as_of_date": ..., "tables": baseline rows by table, "catalogs": ...} and `contract` the
    parsed contract document. Rows are in contract form; any contract violation raises ValueError.
    """
    terms = _contract(contract)
    parse_date(fixtures.get("as_of_date"))
    tables = fixtures.get("tables", {})
    baseline = terms.names(("baseline",))
    unknown = sorted(set(tables) - set(baseline))
    missing = sorted(set(baseline) - set(tables))
    if unknown or missing:
        raise ValueError(f"the fixtures must hold exactly the baseline tables: missing {missing}, unknown {unknown}")
    copied = {name: [dict(row) for row in tables[name]] for name in baseline}
    problems = terms.dataset_problems(copied)
    problems += holder_problems(copied) if not problems else []
    if problems:
        raise ValueError("The baseline fixtures violate the contract: " + "; ".join(problems[:20]))
    result = {name: terms.normalize(name, copied[name]) if name in copied else
              terms.normalize(name, DERIVED[name](copied)) for name in terms.names()}
    problems = terms.dataset_problems(result)
    if problems:
        raise ValueError("The derived tables violate the contract: " + "; ".join(problems[:20]))
    return result


def _show(key):
    return ", ".join(str(part) for part in key) if isinstance(key, tuple) else str(key)


def _keyed(terms, name, rows, label):
    """({key: row in contract form}, problems) for one table's rows."""
    columns = terms.columns(name)
    known = {column["name"] for column in columns}
    found = []
    outside = sorted({column for row in rows for column in row} - known)
    if outside:
        found.append(f"{name}: {label} columns outside the contract: {outside}")
    keyed = {}
    for row in rows:
        key = terms.row_key(name, row)
        normalized = {}
        for column in columns:
            try:
                normalized[column["name"]] = contract_value(column, row.get(column["name"]))
            except ValueError as error:
                found.append(f"{name}[{_show(key)}].{column['name']}: cannot read the {label} value ({error})")
                normalized[column["name"]] = row.get(column["name"])
        if key in keyed:
            found.append(f"{name}[{_show(key)}]: duplicate key in the {label} rows")
            continue
        keyed[key] = normalized
    return keyed, found


def check_read_back(contract, expected, actual):
    """Problems with tables read back from the lakehouse; an empty list means they match.

    `expected` holds the tables derive_tables returned; `actual` the tables found in the lakehouse, rows as
    dicts (dates, timestamps and decimals may be Python objects or contract strings). Tables are compared by
    key, column by column, after normalizing both sides to contract form.
    """
    terms = Contract(contract)
    names = terms.names()
    found = [f"{name}: table is not in the contract" for name in sorted((set(expected) | set(actual)) - set(names))]
    for name in names:
        if name not in expected and name not in actual:
            continue
        if name not in actual:
            found.append(f"{name}: table is missing")
            continue
        if name not in expected:
            found.append(f"{name}: table is not expected")
            continue
        want, problems = _keyed(terms, name, expected[name], "expected")
        have, read = _keyed(terms, name, actual[name], "read-back")
        found += problems + read
        for key in sorted(want.keys() - have.keys(), key=str):
            found.append(f"{name}[{_show(key)}]: the expected row is missing")
        for key in sorted(have.keys() - want.keys(), key=str):
            found.append(f"{name}[{_show(key)}]: not an expected row")
        for key in sorted(want.keys() & have.keys(), key=str):
            changed = [column for column in terms.column_names(name) if have[key][column] != want[key][column]
                       or isinstance(have[key][column], bool) != isinstance(want[key][column], bool)]
            if changed:
                found.append(f"{name}[{_show(key)}]: differs from the expected row in {', '.join(changed)}")
    return found
''',
    'gwm': r'''"""Woodgrove GWM demo rules: the GwmData table contract, client receipts, the knowledge corpus and the lakehouse.

Standard library only, Python 3.10+. build_fabric_payloads.py embeds this package in the SeedGwm and
VerifyGwm notebooks, so Fabric runs the same tested code that computes client_receipts and checks
the corpus here.
"""

from .contracts import CONTRACT_NAME, TYPES, Contract, format_decimal, insert_only, parse_decimal, pascal_case
from .receipts import amount_due, client_receipts, holder_problems, money_from_outside
from .knowledge import corpus_problems, documents, front_matter
from .lakehouse import check_read_back, derive_tables

__all__ = [
    "CONTRACT_NAME", "TYPES", "Contract", "amount_due", "check_read_back", "client_receipts", "corpus_problems",
    "derive_tables", "documents", "format_decimal", "front_matter", "holder_problems", "insert_only",
    "money_from_outside", "parse_decimal", "pascal_case",
]
''',
}


def _coiq_install():
    package = _coiq_types.ModuleType("gwm")
    package.__path__ = []
    package.__package__ = "gwm"
    _coiq_sys.modules["gwm"] = package
    for name, source in _COIQ_SOURCES.items():
        module = package if name == "gwm" else _coiq_types.ModuleType(name)
        module.__package__ = "gwm"
        _coiq_sys.modules[name] = module
        exec(compile(source, f"<generated {name}>", "exec"), module.__dict__)
        if module is not package:
            setattr(package, name.rsplit(".", 1)[1], module)
    return package


gwm = _coiq_install()
# END GENERATED coiq:workflows

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

import re
from datetime import date
from decimal import Decimal
from uuid import UUID

import notebookutils
from delta.tables import DeltaTable
from pyspark.sql import SparkSession
from pyspark.sql import functions as F

context = notebookutils.runtime.context
workspace_id = str(UUID(context["currentWorkspaceId"]))
workspace_name = context["currentWorkspaceName"]

if not isinstance(workspace_name, str) or not workspace_name:
    raise ValueError("The runtime must identify the current workspace name.")
if not isinstance(lakehouse_name, str) or not lakehouse_name.strip():
    raise ValueError("lakehouse_name must name a lakehouse in the current workspace.")
if type(allow_other_workspaces) is not bool:
    raise ValueError("allow_other_workspaces must be a Boolean, not a string.")
if not workspace_name.endswith(("-dev", "-test")) and not allow_other_workspaces:
    raise ValueError(
        "Demo seeding is restricted to -dev/-test workspaces. For an intentional "
        "exception, explicitly set allow_other_workspaces=True for this run."
    )

lakehouse = notebookutils.lakehouse.get(lakehouse_name, workspace_id)
if str(UUID(lakehouse.workspaceId)) != workspace_id:
    raise ValueError("Refusing to seed a lakehouse outside the current workspace.")

lakehouse_id = str(UUID(lakehouse.id))
lakehouse_path = (
    f"abfss://{workspace_id}@onelake.dfs.fabric.microsoft.com/{lakehouse_id}"
)
spark = SparkSession.builder.getOrCreate()
spark.conf.set("spark.sql.session.timeZone", "UTC")

contract_tables = {table["name"]: table for table in GWM_CONTRACT["tables"]}
tables = gwm.lakehouse.derive_tables(GWM_FIXTURES, GWM_CONTRACT)
if sorted(tables) != sorted(contract_tables):
    raise ValueError("The derived tables differ from the contract's tables.")
documents = gwm.knowledge.documents(GWM_KNOWLEDGE)
paths = [document["files_path"] for document in documents]
if not paths:
    raise ValueError("The reviewed knowledge corpus is empty.")
outside = [
    path for path in paths
    if not re.fullmatch(r"Files/gwm/(?:[A-Za-z0-9._-]+/)+[A-Za-z0-9._-]+\.md", path) or ".." in path.split("/")
]
if outside:
    raise ValueError(f"Refusing knowledge document paths outside Files/gwm: {outside}")
if len(set(paths)) != len(paths):
    raise ValueError("Two knowledge documents share a path.")

SPARK_TYPES = {"string": "STRING", "integer": "BIGINT", "double": "DOUBLE", "boolean": "BOOLEAN", "date": "DATE"}


def spark_type(column):
    if column["type"] == "decimal":
        return f"DECIMAL({int(column['precision'])},{int(column['scale'])})"
    if column["type"] not in SPARK_TYPES:
        raise ValueError(f"No Spark type for {column['name']}: {column['type']!r}")
    return SPARK_TYPES[column["type"]]


def spark_ddl(name):
    return ", ".join(f"{column['name']} {spark_type(column)}" for column in contract_tables[name]["columns"])


def key_columns(name):
    key = contract_tables[name]["key"]
    return [key] if isinstance(key, str) else list(key)


def spark_rows(name, rows):
    """Rows as tuples in contract column order, with ISO dates as dates and decimal strings as Decimals."""
    converted = []
    for row in rows:
        values = []
        for column in contract_tables[name]["columns"]:
            value = row.get(column["name"])
            if value is not None and column["type"] == "date":
                value = date.fromisoformat(value)
            elif value is not None and column["type"] == "decimal":
                value = Decimal(value)
            values.append(value)
        converted.append(tuple(values))
    return converted

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

def table_path(name):
    return f"{lakehouse_path}/Tables/dbo/{name}"


def seed_table(name, rows):
    source = spark.createDataFrame(spark_rows(name, rows), schema=spark_ddl(name))
    path = table_path(name)
    if notebookutils.fs.exists(path):
        if not DeltaTable.isDeltaTable(spark, path):
            raise ValueError(f"Refusing to replace a non-Delta path: {path}")
        target = DeltaTable.forPath(spark, path)
        if target.toDF().schema.simpleString() != source.schema.simpleString():
            raise ValueError(f"Existing schema differs from the contract: {name}")
        if rows:
            condition = " AND ".join(f"target.{column} = source.{column}" for column in key_columns(name))
            (
                target.alias("target")
                .merge(source.alias("source"), condition)
                .whenNotMatchedInsertAll()
                .execute()
            )
        print(f"{name}: inserted missing keys; retained all existing rows.")
    else:
        source.write.format("delta").mode("errorifexists").save(path)
        print(f"{name}: created with {len(rows)} row(s).")


for name in contract_tables:
    seed_table(name, tables[name])

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

def publish(path, text):
    target = f"{lakehouse_path}/{path}"
    if notebookutils.fs.exists(target):
        if notebookutils.fs.head(target, 4 * 1024 * 1024) != text:
            raise ValueError(f"{path} exists with other content; knowledge documents are never overwritten.")
        return False
    directory = target.rsplit("/", 1)[0]
    if not notebookutils.fs.mkdirs(directory):
        raise RuntimeError(f"Could not create {directory}")
    if not notebookutils.fs.put(target, text, False):
        raise RuntimeError(f"Could not write {path}")
    return True


written = [document["files_path"] for document in documents if publish(document["files_path"], document["text"])]
print(f"Wrote {len(written)} new document(s); {len(documents) - len(written)} already present and unchanged.")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

def read_table(name):
    """A stored table's rows in the derived tables' form, or None when the table doesn't exist."""
    path = f"{lakehouse_path}/Tables/dbo/{name}"
    if not notebookutils.fs.exists(path):
        return None
    schema = spark.createDataFrame([], spark_ddl(name)).schema.simpleString()
    frame = spark.read.format("delta").load(path)
    if frame.schema.simpleString() != schema:
        raise ValueError(f"{name} does not have the contract schema.")
    columns = contract_tables[name]["columns"]
    selected = [
        (F.date_format(F.col(column["name"]), "yyyy-MM-dd") if column["type"] == "date" else F.col(column["name"]))
        .alias(column["name"])
        for column in columns
    ]
    rows = []
    for record in frame.select(*selected).collect():
        row = record.asDict()
        for column in columns:
            if column["type"] == "decimal" and row[column["name"]] is not None:
                row[column["name"]] = f"{row[column['name']]:.{int(column['scale'])}f}"
        rows.append(row)
    return rows


def file_problems(documents):
    """Knowledge documents missing from, or different in, the lakehouse Files area."""
    found = []
    for document in documents:
        path = document["files_path"]
        target = f"{lakehouse_path}/{path}"
        if not notebookutils.fs.exists(target):
            found.append(f"{path}: not written")
        elif notebookutils.fs.head(target, 4 * 1024 * 1024) != document["text"]:
            found.append(f"{path}: differs from the reviewed document")
    return found


stored = {name: rows for name in contract_tables if (rows := read_table(name)) is not None}
problems = gwm.lakehouse.check_read_back(GWM_CONTRACT, tables, stored) + file_problems(documents)
if problems:
    raise AssertionError(f"{len(problems)} problem(s) after seeding:\n" + "\n".join(problems[:40]))

print({name: len(rows) for name, rows in stored.items()})
print(
    f"Seeded and verified in {workspace_name}: {len(stored)} tables and {len(documents)} knowledge "
    f"document(s); lakehouse GUID: {lakehouse_id}"
)
print("SQL metadata refresh and ontology binding are separate steps (BindGwm).")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
