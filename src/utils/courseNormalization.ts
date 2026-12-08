export interface CourseRecord {
  id: string;
  nome: string;
  area: string;
  modalidade: string;
  duracao: string;
  preco: string;
  url: string;
  marca?: string;
  nivel?: string;
  duracoesDisponiveis: string[];
  modalidadesDisponiveis: string[];
  linksPorModalidade?: Record<string, string>;
  origemDados?: 'parametrizador' | 'bigquery' | 'cloudfunction' | 'scraper' | 'cache_local';
}

export const POS_DURATIONS = ['4 Meses', '6 Meses', '10 Meses'] as const;
export const GRAD_MODALITIES = ['EAD', 'Semipresencial', 'Presencial'] as const;

export const PRESENCIAL_ONLY_IDS: string[] = [
  '40b5e67c023b7823408fc41c0c670d08',
  '2477f442d7bc48cb24d9412d5874a5ad',
  'dec3414924823d1f9a525280100e5228',
  'a29d64066f6ce55518a44a36e2209857',
  '43ffbfe6f11927e4af41e3eb473097c3',
  '34aa04c38a1508e0401fd03207f8a42d',
  'e4a63c7a55fd6838af14422602db76cb',
  'f2ea0d1a740eb643aa27590be1142003',
  '20afac2f79ab428e2f99f6b48c75755b',
  'c2c8f04afafbcc94421a210d4cb38f27',
  '957031cd5290cf5e2d57cdf24272ea82',
  '343d98c2c19f5f78150a43c62516a528',
  '8dc4e89eb639a4382dbc3f14025b4cfc',
  '43cc0cdb679fff09df2e52e42b9d494b',
  '250017ebd8af1f70a1ee11b9c6682d4a',
  '2a6ee0eb12a433fc2f6ddde343a72d50',
  '093cbc7a6401569c673076ed11afc38e',
  'f32e40d5ceda26ab4a09bebb0506522b',
  'd723cf7052f049d419ac6e84ba4b19ec',
  '48e992e1aa8872c52a6d2ead8b2a1c12',
  '54cddbb02f7ea39e8996af555d8a158d',
  '1adca5acdcf75554768b9e57fe800465',
  '5b3ad9716791308d2f5b98c7949b03a6',
  'd325abe77ae977b5c79a4a6b8dbb484e',
  '00d6701907d7f44d8a9d8c7369cee679',
  '7c1efe7563dbde01748a983ea0fe1d03',
  '5eb5ad8a26417ce90d26c1a6342c3e7b',
  'a8103b9ddd8166b290b2c0f37cd8157d',
  '2cc094f6d5dd84d325cfd10feeea9cdd',
  'bb52e37250b99533ac0787ec6fdc6fde',
  'c88f091c6040881216e26bb348f6ed1c',
  '8a7fd7cca947269154ff01354bea8714',
  '65763432677c6e15704e3f5661525f0f',
  '3877ae0c6bdb33d6aaaa04fefff63e6a',
];

export function extractCanonicalDurations(values: Array<string | null | undefined>): string[] {
  const found = new Set<string>();
  for (const val of values) {
    if (!val) continue;
    const str = String(val);
    if (/(?:^|\D)4\s*mes(?:es)?(?:\b|$)|ead[_\s-]*4(?:\b|$)/i.test(str)) {
      found.add('4 Meses');
    }
    if (/(?:^|\D)6\s*mes(?:es)?(?:\b|$)|ead[_\s-]*6(?:\b|$)/i.test(str)) {
      found.add('6 Meses');
    }
    if (/(?:^|\D)10\s*mes(?:es)?(?:\b|$)|ead[_\s-]*10(?:\b|$)/i.test(str)) {
      found.add('10 Meses');
    }
  }
  return POS_DURATIONS.filter((d) => found.has(d));
}

