"""Downloadable PDF report generator built with ReportLab."""

from __future__ import annotations

from pathlib import Path
from typing import List

from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.config.settings import get_settings
from app.models.entities import Clause, Deadline, Document, RiskAnalysis
from app.utils.file_security import confine_path


def build_contract_report_pdf(
    document: Document,
    clauses: List[Clause],
    risk: RiskAnalysis | None,
    deadlines: List[Deadline],
) -> tuple[Path, str]:
    settings = get_settings()
    filename = f"report_{document.id}.pdf"
    output_path = confine_path(settings.resolved_upload_dir, filename)

    doc_pdf = SimpleDocTemplate(
        str(output_path),
        pagesize=LETTER,
        rightMargin=0.65 * inch,
        leftMargin=0.65 * inch,
        topMargin=0.65 * inch,
        bottomMargin=0.65 * inch,
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "LegalTitle",
        parent=styles["Heading1"],
        fontSize=19,
        textColor=colors.HexColor("#0F172A"),
        spaceAfter=6,
    )
    section_style = ParagraphStyle(
        "LegalSection",
        parent=styles["Heading2"],
        fontSize=13,
        textColor=colors.HexColor("#1D4ED8"),
        spaceBefore=14,
        spaceAfter=6,
    )
    body_style = ParagraphStyle(
        "LegalBody",
        parent=styles["BodyText"],
        fontSize=9.5,
        leading=13.5,
        textColor=colors.HexColor("#334155"),
        spaceAfter=6,
    )

    story = [
        Paragraph("LegalEase AI — Executive Contract Report", title_style),
        Paragraph(
            f"<b>Document:</b> {document.title} &nbsp;|&nbsp; "
            f"<b>Type:</b> {document.document_type} &nbsp;|&nbsp; "
            f"<b>Pages:</b> {document.page_count}",
            body_style,
        ),
        Spacer(1, 10),
    ]

    if risk:
        summary_table = Table(
            [
                ["Overall Safety Score", "Risk Level", "High Risk", "Medium Risk", "Low Risk"],
                [
                    f"{risk.overall_risk_score:.0f}/100",
                    risk.risk_level.value,
                    str(risk.high_risk_count),
                    str(risk.medium_risk_count),
                    str(risk.low_risk_count),
                ],
            ],
            colWidths=[1.55 * inch, 1.1 * inch, 1.0 * inch, 1.15 * inch, 1.0 * inch],
        )
        summary_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A8A")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("BACKGROUND", (0, 1), (-1, 1), colors.HexColor("#F1F5F9")),
                    ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 9),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("PADDING", (0, 0), (-1, -1), 7),
                ]
            )
        )
        story.extend([summary_table, Spacer(1, 10)])

    story.append(Paragraph("Document Summary", section_style))
    story.append(Paragraph(document.executive_summary or document.short_summary or "No summary generated.", body_style))

    if document.bullet_summary:
        for bullet in document.bullet_summary:
            story.append(Paragraph(f"• {bullet}", body_style))

    if document.rights:
        story.append(Paragraph("Your Rights", section_style))
        for r in document.rights:
            story.append(
                Paragraph(
                    f"<b>{r.get('title', 'Right')}</b> (p.{r.get('page_number', 1)}): {r.get('description', '')}",
                    body_style,
                )
            )

    if document.responsibilities:
        story.append(Paragraph("Your Responsibilities", section_style))
        for r in document.responsibilities:
            story.append(
                Paragraph(
                    f"<b>{r.get('title', 'Responsibility')}</b> (p.{r.get('page_number', 1)}): {r.get('description', '')}",
                    body_style,
                )
            )

    if deadlines:
        story.append(Paragraph("Deadlines & Key Dates", section_style))
        for d in deadlines:
            story.append(
                Paragraph(
                    f"<b>{d.date_value}</b> — {d.deadline_type}: {d.label} (p.{d.page_number})",
                    body_style,
                )
            )

    if clauses:
        story.append(Paragraph("Clause Analysis", section_style))
        for c in clauses:
            story.append(
                Paragraph(
                    f"<b>{c.clause_name}: {c.title}</b> [{c.risk_level.value} Risk | p.{c.page_number}]<br/>"
                    f"{c.simple_explanation or c.original_text[:350]}",
                    body_style,
                )
            )

    if risk and risk.recommendations:
        story.append(Paragraph("AI Recommendations", section_style))
        for rec in risk.recommendations:
            story.append(Paragraph(f"• {rec}", body_style))

    doc_pdf.build(story)
    return output_path, filename
