import Admin from './Admin';
import Registration, { PackageScene } from './Registration';

const matalanLogo = '/brand-assets/matalan-logo.png';
const pacdLogo = '/brand-assets/pacd-logo.png';

const tools = [
  {
    number: '01',
    title: 'Price Calculator',
    description: 'Matalan packaging price calculations.',
    href: '/pricecalculator/',
    icon: 'calculator',
  },
  {
    number: '02',
    title: 'Label Generator',
    description: 'Product label creation and output.',
    href: '/label-generator/',
    icon: 'label',
  },
  {
    number: '03',
    title: 'Shipping Mark Guidelines',
    description: 'Carton artwork guidance, preview and downloads.',
    href: '/shipping-mark-guidelines/',
    icon: 'shipping',
  },
];

function ToolIcon({ type }) {
  if (type === 'calculator') {
    return (
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <rect x="10" y="5" width="28" height="38" rx="4" />
        <path d="M16 12h16v8H16zM17 27h2m5 0h2m5 0h2m-16 7h2m5 0h2m5 0h2" />
      </svg>
    );
  }

  if (type === 'label') {
    return (
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <path d="M7 22.5 22.5 7H39a2 2 0 0 1 2 2v16.5L25.5 41a3 3 0 0 1-4.2 0L7 26.7a3 3 0 0 1 0-4.2Z" />
        <circle cx="32" cy="16" r="3" />
      </svg>
    );
  }

  if (type === 'shipping') {
    return (
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <path d="m7 15 17-9 17 9-17 9-17-9Zm0 0v19l17 9 17-9V15M24 24v19" />
        <path d="m15 11 17 9v9M13 27h7m-7 5h7" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path d="m7 15 17-9 17 9-17 9-17-9Zm0 0v19l17 9 17-9V15M24 24v19" />
      <path d="m15 11 17 9v9" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="10" width="14" height="11" rx="1" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
    </svg>
  );
}

export default function App() {
  const pathname = window.location.pathname.replace(/\/+$/, '');

  // Vite's development server falls back to this React app for directory URLs.
  // Send those clean routes to their static entry files; production nginx serves
  // the same files directly before this fallback is reached.
  if (
    pathname === '/pricecalculator'
    || pathname === '/label-generator'
    || pathname === '/shipping-mark-guidelines'
  ) {
    window.location.replace(`${pathname}/index.html`);
    return null;
  }

  if (pathname.startsWith('/admin')) {
    return <Admin />;
  }

  if (pathname === '/registration') {
    return <Registration />;
  }

  return (
    <div className="portal-page">
      <header className="portal-header">
        <a className="portal-pacd" href="/" aria-label="PAC-D home">
          <img src={pacdLogo} alt="PAC-D" />
        </a>
        <div className="portal-header-right">
          <img className="portal-matalan" src={matalanLogo} alt="Matalan" />
          <a className="portal-login" href="/admin">
            <LockIcon />
            <span>Admin</span>
          </a>
        </div>
      </header>

      <main className="portal-main">
        <section className="portal-program" aria-labelledby="portal-title">
          <div className="portal-program-copy">
            <h1 id="portal-title">
              Matalan Tools
              <span>Managed by PAC-D</span>
            </h1>
          </div>
          <div className="portal-carton-panel">
            <PackageScene />
          </div>
        </section>

        <section className="portal-tools" aria-label="Available tools">
          <div className="portal-tool-grid">
            {tools.map((tool) => (
              <a
                className="portal-tool-card"
                href={tool.href}
                target="_blank"
                rel="noreferrer"
                key={tool.title}
                aria-label={`Open ${tool.title}`}
              >
                <div className="portal-tool-topline">
                  <span className="portal-tool-icon"><ToolIcon type={tool.icon} /></span>
                </div>
                <div className="portal-tool-copy">
                  <h3>{tool.title}</h3>
                  <p>{tool.description}</p>
                </div>
                <span className="portal-tool-open">Open</span>
              </a>
            ))}
          </div>
        </section>
      </main>

      <footer className="portal-footer">
        <span>MATALAN TOOLS</span>
        <strong>MANAGED BY PAC-D</strong>
      </footer>
    </div>
  );
}
