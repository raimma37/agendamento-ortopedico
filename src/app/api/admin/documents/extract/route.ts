import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  getMaxUploadBytes,
  parseStoredFields,
  sha256Hex,
  sniffMediaType,
} from "@/lib/documents";
import {
  DocumentAgentError,
  extractFieldsFromDocument,
  isDocumentAiConfigured,
} from "@/lib/document-agent";
import { logDocumentAudit } from "@/lib/document-audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Recebe um PDF/imagem, extrai os campos do modelo com IA e devolve os valores
 * para revisão humana. O arquivo é processado somente em memória:
 * não é salvo em disco, banco, cache ou log, e não é enviado à Files API.
 */
export async function POST(request: NextRequest) {
  const { session, errorResponse } = await requireModule("documents");
  if (errorResponse || !session) return errorResponse!;

  if (!isDocumentAiConfigured()) {
    return NextResponse.json(
      { error: "Extração por IA desativada ou sem ANTHROPIC_API_KEY. Preencha manualmente." },
      { status: 503 }
    );
  }

  const limit = checkRateLimit(`doc-extract:${session.userId}`, 20, 10 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Muitas extrações seguidas. Aguarde ${limit.retryAfterSec}s.` },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }

  const maxBytes = getMaxUploadBytes();
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > maxBytes + 64 * 1024) {
    return NextResponse.json(
      { error: `Arquivo acima do limite de ${Math.round(maxBytes / 1024 / 1024)} MB.` },
      { status: 413 }
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Envio inválido." }, { status: 400 });
  }

  const templateId = String(form.get("templateId") || "");
  const file = form.get("file");
  if (!templateId || !(file instanceof File)) {
    return NextResponse.json(
      { error: "Selecione o modelo e anexe o arquivo." },
      { status: 400 }
    );
  }
  if (file.size === 0 || file.size > maxBytes) {
    return NextResponse.json(
      { error: `Arquivo vazio ou acima de ${Math.round(maxBytes / 1024 / 1024)} MB.` },
      { status: 413 }
    );
  }

  const template = await prisma.documentTemplate.findFirst({
    where: { id: templateId, active: true },
  });
  if (!template) {
    return NextResponse.json({ error: "Modelo não encontrado ou inativo." }, { status: 404 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const mediaType = sniffMediaType(buffer);
  if (!mediaType) {
    buffer.fill(0);
    return NextResponse.json(
      { error: "Formato não suportado. Envie PDF, PNG, JPEG ou WEBP." },
      { status: 415 }
    );
  }

  const fileHash = sha256Hex(buffer);
  const fields = parseStoredFields(template.fields);
  const sourceKind = mediaType === "application/pdf" ? "pdf" : "image";

  try {
    const result = await extractFieldsFromDocument({ file: buffer, mediaType, fields });
    const found = Object.values(result.values).filter((v) => v.value !== null).length;

    await logDocumentAudit(session, "EXTRACT", {
      templateId: template.id,
      meta: {
        sourceKind,
        sourceSha256: fileHash,
        sizeBytes: file.size,
        fieldsRequested: fields.length,
        fieldsFound: found,
        model: result.model,
        usedFallback: result.usedFallback,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        values: result.values,
        notes: result.notes,
        source: { kind: sourceKind, sha256: fileHash },
        model: result.model,
        usedFallback: result.usedFallback,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const status = err instanceof DocumentAgentError ? err.status : 500;
    const message =
      err instanceof DocumentAgentError ? err.message : "Falha ao processar o documento.";
    await logDocumentAudit(session, "EXTRACT_FAILED", {
      templateId: template.id,
      meta: { sourceKind, sourceSha256: fileHash, status },
    });
    return NextResponse.json({ error: message }, { status });
  } finally {
    buffer.fill(0);
  }
}
