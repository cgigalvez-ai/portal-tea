import { Link } from 'react-router';
import { useState } from 'react';
import { catalogRequest } from '../services/catalog';
import { useContractors } from './useContractors';
export function ContractorAdmin() {
  const { catalog, setCatalog, error, setError, status } = useContractors();
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [sites, setSites] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const norm = (value: string) =>
    value.normalize('NFD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ').toUpperCase();
  const duplicate = name.trim()
    ? catalog.companies.find(
        (c) =>
          c.id !== editing && [c.name, ...(c.aliases ?? [])].some((n) => norm(n) === norm(name)),
      )
    : undefined;
  const allowed = !!status.canWrite && !!status.actor?.canReviewPilot && !!catalog.version;
  async function change(action: string, id?: string) {
    if (busy || !allowed) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      setCatalog(
        await catalogRequest('', { action, id, name, sites, expectedVersion: catalog.version }),
      );
      setEditing(null);
      setDeleting(null);
      setName('');
      setSites([]);
      setMessage('Catálogo guardado en Google Sheets.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page acc-page">
      <Link className="text-link" to="/administracion/mantenimiento">
        Volver a Mantenimiento
      </Link>
      <span className="eyebrow">GESTIÓN / ADMINISTRACIÓN</span>
      <h1>Empresas contratistas</h1>
      <p className="page-description">Catálogo de empresas por sede.</p>
      {!catalog.persisted && (
        <p className="acc-notice">
          Catálogo inicial del Excel. Conecta Google con la cuenta del propietario para almacenarlo
          y agregar empresas.{' '}
          <a className="text-link" href="http://localhost:3000/" target="_blank" rel="noreferrer">
            Conectar Google
          </a>
        </p>
      )}
      {error && (
        <p className="acc-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="acc-notice" role="status">
          {message}
        </p>
      )}
      <form
        className="acc-data-surface contractor-form"
        onSubmit={(e) => {
          e.preventDefault();
          void change(editing ? 'edit' : 'add', editing ?? undefined);
        }}
      >
        <h2>{editing ? 'Editar empresa' : 'Agregar empresa'}</h2>
        <label className="acc-field">
          Empresa contratista
          <input required value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        </label>
        <fieldset>
          <legend>Sedes</legend>
          <div className="acc-actions">
            {['Lima', 'Junín'].map((site) => (
              <label key={site} className="acc-checkbox-label">
                <input
                  type="checkbox"
                  checked={sites.includes(site)}
                  onChange={(e) =>
                    setSites(e.target.checked ? [...sites, site] : sites.filter((s) => s !== site))
                  }
                />
                {site}
              </label>
            ))}
          </div>
        </fieldset>
        {duplicate && (
          <p className="acc-error" role="status">
            {duplicate.active === false
              ? 'Esta empresa está desactivada. Reactívala desde el listado.'
              : 'Esta empresa ya está registrada.'}
          </p>
        )}
        <button
          className="button primary"
          disabled={busy || !!duplicate || !name.trim() || !sites.length || !allowed}
        >
          {busy ? 'Guardando…' : 'Guardar empresa'}
        </button>
        {editing && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setEditing(null);
              setName('');
              setSites([]);
            }}
          >
            Cancelar edición
          </button>
        )}
      </form>
      <button
        disabled={busy}
        onClick={() =>
          void catalogRequest()
            .then(setCatalog)
            .catch((e) => setError(e.message))
        }
      >
        Actualizar lista
      </button>
      <label className="acc-field">
        Buscar empresa
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <ul className="contractor-list">
        {catalog.companies
          .filter((c) => c.name.toLocaleLowerCase('es').includes(search.toLocaleLowerCase('es')))
          .map((c) => (
            <li key={c.id}>
              <strong>{c.name}</strong>
              <span>
                {c.sites.join(' · ')} · {c.active === false ? 'Inactiva' : 'Activa'}
              </span>
              <div className="acc-actions">
                <button
                  disabled={busy || !allowed}
                  onClick={() => {
                    setEditing(c.id);
                    setName(c.name);
                    setSites(c.sites);
                  }}
                >
                  Editar
                </button>
                <button
                  disabled={busy || !allowed}
                  onClick={() => void change(c.active === false ? 'activate' : 'deactivate', c.id)}
                >
                  {c.active === false ? 'Reactivar' : 'Desactivar'}
                </button>
                <button disabled={busy || !allowed} onClick={() => setDeleting(c.id)}>
                  Eliminar
                </button>
              </div>
              {deleting === c.id && (
                <div className="acc-notice">
                  <p>
                    ¿Eliminar {c.name}? Si tiene expedientes asociados solo se permitirá
                    desactivarla.
                  </p>
                  <button disabled={busy} onClick={() => void change('delete', c.id)}>
                    Confirmar eliminación
                  </button>
                  <button disabled={busy} onClick={() => setDeleting(null)}>
                    Cancelar
                  </button>
                </div>
              )}
            </li>
          ))}
      </ul>
    </div>
  );
}
