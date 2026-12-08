import fs from "fs";
import path from "path";
import { fetchBrandCatalogFromParametrizador } from "./parametrizadorCatalog";
import { CourseRecord } from "../src/utils/courseNormalization";

export interface MonitorTarget {
  brand: string;
  level: "pos-graduacao" | "graduacao";
  label: string;
}

export type AlertScope = "all" | "pos" | "grad";

export const MONITOR_TARGETS: MonitorTarget[] = [
  { brand: "anhanguera", level: "pos-graduacao", label: "Pós-Graduação Anhanguera" },
  { brand: "unopar", level: "pos-graduacao", label: "Pós-Graduação Unopar" },
  { brand: "anhanguera", level: "graduacao", label: "Graduação Anhanguera" },
  { brand: "unopar", level: "graduacao", label: "Graduação Unopar" },
  { brand: "unime", level: "graduacao", label: "Graduação Unime" },
  { brand: "unic", level: "graduacao", label: "Graduação Unic" },
  { brand: "pitagoras", level: "graduacao", label: "Graduação Pitágoras" },
  { brand: "uniderp", level: "graduacao", label: "Graduação Uniderp" },
];

export interface CatalogCourseSummary {
  id: string;
  nome: string;
  area: string;
  modalidade: string;
  duracao: string;
  url: string;
}

export interface BrandChangeResult {
  brand: string;
  level: "pos-graduacao" | "graduacao";
  label: string;
  previousCount: number;
  currentCount: number;
  addedCount: number;
  removedCount: number;
  added: CatalogCourseSummary[];
  removed: CatalogCourseSummary[];
  dataSource: string;
  error?: string;
}

export interface AllCatalogChangesReport {
  checkedAt: string;
  totalAdded: number;
  totalRemoved: number;
  brandsWithChanges: number;
  results: BrandChangeResult[];
}

