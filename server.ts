import express from "express";
import path from "path";
import fs from "fs";
import multer from "multer";

async function getXlsx() {
  return await import("xlsx");
}

async function getGoogleApis() {
  const { google } = await import("googleapis");
  return google;
}

async function getScraperModule() {
  return await import("./server/scraper");
}

async function getScraperServiceModule() {
  return await import("./src/services/scraperService");
}

async function getCourseNormalizationModule() {
  return await import("./src/utils/courseNormalization");
}

async function getParametrizadorCatalogModule() {
  return await import("./server/parametrizadorCatalog");
}

async function getCatalogMonitorModule() {
  return await import("./server/catalogMonitor");
}

async function getBackgroundMailerModule() {
  return await import("./server/backgroundMailer");
}

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "10mb" }));

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

const upload = multer({ storage: multer.memoryStorage() });

function extractFolderId(link: string): string | null {
  const match = link.match(/\/folders\/([a-zA-Z0-9-_]+)/);
  if (match) return match[1];
  const url = new URL(link);
  const idParams = url.searchParams.get("id");
  if (idParams) return idParams;
  return null;
}

app.post("/api/process-excel", upload.single("file"), async (req, res) => {
  try {
    const file = req.file;
    const { folderLink, idColumn, apiKey, sheetName: requestedSheet } = req.body;
    const effectiveApiKey = apiKey || process.env.GOOGLE_DRIVE_API_KEY || process.env.DRIVE_API_KEY;

    if (!file) return res.status(400).json({ error: "Nenhum arquivo enviado." });
    if (!folderLink) return res.status(400).json({ error: "Link da pasta ausente." });
    if (!idColumn) return res.status(400).json({ error: "Nome da coluna de ID ausente." });
    if (!effectiveApiKey) return res.status(400).json({ error: "Configuração incompleta: Chave de API do Google Drive não encontrada no servidor. Configure 'GOOGLE_DRIVE_API_KEY' no menu Settings do AI Studio." });

    const folderId = extractFolderId(folderLink);
    if (!folderId) return res.status(400).json({ error: "Invalid Google Drive folder link." });

    // Fetch files from Google Drive
    const google = await getGoogleApis();
    const drive = google.drive({ version: "v3", auth: effectiveApiKey });
    
    let allFiles: any[] = [];
    let pageToken: string | undefined = undefined;

    do {
      const response = await drive.files.list({
        q: `'${folderId}' in parents and trashed = false and mimeType contains 'image/'`,
        fields: "nextPageToken, files(id, name)",
        pageToken: pageToken,
        pageSize: 1000
      });
      if (response.data.files) {
        allFiles = allFiles.concat(response.data.files);
      }
      pageToken = response.data.nextPageToken || undefined;
    } while (pageToken);

    // Map fileName without extension to URL
    const imageMap = new Map<string, string>();
    allFiles.forEach(f => {
      if (f.name && f.id) {
        const nameWithoutExt = f.name.split('.').slice(0, -1).join('.') || f.name;
        imageMap.set(nameWithoutExt, `https://drive.google.com/uc?id=${f.id}`);
        // Also map full name just in case the id column contains extensions
        imageMap.set(f.name, `https://drive.google.com/uc?id=${f.id}`);
      }
    });

    // Process Excel
    const xlsx = await getXlsx();
    const workbook = xlsx.read(file.buffer, { type: "buffer" });
    const sheetName = requestedSheet && workbook.SheetNames.includes(requestedSheet)
      ? requestedSheet
      : workbook.SheetNames[0];

    const sheet = workbook.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(sheet) as any[];

    if (data.length > 0 && !(idColumn in data[0])) {
        return res.status(400).json({ error: `Column '${idColumn}' not found in the spreadsheet.`});
    }

    const updatedData = data.map(row => {
      const rowId = String(row[idColumn]);
      const imageUrl = imageMap.get(rowId) || "";
      return {
        ...row,
        "Image URL": imageUrl
      };
    });

    const newSheet = xlsx.utils.json_to_sheet(updatedData);
    const newWorkbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(newWorkbook, newSheet, sheetName);

    const outBuffer = xlsx.write(newWorkbook, { type: "buffer", bookType: "xlsx" });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=processed_${file.originalname || 'output.xlsx'}`);
    res.send(outBuffer);

  } catch (error: any) {
    console.error("Error processing request:", error);
    res.status(500).json({ error: error.message || "An unexpected error occurred." });
  }
});

app.post("/api/list-images", async (req, res) => {
  try {
    const { folderLink, apiKey } = req.body;
    const effectiveApiKey = apiKey || process.env.GOOGLE_DRIVE_API_KEY || process.env.DRIVE_API_KEY;

    if (!folderLink) return res.status(400).json({ error: "Informe o link da pasta do Google Drive." });
    if (!effectiveApiKey) return res.status(400).json({ error: "Configuração incompleta: Chave de API do Google Drive não encontrada no servidor. Configure 'GOOGLE_DRIVE_API_KEY' no menu Settings do AI Studio." });

    const folderId = extractFolderId(folderLink);
    if (!folderId) return res.status(400).json({ error: "Link de pasta do Google Drive inválido." });

    const google = await getGoogleApis();
    const drive = google.drive({ version: "v3", auth: effectiveApiKey });

    let allFiles: any[] = [];
    let pageToken: string | undefined = undefined;

    do {
      const response = await drive.files.list({
        q: `'${folderId}' in parents and trashed = false and mimeType contains 'image/'`,
        fields: "nextPageToken, files(id, name, mimeType, thumbnailLink, size)",
        pageToken: pageToken,
        pageSize: 1000
      });
      if (response.data.files) {
        allFiles = allFiles.concat(response.data.files);
      }
      pageToken = response.data.nextPageToken || undefined;
    } while (pageToken);

    return res.json({
      count: allFiles.length,
      files: allFiles.map(f => ({
        id: f.id,
        name: f.name,
        thumbnailUrl: `https://drive.google.com/thumbnail?id=${f.id}&sz=w200`,
        driveUrl: `https://drive.google.com/uc?id=${f.id}`
      }))
    });
  } catch (error: any) {
    console.error("Error listing images:", error);
    return res.status(500).json({ error: error.message || "Erro ao buscar imagens no Google Drive." });
  }
});

