import crypto from "node:crypto";
import { z } from "zod";

/**
 * Utilitários do módulo de Documentos (atestados, declarações e comprovantes).
 * Modelos usam chaves no formato {{chave}} (letras minúsculas, números e "_").
 */

export const FIELD_KEY_REGEX = /^[a-z][a-z0-9_]{0,39}$/;
const PLACEHOLDER_REGEX = /\{\{\s*([a-z][a-z0-9_]{0,39})\s*\}\}/g;

/** Chaves preenchidas automaticamente pelo sistema (não são extraídas pela IA). */
export const SYSTEM_KEYS = {
  nome_clinica: "Nome da clínica (Configurações)",
  data_emissao: "Data de emissão (dd/mm/aaaa)",
  hora_emissao: "Hora de emissão (hh:mm)",
  codigo_verificacao: "Código único de verificação do documento",
  emitido_por: "Nome do usuário que emitiu o documento",
} as const;

export type SystemKey = keyof typeof SYSTEM_KEYS;

export function isSystemKey(key: string): key is SystemKey {
  return Object.prototype.hasOwnProperty.call(SYSTEM_KEYS, key);
}

export const templateFieldSchema = z.object({
  key: z.string().regex(FIELD_KEY_REGEX, "Chave inválida (use letras minúsculas, números e _)"),
  label: z.string().trim().min(1, "Informe o rótulo do campo").max(80),
  instructions: z.string().trim().max(500).default(""),
  required: z.boolean().default(false),
});

export type TemplateField = z.infer<typeof templateFieldSchema>;

export const templateInputSchema = z.object({
  name: z.string().trim().min(3, "Nome muito curto").max(80),
  description: z.string().trim().max(300).optional().nullable(),
  title: z.string().trim().min(3, "Título muito curto").max(120),
  body: z.string().trim().min(10, "Corpo do documento muito curto").max(8000),
  fields: z.array(templateFieldSchema).max(40, "Máximo de 40 campos por modelo"),
  active: z.boolean().default(true),
});

export type TemplateInput = z.infer<typeof templateInputSchema>;

/** Lista as chaves usadas no texto (título + corpo), sem duplicatas, na ordem em que aparecem. */
export function extractPlaceholderKeys(...texts: string[]): string[] {
  const seen = new Set<string>();
  for (const text of texts) {
    for (const match of text.matchAll(PLACEHOLDER_REGEX)) {
      seen.add(match[1]);
    }
  }
  return [...seen];
}

/**
 * Garante coerência entre o texto e a lista de campos:
 * todo {{chave}} não-sistema precisa ter um campo definido e campos sem uso são descartados.
 */
export function reconcileTemplateFields(input: TemplateInput): {
  fields: TemplateField[];
  error: string | null;
} {
  const used = extractPlaceholderKeys(input.title, input.body).filter((k) => !isSystemKey(k));
  const byKey = new Map(input.fields.map((f) => [f.key, f]));
  const missing = used.filter((k) => !byKey.has(k));
  if (missing.length > 0) {
    return {
      fields: [],
      error: `Defina rótulo/instruções para as chaves: ${missing.map((k) => `{{${k}}}`).join(", ")}`,
    };
  }
  return { fields: used.map((k) => byKey.get(k)!), error: null };
}

export function parseStoredFields(raw: unknown): TemplateField[] {
  const parsed = z.array(templateFieldSchema).safeParse(raw);
  return parsed.success ? parsed.data : [];
}

/** Valores informados pelo usuário para cada chave (limites para evitar abuso). */
export const documentValuesSchema = z
  .record(z.string().regex(FIELD_KEY_REGEX), z.string().max(1000))
  .refine((v) => Object.keys(v).length <= 60, "Campos demais");

export function renderTemplateText(text: string, values: Record<string, string>): string {
  return text.replace(PLACEHOLDER_REGEX, (_m, key: string) => {
    const value = values[key];
    return value && value.trim() ? value.trim() : "________________";
  });
}

export function buildSystemValues(params: {
  clinicName: string;
  verificationCode: string;
  issuedBy: string;
  issuedAt: Date;
}): Record<SystemKey, string> {
  const tz = "America/Sao_Paulo";
  return {
    nome_clinica: params.clinicName,
    data_emissao: params.issuedAt.toLocaleDateString("pt-BR", { timeZone: tz }),
    hora_emissao: params.issuedAt.toLocaleTimeString("pt-BR", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
    }),
    codigo_verificacao: params.verificationCode,
    emitido_por: params.issuedBy,
  };
}

/** Código legível sem caracteres ambíguos (0/O, 1/I). Ex: "K7QM-3XRT". */
export function generateVerificationCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += alphabet[bytes[i] % alphabet.length];
    if (i === 3) out += "-";
  }
  return out;
}

// ---------------------------------------------------------------------------
// Validação de arquivos enviados (pela assinatura binária, não pela extensão)
// ---------------------------------------------------------------------------

export type AcceptedMediaType =
  | "application/pdf"
  | "image/png"
  | "image/jpeg"
  | "image/webp";

export function sniffMediaType(buf: Buffer): AcceptedMediaType | null {
  if (buf.length < 12) return null;
  if (buf.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a
  ) {
    return "image/png";
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (
    buf.subarray(0, 4).toString("latin1") === "RIFF" &&
    buf.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function getMaxUploadBytes(): number {
  const mb = Number(process.env.DOCUMENT_AI_MAX_FILE_MB || 10);
  const safeMb = Number.isFinite(mb) && mb > 0 ? Math.min(mb, 30) : 10;
  return Math.floor(safeMb * 1024 * 1024);
}

export function sha256Hex(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}
