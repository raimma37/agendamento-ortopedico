"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  FilePlus2,
  FileText,
  History,
  Loader2,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { downloadGeneratedDocumentPdf, type RenderedDocument } from "@/lib/document-pdf";

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

interface TemplateField {
  key: string;
  label: string;
  instructions: string;
  required: boolean;
}

interface DocumentTemplate {
  id: string;
  name: string;
  description: string | null;
  title: string;
  body: string;
  fields: TemplateField[];
  active: boolean;
  documentsCount: number;
}

interface HistoryItem {
  id: string;
  verificationCode: string;
  templateName: string;
  sourceKind: string;
  aiAssisted: boolean;
  createdByName: string;
  createdAt: string;
}

type Confidence = "alta" | "media" | "baixa";

interface ExtractionState {
  notes: string[];
  source: { kind: "pdf" | "image"; sha256: string };
  confidence: Record<string, Confidence | "nao_encontrado">;
  model: string;
}

type Tab = "emitir" | "modelos" | "historico";

const PLACEHOLDER_REGEX = /\{\{\s*([a-z][a-z0-9_]{0,39})\s*\}\}/g;
const ACCEPTED_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
const MAX_FILE_MB = 10;

const inputCls =
  "w-full h-10 px-3 rounded-xl border border-[#322e66] bg-[#141230] text-white placeholder-[#7673a3] text-sm focus:outline-none focus:ring-2 focus:ring-[#8b6dff]";
const cardCls = "bg-[#1b183d] rounded-2xl border border-[#2d295e] p-5 shadow-lg shadow-black/20";
const btnPrimary =
  "h-10 px-4 rounded-xl bg-gradient-to-r from-[#9274ff] to-[#684aff] text-white text-sm font-bold flex items-center justify-center gap-2 border border-white/60 hover:border-white disabled:opacity-50 disabled:cursor-not-allowed";
const btnGhost =
  "h-10 px-4 rounded-xl bg-[#221f4a] text-[#d5d3f5] text-sm font-semibold flex items-center justify-center gap-2 border border-white/30 hover:border-white/80 disabled:opacity-50";

function extractKeys(...texts: string[]): string[] {
  const seen = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(PLACEHOLDER_REGEX)) seen.add(m[1]);
  return [...seen];
}

// ---------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------

