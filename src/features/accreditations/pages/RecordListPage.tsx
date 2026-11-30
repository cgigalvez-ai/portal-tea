import { accreditationStatuses } from '../domain/models';
import { verifyQualification } from '../domain/compatibility';
import { PersistenceNotice } from '../components/PersistenceBoundary';
import { useState } from 'react';
import { Link } from 'react-router';
import type { AccreditationType } from '../domain/models';
import { useAccreditations } from '../components/useAccreditations';
import {
  displayBrand,
  statusTone,
  recordPath,
  visibleStatus,
  equipmentVisibleStatuses,
} from '../domain/display';
export function RecordListPage({ type }: { type: AccreditationType }) {
  const allRecords = useAccreditations();
  const records = allRecords.filter((r) => r.type === type);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [site, setSite] = useState('');
  const [company, setCompany] = useState('');
  const [validity, setValidity] = useState('');
  const filtered = records.filter(
    (a) =>
      JSON.stringify([
        a.code,
        a.id,
        ...Object.values(a.data),
        ...(a.operatorAuthorizations ?? []).map((link) => {
          const equipment = allRecords.find((r) => r.id === link.equipmentId);
          return [
            link.equipmentCode,
            equipment?.data.brand,
            equipment?.data.model,
            equipment?.data.serial,
          ];
        }),
      ])
        .toLocaleLowerCase('es')
        .includes(search.toLocaleLowerCase('es')) &&
      (!status || visibleStatus(a) === status) &&
      (!site || a.data.site === site) &&
      (!company || a.data.company === company) &&
      (!validity ||
        (validity === 'Sin definir'
          ? !a.validity
          : a.validity?.expiresAt
            ? a.validity.expiresAt < new Date().toISOString().slice(0, 10) ===
              (validity === 'Vencido')
            : validity === 'Vigente' &&
              a.status === 'Acreditado' &&
              !!a.validity?.expiryPolicyConfirmed)),
  );
  return (
    <div className="page acc-page">
      <span className="eyebrow">ACREDITACIONES / PEMP</span>
      <div className="acc-heading">
        <h1>{type === 'pemp-equipment' ? 'Equipos PEMP' : 'Operadores PEMP'}</h1>
        <Link className="button primary acc-new-record" to={`${recordPath(type)}/nuevo`}>
          Nuevo expediente
        </Link>
      </div>
      <PersistenceNotice />
      <div className="acc-filters">
        <label>
          Buscar por código, identidad o datos
          <input value={search} onChange={(e) => setSearch(e.target.value)} type="search" />
        </label>
        <label>
          Estado
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todos</option>
            {(type === 'pemp-equipment' ? equipmentVisibleStatuses : accreditationStatuses).map(
              (s) => (
                <option key={s}>{s}</option>
              ),
            )}
          </select>
        </label>
        <label>
          Sede
          <select value={site} onChange={(e) => setSite(e.target.value)}>
            <option value="">Todas</option>
            <option>Lima</option>
            <option>Junín</option>
          </select>
        </label>
        <label>
          Empresa
          <select value={company} onChange={(e) => setCompany(e.target.value)}>
            <option value="">Todas</option>
            {[...new Set(records.map((r) => r.data.company).filter(Boolean))].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Vigencia
          <select value={validity} onChange={(e) => setValidity(e.target.value)}>
            <option value="">Todas</option>
            <option>Sin definir</option>
            <option>Vigente</option>
            <option>Vencido</option>
          </select>
        </label>
      </div>
      {!filtered.length ? (
        <div className="acc-empty">
          <h2>No hay expedientes para mostrar</h2>
          <p>
            Crea un expediente o ajusta los filtros. Guarda el borrador para conservar sus datos.
          </p>
        </div>
      ) : (
        <div
          className="acc-table-scroll"
          role="region"
          aria-label="Listado de expedientes, desplázate horizontalmente para ver todas las columnas"
          tabIndex={0}
        >
          <p className="acc-table-hint">
            Desliza la tabla hacia los lados para ver todas las columnas y consultar el expediente.
          </p>
          <table className="acc-record-table">
            <caption>
              {filtered.length} {filtered.length === 1 ? 'expediente' : 'expedientes'}
              {filtered.length !== records.length ? ` de ${records.length}` : ''}
            </caption>
            <thead>
              <tr>
                {type === 'pemp-equipment' && <th scope="col">Código de acreditación</th>}
                <th scope="col">{type === 'pemp-equipment' ? 'Marca / Modelo' : 'Operador'}</th>
                <th scope="col">{type === 'pemp-equipment' ? 'N.º de serie' : 'Documento'}</th>
                <th scope="col">Empresa</th>
                <th scope="col">Sede</th>
                <th scope="col">Estado</th>
                <th scope="col">Vigente hasta</th>
                {type === 'pemp-operator' && <th scope="col">Equipos acreditados</th>}
                <th scope="col">Acción</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <tr key={a.id}>
                  {type === 'pemp-equipment' && (
                    <td>
                      <strong>{a.code || 'Sin asignar'}</strong>
                    </td>
                  )}
                  <td>
                    {type === 'pemp-equipment'
                      ? [displayBrand(a.data), a.data.model].filter(Boolean).join(' / ') ||
                        'Equipo sin identificar'
                      : a.data.name || 'Operador sin identificar'}
                  </td>
                  <td>
                    {(type === 'pemp-equipment' ? a.data.serial : a.data.identity) || 'Pendiente'}
                  </td>
                  <td>{a.data.company || 'Pendiente'}</td>
                  <td>{a.data.site || 'Pendiente'}</td>
                  <td>
                    <span className={`acc-status acc-status--${statusTone(visibleStatus(a))}`}>
                      {visibleStatus(a)}
                    </span>
                  </td>
                  <td>
                    {a.validity?.expiresAt
                      ? new Date(a.validity.expiresAt).toLocaleDateString('es-PE')
                      : a.type === 'pemp-operator' && a.status === 'Acreditado'
                        ? 'Indefinida'
                        : '—'}
                  </td>
                  {type === 'pemp-operator' && (
                    <td>
                      {a.operatorAuthorizations?.length ? (
                        <ul>
                          {a.operatorAuthorizations.map((link) => {
                            const equipment = allRecords.find((r) => r.id === link.equipmentId);
                            return (
                              <li key={link.equipmentId}>
                                <Link to={`/acreditaciones/pemp/equipos/${link.equipmentId}`}>
                                  {link.equipmentCode}
                                </Link>{' '}
                                ·{' '}
                                {equipment
                                  ? [
                                      equipment.data.brand,
                                      equipment.data.model,
                                      equipment.data.serial,
                                    ].join(' / ')
                                  : 'Equipo no disponible'}
                                <br />
                                {equipment
                                  ? verifyQualification(equipment, a).result
                                  : 'NO HABILITADO'}
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        'Sin asociaciones acreditadas'
                      )}
                    </td>
                  )}
                  <td>
                    <Link
                      className="text-link"
                      aria-label={`Consultar expediente de ${a.data.serial || a.data.name || 'equipo sin identificar'}`}
                      to={`${recordPath(type)}/${a.id}`}
                    >
                      Consultar expediente
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Link className="text-link" to="/acreditaciones/pemp">
        Volver a PEMP
      </Link>
    </div>
  );
}
