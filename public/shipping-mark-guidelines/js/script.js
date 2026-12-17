import {
  LIBRARIES,
  CARTONS,
  PRINT_ROUTES,
  getDocument,
} from './catalogue.js';

let pdfLibraryPromise;

function loadPdfLibrary() {
  if (!pdfLibraryPromise) {
    pdfLibraryPromise = import('../vendor/pdf.min.js').then((pdfjsLib) => {
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.js', import.meta.url).href;
      return pdfjsLib;
    });
  }
  return pdfLibraryPromise;
}

const elements = {
  libraryOptions: document.getElementById('libraryOptions'),
  cartonOptions: document.getElementById('cartonOptions'),
  routeOptions: document.getElementById('routeOptions'),
  libraryStep: document.getElementById('libraryStep'),
  cartonStep: document.getElementById('cartonStep'),
  routeStep: document.getElementById('routeStep'),
  printingStepNumber: document.getElementById('printingStepNumber'),
  aiDownload: document.getElementById('aiDownload'),
  toolbar: document.getElementById('previewToolbar'),
  pdfDownload: document.getElementById('pdfDownload'),
  zoomOut: document.getElementById('zoomOut'),
  zoomIn: document.getElementById('zoomIn'),
  zoomLevel: document.getElementById('zoomLevel'),
  empty: document.getElementById('previewEmpty'),
  loading: document.getElementById('previewLoading'),
  viewport: document.getElementById('pdfViewport'),
  pages: document.getElementById('pdfPages'),
  error: document.getElementById('previewError'),
  fallback: document.getElementById('openPdfFallback'),
};

const state = {
  library: null,
  carton: null,
  route: null,
  document: null,
  pdf: null,
  zoom: 1,
  renderVersion: 0,
  renderTasks: [],
};

function optionButton({ className, selected, disabled, label, description, data = '', extra = '' }) {
  return `
    <button
      type="button"
      class="${className}${selected ? ' is-selected' : ''}"
      data-value="${data}"
      aria-pressed="${selected}"
      ${disabled ? 'disabled' : ''}
    >
      <strong>${label}</strong>
      ${description ? `<small>${description}</small>` : ''}
      ${extra}
    </button>
  `;
}

function renderControls() {
  elements.libraryOptions.innerHTML = LIBRARIES.map((item) => optionButton({
    className: 'choice-button',
    selected: state.library === item.id,
    disabled: false,
    label: item.label,
    description: item.description,
    data: item.id,
  })).join('');

  const showCartons = state.library === 'standard';
  const cartonDisabled = !showCartons;
  elements.cartonStep.hidden = !showCartons;
  elements.cartonStep.setAttribute('aria-disabled', String(cartonDisabled));
  elements.cartonOptions.innerHTML = CARTONS.map((item) => `
    <button
      type="button"
      class="carton-button${state.carton === item.code ? ' is-selected' : ''}"
      data-value="${item.code}"
      aria-pressed="${state.carton === item.code}"
      ${cartonDisabled ? 'disabled' : ''}
    >
      <strong>${item.code}</strong>
      <span>${item.dimensions}</span>
    </button>
  `).join('');

  const routeDisabled = !state.library || (state.library === 'standard' && !state.carton);
  elements.routeStep.hidden = !state.library;
  elements.printingStepNumber.textContent = state.library === 'standard' ? '03' : '02';
  elements.routeStep.setAttribute('aria-disabled', String(routeDisabled));
  elements.routeOptions.innerHTML = PRINT_ROUTES.map((item) => `
      <button
        type="button"
        class="route-button${state.route === item.id ? ' is-selected' : ''}"
        data-value="${item.id}"
        aria-pressed="${state.route === item.id}"
        ${routeDisabled ? 'disabled' : ''}
      >
        <span>
          <span class="route-button-eyebrow">${item.eyebrow}</span>
          <strong>${item.label}</strong>
          <p>${item.description}</p>
        </span>
      </button>
    `).join('');
}

function cancelRenders() {
  state.renderTasks.forEach((task) => {
    try { task.cancel(); } catch { /* Task may already be complete. */ }
  });
  state.renderTasks = [];
}

function clearPreview() {
  state.renderVersion += 1;
  cancelRenders();
  state.document = null;
  state.pdf = null;
  state.zoom = 1;
  elements.pages.replaceChildren();
  elements.toolbar.hidden = true;
  elements.viewport.hidden = true;
  elements.loading.hidden = true;
  elements.error.hidden = true;
  elements.empty.hidden = false;
}

function showLoading(documentRecord) {
  elements.empty.hidden = true;
  elements.error.hidden = true;
  elements.viewport.hidden = true;
  elements.toolbar.hidden = true;
  elements.loading.hidden = false;
  configureDownloads(documentRecord);
}

