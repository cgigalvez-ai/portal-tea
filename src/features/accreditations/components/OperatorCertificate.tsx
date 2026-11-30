import type { Accreditation } from '../domain/models';
import { EvidenceUpload } from './EvidenceUpload';
import { requirementErrors } from '../domain/rules';
export function OperatorCertificate({
  record,
  showErrors = false,
}: {
  record: Accreditation;
  showErrors?: boolean;
}) {
  return (
    <section className="acc-data-surface" aria-label="Certificado de capacitación PEMP">
      <h3>Certificado de capacitación PEMP</h3>
      <p>Adjunta el certificado. Es indispensable para enviar el registro a evaluación.</p>
      {record.requirementsSnapshot.map((r) => (
        <div key={r.id}>
          {r.evidence.map((slot) => (
            <EvidenceUpload
              key={slot.id}
              recordId={record.id}
              requirementId={r.id}
              slot={{ ...slot, label: 'Certificado de capacitación PEMP' }}
              evidence={record.evidence.find(
                (e) => !e.archived && e.requisitoId === r.id && e.slotId === slot.id,
              )}
            />
          ))}
          {showErrors &&
            requirementErrors(record, r).map((error) => (
              <p className="acc-error" role="alert" key={error}>
                {error}
              </p>
            ))}
        </div>
      ))}
    </section>
  );
}
