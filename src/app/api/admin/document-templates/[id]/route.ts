import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/auth";
import { reconcileTemplateFields, templateInputSchema } from "@/lib/documents";
import { logDocumentAudit } from "@/lib/document-audit";

export const dynamic = "force-dynamic";

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireModule("documents");
  if (errorResponse || !session) return errorResponse!;
  const { id } = await context.params;

  const body = await request.json().catch(() => null);
  const parsed = templateInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message || "Dados inválidos" },
      { status: 400 }
    );
  }
  const { fields, error } = reconcileTemplateFields(parsed.data);
  if (error) return NextResponse.json({ error }, { status: 400 });

  try {
    const template = await prisma.documentTemplate.update({
      where: { id },
      data: { ...parsed.data, fields },
    });
    await logDocumentAudit(session, "TEMPLATE_UPDATE", { templateId: id });
    return NextResponse.json({ ok: true, template });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2025") {
        return NextResponse.json({ error: "Modelo não encontrado." }, { status: 404 });
      }
      if (err.code === "P2002") {
        return NextResponse.json(
          { error: "Já existe um modelo com este nome." },
          { status: 409 }
        );
      }
    }
    throw err;
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireModule("documents");
  if (errorResponse || !session) return errorResponse!;
  const { id } = await context.params;

  const count = await prisma.generatedDocument.count({ where: { templateId: id } });
  if (count > 0) {
    // Mantém o histórico íntegro: modelos já usados são apenas desativados.
    await prisma.documentTemplate
      .update({ where: { id }, data: { active: false } })
      .catch(() => null);
    await logDocumentAudit(session, "TEMPLATE_UPDATE", {
      templateId: id,
      meta: { deactivated: true },
    });
    return NextResponse.json({
      ok: true,
      deactivated: true,
      message: "Modelo já possui documentos emitidos e foi apenas desativado.",
    });
  }

  const deleted = await prisma.documentTemplate.delete({ where: { id } }).catch(() => null);
  if (!deleted) {
    return NextResponse.json({ error: "Modelo não encontrado." }, { status: 404 });
  }
  await logDocumentAudit(session, "TEMPLATE_DELETE", { templateId: id });
  return NextResponse.json({ ok: true, deleted: true });
}
