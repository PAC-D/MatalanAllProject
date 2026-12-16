import { registrationPairs } from '../data/registrationOptions.js';
import { registrationEmailContacts } from '../data/registrationEmailContacts.js';

function normalize(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function supplierKey(country, supplier) {
  return `${normalize(country)}::${normalize(supplier)}`;
}

function factoryKey(factory) {
  return `${normalize(factory?.country)}::${normalize(factory?.name)}`;
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
  }).format(date);
}

function formatDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  }).format(date);
}

function uniqueBy(items, getKey) {
  const seen = new Set();
  return items.filter((item) => {
    const key = getKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function compareFactories(expectedFactories, actualFactories) {
  const expectedKeys = new Set(expectedFactories.map(factoryKey));
  const actualKeys = new Set(actualFactories.map(factoryKey));
  const missing = expectedFactories.filter((factory) => !actualKeys.has(factoryKey(factory)));
  const unexpected = actualFactories.filter((factory) => !expectedKeys.has(factoryKey(factory)));
  return { missing, unexpected };
}

function describePeople(people) {
  return (people || []).map((person) => {
    const organization = person.organization ? ` - ${person.organization}` : '';
    const designation = person.designation ? ` (${person.designation})` : '';
    const email = person.email ? ` <${person.email}>` : '';
    return `${person.name || 'Unnamed'}${organization}${designation}${email}`;
  }).join('\n');
}

function describeFactoryChampions(factories) {
  return (factories || []).map((factory) => {
    const champion = factory.champion ? `: ${factory.champion}` : '';
    const designation = factory.designation ? ` (${factory.designation})` : '';
    const email = factory.email ? ` <${factory.email}>` : '';
    return `${factory.name}${champion}${designation}${email}`;
  }).join('\n');
}

export function createRegistrationReportModel(registrants, generatedAt = new Date()) {
  const emailContactsBySupplier = new Map(registrationEmailContacts.map((contact) => [
    supplierKey(contact.supplierCountry, contact.supplier),
    contact.emailContact,
  ]));
  const masterSuppliers = new Map();
  registrationPairs.forEach((pair) => {
    const key = supplierKey(pair.supplierCountry, pair.supplier);
    if (!masterSuppliers.has(key)) {
      masterSuppliers.set(key, {
        key,
        supplierName: pair.supplier,
        country: pair.supplierCountry,
        emailContact: emailContactsBySupplier.get(key) || '',
        factories: [],
      });
    }
    masterSuppliers.get(key).factories.push({ name: pair.factory, country: pair.factoryCountry });
  });
  masterSuppliers.forEach((supplier) => {
    supplier.factories = uniqueBy(supplier.factories, factoryKey);
  });

  const registrationsBySupplier = new Map();
  registrants.forEach((registration) => {
    const key = supplierKey(registration.country, registration.supplierName);
    const records = registrationsBySupplier.get(key) || [];
    records.push(registration);
    registrationsBySupplier.set(key, records);
  });
  registrationsBySupplier.forEach((records) => {
    records.sort((a, b) => new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0));
  });

  const suppliers = [...masterSuppliers.values()]
    .map((masterSupplier) => {
      const registrations = registrationsBySupplier.get(masterSupplier.key) || [];
      const registration = registrations[0] || null;
      const actualFactories = registration?.factories || [];
      const { missing, unexpected } = compareFactories(masterSupplier.factories, actualFactories);
      const jigAllowance = masterSupplier.factories.length;
      const requestedJigs = Number(registration?.jigsQuantity || 0);
      const excessJigs = registration ? Math.max(0, requestedJigs - jigAllowance) : 0;
      const notes = [];
      if (registrations.length > 1) notes.push(`${registrations.length} submissions; latest used`);
      if (missing.length) notes.push(`Missing factories: ${missing.map((factory) => factory.name).join(', ')}`);
      if (unexpected.length) notes.push(`Unexpected factories: ${unexpected.map((factory) => factory.name).join(', ')}`);
      if (registration && registration.status && registration.status !== 'Complete') {
        notes.push(`Submission status: ${registration.status}`);
      }
      if (excessJigs > 0) {
        notes.push(`Jig request exceeds allowance: ${requestedJigs} requested for ${jigAllowance} factories`);
      }
      const needsReview = Boolean(registration && notes.length);
      return {
        ...masterSupplier,
        registration,
        submissions: registrations.length,
        status: registration ? (needsReview ? 'Needs review' : 'Registered') : 'Not registered',
        notes: notes.join('; '),
        coveredFactories: masterSupplier.factories.length - missing.length,
        jigAllowance,
        requestedJigs,
        excessJigs,
        jigStatus: excessJigs > 0 ? 'Exceeds allowance' : 'Within allowance',
      };
    })
    .sort((a, b) => a.country.localeCompare(b.country) || a.supplierName.localeCompare(b.supplierName));

  const registeredSuppliers = suppliers.filter((supplier) => supplier.registration);
  const outstandingSuppliers = suppliers.filter((supplier) => !supplier.registration);
  const needsReview = suppliers.filter((supplier) => supplier.status === 'Needs review');
  const jigExceptions = registeredSuppliers.filter((supplier) => supplier.excessJigs > 0);
  const expectedFactories = suppliers.reduce((total, supplier) => total + supplier.factories.length, 0);
  const coveredFactories = registeredSuppliers.reduce((total, supplier) => total + supplier.coveredFactories, 0);
  const lmsUsers = registeredSuppliers.reduce((total, supplier) => total + (supplier.registration.assignees?.length || 0), 0);
  const tpsUsers = registeredSuppliers.reduce((total, supplier) => total + (supplier.registration.tpsUsers?.length || 0), 0);
  const jigs = registeredSuppliers.reduce((total, supplier) => total + Number(supplier.registration.jigsQuantity || 0), 0);

  const countries = [...new Set(suppliers.map((supplier) => supplier.country))]
    .sort((a, b) => a.localeCompare(b))
    .map((country) => {
      const countrySuppliers = suppliers.filter((supplier) => supplier.country === country);
      const registered = countrySuppliers.filter((supplier) => supplier.registration).length;
      return {
        country,
        total: countrySuppliers.length,
        registered,
        outstanding: countrySuppliers.length - registered,
        completion: countrySuppliers.length ? registered / countrySuppliers.length : 0,
      };
    });

  return {
    generatedAt,
    suppliers,
    registeredSuppliers,
    outstandingSuppliers,
    needsReview,
    jigExceptions,
    countries,
    totals: {
      suppliers: suppliers.length,
      registered: registeredSuppliers.length,
      outstanding: outstandingSuppliers.length,
      completion: suppliers.length ? registeredSuppliers.length / suppliers.length : 0,
      expectedFactories,
      coveredFactories,
      lmsUsers,
      tpsUsers,
      jigs,
      jigExceptions: jigExceptions.length,
    },
  };
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function cell(value, { type, style = 'Text', mergeAcross } = {}) {
  const cellType = type || (typeof value === 'number' ? 'Number' : 'String');
  const merge = mergeAcross ? ` ss:MergeAcross="${mergeAcross}"` : '';
  return `<Cell ss:StyleID="${style}"${merge}><Data ss:Type="${cellType}">${escapeXml(value)}</Data></Cell>`;
}

function row(cells, height) {
  const rowHeight = height ? ` ss:AutoFitHeight="0" ss:Height="${height}"` : '';
  return `<Row${rowHeight}>${cells.join('')}</Row>`;
}

function blankRow() {
  return row([cell('', { style: 'Text' })]);
}

function worksheet(name, rows, widths) {
  const columns = widths.map((width) => `<Column ss:AutoFitWidth="0" ss:Width="${width}"/>`).join('');
  return `<Worksheet ss:Name="${escapeXml(name)}">
    <Table>${columns}${rows.join('')}</Table>
    <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">
      <FreezePanes/><FrozenNoSplit/><SplitHorizontal>1</SplitHorizontal><TopRowBottomPane>1</TopRowBottomPane>
      <ProtectObjects>False</ProtectObjects><ProtectScenarios>False</ProtectScenarios>
    </WorksheetOptions>
  </Worksheet>`;
}

function statusStyle(status) {
  if (status === 'Registered') return 'Registered';
  if (status === 'Needs review') return 'Review';
  return 'Outstanding';
}

export function buildRegistrationReportWorkbook(registrants, generatedAt = new Date()) {
  const report = createRegistrationReportModel(registrants, generatedAt);
  const summaryRows = [
    row([cell('MATALAN PACKAGING PROGRAMME', { style: 'Title', mergeAcross: 4 })], 30),
    row([cell('Registration Progress Report', { style: 'Subtitle', mergeAcross: 4 })], 24),
    row([cell(`Generated ${formatDateTime(report.generatedAt)}`, { style: 'Meta', mergeAcross: 4 })]),
    blankRow(),
    row([cell('EXECUTIVE SUMMARY', { style: 'Section', mergeAcross: 4 })], 22),
    row([cell('Metric', { style: 'Header' }), cell('Value', { style: 'Header' })]),
    row([cell('Suppliers in master list'), cell(report.totals.suppliers, { style: 'Number' })]),
    row([cell('Suppliers registered'), cell(report.totals.registered, { style: 'Number' })]),
    row([cell('Suppliers outstanding'), cell(report.totals.outstanding, { style: 'Number' })]),
    row([cell('Supplier completion'), cell(report.totals.completion, { type: 'Number', style: 'Percent' })]),
    row([cell('Suppliers requiring review'), cell(report.needsReview.length, { style: 'Number' })]),
    row([cell('Expected factories'), cell(report.totals.expectedFactories, { style: 'Number' })]),
    row([cell('Factories covered by registrations'), cell(report.totals.coveredFactories, { style: 'Number' })]),
    row([cell('LMS participants'), cell(report.totals.lmsUsers, { style: 'Number' })]),
    row([cell('TPS participants'), cell(report.totals.tpsUsers, { style: 'Number' })]),
    row([cell('Jigs required'), cell(report.totals.jigs, { style: 'Number' })]),
    row([cell('Suppliers exceeding Jig allowance'), cell(report.totals.jigExceptions, { style: 'Number' })]),
    blankRow(),
    row([cell('REGISTRATION PROGRESS BY SUPPLIER COUNTRY', { style: 'Section', mergeAcross: 4 })], 22),
    row([
      cell('Supplier Country', { style: 'Header' }),
      cell('Master Suppliers', { style: 'Header' }),
      cell('Registered', { style: 'Header' }),
      cell('Outstanding', { style: 'Header' }),
      cell('Completion', { style: 'Header' }),
    ]),
    ...report.countries.map((country) => row([
      cell(country.country), cell(country.total, { style: 'Number' }),
      cell(country.registered, { style: 'Number' }), cell(country.outstanding, { style: 'Number' }),
      cell(country.completion, { type: 'Number', style: 'Percent' }),
    ])),
    blankRow(),
    row([cell('REPORT USE', { style: 'Section', mergeAcross: 4 })], 22),
    row([cell('Use Outstanding Registrations for supplier follow-up, Jigs Requirements for fulfilment and over-allocation checks, and Supplier TPS IDs for TPS access. TPS ID is the email supplied during registration. Records marked Needs review require validation before operational use.', { style: 'Note', mergeAcross: 4 })], 52),
  ];

  const statusRows = [
    row([
      cell('Status', { style: 'Header' }), cell('Supplier Country', { style: 'Header' }),
      cell('Supplier', { style: 'Header' }), cell('Expected Factories', { style: 'Header' }),
      cell('Factory Names', { style: 'Header' }), cell('Registration ID', { style: 'Header' }),
      cell('Registered', { style: 'Header' }), cell('Champion', { style: 'Header' }),
      cell('LMS', { style: 'Header' }), cell('TPS', { style: 'Header' }),
      cell('Jigs', { style: 'Header' }), cell('Notes', { style: 'Header' }),
    ]),
    ...report.suppliers.map((supplier) => {
      const registration = supplier.registration;
      return row([
        cell(supplier.status, { style: statusStyle(supplier.status) }),
        cell(supplier.country), cell(supplier.supplierName),
        cell(supplier.factories.length, { style: 'Number' }),
        cell(supplier.factories.map((factory) => `${factory.name} (${factory.country})`).join('\n'), { style: 'Wrap' }),
        cell(registration?.id || ''), cell(formatDate(registration?.submittedAt)),
        cell(registration?.supplierChampion || ''),
        cell(registration?.assignees?.length || 0, { style: 'Number' }),
        cell(registration?.tpsUsers?.length || 0, { style: 'Number' }),
        cell(Number(registration?.jigsQuantity || 0), { style: 'Number' }),
        cell(supplier.notes, { style: 'Wrap' }),
      ]);
    }),
  ];

  const outstandingRows = [
    row([
      cell('Supplier Country', { style: 'Header' }), cell('Supplier', { style: 'Header' }),
      cell('Expected Factory Count', { style: 'Header' }), cell('Expected Factories', { style: 'Header' }),
      cell('Email Contact for generated emails', { style: 'Header' }),
    ]),
    ...report.outstandingSuppliers.map((supplier) => row([
      cell(supplier.country), cell(supplier.supplierName),
      cell(supplier.factories.length, { style: 'Number' }),
      cell(supplier.factories.map((factory) => `${factory.name} (${factory.country})`).join('\n'), { style: 'Wrap' }),
      cell(supplier.emailContact, { style: 'Wrap' }),
    ])),
  ];

  const registeredRows = [
    row([
      cell('Registration ID', { style: 'Header' }), cell('Submitted', { style: 'Header' }),
      cell('Supplier Country', { style: 'Header' }), cell('Supplier', { style: 'Header' }),
      cell('Supplier Champion', { style: 'Header' }), cell('Champion Contact', { style: 'Header' }),
      cell('Factory Champions', { style: 'Header' }), cell('LMS Participants', { style: 'Header' }),
      cell('TPS Participants', { style: 'Header' }), cell('Jigs', { style: 'Header' }),
      cell('Supplier Delivery Details', { style: 'Header' }), cell('Status / Notes', { style: 'Header' }),
    ]),
    ...report.registeredSuppliers.map((supplier) => {
      const registration = supplier.registration;
      const delivery = [
        registration.distributionSupplierName,
        registration.detailsAddress,
        registration.attentionName,
        registration.contactPhone,
        registration.contactEmail,
      ].filter(Boolean).join('\n');
      return row([
        cell(registration.id), cell(formatDateTime(registration.submittedAt)),
        cell(supplier.country), cell(supplier.supplierName),
        cell(`${registration.supplierChampion || ''}${registration.supplierChampionDesignation ? ` (${registration.supplierChampionDesignation})` : ''}`, { style: 'Wrap' }),
        cell(registration.supplierChampionEmail || ''),
        cell(describeFactoryChampions(registration.factories), { style: 'Wrap' }),
        cell(describePeople(registration.assignees), { style: 'Wrap' }),
        cell(describePeople(registration.tpsUsers), { style: 'Wrap' }),
        cell(Number(registration.jigsQuantity || 0), { style: 'Number' }),
        cell(delivery, { style: 'Wrap' }),
        cell(supplier.notes || 'Registered', { style: statusStyle(supplier.status) }),
      ], 55);
    }),
  ];

  const jigRows = [
    row([
      cell('Status', { style: 'Header' }), cell('Supplier Country', { style: 'Header' }),
      cell('Supplier', { style: 'Header' }), cell('Registration ID', { style: 'Header' }),
      cell('Factory Count', { style: 'Header' }), cell('Factories', { style: 'Header' }),
      cell('Required Measuring Jigs', { style: 'Header' }),
      cell('Maximum Jigs (1 per factory)', { style: 'Header' }),
      cell('Excess Jigs', { style: 'Header' }), cell('Delivery Details', { style: 'Header' }),
    ]),
    ...report.registeredSuppliers.map((supplier) => {
      const registration = supplier.registration;
      const delivery = [
        registration.detailsAddress,
        registration.attentionName,
        registration.contactPhone,
        registration.contactEmail,
      ].filter(Boolean).join('\n');
      const rowStyle = supplier.excessJigs > 0 ? 'Review' : 'Registered';
      return row([
        cell(supplier.jigStatus, { style: rowStyle }),
        cell(supplier.country), cell(supplier.supplierName), cell(registration.id),
        cell(supplier.factories.length, { style: 'Number' }),
        cell(supplier.factories.map((factory) => `${factory.name} (${factory.country})`).join('\n'), { style: 'Wrap' }),
        cell(supplier.requestedJigs, { style: 'Number' }),
        cell(supplier.jigAllowance, { style: 'Number' }),
        cell(supplier.excessJigs, { style: supplier.excessJigs > 0 ? 'Review' : 'Number' }),
        cell(delivery, { style: 'Wrap' }),
      ], 45);
    }),
  ];

  const tpsIdRows = [
    row([
      cell('Supplier Country', { style: 'Header' }), cell('Supplier', { style: 'Header' }),
      cell('Registration ID', { style: 'Header' }), cell('TPS ID (Email)', { style: 'Header' }),
      cell('Person Name', { style: 'Header' }), cell('Organisation', { style: 'Header' }),
      cell('Supplier / Factory Pair', { style: 'Header' }), cell('Designation', { style: 'Header' }),
      cell('Registered', { style: 'Header' }),
    ]),
    ...report.registeredSuppliers.flatMap((supplier) => (
      (supplier.registration.tpsUsers || []).map((user) => row([
        cell(supplier.country), cell(supplier.supplierName), cell(supplier.registration.id),
        cell(user.email || ''), cell(user.name || ''), cell(user.organization || ''),
        cell(user.organizationPair || '', { style: 'Wrap' }), cell(user.designation || ''),
        cell(formatDate(supplier.registration.submittedAt)),
      ]))
    )),
  ];

  const styles = `<Styles>
    <Style ss:ID="Default" ss:Name="Normal"><Alignment ss:Vertical="Top"/><Font ss:FontName="Arial" ss:Size="10"/></Style>
    <Style ss:ID="Text"><Alignment ss:Vertical="Top"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D9D6CF"/></Borders></Style>
    <Style ss:ID="Wrap"><Alignment ss:Vertical="Top" ss:WrapText="1"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D9D6CF"/></Borders></Style>
    <Style ss:ID="Title"><Alignment ss:Vertical="Center"/><Font ss:FontName="Arial" ss:Size="18" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0A203B" ss:Pattern="Solid"/></Style>
    <Style ss:ID="Subtitle"><Alignment ss:Vertical="Center"/><Font ss:FontName="Arial" ss:Size="14" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0A203B" ss:Pattern="Solid"/></Style>
    <Style ss:ID="Meta"><Font ss:FontName="Arial" ss:Size="9" ss:Color="#6F7881"/></Style>
    <Style ss:ID="Section"><Alignment ss:Vertical="Center"/><Font ss:FontName="Arial" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#BD1235" ss:Pattern="Solid"/></Style>
    <Style ss:ID="Header"><Alignment ss:Vertical="Center" ss:WrapText="1"/><Font ss:FontName="Arial" ss:Size="9" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0A203B" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FFFFFF"/></Borders></Style>
    <Style ss:ID="Number"><Alignment ss:Horizontal="Right" ss:Vertical="Top"/><NumberFormat ss:Format="0"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D9D6CF"/></Borders></Style>
    <Style ss:ID="Percent"><Alignment ss:Horizontal="Right"/><NumberFormat ss:Format="0.0%"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D9D6CF"/></Borders></Style>
    <Style ss:ID="Registered"><Alignment ss:Vertical="Top" ss:WrapText="1"/><Font ss:Bold="1" ss:Color="#245B3A"/><Interior ss:Color="#E5F2E9" ss:Pattern="Solid"/></Style>
    <Style ss:ID="Outstanding"><Alignment ss:Vertical="Top" ss:WrapText="1"/><Font ss:Bold="1" ss:Color="#8A1A31"/><Interior ss:Color="#F8E5E9" ss:Pattern="Solid"/></Style>
    <Style ss:ID="Review"><Alignment ss:Vertical="Top" ss:WrapText="1"/><Font ss:Bold="1" ss:Color="#7A5200"/><Interior ss:Color="#FFF1CC" ss:Pattern="Solid"/></Style>
    <Style ss:ID="Note"><Alignment ss:Vertical="Center" ss:WrapText="1"/><Font ss:Italic="1" ss:Color="#495563"/><Interior ss:Color="#ECEAE5" ss:Pattern="Solid"/></Style>
  </Styles>`;

  return `<?xml version="1.0"?>
    <?mso-application progid="Excel.Sheet"?>
    <Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
      xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
      <DocumentProperties xmlns="urn:schemas-microsoft-com:office:office">
        <Title>Matalan Registration Progress Report</Title><Author>PAC-D</Author>
      </DocumentProperties>
      ${styles}
      ${worksheet('Executive Summary', summaryRows, [220, 90, 90, 90, 90])}
      ${worksheet('Supplier Status', statusRows, [90, 90, 220, 70, 260, 120, 90, 150, 45, 45, 45, 260])}
      ${worksheet('Outstanding Registrations', outstandingRows, [95, 240, 90, 300, 360])}
      ${worksheet('Jigs Requirements', jigRows, [105, 90, 220, 120, 75, 300, 105, 115, 70, 300])}
      ${worksheet('Supplier TPS IDs', tpsIdRows, [90, 220, 120, 210, 150, 200, 300, 150, 90])}
      ${worksheet('Registered Details', registeredRows, [125, 110, 90, 220, 180, 180, 320, 360, 360, 45, 300, 230])}
    </Workbook>`;
}

export function downloadRegistrationReportExcel(registrants) {
  const generatedAt = new Date();
  const workbook = buildRegistrationReportWorkbook(registrants, generatedAt);
  const blob = new Blob([workbook], { type: 'application/vnd.ms-excel;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `matalan-registration-report-${generatedAt.toISOString().slice(0, 10)}.xls`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
