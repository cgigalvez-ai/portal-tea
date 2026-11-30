import { Link, useParams } from 'react-router';
import {
  ArrowUpRight,
  createLucideIcon,
  Construction,
  ShieldCheck,
  HardHat,
  UserRound,
  ClipboardCheck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
const PempIcon = createLucideIcon('Pemp', [
  ['path', { d: 'M3 3h18v6H3zM8 3v6m8-6v6M5 9l14 8M19 9 5 17M3 17h18v3H3z', key: 'platform' }],
  ['circle', { cx: '6', cy: '21', r: '1', key: 'wheel-left' }],
  ['circle', { cx: '18', cy: '21', r: '1', key: 'wheel-right' }],
]);
export function PortalCard({
  to,
  title,
  text,
  icon: Icon,
  pending = false,
}: {
  to: string;
  title: string;
  text: string;
  icon: LucideIcon;
  pending?: boolean;
}) {
  const content = (
    <>
      <span className="acc-category-icon">
        <Icon size={22} aria-hidden="true" />
      </span>
      <span className="acc-category-copy">
        <h2>{title}</h2>
        <p>{text}</p>
        {pending && <small>Próximamente</small>}
      </span>
      {!pending && <ArrowUpRight className="acc-category-arrow" size={18} aria-hidden="true" />}
    </>
  );
  return pending ? (
    <div className="acc-category is-pending">{content}</div>
  ) : (
    <Link className="acc-category" to={to}>
      {content}
    </Link>
  );
}
export function AccreditationHome() {
  return (
    <div className="page acc-page">
      <span className="eyebrow">TÉCNICA / ACREDITACIONES</span>
      <h1>Acreditaciones</h1>
      <p className="page-description">
        Expedientes técnicos de equipos y personas. Cada acreditación conserva sus propios
        requisitos, evidencias y vigencia.
      </p>
      <div className="acc-category-grid">
        <PortalCard
          to="/acreditaciones/pemp"
          title="PEMP"
          text="Equipos, operadores y habilitación."
          icon={PempIcon}
        />
        <PortalCard
          to="/acreditaciones/andamios"
          title="Andamios"
          text="Sin formularios habilitados."
          icon={Construction}
          pending
        />
        <PortalCard
          to="/acreditaciones/proteccion-caidas"
          title="Protección contra Caídas"
          text="Sin formularios habilitados."
          icon={ShieldCheck}
          pending
        />
        <PortalCard
          to="/acreditaciones/andamieros"
          title="Gestión de Andamieros"
          text="Sin formularios habilitados."
          icon={HardHat}
          pending
        />
      </div>
    </div>
  );
}
export function PempHome() {
  return (
    <div className="page acc-page">
      <span className="eyebrow">ACREDITACIONES / PEMP</span>
      <h1>
        Plataformas Elevadoras
        <br />
        Móviles de Personas
      </h1>
      <p className="page-description">
        Equipo y operador son acreditaciones independientes. La habilitación requiere vigencia y
        compatibilidad de ambos.
      </p>
      <div className="acc-category-grid">
        <PortalCard
          to="/acreditaciones/pemp/equipos"
          title="Acreditación de Equipos"
          text="Registrar, revisar y acreditar un equipo PEMP."
          icon={PempIcon}
        />
        <PortalCard
          to="/acreditaciones/pemp/operadores"
          title="Acreditación de Operadores"
          text="Registrar y revisar un operador PEMP."
          icon={UserRound}
        />
        <PortalCard
          to="/acreditaciones/pemp/verificar"
          title="Verificar Habilitación"
          text="Consultar estados y alcance compatible."
          icon={ClipboardCheck}
        />
      </div>
      <p className="acc-notice">
        Guarda los borradores con la conexión Google activa para conservar datos y archivos. La
        acreditación de equipos requiere revisión autorizada y evidencias completas.
      </p>
    </div>
  );
}
export function FutureAccreditation() {
  const { category } = useParams();
  const name = (
    {
      andamios: 'Andamios',
      'proteccion-caidas': 'Protección contra Caídas',
      andamieros: 'Gestión de Andamieros',
    } as Record<string, string>
  )[category ?? ''];
  return (
    <div className="page acc-page">
      <span className="eyebrow">ACREDITACIONES</span>
      <h1>{name ?? 'Categoría no encontrada'}</h1>
      <p className="page-description">
        {name
          ? 'Próxima implementación. No hay formularios habilitados para esta categoría.'
          : 'La categoría solicitada no existe.'}
      </p>
      <Link className="text-link" to="/acreditaciones">
        Volver a Acreditaciones
      </Link>
    </div>
  );
}
