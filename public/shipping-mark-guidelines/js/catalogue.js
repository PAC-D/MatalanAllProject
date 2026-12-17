export const LIBRARIES = [
  {
    id: 'standard',
    label: 'Standard (Singles)',
    description: 'Standard single cartons',
  },
  {
    id: 'ratio',
    label: 'Custom (Ratio)',
    description: 'Custom ratio cartons',
  },
];

export const CARTONS = [
  { code: 'A1', dimensions: '495 × 285 × 375 mm' },
  { code: 'A2', dimensions: '495 × 285 × 310 mm' },
  { code: 'A3', dimensions: '495 × 285 × 260 mm' },
  { code: 'B1', dimensions: '595 × 285 × 375 mm' },
  { code: 'B2', dimensions: '595 × 285 × 310 mm' },
  { code: 'B3', dimensions: '595 × 285 × 260 mm' },
  { code: 'C1', dimensions: '595 × 325 × 375 mm' },
  { code: 'C2', dimensions: '595 × 325 × 310 mm' },
  { code: 'C3', dimensions: '595 × 325 × 260 mm' },
  { code: 'D1', dimensions: '595 × 380 × 375 mm' },
  { code: 'D2', dimensions: '595 × 380 × 310 mm' },
  { code: 'D3', dimensions: '595 × 380 × 260 mm' },
];

export const PRINT_ROUTES = [
  {
    id: 'full',
    label: 'Full Printing',
    eyebrow: 'Above MOQ',
    description: 'Use the complete factory-printed shipping mark.',
  },
  {
    id: 'partial',
    label: 'Partial Printing',
    eyebrow: 'Below MOQ',
    description: 'Use the partial-print shipping mark.',
  },
];

const standardAiAvailable = (code, route) => {
  if (code === 'A1') return false;
  return !(code === 'D3' && route === 'full');
};

export function getDocument(library, cartonCode, route) {
  if (!library || !route || (library === 'standard' && !cartonCode)) return null;

  if (library === 'ratio') {
    const isFull = route === 'full';
    const stem = isFull ? 'full-r3' : 'partial-label-r1';
    return {
      title: isFull ? 'Full Printing' : 'Partial Printing',
      sourceId: isFull ? 'R3' : 'Label R1',
      pdf: `assets/custom-ratio/${stem}.pdf`,
      ai: `assets/custom-ratio/${stem}.ai`,
      downloadBase: `matalan-ratio-${stem}`,
    };
  }

  const isFull = route === 'full';
  const stem = `${cartonCode.toLowerCase()}-${isFull ? 'full-r1' : 'partial-label'}`;
  return {
    title: isFull ? 'Full Printing' : 'Partial Printing',
    sourceId: isFull ? 'R1' : 'Label',
    pdf: `assets/standard-singles/${stem}.pdf`,
    ai: standardAiAvailable(cartonCode, route)
      ? `assets/standard-singles/${stem}.ai`
      : null,
    downloadBase: `matalan-standard-${stem}`,
  };
}
