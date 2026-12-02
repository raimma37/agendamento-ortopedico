import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { renderTemplateText } from "@/lib/documents";
import { logDocumentAudit } from "@/lib/document-audit";

export const dynamic = "force-dynamic";

/** Reabre um documento emitido (para reimpressão). Cada acesso fica registrado na auditoria. */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireModule("documents");
  if (errorResponse || !session) return errorResponse!;
  const { id } = await context.params;

  const doc = await prisma.generatedDocument.findUnique({
    where: { id },
    include: { template: true },
  });
  if (!doc) {
    return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
  }

  let values: Record<string, string>;
  try {
    values = JSON.parse(decryptSecret(doc.valuesEncrypted));
  } catch {
    return NextResponse.json(
      { error: "Não foi possível descriptografar o documento (chave alterada?)." },
      { status: 500 }
    );
  }

  await logDocumentAudit(session, "VIEW", { templateId: doc.templateId, documentId: doc.id });

  return NextResponse.json(
    {
      document: {
        id: doc.id,
        verificationCode: doc.verificationCode,
        clinicName: values.nome_clinica || "",
        title: renderTemplateText(doc.template.title, values),
        body: renderTemplateText(doc.template.body, values),
        issuedAtLabel: `${values.data_emissao || ""} ${values.hora_emissao || ""}`.trim(),
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireModule("documents");
  if (errorResponse || !session) return errorResponse!;
  const { id } = await context.params;

  const deleted = await prisma.generatedDocument.delete({ where: { id } }).catch(() => null);
  if (!deleted) {
    return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
  }
  await logDocumentAudit(session, "DELETE", {
    templateId: deleted.templateId,
    documentId: id,
  });
  return NextResponse.json({ ok: true });
}
