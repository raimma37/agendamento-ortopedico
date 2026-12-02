import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import type { AdminSessionPayload } from "./auth";

/**
 * Registra eventos do módulo de documentos.
 * NUNCA inclua em `meta` valores extraídos, nomes de pacientes ou conteúdo do arquivo.
 */
export async function logDocumentAudit(
  session: Pick<AdminSessionPayload, "userId" | "name">,
  action: string,
  extra: {
    templateId?: string | null;
    documentId?: string | null;
    meta?: Prisma.InputJsonValue;
  } = {}
): Promise<void> {
  try {
    await prisma.documentAuditLog.create({
      data: {
        action,
        userId: session.userId,
        userName: session.name,
        templateId: extra.templateId ?? null,
        documentId: extra.documentId ?? null,
        meta: extra.meta,
      },
    });
  } catch {
    // Falha de auditoria não deve derrubar a operação principal.
  }
}
