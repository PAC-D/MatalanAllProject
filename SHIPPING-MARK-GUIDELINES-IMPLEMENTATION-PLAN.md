# Shipping Mark Guidelines — Execution Plan

## 1. Objective

Add a third tool card, **Shipping Mark Guidelines**, to the main Matalan Tools page and create a new, same-brand workspace where a user can:

1. choose **Standard (Singles)** or **Custom (Ratio)**;
2. browse the artwork available for that carton type;
3. select an item and view its PDF in the page;
4. download the available PDF or Adobe Illustrator (`.ai`) source from icons beside the item.

The home-page card must open the workspace in a new browser tab, matching the existing Price Calculator and Label Generator behaviour.

This document is the implementation plan only. No application code or source artwork has been changed or copied yet.

## 2. Repository findings

### Current application structure

- The portal is a Vite/React application.
- The main tool cards are data-driven in `src/App.jsx`.
- Both existing cards use `target="_blank"` and `rel="noreferrer"`.
- Portal styling is in the **Operations portal** section of `src/styles.css`.
- The current desktop tool grid has two columns and collapses to one column below `980px`.
- Static applications and files under `public/` are copied into the production `dist/` build.
- Clean development routes such as `/label-generator/` are redirected by `src/App.jsx` to the static entry file.
- Hosting is static (`dist/`), so this feature should not require a database or API.

### Supplied source folders inspected

| Carton type | Source folder | PDF | AI | Total |
| --- | --- | ---: | ---: | ---: |
| Standard (Singles) | `C:\Users\TohaSiddique\Downloads\Standard(Singles)\Standard(Singles)` | 24 | 21 | 45 |
| Custom (Ratio) | `C:\Users\TohaSiddique\Downloads\Custom(Ratio)\Custom(Ratio)` | 2 | 2 | 4 |
| **Total** |  | **26** | **23** | **49** |

Total source size is approximately **15.9 MiB**.

### Standard (Singles) catalogue

There are 12 carton codes. Each has two visibly different artwork templates: **Label** and **R1**.

| Code | Dimensions (mm) | Label | R1 | Missing source format |
| --- | --- | --- | --- | --- |
| A1 | 495 × 285 × 375 | PDF | PDF | Label AI; R1 AI |
| A2 | 495 × 285 × 310 | PDF + AI | PDF + AI | — |
| A3 | 495 × 285 × 260 | PDF + AI | PDF + AI | — |
| B1 | 595 × 285 × 375 | PDF + AI | PDF + AI | — |
| B2 | 595 × 285 × 310 | PDF + AI | PDF + AI | — |
| B3 | 595 × 285 × 260 | PDF + AI | PDF + AI | — |
| C1 | 595 × 325 × 375 | PDF + AI | PDF + AI | — |
| C2 | 595 × 325 × 310 | PDF + AI | PDF + AI | — |
| C3 | 595 × 325 × 260 | PDF + AI | PDF + AI | — |
| D1 | 595 × 380 × 375 | PDF + AI | PDF + AI | — |
| D2 | 595 × 380 × 310 | PDF + AI | PDF + AI | — |
| D3 | 595 × 380 × 260 | PDF + AI | PDF | R1 AI |

The filename capitalisation and dimension separators are inconsistent (`X`, `x`, and missing spaces). The UI must use normalized display data rather than deriving labels at runtime from raw filenames.

### Custom (Ratio) catalogue

This folder contains two artwork variants:

| Artwork | Revision | Formats |
| --- | --- | --- |
| Carton marking label | R1 | PDF + AI |
| Carton marking | R3 | PDF + AI |

## 3. Treatment of “Label” and “R1”

**Corrected finding:** irrespective of what `R1` originally meant in the artwork-production naming convention, the supplied **Label** and **R1** files contain visibly different content and must be treated as two distinct user-selectable templates.

Visual differences confirmed from the supplied examples:

- one template contains a compact marking area with **Number of Packs** and **Carton Dimensions**;
- the other contains the full label data block, including PO Number, Style Ref, Supplier/Factory Name, Line Code, Pack ID, Box Quantity, Product Description, Shipping Weight, Colour, and Size;
- both retain common carton artwork such as the dieline, handling symbol, carton layout pattern, supplier name, and carton code;
- these content differences are operationally meaningful, not merely filename or metadata differences.

Required user-facing terminology for Standard (Singles):

- **Label**
- **R1**

Do not rename `R1` to **Carton Marking**, hide it as revision metadata, or merge it with Label. The catalogue and UI must preserve it as an independent artwork choice.

For Custom (Ratio), preserve the two source variants separately as **Label R1** and **R3** unless the content owner supplies preferred display names. This avoids making another semantic assumption from filenames alone.

