import type { PilotWorkflow } from './reviewWorkflow';
export type AccreditationType = 'pemp-equipment' | 'pemp-operator';
export const accreditationStatuses = [
  'Borrador',
  'Presentado',
  'En prevalidación',
  'Observado',
  'Subsanación presentada',
  'Conforme documentalmente',
  'En revisión humana',
  'Aprobado',
  'Acreditado',
  'Rechazado',
  'Suspendido',
  'Vencido',
] as const;
export type AccreditationStatus = (typeof accreditationStatuses)[number];
export type Answer =
  'Cumple' | 'No cumple' | 'No aplica' | 'Solución alternativa o excepción técnica';
export type DataFields = Record<string, string>;
export interface Equipment {
  brand: string;
  model: string;
  serial: string;
}
export interface PempEquipment extends Equipment {
  group: string;
  pempType: string;
  capacity: number;
  height: number;
  equipmentType: string;
}
export interface Operator {
  name: string;
  identity: string;
  company: string;
}
export interface PempOperator extends Operator {
  scope: string;
  group: string;
  pempType: string;
  brand?: string;
  model?: string;
}
export interface EvidenceSlot {
  id: string;
  label: string;
  format?: 'pdf' | 'image';
}
export interface Requirement {
  id: string;
  section: string;
  title: string;
  text: string;
  allowNA?: boolean;
  proposed?: string;
  evidence: EvidenceSlot[];
  naEvidence?: EvidenceSlot[];
  extra?: 'new-equipment' | 'anchor';
  declaration?: boolean;
  personalSystem?: boolean;
}
export interface RequirementVersion {
  id: string;
  type: AccreditationType;
  requirements: Requirement[];
}
export interface RequirementResponse {
  answer?: Answer;
  justification: string;
  extra: string;
  declaredBy?: string;
  declaredAt?: string;
  expedienteId?: string;
  systemConfiguration?: 'restraint' | 'combined';
  alternativeDescription?: string;
  declarationAccepted?: boolean;
  alternativeEvidenceCount?: number;
  exposedEdge?: boolean;
}
export interface Evidence {
  expedienteId: string;
  requisitoId: string;
  slotId: string;
  archivoId: string;
  filename: string;
  mimeType: string;
  size: number;
  uploadedBy: string;
  uploadedAt: string;
  storageProvider: string;
  externalFileId?: string;
  version: number;
  archived: boolean;
}
export type AccreditationDecision =
  'Aprobar' | 'Observar' | 'Solicitar subsanación' | 'Rechazar' | 'Suspender';
export type Role = 'SOLICITANTE' | 'CALIFICADO_TEA' | 'ADMINISTRADOR';
export interface Review {
  reviewerId: string;
  reviewerName: string;
  reviewerRole: Role;
  date: string;
  time: string;
  decision: AccreditationDecision;
  comments: string;
  expedienteVersion: number;
}
export interface ReviewObservation {
  correctionRequests?: {
    text: string;
    at: string;
    actor: { subject: string; name: string; email: string };
    version: number;
  }[];
  createdAt?: string;
  createdBy?: { subject: string; name: string; email: string };
  contentVersion?: number;
  replyHistory?: NonNullable<ReviewObservation['reply']>[];
  reply?: {
    automatic?: boolean;
    changes?: string[];
    text: string;
    at: string;
    actor: { subject: string; name: string; email: string };
    version: number;
  };
  resolution?: {
    text: string;
    at: string;
    actor: { subject: string; name: string; email: string };
    version: number;
  };
  id: string;
  requirementId?: string;
  text: string;
  resolved: boolean;
}
export interface AccreditationDocument {
  id: string;
  code?: string;
  version: number;
  issuedAt: string;
  verificationCode?: string;
  verificationUrl?: string;
  qrPayload?: string;
  draft: boolean;
}
export interface EquipmentOperatorRelation {
  id: string;
  equipmentId: string;
  operatorId: string;
  createdAt: string;
}
export interface AuditEvent {
  id: string;
  at: string;
  actor: string;
  action: string;
  version: number;
  detail?: string;
}
export interface Accreditation {
  operatorAuthorizations?: {
    equipmentId: string;
    equipmentVersion: number;
    equipmentCode: string;
    approvedAt: string;
    approvedBy: string;
  }[];
  workflow?: PilotWorkflow;
  id: string;
  code?: string;
  type: AccreditationType;
  requirementsVersion: string;
  requirementsSnapshot: Requirement[];
  data: DataFields;
  responses: Record<string, RequirementResponse>;
  evidence: Evidence[];
  status: AccreditationStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
  reviews: Review[];
  observations: ReviewObservation[];
  history: AuditEvent[];
  documents: AccreditationDocument[];
  validity?: {
    accreditedAt: string;
    expiresAt?: string;
    expiryPolicyConfirmed: boolean;
    approvedBy: string;
    approvedAt: string;
  };
  compatibilityValidated?: boolean;
  operatingRestrictions?: string[];
  submittedSnapshots?: {
    id?: string;
    version: number;
    capturedAt: string;
    data: DataFields;
    responses: Record<string, RequirementResponse>;
    evidence: Evidence[];
  }[];
}

// Deliberately excludes identity documents, evidence and internal review information.
export interface PublicAccreditationVerification {
  code: string;
  type: AccreditationType;
  subject: string;
  status: AccreditationStatus;
  accreditedAt?: string;
  expiresAt?: string;
}
