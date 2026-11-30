import { useState } from 'react';
import { Link } from 'react-router';
import { useBrands } from './useBrands';
import { brandRequest } from '../services/catalog';
export function BrandAdmin() {
  const { catalog, setCatalog, error, setError, status } = useBrands();
  const [name, setName] = useState(''),
    [editing, setEditing] = useState<string | null>(null),
    [search, setSearch] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [deleting, setDeleting] = useState<string | null>(null);
  async function change(action: string, id?: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      setCatalog(await brandRequest({ action, id, name, expectedVersion: catalog.version }));
      setEditing(null);
      setName('');
      setDeleting(null);
      setMessage('Catálogo guardado en Google Sheets.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setBusy(false);
    }
  }
  const norm = (value: string) =>
    value.trim().normalize('NFKC').replace(/\s+/g, ' ').toLocaleLowerCase('es');
  const duplicate = name.trim()
    ? catalog.brands.find(
        (b) => b.id !== editing && [b.name, ...b.aliases].some((n) => norm(n) === norm(name)),
      )
    : undefined;
  const allowed =
    status.phase === 'ready' &&
    status.canWrite &&
    status.actor?.canReviewPilot &&
    !!catalog.version;
  return (
    <div className="page acc-page">
      <Link className="text-link" to="/administracion/mantenimiento">
        Volver a Mantenimiento
      </Link>
      <span className="eyebrow">GESTIÓN / ADMINISTRACIÓN</span>
      <h1>Marcas de equipos PEMP</h1>
      <p>
        Las marcas utilizadas pueden desactivarse. Los expedientes y certificados históricos
        conservan sus datos.
      </p>
      {!catalog.persisted && (
        <p className="acc-notice">
          Catálogo inicial. Se almacenará en Google Sheets al guardar el primer cambio.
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
      <button
        disabled={busy}
        onClick={() =>
          void brandRequest()
            .then((data) => {
              setCatalog(data);
              setError('');
            })
            .catch((e) => setError(e.message))
        }
      >
        Actualizar lista
      </button>
      <form
        className="acc-data-surface"
        onSubmit={(e) => {
          e.preventDefault();
          void change(editing ? 'edit' : 'add', editing ?? undefined);
        }}
      >
        <h2>{editing ? 'Editar marca' : 'Agregar marca'}</h2>
        <label className="acc-field">
          Nombre de la marca
          <input
            required
            minLength={2}
            maxLength={100}
            value={name}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {duplicate && (
          <p className="acc-error" role="status">
            {duplicate.active
              ? 'Esta marca ya está registrada.'
              : 'Esta marca está desactivada. Puedes reactivarla desde el listado.'}
          </p>
        )}
        <div className="acc-actions">
          <button
            className="button primary"
            disabled={busy || !allowed || !!duplicate || name.trim().length < 2}
          >
            {busy ? 'Guardando…' : 'Guardar marca'}
          </button>
          {editing && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setEditing(null);
                setName('');
              }}
            >
              Cancelar edición
            </button>
          )}
        </div>
      </form>
      <label className="acc-field">
        Buscar marca
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <ul className="contractor-list">
        {catalog.brands
          .filter((b) => b.name.toLocaleLowerCase('es').includes(search.toLocaleLowerCase('es')))
          .map((b) => (
            <li key={b.id}>
              <strong>{b.name}</strong>
              <span>{b.active ? 'Activa' : 'Inactiva'}</span>
              <div className="acc-actions">
                <button
                  disabled={busy || !allowed}
                  onClick={() => {
                    setEditing(b.id);
                    setName(b.name);
                  }}
                >
                  Editar
                </button>
                <button
                  disabled={busy || !allowed}
                  onClick={() => void change(b.active ? 'deactivate' : 'activate', b.id)}
                >
                  {b.active ? 'Desactivar' : 'Activar'}
                </button>
                <button disabled={busy || !allowed} onClick={() => setDeleting(b.id)}>
                  Eliminar
                </button>
              </div>
              {deleting === b.id && (
                <div className="acc-notice">
                  <p>
                    ¿Eliminar {b.name}? Si tiene uso en expedientes, solo se permitirá desactivarla.
                  </p>
                  <button disabled={busy} onClick={() => void change('delete', b.id)}>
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
      {!catalog.brands.some((b) =>
        b.name.toLocaleLowerCase('es').includes(search.toLocaleLowerCase('es')),
      ) && <p>No se encontraron marcas.</p>}
    </div>
  );
}
