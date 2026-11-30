import { useState } from 'react';
import type { Accreditation } from '../domain/models';
import { fieldsFor } from '../domain/fields';
import { generalErrors, validityIssue } from '../domain/rules';
import {
  requestedEquipmentIds,
  trainingScopes,
  trainingEquipmentTypes,
} from '../domain/operatorApproval';
import { updateData } from '../services/session';
import { Fields } from './Fields';
import { OperatorCertificate } from './OperatorCertificate';
import { useAccreditations } from './useAccreditations';
export function OperatorRegistration({
  record,
  showErrors,
}: {
  record: Accreditation;
  showErrors: boolean;
}) {
  const [search, setSearch] = useState('');
  const records = useAccreditations();
  const fields = fieldsFor(record.type),
    errors = showErrors ? generalErrors(record) : {};
  const change = (data: Accreditation['data']) => updateData(record.id, data);
  const ids = requestedEquipmentIds(record.data),
    scopes = trainingScopes(record.data);
  const trainingKeys = [
    'scope',
    'brand',
    'model',
    'trainingEntity',
    'trainingDate',
    'issuedOn',
    'certificateExpiry',
  ];
  return (
    <>
      <section className="acc-data-surface">
        <h3>Datos del operador</h3>
        <Fields
          fields={fields.filter(
            (f) =>
              !trainingKeys.includes(f.key) &&
              !['group', 'pempType', 'registeredOn'].includes(f.key),
          )}
          data={record.data}
          errors={errors}
          onChange={change}
        />
        <p className="acc-meta">Fecha de registro: {record.data.registeredOn}</p>
      </section>
      <section className="acc-data-surface">
        <h3>Capacitación PEMP</h3>
        <Fields
          fields={fields
            .filter((f) => trainingKeys.includes(f.key) && f.key !== 'scope')
            .map((f) =>
              f.key === 'scope'
                ? {
                    ...f,
                    options: [
                      'Brazo articulado',
                      'Telescópico',
                      'Tijera',
                      'Mástil vertical',
                      ...(record.data.scope &&
                      !['Brazo articulado', 'Telescópico', 'Tijera', 'Mástil vertical'].includes(
                        record.data.scope,
                      )
                        ? [record.data.scope]
                        : []),
                    ],
                  }
                : f,
            )}
          data={record.data}
          errors={errors}
          onChange={change}
        />
        <fieldset>
          <legend>Equipos PEMP incluidos en la capacitación *</legend>
          <div className="acc-fields">
            {['Brazo articulado', 'Telescópico', 'Tijera', 'Mástil vertical'].map((value) => (
              <label className="acc-checkbox-label" key={value}>
                <input
                  type="checkbox"
                  checked={trainingEquipmentTypes(record.data).includes(value)}
                  onChange={(e) => {
                    const types = trainingEquipmentTypes(record.data),
                      next = e.target.checked
                        ? [...types, value]
                        : types.filter((s) => s !== value);
                    change({
                      ...record.data,
                      trainingEquipmentTypes: JSON.stringify(next),
                      scope: next[0] ?? '',
                    });
                  }}
                />
                {value}
              </label>
            ))}
          </div>
          {errors.scope && (
            <p className="acc-error">Selecciona el alcance que consta en el certificado.</p>
          )}
        </fieldset>
        <fieldset>
          <legend>Grupos y tipos indicados en el certificado *</legend>
          <p>Selecciona únicamente las combinaciones incluidas en la capacitación.</p>
          <div className="acc-fields">
            {['Grupo A', 'Grupo B'].flatMap((group) =>
              ['Tipo 1', 'Tipo 2', 'Tipo 3'].map((pempType) => (
                <label className="acc-checkbox-label" key={`${group}/${pempType}`}>
                  <input
                    type="checkbox"
                    checked={scopes.some((s) => s.group === group && s.pempType === pempType)}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...scopes, { group, pempType }]
                        : scopes.filter((s) => !(s.group === group && s.pempType === pempType));
                      change({
                        ...record.data,
                        trainingScopes: JSON.stringify(next),
                        group: next[0]?.group ?? '',
                        pempType: next[0]?.pempType ?? '',
                      });
                    }}
                  />
                  {group} · {pempType}
                </label>
              )),
            )}
          </div>
          {(errors.group || errors.pempType) && (
            <p className="acc-error">Selecciona el grupo y tipo que constan en el certificado.</p>
          )}
        </fieldset>
        <p className="acc-meta">
          Si el certificado no indica vencimiento, deja esa fecha vacía: la acreditación será
          indefinida. No se infieren datos que no consten en el documento.
        </p>
      </section>
      <OperatorCertificate record={record} showErrors={showErrors} />
      <section className="acc-data-surface">
        <h3>Equipos PEMP que operará</h3>
        <p>
          Selecciona uno o varios equipos acreditados vigentes. El revisor confirmará la
          compatibilidad con la capacitación.
        </p>
        <label className="acc-field">
          Buscar equipo por código, marca, modelo o serie
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <ul className="contractor-list">
          {records
            .filter(
              (r) =>
                r.type === 'pemp-equipment' &&
                (ids.includes(r.id) || !validityIssue(r)) &&
                `${r.code} ${r.data.brand} ${r.data.model} ${r.data.serial}`
                  .toLocaleLowerCase('es')
                  .includes(search.toLocaleLowerCase('es')),
            )
            .map((r) => (
              <li key={r.id}>
                <label className="acc-checkbox-label">
                  <input
                    type="checkbox"
                    checked={ids.includes(r.id)}
                    disabled={!ids.includes(r.id) && ids.length >= 100}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...ids, r.id]
                        : ids.filter((id) => id !== r.id);
                      change({
                        ...record.data,
                        targetEquipmentIds: JSON.stringify(next),
                        targetEquipmentId: next[0] ?? '',
                      });
                    }}
                  />
                  {[r.code, r.data.brand, r.data.model, r.data.serial].filter(Boolean).join(' · ')}
                </label>
                {validityIssue(r) && (
                  <span className="acc-error">No vigente: {validityIssue(r)}</span>
                )}
              </li>
            ))}
        </ul>
        {!records.some((r) => r.type === 'pemp-equipment' && !validityIssue(r)) && (
          <p>No hay equipos acreditados vigentes disponibles en esta sesión.</p>
        )}
        {!ids.length && (
          <p className="acc-meta">
            Debes asociar al menos un equipo antes de acreditar al operador.
          </p>
        )}
      </section>
    </>
  );
}