## 4. Proposed experience

### Main page

- Add **Shipping Mark Guidelines** immediately after **Label Generator** in the `tools` data.
- Use the same card component, dimensions, typography, colour, hover/focus treatment, and **Open** label.
- Give it a simple carton/guideline line icon using the existing inline-SVG approach.
- Link it to `/shipping-mark-guidelines/`.
- Preserve `target="_blank"` and `rel="noreferrer"`.
- Change the desktop tool grid to three equal columns so the new card sits to the right of Label Generator.
- Collapse to one column at the existing tablet breakpoint; introduce a two-column intermediate layout only if visual testing shows three cards become cramped before `980px`.

### Shipping Mark Guidelines workspace

Use the established Matalan/PAC-D operational visual language from `DESIGN-README.md`: off-white work surface, deep navy structure, crimson selected/action states, square geometry, fine borders, Manrope headings, and DM Sans body text.

Desktop layout:

1. **Header** — PAC-D home link, Matalan logo, page title/context.
2. **Workspace controls** — segmented carton-type selector for Standard (Singles) and Custom (Ratio).
3. **Artwork list** — scrollable list on the left of the document area.
4. **PDF preview** — large preview panel on the right.

Each Standard carton row/card will show:

- carton code, such as `A2`;
- normalized dimensions, such as `495 × 285 × 310 mm`;
- two clearly named artwork entries: **Label** and **R1**;
- PDF and AI download icons only when that format exists.

Each Custom/Ratio row will show:

- **Label R1**;
- **R3**;
- PDF and AI download icons.

Interaction rules:

- Default carton type: **Standard (Singles)**.
- Default preview: the first available Standard label PDF (A1 Label).
- Selecting an artwork entry updates the PDF preview without navigating away.
- Clicking a download icon must not also change the selected item unintentionally; icon actions get their own accessible labels and stopped event propagation where necessary.
- PDF download opens/downloads the exact supplied PDF; AI download supplies the editable source.
- Missing AI assets show no active AI control. A disabled control with explanatory text may be used if consistency testing shows absence is otherwise confusing.
- The selected row is communicated through text/state and an icon or border, not colour alone.
- On narrow screens, controls and list stack above the preview; the preview retains a useful minimum height and does not cause page-level horizontal scrolling.
- If the browser cannot embed PDFs, show a fallback link to open/download the selected PDF.

## 5. Data and asset design

### Static asset location

Copy the approved files into:

```text
public/
  shipping-mark-guidelines/
    assets/
      standard-singles/
      custom-ratio/
```

Use web-safe, consistent physical filenames (lowercase, hyphen-separated, no spaces, `&`, or parentheses). Keep the original filename in the catalogue metadata and use the anchor `download` attribute so downloads can retain a meaningful supplied filename where required.

### Explicit catalogue

Create a hand-reviewed catalogue module rather than parsing directory names in the browser. Proposed model:

```js
{
  cartonType: 'standard',
  code: 'A2',
  dimensions: { length: 495, width: 285, height: 310, unit: 'mm' },
  artworks: [
    { type: 'label', label: 'Label', pdf: '...', ai: '...' },
    { type: 'r1', label: 'R1', pdf: '...', ai: '...' }
  ]
}
```

This provides a single source of truth for display names, ordering, distinct template identifiers, preview URLs, downloads, and missing formats. It also avoids brittle filename parsing and safely handles the inconsistent source naming.

### Asset integrity step

During implementation:

1. generate SHA-256 hashes for the 49 source files;
2. copy/rename them into the application;
3. verify the copied files have matching hashes;
4. validate every catalogue path exists;
5. ensure the build contains all 49 assets.

## 6. Planned code changes

### `src/App.jsx`

- Add the Shipping Mark Guidelines tool definition.
- Add its inline SVG icon case.
- Add `/shipping-mark-guidelines` to the clean-route development redirect logic.
- Render the new workspace component for `/shipping-mark-guidelines/index.html` if the feature is implemented inside the React entry point, or allow the dedicated static entry point to load independently.

### Feature files

```text
public/
  shipping-mark-guidelines/
    index.html
    css/
      style.css
    js/
      catalogue.js
      script.js
    assets/
      standard-singles/...
      custom-ratio/...
```

Implementation choice: make this a self-contained static tool under `public/`, following the existing Label Generator and Price Calculator deployment pattern. The interaction state is small enough for a focused vanilla JavaScript module, and the physical `index.html` ensures `/shipping-mark-guidelines/` works on the current static host without depending on SPA fallback rules. `catalogue.js` will hold the reviewed data model; `script.js` will render the list and manage selection, preview, and fallback state.

### `src/styles.css` and feature stylesheet

