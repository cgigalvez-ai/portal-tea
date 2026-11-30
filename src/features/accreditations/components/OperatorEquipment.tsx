import { Link } from 'react-router';
import type { Accreditation } from '../domain/models';
import { verifyQualification } from '../domain/compatibility';
import { useAccreditations } from './useAccreditations';
import { visibleStatus } from '../domain/display';
export function OperatorEquipment({ record }: { record: Accreditation }) {
  const records = useAccreditations();
  if (record.type !== 'pemp-operator' || record.status !== 'Acreditado') return null;
  return (
    <section className="acc-review-data" aria-label="Equipos autorizados del operador">
      <h3>Operador acreditado</h3>
      <p>
        Vigencia:{' '}
        {record.validity?.expiresAt
          ? new Date(record.validity.expiresAt).toLocaleDateString('es-PE')
          : 'Indefinida (certificado sin vencimiento)'}
      </p>
      <h4>Equipos para los que está acreditado</h4>
      {!record.operatorAuthorizations?.length ? (
        <p>No hay asociaciones autorizadas registradas.</p>
      ) : (
        <ul>
          {record.operatorAuthorizations.map((a) => {
            const equipment = records.find((r) => r.id === a.equipmentId);
            const result = equipment
              ? verifyQualification(equipment, record)
              : { result: 'NO HABILITADO', reasons: ['Equipo no disponible.'] };
            return (
              <li key={a.equipmentId}>
                <strong>{a.equipmentCode}</strong> ·{' '}
                {equipment
                  ? [equipment.data.brand, equipment.data.model, equipment.data.serial].join(' · ')
                  : 'Equipo no disponible'}
                <p>
                  {equipment && visibleStatus(equipment)} · {result.result}
                </p>
                {result.result !== 'HABILITADO' && <p>{result.reasons.join(' ')}</p>}
                {equipment && (
                  <Link className="text-link" to={`/acreditaciones/pemp/equipos/${equipment.id}`}>
                    Consultar equipo
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
