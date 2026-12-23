import { jsPDF } from 'jspdf';
import type { LegalDocumentSummary, DocumentAnalysisPayload } from '../types/legal';

export function generateContractPdfReport(
  docMeta: LegalDocumentSummary,
  analysis: DocumentAnalysisPayload
): void {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = 48;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      pdf.addPage();
      y = 48;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(34);
    y += 10;
    pdf.setDrawColor(37, 99, 235);
    pdf.setLineWidth(1.5);
    pdf.line(margin, y, margin + 28, y);
    y += 16;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(15, 23, 42);
    pdf.text(title, margin, y);
    y += 16;
  };

  const addBody = (text: string, color: [number, number, number] = [51, 65, 85], fontSize = 9.5) => {
    if (!text) return;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(fontSize);
    pdf.setTextColor(color[0], color[1], color[2]);
    const lines = pdf.splitTextToSize(text, maxWidth);
    for (const line of lines) {
      ensureSpace(14);
      pdf.text(line, margin, y);
      y += 13;
    }
    y += 4;
  };

  // Header Banner
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageWidth, 96, 'F');
  pdf.setFillColor(37, 99, 235);
  pdf.rect(0, 96, pageWidth, 4, 'F');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(147, 197, 253);
  pdf.text('LEGALEASE AI — CONTRACT ANALYSIS REPORT', margin, 34);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(19);
  pdf.setTextColor(255, 255, 255);
  const titleLines = pdf.splitTextToSize(docMeta.title, maxWidth);
  pdf.text(titleLines[0], margin, 60);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(203, 213, 225);
  pdf.text(
    `${docMeta.docType} (${docMeta.classificationConfidence}% confidence)  ·  ${docMeta.pageCount} pages  ·  Generated ${new Date().toLocaleDateString()}`,
    margin,
    80
  );

  y = 122;

  // Safety Score Box
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(margin, y, maxWidth, 64, 6, 6, 'FD');

  const scoreColor: [number, number, number] =
    docMeta.overallRiskScore >= 75 ? [22, 163, 74] : docMeta.overallRiskScore >= 45 ? [217, 119, 6] : [220, 38, 38];

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(26);
  pdf.setTextColor(scoreColor[0], scoreColor[1], scoreColor[2]);
  pdf.text(`${docMeta.overallRiskScore}`, margin + 18, y + 39);
  pdf.setFontSize(10);
  pdf.setTextColor(100, 116, 139);
  pdf.text('/ 100', margin + 62, y + 39);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(15, 23, 42);
  pdf.text(`Overall Safety Score · ${docMeta.riskLevel} Risk`, margin + 115, y + 26);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(
    `${docMeta.clauseCount} clauses reviewed  ·  ${docMeta.highRiskCount} high risk  ·  ${docMeta.mediumRiskCount} medium risk  ·  ${docMeta.lowRiskCount} low risk`,
    margin + 115,
    y + 45
  );

  y += 82;

  // Summaries
  addSectionTitle('Executive Summary');
  addBody(docMeta.summaryOneSentence, [15, 23, 42], 10);
  addBody(docMeta.summaryExecutive || docMeta.summaryOneMinute);

  if (docMeta.summaryBullets?.length) {
    addSectionTitle('Key Takeaways');
    for (const bullet of docMeta.summaryBullets) {
      addBody(`•  ${bullet}`);
    }
  }

  // Rights & Responsibilities
  if (analysis.rights?.length) {
    addSectionTitle('Your Rights');
    for (const r of analysis.rights) {
      ensureSpace(34);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.setTextColor(15, 23, 42);
      pdf.text(`${r.title}  (Page ${r.pageNumber})`, margin, y);
      y += 13;
      addBody(r.description);
    }
  }

  if (analysis.responsibilities?.length) {
    addSectionTitle('Your Responsibilities');
    for (const r of analysis.responsibilities) {
      ensureSpace(34);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.setTextColor(15, 23, 42);
      pdf.text(`${r.title}  (Page ${r.pageNumber})`, margin, y);
      y += 13;
      addBody(r.description);
    }
  }

  // Important Dates
  if (analysis.deadlines?.length) {
    addSectionTitle('Important Dates & Deadlines');
    for (const d of analysis.deadlines) {
      ensureSpace(30);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(37, 99, 235);
      pdf.text(`${d.date}  ·  ${d.type}: ${d.label} (Page ${d.pageNumber})`, margin, y);
      y += 12;
      addBody(d.detail, [71, 85, 105], 9);
    }
  }

  // Clause Analysis
  addSectionTitle('Clause-by-Clause Analysis');
  for (const c of analysis.clauses) {
    ensureSpace(85);
    const badgeColor: [number, number, number] =
      c.riskLevel === 'High' ? [220, 38, 38] : c.riskLevel === 'Medium' ? [217, 119, 6] : [22, 163, 74];

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(`${c.title}`, margin, y);

    pdf.setFontSize(8.5);
    pdf.setTextColor(badgeColor[0], badgeColor[1], badgeColor[2]);
    pdf.text(`${c.riskLevel} Risk  ·  ${c.difficulty}  ·  Page ${c.pageNumber}`, margin, y + 12);
    y += 24;

    addBody(`Plain Language: ${c.simpleExplanation}`, [30, 41, 59], 9.2);
    if (c.riskLevel !== 'Low' && c.riskReason) {
      addBody(`Why Risky: ${c.riskReason}`, [153, 27, 27], 8.8);
    }
    if (c.suggestedPrecautions) {
      addBody(`Precaution: ${c.suggestedPrecautions}`, [30, 64, 175], 8.8);
    }
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.5);
    pdf.line(margin, y, pageWidth - margin, y);
    y += 12;
  }

  // AI Recommendations
  if (analysis.recommendations?.length) {
    addSectionTitle('AI Recommendations');
    analysis.recommendations.forEach((rec, i) => {
      addBody(`${i + 1}.  ${rec}`);
    });
  }

  // Footer page numbers
  const totalPages = pdf.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(148, 163, 184);
    pdf.text(
      `LegalEase AI Report · For informational clarity, not formal legal advice · Page ${i} of ${totalPages}`,
      margin,
      pageHeight - 24
    );
  }

  const safeName = docMeta.title.replace(/[^a-zA-Z0-9\s\-_]/g, '').trim().replace(/\s+/g, '_') || 'LegalEase_Report';
  pdf.save(`${safeName}_Report.pdf`);
}
