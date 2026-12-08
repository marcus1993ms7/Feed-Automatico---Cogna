import crypto from "crypto";
import fs from "fs";
import path from "path";
import nodemailer from "nodemailer";
import {
  AlertScope,
  AllCatalogChangesReport,
  buildCatalogReportEmailContent,
  checkAllCatalogChanges,
  commitCatalogBaselines,
  filterReportByScope,
} from "./catalogMonitor";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_SCOPES = new Set<AlertScope>(["all", "pos", "grad"]);
const SUBSCRIBERS_FILE_PATH = path.join(process.cwd(), "alert_subscribers.json");
const MANUAL_SEND_COOLDOWN_MS = 20_000;

export interface AlertSubscriber {
  email: string;
  scope: AlertScope;
  createdAt: string;
}

let isCheckRunning = false;
let schedulerStarted = false;
let lastManualSendTimestamp = 0;

function normalizeAndValidateEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  if (/[\r\n]/.test(raw)) return null;
  const normalized = raw.trim().toLowerCase();
  if (!normalized || normalized.length > 254) return null;
  if (!EMAIL_REGEX.test(normalized)) return null;
  return normalized;
}

export function normalizeAlertScope(raw: unknown): AlertScope | null {
  if (raw === undefined || raw === null || raw === "") return "all";
  if (typeof raw !== "string") return null;
  const clean = raw.trim().toLowerCase() as AlertScope;
  return VALID_SCOPES.has(clean) ? clean : null;
}

export function listSubscribers(): AlertSubscriber[] {
  if (!fs.existsSync(SUBSCRIBERS_FILE_PATH)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(SUBSCRIBERS_FILE_PATH, "utf-8"));
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const valid: AlertSubscriber[] = [];
    for (const item of parsed) {
      const email = normalizeAndValidateEmail(item?.email);
      const scope = normalizeAlertScope(item?.scope) || "all";
      if (email && !seen.has(email)) {
        seen.add(email);
        valid.push({
          email,
          scope,
          createdAt:
            typeof item?.createdAt === "string" && item.createdAt
              ? item.createdAt
              : new Date().toISOString(),
        });
      }
    }
    return valid;
  } catch {
    return [];
  }
}

function saveSubscribers(subscribers: AlertSubscriber[]): void {
  fs.writeFileSync(SUBSCRIBERS_FILE_PATH, JSON.stringify(subscribers, null, 2), "utf-8");
}

export function addSubscriber(
  emailInput: unknown,
  scopeInput?: unknown
): { subscriber: AlertSubscriber; subscribers: AlertSubscriber[] } {
  const email = normalizeAndValidateEmail(emailInput);
  if (!email) {
    throw new Error("Informe um endereço de e-mail válido.");
  }
  const scope = normalizeAlertScope(scopeInput);
  if (!scope) {
    throw new Error("Escopo inválido. Escolha entre todas as marcas, somente Pós ou somente Graduação.");
  }

  const current = listSubscribers();
  const existingIdx = current.findIndex((s) => s.email === email);
  const now = new Date().toISOString();

  if (existingIdx >= 0) {
    current[existingIdx] = {
      ...current[existingIdx],
      scope,
    };
    saveSubscribers(current);
    return { subscriber: current[existingIdx], subscribers: current };
  }

  const created: AlertSubscriber = { email, scope, createdAt: now };
  const updated = [...current, created];
  saveSubscribers(updated);
  return { subscriber: created, subscribers: updated };
}

export function removeSubscriber(emailInput: unknown): {
  removed: boolean;
  subscribers: AlertSubscriber[];
} {
  const email = normalizeAndValidateEmail(emailInput);
  if (!email) {
    throw new Error("E-mail inválido para remoção.");
  }
  const current = listSubscribers();
  const filtered = current.filter((s) => s.email !== email);
  const removed = filtered.length !== current.length;
  if (removed) {
    saveSubscribers(filtered);
  }
  return { removed, subscribers: filtered };
}