function configureDownloads(documentRecord) {
  elements.pdfDownload.href = documentRecord.pdf;
  elements.pdfDownload.download = `${documentRecord.downloadBase}.pdf`;
  elements.fallback.href = documentRecord.pdf;

  if (documentRecord.ai) {
    elements.aiDownload.href = documentRecord.ai;
    elements.aiDownload.download = `${documentRecord.downloadBase}.ai`;
    const cartonContext = state.carton ? `${state.carton} ` : '';
    elements.aiDownload.setAttribute('aria-label', `Export ${cartonContext}${documentRecord.title} as Adobe Illustrator file`);
    elements.aiDownload.hidden = false;
  } else {
    elements.aiDownload.hidden = true;
    elements.aiDownload.removeAttribute('href');
    elements.aiDownload.removeAttribute('download');
  }
}

async function loadPreview() {
  const documentRecord = getDocument(state.library, state.carton, state.route);
  if (!documentRecord) {
    clearPreview();
    return;
  }

  state.renderVersion += 1;
  const version = state.renderVersion;
  cancelRenders();
  state.document = documentRecord;
  state.pdf = null;
  state.zoom = 1;
  elements.zoomLevel.textContent = '100%';
  showLoading(documentRecord);

  try {
    const pdfjsLib = await loadPdfLibrary();
    if (version !== state.renderVersion) return;
    const loadingTask = pdfjsLib.getDocument(documentRecord.pdf);
    const pdf = await loadingTask.promise;
    if (version !== state.renderVersion) return;
    state.pdf = pdf;
    await renderPdf(version);
  } catch (error) {
    if (version !== state.renderVersion) return;
    showPreviewError(error);
  }
}

async function renderPdf(version = state.renderVersion) {
  if (!state.pdf || version !== state.renderVersion) return;
  cancelRenders();
  elements.pages.replaceChildren();

  const viewportWidth = elements.viewport.clientWidth || elements.viewport.parentElement.clientWidth;
  const availableWidth = Math.max(280, viewportWidth - 72);
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

  try {
    for (let pageNumber = 1; pageNumber <= state.pdf.numPages; pageNumber += 1) {
      if (version !== state.renderVersion) return;
      const page = await state.pdf.getPage(pageNumber);
      const naturalViewport = page.getViewport({ scale: 1 });
      const fitScale = Math.min(1.25, availableWidth / naturalViewport.width);
      const displayScale = fitScale * state.zoom;
      const renderViewport = page.getViewport({ scale: displayScale * pixelRatio });
      const displayViewport = page.getViewport({ scale: displayScale });

      const pageElement = document.createElement('div');
      pageElement.className = 'pdf-page';
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(renderViewport.width));
      canvas.height = Math.max(1, Math.floor(renderViewport.height));
      canvas.style.width = `${Math.floor(displayViewport.width)}px`;
      canvas.style.height = `${Math.floor(displayViewport.height)}px`;
      canvas.setAttribute('aria-label', `Page ${pageNumber} of ${state.pdf.numPages}`);
      pageElement.append(canvas);
      elements.pages.append(pageElement);

      const task = page.render({ canvasContext: canvas.getContext('2d'), viewport: renderViewport });
      state.renderTasks.push(task);
      await task.promise;
    }

    if (version !== state.renderVersion) return;
    state.renderTasks = [];
    elements.loading.hidden = true;
    elements.error.hidden = true;
    elements.toolbar.hidden = false;
    elements.viewport.hidden = false;
    updateZoomButtons();
  } catch (error) {
    if (error?.name === 'RenderingCancelledException' || version !== state.renderVersion) return;
    showPreviewError(error);
  }
}

function showPreviewError(error) {
  console.error('Shipping mark preview failed:', error);
  cancelRenders();
  elements.loading.hidden = true;
  elements.viewport.hidden = true;
  elements.toolbar.hidden = true;
  elements.error.hidden = false;
}

function setZoom(nextZoom) {
  if (!state.pdf) return;
  state.zoom = Math.max(.5, Math.min(2, Math.round(nextZoom * 10) / 10));
  elements.zoomLevel.textContent = `${Math.round(state.zoom * 100)}%`;
  updateZoomButtons();
  state.renderVersion += 1;
  const version = state.renderVersion;
  elements.loading.hidden = false;
  renderPdf(version);
}

function updateZoomButtons() {
  elements.zoomOut.disabled = state.zoom <= .5;
  elements.zoomIn.disabled = state.zoom >= 2;
}

function scrollToPageTop() {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  elements.viewport.scrollTop = 0;
  elements.viewport.scrollLeft = 0;
}

elements.libraryOptions.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-value]');
  if (!button || button.disabled) return;
  state.library = button.dataset.value;
  state.carton = null;
  state.route = null;
  clearPreview();
  renderControls();
});

elements.cartonOptions.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-value]');
  if (!button || button.disabled) return;
  state.carton = button.dataset.value;
  state.route = null;
  clearPreview();
  renderControls();
});

elements.routeOptions.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-value]');
  if (!button || button.disabled) return;
  state.route = button.dataset.value;
  renderControls();
  loadPreview();
  scrollToPageTop();
});

elements.zoomOut.addEventListener('click', () => setZoom(state.zoom - .1));
elements.zoomIn.addEventListener('click', () => setZoom(state.zoom + .1));

let resizeTimer;
window.addEventListener('resize', () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    if (!state.pdf) return;
    state.renderVersion += 1;
    renderPdf(state.renderVersion);
  }, 250);
});

renderControls();
clearPreview();