- Update the portal grid for three desktop cards in `src/styles.css`.
- Add workspace styles scoped to the standalone page in `public/shipping-mark-guidelines/css/style.css`, using existing design tokens.
- Add desktop, tablet, and mobile layouts.
- Add hover, selected, focus-visible, empty/fallback, and unavailable-format states.
- Honour the existing `prefers-reduced-motion` rule.

### Static assets

- Add all 49 supplied source files under `public/shipping-mark-guidelines/assets/` with normalized web filenames.
- Do not modify or recompress the artwork.

## 7. Accessibility and browser behaviour

- Use real buttons for carton-type and artwork selection controls.
- Expose selector state through `aria-pressed`, tabs semantics, or an equivalent correct pattern.
- Give every icon-only download action a format- and artwork-specific accessible name, for example `Download A2 Label as Adobe Illustrator file`.
- Give the embedded PDF a changing, descriptive `title`.
- Keep a visible keyboard focus indicator on every interactive control.
- Ensure logical keyboard order: carton type → artwork list → downloads → preview fallback.
- Use native links with `download` for same-origin files.
- Label AI downloads as **Adobe Illustrator (AI)** in tooltips or supporting text; do not rely on the extension alone.
- Test Chrome and Edge PDF embedding. The application must still offer direct PDF access if browser policy disables the embedded viewer.

## 8. Implementation sequence

1. Record Label and R1 as distinct Standard artwork variants; obtain preferred long-form names only if the content owner wants labels more descriptive than the source names.
2. Copy and normalize the supplied assets; record hashes and original-to-web filename mapping.
3. Build and validate the explicit artwork catalogue, including missing-format values.
4. Add the third home-page card and responsive three-card layout.
5. Add the Shipping Mark Guidelines route/entry point.
6. Build the branded page shell and carton-type selector.
7. Build the data-driven artwork list and selection state.
8. Add PDF embedding with fallback behaviour.
9. Add independent PDF/AI download actions.
10. Complete keyboard, screen-reader, responsive, and browser checks.
11. Run the production build and validate the built static paths and every file download.

## 9. Verification checklist

### Automated/static checks

- `npm run build` completes without errors.
- The generated `dist/` includes the workspace entry and all 49 assets.
- A catalogue validation script/test reports no missing PDF paths.
- It reports exactly the three expected missing AI files, not accidental missing paths.
- All catalogue item identifiers are unique.
- All source-to-public copy hashes match.

### Functional checks

- Main-page Shipping Mark Guidelines card is to the right of Label Generator on desktop.
- The card opens the correct page in a new tab.
- Standard (Singles) shows 12 carton codes in A1–D3 order.
- Each Standard carton exposes separate Label and R1 artwork.
- Custom (Ratio) shows its two supplied artwork variants.
- Selecting every PDF changes the preview to the correct document.
- Every visible PDF and AI download returns a non-empty file with the intended filename.
- A1 has no broken AI links; D3 R1 has no broken AI link.
- Switching carton types selects a valid item and never leaves a stale preview from the other type.

### Visual and accessibility checks

- Page branding, colours, typography, borders, and square geometry match the existing portal.
- Layout is usable at desktop, tablet, and mobile widths.
- No page-level horizontal overflow occurs.
- All controls can be reached and operated by keyboard.
- Selected and focus states remain understandable without relying on colour alone.
- Download icons have accessible names and do not trigger row selection unexpectedly.
- Reduced-motion preference is respected.

## 10. Acceptance criteria

The feature is complete when:

- the main page contains the matching third card in the requested position;
- the card opens Shipping Mark Guidelines in a new tab;
- users can switch between Standard (Singles) and Custom (Ratio);
- the complete supplied catalogue is presented with normalized names;
- users can select and view every supplied PDF;
- PDF and AI downloads are available only where source files exist;
- Label and R1 remain separate selectable Standard templates, while the two Custom/Ratio variants remain separate;
- the page matches the established Matalan/PAC-D design system and is responsive and keyboard accessible;
- the production static build works without a new backend service.

## 11. Known content issues / decisions required

1. If desired, provide longer user-facing descriptions for **Label**, **R1**, and the Custom/Ratio **R3** variant. Until then, preserve these exact source identifiers rather than guessing.
2. Decide whether the three missing AI files will be supplied later:
   - A1 Label AI;
   - A1 R1 AI;
   - D3 R1 AI.
3. Confirm whether users should see unavailable AI icons disabled with a tooltip, or whether unavailable formats should simply be omitted. The recommended default is to omit them while keeping clear `PDF`/`AI` text with the available icons.
4. Confirm whether original download filenames must be preserved exactly. The recommended implementation uses safe server filenames while offering descriptive download filenames to users.
