import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import {
  buildSystemValues,
  documentValuesSchema,
  generateVerificationCode,
  parseStoredFields,
  renderTemplateText,
} from "@/lib/documents";
import { getDocumentAiModel, isDocumentAiConfigured } from "@/lib/document-agent";
import { logDocumentAudit } from "@/lib/document-audit";

export const dynamic = "force-dynamic";

const generateSchema = z.object({
  templateId: z.string().min(1),
  values: documentValuesSchema,
  sourceKind: z.enum(["manual", "pdf", "image"]).default("manual"),
  sourceSha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional()
    .nullable(),
  aiAssisted: z.boolean().default(false),
});

export async function GET(request: NextRequest) {
  const { errorResponse } = await requireModule("documents");
  if (errorResponse) return errorResponse;

  const take = Math.min(Number(request.nextUrl.searchParams.get("take") || 50), 200);
  const documents = await prisma.generatedDocument.findMany({
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      verificationCode: true,
      templateName: true,
      sourceKind: true,
      aiAssisted: true,
      createdByName: true,
      createdAt: true,
    },
  });

  return NextResponse.json(
    {
      ai: { enabled: isDocumentAiConfigured(), model: getDocumentAiModel() },
      documents,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await requireModule("documents");
  if (errorResponse || !session) return errorResponse!;

  const body = await request.json().catch(() => null);
  const parsed = generateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message || "Dados inválidos" },
      { status: 400 }
    );
  }
  const { templateId, values, sourceKind, sourceSha256, aiAssisted } = parsed.data;

  const template = await prisma.documentTemplate.findFirst({
    where: { id: templateId, active: true },
  });
  if (!template) {
    return NextResponse.json({ error: "Modelo não encontrado ou inativo." }, { status: 404 });
  }

  const fields = parseStoredFields(template.fields);
  const cleanValues: Record<string, string> = {};
  for (const f of fields) {
    cleanValues[f.key] = (values[f.key] ?? "").trim();
  }
  const missing = fields.filter((f) => f.required && !cleanValues[f.key]);
  if (missing.length > 0) {
    return NextResponse.json(
      { error: `Preencha os campos obrigatórios: ${missing.map((f) => f.label).join(", ")}` },
      { status: 400 }
    );
  }

  const settings = await prisma.clinicSettings.findUnique({ where: { id: 1 } });
  const issuedAt = new Date();
  const verificationCode = generateVerificationCode();
  const systemValues = buildSystemValues({
    clinicName: settings?.clinicName || "Clínica",
    verificationCode,
    issuedBy: session.name,
    issuedAt,
  });
  const allValues = { ...cleanValues, ...systemValues };

  const doc = await prisma.generatedDocument.create({
    data: {
      verificationCode,
      templateId: template.id,
      templateName: template.name,
      valuesEncrypted: encryptSecret(JSON.stringify(allValues)),
      sourceKind,
      sourceSha256: sourceSha256 ?? null,
      aiAssisted,
      createdById: session.userId,
      createdByName: session.name,
      createdAt: issuedAt,
    },
  });

  await logDocumentAudit(session, "GENERATE", {
    templateId: template.id,
    documentId: doc.id,
    meta: { sourceKind, aiAssisted },
  });

  return NextResponse.json(
    {
      ok: true,
      document: {
        id: doc.id,
        verificationCode,
        clinicName: systemValues.nome_clinica,
        title: renderTemplateText(template.title, allValues),
        body: renderTemplateText(template.body, allValues),
        issuedAtLabel: `${systemValues.data_emissao} ${systemValues.hora_emissao}`,
      },
    },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}