// Endpoint to fetch courses by brand and level (Parametrizador -> Scraper -> Local Brand Cache)
app.get("/api/fetch-courses", async (req, res) => {
  try {
    const brand = ((req.query.brand as string) || 'anhanguera').toLowerCase();
    const level = (req.query.level as string) || 'pos-graduacao';
    const { baixarEProcessarCursos, getBrandDomain, lastScraperFallback } = await getScraperModule();
    const { lastExecutionFallback } = await getScraperServiceModule();
    const { fetchBrandCatalogFromParametrizador } = await getParametrizadorCatalogModule();

    const domain = getBrandDomain(brand);

    let cursos: any[] = [];
    let dataSource: "parametrizador" | "scraper" | "cache_local" = "scraper";
    let isFallback = false;

    // 1. Consultar diretamente a API oficial do Parametrizador da Cogna/Kroton (aberta, sem bloqueio WAF)
    const paramRes = await fetchBrandCatalogFromParametrizador(brand, level);
    if (paramRes.courses.length > 0 && paramRes.source === "parametrizador") {
      cursos = paramRes.courses;
      dataSource = "parametrizador";
    }

    // 2. Último recurso: scraper ou cache local exclusivo da marca
    if (cursos.length === 0) {
      cursos = await baixarEProcessarCursos(brand, level);
      isFallback = lastExecutionFallback || lastScraperFallback;
      dataSource = isFallback ? "cache_local" : "scraper";
    }

    try {
        const now = new Date();
        const dateStr = now.toISOString().split('T')[0];
        const historyDir = path.join(process.cwd(), 'history');
        if (!fs.existsSync(historyDir)) fs.mkdirSync(historyDir);
        
        const historyPath = path.join(historyDir, `cursos_${brand}_${level}_${dateStr}.json`);
        const currentPath = path.join(process.cwd(), `cursos_${brand}_${level}.json`);
        
        if (cursos.length > 0 && (!isFallback || !fs.existsSync(currentPath))) {
          const coursesJson = JSON.stringify(cursos, null, 2);
          fs.writeFileSync(currentPath, coursesJson, "utf-8");
          if (!isFallback) {
            fs.writeFileSync(historyPath, coursesJson, "utf-8");
          }
        }
    } catch (e) {
        console.error(`Failed to write to data files:`, e);
    }

    // Historical comparison (5 days ago)
    let baselineCourses: any[] = [];
    let addedCount = 0;
    let removedCount = 0;
    let addedCourses: any[] = [];
    let removedCourses: any[] = [];
    let comparisonDateStr = "";

    try {
      const historyDir = path.join(process.cwd(), 'history');
      if (fs.existsSync(historyDir)) {
        const files = fs.readdirSync(historyDir)
          .filter(f => f.startsWith(`cursos_${brand}_${level}_`) && f.endsWith('.json'))
          .sort()
          .reverse();

        const targetDate = new Date();
        targetDate.setDate(targetDate.getDate() - 5);
        const targetDateStr = targetDate.toISOString().split('T')[0];
        comparisonDateStr = targetDateStr;

        let baselineFile = files.find(f => {
          const fileDateStr = f.match(/(\d{4}-\d{2}-\d{2})/)?.[1];
          return fileDateStr && fileDateStr <= targetDateStr;
        });

        if (!baselineFile && files.length > 0) {
          baselineFile = files[files.length - 1];
        }

        if (baselineFile) {
          baselineCourses = JSON.parse(fs.readFileSync(path.join(historyDir, baselineFile), "utf-8"));
          const baselineIds = new Set(baselineCourses.map(c => c.id || c.nome));
          const currentIds = new Set(cursos.map(c => c.id || c.nome));

          addedCourses = cursos.filter(c => !baselineIds.has(c.id || c.nome));
          removedCourses = baselineCourses.filter(c => !currentIds.has(c.id || c.nome));
          
          addedCount = addedCourses.length;
          removedCount = removedCourses.length;
        }
      }
    } catch (e) {
      console.error("Error during historical comparison:", e);
    }

    return res.json({
      courses: cursos,
      totalCount: cursos.length,
      isFallback,
      dataSource,
      history: {
        added: addedCourses,
        removed: removedCourses,
        addedCount,
        removedCount,
        baselineDate: comparisonDateStr
      },
      sourceUrl: level === 'graduacao' ? `https://www.${domain}/cursos/` : `https://www.${domain}/cursos/${level}/`,
      updatedAt: new Date().toISOString()
    });
  } catch (error: any) {
    console.error("Error fetching courses:", error);
    return res.status(500).json({ error: "Erro ao carregar lista de cursos." });
  }
});

