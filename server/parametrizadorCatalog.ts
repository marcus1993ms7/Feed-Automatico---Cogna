import {
  CourseRecord,
  GRAD_MODALITIES,
  POS_DURATIONS,
  PRESENCIAL_ONLY_IDS,
  formatDurationsSummary,
} from "../src/utils/courseNormalization";

interface ParametrizadorProjectConfig {
  apiBrand: string;
  projectId: number;
  inscricaoBase: string;
}

const PARAMETRIZADOR_PROJECTS: Record<string, Record<string, ParametrizadorProjectConfig>> = {
  anhanguera: {
    graduacao: {
      apiBrand: "anhanguera",
      projectId: 7,
      inscricaoBase: "https://cursos.anhanguera.com",
    },
    "pos-graduacao": {
      apiBrand: "anhanguera",
      projectId: 20,
      inscricaoBase: "https://cursos.anhanguera.com",
    },
  },
  unopar: {
    graduacao: {
      apiBrand: "unopar",
      projectId: 13,
      inscricaoBase: "https://cursos.unopar.com.br",
    },
    "pos-graduacao": {
      apiBrand: "unopar",
      projectId: 23,
      inscricaoBase: "https://cursos.unopar.com.br",
    },
  },
  unime: {
    graduacao: {
      apiBrand: "unime",
      projectId: 5,
      inscricaoBase: "https://www.unime.edu.br",
    },
  },
  unic: {
    graduacao: {
      apiBrand: "unic",
      projectId: 4,
      inscricaoBase: "https://www.unic.com.br",
    },
  },
  pitagoras: {
    graduacao: {
      apiBrand: "pitagoras",
      projectId: 6,
      inscricaoBase: "https://www.pitagoras.com.br",
    },
  },
  uniderp: {
    graduacao: {
      apiBrand: "uniderp",
      projectId: 1,
      inscricaoBase: "https://www.uniderp.com.br",
    },
  },
};

const API_BASES = [
  "https://captacao-frontend.kroton.com.br/ecomm-cogna-parametrizador",
  "https://d2p4w5abhahj5b.cloudfront.net/ecomm-cogna-parametrizador",
];

export interface ParametrizadorCatalogResult {
  courses: CourseRecord[];
  source: "parametrizador" | "unavailable";
  endpoint?: string;
  errorReason?: string;
}

async function fetchJsonWithMirror(relativePath: string): Promise<{ status: number; json: any; url: string }> {
  let lastStatus = 0;
  let lastError: string | undefined;

  for (const base of API_BASES) {
    const url = `${base}/${relativePath}`;
    try {
      const response = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0 (compatible; CognaCatalog/1.0)",
        },
        signal: AbortSignal.timeout(25000),
      });
      lastStatus = response.status;
      if (response.ok) {
        const json = await response.json();
        return { status: response.status, json, url };
      }
      // 422 means endpoint doesn't support full list for that projectId -> let caller handle fallback
      if (response.status === 422) {
        return { status: 422, json: null, url };
      }
    } catch (err: any) {
      lastError = err?.message || "Erro de rede";
    }
  }

  throw new Error(lastError || `HTTP ${lastStatus || 500}`);
}

function mapGradCategory(catRaw: string): { label: string; queryVal: string } | null {
  const c = String(catRaw || "").trim().toUpperCase();
  if (c === "EAD") return { label: "EAD", queryVal: "ead" };
  if (c === "SEMIPRESENCIAL") return { label: "Semipresencial", queryVal: "semipresencial" };
  if (c === "PRESENCIAL") return { label: "Presencial", queryVal: "presencial" };
  return null;
}

function mapPosDuration(catRaw: string): { durationLabel: string; modalityCode: string } | null {
  const c = String(catRaw || "").trim().toUpperCase();
  if (c === "EAD_4") return { durationLabel: "4 Meses", modalityCode: "EAD_4" };
  if (c === "EAD_6") return { durationLabel: "6 Meses", modalityCode: "EAD_6" };
  if (c === "EAD_10") return { durationLabel: "10 Meses", modalityCode: "EAD_10" };
  return null;
}

function formatPriceBRL(price: number | null | undefined, fallbackStr?: string): string {
  if (typeof price === "number" && !Number.isNaN(price) && price > 0) {
    return `R$ ${price.toFixed(2).replace(".", ",")}`;
  }
  if (fallbackStr && String(fallbackStr).trim()) {
    return String(fallbackStr).replace(/\u00a0/g, " ").trim();
  }
  return "N/A";
}

