import * as cheerio from "cheerio";
import * as fs from "fs/promises";
import * as path from "path";
import { GoogleGenAI, Type } from "@google/genai";
import { fileURLToPath } from "url";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);
const URL_ALVO = "https://www.anhanguera.com/cursos/pos-graduacao/";

export interface Curso {
  id: string;
  nome: string;
  area: string;
  url: string;
  modalidade?: string;
  duracao?: string;
  preco?: string;
}

export let lastExecutionFallback = false;

async function obterCursosDoCacheLocal(): Promise<Curso[]> {
  console.log("[Scraper] Carregando cursos do cache local devido a falha ou bloqueio do fetch...");
  lastExecutionFallback = true;
  
  let currentDir = "";
  try {
    const __filename = fileURLToPath(import.meta.url);
    currentDir = path.dirname(__filename);
  } catch (err) {
    // ignore
  }

  const pathsToTry = [
    path.join(process.cwd(), "cursos_anhanguera_pos-graduacao.json"),
    path.join(process.cwd(), "cursos_anhanguera.json")
  ];

  if (currentDir) {
    pathsToTry.push(path.resolve(currentDir, "../../cursos_anhanguera_pos-graduacao.json"));
    pathsToTry.push(path.resolve(currentDir, "../../cursos_anhanguera.json"));
    pathsToTry.push(path.resolve(currentDir, "../cursos_anhanguera_pos-graduacao.json"));
    pathsToTry.push(path.resolve(currentDir, "../cursos_anhanguera.json"));
    pathsToTry.push(path.resolve(currentDir, "../../../cursos_anhanguera_pos-graduacao.json"));
    pathsToTry.push(path.resolve(currentDir, "../../../cursos_anhanguera.json"));
  }

  pathsToTry.push("/cursos_anhanguera_pos-graduacao.json");
  pathsToTry.push("/cursos_anhanguera.json");

  const uniquePaths = Array.from(new Set(pathsToTry));

  for (const cachePath of uniquePaths) {
    try {
      const dataStr = await fs.readFile(cachePath, "utf-8");
      const list = JSON.parse(dataStr);
      if (Array.isArray(list) && list.length > 0) {
        console.log(`[Scraper] Sucesso ao carregar ${list.length} cursos do cache local: ${cachePath}`);
        return list;
      }
    } catch (e: any) {
      console.log(`[Scraper] Info: Tentativa de ler cache de ${cachePath} falhou ou arquivo ausente (${e.message})`);
    }
  }
  return [];
}