// Backward compatibility for old endpoint
app.get("/api/fetch-anhanguera-courses", (req, res) => {
  res.redirect("/api/fetch-courses?brand=anhanguera&level=pos-graduacao");
});

app.get("/api/scraped-courses", async (req, res) => {
  try {
    const brand = ((req.query.brand as string) || 'anhanguera').toLowerCase();
    const level = (req.query.level as string) || 'pos-graduacao';
    const filePath = path.join(process.cwd(), `cursos_${brand}_${level}.json`);
    if (fs.existsSync(filePath)) {
      const stats = fs.statSync(filePath);
      const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      const { normalizeCourseRecord } = await getCourseNormalizationModule();
      const normalized = Array.isArray(data)
        ? data.map((c: any) => normalizeCourseRecord(c, brand, level, c.origemDados || "cache_local"))
        : [];
      const detectedSource = normalized.some((c: any) => c.origemDados === "parametrizador")
        ? "parametrizador"
        : "cache_local";
      return res.json({
        courses: normalized,
        totalCount: normalized.length,
        dataSource: detectedSource,
        updatedAt: stats.mtime.toISOString()
      });
    }
    return res.json({ courses: [], totalCount: 0, dataSource: "unavailable", updatedAt: null });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

app.post("/api/check-all-catalog-changes", async (req, res) => {
  try {
    const { checkAllCatalogChanges } = await getCatalogMonitorModule();
    const report = await checkAllCatalogChanges();
    return res.json(report);
  } catch (error: any) {
    console.error("Error checking all catalog changes:", error);
    return res.status(500).json({ error: error.message || "Erro ao verificar alterações no catálogo." });
  }
});

app.post("/api/commit-catalog-baseline", async (req, res) => {
  try {
    const { commitCatalogBaselines } = await getCatalogMonitorModule();
    const result = commitCatalogBaselines();
    return res.json({ success: true, ...result });
  } catch (error: any) {
    console.error("Error committing catalog baseline:", error);
    return res.status(500).json({ error: error.message || "Erro ao atualizar linha de base." });
  }
});

app.post("/api/send-gmail-notification", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Autenticação Gmail ausente ou expirada. Faça login novamente com Google." });
    }
    const accessToken = authHeader.slice("Bearer ".length).trim();
    if (!accessToken) {
      return res.status(401).json({ error: "Token de acesso Gmail inválido." });
    }

    const { recipients, senderEmail, report, includeUnchanged, commitBaseline } = req.body || {};
    const recipientList: string[] = Array.isArray(recipients)
      ? recipients.map((r) => String(r).trim()).filter(Boolean)
      : String(recipients || "")
          .split(/[;,]+/)
          .map((r) => r.trim())
          .filter(Boolean);

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const validRecipients = recipientList.filter((e) => emailRegex.test(e));
    if (validRecipients.length === 0) {
      return res.status(400).json({ error: "Informe ao menos um e-mail de destinatário válido." });
    }
    if (!report || !Array.isArray(report.results)) {
      return res.status(400).json({ error: "Relatório de verificação ausente. Execute a verificação antes de enviar." });
    }

    const { buildRawGmailMessage, commitCatalogBaselines } = await getCatalogMonitorModule();
    const { subject, rawBase64Url } = buildRawGmailMessage({
      to: validRecipients,
      from: senderEmail ? String(senderEmail).trim() : undefined,
      report,
      includeUnchanged: Boolean(includeUnchanged),
    });

    const gmailRes = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw: rawBase64Url }),
    });

    const gmailData = await gmailRes.json().catch(() => ({}));
    if (!gmailRes.ok) {
      const msg = gmailData?.error?.message || `Gmail API HTTP ${gmailRes.status}`;
      return res.status(gmailRes.status).json({ error: msg });
    }

    if (commitBaseline !== false) {
      commitCatalogBaselines();
    }

    return res.json({
      success: true,
      messageId: gmailData.id || null,
      subject,
      sentTo: validRecipients,
    });
  } catch (error: any) {
    console.error("Error sending Gmail notification:", error);
    return res.status(500).json({ error: error.message || "Erro ao enviar e-mail pelo Gmail." });
  }
});

