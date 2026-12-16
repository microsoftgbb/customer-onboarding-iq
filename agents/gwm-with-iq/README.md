# GWM assistant – with IQ

The full variant of the [Woodgrove GWM assistant](../README.md): runner key `with_iq`, agent
`<project>-gwm-with-iq`. It answers the guide's *with IQ* stages: Challenges 1, 2, 3 (before and
after the country guides are attached), 4 step 3 and 5.

| Tool | Definition | Connection and identity |
| --- | --- | --- |
| Fabric IQ client map | [`tools/FabricIQOntology.json`](tools/FabricIQOntology.json): one `ClientReceipt` question on `GwmClientMap`, `ask_ontology` only | `fabric-gwm`, as the signed-in user |
| Foundry IQ knowledge | [`tools/FoundryIQKnowledge.json`](tools/FoundryIQKnowledge.json): `gwm-knowledge`, `knowledge_base_retrieve` only | `knowledge-base`, as the project |
| Web IQ public context | [`tools/WebIQPublicContext.json`](tools/WebIQPublicContext.json): the public-context knowledge base, `knowledge_base_retrieve` only | `public-context`, as the project |
| Work IQ mail | [`tools/WorkIQMail.json`](tools/WorkIQMail.json): one search of the user's messages by the client's full name on Work IQ's MCP server, `fetch` only | `work-iq`, as the signed-in user |

Every tool is read-only, without approval steps, and `agent.json` and `instructions.md` are
byte-identical to the other variants'. Each user consents once to Fabric IQ and once to Work IQ
mail acting as them ([Work IQ](../../docs/getting-started.md#work-iq)). See the [agents README](../README.md) for the instructions, the reply format and how the
runner deploys and checks it.
