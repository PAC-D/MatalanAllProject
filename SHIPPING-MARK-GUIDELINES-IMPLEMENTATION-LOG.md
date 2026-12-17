# Shipping Mark Guidelines — Implementation Log

## 2026-12-17

### Scope confirmed

- Localhost-only implementation.
- Added as a standalone tool using the existing Matalan/PAC-D operational design language.
- Workflow fixed as Pack & Path → carton library → carton code → printing route → preview/download.
- Pack & Path retained as user-chosen guidance and kept independent from carton dimensions.
- Confirmed Pack Type meanings: B = Ratio, BS = Boxed Singles, BS UH = Boxed Singles Up & Hanging.
- Confirmed Standard R1 = Full Printing above MOQ.
- Confirmed Standard Label = Partial Print below MOQ.
- Confirmed Custom/Ratio R3 = Full Printing and Label R1 = Partial Print.
- Missing AI controls must be omitted entirely.

### Assets

- Audited 49 supplied files: 26 PDFs and 23 AI files.
- Copied assets into normalized local directories without artwork modification.
- Standard: 24 PDFs and 21 AI files.
- Custom/Ratio: 2 PDFs and 2 AI files.
- Recorded missing sources: A1 R1 AI, A1 Label AI, and D3 R1 AI.

### Application changes

- Added the Shipping Mark Guidelines card to the Matalan Tools homepage.
- Changed the wide portal grid to three columns with responsive two- and one-column layouts.
- Added the clean localhost route `/shipping-mark-guidelines/`.
- Added the standalone page, scoped stylesheet, reviewed catalogue, and interaction controller.
- Added progressive Pack & Path, library, carton-code, and printing-route controls.
- Added a right-side canvas PDF preview with the project’s floating Print Preview toolbar pattern.
- Added 50%–200% zoom controls, current percentage, and Export PDF.
- Added conditional Adobe Illustrator downloads; AI files are never previewed.
- Sourced and vendored matching `pdfjs-dist` browser/worker modules to avoid runtime CDN use; the redundant npm runtime dependency was removed before commit.
- Renamed the vendored PDF modules from `.mjs` to `.js` and changed PDF.js to a lazy import so production static servers with incomplete `.mjs` MIME configuration cannot prevent the selection UI from initializing.
- Added initial `hidden` states for dependent Carton Code and Printing sections so the raw HTML remains orderly before JavaScript initialization.

### Documentation

- Finalized `SHIPPING-MARK-GUIDELINES-IMPLEMENTATION-PLAN.md`.
- Added feature documentation at `public/shipping-mark-guidelines/README.md`.
- Added this implementation log.

### Verification status

- Asset counts verified: 49 total, comprising 26 PDFs and 23 AI files.
- SHA-256 verification passed for all 49 source-to-copy pairs with zero mismatches.
- `npm run build` passed with Vite 8.3.7; the built output contains the standalone page, both local PDF renderer modules, 26 PDFs, and 23 AI files.
- Added `scripts/smoke-shipping-guidelines.mjs` for a maintained Windows/Edge localhost workflow check.
- Headless Edge smoke test passed for:
  - Standard A2 Full Printing → R1 PDF, AI visible;
  - zoom control → 110%;
  - Standard A1 Full Printing → missing AI action hidden;
  - Custom/Ratio C2 Partial Print → generic Label R1 PDF, AI visible.
- Desktop visual check passed at 1600 × 1000 for both the three-card portal layout and populated artwork preview.

### UI simplification revision

- Removed Pack & Path because it did not change the available shipping marks.
- Simplified the workflow to Carton Type → Carton Code for Singles → Printing → Preview.
- Custom (Ratio) now skips Carton Code and goes directly to Printing.
- Changed the carton-code layout to three columns, keeping dimensions visible.
- Renamed Printing Route to Printing.
- Changed the choices to Full Printing and Partial Printing; technical Label/R1/R3 names are hidden from the UI.
- Removed the introductory kicker/copy, selection footer, and selected-document header.
- Changed the empty state to “Your shipping mark will appear here.”
- Moved Export PDF and conditional Export AI into the same floating preview toolbar.
- Replaced the feature-specific/local-development header with the same PAC-D, Matalan, and Admin top bar used on the landing page.
- Revised Edge smoke test passed: Standard renders a three-column carton grid, Ratio hides Carton Code and goes directly to Printing, Partial Printing uses the correct PDF, zoom reaches 110%, and missing AI actions remain hidden.
- Revised production build passed with Vite 8.3.7.

### Interaction refinement

- Renamed the page heading to Shipping Mark Guidelines.
- Made Printing numbering dynamic: 02 when Carton Code is absent, 03 when Standard (Singles) reveals Carton Code, and back to 02 for Custom (Ratio).
- Redesigned Export AI and Export PDF as separate, spaced controls within the same floating toolbar.
- Added smooth page-top scrolling after a Printing selection and reset the PDF viewport scroll position.
- Added restrained step, selection, toolbar, and preview reveal transitions with reduced-motion support.
- Edge smoke test passed for dynamic numbering, separated export actions, automatic top scrolling, zoom, PDF rendering, Ratio flow, and missing-AI hiding.
- Restyled the left page heading as a full-width deep-navy panel with white Manrope type and a crimson edge to match the standalone Label Generator theme without restoring removed helper copy.
- Removed the crimson underline from the navy heading panel; the left crimson edge remains as the only accent.
- Removed the Admin action from the tool header while retaining the Matalan logo's original 112px desktop / 88px mobile sizing and symmetrical header padding.