app.get("/api/background-alerts/config", async (req, res) => {
  try {
    const { getSmtpConfig } = await getBackgroundMailerModule();
    const cfg = getSmtpConfig();
    return res.json({
      smtpConfigured: cfg.configured,
      intervalMinutes: cfg.intervalMinutes,
      subscriberCount: cfg.effectiveRecipientCount,
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || "Erro ao consultar configuração." });
  }
});

app.get("/api/subscribers", async (req, res) => {
  try {
    const { listSubscribers } = await getBackgroundMailerModule();
    return res.json({ subscribers: listSubscribers() });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || "Erro ao listar inscritos." });
  }
});

app.post("/api/subscribers", async (req, res) => {
  try {
    const { addSubscriber } = await getBackgroundMailerModule();
    const { email, scope } = req.body || {};
    const result = addSubscriber(email, scope);
    return res.json({
      success: true,
      subscriber: result.subscriber,
      subscribers: result.subscribers,
    });
  } catch (error: any) {
    return res.status(400).json({ error: error.message || "Não foi possível cadastrar o e-mail." });
  }
});

app.delete("/api/subscribers", async (req, res) => {
  try {
    const { removeSubscriber } = await getBackgroundMailerModule();
    const email = req.body?.email ?? (typeof req.query.email === "string" ? req.query.email : undefined);
    const result = removeSubscriber(email);
    return res.json({
      success: true,
      removed: result.removed,
      subscribers: result.subscribers,
    });
  } catch (error: any) {
    return res.status(400).json({ error: error.message || "Não foi possível remover o e-mail." });
  }
});

app.post("/api/send-server-alert", async (req, res) => {
  try {
    const { runManualServerAlert } = await getBackgroundMailerModule();
    const { includeUnchanged, targetEmails } = req.body || {};
    const filteredTargets = Array.isArray(targetEmails)
      ? targetEmails.filter((e): e is string => typeof e === "string")
      : undefined;

    const result = await runManualServerAlert({
      includeUnchanged: Boolean(includeUnchanged),
      targetEmails: filteredTargets,
    });

    return res.json({
      success: true,
      sentTo: result.sentTo,
      report: result.report,
    });
  } catch (error: any) {
    const msg = error?.message || "Erro ao enviar alerta aos inscritos.";
    const isClientOrConfigError =
      msg.includes("não foi ativado") ||
      msg.includes("Aguarde") ||
      msg.includes("andamento") ||
      msg.includes("Nenhuma alteração") ||
      msg.includes("Nenhum destinatário") ||
      msg.includes("Nenhum dos inscritos");
    return res.status(isClientOrConfigError ? 400 : 500).json({ error: msg });
  }
});

