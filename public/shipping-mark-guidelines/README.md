# Shipping Mark Guidelines

Standalone localhost tool for selecting, previewing, and downloading approved Matalan shipping-mark artwork.

## Run locally

From the repository root:

```powershell
npm install
npm run dev
```

Open `http://localhost:5173/` and select **Shipping Mark Guidelines**, or visit `http://localhost:5173/shipping-mark-guidelines/` directly.

This implementation is intentionally scoped to localhost. No production deployment configuration has been changed.

## Workflow

1. Select **Standard (Singles)** or **Custom (Ratio)**.
2. For Standard (Singles), select carton code A1–D3; dimensions are displayed beside every code. Custom (Ratio) skips this step because its files are generic.
3. Select Printing:
   - **Full Printing** — above MOQ
   - **Partial Printing** — below MOQ
4. Preview the PDF, change zoom, or export the available PDF and AI files from the same floating toolbar.

## Artwork mapping

- Standard Full Printing uses the code-specific `R1` file.
- Standard Partial Print uses the code-specific `Label` file.
- Custom/Ratio Full Printing uses the generic `MARKING_R3` file.
- Custom/Ratio Partial Print uses the generic `MARKING_LABEL_R1` file.
- Custom/Ratio goes directly from carton type to Printing and uses its generic files.

## Missing AI sources

The following source files were not supplied:

- A1 Full Printing / R1 AI
- A1 Partial Print / Label AI
- D3 Full Printing / R1 AI

For those selections, Export AI is not rendered. No disabled or unavailable placeholder is shown.

## Technical structure

```text
shipping-mark-guidelines/
  index.html
  css/style.css
  js/catalogue.js
  js/script.js
  assets/standard-singles/
  assets/custom-ratio/
  vendor/pdf.min.js
  vendor/pdf.worker.min.js
  vendor/LICENSE
```

PDFs are rendered locally with the vendored `pdfjs-dist` browser modules. The modules use `.js` filenames for compatibility with static servers that do not register the `.mjs` MIME type. AI files are download-only and are never sent to the preview renderer.
The vendored renderer's Apache 2.0 license is included at `vendor/LICENSE`.

## Maintenance

- Keep display names and paths in `js/catalogue.js`; do not derive business meaning from raw filenames in the browser.
- When replacing artwork, preserve the normalized public filename or update its catalogue path.
- Keep PDF and worker versions matched when updating `pdfjs-dist`.
- Validate the localhost route, zoom controls, PDF export, and all available AI downloads after asset changes.

With the local Vite server running, the Windows/Edge smoke test can be run with:

```powershell
node scripts/smoke-shipping-guidelines.mjs
```
