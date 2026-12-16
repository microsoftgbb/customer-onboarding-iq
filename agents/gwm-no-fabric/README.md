# GWM assistant – no Fabric IQ

The middle variant of the [Woodgrove GWM assistant](../README.md): runner key `no_fabric`, agent
`<project>-gwm-no-fabric`. It answers Challenge 4 step 2 only: with the Evidence guide and the
signed agreement it finds the CHF 31.2m due, but without the client map it sees only the personal
account, so CHF 6.2m looks missing.

| Tool | Definition | Connection and identity |
| --- | --- | --- |
| Foundry IQ knowledge | [`tools/FoundryIQKnowledge.json`](tools/FoundryIQKnowledge.json): `gwm-knowledge`, `knowledge_base_retrieve` only | `knowledge-base`, as the project |
| Web IQ public context | [`tools/WebIQPublicContext.json`](tools/WebIQPublicContext.json): the public-context knowledge base, `knowledge_base_retrieve` only | `public-context`, as the project |
| Work IQ mail | [`tools/WorkIQMail.json`](tools/WorkIQMail.json): one search of the user's messages by the client's full name on Work IQ's MCP server, `fetch` only | `work-iq`, as the signed-in user |

The three tools are byte-identical to the *with IQ* variant's, and `agent.json` and
`instructions.md` to every variant's. Every tool is read-only, without approval steps. See the
[agents README](../README.md).