export async function extrairCursosAnhanguera(): Promise<Curso[]> {
  lastExecutionFallback = false;
  console.log(`[Scraper] Iniciando extração de cursos Anhanguera via Python curl_cffi. URL: ${URL_ALVO}`);
  
  let html = "";
  try {
    const scriptPath = path.join(process.cwd(), "server", "fetch_with_curl_cffi.py");
    console.log(`[Scraper] Executando: python3 "${scriptPath}" "${URL_ALVO}"`);
    const { stdout, stderr } = await execAsync(`python3 "${scriptPath}" "${URL_ALVO}"`, {
      maxBuffer: 1024 * 1024 * 20 // 20MB buffer limit
    });
    
    if (stderr && stderr.includes("Error:")) {
      console.warn("[Scraper] Alerta no script Python:", stderr);
    }
    
    html = stdout;
  } catch (error: any) {
    console.log(`[Scraper] Falha ao executar o fetcher Python com curl_cffi: ${error.message}. Sincronizando dados usando o repositório local de segurança.`);
    // Se falhar o fetch Python, carregamos o cache local para evitar quebra da app
    const cacheCursos = await obterCursosDoCacheLocal();
    if (cacheCursos.length > 0) {
      return cacheCursos;
    }
    console.log(`[Scraper] Repositório local e conexão remota indisponíveis. Erro original: ${error.message}`);
    throw error;
  }

  const $ = cheerio.load(html);
  const scriptContent = $("#__NEXT_DATA__").html();

  if (scriptContent) {
    console.log("[Scraper] Tag __NEXT_DATA__ encontrada com sucesso. Parseando JSON...");
    try {
      const jsonData = JSON.parse(scriptContent);
      const courses: Curso[] = [];

      const extractFromObj = (obj: any) => {
        if (!obj || typeof obj !== "object") return;

        if (obj.name && (obj.unique_id || obj.id || obj.slug)) {
          // If level is specified, skip if it's explicitly graduacao
          const courseLevel = obj.level_slug || obj.level?.slug || (obj.link_cta?.url?.includes("pos-graduacao") ? "pos-graduacao" : "");
          if (courseLevel && courseLevel === "graduacao") {
            return;
          }

          // Check if it has course traits to distinguish from category lists
          const hasCourseTraits = obj.price || obj.duration || obj.type || obj.modality || obj.slug || obj.unique_id;

          if (hasCourseTraits) {
            let courseUrl = obj.link_cta?.url || obj.url;
            if (!courseUrl && obj.slug) {
              courseUrl = `https://www.anhanguera.com/cursos/pos-graduacao/${obj.slug}`;
            }
            if (courseUrl && courseUrl.startsWith("/")) {
              courseUrl = `https://www.anhanguera.com${courseUrl}`;
            }

            const id = String(obj.unique_id || obj.id || obj.slug || `c-${Math.random().toString(36).substring(2, 7)}`);
            const nome = obj.name || obj.nome;
            const area = obj.knowledge_area || obj.area || obj.category?.name || obj.knowledgeArea?.name || "Geral";
            const modalidade = obj.type || obj.modality?.name || obj.modality_name || "Pós-graduação";
            const duracao = obj.duration || "N/A";
            const preco = obj.price || "N/A";

            courses.push({
              id,
              nome,
              area,
              url: courseUrl || "https://www.anhanguera.com/cursos/pos-graduacao/",
              modalidade,
              duracao,
              preco,
            });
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

      if (courses.length > 0) {
        // Remove duplicates based on ID or name
        const uniqueCourses = Array.from(new Map(courses.map((c) => [c.id, c])).values());
        console.log(`[Scraper] Sucesso! Extraídos ${uniqueCourses.length} cursos exclusivos via __NEXT_DATA__.`);
        
        // Save locally to both cursos_anhanguera.json and cursos_anhanguera_pos-graduacao.json
        await salvarLocalmente(uniqueCourses);
        return uniqueCourses;
      } else {
        console.warn("[Scraper] __NEXT_DATA__ não continha cursos estruturados de forma esperada. Acionando Fallback Gemini...");
      }
    } catch (parseError: any) {
      console.error(`[Scraper] Erro ao parsear JSON da tag __NEXT_DATA__: ${parseError.message}`);
    }
  } else {
    console.warn("[Scraper] Tag __NEXT_DATA__ não encontrada no HTML. Salvando debug_page.html e acionando Fallback Gemini...");
  }

  // --- FALLBACK GEMINI ---
  try {
    // 1. Salvar o documento de erro em debug_page.html
    await fs.writeFile(path.join(process.cwd(), "debug_page.html"), html, "utf-8");
    console.log("[Scraper] debug_page.html salvo com sucesso.");

    // 2. Utilizar o @google/genai com o modelo gemini-2.5-flash
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY não configurada no servidor.");
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    // Simplify HTML content before sending to Gemini to avoid exceeding tokens/context limits
    // We can extract basic anchor tags or texts from the HTML body
    const bodyHtml = $("body").html() || html;
    const cleanHtmlForGemini = bodyHtml
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
      .slice(0, 120000); // Take a safe portion

    console.log(`[Scraper] Enviando HTML limpo (${cleanHtmlForGemini.length} caracteres) para extração via Gemini 2.5 Flash...`);

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        {
          text: `Você é um robô extrator de dados de alta precisão. Sua tarefa é analisar o HTML simplificado fornecido de uma listagem de cursos de pós-graduação da Anhanguera e extrair todos os cursos individuais.
          Você deve mapear cada curso para um objeto com os seguintes campos:
          - id: um identificador único para o curso (pode ser o hash id na url ou gerado a partir do nome se não houver)
          - nome: o nome do curso de pós-graduação ou MBA (ex: "MBA em Gestão Estratégica", "Acupuntura", etc.)
          - area: a área de conhecimento ou categoria do curso (ex: "Saúde", "Negócios", "Tecnologia")
          - url: o link completo de destino do curso ou de inscrição (geralmente contém /pos-graduacao/)

          HTML Simplificado:
          ${cleanHtmlForGemini}`,
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          description: "Lista de cursos de pós-graduação encontrados",
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              nome: { type: Type.STRING },
              area: { type: Type.STRING },
              url: { type: Type.STRING },
            },
            required: ["nome"],
          },
        },
      },
    });

    const resultText = response.text;
    if (!resultText) {
      throw new Error("Nenhuma resposta obtida do Gemini.");
    }

    const extractedCourses = JSON.parse(resultText) as Curso[];
    const mappedCourses = extractedCourses.map((c) => ({
      id: c.id || `c-${Math.random().toString(36).substring(2, 7)}`,
      nome: c.nome,
      area: c.area || "Geral",
      url: c.url || "https://www.anhanguera.com/cursos/pos-graduacao/",
      modalidade: "Pós-graduação",
      duracao: "N/A",
      preco: "N/A",
    }));

    console.log(`[Scraper] Sucesso! Extraídos ${mappedCourses.length} cursos via Gemini 2.5 Flash.`);
    await salvarLocalmente(mappedCourses);
    return mappedCourses;
  } catch (geminiError: any) {
    console.error(`[Scraper] Erro crítico no fallback Gemini: ${geminiError.message}`);
    throw new Error(`Falha total no scraping dos cursos Anhanguera. Erro Next.js e erro Gemini: ${geminiError.message}`);
  }
}

async function salvarLocalmente(cursos: Curso[]) {
  try {
    const dataStr = JSON.stringify(cursos, null, 2);
    
    // Save to cursos_anhanguera.json as requested
    const path1 = path.join(process.cwd(), "cursos_anhanguera.json");
    await fs.writeFile(path1, dataStr, "utf-8");
    console.log(`[Scraper] Arquivo salvo em: ${path1}`);

    // Save to cursos_anhanguera_pos-graduacao.json for the app's backend routing
    const path2 = path.join(process.cwd(), "cursos_anhanguera_pos-graduacao.json");
    await fs.writeFile(path2, dataStr, "utf-8");
    console.log(`[Scraper] Arquivo salvo em: ${path2}`);
  } catch (error: any) {
    console.error(`[Scraper] Falha ao gravar os arquivos locais de cache: ${error.message}`);
  }
}