app.post("/api/cron/check-catalog", async (req, res) => {
  try {
    const { verifyCronSecret, runScheduledCatalogCheckAndNotify } = await getBackgroundMailerModule();
    const headerSecret = req.headers["x-cron-secret"];
    const bearerHeader = req.headers.authorization;
    const bearerSecret =
      typeof bearerHeader === "string" && bearerHeader.startsWith("Bearer ")
        ? bearerHeader.slice("Bearer ".length).trim()
        : undefined;
    const provided = typeof headerSecret === "string" ? headerSecret : bearerSecret;

    if (!verifyCronSecret(provided)) {
      return res.status(401).json({ error: "Não autorizado. Chave CRON_SECRET ausente ou inválida." });
    }

    const forceSend = Boolean(req.body?.forceSendIfUnchanged);
    const result = await runScheduledCatalogCheckAndNotify({ forceSendIfUnchanged: forceSend });
    return res.json({
      ok: true,
      skippedBecauseBusy: Boolean(result.skippedBecauseBusy),
      emailSent: result.emailSent,
      emailError: result.emailError || null,
      totalAdded: result.report?.totalAdded ?? 0,
      totalRemoved: result.report?.totalRemoved ?? 0,
      brandsWithChanges: result.report?.brandsWithChanges ?? 0,
      checkedAt: result.report?.checkedAt || new Date().toISOString(),
    });
  } catch (error: any) {
    console.error("Error executing scheduled catalog check:", error);
    return res.status(500).json({ error: error.message || "Erro ao executar verificação agendada." });
  }
});

app.post("/api/scrape-courses", async (req, res) => {
  try {
    const brand = req.body.brand || 'anhanguera';
    const level = req.body.level || 'pos-graduacao';
    const { baixarEProcessarCursos, lastScraperFallback } = await getScraperModule();
    const { lastExecutionFallback } = await getScraperServiceModule();
    const novosCursos = await baixarEProcessarCursos(brand, level);
    if (!novosCursos) throw new Error("Falha ao obter novos cursos.");

    // Ler antigos
    let antigosCursos: any[] = [];
    const filePath = path.join(process.cwd(), `cursos_${brand}_${level}.json`);
    if (fs.existsSync(filePath)) {
        antigosCursos = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    }

    // Identificar novos
    const nomesAntigos = new Set(antigosCursos.map((c: any) => c.nome));
    const novosLancamentos = novosCursos.filter((c: any) => !nomesAntigos.has(c.nome));

    // Salvar apenas se encontrou cursos e não veio vazio
    if (novosCursos.length > 0 && !lastScraperFallback && !lastExecutionFallback) {
      fs.writeFileSync(filePath, JSON.stringify(novosCursos, null, 2), "utf-8");
    }
    
    res.json({ 
        success: true, 
        count: novosCursos.length, 
        novosLancamentosCount: novosLancamentos.length,
        novosLancamentos: novosLancamentos 
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

async function startServer() {
  try {
    let vitePromise: Promise<any> | null = null;
    const ensureVite = () => {
      if (!vitePromise) {
        vitePromise = (async () => {
          const { createServer: createViteServer } = await import("vite");
          return createViteServer({
            server: { middlewareMode: true },
            appType: "spa",
          });
        })();
        vitePromise.catch((err) => {
          console.error("Failed to initialize Vite dev middleware:", err);
        });
      }
      return vitePromise;
    };

    if (process.env.NODE_ENV !== "production") {
      app.use(async (req, res, next) => {
        if (req.path.startsWith("/api/")) {
          return next();
        }
        try {
          const vite = await ensureVite();
          vite.middlewares(req, res, next);
        } catch (err) {
          next(err);
        }
      });
    } else {
      const distPath = path.join(process.cwd(), 'dist');
      app.use(express.static(distPath));
      app.get('*', (req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on http://0.0.0.0:${PORT}`);
      if (process.env.NODE_ENV !== "production") {
        setImmediate(() => {
          ensureVite();
        });
      }
      setImmediate(() => {
        getBackgroundMailerModule()
          .then(({ startBackgroundCatalogScheduler }) => startBackgroundCatalogScheduler())
          .catch((err) => console.error("Failed to start background catalog scheduler:", err));
      });
    });
  } catch (error) {
    console.error("Critical failure during server startup:", error);
    process.exit(1);
  }
}

startServer();
