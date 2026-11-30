import { ContractorAdmin } from '../../src/features/contractors/components/ContractorAdmin';
import { AdministrationPage } from '../../src/pages/AdministrationPage';
import { RecordListPage } from '../../src/features/accreditations/pages/RecordListPage';
import { CorrectionWorkspace } from '../../src/features/accreditations/components/CorrectionWorkspace';
import { BrandAdmin } from '../../src/features/brands/components/BrandAdmin';
import { useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider, useSearchParams, useLocation } from 'react-router';
import { PortalLayout } from '../../src/layouts/PortalLayout';
import { RecordWizard } from '../../src/features/accreditations/components/RecordWizard';
import { RecordDetail } from '../../src/features/accreditations/components/RecordDetail';
import { RecordHeader } from '../../src/features/accreditations/components/RecordHeader';
import { SubmissionToast } from '../../src/features/accreditations/components/SubmissionFeedback';
import { AccreditationProgress } from '../../src/features/accreditations/components/AccreditationProgress';
import { AltinaSettings } from '../../src/features/accreditations/components/AltinaSettings';
import { getSnapshot, subscribe } from './session.fixture';
import '../../src/styles/tokens.css';
import '../../src/styles/global.css';
import '../../src/features/accreditations/styles.css';
export function Qa() {
  const records = useSyncExternalStore(subscribe, getSnapshot);
  const [params] = useSearchParams();
  const [message, setMessage] = useState('');
  const location = useLocation();
  if (new URLSearchParams(window.location.search).get('scenario') === 'list')
    return (
      <>
        <p className="acc-notice">QA AISLADO · DATOS DE DEMOSTRACIÓN</p>
        <RecordListPage type="pemp-equipment" />
      </>
    );
  if (location.pathname === '/acreditaciones/pemp/operadores')
    return <RecordListPage type="pemp-operator" />;
  if (location.pathname === '/acreditaciones/pemp/equipos')
    return (
      <div className="page acc-page">
        <h1>Equipos PEMP</h1>
        <p>QA AISLADO · {records.length} expedientes conservados.</p>
      </div>
    );
  if (location.pathname === '/administracion/mantenimiento')
    return <AdministrationPage maintenance />;
  if (location.pathname === '/administracion/contratistas') return <ContractorAdmin />;
  if (location.pathname === '/administracion/marcas') return <BrandAdmin />;
  if (new URLSearchParams(window.location.search).get('scenario') === 'administration')
    return <AdministrationPage />;
  if (new URLSearchParams(window.location.search).get('scenario') === 'maintenance')
    return <AdministrationPage maintenance />;
  if (new URLSearchParams(window.location.search).get('scenario') === 'contractor-admin')
    return <ContractorAdmin />;
  if (new URLSearchParams(window.location.search).get('scenario') === 'brand-admin')
    return <BrandAdmin />;
  if (new URLSearchParams(window.location.search).get('scenario') === 'altina-admin')
    return <AltinaSettings />;
  if (!records[0]) return <p>Cargando fixture…</p>;
  return (
    <div className="page acc-page">
      <p className="acc-notice">QA AISLADO · DATOS DE DEMOSTRACIÓN · No escribe en Google.</p>
      <RecordHeader record={records[0]} editing={false} />
      <AccreditationProgress id={records[0].id} />
      {params.get('editar') === '1' && records[0].status === 'Observado' ? (
        <CorrectionWorkspace record={records[0]} setMessage={setMessage} />
      ) : params.get('editar') === '1' ? (
        <RecordWizard
          record={records[0]}
          onPresented={() => setMessage('Registro enviado correctamente a revisión documental.')}
        />
      ) : (
        <RecordDetail record={records[0]} message={message} setMessage={setMessage} />
      )}
      {message === 'Registro enviado correctamente a revisión documental.' && (
        <SubmissionToast onClose={() => setMessage('')} />
      )}
    </div>
  );
}
const router = createMemoryRouter(
  [{ element: <PortalLayout />, children: [{ path: '*', element: <Qa /> }] }],
  {
    initialEntries: [
      ['draft', 'ready-draft', 'system-draft', 'operator-draft', 'equipment-history'].includes(
        new URLSearchParams(window.location.search).get('scenario') ?? '',
      )
        ? '/acreditaciones/pemp/equipos/qa?editar=1'
        : '/acreditaciones/pemp/equipos/qa',
    ],
  },
);
const root = createRoot(document.getElementById('root')!);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
root.render(<RouterProvider router={router} />);
