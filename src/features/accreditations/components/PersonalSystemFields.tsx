import type { Accreditation, RequirementResponse } from '../domain/models';
import {
  alternativeAnswer,
  annexBRecommendation,
  personalSystemDeclaration,
} from '../domain/annexB';
export function PersonalSystemFields({
  record,
  response,
  change,
}: {
  record: Accreditation;
  response: RequirementResponse;
  change: (patch: Partial<RequirementResponse>) => void;
}) {
  const anchor = record.responses['PEMP-EQ-II-06A']?.extra ?? '';
  const recommendation = annexBRecommendation(
    record.data,
    anchor,
    response.systemConfiguration,
    response.exposedEdge,
  );
  const edgeOption = recommendation?.allowsExposedEdge;
  return (
    <>
      <p className="acc-notice">
        {record.data.group || 'Grupo pendiente'} · {record.data.pempType || 'Tipo pendiente'} ·{' '}
        {anchor || 'Anclaje pendiente'}
      </p>
      <section aria-label="Recomendación técnica según Anexo B">
        <h4>Recomendación técnica según Anexo B</h4>
        {recommendation ? (
          <>
            <p>{recommendation.system}</p>
            <p>{recommendation.conditions}</p>
            <p>
              Para detención:{' '}
              {recommendation.srl === 'srl-class-1'
                ? 'SRL-P Clase 1, únicamente con anclaje superior e instrucciones compatibles del fabricante.'
                : recommendation.position === 'above'
                  ? 'SRL-P Clase 2 para exposición a borde.'
                  : 'SRL-P Clase 2 para anclaje inferior al dorsal.'}
            </p>
          </>
        ) : (
          <p>
            Completa los datos del equipo y la ubicación del anclaje para consultar la
            recomendación.
          </p>
        )}
      </section>
      {response.answer === 'Cumple' && (
        <label className="acc-field">
          Configuración aplicable según la tarea y el fabricante
          <select
            required
            value={
              response.systemConfiguration === 'combined' && response.exposedEdge
                ? 'combined-edge'
                : (response.systemConfiguration ?? '')
            }
            onChange={(e) =>
              change({
                systemConfiguration: (e.target.value === 'combined-edge'
                  ? 'combined'
                  : e.target.value) as RequirementResponse['systemConfiguration'],
                exposedEdge: e.target.value === 'combined-edge',
                declarationAccepted: false,
              })
            }
          >
            <option value="">Seleccionar</option>
            <option value="restraint">Restricción — arnés y eslinga corta/regulable</option>
            <option value="combined">Restricción + detención — arnés, eslinga y SRL-P</option>
            {edgeOption && (
              <option value="combined-edge">
                Restricción + detención con borde expuesto — SRL-P Clase 2
              </option>
            )}
          </select>
        </label>
      )}
      {response.answer === alternativeAnswer && (
        <>
          <p className="acc-notice">
            Pendiente de decisión humana. Altina no aprueba la solución alternativa.
          </p>
          <label className="acc-field">
            Descripción del sistema/equipo propuesto
            <textarea
              required
              rows={2}
              value={response.alternativeDescription ?? ''}
              onChange={(e) =>
                change({ alternativeDescription: e.target.value, declarationAccepted: false })
              }
            />
          </label>
          <label className="acc-field">
            Justificación técnica
            <textarea
              required
              rows={2}
              value={response.justification}
              onChange={(e) =>
                change({ justification: e.target.value, declarationAccepted: false })
              }
            />
          </label>
          <div className="acc-actions">
            <button
              type="button"
              disabled={(response.alternativeEvidenceCount ?? 1) >= 5}
              onClick={() =>
                change({
                  alternativeEvidenceCount: (response.alternativeEvidenceCount ?? 1) + 1,
                  declarationAccepted: false,
                })
              }
            >
              Añadir otra fotografía
            </button>
            {(response.alternativeEvidenceCount ?? 1) > 1 && (
              <button
                type="button"
                onClick={() =>
                  change({
                    alternativeEvidenceCount: (response.alternativeEvidenceCount ?? 1) - 1,
                    declarationAccepted: false,
                  })
                }
              >
                Quitar última fotografía
              </button>
            )}
          </div>
        </>
      )}
      {['Cumple', alternativeAnswer].includes(response.answer ?? '') && (
        <>
          <p>{personalSystemDeclaration}</p>
          <label className="acc-checkbox-label">
            <input
              type="checkbox"
              required
              checked={response.declarationAccepted === true}
              onChange={(e) => change({ declarationAccepted: e.target.checked })}
            />
            He leído y acepto la declaración anterior.
          </label>
        </>
      )}
    </>
  );
}
