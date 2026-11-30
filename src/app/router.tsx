import { AdministrationPage } from '../pages/AdministrationPage';
import { AltinaSettings } from '../features/accreditations/components/AltinaSettings';
import { createBrowserRouter } from 'react-router';
import { PortalLayout } from '../layouts/PortalLayout';
import { HomePage } from '../pages/HomePage';
import { DomainPage } from '../pages/DomainPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { domains } from '../config/portal';
import { accreditationRoutes } from '../features/accreditations/routes';
import { BrandAdmin } from '../features/brands/components/BrandAdmin';
import { ContractorAdmin } from '../features/contractors/components/ContractorAdmin';
import { PersistenceBoundary } from '../features/accreditations/components/PersistenceBoundary';
// Static preview under a subpath (GitHub Pages); the local portal keeps the root basename.
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';
export const router = createBrowserRouter(
  [
    {
      element: <PortalLayout />,
      children: [
        { index: true, element: <HomePage /> },
        ...domains.map((d) => ({
          path: d.path,
          element:
            d.path === '/administracion' ? (
              <PersistenceBoundary>
                <AdministrationPage />
              </PersistenceBoundary>
            ) : (
              <DomainPage />
            ),
        })),
        {
          path: '/administracion/altina',
          element: (
            <PersistenceBoundary>
              <AltinaSettings />
            </PersistenceBoundary>
          ),
        },
        {
          path: '/administracion/marcas',
          element: (
            <PersistenceBoundary>
              <BrandAdmin />
            </PersistenceBoundary>
          ),
        },
        { path: '/administracion/mantenimiento', element: <AdministrationPage maintenance /> },
        {
          path: '/administracion/contratistas',
          element: (
            <PersistenceBoundary>
              <ContractorAdmin />
            </PersistenceBoundary>
          ),
        },
        ...accreditationRoutes,
        { path: '*', element: <NotFoundPage /> },
      ],
    },
  ],
  { basename },
);
