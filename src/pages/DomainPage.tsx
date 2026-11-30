import { Link, useLocation } from 'react-router';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { domains } from '../config/portal';

export function DomainPage() {
  const { pathname } = useLocation();
  const domain = domains.find((item) => item.path === pathname);
  if (!domain) return null;
  const related = domains.filter((item) => item.path !== pathname && item.group === domain.group);
  return (
    <div className="page domain-page">
      <span className="eyebrow">
        <span className="red-rule" />
        {domain.group}
      </span>
      <h1>{domain.name}</h1>
      <p className="page-description">{domain.description}</p>
      <section className="module-banner" aria-labelledby="module-title">
        <div className="module-heading">
          <domain.icon size={28} aria-hidden="true" />
          <span className="outline-tag">Próximamente</span>
        </div>
        <h2 id="module-title">Área aún no disponible</h2>
        <p>Las capacidades de esta sección todavía no están habilitadas.</p>
        <ul className="planned-list">
          {domain.items.map((item) => (
            <li key={item}>
              <span>{item}</span>
              <span className="planned-label">No disponible</span>
            </li>
          ))}
        </ul>
      </section>
      <Link className="text-link" to="/">
        <ArrowLeft size={16} aria-hidden="true" />
        Volver al inicio
      </Link>
      {related.length > 0 && (
        <section className="related">
          <h2>Otras áreas de {domain.group.toLocaleLowerCase('es')}</h2>
          <div>
            {related.map((item) => (
              <Link to={item.path} key={item.path}>
                <item.icon size={20} aria-hidden="true" />
                {item.name}
                <ArrowUpRight size={17} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
