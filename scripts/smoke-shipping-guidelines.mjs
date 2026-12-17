import { spawn } from 'node:child_process';
import { rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const debugPort = 9337;
const appUrl = 'http://127.0.0.1:5173/shipping-mark-guidelines/index.html';
const profilePath = join(tmpdir(), `matalan-shipping-smoke-${process.pid}`);
const screenshotArgument = process.argv.find((argument) => argument.startsWith('--screenshot='));
const screenshotPath = screenshotArgument?.slice('--screenshot='.length);

const edge = spawn(edgePath, [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${profilePath}`,
  appUrl,
], { stdio: 'ignore' });

let socket;
let messageId = 0;
const pending = new Map();

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function getPageTarget() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      const targets = await response.json();
      const target = targets.find((item) => item.type === 'page' && item.url.includes('shipping-mark-guidelines'));
      if (target) return target;
    } catch {
      // Edge may still be starting.
    }
    await delay(100);
  }
  throw new Error('Could not connect to the headless Edge page.');
}

function send(method, params = {}) {
  messageId += 1;
  const id = messageId;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

async function evaluate(expression) {
  const response = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (response.exceptionDetails) {
    throw new Error(
      response.exceptionDetails.exception?.description
      || response.exceptionDetails.text
      || 'Browser evaluation failed.',
    );
  }
  return response.result.value;
}

async function waitFor(expression, label) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await evaluate(expression)) return;
    await delay(100);
  }
  throw new Error(`Timed out waiting for ${label}.`);
}

async function click(selector) {
  const clicked = await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return false;
    element.click();
    return true;
  })()`);
  if (!clicked) throw new Error(`Could not click ${selector}.`);
}

try {
  const target = await getPageTarget();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') {
      console.error('Browser exception:', message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      console.error('Browser console:', message.params.args.map((item) => item.description || item.value).join(' '));
    }
    if (!message.id || !pending.has(message.id)) return;
    const handler = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) handler.reject(new Error(message.error.message));
    else handler.resolve(message.result);
  });

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1600,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await waitFor("document.readyState === 'complete'", 'page load');
  await waitFor("Boolean(document.querySelector('#libraryOptions [data-value=\"standard\"]'))", 'standalone tool redirect');
  const initialPrintingStep = await evaluate("document.querySelector('#printingStepNumber').textContent");

  await click('#libraryOptions [data-value="standard"]');
  const standardPrintingStep = await evaluate("document.querySelector('#printingStepNumber').textContent");
  await click('#cartonOptions [data-value="A2"]');
  await evaluate("document.body.style.minHeight = '1800px'; window.scrollTo(0, 600); true");
  await click('#routeOptions [data-value="full"]');
  await waitFor("window.scrollY < 5", 'automatic scroll to page top');
  await evaluate("document.body.style.minHeight = ''; true");
  await waitFor("Boolean((document.querySelector('#pdfViewport') && !document.querySelector('#pdfViewport').hidden && document.querySelectorAll('#pdfPages canvas').length > 0) || (document.querySelector('#previewError') && !document.querySelector('#previewError').hidden))", 'A2 PDF preview');
  const firstPreviewError = await evaluate("document.querySelector('#previewError').hidden ? '' : document.querySelector('#previewError').textContent.trim()");
  if (firstPreviewError) throw new Error(`A2 preview failed: ${firstPreviewError}`);

  const standardResult = await evaluate(`({
    aiVisible: !document.querySelector('#aiDownload').hidden,
    pdf: document.querySelector('#pdfDownload').getAttribute('href'),
    canvasWidth: document.querySelector('#pdfPages canvas').width,
    cartonColumns: getComputedStyle(document.querySelector('#cartonOptions')).gridTemplateColumns.split(' ').length,
    exportGap: getComputedStyle(document.querySelector('.export-actions')).gap,
    exportsSeparated: document.querySelector('#aiDownload').getBoundingClientRect().right < document.querySelector('#pdfDownload').getBoundingClientRect().left
  })`);

  await click('#zoomIn');
  await waitFor("document.querySelector('#zoomLevel').textContent === '110%'", '110% zoom');

  await click('#cartonOptions [data-value="A1"]');
  await click('#routeOptions [data-value="full"]');
  await waitFor("Boolean(document.querySelector('#pdfViewport') && !document.querySelector('#pdfViewport').hidden && document.querySelectorAll('#pdfPages canvas').length > 0)", 'A1 PDF preview');
  const missingAiHidden = await evaluate("document.querySelector('#aiDownload').hidden");

  await click('#libraryOptions [data-value="ratio"]');
  const ratioPrintingStep = await evaluate("document.querySelector('#printingStepNumber').textContent");
  await click('#routeOptions [data-value="partial"]');
  await waitFor("Boolean(document.querySelector('#pdfViewport') && !document.querySelector('#pdfViewport').hidden && document.querySelectorAll('#pdfPages canvas').length > 0)", 'Ratio PDF preview');
  const ratioResult = await evaluate(`({
    aiVisible: !document.querySelector('#aiDownload').hidden,
    pdf: document.querySelector('#pdfDownload').getAttribute('href'),
    cartonStepHidden: document.querySelector('#cartonStep').hidden,
    printingLabel: document.querySelector('#routeOptions .is-selected strong').textContent
  })`);

  if (initialPrintingStep !== '02' || standardPrintingStep !== '03' || ratioPrintingStep !== '02') throw new Error('Dynamic Printing step numbering is invalid.');
  if (!standardResult.aiVisible || standardResult.canvasWidth <= 0 || standardResult.cartonColumns !== 3 || !standardResult.exportsSeparated) throw new Error('A2 preview, AI action, carton grid, or export layout is invalid.');
  if (!missingAiHidden) throw new Error('A1 missing AI action should be hidden.');
  if (!ratioResult.aiVisible || !ratioResult.cartonStepHidden || ratioResult.printingLabel !== 'Partial Printing') throw new Error('Ratio partial-print flow is invalid.');

  if (screenshotPath) {
    const screenshot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(screenshotPath, Buffer.from(screenshot.data, 'base64'));
  }

  console.log(JSON.stringify({ initialPrintingStep, standardPrintingStep, ratioPrintingStep, standardResult, missingAiHidden, ratioResult, zoom: '110%', autoScroll: true, screenshotPath }, null, 2));
} finally {
  socket?.close();
  edge.kill();
  await delay(150);
  await rm(profilePath, { recursive: true, force: true });
}
