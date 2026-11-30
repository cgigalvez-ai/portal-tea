import type {
  Accreditation,
  AccreditationDecision,
  AccreditationDocument,
  AccreditationType,
  Evidence,
  Review,
  Role,
  EquipmentOperatorRelation,
} from '../domain/models';
/** Observable client state. Synchronous by design; never pretends to be a backend. */
export interface AccreditationStore {
  list(): Accreditation[];
  get(id: string): Accreditation | undefined;
  save(record: Accreditation): void;
  remove?(id: string): void;
  subscribe(listener: () => void): () => void;
  listRelations(id: string): EquipmentOperatorRelation[];
  addRelation(relation: EquipmentOperatorRelation): void;
}
/** Future server API: implementations must enforce authorization and optimistic concurrency. */
export interface AccreditationRepository {
  list(): Promise<Accreditation[]>;
  get(id: string): Promise<Accreditation | undefined>;
  save(record: Accreditation, expectedVersion: number): Promise<Accreditation>;
  reserveCode(type: AccreditationType): Promise<string>;
}
export interface StorageService {
  upload(
    file: File,
    metadata: Omit<Evidence, 'archivoId' | 'filename' | 'mimeType' | 'size' | 'storageProvider'>,
  ): Promise<Evidence>;
  remove(id: string): Promise<void>;
  replace(id: string, file: File): Promise<Evidence>;
  getMetadata(id: string): Evidence | undefined;
  getDownloadUrl(id: string): string | undefined;
  listByRequirement(expedienteId: string, requirementId: string): Evidence[];
}
/** Adapter keeps resolved URLs/metadata cached for synchronous UI reads. */
export interface SessionDocumentStorage extends StorageService {
  synchronizeMetadata(evidence: Evidence[]): void;
}
export interface AuthorizationService {
  can(role: Role | undefined, decision: AccreditationDecision): boolean;
  isAuthenticated(): boolean;
}
export interface ReviewService {
  decide(record: Accreditation, review: Review): Promise<Accreditation>;
}
export interface AltinaAgentService {
  runs(id: string): readonly import('../domain/altina').AltinaPrevalidationResult[];
  enabled(): boolean;
  refresh(id: string): Promise<void>;
  configure(enabled: boolean): Promise<void>;
}
export interface DocumentGenerationService {
  generate(
    record: Accreditation,
    official: boolean,
  ): Promise<{ blob: Blob; metadata: AccreditationDocument }>;
}
// Future server-side adapters implement these contracts. No client credentials or network calls.
export interface GoogleDriveStorageAdapter extends StorageService {
  readonly provider: 'google-drive';
}
export interface SharePointStorageAdapter extends StorageService {
  readonly provider: 'sharepoint';
}
