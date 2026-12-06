# Third-party notices (new-app)

| Component | Where | Licence | Notes |
|---|---|---|---|
| JASSUB 2.5.23 (libass 0.17.5, FriBidi 1.0.16, HarfBuzz, FreeType, Brotli, zlib) | `public/jassub/2.5.23/` | MIT; **FriBidi LGPL-2.1-or-later**; libass ISC; FreeType FTL; others MIT/Zlib/BSL | The editor preview's subtitle renderer. The WASM files are the **unmodified** npm artefacts, served as separate replaceable files; full notices in `public/jassub/2.5.23/NOTICES.txt` (served at `/jassub/2.5.23/NOTICES.txt`) with the LGPL text alongside. Do not patch the WASM; to upgrade, replace the whole directory (new version path). |
| abslink 1.3.1 | bundled in `public/jassub/2.5.23/*.js` | Apache-2.0 | |
| Clip render fonts | `public/fonts/clip/` | SIL OFL 1.1 / Apache-2.0 / DejaVu | Byte-identical to the worker's fonts; see the README there. |
| Atomic CRM (marmelab) | data model reference for `components/agent-lab/crm/` and the CRM service | MIT | Contacts/companies/deals/tasks/notes structure informed by Atomic CRM (https://github.com/marmelab/atomic-crm, MIT, © marmelab). No source copied; credited as a reference. |
| React Flow (@xyflow/react 13) | `components/agent-lab/automations/graph.tsx` (the automation flow canvas) | MIT | © webkid GmbH (https://github.com/xyflow/xyflow). Used unmodified from npm. Attribution badge hidden; credit kept here. |
| dagre (@dagrejs/dagre) | `components/agent-lab/automations/graph.tsx` (automatic top-to-bottom layout) | MIT | © Chris Pettitt (https://github.com/dagrejs/dagre). Used unmodified from npm. |
| Automation builders (Zapier, Make, n8n, GoHighLevel, Klaviyo, Attentive, Postscript, SimpleTexting, Textedly and others) | functionality study only, in `platform-specs/automations/SPEC.md` | n/a | Competitors were studied for what the builder can do. No code, copy or assets were taken. |
| typst 0.11 (typst, typst-pdf crates) | PDF generation in transovo-billing (server, not this repo) | Apache-2.0 | typst.dev / github.com/typst/typst. Used to render estimate and invoice PDFs that match the web document. |
| Geist font | typst PDFs (server) and the web app | SIL OFL 1.1 | vercel/geist-font. Embedded in invoice/estimate PDFs. |
| DM Sans, Fraunces, IBM Plex Sans, IBM Plex Sans Condensed, IBM Plex Serif, DM Serif Display | Document template gallery (web via next/font/google, PDFs and email on the server) | SIL OFL 1.1 | Google Fonts (Colophon Foundry and Indian Type Foundry, Undercase Type, IBM, Colophon). Static instances are embedded in estimate, invoice and receipt PDFs. |
| qrcode 0.14 (Rust crate) | QR codes for payment links in transovo-pay (server, not this repo) | MIT OR Apache-2.0 | github.com/kennytm/qrcode-rust. Used unmodified to draw the QR on a payment request. |
| Payment tools (Stripe, Square, Clover, PayPal and Venmo Business, Jobber Payments) | functionality study only, in `platform-specs/payments/SPEC.md` | n/a | Studied for payment list and detail, refunds and disputes, payouts, saved cards, payment links and text-to-pay. No code, copy or assets were taken. |
