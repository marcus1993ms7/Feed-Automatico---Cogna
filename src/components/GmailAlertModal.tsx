import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Mail,
  X,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  LogOut,
  Send,
  PlusCircle,
  MinusCircle,
  Check,
  Bell,
  Trash2,
  UserPlus,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  initAuth,
  googleSignIn,
  getAccessToken,
  clearAccessToken,
  logout,
} from '../utils/gmailAuth';

type AlertScope = 'all' | 'pos' | 'grad';

interface SubscriberEntry {
  email: string;
  scope: AlertScope;
  createdAt: string;
}

interface CatalogCourseSummary {
  id: string;
  nome: string;
  area: string;
  modalidade: string;
  duracao: string;
  url: string;
}

interface BrandChangeResult {
  brand: string;
  level: 'pos-graduacao' | 'graduacao';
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

interface AllCatalogChangesReport {
  checkedAt: string;
  totalAdded: number;
  totalRemoved: number;
  brandsWithChanges: number;
  results: BrandChangeResult[];
}

interface GmailAlertModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCatalogsUpdated?: () => void;
}

const SCOPE_LABELS: Record<AlertScope, string> = {
  all: 'Todas as marcas (Pós e Graduação)',
  pos: 'Somente Pós-Graduação',
  grad: 'Somente Graduação',
};

function formatInterval(minutes: number): string {
  if (minutes >= 60 && minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? '1 hora' : `${hours} horas`;
  }
  return minutes === 1 ? '1 minuto' : `${minutes} minutos`;
}

