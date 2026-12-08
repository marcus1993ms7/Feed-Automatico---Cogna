import { load } from "cheerio";
import { extrairCursosAnhanguera } from "../src/services/scraperService";
import { exec } from "child_process";
import { promisify } from "util";
import path from "path";
import fs from "fs";
import { normalizeCourseRecord } from "../src/utils/courseNormalization";

const execAsync = promisify(exec);

export const BRAND_DOMAINS: Record<string, string> = {
  anhanguera: "anhanguera.com",
  unopar: "unopar.com.br",
  unime: "unime.edu.br",
  unic: "unic.com.br",
  pitagoras: "pitagoras.com.br",
  uniderp: "uniderp.com.br",
};

export const BRAND_INSCRICAO_BASE: Record<string, string> = {
  anhanguera: "https://cursos.anhanguera.com",
  unopar: "https://cursos.unopar.com.br",
  unime: "https://www.unime.edu.br",
  unic: "https://www.unic.com.br",
  pitagoras: "https://www.pitagoras.com.br",
  uniderp: "https://www.uniderp.com.br",
};

export function getBrandDomain(brand: string): string {
  return BRAND_DOMAINS[brand] || "anhanguera.com";
}

export function getBrandInscricaoBase(brand: string): string {
  return BRAND_INSCRICAO_BASE[brand] || `https://www.${getBrandDomain(brand)}`;
}

export let lastScraperFallback = false;

export async function baixarEProcessarCursos(brand: string = 'anhanguera', level: string = 'pos-graduacao') {
  lastScraperFallback = false;

  if (brand === 'anhanguera' && level === 'pos-graduacao') {
    try {
      console.log("[server/scraper] Delegando para extrairCursosAnhanguera()...");
      const courses = await extrairCursosAnhanguera();
      if (courses && courses.length > 0) {
        return courses.map((c: any) => normalizeCourseRecord(c, brand, level, 'scraper'));
      }
    } catch (err: any) {
      console.warn("[server/scraper] Aviso ao executar extrairCursosAnhanguera():", err.message);
    }
  }

  const domain = getBrandDomain(brand);
  const url = level === 'graduacao' 
    ? `https://www.${domain}/cursos/` 
    : `https://www.${domain}/cursos/${level}/`;

  console.log(`1. Baixando o conteúdo de ${brand} (${level}) via Python curl_cffi... URL: ${url}`);
  
  try {
    const scriptPath = path.join(process.cwd(), "server", "fetch_with_curl_cffi.py");
    const { stdout } = await execAsync(`python3 "${scriptPath}" "${url}"`, {
      maxBuffer: 1024 * 1024 * 20
    });
    
    const html = stdout;
    const $ = load(html);
    
    console.log("2. Extraindo dados do script __NEXT_DATA__...");
    const scriptContent = $("#__NEXT_DATA__").html();

    if (!scriptContent) {
      console.warn(`Script __NEXT_DATA__ não encontrado para ${brand} (${level}), carregando cache local da marca.`);
      return obterCacheLocalContingencia(brand, level);
    }

    try {
      const jsonData = JSON.parse(scriptContent);
      const courses: any[] = [];
      
      const extractFromObj = (obj: any) => {
          if (!obj || typeof obj !== 'object') return;
          
          if (obj.name && (obj.unique_id || obj.id || obj.slug)) {
              const courseLevel = obj.level_slug || obj.level?.slug || (obj.link_cta?.url?.includes('pos-graduacao') ? 'pos-graduacao' : '');
              
              if (level === 'graduacao' && courseLevel && (courseLevel.includes('pos') || courseLevel.includes('mba'))) {
                return;
              }
              
              if (level === 'pos-graduacao' && courseLevel && courseLevel === 'graduacao') {
                return;
              }

              const hasCourseTraits = obj.price || obj.duration || obj.type || obj.modality || obj.modalities || obj.durations || obj.slug;
              
              if (hasCourseTraits) {
                  let courseUrl = obj.link_cta?.url;
                  if (!courseUrl && obj.slug) {
                    if (level === 'graduacao') {
                      courseUrl = `https://www.${domain}/graduacao/${obj.slug}`;
                    } else {
                      courseUrl = `https://www.${domain}/cursos/${level}/${obj.slug}`;
                    }
                  }

                  const rawModalities = Array.isArray(obj.modalities)
                    ? obj.modalities.map((m: any) => m?.name || m?.label || m)
                    : [];
                  const rawDurations = Array.isArray(obj.durations)
                    ? obj.durations.map((d: any) => d?.name || d?.label || d)
                    : [];

                  courses.push(normalizeCourseRecord({
                      nome: obj.name,
                      area: obj.knowledge_area || obj.area || obj.category?.name || obj.knowledgeArea?.name || obj.area_conhecimento || "Geral",
                      id: obj.unique_id || obj.id || obj.slug || `c-${Math.random().toString(36).substr(2, 5)}`,
                      modalidade: obj.type || obj.modality?.name || obj.modality_name || rawModalities[0] || "N/A",
                      duracao: obj.duration || rawDurations[0] || "N/A",
                      duracoesDisponiveis: rawDurations,
                      modalidadesDisponiveis: rawModalities,
                      preco: obj.price || "N/A",
                      url: courseUrl || `https://www.${domain}/cursos/`
                  }, brand, level, 'scraper'));
                  return;
              }
          }

          if (Array.isArray(obj)) {
              obj.forEach(extractFromObj);
          } else {
              Object.values(obj).forEach(extractFromObj);
          }
      };

      extractFromObj(jsonData);
      
      if (courses.length === 0) {
          console.warn(`Nenhum curso encontrado no JSON do Next.js para ${brand} (${level}), carregando cache local da marca.`);
          return obterCacheLocalContingencia(brand, level);
      }

      const uniqueCourses = Array.from(new Map(courses.map(c => [c.id, c])).values());
      return uniqueCourses;

    } catch (error) {
      console.warn("Erro ao processar JSON extraído, tentando carregar cache local:", error);
      return obterCacheLocalContingencia(brand, level);
    }
  } catch (error) {
    console.warn("Erro no Fetch, tentando carregar cache local:", error);
    return obterCacheLocalContingencia(brand, level);
  }
}

function obterCacheLocalContingencia(brand: string, level: string): any[] {
  lastScraperFallback = true;
  try {
    const filePath = path.join(process.cwd(), `cursos_${brand}_${level}.json`);
    if (fs.existsSync(filePath)) {
      console.log(`[scraper] Carregando contingência do cache local exclusivo da marca: ${filePath}`);
      const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      if (Array.isArray(data) && data.length > 0) {
        return data.map((c: any) => normalizeCourseRecord(c, brand, level, 'cache_local'));
      }
    }
  } catch (e: any) {
    console.warn("Falha ao carregar cache de contingência local:", e.message);
  }
  return [];
}

export const baixarEProcessarPosGraduacao = baixarEProcessarCursos;
