import type { AccreditationType } from './models';
export interface Field {
  key: string;
  label: string;
  required?: boolean;
  type?: 'text' | 'number' | 'date' | 'email';
  options?: string[];
}
const groups = ['Grupo A', 'Grupo B'];
const types = ['Tipo 1', 'Tipo 2', 'Tipo 3'];
const common: Field[] = [
  { key: 'site', label: 'Sede', required: true, options: ['Lima', 'Junín'] },
  { key: 'company', label: 'Empresa contratista', required: true },
];
export const fieldsFor = (type: AccreditationType): Field[] =>
  type === 'pemp-equipment'
    ? [
        ...common,
        { key: 'registrant', label: 'Persona que registra', required: true },
        { key: 'identity', label: 'DNI', required: true },
        { key: 'position', label: 'Cargo', required: true },
        {
          key: 'equipmentType',
          label: 'Tipo de equipo PEMP',
          required: true,
          options: ['Brazo articulado', 'Telescópico', 'Tijera', 'Mástil vertical', 'Otro'],
        },
        { key: 'group', label: 'Clasificación', required: true, options: groups },
        { key: 'pempType', label: 'Tipo', required: true, options: types },
        { key: 'brand', label: 'Marca', required: true },
        { key: 'model', label: 'Modelo', required: true },
        { key: 'serial', label: 'Número de serie', required: true },
        { key: 'capacity', label: 'Capacidad nominal', type: 'number', required: true },
        { key: 'height', label: 'Altura máxima de trabajo', type: 'number', required: true },
      ]
    : [
        ...common,
        { key: 'name', label: 'Nombre completo', required: true },
        { key: 'identity', label: 'DNI / documento de identidad', required: true },
        { key: 'position', label: 'Cargo', required: true },
        { key: 'registeredOn', label: 'Fecha de registro', type: 'date', required: true },
        { key: 'contact', label: 'Correo o dato de contacto' },
        { key: 'scope', label: 'Equipos PEMP incluidos en la capacitación', required: true },
        {
          key: 'group',
          label: 'Grupo indicado en el certificado',
          required: true,
          options: groups,
        },
        {
          key: 'pempType',
          label: 'Tipo indicado en el certificado',
          required: true,
          options: types,
        },
        { key: 'brand', label: 'Marca, cuando corresponda' },
        { key: 'model', label: 'Modelo, cuando corresponda' },
        { key: 'trainingEntity', label: 'Entidad capacitadora' },
        { key: 'trainingDate', label: 'Fecha de capacitación', type: 'date' },
        { key: 'issuedOn', label: 'Fecha de emisión del certificado', type: 'date' },
        {
          key: 'certificateExpiry',
          label: 'Fecha de vencimiento del certificado, si existe',
          type: 'date',
        },
      ];

export const pempBrands = [
  'Aichi',
  'Bravi Platforms',
  'CTE',
  'Dingli',
  'Dinolift',
  'Genie',
  'Haulotte',
  'Hinowa',
  'JLG',
  'LGMG',
  'Manitou',
  'Mantall',
  'Movex',
  'Niftylift',
  'Pagliero Multitel',
  'Palfinger',
  'Platform Basket',
  'Runshare',
  'Ruthmann',
  'Sinoboom',
  'Skyjack',
  'Snorkel',
  'Sunward',
  'Tadano',
  'Teupen',
  'XCMG',
  'Zoomlion',
  'Otro',
];
