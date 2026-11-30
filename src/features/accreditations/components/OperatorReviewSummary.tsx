import type { Accreditation } from '../domain/models';
import {
  requestedEquipmentIds,
  trainingScopes,
  trainingEquipmentTypes,
} from '../domain/operatorApproval';
import { useAccreditations } from './useAccreditations';
import { displayBrand, visibleStatus } from '../domain/display';
export function OperatorReviewSummary({ record }: { record: Accreditation }) {
  const records = useAccreditations(),
    data = record.submittedSnapshots?.at(-1)?.data ?? record.data;
  return (
    <section className="acc-review-data" aria-label="Datos y alcance del operador">
      <h3>Datos y alcance del operador</h3>
      <dl className="acc-definition">
        {[
          ['Operador', `${data.name} · ${data.identity}`],
          ['Empresa / sede', `${data.company} · ${data.site}`],
          [
            'Capacitación',
            trainingEquipmentTypes(data).join(' · ') || data.scope || 'No identificado',
          ],
          [
            'Grupo / tipo',
            trainingScopes(data)
              .map((s) => `${s.group} · ${s.pempType}`)
              .join(' / ') || 'No identificado',
          ],
          [
            'Marca / modelo',
            [displayBrand(data), data.model].filter(Boolean).join(' · ') ||
              'Sin restricción específica declarada; verificar el certificado',
          ],
          ['Entidad capacitadora', data.trainingEntity || 'Sin indicar'],
          ['Fecha de capacitación', data.trainingDate || 'Sin indicar'],
          ['Emisión', data.issuedOn || 'Sin indicar'],
          ['Vencimiento', data.certificateExpiry || 'Sin vencimiento indicado'],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <h4>Equipos seleccionados para acreditación</h4>
      {!requestedEquipmentIds(data).length ? (
        <p>No hay equipos asociados. Debe corregirse antes de acreditar.</p>
      ) : (
        <ul>
          {requestedEquipmentIds(data).map((id) => {
            const equipment = records.find((r) => r.id === id);
            return (
              <li key={id}>
                {equipment
                  ? [
                      equipment.code,
                      equipment.data.brand,
                      equipment.data.model,
                      equipment.data.serial,
                      visibleStatus(equipment),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : 'Equipo no disponible'}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