export function getAlertRecipientsFromEnv(): string[] {
  const raw = process.env.ALERT_RECIPIENTS || "";
  return raw
    .split(/[;,]+/)
    .map((s) => normalizeAndValidateEmail(s))
    .filter((s): s is string => Boolean(s));
}

export function getEffectiveRecipients(): AlertSubscriber[] {
  const map = new Map<string, AlertSubscriber>();
  for (const envEmail of getAlertRecipientsFromEnv()) {
    map.set(envEmail, {
      email: envEmail,
      scope: "all",
      createdAt: "",
    });
  }
  for (const sub of listSubscribers()) {
    map.set(sub.email, sub);
  }
  return Array.from(map.values());
}

export function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || "smtp.gmail.com").trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || "").trim();
  const from = (process.env.ALERT_FROM || user).trim();
  const envRecipients = getAlertRecipientsFromEnv();
  const effectiveRecipients = getEffectiveRecipients();
  const intervalMinutes = Math.max(15, Number(process.env.ALERT_INTERVAL_MINUTES || 360));

  return {
    host,
    port,
    secure: port === 465,
    user,
    pass,
    from,
    recipients: envRecipients,
    effectiveRecipientCount: effectiveRecipients.length,
    intervalMinutes,
    configured: Boolean(user && pass),
  };
}

export function verifyCronSecret(providedSecret: string | undefined): boolean {
  const expected = process.env.CRON_SECRET || "";
  if (!expected || !providedSecret) return false;
  const expectedBuf = Buffer.from(expected, "utf-8");
  const providedBuf = Buffer.from(providedSecret, "utf-8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export async function sendCatalogReportViaSmtp(params: {
  report: AllCatalogChangesReport;
  targetEmails?: string[];
  includeUnchanged?: boolean;
}): Promise<{ messageIds: string[]; sentTo: string[] }> {
  const smtp = getSmtpConfig();
  if (!smtp.configured) {
    throw new Error("O envio automático pelo servidor ainda não foi ativado pelo administrador.");
  }

  let recipientEntries = getEffectiveRecipients();

  // If caller provided a specific list, strictly intersect with registered/configured recipients
  if (Array.isArray(params.targetEmails) && params.targetEmails.length > 0) {
    const allowedSet = new Set(
      params.targetEmails
        .map((e) => normalizeAndValidateEmail(e))
        .filter((e): e is string => Boolean(e))
    );
    recipientEntries = recipientEntries.filter((entry) => allowedSet.has(entry.email));
  }

  if (recipientEntries.length === 0) {
    throw new Error("Nenhum destinatário inscrito encontrado para receber o alerta.");
  }

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
  });

  const scopes: AlertScope[] = ["all", "pos", "grad"];
  const sentTo: string[] = [];
  const messageIds: string[] = [];

  for (const scope of scopes) {
    const group = recipientEntries.filter((entry) => entry.scope === scope);
    if (group.length === 0) continue;

    const scopedReport = filterReportByScope(params.report, scope);
    const hasScopedChanges = scopedReport.totalAdded > 0 || scopedReport.totalRemoved > 0;
    if (!hasScopedChanges && !params.includeUnchanged) {
      continue;
    }

    const { subject, htmlBody } = buildCatalogReportEmailContent({
      report: scopedReport,
      includeUnchanged: Boolean(params.includeUnchanged),
    });

    // Send individually to protect subscriber privacy (no exposed recipient lists)
    for (const subscriber of group) {
      const info = await transporter.sendMail({
        from: smtp.from || smtp.user,
        to: subscriber.email,
        subject,
        html: htmlBody,
      });
      if (info.messageId) messageIds.push(info.messageId);
      sentTo.push(subscriber.email);
    }
  }

  return {
    messageIds,
    sentTo,
  };
}

