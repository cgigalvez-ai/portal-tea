import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Accreditation } from '../../src/features/accreditations/domain/models';
import { CertificatePanel } from '../../src/features/accreditations/components/CertificatePanel';
import '../../src/styles/tokens.css';
import '../../src/styles/global.css';
import '../../src/features/accreditations/styles.css';
export function CertificateQa() {
  const [record, setRecord] = useState<Accreditation>();
  useEffect(() => {
    void fetch('/__qa/certificate-record')
      .then((r) => r.json())
      .then(setRecord);
  }, []);
  return (
    <main className="page acc-page">
      <p className="acc-notice">
        QA AISLADO · DATOS DE DEMOSTRACIÓN · No escribe en Google. El PDF de esta prueba es un
        BORRADOR.
      </p>
      <h1>Documento de acreditación</h1>
      {record ? <CertificatePanel record={record} /> : <p>Cargando ejemplo…</p>}
    </main>
  );
}
const root = createRoot(document.getElementById('root')!);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
root.render(<CertificateQa />);