export const GmailAlertModal: React.FC<GmailAlertModalProps> = ({
  isOpen,
  onClose,
  onCatalogsUpdated,
}) => {
  // Multi-user subscription state
  const [subscribers, setSubscribers] = useState<SubscriberEntry[]>([]);
  const [isLoadingSubscribers, setIsLoadingSubscribers] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newScope, setNewScope] = useState<AlertScope>('all');
  const [isSavingSubscriber, setIsSavingSubscriber] = useState(false);
  const [removingEmail, setRemovingEmail] = useState<string | null>(null);
  const [subFeedback, setSubFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Server background config state
  const [backgroundConfig, setBackgroundConfig] = useState<{
    smtpConfigured: boolean;
    intervalMinutes: number;
    subscriberCount: number;
  } | null>(null);

  // Catalog check state
  const [includeUnchanged, setIncludeUnchanged] = useState(true);
  const [isChecking, setIsChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [report, setReport] = useState<AllCatalogChangesReport | null>(null);

  // Server alert dispatch state
  const [showServerConfirmDialog, setShowServerConfirmDialog] = useState(false);
  const [isSendingServer, setIsSendingServer] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendSuccess, setSendSuccess] = useState<string | null>(null);

  // Optional manual Google account fallback state
  const [showGoogleFallback, setShowGoogleFallback] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [manualRecipientsInput, setManualRecipientsInput] = useState('');
  const [showGmailConfirmDialog, setShowGmailConfirmDialog] = useState(false);
  const [isSendingGmail, setIsSendingGmail] = useState(false);

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser) => {
        setUser(signedInUser);
        setNeedsAuth(false);
        setManualRecipientsInput((prev) => prev || signedInUser.email || '');
      },
      (existingUser) => {
        setUser(existingUser || null);
        setNeedsAuth(true);
      }
    );
    return () => unsubscribe();
  }, []);

  const loadConfigAndSubscribers = async () => {
    setIsLoadingSubscribers(true);
    try {
      const [cfgRes, subRes] = await Promise.all([
        fetch('/api/background-alerts/config'),
        fetch('/api/subscribers'),
      ]);
      if (cfgRes.ok) {
        const cfgData = await cfgRes.json();
        setBackgroundConfig(cfgData);
      }
      if (subRes.ok) {
        const subData = await subRes.json();
        const list: SubscriberEntry[] = Array.isArray(subData?.subscribers) ? subData.subscribers : [];
        setSubscribers(list);
        if (list.length > 0 && !manualRecipientsInput) {
          setManualRecipientsInput(list.map((s) => s.email).join(', '));
        }
      }
    } catch {
      // ignore initial load hiccup
    } finally {
      setIsLoadingSubscribers(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setSubFeedback(null);
    setSendError(null);
    setSendSuccess(null);
    loadConfigAndSubscribers();
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubFeedback(null);
    const trimmed = newEmail.trim();
    if (!trimmed) {
      setSubFeedback({ type: 'error', text: 'Digite o endereço de e-mail para inscrever.' });
      return;
    }

    setIsSavingSubscriber(true);
    try {
      const res = await fetch('/api/subscribers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed, scope: newScope }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível salvar a inscrição.');
      }
      const list: SubscriberEntry[] = Array.isArray(data.subscribers) ? data.subscribers : [];
      setSubscribers(list);
      setNewEmail('');
      setSubFeedback({
        type: 'success',
        text: `${data.subscriber.email} inscrito com sucesso (${SCOPE_LABELS[data.subscriber.scope as AlertScope]}).`,
      });
      setBackgroundConfig((prev) =>
        prev ? { ...prev, subscriberCount: Math.max(prev.subscriberCount, list.length) } : prev
      );
      if (list.length > 0) {
        setManualRecipientsInput(list.map((s) => s.email).join(', '));
      }
    } catch (err: any) {
      setSubFeedback({ type: 'error', text: err?.message || 'Erro ao inscrever e-mail.' });
    } finally {
      setIsSavingSubscriber(false);
    }
  };

  const handleRemoveSubscriber = async (email: string) => {
    setSubFeedback(null);
    setRemovingEmail(email);
    try {
      const res = await fetch('/api/subscribers', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível remover o e-mail.');
      }
      const list: SubscriberEntry[] = Array.isArray(data.subscribers) ? data.subscribers : [];
      setSubscribers(list);
      setSubFeedback({ type: 'success', text: `${email} removido da lista de alertas.` });
      const cfgRes = await fetch('/api/background-alerts/config');
      if (cfgRes.ok) {
        setBackgroundConfig(await cfgRes.json());
      }
    } catch (err: any) {
      setSubFeedback({ type: 'error', text: err?.message || 'Erro ao remover e-mail.' });
    } finally {
      setRemovingEmail(null);
    }
  };

  const handleCheckAllBrands = async () => {
    setIsChecking(true);
    setCheckError(null);
    setSendSuccess(null);
    setSendError(null);
    setShowServerConfirmDialog(false);
    setShowGmailConfirmDialog(false);
    try {
      const res = await fetch('/api/check-all-catalog-changes', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao verificar os catálogos.');
      }
      setReport(data);
      if (onCatalogsUpdated) {
        onCatalogsUpdated();
      }
    } catch (err: any) {
      setCheckError(err?.message || 'Falha ao verificar todas as marcas.');
    } finally {
      setIsChecking(false);
    }
  };

  const handleRequestServerSend = () => {
    setSendError(null);
    setSendSuccess(null);
    if (!report) {
      setSendError('Execute primeiro a verificação das marcas antes de enviar o alerta.');
      return;
    }
    if (!backgroundConfig?.smtpConfigured) {
      setSendError('O envio automático pelo servidor ainda não foi ativado pelo administrador.');
      return;
    }
    if ((backgroundConfig?.subscriberCount ?? subscribers.length) === 0) {
      setSendError('Inscreva pelo menos um e-mail na lista acima antes de enviar.');
      return;
    }
    if (report.totalAdded === 0 && report.totalRemoved === 0 && !includeUnchanged) {
      setSendError('Não há alterações detectadas. Marque a opção para incluir o resumo completo se desejar enviar mesmo assim.');
      return;
    }
    setShowServerConfirmDialog(true);
  };

  const handleConfirmServerSend = async () => {
    setIsSendingServer(true);
    setSendError(null);
    setSendSuccess(null);
    try {
      const res = await fetch('/api/send-server-alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ includeUnchanged }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível enviar o alerta aos inscritos.');
      }
      if (data.report) {
        setReport(data.report);
      }
      setShowServerConfirmDialog(false);
      setSendSuccess(`Alerta enviado com sucesso para ${data.sentTo.length} inscrito(s): ${data.sentTo.join(', ')}.`);
    } catch (err: any) {
      setSendError(err?.message || 'Erro ao enviar alerta aos inscritos.');
      setShowServerConfirmDialog(false);
    } finally {
      setIsSendingServer(false);
    }
  };

  // Optional Google Account fallback handlers
  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setNeedsAuth(false);
        if (!manualRecipientsInput && result.user.email) {
          setManualRecipientsInput(result.user.email);
        }
      }
    } catch (err: any) {
      setAuthError(err?.message || 'Não foi possível conectar com a conta Google.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setNeedsAuth(true);
    setShowGmailConfirmDialog(false);
  };

  const parsedManualRecipients = manualRecipientsInput
    .split(/[;,]+/)
    .map((e) => e.trim())
    .filter(Boolean);

  const handleRequestGmailSend = async () => {
    setSendError(null);
    setSendSuccess(null);
    if (!report) {
      setSendError('Execute primeiro a verificação das marcas antes de enviar o alerta.');
      return;
    }
    if (parsedManualRecipients.length === 0) {
      setSendError('Informe pelo menos um e-mail de destino para o envio manual.');
      return;
    }
    const token = await getAccessToken();
    if (!token || needsAuth) {
      setNeedsAuth(true);
      setSendError('Conecte sua conta Google para enviar manualmente.');
      return;
    }
    if (report.totalAdded === 0 && report.totalRemoved === 0 && !includeUnchanged) {
      setSendError('Não há alterações detectadas. Marque a opção para enviar o resumo completo.');
      return;
    }
    setShowGmailConfirmDialog(true);
  };

  const handleConfirmGmailSend = async () => {
    setIsSendingGmail(true);
    setSendError(null);
    setSendSuccess(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setNeedsAuth(true);
        setShowGmailConfirmDialog(false);
        throw new Error('Sessão Google expirada. Entre novamente para enviar.');
      }

      const res = await fetch('/api/send-gmail-notification', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          recipients: parsedManualRecipients,
          senderEmail: user?.email || undefined,
          report,
          includeUnchanged,
          commitBaseline: true,
        }),
      });

      const data = await res.json();
      if (res.status === 401) {
        clearAccessToken();
        setNeedsAuth(true);
        setShowGmailConfirmDialog(false);
        throw new Error('Autorização do Google expirada. Conecte novamente.');
      }
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível enviar o e-mail pela conta Google.');
      }

      setShowGmailConfirmDialog(false);
      setSendSuccess(`E-mail enviado com sucesso para ${data.sentTo.join(', ')}.`);
    } catch (err: any) {
      setSendError(err?.message || 'Erro ao enviar e-mail.');
      setShowGmailConfirmDialog(false);
    } finally {
      setIsSendingGmail(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white shadow-xs">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">Alertas de Catálogo por E-mail</h2>
              <p className="text-xs text-slate-500">
                Receba avisos quando cursos entrarem ou saírem em todas as 6 marcas (Pós e Graduação)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* Self-Service Subscriber Registration */}
          <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Bell className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" />
                <div>
                  <h3 className="text-xs font-bold text-slate-800">
                    Receber Alertas Automáticos
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    {backgroundConfig?.smtpConfigured
                      ? `Monitoramento automático ativo: o sistema verifica os 8 catálogos a cada ${formatInterval(backgroundConfig.intervalMinutes)} e envia um e-mail sempre que houver alterações.`
                      : 'Cadastre seu e-mail abaixo para receber os avisos. O disparo automático em segundo plano passa a enviar assim que o administrador do sistema ativar o remetente oficial.'}
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleSubscribe} className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Digite seu e-mail (ex: nome@empresa.com)"
                  className="flex-1 px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={isSavingSubscriber}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {isSavingSubscriber ? 'Salvando...' : 'Inscrever e-mail'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1">
                  Alertar sobre:
                </span>
                {(
                  [
                    { id: 'all', label: 'Todas as marcas (Pós e Graduação)' },
                    { id: 'pos', label: 'Somente Pós-Graduação' },
                    { id: 'grad', label: 'Somente Graduação' },
                  ] as { id: AlertScope; label: string }[]
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setNewScope(option.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      newScope === option.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </form>

            {subFeedback && (
              <div
                className={`p-3 rounded-xl text-xs border flex items-center gap-2 ${
                  subFeedback.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold'
                    : 'bg-red-50 text-red-700 border-red-200'
                }`}
              >
                {subFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{subFeedback.text}</span>
              </div>
            )}

            {/* Subscribers List */}
            <div className="pt-2 border-t border-slate-200/70">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  E-mails inscritos ({subscribers.length})
                </span>
              </div>
              {isLoadingSubscribers ? (
                <p className="text-xs text-slate-400">Carregando inscritos...</p>
              ) : subscribers.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Nenhum e-mail inscrito ainda. Adicione acima para receber as notificações.
                </p>
              ) : (
                <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                  {subscribers.map((sub) => (
                    <div
                      key={sub.email}
                      className="flex items-center justify-between gap-2 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-800 truncate">{sub.email}</p>
                        <p className="text-[11px] text-slate-500">{SCOPE_LABELS[sub.scope]}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveSubscriber(sub.email)}
                        disabled={removingEmail === sub.email}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                        Remover
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Live Check Section */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setIncludeUnchanged(!includeUnchanged)}
              className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer select-none"
            >
              <div
                className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                  includeUnchanged ? 'bg-indigo-600 border-indigo-600' : 'border-slate-300 bg-white'
                }`}
              >
                {includeUnchanged && <Check className="w-3 h-3 text-white" />}
              </div>
              Incluir resumo de todas as 8 marcas (mesmo sem alterações)
            </button>

            <button
              type="button"
              onClick={handleCheckAllBrands}
              disabled={isChecking}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
              {isChecking ? 'Verificando 8 catálogos...' : 'Verificar todas as marcas agora'}
            </button>
          </div>

          {checkError && (
            <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{checkError}</span>
            </div>
          )}

          {sendError && (
            <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{sendError}</span>
            </div>
          )}

          {sendSuccess && (
            <div className="p-3 bg-emerald-50 text-emerald-800 text-xs rounded-xl border border-emerald-200 flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{sendSuccess}</span>
            </div>
          )}

          {/* Check Report Results */}
          {report && (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-700">
                  Resultado da varredura ({new Date(report.checkedAt).toLocaleString('pt-BR')})
                </p>
                <div className="flex items-center gap-3 text-xs font-bold tabular-nums">
                  <span className="text-emerald-700">+{report.totalAdded} entraram</span>
                  <span className="text-rose-700">-{report.totalRemoved} saíram</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {report.results.map((item) => (
                  <div
                    key={`${item.brand}_${item.level}`}
                    className={`p-3 rounded-2xl border text-xs ${
                      item.addedCount > 0 || item.removedCount > 0
                        ? 'border-indigo-200 bg-indigo-50/30'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800">{item.label}</span>
                      <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                        {item.currentCount} cursos
                      </span>
                    </div>

                    {item.error ? (
                      <p className="text-[11px] text-rose-600 mt-1">{item.error}</p>
                    ) : item.addedCount === 0 && item.removedCount === 0 ? (
                      <p className="text-[11px] text-slate-400 mt-1">Sem alterações desde o último alerta</p>
                    ) : (
                      <div className="mt-2 space-y-1.5">
                        {item.added.length > 0 && (
                          <div>
                            <p className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                              <PlusCircle className="w-3 h-3" />
                              Entraram ({item.added.length}):
                            </p>
                            <ul className="text-[11px] text-slate-700 pl-4 list-disc max-h-24 overflow-y-auto">
                              {item.added.map((c) => (
                                <li key={c.id}>{c.nome}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {item.removed.length > 0 && (
                          <div>
                            <p className="text-[11px] font-bold text-rose-700 flex items-center gap-1">
                              <MinusCircle className="w-3 h-3" />
                              Saíram ({item.removed.length}):
                            </p>
                            <ul className="text-[11px] text-slate-700 pl-4 list-disc max-h-24 overflow-y-auto">
                              {item.removed.map((c) => (
                                <li key={c.id}>{c.nome}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Server Send Confirmation Dialog */}
          {showServerConfirmDialog && report && (
            <div className="p-4 rounded-2xl border-2 border-emerald-300 bg-emerald-50/70 space-y-3">
              <p className="text-xs font-extrabold text-emerald-900">
                Confirmar disparo para os e-mails inscritos?
              </p>
              <p className="text-xs text-slate-700 leading-relaxed">
                Cada inscrito receberá o relatório conforme sua preferência (Todas as marcas, Pós ou Graduação),
                referente a <strong>{report.totalAdded} entrada(s) e {report.totalRemoved} saída(s)</strong>.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowServerConfirmDialog(false)}
                  disabled={isSendingServer}
                  className="px-3.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmServerSend}
                  disabled={isSendingServer}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {isSendingServer ? 'Enviando...' : 'Confirmar e Enviar aos Inscritos'}
                </button>
              </div>
            </div>
          )}

          {/* Optional Manual Google Account Dispatch */}
          <div className="border border-slate-200 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowGoogleFallback(!showGoogleFallback)}
              className="w-full px-4 py-3 bg-slate-50/60 hover:bg-slate-100/70 flex items-center justify-between text-xs font-bold text-slate-700 cursor-pointer transition-colors"
            >
              <span>Envio manual usando sua própria conta Google (opcional)</span>
              {showGoogleFallback ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {showGoogleFallback && (
              <div className="p-4 space-y-3 border-t border-slate-200 bg-white">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  {needsAuth ? (
                    <>
                      <p className="text-xs text-slate-500">
                        Se preferir enviar uma cópia avulsa agora pelo seu próprio Gmail, conecte sua conta:
                      </p>
                      <button
                        type="button"
                        onClick={handleLogin}
                        disabled={isLoggingIn}
                        className="inline-flex items-center gap-2.5 px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                        </svg>
                        <span>{isLoggingIn ? 'Conectando...' : 'Sign in with Google'}</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="text-xs font-semibold text-slate-700">
                          Conectado: {user?.email || 'Conta Google'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-xl text-xs font-bold cursor-pointer transition-all shrink-0"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Sair
                      </button>
                    </>
                  )}
                </div>

                {authError && (
                  <div className="p-2.5 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{authError}</span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={manualRecipientsInput}
                    onChange={(e) => setManualRecipientsInput(e.target.value)}
                    placeholder="Destinatários separados por vírgula"
                    className="flex-1 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={handleRequestGmailSend}
                    disabled={!report || isSendingGmail || needsAuth || isChecking}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Enviar pela minha conta
                  </button>
                </div>

                {showGmailConfirmDialog && report && (
                  <div className="p-3.5 rounded-xl border-2 border-indigo-300 bg-indigo-50/70 space-y-2.5">
                    <p className="text-xs font-extrabold text-indigo-900">
                      Confirmar envio pela sua conta Google?
                    </p>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      Será enviado um e-mail a partir de <strong>{user?.email}</strong> para{' '}
                      <strong>{parsedManualRecipients.join(', ')}</strong> com o relatório de{' '}
                      <strong>
                        {report.totalAdded} entrada(s) e {report.totalRemoved} saída(s)
                      </strong>.
                    </p>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowGmailConfirmDialog(false)}
                        disabled={isSendingGmail}
                        className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmGmailSend}
                        disabled={isSendingGmail}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {isSendingGmail ? 'Enviando...' : 'Confirmar e Enviar'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-slate-500">
            Ao disparar um alerta, a lista atual vira a referência para os próximos avisos.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold cursor-pointer"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={handleRequestServerSend}
              disabled={!report || isSendingServer || isChecking || !backgroundConfig?.smtpConfigured}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Send className="w-3.5 h-3.5" />
              Enviar Alerta aos Inscritos
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