export async function runScheduledCatalogCheckAndNotify(options?: {
  forceSendIfUnchanged?: boolean;
}): Promise<{
  skippedBecauseBusy?: boolean;
  report?: AllCatalogChangesReport;
  emailSent: boolean;
  emailError?: string;
  sentTo?: string[];
}> {
  if (isCheckRunning) {
    return { skippedBecauseBusy: true, emailSent: false };
  }

  isCheckRunning = true;
  try {
    const report = await checkAllCatalogChanges();
    const hasChanges = report.totalAdded > 0 || report.totalRemoved > 0;
    const shouldSend = hasChanges || Boolean(options?.forceSendIfUnchanged);

    if (!shouldSend) {
      return { report, emailSent: false };
    }

    const smtp = getSmtpConfig();
    if (!smtp.configured) {
      return {
        report,
        emailSent: false,
        emailError: "O envio automático pelo servidor ainda não foi ativado pelo administrador.",
      };
    }

    const recipients = getEffectiveRecipients();
    if (recipients.length === 0) {
      return {
        report,
        emailSent: false,
        emailError: "Nenhum destinatário inscrito para receber alertas.",
      };
    }

    const sendRes = await sendCatalogReportViaSmtp({
      report,
      includeUnchanged: Boolean(options?.forceSendIfUnchanged),
    });

    if (sendRes.sentTo.length > 0) {
      commitCatalogBaselines();
    }

    return {
      report,
      emailSent: sendRes.sentTo.length > 0,
      sentTo: sendRes.sentTo,
    };
  } finally {
    isCheckRunning = false;
  }
}

export async function runManualServerAlert(options?: {
  includeUnchanged?: boolean;
  targetEmails?: string[];
}): Promise<{
  report: AllCatalogChangesReport;
  sentTo: string[];
}> {
  const smtp = getSmtpConfig();
  if (!smtp.configured) {
    throw new Error("O envio automático pelo servidor ainda não foi ativado pelo administrador.");
  }

  const now = Date.now();
  if (now - lastManualSendTimestamp < MANUAL_SEND_COOLDOWN_MS) {
    throw new Error("Aguarde alguns segundos antes de disparar um novo alerta aos inscritos.");
  }

  if (isCheckRunning) {
    throw new Error("Uma verificação do catálogo já está em andamento. Aguarde um instante.");
  }

  isCheckRunning = true;
  try {
    const report = await checkAllCatalogChanges();
    const hasChanges = report.totalAdded > 0 || report.totalRemoved > 0;
    if (!hasChanges && !options?.includeUnchanged) {
      throw new Error(
        "Nenhuma alteração detectada no momento. Marque a opção de incluir o resumo completo se desejar enviar mesmo assim."
      );
    }

    const sendRes = await sendCatalogReportViaSmtp({
      report,
      targetEmails: options?.targetEmails,
      includeUnchanged: Boolean(options?.includeUnchanged),
    });

    if (sendRes.sentTo.length === 0) {
      throw new Error(
        "Nenhum dos inscritos selecionados possui alterações para o escopo escolhido."
      );
    }

    lastManualSendTimestamp = Date.now();
    commitCatalogBaselines();

    return {
      report,
      sentTo: sendRes.sentTo,
    };
  } finally {
    isCheckRunning = false;
  }
}

export function startBackgroundCatalogScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;

  const smtp = getSmtpConfig();
  if (!smtp.configured) {
    return;
  }

  const intervalMs = smtp.intervalMinutes * 60 * 1000;
  setTimeout(() => {
    runScheduledCatalogCheckAndNotify().catch((err) => {
      console.error("[BackgroundMailer] Erro na verificação inicial:", err?.message || err);
    });
  }, 10000).unref();

  setInterval(() => {
    runScheduledCatalogCheckAndNotify().catch((err) => {
      console.error("[BackgroundMailer] Erro na verificação periódica:", err?.message || err);
    });
  }, intervalMs).unref();
}
