import type { Accreditation } from './models';
import { displayBrand } from './display.ts';
const normalize = (s: string) => s.trim().normalize('NFKC').toLocaleLowerCase('es');
/** Physical equipment identity, independent of company, model, dossier and accreditation. */
export function equipmentIdentityKey(record: Pick<Accreditation, 'type' | 'data'>) {
  const brand = displayBrand(record.data),
    serial = record.data.serial;
  if (record.type !== 'pemp-equipment' || !brand?.trim() || brand === 'Otro' || !serial?.trim())
    return undefined;
  return JSON.stringify([normalize(brand), normalize(serial)]);
}
export function equipmentHistory(record: Accreditation, records: readonly Accreditation[]) {
  const key = equipmentIdentityKey(record);
  return key ? records.filter((r) => r.id !== record.id && equipmentIdentityKey(r) === key) : [];
}
export function findDuplicate(record: Accreditation, records: readonly Accreditation[]) {
  return records.find(
    (a) =>
      a.id !== record.id &&
      a.type === record.type &&
      (record.type === 'pemp-operator'
        ? !!record.data.identity &&
          normalize(a.data.identity ?? '') === normalize(record.data.identity)
        : !!equipmentIdentityKey(record) &&
          equipmentIdentityKey(a) === equipmentIdentityKey(record)),
  );
}