export default function AdminDocumentsPage() {
  const [tab, setTab] = useState<Tab>("emitir");
  const [templates, setTemplates] = useState<DocumentTemplate[]>([]);
  const [systemKeys, setSystemKeys] = useState<Record<string, string>>({});
  const [ai, setAi] = useState<{ enabled: boolean; model: string } | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, dRes] = await Promise.all([
        fetch("/api/admin/document-templates", { cache: "no-store" }),
        fetch("/api/admin/documents", { cache: "no-store" }),
      ]);
      if (tRes.ok) {
        const json = await tRes.json();
        setTemplates(json.templates || []);
        setSystemKeys(json.systemKeys || {});
      }
      if (dRes.ok) {
        const json = await dRes.json();
        setHistory(json.documents || []);
        setAi(json.ai || null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const tabs: Array<{ id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "emitir", label: "Emitir documento", icon: FilePlus2 },
    { id: "modelos", label: "Modelos", icon: FileText },
    { id: "historico", label: "Histórico", icon: History },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Documentos & Atestados
          </h1>
          <p className="text-sm text-[#9c99c4]">
            Envie um PDF ou foto, a IA extrai os dados e você revisa antes de emitir.
          </p>
        </div>
        {ai && (
          <div
            className={`text-xs font-semibold px-3 py-2 rounded-xl border flex items-center gap-2 ${
              ai.enabled
                ? "bg-emerald-500/10 border-emerald-400/40 text-emerald-300"
                : "bg-amber-500/10 border-amber-400/40 text-amber-300"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {ai.enabled ? `IA ativa (${ai.model})` : "IA desativada — preenchimento manual"}
          </div>
        )}
      </div>

      <PrivacyNotice />

      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`h-10 px-4 rounded-xl text-sm font-semibold border flex items-center gap-2 whitespace-nowrap transition-colors ${
                active
                  ? "bg-gradient-to-r from-[#9274ff] to-[#684aff] text-white border-white/70"
                  : "bg-[#1b183d] text-[#9f9cc6] border-[#2d295e] hover:text-white hover:border-white/30"
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className={`${cardCls} text-center text-[#9c99c4]`}>
          <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2 text-[#8b6dff]" />
          Carregando...
        </div>
      ) : tab === "emitir" ? (
        <IssueTab
          templates={templates.filter((t) => t.active)}
          aiEnabled={Boolean(ai?.enabled)}
          onIssued={loadAll}
        />
      ) : tab === "modelos" ? (
        <TemplatesTab templates={templates} systemKeys={systemKeys} onChanged={loadAll} />
      ) : (
        <HistoryTab items={history} onChanged={loadAll} />
      )}
    </div>
  );
}

function PrivacyNotice() {
  return (
    <div className="rounded-2xl border border-[#3a3578] bg-[#17143a] px-4 py-3 text-xs text-[#b9b6e0] flex gap-3">
      <ShieldCheck className="h-4 w-4 text-[#957bff] shrink-0 mt-0.5" />
      <p className="leading-relaxed">
        <strong className="text-white">Privacidade:</strong> o arquivo enviado é processado apenas
        em memória e descartado — não é salvo no servidor nem usado para treinar modelos de IA
        (API comercial da Anthropic). Somente os valores revisados são guardados, criptografados.
        Envie apenas o necessário e confira todos os dados antes de emitir.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Aba: Emitir documento
// ---------------------------------------------------------------------------

function IssueTab({
  templates,
  aiEnabled,
  onIssued,
}: {
  templates: DocumentTemplate[];
  aiEnabled: boolean;
  onIssued: () => void;
}) {
  const [templateId, setTemplateId] = useState(templates[0]?.id || "");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [extraction, setExtraction] = useState<ExtractionState | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<RenderedDocument | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const captureInputRef = useRef<HTMLInputElement>(null);

  function openCamera() {
    setError(null);
    // Câmera dentro da página exige contexto seguro (HTTPS ou localhost).
    // Sem isso (ex: celular acessando por http://IP-da-rede), usa a câmera nativa do aparelho.
    if (window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function") {
      setCameraOpen(true);
    } else {
      captureInputRef.current?.click();
    }
  }

  const template = templates.find((t) => t.id === templateId) || null;

  useEffect(() => {
    if (!templateId && templates[0]) setTemplateId(templates[0].id);
  }, [templates, templateId]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function resetAll() {
    setFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setValues({});
    setExtraction(null);
    setReviewed(false);
    setError(null);
    setIssued(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleFile(f: File | null) {
    setError(null);
    setExtraction(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    if (!f) {
      setFile(null);
      return;
    }
    if (!ACCEPTED_TYPES.includes(f.type)) {
      setError("Formato não suportado. Envie PDF, PNG, JPEG ou WEBP.");
      return;
    }
    if (f.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`Arquivo acima de ${MAX_FILE_MB} MB.`);
      return;
    }
    setFile(f);
    if (f.type.startsWith("image/")) setPreviewUrl(URL.createObjectURL(f));
  }

  async function runExtraction() {
    if (!file || !template) return;
    setExtracting(true);
    setError(null);
    setReviewed(false);
    try {
      const form = new FormData();
      form.append("templateId", template.id);
      form.append("file", file);
      const res = await fetch("/api/admin/documents/extract", { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Falha na extração.");
        return;
      }
      const nextValues: Record<string, string> = { ...values };
      const confidence: ExtractionState["confidence"] = {};
      for (const f of template.fields) {
        const item = json.values?.[f.key] as { value: string | null; confidence: Confidence } | undefined;
        if (item?.value) {
          nextValues[f.key] = item.value;
          confidence[f.key] = item.confidence;
        } else {
          confidence[f.key] = "nao_encontrado";
        }
      }
      setValues(nextValues);
      setExtraction({
        notes: json.notes || [],
        source: json.source,
        confidence,
        model: json.model,
      });
    } catch {
      setError("Falha de rede ao enviar o arquivo.");
    } finally {
      setExtracting(false);
    }
  }

  async function issueDocument() {
    if (!template) return;
    setIssuing(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: template.id,
          values,
          sourceKind: extraction?.source.kind || "manual",
          sourceSha256: extraction?.source.sha256 || null,
          aiAssisted: Boolean(extraction),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Falha ao emitir documento.");
        return;
      }
      setIssued(json.document);
      downloadGeneratedDocumentPdf(json.document);
      // Descarta o arquivo de origem da memória do navegador assim que o documento é emitido.
      setFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      onIssued();
    } finally {
      setIssuing(false);
    }
  }

  if (templates.length === 0) {
    return (
      <div className={`${cardCls} text-center text-[#9c99c4]`}>
        Nenhum modelo ativo. Cadastre um modelo na aba <strong>Modelos</strong>.
      </div>
    );
  }

  if (issued) {
    return (
      <div className={`${cardCls} text-center space-y-4`}>
        <CheckCircle2 className="h-10 w-10 text-emerald-400 mx-auto" />
        <div>
          <div className="text-lg font-bold text-white">Documento emitido</div>
          <div className="text-sm text-[#9c99c4]">
            Código de verificação: <span className="font-mono text-white">{issued.verificationCode}</span>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 justify-center">
          <button type="button" className={btnGhost} onClick={() => downloadGeneratedDocumentPdf(issued)}>
            <Download className="h-4 w-4" /> Baixar PDF novamente
          </button>
          <button type="button" className={btnPrimary} onClick={resetAll}>
            <FilePlus2 className="h-4 w-4" /> Emitir outro
          </button>
        </div>
      </div>
    );
  }

  const missingRequired = template
    ? template.fields.filter((f) => f.required && !values[f.key]?.trim())
    : [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Coluna 1: modelo + arquivo */}
      <div className="space-y-5">
        <div className={cardCls}>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#8d8ab8] mb-2">
            1. Modelo de documento
          </label>
          <select
            value={templateId}
            onChange={(e) => {
              setTemplateId(e.target.value);
              setValues({});
              setExtraction(null);
              setReviewed(false);
            }}
            className={inputCls}
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          {template?.description && (
            <p className="text-xs text-[#9c99c4] mt-2">{template.description}</p>
          )}
        </div>

        <div className={cardCls}>
          <div className="text-xs font-semibold uppercase tracking-wider text-[#8d8ab8] mb-2">
            2. Documento de origem (opcional)
          </div>
          <label
            className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#3a3578] bg-[#141230] px-4 py-6 text-center cursor-pointer hover:border-[#8b6dff]"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFile(e.dataTransfer.files?.[0] || null);
            }}
          >
            <Upload className="h-6 w-6 text-[#957bff]" />
            <span className="text-sm text-white font-semibold">
              {file ? file.name : "Arraste ou clique para enviar PDF / imagem"}
            </span>
            <span className="text-[11px] text-[#8d8ab8]">
              PDF, PNG, JPEG ou WEBP • até {MAX_FILE_MB} MB
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0] || null)}
            />
          </label>

          {/* Fallback: abre a câmera nativa do celular diretamente */}
          <input
            ref={captureInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              handleFile(e.target.files?.[0] || null);
              e.target.value = "";
            }}
          />

          <button type="button" className={`${btnGhost} w-full mt-3`} onClick={openCamera}>
            <Camera className="h-4 w-4 text-[#957bff]" /> Tirar foto com a câmera
          </button>

          {cameraOpen && (
            <CameraCaptureModal
              onClose={() => setCameraOpen(false)}
              onCapture={(captured) => {
                setCameraOpen(false);
                handleFile(captured);
              }}
              onUnavailable={(message) => {
                setCameraOpen(false);
                setError(message);
              }}
            />
          )}

          {previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt="Pré-visualização do documento enviado"
              className="mt-3 max-h-80 w-full object-contain rounded-xl border border-[#2d295e] bg-white"
            />
          )}

          <div className="flex flex-col sm:flex-row gap-2 mt-3">
            <button
              type="button"
              className={btnPrimary}
              disabled={!file || !aiEnabled || extracting}
              onClick={runExtraction}
              title={aiEnabled ? "" : "Configure ANTHROPIC_API_KEY para habilitar"}
            >
              {extracting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {extracting ? "Extraindo dados..." : "Extrair dados com IA"}
            </button>
            {file && (
              <button type="button" className={btnGhost} onClick={() => handleFile(null)}>
                <X className="h-4 w-4" /> Remover arquivo
              </button>
            )}
          </div>

          {extraction && extraction.notes.length > 0 && (
            <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" /> Observações da IA
              </div>
              {extraction.notes.map((n, i) => (
                <div key={i}>• {n}</div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Coluna 2: campos + emissão */}
      <div className={`${cardCls} space-y-4`}>
        <div className="text-xs font-semibold uppercase tracking-wider text-[#8d8ab8]">
          3. Revise e complete os dados
        </div>
        {template?.fields.map((f) => {
          const conf = extraction?.confidence[f.key];
          return (
            <div key={f.key}>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-sm font-semibold text-white">
                  {f.label}
                  {f.required && <span className="text-rose-300"> *</span>}
                </label>
                {conf && <ConfidenceBadge value={conf} />}
              </div>
              <input
                type="text"
                value={values[f.key] || ""}
                onChange={(e) => {
                  setValues((v) => ({ ...v, [f.key]: e.target.value }));
                  setReviewed(false);
                }}
                maxLength={1000}
                className={`${inputCls} ${conf === "baixa" || conf === "nao_encontrado" ? "border-amber-400/60" : ""}`}
              />
            </div>
          );
        })}

        <label className="flex items-start gap-2 text-xs text-[#c7c4eb] pt-2">
          <input
            type="checkbox"
            checked={reviewed}
            onChange={(e) => setReviewed(e.target.checked)}
            className="mt-0.5 accent-[#8b6dff]"
          />
          Conferi todos os dados com o documento de origem e confirmo que estão corretos.
        </label>

        {error && (
          <div className="rounded-xl border border-rose-400/50 bg-rose-500/10 p-3 text-sm text-rose-200">
            {error}
          </div>
        )}

        <button
          type="button"
          className={`${btnPrimary} w-full`}
          disabled={!reviewed || issuing || missingRequired.length > 0}
          onClick={issueDocument}
        >
          {issuing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Emitir e baixar PDF
        </button>
        {missingRequired.length > 0 && (
          <p className="text-[11px] text-[#8d8ab8]">
            Obrigatórios pendentes: {missingRequired.map((f) => f.label).join(", ")}
          </p>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Captura pela câmera (pede permissão ao navegador; a foto fica só em memória)
// ---------------------------------------------------------------------------

function CameraCaptureModal({
  onClose,
  onCapture,
  onUnavailable,
}: {
  onClose: () => void;
  onCapture: (file: File) => void;
  onUnavailable: (message: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const onUnavailableRef = useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    let cancelled = false;
    navigator.mediaDevices
      .getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
        setReady(true);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const name = err instanceof DOMException ? err.name : "";
        onUnavailableRef.current(
          name === "NotAllowedError"
            ? "Permissão da câmera negada. Libere o acesso nas configurações do navegador ou envie um arquivo."
            : name === "NotFoundError" || name === "OverconstrainedError"
              ? "Nenhuma câmera encontrada neste dispositivo."
              : "Não foi possível abrir a câmera."
        );
      });
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [stopStream]);

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    setCapturing(true);
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setCapturing(false);
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        // Limpa o quadro do canvas e desliga a câmera assim que a foto é obtida.
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.width = 0;
        canvas.height = 0;
        stopStream();
        setCapturing(false);
        if (!blob) return;
        onCapture(new File([blob], `foto-documento-${Date.now()}.jpg`, { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.9
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex flex-col" role="dialog" aria-modal="true">
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <span className="text-sm font-semibold">Enquadre o documento inteiro e com boa luz</span>
        <button
          type="button"
          aria-label="Fechar câmera"
          className="h-10 w-10 rounded-xl bg-white/10 border border-white/40 flex items-center justify-center"
          onClick={() => {
            stopStream();
            onClose();
          }}
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center px-2">
        {!ready && <Loader2 className="h-8 w-8 animate-spin text-[#8b6dff] absolute" />}
        <video
          ref={videoRef}
          playsInline
          muted
          className="h-full w-full object-contain rounded-xl bg-black"
        />
      </div>
      <div className="p-5 flex justify-center">
        <button
          type="button"
          aria-label="Capturar foto"
          disabled={!ready || capturing}
          onClick={capture}
          className="h-16 w-16 rounded-full bg-white border-4 border-[#8b6dff] disabled:opacity-50 flex items-center justify-center"
        >
          {capturing ? (
            <Loader2 className="h-6 w-6 animate-spin text-[#684aff]" />
          ) : (
            <Camera className="h-6 w-6 text-[#684aff]" />
          )}
        </button>
      </div>
    </div>
  );
}

function ConfidenceBadge({ value }: { value: Confidence | "nao_encontrado" }) {
  const map = {
    alta: { label: "IA • alta confiança", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-400/40" },
    media: { label: "IA • confira", cls: "bg-sky-500/15 text-sky-300 border-sky-400/40" },
    baixa: { label: "IA • baixa confiança", cls: "bg-amber-500/15 text-amber-300 border-amber-400/40" },
    nao_encontrado: { label: "não encontrado", cls: "bg-rose-500/15 text-rose-300 border-rose-400/40" },
  } as const;
  const item = map[value];
  return (
    <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${item.cls}`}>
      {item.label}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Aba: Modelos
// ---------------------------------------------------------------------------

interface TemplateDraft {
  id: string | null;
  name: string;
  description: string;
  title: string;
  body: string;
  active: boolean;
  fields: Record<string, TemplateField>;
}

function emptyDraft(): TemplateDraft {
  return { id: null, name: "", description: "", title: "", body: "", active: true, fields: {} };
}

function TemplatesTab({
  templates,
  systemKeys,
  onChanged,
}: {
  templates: DocumentTemplate[];
  systemKeys: Record<string, string>;
  onChanged: () => void;
}) {
  const [draft, setDraft] = useState<TemplateDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState("");
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const usedKeys = useMemo(
    () => (draft ? extractKeys(draft.title, draft.body).filter((k) => !(k in systemKeys)) : []),
    [draft, systemKeys]
  );

  function edit(t: DocumentTemplate) {
    setError(null);
    setDraft({
      id: t.id,
      name: t.name,
      description: t.description || "",
      title: t.title,
      body: t.body,
      active: t.active,
      fields: Object.fromEntries(t.fields.map((f) => [f.key, f])),
    });
  }

  function insertKey(key: string) {
    if (!draft) return;
    const token = `{{${key}}}`;
    const el = bodyRef.current;
    if (el) {
      const start = el.selectionStart ?? draft.body.length;
      const end = el.selectionEnd ?? draft.body.length;
      const body = draft.body.slice(0, start) + token + draft.body.slice(end);
      setDraft({ ...draft, body });
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + token.length, start + token.length);
      });
    } else {
      setDraft({ ...draft, body: draft.body + token });
    }
  }

  function updateField(key: string, patch: Partial<TemplateField>) {
    if (!draft) return;
    const current = draft.fields[key] || { key, label: "", instructions: "", required: false };
    setDraft({ ...draft, fields: { ...draft.fields, [key]: { ...current, ...patch } } });
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      const fields = usedKeys.map(
        (k) => draft.fields[k] || { key: k, label: "", instructions: "", required: false }
      );
      const res = await fetch(
        draft.id ? `/api/admin/document-templates/${draft.id}` : "/api/admin/document-templates",
        {
          method: draft.id ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: draft.name,
            description: draft.description || null,
            title: draft.title,
            body: draft.body,
            active: draft.active,
            fields,
          }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Falha ao salvar modelo.");
        return;
      }
      setDraft(null);
      onChanged();
    } finally {
      setSaving(false);
    }
  }

  async function remove(t: DocumentTemplate) {
    if (!confirm(`Excluir o modelo "${t.name}"?`)) return;
    const res = await fetch(`/api/admin/document-templates/${t.id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (json.message) alert(json.message);
    onChanged();
  }

  if (draft) {
    return (
      <div className={`${cardCls} space-y-4`}>
        <div className="flex items-center justify-between">
          <div className="text-lg font-bold text-white">
            {draft.id ? "Editar modelo" : "Novo modelo"}
          </div>
          <button type="button" className={btnGhost} onClick={() => setDraft(null)}>
            <X className="h-4 w-4" /> Cancelar
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-[#8d8ab8]">Nome do modelo</label>
            <input
              className={inputCls}
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="Ex: Atestado de Comparecimento"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#8d8ab8]">Título impresso</label>
            <input
              className={inputCls}
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="Ex: ATESTADO DE COMPARECIMENTO"
            />
          </div>
        </div>
        <div>
          <label className="text-xs font-semibold text-[#8d8ab8]">Descrição (uso interno)</label>
          <input
            className={inputCls}
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-[#8d8ab8]">
            Texto do documento — use chaves no formato <code className="text-white">{"{{nome_da_chave}}"}</code>
          </label>
          <textarea
            ref={bodyRef}
            className={`${inputCls} h-56 py-2 font-mono leading-relaxed`}
            value={draft.body}
            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
          />
          <div className="flex flex-wrap gap-1.5 mt-2">
            <span className="text-[11px] text-[#8d8ab8] mr-1 self-center">Automáticas:</span>
            {Object.entries(systemKeys).map(([k, desc]) => (
              <button
                key={k}
                type="button"
                title={desc}
                onClick={() => insertKey(k)}
                className="text-[11px] font-mono px-2 py-1 rounded-lg bg-[#221f4a] border border-[#3a3578] text-[#c7c4eb] hover:border-white/60"
              >
                {`{{${k}}}`}
              </button>
            ))}
          </div>
          <div className="flex gap-2 mt-2">
            <input
              className={`${inputCls} font-mono`}
              placeholder="nova_chave (ex: nome_paciente)"
              value={newKey}
              onChange={(e) => setNewKey(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))}
            />
            <button
              type="button"
              className={btnGhost}
              disabled={!/^[a-z][a-z0-9_]{0,39}$/.test(newKey)}
              onClick={() => {
                insertKey(newKey);
                setNewKey("");
              }}
            >
              <Plus className="h-4 w-4" /> Inserir chave
            </button>
          </div>
        </div>

        <div className="space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#8d8ab8]">
            Campos variáveis — instruções de extração para a IA
          </div>
          {usedKeys.length === 0 && (
            <p className="text-sm text-[#9c99c4]">Nenhuma chave variável no texto ainda.</p>
          )}
          {usedKeys.map((k) => {
            const f = draft.fields[k] || { key: k, label: "", instructions: "", required: false };
            return (
              <div key={k} className="rounded-xl border border-[#2d295e] bg-[#141230] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <code className="text-sm text-[#b39eff]">{`{{${k}}}`}</code>
                  <label className="text-xs text-[#c7c4eb] flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={f.required}
                      onChange={(e) => updateField(k, { required: e.target.checked })}
                      className="accent-[#8b6dff]"
                    />
                    Obrigatório
                  </label>
                </div>
                <input
                  className={inputCls}
                  placeholder="Rótulo (ex: Nome do paciente)"
                  value={f.label}
                  onChange={(e) => updateField(k, { label: e.target.value })}
                />
                <input
                  className={inputCls}
                  placeholder="Instrução para a IA (ex: data do atendimento no formato dd/mm/aaaa)"
                  value={f.instructions}
                  maxLength={500}
                  onChange={(e) => updateField(k, { instructions: e.target.value })}
                />
              </div>
            );
          })}
        </div>

        <label className="flex items-center gap-2 text-sm text-[#c7c4eb]">
          <input
            type="checkbox"
            checked={draft.active}
            onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
            className="accent-[#8b6dff]"
          />
          Modelo ativo
        </label>

        {error && (
          <div className="rounded-xl border border-rose-400/50 bg-rose-500/10 p-3 text-sm text-rose-200">
            {error}
          </div>
        )}

        <button type="button" className={btnPrimary} disabled={saving} onClick={save}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
          Salvar modelo
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          className={btnPrimary}
          onClick={() => {
            setError(null);
            setDraft(emptyDraft());
          }}
        >
          <Plus className="h-4 w-4" /> Novo modelo
        </button>
      </div>
      {templates.length === 0 && (
        <div className={`${cardCls} text-center text-[#9c99c4]`}>Nenhum modelo cadastrado.</div>
      )}
      {templates.map((t) => (
        <div key={t.id} className={`${cardCls} flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
          <div className="min-w-0">
            <div className="font-bold text-white flex items-center gap-2">
              {t.name}
              {!t.active && (
                <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-500/20 text-slate-300 border border-slate-400/40">
                  Inativo
                </span>
              )}
            </div>
            <div className="text-xs text-[#9c99c4] mt-0.5">
              {t.fields.length} campo(s) variável(is) • {t.documentsCount} documento(s) emitido(s)
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <button type="button" className={btnGhost} onClick={() => edit(t)}>
              <Pencil className="h-4 w-4" /> Editar
            </button>
            <button type="button" className={btnGhost} onClick={() => remove(t)}>
              <Trash2 className="h-4 w-4 text-rose-300" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Aba: Histórico
// ---------------------------------------------------------------------------

function HistoryTab({ items, onChanged }: { items: HistoryItem[]; onChanged: () => void }) {
  const [busyId, setBusyId] = useState<string | null>(null);

  async function redownload(id: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/documents/${id}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(json.error || "Falha ao abrir documento.");
        return;
      }
      downloadGeneratedDocumentPdf(json.document);
    } finally {
      setBusyId(null);
    }
  }

  async function remove(id: string) {
    if (!confirm("Excluir definitivamente este documento emitido? Esta ação não pode ser desfeita.")) return;
    setBusyId(id);
    await fetch(`/api/admin/documents/${id}`, { method: "DELETE" });
    setBusyId(null);
    onChanged();
  }

  if (items.length === 0) {
    return <div className={`${cardCls} text-center text-[#9c99c4]`}>Nenhum documento emitido ainda.</div>;
  }

  return (
    <div className="space-y-2">
      {items.map((d) => (
        <div key={d.id} className={`${cardCls} flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4`}>
          <div className="min-w-0">
            <div className="font-bold text-white">{d.templateName}</div>
            <div className="text-xs text-[#9c99c4] mt-0.5">
              <span className="font-mono text-[#c7c4eb]">{d.verificationCode}</span> •{" "}
              {new Date(d.createdAt).toLocaleString("pt-BR")} • por {d.createdByName} •{" "}
              {d.aiAssisted ? `IA (${d.sourceKind === "pdf" ? "PDF" : "imagem"})` : "manual"}
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              className={btnGhost}
              disabled={busyId === d.id}
              onClick={() => redownload(d.id)}
            >
              <Download className="h-4 w-4" /> PDF
            </button>
            <button
              type="button"
              className={btnGhost}
              disabled={busyId === d.id}
              onClick={() => remove(d.id)}
            >
              <Trash2 className="h-4 w-4 text-rose-300" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
