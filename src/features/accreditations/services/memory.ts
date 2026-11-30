import type { Accreditation, EquipmentOperatorRelation, Evidence } from '../domain/models';
import { fileError } from '../domain/rules.ts';
import type { AccreditationStore, SessionDocumentStorage } from './contracts';

/** Per-instance session infrastructure. No React, network or permanent persistence. */
export function createMemoryInfrastructure() {
  const records = new Map<string, Accreditation>();
  let snapshot: Accreditation[] = [];
  let relations: EquipmentOperatorRelation[] = [];
  const listeners = new Set<() => void>();
  const metadataCache = new Map<string, Evidence>();
  const binaries = new Map<string, { file: File; metadata: Evidence; url: string }>();
  const store: AccreditationStore = {
    list: () => snapshot,
    get: (id) => records.get(id),
    save: (record) => {
      records.set(record.id, record);
      snapshot = [...records.values()];
      listeners.forEach((fn) => fn());
    },
    remove: (id) => {
      records.delete(id);
      snapshot = [...records.values()];
      listeners.forEach((fn) => fn());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    listRelations: (id) => relations.filter((r) => r.equipmentId === id || r.operatorId === id),
    addRelation: (relation) => {
      relations = [...relations, relation];
    },
  };
  const storage: SessionDocumentStorage = {
    upload: async (file, metadata) => {
      const error = fileError(file, undefined, {
        requirementId: metadata.requisitoId,
        slotId: metadata.slotId,
      });
      if (error) throw new Error(error);
      const archivoId = crypto.randomUUID();
      const evidence: Evidence = {
        ...metadata,
        archivoId,
        filename: file.name,
        mimeType: file.type,
        size: file.size,
        storageProvider: 'memory-session',
      };
      binaries.set(archivoId, { file, metadata: evidence, url: URL.createObjectURL(file) });
      return evidence;
    },
    remove: async (id) => {
      const item = binaries.get(id);
      if (item) {
        URL.revokeObjectURL(item.url);
        binaries.delete(id);
      }
    },
    replace: async (id, file) => {
      const previous = binaries.get(id);
      if (!previous) throw new Error('Archivo temporal no disponible.');
      return storage.upload(file, { ...previous.metadata, version: previous.metadata.version + 1 });
    },
    getMetadata: (id) => binaries.get(id)?.metadata ?? metadataCache.get(id),
    getDownloadUrl: (id) =>
      binaries.get(id)?.url ??
      (metadataCache.get(id)?.externalFileId ? `/api/persistence/files/${id}` : undefined),
    listByRequirement: (id, rid) =>
      [...binaries.values()]
        .map((v) => v.metadata)
        .filter((v) => v.expedienteId === id && v.requisitoId === rid),
    synchronizeMetadata: (evidence) => {
      for (const item of evidence) {
        metadataCache.set(item.archivoId, { ...item });
        const binary = binaries.get(item.archivoId);
        if (binary) binary.metadata = { ...item };
      }
    },
  };
  return {
    store,
    storage,
    getFile: (id: string) => binaries.get(id)?.file,
    hydrate: (incoming: Accreditation[], incomingRelations: EquipmentOperatorRelation[]) => {
      records.clear();
      for (const record of incoming) {
        records.set(record.id, record);
        storage.synchronizeMetadata(record.evidence);
      }
      relations = incomingRelations;
      snapshot = [...records.values()];
      listeners.forEach((fn) => fn());
    },
    dispose: () => {
      for (const item of binaries.values()) URL.revokeObjectURL(item.url);
      binaries.clear();
      metadataCache.clear();
      records.clear();
      relations = [];
      snapshot = [];
      listeners.forEach((fn) => fn());
      listeners.clear();
    },
  };
}
