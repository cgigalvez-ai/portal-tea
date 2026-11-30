import { useState } from 'react';
import { Link } from 'react-router';
import { useAccreditations } from '../components/useAccreditations';
import { verifyQualification } from '../domain/compatibility';
import { recordName } from '../domain/display';
export function VerificationPage() {
  const records = useAccreditations();
  const [equipmentId, setEquipmentId] = useState('');
  const [operatorId, setOperatorId] = useState('');
  const [checked, setChecked] = useState(false);
  const [search, setSearch] = useState('');
  const equipment = records.find((r) => r.id === equipmentId);
  const operator = records.find((r) => r.id === operatorId);
  const result = checked && equipment && operator ? verifyQualification(equipment, operator) : null;
  return (
    <div className="page acc-page">
      <span className="eyebrow">ACREDITACIONES / PEMP</span>
      <h1>Verificar Habilitación PEMP</h1>
      <p className="page-description">
        Equipo acreditado + operador acreditado + compatibilidad validada.
      </p>
      <p className="acc-notice">
        Consulta de los expedientes cargados. No constituye habilitación operativa oficial.
      </p>
      <label className="acc-field">
        Buscar por código, identidad, marca o modelo
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <div className="acc-fields">
        {(['pemp-equipment', 'pemp-operator'] as const).map((type) => (
          <label className="acc-field" key={type}>
            {type === 'pemp-equipment' ? 'Equipo' : 'Operador'}
            <select
              value={type === 'pemp-equipment' ? equipmentId : operatorId}
              onChange={(e) => {
                (type === 'pemp-equipment' ? setEquipmentId : setOperatorId)(e.target.value);
                setChecked(false);
              }}
            >
              <option value="">Seleccionar expediente</option>
              {records
                .filter(
                  (r) =>
                    r.type === type &&
                    (r.id === equipmentId ||
                      r.id === operatorId ||
                      JSON.stringify(r.data)
                        .toLocaleLowerCase('es')
                        .includes(search.toLocaleLowerCase('es'))),
                )
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {recordName(r)} · {r.status}
                  </option>
                ))}
            </select>
          </label>
        ))}
      </div>
      <button
        className="button primary"
        disabled={!equipment || !operator}
        onClick={() => setChecked(true)}
      >
        Verificar habilitación
      </button>
      {result && (
        <section className="acc-result" role="status">
          <h2>{result.result}</h2>
          <ul>
            {result.reasons.map((reason, index) => (
              <li key={`${index}-${reason}`}>{reason}</li>
            ))}
          </ul>
          <dl className="acc-definition">
            {['group', 'pempType', 'brand', 'model'].map((key, i) => (
              <div key={key}>
                <dt>{['Grupo', 'Tipo', 'Marca', 'Modelo'][i]}</dt>
                <dd>
                  Equipo: {equipment?.data[key] || 'Sin definir'} / Operador:{' '}
                  {operator?.data[key] || 'Sin definir'}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <p className="acc-meta">
        La falta de información o de reglas de compatibilidad validadas requiere revisión técnica.
        No se infieren autorizaciones.
      </p>
      <Link className="text-link" to="/acreditaciones/pemp">
        Volver a PEMP
      </Link>
    </div>
  );
}
