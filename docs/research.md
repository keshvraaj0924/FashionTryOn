# Reference study for the shopper session

## What changes during a switch?

Decart documents one camera input, a transformed WebRTC output and replacement of the complete prompt and garment reference during a connection. [Lucy example](https://platform.decart.ai/models/lucy-vton)

**Design decision.** Keep the camera alive across selections. Send a whole selection identified by session, revision and authorized garment ID. A response can update the display only while both session and revision match. A failed selection should leave the camera usable. Local preview and simulator completion are distinct events. Neither measures live inference latency.

## Which responsibilities can be separated?

**Observed in the shipped SDK.** The factory in `dist/create-client.js` lines 81–103 constructs separate realtime, queue and token clients. In `dist/realtime/stream-session.js` lines 249–279 and 428, attempt identity and disposal checks reject outdated connection work. These checks concern connection attempts. Whether the server rejects obsolete garment selections remains unknown.

**Design decision.** Treat delayed camera permission like an asynchronous connection. If permission arrives after reset, stop the returned tracks. Separate the future photo job interface (submit, inspect, cancel) from a live adapter (open, update, close). Keep provider credentials outside the shopper bundle. The simulator requires no provider or media upload.

## How should a kiosk differ?

Decart describes a portrait digital mirror with phone controls and a separate presence-triggered kiosk example. [Example applications](https://github.com/DecartAI/tryon-examples)

Lightchain presents apparel imagery for marketing. Its public product page does not establish the processing location, stream protocol, model or performance of the kiosk in the starter. The referenced recording was unavailable for independent inspection. [Lightchain product page](https://lightchainai.com/global/solutions/aiVirtualTryOn)

**Design decision.** Favor portrait touch controls, explicit camera consent and idle reset. Phone pairing and presence detection would require separate privacy and device authorization reviews. Neither is a prerequisite for the initial workflow.

## Evidence ledger

- Target [@decartai/sdk 0.3.0](https://www.npmjs.com/package/@decartai/sdk/v/0.3.0), obtained with `npm pack @decartai/sdk@0.3.0 --ignore-scripts`. Tarball SHA-256 `85022c631bdf62ce19c277c104f46586d0898488b890959aa283cb2443578c06`.
- REA directory analysis `ev_205a5ab8d07858e69ac20e0934c7d220adcf732b9622873a6f696bdb9a75da49`. Extracted root SHA-256 `1be70e709c997336780d3cb7cb6282b0b6a927384a8f82b2633974b83e41e77c`. REA reported 73 parsed JS files and zero parse failures. Graph coverage was partial. Dynamic relationships and third-party dependency behavior remain unresolved.
- REA module references `ev_abb96afbb07125546eb8176a2e80a9e62178f260c749df6226c056c2f691c40e`, corroborated by reading the packaged files above. Evidence IDs refer to the analysis session. Reproduce from the pinned tarball using REA analyze_javascript_application on the extracted package directory with summary detail.
- Confidence is high for the static branches and declared interfaces. Vendor demos and SDK code were never run. No private architecture, self-hosting rights, garment quality, tenancy model, retention guarantee or latency benchmark can be inferred from this review.
