import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/auth";
import {
  parseStoredFields,
  reconcileTemplateFields,
  SYSTEM_KEYS,
  templateInputSchema,
} from "@/lib/documents";
import { logDocumentAudit } from "@/lib/document-audit";

export const dynamic = "force-dynamic";

export async function GET() {
  const { errorResponse } = await requireModule("documents");
  if (errorResponse) return errorResponse;

  const templates = await prisma.documentTemplate.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
    include: { _count: { select: { documents: true } } },
  });

  return NextResponse.json({
    systemKeys: SYSTEM_KEYS,
    templates: templates.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      title: t.title,
      body: t.body,
      fields: parseStoredFields(t.fields),
      active: t.active,
      documentsCount: t._count.documents,
      updatedAt: t.updatedAt,
    })),
  });
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await requireModule("documents");
  if (errorResponse || !session) return errorResponse!;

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
    const template = await prisma.documentTemplate.create({
      data: { ...parsed.data, fields },
    });
    await logDocumentAudit(session, "TEMPLATE_CREATE", { templateId: template.id });
    return NextResponse.json({ ok: true, template }, { status: 201 });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json(
        { error: "Já existe um modelo com este nome." },
        { status: 409 }
      );
    }
    throw err;
  }
}