export function extractCanonicalModalities(values: Array<string | null | undefined>): string[] {
  const found = new Set<string>();
  for (const val of values) {
    if (!val) continue;
    const raw = String(val).toLowerCase();
    const parts = raw.split(/[,;|/]+/).map((p) => p.trim()).filter(Boolean);
    const tokens = parts.length > 0 ? parts : [raw];

    for (const token of tokens) {
      if (/semi[\s-]*presencial|h[ií]brido/i.test(token)) {
        found.add('Semipresencial');
      }
      const withoutSemi = token.replace(/semi[\s-]*presencial/gi, ' ');
      if (/\bead\b|100%\s*online|\bonline\b|\bdigital\b/i.test(withoutSemi)) {
        found.add('EAD');
      }
      if (/\bpresencial\b/i.test(withoutSemi)) {
        found.add('Presencial');
      }
    }
  }
  return GRAD_MODALITIES.filter((m) => found.has(m));
}

export function formatDurationsSummary(durations: string[], fallbackDuration?: string, isPresencialOnly?: boolean): string {
  if (durations.length > 0) {
    if (durations.length === 1) return durations[0];
    const nums = durations.map((d) => d.replace(/\s*meses/i, '').trim());
    return `${nums.slice(0, -1).join(', ')} e ${nums[nums.length - 1]} Meses`;
  }
  if (isPresencialOnly) return 'Presencial';
  return fallbackDuration && fallbackDuration !== 'N/A' ? fallbackDuration : 'N/A';
}

export function normalizeCourseRecord(
  raw: any,
  brand: string,
  level: string,
  defaultOrigin?: 'parametrizador' | 'bigquery' | 'cloudfunction' | 'scraper' | 'cache_local'
): CourseRecord {
  const id = String(raw?.id || raw?.course_id || raw?.unique_id || raw?.slug || '').trim();
  const nome = String(raw?.nome || raw?.course_name || raw?.name || '').trim();
  const area = String(raw?.area || raw?.category_name || raw?.knowledge_area || 'Geral').trim() || 'Geral';
  const url = String(raw?.url || raw?.url_pdp || '').trim();
  const preco = String(raw?.preco || raw?.price || 'N/A').trim();
  const isPresencialOnly = level === 'pos-graduacao' && PRESENCIAL_ONLY_IDS.includes(id);

  const rawDurations = Array.isArray(raw?.duracoesDisponiveis) ? raw.duracoesDisponiveis : [];
  const rawModalities = Array.isArray(raw?.modalidadesDisponiveis) ? raw.modalidadesDisponiveis : [];

  const duracoesDisponiveis = isPresencialOnly
    ? []
    : extractCanonicalDurations([
        ...rawDurations,
        raw?.duracao,
        raw?.duration,
        raw?.modalidade,
        raw?.modality,
        url,
      ]);

  const modalidadesDisponiveis = extractCanonicalModalities([
    ...rawModalities,
    raw?.modalidade,
    raw?.modality,
    raw?.modalidade_oferta,
    raw?.delivery_modality,
    url,
  ]);

  const duracao = formatDurationsSummary(duracoesDisponiveis, raw?.duracao || raw?.duration, isPresencialOnly);

  let modalidade = String(raw?.modalidade || raw?.modality || '').trim();
  if (level === 'graduacao') {
    if (modalidadesDisponiveis.length > 0) {
      modalidade =
        modalidade && modalidade !== 'N/A' && !extractCanonicalModalities([modalidade]).length
          ? `${modalidade} • ${modalidadesDisponiveis.join(' / ')}`
          : modalidadesDisponiveis.join(' / ');
    } else if (!modalidade) {
      modalidade = 'N/A';
    }
  } else {
    if (isPresencialOnly) {
      modalidade = 'Presencial';
    } else if (!modalidade || modalidade === 'N/A') {
      modalidade = 'Pós-graduação';
    }
  }

  return {
    id,
    nome,
    area,
    modalidade,
    duracao,
    preco,
    url,
    marca: raw?.marca || brand,
    nivel: raw?.nivel || level,
    duracoesDisponiveis,
    modalidadesDisponiveis,
    linksPorModalidade: raw?.linksPorModalidade,
    origemDados: raw?.origemDados || defaultOrigin,
  };
}
