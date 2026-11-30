import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router';
import { ChevronRight, FileText, Home, Menu, X } from 'lucide-react';
import { navigationDomains as domains } from '../config/portal';

function Brand() {
  return (
    <span className="brand">
      PORTAL <b>TEA</b>
      <small>TRABAJOS EN ALTURA</small>
    </span>
  );
}

function PortalNavigation({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Navegación principal">
      <NavLink to="/" end onClick={onNavigate} className="nav-item">
        <Home size={18} aria-hidden="true" />
        Inicio
      </NavLink>
      {['TÉCNICA', 'CONOCIMIENTO', 'ANALÍTICA', 'GESTIÓN'].map((group) => (
        <div className="nav-group" key={group}>
          <span className="nav-label">{group}</span>
          {domains
            .filter((domain) => domain.group === group)
            .map((domain) => (
              <NavLink key={domain.path} to={domain.path} onClick={onNavigate} className="nav-item">
                <domain.icon size={18} aria-hidden="true" />
                {domain.navLabel ?? domain.name}
              </NavLink>
            ))}
          {group === 'ANALÍTICA' && (
            <span className="nav-item nav-placeholder" aria-disabled="true">
              <FileText size={18} aria-hidden="true" />
              Informes<span className="nav-soon">Próximamente</span>
            </span>
          )}
        </div>
      ))}
    </nav>
  );
}

export function PortalLayout() {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const location = useLocation();
  const isHome = location.pathname === '/';
  const current =
    domains.find(
      (domain) =>
        domain.path === location.pathname || location.pathname.startsWith(`${domain.path}/`),
    )?.name ?? (location.pathname === '/' ? 'Inicio' : 'Página no encontrada');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open) dialog?.showModal();
    else dialog?.close();
  }, [open]);

  useEffect(() => {
    const viewport = window.matchMedia('(min-width: 1025px)');
    const closeOnDesktop = () => {
      if (viewport.matches) setOpen(false);
    };
    viewport.addEventListener('change', closeOnDesktop);
    return () => viewport.removeEventListener('change', closeOnDesktop);
  }, []);

  useEffect(() => {
    document.title = `${current} | PORTAL TEA`;
    // Keep keyboard focus on the content after navigating between pages.
    window.scrollTo({ top: 0, behavior: 'instant' });
    mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname, current]);

  return (
    <div className={`app-shell ${isHome ? 'home-shell' : 'module-shell'}`}>
      <a className="skip-link" href="#main">
        Saltar al contenido
      </a>
      <aside className="sidebar">
        <Link className="brand-link" to="/" aria-label="PORTAL TEA — Inicio">
          <Brand />
        </Link>
        <PortalNavigation />
        <div className="sidebar-bottom">
          SEGURIDAD INDUSTRIAL
          <br />
          <span>Portal técnico de consulta</span>
        </div>
      </aside>
      <dialog
        ref={dialogRef}
        className="mobile-navigation"
        aria-label="Menú de navegación"
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return;
          const controls = event.currentTarget.querySelectorAll<HTMLElement>('a[href], button');
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
        onCancel={() => setOpen(false)}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}
      >
        <div className="mobile-navigation-content">
          <div className="mobile-navigation-heading">
            <Link to="/" onClick={() => setOpen(false)} aria-label="PORTAL TEA — Inicio">
              <Brand />
            </Link>
            <button className="icon-button" aria-label="Cerrar menú" onClick={() => setOpen(false)}>
              <X aria-hidden="true" />
            </button>
          </div>
          <PortalNavigation onNavigate={() => setOpen(false)} />
        </div>
      </dialog>
      <div className="workspace">
        <header className="topbar">
          <div className="mobile-header">
            <Link to="/" aria-label="PORTAL TEA — Inicio">
              <Brand />
            </Link>
            <button
              className="icon-button"
              aria-label="Abrir menú"
              aria-haspopup="dialog"
              aria-expanded={open}
              onClick={() => setOpen(true)}
            >
              <Menu aria-hidden="true" />
            </button>
          </div>
          <nav className="breadcrumb" aria-label="Ubicación">
            <Link to="/">Portal TEA</Link>
            <ChevronRight size={14} aria-hidden="true" />
            <span aria-current="page">{current}</span>
          </nav>
          <span className="header-context">TRABAJOS EN ALTURA</span>
        </header>
        <main id="main" ref={mainRef} tabIndex={-1}>
          <Outlet />
        </main>
        <footer>
          <span>© {new Date().getFullYear()} PORTAL TEA</span>
          <span>Trabajos en Altura · Seguridad Industrial</span>
        </footer>
      </div>
    </div>
  );
}
