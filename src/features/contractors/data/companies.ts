export interface Contractor {
  active?: boolean;
  aliases?: string[];
  id: string;
  name: string;
  sites: string[];
}
// Fuente: Excel proporcionado por el propietario, pestañas LIMA y JUNIN.
export const initialContractors: Contractor[] = [
  {
    id: 'empresa-c59527d00e550d3e',
    name: 'A&J INSTALACIONES SRL',
    sites: ['Lima'],
  },
  {
    id: 'empresa-00ece61d592f75cb',
    name: 'ADECCO INDUSTRIAL & LOGISTICS',
    sites: ['Lima'],
  },
  {
    id: 'empresa-081c1d7161d1edb6',
    name: 'ADECCO PERÚ',
    sites: ['Lima'],
  },
  {
    id: 'empresa-8b9acf559cce3f0c',
    name: 'AGEIN',
    sites: ['Lima'],
  },
  {
    id: 'empresa-c53321a2d68682d3',
    name: 'AGM SERVICIOS GENERALES SA',
    sites: ['Lima'],
  },
  {
    id: 'empresa-88afdeb75a577343',
    name: 'AMBIPAR',
    sites: ['Lima', 'Junín'],
  },
  {
    id: 'empresa-a09b617a5933e104',
    name: 'ARPL',
    sites: ['Lima'],
  },
  {
    id: 'empresa-b4fed7e92ed08b80',
    name: 'BB TECNOLOGIA INDUSTRIAL',
    sites: ['Lima', 'Junín'],
  },
  {
    id: 'empresa-ac97054f058d88a1',
    name: 'BBTI SAC',
    sites: ['Junín'],
  },
  {
    id: 'empresa-d0d0e8008860ec87',
    name: 'CANVIA',
    sites: ['Lima', 'Junín'],
  },
  {
    id: 'empresa-161b915813fdc872',
    name: 'CIME INGENIEROS SRL',
    sites: ['Lima'],
  },
  {
    id: 'empresa-0d6f1b979e0d72e7',
    name: 'CMIT INGENIEROS',
    sites: ['Lima'],
  },
  {
    id: 'empresa-1ed954cd35d59dec',
    name: 'COPMEC',
    sites: ['Lima'],
  },
  {
    id: 'empresa-959fe82376fb0ae1',
    name: 'CORMEI CG',
    sites: ['Lima'],
  },
  {
    id: 'empresa-b2ed9021cc65eb4a',
    name: 'DATA SWISS SRL',
    sites: ['Lima'],
  },
  {
    id: 'empresa-85405fa05fa5dbb8',
    name: 'DESARROLLO DE PROYECTOS SAC',
    sites: ['Lima'],
  },
  {
    id: 'empresa-f75711768c29281e',
    name: 'DISA',
    sites: ['Lima'],
  },
  {
    id: 'empresa-b51d798c6f5487a8',
    name: 'ECOTEC SAC',
    sites: ['Junín'],
  },
  {
    id: 'empresa-dc47a5503346075f',
    name: 'EQUIPARQ',
    sites: ['Lima'],
  },
  {
    id: 'empresa-c48a325724ed1e74',
    name: 'EXECUTIVE SOLUTIONS SA',
    sites: ['Lima'],
  },
  {
    id: 'empresa-a9db8e1081fa55fd',
    name: 'EXTILSA PERU SAC',
    sites: ['Lima'],
  },
  {
    id: 'empresa-4ff915fa7770feeb',
    name: 'FASTER INGENIEROS SAC',
    sites: ['Lima'],
  },
  {
    id: 'empresa-37214d84fda82339',
    name: 'FYS EIRL',
    sites: ['Junín'],
  },
  {
    id: 'empresa-3f47fe0cc1c2dd1a',
    name: 'HAUG',
    sites: ['Lima', 'Junín'],
  },
  {
    id: 'empresa-06c6125cec3fa505',
    name: 'HERTS',
    sites: ['Lima', 'Junín'],
  },
  {
    id: 'empresa-3644c0556ba10075',
    name: 'INARCO PERÚ SAC',
    sites: ['Lima'],
  },
  {
    id: 'empresa-5ccc22802449f305',
    name: 'INTECO PERÚ SAC',
    sites: ['Lima'],
  },
  {
    id: 'empresa-b414fb8f43a2ede4',
    name: 'JJ SOLUCIONES',
    sites: ['Junín'],
  },
  {
    id: 'empresa-8bb42ca12761bbc2',
    name: 'L&M',
    sites: ['Lima'],
  },
  {
    id: 'empresa-0b0deec82c4b56fe',
    name: 'LUCEMEDIC SA',
    sites: ['Junín'],
  },
  {
    id: 'empresa-47660bd93b16eb8d',
    name: 'LyS SERVICIOS GENERALES EIRL',
    sites: ['Lima'],
  },
  {
    id: 'empresa-47d2bc859f83022d',
    name: 'M&H GROUP',
    sites: ['Lima', 'Junín'],
  },
  {
    id: 'empresa-31ea88ebe426432b',
    name: 'MANPOWER',
    sites: ['Lima'],
  },
  {
    id: 'empresa-6520894c84a62135',
    name: 'MANTENIMIENTO Y SUPERVISION SA',
    sites: ['Lima', 'Junín'],
  },
  {
    id: 'empresa-b68cb090498b4e1d',
    name: 'MJ ELEVADORES',
    sites: ['Lima', 'Junín'],
  },
  {
    id: 'empresa-6207bf23f56da774',
    name: 'MULTISERVICIO ANDERSON',
    sites: ['Junín'],
  },
  {
    id: 'empresa-32e6381fb5f5166a',
    name: 'NEWREST',
    sites: ['Lima'],
  },
  {
    id: 'empresa-18f37448c89003e1',
    name: 'NUGU',
    sites: ['Lima'],
  },
  {
    id: 'empresa-3301f97336a65390',
    name: 'PANASERVICE',
    sites: ['Junín'],
  },
  {
    id: 'empresa-b051c602800d0dfe',
    name: 'PROSEGUR',
    sites: ['Lima'],
  },
  {
    id: 'empresa-f586abc0cbe7ab79',
    name: 'PULSO',
    sites: ['Lima'],
  },
  {
    id: 'empresa-997665d5b4530959',
    name: 'SAN MARTIN CG',
    sites: ['Lima', 'Junín'],
  },
  {
    id: 'empresa-8c836c8fc487700f',
    name: 'SERGESSA  INGENIEROS',
    sites: ['Lima'],
  },
  {
    id: 'empresa-b44e593d083c9968',
    name: 'SERVICIOS DE INGENIERÍA SAC',
    sites: ['Junín'],
  },
  {
    id: 'empresa-67502a48dbb6ece5',
    name: 'SERVIMARSA',
    sites: ['Lima', 'Junín'],
  },
  {
    id: 'empresa-9736684e9ee02439',
    name: 'SERVIMARSA PERÚ',
    sites: ['Lima'],
  },
  {
    id: 'empresa-41242483a2b25551',
    name: 'SIM CONTRATISTAS GENERALES',
    sites: ['Junín'],
  },
  {
    id: 'empresa-d0faf7a040d175d5',
    name: 'SITEM',
    sites: ['Junín'],
  },
  {
    id: 'empresa-a2199f4a1a74895b',
    name: 'SSIC SAC',
    sites: ['Junín'],
  },
  {
    id: 'empresa-d96b1d33c490e92b',
    name: 'SULLAR',
    sites: ['Junín'],
  },
  {
    id: 'empresa-a0acfb270168c036',
    name: 'TyC',
    sites: ['Junín'],
  },
  {
    id: 'empresa-9856e4f734f623f0',
    name: 'VERTISUB',
    sites: ['Lima'],
  },
  {
    id: 'empresa-9b77a44394d2ff11',
    name: 'VIGIANDINA',
    sites: ['Lima', 'Junín'],
  },
  {
    id: 'empresa-42764e89ef589b42',
    name: 'VOLTA',
    sites: ['Lima'],
  },
];
