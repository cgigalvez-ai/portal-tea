/** Preserve Ñ while removing accent marks from Spanish names and positions. */
export function uppercaseWithoutAccents(value: string) {
  return value
    .toLocaleUpperCase('es')
    .normalize('NFD')
    .replace(/N\u0303/g, 'Ñ')
    .replace(/\p{M}/gu, '')
    .normalize('NFC');
}

/** A comma is a decimal separator, never a thousands separator. */
export function decimalInput(value: string, previous: string) {
  const normalized = value.replace(/,/g, '.');
  if (!/^\d*(?:\.\d*)?$/.test(normalized)) return previous;
  const [integer, fraction] = normalized.split('.');
  return fraction === undefined ? integer : `${integer}.${fraction.slice(0, 1)}`;
}
