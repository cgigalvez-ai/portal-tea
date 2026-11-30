import type { AuthorizationService, ReviewService, AccreditationRepository } from './contracts';
export const authorization: AuthorizationService = {
  isAuthenticated: () => false,
  can: () => false,
};
export const reviewService: ReviewService = {
  decide: async () => {
    throw new Error('Revisión oficial pendiente de autenticación y backend.');
  },
};
export const remoteRepository: AccreditationRepository = {
  list: async () => {
    throw new Error('Almacenamiento permanente pendiente de integración.');
  },
  get: async () => {
    throw new Error('Almacenamiento permanente pendiente de integración.');
  },
  save: async () => {
    throw new Error('Almacenamiento permanente pendiente de integración.');
  },
  reserveCode: async () => {
    throw new Error('Código definitivo pendiente de backend transaccional.');
  },
};
