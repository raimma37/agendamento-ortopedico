import { jsPDF } from "jspdf";

export interface RenderedDocument {
  verificationCode: string;
  clinicName: string;
  title: string;
  body: string;
  issuedAtLabel: string;
}

function pdfSafeText(value: string): string {
  return value
    .replace(/[–—]/g, "-")
    .replace(/•/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/ /g, " ");
}

/** Gera o PDF A4 do documento emitido (no navegador — nada é enviado a terceiros). */
export function downloadGeneratedDocumentPdf(data: RenderedDocument): void {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 22;
  const contentWidth = pageWidth - margin * 2;

  // Cabeçalho
  doc.setFillColor(35, 29, 89);
  doc.rect(0, 0, pageWidth, 30, "F");
  doc.setFillColor(108, 76, 255);
  doc.rect(0, 28.5, pageWidth, 1.5, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(doc.splitTextToSize(pdfSafeText(data.clinicName), contentWidth), margin, 17);

  // Título
  let y = 56;
  doc.setTextColor(24, 21, 56);
  doc.setFontSize(16);
  doc.text(pdfSafeText(data.title), pageWidth / 2, y, { align: "center" });
  y += 18;

  // Corpo
  doc.setFont("helvetica", "normal");
  doc.setFontSize(12);
  doc.setTextColor(30, 41, 59);
  const lineHeight = 7;
  for (const paragraph of pdfSafeText(data.body).split(/\n/)) {
    if (!paragraph.trim()) {
      y += lineHeight * 0.6;
      continue;
    }
    const lines: string[] = doc.splitTextToSize(paragraph, contentWidth);
    for (const line of lines) {
      if (y > pageHeight - 70) {
        doc.addPage();
        y = margin;
      }
      doc.text(line, margin, y, { maxWidth: contentWidth, align: "justify" });
      y += lineHeight;
    }
  }

  // Assinatura
  const signY = Math.max(y + 30, pageHeight - 62);
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.3);
  doc.line(pageWidth / 2 - 45, signY, pageWidth / 2 + 45, signY);
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text("Assinatura e carimbo do responsável", pageWidth / 2, signY + 6, {
    align: "center",
  });

  // Rodapé de verificação
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, pageHeight - 20, pageWidth - margin, pageHeight - 20);
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(pdfSafeText(`Código de verificação: ${data.verificationCode}`), margin, pageHeight - 14);
  doc.text(pdfSafeText(`Emitido em: ${data.issuedAtLabel}`), pageWidth - margin, pageHeight - 14, {
    align: "right",
  });

  const safeCode = data.verificationCode.replace(/[^A-Z0-9-]/g, "");
  doc.save(`documento-${safeCode || "emitido"}.pdf`);
}