function getHistoryDir(): string {
  const dir = path.join(process.cwd(), "history");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getBaselinePath(brand: string, level: string): string {
  return path.join(getHistoryDir(), `monitor_baseline_${brand}_${level}.json`);
}

function getCurrentCatalogPath(brand: string, level: string): string {
  return path.join(process.cwd(), `cursos_${brand}_${level}.json`);
}

function readJsonArraySafe(filePath: string): CourseRecord[] {
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function toSummary(c: any): CatalogCourseSummary {
  return {
    id: String(c?.id || c?.nome || ""),
    nome: String(c?.nome || ""),
    area: String(c?.area || "Geral"),
    modalidade: String(c?.modalidade || "N/A"),
    duracao: String(c?.duracao || "N/A"),
    url: String(c?.url || ""),
  };
}

export async function checkAllCatalogChanges(): Promise<AllCatalogChangesReport> {
  const checkedAt = new Date().toISOString();
  const dateStr = checkedAt.split("T")[0];
  const historyDir = getHistoryDir();

  const results: BrandChangeResult[] = await Promise.all(
    MONITOR_TARGETS.map(async (target) => {
      const { brand, level, label } = target;
      const baselinePath = getBaselinePath(brand, level);
      const currentPath = getCurrentCatalogPath(brand, level);

      // Initialize baseline from existing cached file if monitor_baseline doesn't exist yet
      if (!fs.existsSync(baselinePath) && fs.existsSync(currentPath)) {
        try {
          fs.copyFileSync(currentPath, baselinePath);
        } catch {
          // ignore copy error
        }
      }

      const baselineCourses = readJsonArraySafe(baselinePath);
      const currentCachedCourses = readJsonArraySafe(currentPath);
      const reuseSeed = currentCachedCourses.length > 0 ? currentCachedCourses : baselineCourses;

      let liveCourses: CourseRecord[] = [];
      let dataSource = "unavailable";
      let error: string | undefined;

      try {
        const paramRes = await fetchBrandCatalogFromParametrizador(brand, level, reuseSeed);
        if (paramRes.courses.length > 0 && paramRes.source === "parametrizador") {
          liveCourses = paramRes.courses;
          dataSource = "parametrizador";
        } else {
          error = paramRes.errorReason || "Não foi possível consultar o catálogo ao vivo.";
        }
      } catch (err: any) {
        error = err?.message || "Erro ao consultar catálogo.";
      }

      if (liveCourses.length > 0) {
        const jsonStr = JSON.stringify(liveCourses, null, 2);
        try {
          fs.writeFileSync(currentPath, jsonStr, "utf-8");
          fs.writeFileSync(path.join(historyDir, `cursos_${brand}_${level}_${dateStr}.json`), jsonStr, "utf-8");
          if (!fs.existsSync(baselinePath)) {
            fs.writeFileSync(baselinePath, jsonStr, "utf-8");
          }
        } catch (e) {
          console.error(`Failed saving monitor snapshot for ${brand}/${level}:`, e);
        }

        const effectiveBaseline = baselineCourses.length > 0 ? baselineCourses : liveCourses;
        const baselineMap = new Map<string, CourseRecord>();
        for (const c of effectiveBaseline) {
          const key = String(c?.id || c?.nome || "").trim();
          if (key) baselineMap.set(key, c);
        }

        const currentMap = new Map<string, CourseRecord>();
        for (const c of liveCourses) {
          const key = String(c?.id || c?.nome || "").trim();
          if (key) currentMap.set(key, c);
        }

        const added = liveCourses
          .filter((c) => !baselineMap.has(String(c?.id || c?.nome || "").trim()))
          .map(toSummary);

        const removed = effectiveBaseline
          .filter((c) => !currentMap.has(String(c?.id || c?.nome || "").trim()))
          .map(toSummary);

        return {
          brand,
          level,
          label,
          previousCount: effectiveBaseline.length,
          currentCount: liveCourses.length,
          addedCount: added.length,
          removedCount: removed.length,
          added,
          removed,
          dataSource,
        };
      }

      return {
        brand,
        level,
        label,
        previousCount: baselineCourses.length,
        currentCount: baselineCourses.length,
        addedCount: 0,
        removedCount: 0,
        added: [],
        removed: [],
        dataSource,
        error,
      };
    })
  );

  const totalAdded = results.reduce((acc, r) => acc + r.addedCount, 0);
  const totalRemoved = results.reduce((acc, r) => acc + r.removedCount, 0);
  const brandsWithChanges = results.filter((r) => r.addedCount > 0 || r.removedCount > 0).length;

  return {
    checkedAt,
    totalAdded,
    totalRemoved,
    brandsWithChanges,
    results,
  };
}

export function commitCatalogBaselines(): { updated: number } {
  let updated = 0;
  for (const target of MONITOR_TARGETS) {
    const currentPath = getCurrentCatalogPath(target.brand, target.level);
    const baselinePath = getBaselinePath(target.brand, target.level);
    if (fs.existsSync(currentPath)) {
      fs.copyFileSync(currentPath, baselinePath);
      updated += 1;
    }
  }
  return { updated };
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function encodeRfc2047Subject(subject: string): string {
  return `=?UTF-8?B?${Buffer.from(subject, "utf-8").toString("base64")}?=`;
}

export function filterReportByScope(
  report: AllCatalogChangesReport,
  scope: AlertScope
): AllCatalogChangesReport {
  if (scope === "all") return report;
  const targetLevel = scope === "pos" ? "pos-graduacao" : "graduacao";
  const filteredResults = report.results.filter((r) => r.level === targetLevel);
  const totalAdded = filteredResults.reduce((acc, r) => acc + r.addedCount, 0);
  const totalRemoved = filteredResults.reduce((acc, r) => acc + r.removedCount, 0);
  const brandsWithChanges = filteredResults.filter((r) => r.addedCount > 0 || r.removedCount > 0).length;
  return {
    checkedAt: report.checkedAt,
    totalAdded,
    totalRemoved,
    brandsWithChanges,
    results: filteredResults,
  };
}

export function buildCatalogReportEmailContent(params: {
  report: AllCatalogChangesReport;
  includeUnchanged?: boolean;
}): { subject: string; htmlBody: string } {
  const { report, includeUnchanged = false } = params;
  const formattedDate = new Date(report.checkedAt).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });

  const hasChanges = report.totalAdded > 0 || report.totalRemoved > 0;
  const subject = hasChanges
    ? `[Catálogo Cogna] +${report.totalAdded} entrou / -${report.totalRemoved} saiu (${formattedDate})`
    : `[Catálogo Cogna] Resumo Geral sem alterações (${formattedDate})`;

  const sectionsToRender = includeUnchanged
    ? report.results
    : report.results.filter((r) => r.addedCount > 0 || r.removedCount > 0);

  const sectionHtml = (sectionsToRender.length > 0 ? sectionsToRender : report.results)
    .map((r) => {
      const addedList =
        r.added.length > 0
          ? `<div style="margin-top:8px;"><strong style="color:#047857;">+ Entraram (${r.added.length}):</strong><ul style="margin:4px 0 0 18px;padding:0;">${r.added
              .map(
                (c) =>
                  `<li style="margin:3px 0;"><strong>${escapeHtml(c.nome)}</strong> <span style="color:#64748b;font-size:12px;">(${escapeHtml(c.area)} • ${escapeHtml(c.modalidade)})</span></li>`
              )
              .join("")}</ul></div>`
          : "";

      const removedList =
        r.removed.length > 0
          ? `<div style="margin-top:8px;"><strong style="color:#be123c;">- Saíram (${r.removed.length}):</strong><ul style="margin:4px 0 0 18px;padding:0;">${r.removed
              .map(
                (c) =>
                  `<li style="margin:3px 0;"><strong>${escapeHtml(c.nome)}</strong> <span style="color:#64748b;font-size:12px;">(${escapeHtml(c.area)} • ${escapeHtml(c.modalidade)})</span></li>`
              )
              .join("")}</ul></div>`
          : "";

      const statusBadge =
        r.addedCount === 0 && r.removedCount === 0
          ? `<span style="color:#64748b;font-size:12px;">Sem alterações (${r.currentCount} cursos ativos)</span>`
          : `<span style="color:#334155;font-size:12px;">Anterior: ${r.previousCount} → Atual: <strong>${r.currentCount}</strong> cursos</span>`;

      return `
        <div style="border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;margin-bottom:12px;background:#ffffff;">
          <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #f1f5f9;padding-bottom:6px;margin-bottom:6px;">
            <strong style="font-size:15px;color:#1e293b;">${escapeHtml(r.label)}</strong><br/>
            ${statusBadge}
          </div>
          ${addedList}
          ${removedList}
        </div>`;
    })
    .join("");

  const htmlBody = `<!DOCTYPE html>
<html lang="pt-BR">
<body style="font-family:Arial,Helvetica,sans-serif;background:#f8fafc;color:#1e293b;padding:24px;margin:0;">
  <div style="max-width:680px;margin:0 auto;">
    <div style="background:#4f46e5;color:#ffffff;padding:18px 22px;border-radius:12px 12px 0 0;">
      <h2 style="margin:0;font-size:18px;">Monitoramento de Catálogo — Cogna</h2>
      <p style="margin:4px 0 0;font-size:13px;opacity:0.9;">Verificação realizada em ${escapeHtml(formattedDate)}</p>
    </div>
    <div style="background:#f1f5f9;padding:18px 22px;border-radius:0 0 12px 12px;border:1px solid #e2e8f0;border-top:none;">
      <p style="margin:0 0 14px;font-size:14px;">
        <strong>Resumo geral:</strong> ${report.totalAdded} curso(s) entraram e ${report.totalRemoved} curso(s) saíram em ${report.brandsWithChanges} catálogo(s).
      </p>
      ${sectionHtml}
      <p style="margin:14px 0 0;font-size:11px;color:#64748b;">
        Enviado pela Base de Conhecimento — Catálogo Cogna.
      </p>
    </div>
  </div>
</body>
</html>`;

  return { subject, htmlBody };
}

export function buildRawGmailMessage(params: {
  to: string[];
  from?: string;
  report: AllCatalogChangesReport;
  includeUnchanged?: boolean;
}): { subject: string; rawBase64Url: string } {
  const { to, from, report, includeUnchanged = false } = params;
  const { subject, htmlBody } = buildCatalogReportEmailContent({ report, includeUnchanged });

  const headers = [
    ...(from ? [`From: ${from}`] : []),
    `To: ${to.join(", ")}`,
    `Subject: ${encodeRfc2047Subject(subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
  ];

  const encodedBody = Buffer.from(htmlBody, "utf-8").toString("base64");
  const rawMessage = `${headers.join("\r\n")}\r\n\r\n${encodedBody}`;
  const rawBase64Url = Buffer.from(rawMessage, "utf-8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  return { subject, rawBase64Url };
}