function transformProductToCourse(
  product: any,
  brand: string,
  level: string,
  inscricaoBase: string
): CourseRecord | null {
  const id = String(product?.unique_id || product?.id || "").trim();
  const rawName = String(product?.name || "").trim();
  if (!id || !rawName) return null;

  const area = String(product?.knowledge_area || "Geral").trim() || "Geral";
  const degreeType = String(product?.type || "").trim();
  const priceCategories = Array.isArray(product?.price_categories) ? product.price_categories : [];

  if (level === "graduacao") {
    const modalitiesSet = new Set<string>();
    const linksPorModalidade: Record<string, string> = {};
    const prices: number[] = [];
    let bestPriceStr: string | undefined;
    let durationStr = "";

    for (const pc of priceCategories) {
      const mapped = mapGradCategory(pc?.category || pc?.modality);
      if (mapped) {
        modalitiesSet.add(mapped.label);
        if (!linksPorModalidade[mapped.label]) {
          linksPorModalidade[mapped.label] = `${inscricaoBase}/inscricao?id=${id}&modality=${mapped.queryVal}`;
        }
      }
      if (typeof pc?.price === "number" && pc.price > 0) {
        prices.push(pc.price);
        if (!bestPriceStr || pc.price === Math.min(...prices)) {
          bestPriceStr = pc?.priceString;
        }
      }
      if (!durationStr && pc?.duration_string) {
        durationStr = String(pc.duration_string).trim();
      }
    }

    const modalidadesDisponiveis = GRAD_MODALITIES.filter((m) => modalitiesSet.has(m));
    const minPrice = prices.length > 0 ? Math.min(...prices) : null;
    const modalidadeLabel =
      modalidadesDisponiveis.length > 0
        ? degreeType
          ? `${degreeType} • ${modalidadesDisponiveis.join(" / ")}`
          : modalidadesDisponiveis.join(" / ")
        : degreeType || "N/A";

    const nome =
      degreeType && !new RegExp(`\\b${degreeType}\\b`, "i").test(rawName)
        ? `${rawName} - ${degreeType}`
        : rawName;

    return {
      id,
      nome,
      area,
      modalidade: modalidadeLabel,
      duracao: durationStr || "N/A",
      preco: formatPriceBRL(minPrice, bestPriceStr),
      url: `${inscricaoBase}/inscricao?id=${id}`,
      marca: brand,
      nivel: level,
      duracoesDisponiveis: [],
      modalidadesDisponiveis,
      linksPorModalidade,
      origemDados: "parametrizador",
    };
  }

  // Pós-Graduação
  const durationsSet = new Set<string>();
  const linksPorModalidade: Record<string, string> = {};
  const prices: number[] = [];
  let hasPresencial = false;
  let hasSemipresencial = false;
  let hasEad12 = false;

  for (const pc of priceCategories) {
    const cat = String(pc?.category || pc?.modality || "").trim().toUpperCase();
    const mappedDur = mapPosDuration(cat);
    if (mappedDur) {
      durationsSet.add(mappedDur.durationLabel);
      if (!linksPorModalidade[mappedDur.durationLabel]) {
        linksPorModalidade[mappedDur.durationLabel] = `${inscricaoBase}/pos-graduacao/inscricao?id=${id}&modality=${mappedDur.modalityCode}&category=pos-graduacao`;
      }
    } else if (cat === "PRESENCIAL") {
      hasPresencial = true;
    } else if (cat === "SEMIPRESENCIAL") {
      hasSemipresencial = true;
    } else if (cat === "EAD_12") {
      hasEad12 = true;
    }

    if (typeof pc?.price === "number" && pc.price > 0) {
      prices.push(pc.price);
    }
  }

  const duracoesDisponiveis = POS_DURATIONS.filter((d) => durationsSet.has(d));
  const isPresencialOnly =
    PRESENCIAL_ONLY_IDS.includes(id) ||
    (duracoesDisponiveis.length === 0 && !hasEad12 && hasPresencial);

  const fallbackDur = hasEad12 && duracoesDisponiveis.length === 0 ? "12 Meses" : undefined;
  const duracao = formatDurationsSummary(duracoesDisponiveis, fallbackDur, isPresencialOnly);

  const modParts: string[] = [];
  if (duracoesDisponiveis.length > 0 || hasEad12) modParts.push("EAD");
  if (hasSemipresencial) modParts.push("Semipresencial");
  if (hasPresencial) modParts.push("Presencial");
  const modalidade = modParts.length > 0 ? modParts.join(" / ") : "Pós-graduação";

  const minPrice = prices.length > 0 ? Math.min(...prices) : null;
  const baseUrl = `${inscricaoBase}/pos-graduacao/inscricao?id=${id}`;

  return {
    id,
    nome: rawName,
    area,
    modalidade,
    duracao,
    preco: formatPriceBRL(minPrice),
    url: baseUrl,
    marca: brand,
    nivel: level,
    duracoesDisponiveis: isPresencialOnly ? [] : duracoesDisponiveis,
    modalidadesDisponiveis: modParts,
    linksPorModalidade,
    origemDados: "parametrizador",
  };
}

