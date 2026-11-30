import { Link } from 'react-router';
import { Bot, Settings, Building2, Tags } from 'lucide-react';
import { PortalCard } from '../features/accreditations/pages/OverviewPages';
import '../features/accreditations/styles.css';
export function AdministrationPage({ maintenance = false }: { maintenance?: boolean }) {
  return (
    <div className="page acc-page">
      {maintenance && (
        <Link className="text-link" to="/administracion">
          Volver a Administración
        </Link>
      )}
      <span className="eyebrow">GESTIÓN / ADMINISTRACIÓN</span>
      <h1>{maintenance ? 'Módulos de mantenimiento' : 'Administración'}</h1>
      <div className="acc-category-grid">
        {maintenance ? (
          <>
            <PortalCard
              to="/administracion/contratistas"
              title="Empresas contratistas"
              text="Agregar, editar, buscar y administrar empresas por sede."
              icon={Building2}
            />
            <PortalCard
              to="/administracion/marcas"
              title="Marcas de equipos PEMP"
              text="Agregar, editar, buscar y administrar marcas."
              icon={Tags}
            />
          </>
        ) : (
          <>
            <PortalCard
              to="/administracion/altina"
              title="ALTINA"
              text="Configuración del agente de prevalidación TEA."
              icon={Bot}
            />
            <PortalCard
              to="/administracion/mantenimiento"
              title="Módulos de mantenimiento"
              text="Empresas contratistas y marcas de equipos PEMP."
              icon={Settings}
            />
          </>
        )}
      </div>
    </div>
  );
}
