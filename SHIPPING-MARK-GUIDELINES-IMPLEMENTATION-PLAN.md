# Shipping Mark Guidelines — As-Built Implementation Plan

## Objective

Add a standalone **Shipping Mark Guidelines** tool to the Matalan Tools portal. Users choose the carton type and printing method, preview the approved PDF, zoom the preview, and export the supplied PDF or Adobe Illustrator source.

The feature is currently intended for localhost use.

## Final workflow

### Standard (Singles)

1. Select **Standard (Singles)**.
2. Select carton code A1–D3 from a three-column grid showing dimensions.
3. Select **Full Printing** or **Partial Printing**.
4. Preview the PDF.
5. Export PDF and, when supplied, AI from the floating preview toolbar.

### Custom (Ratio)

1. Select **Custom (Ratio)**.
2. Go directly to **Printing** because the supplied Ratio files are generic.
3. Select **Full Printing** or **Partial Printing**.
4. Preview and export the relevant files.

Pack & Path is intentionally excluded because it does not change the shipping-mark files or carton dimensions.

## Business mapping

Technical source names remain internal and are not shown in the interface.

| User choice | Standard source | Custom/Ratio source |
| --- | --- | --- |
| Full Printing — Above MOQ | Code-specific R1 file | Generic R3 file |
| Partial Printing — Below MOQ | Code-specific Label file | Generic Label R1 file |

AI files are download-only and are never previewed.

## Asset inventory

| Library | PDF | AI | Total |
| --- | ---: | ---: | ---: |
| Standard (Singles) | 24 | 21 | 45 |
| Custom (Ratio) | 2 | 2 | 4 |
| **Total** | **26** | **23** | **49** |

Standard carton dimensions:

| Code | Dimensions (mm) |
| --- | --- |
| A1 | 495 × 285 × 375 |
| A2 | 495 × 285 × 310 |
| A3 | 495 × 285 × 260 |
| B1 | 595 × 285 × 375 |
| B2 | 595 × 285 × 310 |
| B3 | 595 × 285 × 260 |
| C1 | 595 × 325 × 375 |
| C2 | 595 × 325 × 310 |
| C3 | 595 × 325 × 260 |
| D1 | 595 × 380 × 375 |
| D2 | 595 × 380 × 310 |
| D3 | 595 × 380 × 260 |

Missing AI sources:

- A1 Full Printing
- A1 Partial Printing
- D3 Full Printing

When AI is unavailable, Export AI is omitted completely.

## UI design

- The portal homepage uses three tool cards on wide desktop, with Shipping Mark Guidelines to the right of Label Generator.
- The standalone page reuses the project’s PAC-D/Matalan header and operational colour system.
- The left heading is a deep-navy panel with white Manrope text and a crimson edge.
- The page heading is **Shipping Mark Guidelines**.
- Step numbering is dynamic:
  - Ratio: Carton Type 01, Printing 02
  - Singles: Carton Type 01, Carton Code 02, Printing 03
- The right preview has one floating toolbar containing:
  - Print Preview status
  - Zoom out, percentage, and zoom in
  - Separate Export AI and Export PDF buttons
- Selecting a Printing method scrolls the page and preview back to the top.
- Minimal selection and reveal transitions respect `prefers-reduced-motion`.

## Repository structure

```text
src/
  App.jsx
  styles.css
public/
  shipping-mark-guidelines/
    index.html
    README.md
    css/style.css
    js/catalogue.js
    js/script.js
    assets/
      standard-singles/
      custom-ratio/
    vendor/
      LICENSE
      pdf.min.mjs
      pdf.worker.min.mjs
scripts/
  smoke-shipping-guidelines.mjs
SHIPPING-MARK-GUIDELINES-IMPLEMENTATION-LOG.md
```

The PDF renderer is vendored locally, so the preview has no runtime CDN dependency.

## Verification requirements

- `npm run build` succeeds.
- All 49 copied assets match their source SHA-256 hashes.
- All catalogue paths resolve.
- Standard displays a three-column A1–D3 grid with dimensions.
- Ratio hides Carton Code and enables Printing as step 02.
- Standard enables Printing as step 03 after carton selection.
- Full and Partial choices load the correct PDF.
- Zoom works from 50% to 200%.
- Export PDF downloads the previewed file.
- Export AI appears only when the AI source exists.
- Printing selection scrolls to the page top.
- Desktop and responsive layouts remain usable and keyboard accessible.

## Local verification

```powershell
npm install
npm run dev
```

Open `http://localhost:5173/shipping-mark-guidelines/`.

With the local server running, execute:

```powershell
node scripts/smoke-shipping-guidelines.mjs
```