async function fetchProductsByNameAndDetails(
  config: ParametrizadorProjectConfig,
  brand: string,
  level: string,
  existingCourses?: CourseRecord[]
): Promise<CourseRecord[]> {
  const namesRes = await fetchJsonWithMirror(
    `${config.apiBrand}/${config.projectId}/offers/products-names`
  );
  const nameItems: Array<{ unique_id?: string; id?: string; name?: string; category?: string }> =
    Array.isArray(namesRes.json?.data) ? namesRes.json.data : [];

  if (nameItems.length === 0) return [];

  const existingMap = new Map<string, CourseRecord>();
  if (Array.isArray(existingCourses)) {
    for (const c of existingCourses) {
      if (c?.id) existingMap.set(String(c.id).trim(), c);
    }
  }

  const results: CourseRecord[] = [];
  const itemsToFetch: Array<{ uid: string; cat: string; name?: string }> = [];

  for (const item of nameItems) {
    const uid = String(item.unique_id || item.id || "").trim();
    const cat = String(item.category || (level === "graduacao" ? "curso" : "pos-graduacao")).trim();
    if (!uid) continue;

    const cached = existingMap.get(uid);
    if (cached && (!item.name || cached.nome === String(item.name).trim())) {
      results.push(cached);
    } else {
      itemsToFetch.push({ uid, cat, name: item.name });
    }
  }

  const batchSize = 35;
  for (let i = 0; i < itemsToFetch.length; i += batchSize) {
    const batch = itemsToFetch.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map(async (item) => {
        try {
          const detail = await fetchJsonWithMirror(
            `${config.apiBrand}/${config.projectId}/offers/product-by-id/${item.uid}?category=${encodeURIComponent(item.cat)}`
          );
          if (detail.json?.data) {
            return transformProductToCourse(detail.json.data, brand, level, config.inscricaoBase);
          }
        } catch {
          // fallback minimal entry using name list if single course detail fails
        }
        return transformProductToCourse(
          { unique_id: item.uid, name: item.name, price_categories: [] },
          brand,
          level,
          config.inscricaoBase
        );
      })
    );

    for (const c of batchResults) {
      if (c) results.push(c);
    }
  }

  return results;
}

export async function fetchBrandCatalogFromParametrizador(
  brand: string,
  level: string,
  existingCourses?: CourseRecord[]
): Promise<ParametrizadorCatalogResult> {
  const brandKey = brand.toLowerCase();
  const config = PARAMETRIZADOR_PROJECTS[brandKey]?.[level];
  if (!config) {
    return {
      courses: [],
      source: "unavailable",
      errorReason: `Projeto do Parametrizador não mapeado para ${brand} (${level}).`,
    };
  }

  try {
    const fullRes = await fetchJsonWithMirror(
      `${config.apiBrand}/${config.projectId}/offers/products`
    );

    let courses: CourseRecord[] = [];
    if (fullRes.status === 200 && Array.isArray(fullRes.json?.data?.products)) {
      courses = fullRes.json.data.products
        .map((p: any) => transformProductToCourse(p, brandKey, level, config.inscricaoBase))
        .filter((c: CourseRecord | null): c is CourseRecord => Boolean(c));
    } else if (fullRes.status === 422) {
      courses = await fetchProductsByNameAndDetails(config, brandKey, level, existingCourses);
    }

    if (courses.length === 0) {
      return {
        courses: [],
        source: "unavailable",
        errorReason: `API do Parametrizador retornou lista vazia para ${brandKey}/${config.projectId}.`,
      };
    }

    const deduped = Array.from(new Map(courses.map((c) => [c.id, c])).values()).sort((a, b) =>
      a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" })
    );

    return {
      courses: deduped,
      source: "parametrizador",
      endpoint: `${config.apiBrand}/${config.projectId}`,
    };
  } catch (err: any) {
    return {
      courses: [],
      source: "unavailable",
      errorReason: `Falha ao consultar API do Parametrizador: ${err?.message || "erro desconhecido"}`,
    };
  }
}
