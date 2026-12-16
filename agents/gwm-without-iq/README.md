# GWM assistant – without IQ

The baseline variant of the [Woodgrove GWM assistant](../README.md): runner key `without_iq`, agent
`<project>-gwm-without-iq`. It answers the guide's *without IQ* stages: Challenges 1, 2, 3, 4
step 1 and 5.

It has no `tools/` and needs no connection or consent, and it shares `agent.json` and
`instructions.md` byte for byte with the IQ variants. It sees only what the app sends: the case
records and the `Files uploaded to this agent` block, the June copy of the Client documents guide
v3.2. It answers as the guide's baseline does, from "general knowledge, plus whatever files someone
uploaded". See the [agents README](../README.md#the-without-iq-variant).
