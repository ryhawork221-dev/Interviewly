import { jsPDF } from "jspdf";
import type { BotResumeBlob } from "./bot/types";

const MARGIN = 20;
const LINE_HEIGHT = 6;
const FONT_SIZE = 12;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function buildCoverLetterPdf(text: string): jsPDF {
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const contentWidth = pageWidth - 2 * MARGIN;
  const maxY = pageHeight - MARGIN;

  pdf.setFontSize(FONT_SIZE);
  pdf.setFont("helvetica", "normal");

  const safe = (text || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const paragraphs = safe.split(/\r?\n/);
  let y = MARGIN;

  for (const para of paragraphs) {
    const lines = pdf.splitTextToSize(para, contentWidth);
    for (const line of lines) {
      if (y + LINE_HEIGHT > maxY) {
        pdf.addPage();
        y = MARGIN;
      }
      pdf.text(line, MARGIN, y);
      y += LINE_HEIGHT;
    }
    y += LINE_HEIGHT * 0.3;
  }

  return pdf;
}

/** Build a PDF blob for bot file upload (e.g. Rippling cover letter field). */
export function coverLetterTextToBlob(text: string, filename = "cover letter.pdf"): BotResumeBlob {
  const pdf = buildCoverLetterPdf(text);
  const buffer = pdf.output("arraybuffer") as ArrayBuffer;
  return { dataBase64: arrayBufferToBase64(buffer), filename };
}

export function downloadCoverLetterPdf(text: string, filename: string): void {
  buildCoverLetterPdf(text).save(filename);
}
