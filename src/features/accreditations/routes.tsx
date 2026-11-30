import { AccreditationHome, FutureAccreditation, PempHome } from './pages/OverviewPages';
import { RecordListPage } from './pages/RecordListPage';
import { NewRecordPage, RecordPage } from './pages/RecordPage';
import { VerificationPage } from './pages/VerificationPage';
import './styles.css';
import { PersistenceBoundary } from './components/PersistenceBoundary';
import { recordPath } from './domain/display';
import type { RouteObject } from 'react-router';
export const accreditationRoutes = [
  { path: '/acreditaciones', element: <AccreditationHome /> },
  { path: '/acreditaciones/pemp', element: <PempHome /> },
  ...(['pemp-equipment', 'pemp-operator'] as const).flatMap((type) => {
    const base = recordPath(type);
    return [
      { path: base, element: <RecordListPage type={type} /> },
      { path: `${base}/nuevo`, element: <NewRecordPage type={type} /> },
      { path: `${base}/:id`, element: <RecordPage type={type} /> },
    ];
  }),
  { path: '/acreditaciones/pemp/verificar', element: <VerificationPage /> },
  { path: '/acreditaciones/:category', element: <FutureAccreditation /> },
].map((route) => ({
  ...route,
  element: <PersistenceBoundary>{route.element}</PersistenceBoundary>,
})) satisfies RouteObject[];
