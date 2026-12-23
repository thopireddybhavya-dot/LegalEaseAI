"""Domain services for document classification, clause extraction, risk scoring, summaries, comparison, glossary, and translation."""

from __future__ import annotations

import difflib
import re
from typing import Any, Dict, List

from app.services.llm_service import llm_service

CLAUSE_PATTERNS: Dict[str, List[str]] = {
    "Payment Terms": ["payment", "fee", "invoice", "rent", "compensation", "salary", "late fee", "net "],
    "Termination": ["termination", "terminate", "early exit", "cancellation", "severance", "break-lease"],
    "Confidentiality": ["confidential", "non-disclosure", "proprietary", "trade secret"],
    "Liability": ["limitation of liability", "liability", "consequential damages", "indirect damages"],
    "Renewal": ["renewal", "auto-renew", "automatically renew", "extend", "notice to vacate"],
    "Arbitration": ["arbitration", "binding individual", "aaa", "jams", "class action waiver"],
    "Governing Law": ["governing law", "jurisdiction", "venue", "laws of the state"],
    "Force Majeure": ["force majeure", "beyond its reasonable control", "natural disaster", "act of god"],
    "Indemnity": ["indemnif", "hold harmless", "defend"],
    "Signatures": ["in witness whereof", "signatures", "executed by", "signed:"],
}

DOC_TYPE_PATTERNS: Dict[str, List[str]] = {
    "Employment Contract": ["employment", "employee", "salary", "severance", "vesting", "non-compete"],
    "Rental Agreement": ["lease", "landlord", "tenant", "monthly rent", "security deposit", "premises"],
    "Loan Agreement": ["borrower", "lender", "principal amount", "interest rate", "promissory note", "repayment"],
    "NDA": ["non-disclosure", "receiving party", "disclosing party", "confidential information"],
    "Service Agreement": ["master service", "saas", "subscription", "provider", "sla", "deliverables"],
    "Sale Agreement": ["buyer", "seller", "purchase price", "bill of sale", "title transfer"],
    "Partnership Agreement": ["partner", "capital contribution", "profit sharing", "joint venture"],
}

HIGH_RISK_KEYWORDS = [
    "uncapped",
    "irrevocable",
    "perpetual",
    "sole discretion",
    "immediately due and payable",
    "forfeiture",
    "waive any right to trial by jury",
    "100% of the remaining",
    "non-compete",
    "liquidated",
    "without notice",
]

MEDIUM_RISK_KEYWORDS = [
    "automatically renew",
    "automatic renewal",
    "late fee",
    "interest at",
    "non-refundable",
    "penalty",
    "arbitration",
    "indemnif",
    "3 months",
    "sixty (60) days",
]

GLOSSARY_DATABASE: Dict[str, Dict[str, str]] = {
    "indemnification": {
        "term": "Indemnification",
        "definition": "A contractual obligation for one party to compensate the other for specified losses, claims, or legal expenses.",
        "simple_explanation": "If something you do causes the other side to get sued, you agree to cover their legal bills and fines.",
        "real_world_example": "Uploading unlicensed images to a SaaS tool that gets the vendor sued triggers your duty to reimburse their defense costs.",
    },
    "force majeure": {
        "term": "Force Majeure",
        "definition": "A clause freeing parties from liability when extraordinary events beyond their control prevent performance.",
        "simple_explanation": "A disaster clause excusing delays caused by events like earthquakes, wars, or government lockdowns.",
        "real_world_example": "A severe hurricane damaging a supplier's warehouse temporarily excuses late shipment.",
    },
    "arbitration": {
        "term": "Binding Arbitration",
        "definition": "A private dispute resolution forum where a neutral arbitrator issues a final decision instead of a court.",
        "simple_explanation": "Resolving legal disputes privately with an arbitrator instead of going to a jury trial.",
        "real_world_example": "A billing dispute is decided by a single AAA arbitrator rather than a public courtroom.",
    },
    "liquidated damages": {
        "term": "Liquidated Damages",
        "definition": "A pre-agreed fixed amount payable as compensation if a party commits a defined breach.",
        "simple_explanation": "A preset exit or penalty fee written into the contract ahead of time.",
        "real_world_example": "Breaking a lease early requires paying two full months of rent as a flat fee.",
    },
    "liability": {
        "term": "Limitation of Liability",
        "definition": "A provision capping the maximum financial damages a party must pay under a contract.",
        "simple_explanation": "A ceiling on how much money you can claim if the other side fails to deliver.",
        "real_world_example": "Capping vendor liability at three months of subscription fees regardless of total outage loss.",
    },
}

LANGUAGE_NAMES = {
    "en": "English",
    "te": "Telugu",
    "hi": "Hindi",
    "ta": "Tamil",
    "english": "English",
    "telugu": "Telugu",
    "hindi": "Hindi",
    "tamil": "Tamil",
}


def classify_document(text: str) -> tuple[str, float]:
    hay = text.lower()
    best_type = "Other"
    best_hits = 0
    for doc_type, keywords in DOC_TYPE_PATTERNS.items():
        hits = sum(1 for kw in keywords if kw in hay)
        if hits > best_hits:
            best_hits = hits
            best_type = doc_type
    confidence = min(0.98, 0.55 + best_hits * 0.09) if best_hits > 0 else 0.45
    return best_type, round(confidence, 2)


def detect_clauses(sections: List[Dict[str, Any]], full_text: str) -> List[Dict[str, Any]]:
    llm_out = llm_service.complete_json(
        "Classify all legal clauses from the provided contract into standard categories: "
        "Payment Terms, Termination, Confidentiality, Liability, Renewal, Arbitration, Governing Law, "
        "Force Majeure, Indemnity, Signatures. Return JSON: {\"clauses\": [{\"clause_name\", \"title\", \"original_text\", \"page_number\", \"confidence\"}]}.",
        full_text[:28000],
    )
    if llm_out and isinstance(llm_out.get("clauses"), list) and llm_out["clauses"]:
        return [
            {
                "clause_name": str(c.get("clause_name", "General"))[:120],
                "title": str(c.get("title", c.get("clause_name", "Clause")))[:200],
                "original_text": str(c.get("original_text", ""))[:4000],
                "page_number": max(1, int(c.get("page_number", 1))),
                "confidence": round(max(0.0, min(1.0, float(c.get("confidence", 0.85)))), 2),
            }
            for c in llm_out["clauses"][:50]
        ]

    results: List[Dict[str, Any]] = []
    for sec in sections:
        heading = sec.get("heading", "")
        text = sec.get("text", "")
        combined = f"{heading}\n{text}".lower()
        matched_name = None
        best_hits = 0
        for cname, kws in CLAUSE_PATTERNS.items():
            hits = sum(1 for kw in kws if kw in combined)
            if hits > best_hits:
                best_hits = hits
                matched_name = cname
        if matched_name:
            results.append(
                {
                    "clause_name": matched_name,
                    "title": heading[:200] or matched_name,
                    "original_text": text[:3000],
                    "page_number": max(1, int(sec.get("page", 1))),
                    "confidence": round(min(0.96, 0.65 + best_hits * 0.1), 2),
                }
            )
    return results


def simplify_clause(clause_name: str, original_text: str) -> Dict[str, str]:
    llm_out = llm_service.complete_json(
        "Convert the legal clause into plain English. Return JSON with keys: "
        "simple_explanation, real_world_example, difficulty_level (Easy|Medium|Hard).",
        f"Clause ({clause_name}):\n{original_text[:2500]}",
    )
    if llm_out:
        diff = str(llm_out.get("difficulty_level", "Medium"))
        return {
            "simple_explanation": str(llm_out.get("simple_explanation", "")),
            "real_world_example": str(llm_out.get("real_world_example", "")),
            "difficulty_level": diff if diff in {"Easy", "Medium", "Hard"} else "Medium",
        }

    word_count = len(original_text.split())
    difficulty = "Hard" if word_count > 110 else "Medium" if word_count > 45 else "Easy"
    return {
        "simple_explanation": (
            f"This {clause_name} clause sets expectations and obligations regarding "
            f"{clause_name.lower()} as written in the agreement. Review key numbers, deadlines, "
            "and notice requirements carefully."
        ),
        "real_world_example": (
            f"In everyday terms, if a situation arises involving {clause_name.lower()}, "
            "both parties must follow the exact timelines and limits defined in this section."
        ),
        "difficulty_level": difficulty,
    }


def analyze_risks(clauses: List[Dict[str, Any]]) -> Dict[str, Any]:
    high_count = 0
    medium_count = 0
    low_count = 0
    reasons: List[str] = []
    recommendations: List[str] = []
    highlighted: List[Dict[str, Any]] = []

    for c in clauses:
        text_lower = (c.get("original_text") or "").lower()
        name = c.get("clause_name", "General")
        high_hits = [kw for kw in HIGH_RISK_KEYWORDS if kw in text_lower]
        med_hits = [kw for kw in MEDIUM_RISK_KEYWORDS if kw in text_lower]

        if high_hits:
            level = "High"
            high_count += 1
            reason = f"{name} contains strict or one-sided terms ({', '.join(high_hits[:3])})."
            rec = f"Negotiate caps, mutual obligations, or cure periods on the {name} clause."
            reasons.append(reason)
            recommendations.append(rec)
        elif med_hits:
            level = "Medium"
            medium_count += 1
            reason = f"{name} includes conditional financial or renewal obligations ({', '.join(med_hits[:2])})."
            rec = f"Set calendar reminders and confirm notice windows for {name}."
            reasons.append(reason)
            recommendations.append(rec)
        else:
            level = "Low"
            low_count += 1
            reason = f"{name} appears standard without unusually aggressive terms."
            rec = f"Verify factual details and dates in {name}."

        highlighted.append(
            {
                "clause_id": c.get("id"),
                "clause_name": name,
                "risk_level": level,
                "page_number": int(c.get("page_number", 1)),
                "reason": reason,
                "recommendation": rec,
                "excerpt": (c.get("original_text") or "")[:360],
            }
        )

    score = max(10, min(100, 100 - high_count * 18 - medium_count * 7))
    overall_level = "High" if score < 45 else "Medium" if score < 75 else "Low"
    return {
        "overall_risk_score": float(score),
        "risk_level": overall_level,
        "high_risk_count": high_count,
        "medium_risk_count": medium_count,
        "low_risk_count": low_count,
        "reasons": reasons[:12],
        "recommendations": recommendations[:12] or ["Have qualified legal counsel review before signing."],
        "highlighted_risky_clauses": highlighted,
    }


def extract_deadlines(pages: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    date_regex = re.compile(
        r"\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}/\d{1,2}/\d{4}\b",
        re.IGNORECASE,
    )
    deadlines: List[Dict[str, Any]] = []
    seen: set[tuple[str, int]] = set()

    for page in pages:
        pnum = int(page.get("page_number", 1))
        for line in (page.get("text") or "").splitlines():
            for match in date_regex.findall(line):
                key = (match, pnum)
                if key in seen:
                    continue
                seen.add(key)
                low = line.lower()
                dtype = "Important Deadline"
                if "expire" in low or "end date" in low or "ends on" in low:
                    dtype = "End Date"
                elif "renew" in low:
                    dtype = "Renewal Date"
                elif "due" in low or "invoice" in low or "payment" in low:
                    dtype = "Payment Due Date"
                elif "effective" in low or "commence" in low or "begins" in low or "start" in low:
                    dtype = "Start Date"
                elif "notice" in low:
                    dtype = "Notice Period"

                deadlines.append(
                    {
                        "deadline_type": dtype,
                        "label": line.strip()[:120],
                        "date_value": match,
                        "details": line.strip()[:350],
                        "page_number": pnum,
                    }
                )
    return deadlines[:30]


def generate_summary_and_obligations(full_text: str, doc_type: str) -> Dict[str, Any]:
    llm_out = llm_service.complete_json(
        "Summarize the contract and extract user rights and responsibilities. Return JSON with keys: "
        "short_summary, bullet_summary (list), executive_summary, key_points (list), "
        "rights (list of {title, description, clause_reference, page_number}), "
        "responsibilities (list of {title, description, clause_reference, page_number}).",
        full_text[:28000],
    )
    if llm_out:
        return llm_out

    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", full_text.replace("\n", " ")) if len(s.strip()) > 35]
    short = sentences[0][:350] if sentences else f"Uploaded {doc_type} processed for clause and risk analysis."
    bullets = [s[:180] for s in sentences[:5]]
    return {
        "short_summary": short,
        "bullet_summary": bullets,
        "executive_summary": " ".join(sentences[:8])[:1800],
        "key_points": bullets[:4],
        "rights": [
            {
                "title": "Right to Written Notice",
                "description": "Review termination and breach notice clauses before exercising remedies.",
                "clause_reference": "Termination",
                "page_number": 1,
            }
        ],
        "responsibilities": [
            {
                "title": "Compliance & Timely Payment",
                "description": "Fulfill stated fee schedules, notice windows, and confidentiality duties.",
                "clause_reference": "Payment Terms",
                "page_number": 1,
            }
        ],
    }


def compare_clause_sets(clauses_a: List[Dict[str, Any]], clauses_b: List[Dict[str, Any]]) -> Dict[str, Any]:
    map_a = {c["clause_name"]: c for c in clauses_a}
    map_b = {c["clause_name"]: c for c in clauses_b}
    all_keys = sorted(set(map_a.keys()) | set(map_b.keys()))

    added, removed, modified, risk_diffs = [], [], [], []
    for key in all_keys:
        ca = map_a.get(key)
        cb = map_b.get(key)
        if cb and not ca:
            added.append(
                {
                    "clause_name": key,
                    "change_type": "added",
                    "document_a_text": "",
                    "document_b_text": cb["original_text"][:1000],
                    "document_a_page": None,
                    "document_b_page": cb["page_number"],
                    "risk_difference": "New obligation introduced in Document B.",
                }
            )
            risk_diffs.append(f"Added clause '{key}' on page {cb['page_number']} of Document B.")
        elif ca and not cb:
            removed.append(
                {
                    "clause_name": key,
                    "change_type": "removed",
                    "document_a_text": ca["original_text"][:1000],
                    "document_b_text": "",
                    "document_a_page": ca["page_number"],
                    "document_b_page": None,
                    "risk_difference": "Clause present in Document A is omitted from Document B.",
                }
            )
            risk_diffs.append(f"Removed clause '{key}' from Document B.")
        elif ca and cb:
            ratio = difflib.SequenceMatcher(None, ca["original_text"], cb["original_text"]).ratio()
            if ratio < 0.92:
                modified.append(
                    {
                        "clause_name": key,
                        "change_type": "modified",
                        "document_a_text": ca["original_text"][:1000],
                        "document_b_text": cb["original_text"][:1000],
                        "document_a_page": ca["page_number"],
                        "document_b_page": cb["page_number"],
                        "risk_difference": f"Text similarity is {ratio * 100:.0f}%. Review changes in obligations and caps.",
                    }
                )
                risk_diffs.append(f"Modified clause '{key}' ({ratio * 100:.0f}% similar).")

    return {
        "added_clauses": added,
        "removed_clauses": removed,
        "modified_clauses": modified,
        "risk_differences": risk_diffs,
    }


def lookup_glossary_term(term: str) -> Dict[str, str]:
    key = term.strip().lower()
    if key in GLOSSARY_DATABASE:
        return GLOSSARY_DATABASE[key]

    llm_out = llm_service.complete_json(
        "Define the legal term. Return JSON with keys: term, definition, simple_explanation, real_world_example.",
        f"Legal term: {term}",
    )
    if llm_out:
        return {
            "term": str(llm_out.get("term", term)),
            "definition": str(llm_out.get("definition", "")),
            "simple_explanation": str(llm_out.get("simple_explanation", "")),
            "real_world_example": str(llm_out.get("real_world_example", "")),
        }

    return {
        "term": term,
        "definition": f"'{term}' is a legal concept whose meaning depends on the surrounding contract jurisdiction.",
        "simple_explanation": "Configure OPENAI_API_KEY in .env for dynamic definitions beyond the built-in glossary.",
        "real_world_example": f"Always inspect how '{term}' is defined in the Definitions section of your agreement.",
    }


def translate_explanation(text: str, target_language: str) -> Dict[str, str]:
    lang_name = LANGUAGE_NAMES.get(target_language.lower(), "English")
    if lang_name == "English":
        return {"source_text": text, "translated_text": text, "target_language": "English"}

    translated = llm_service.complete_text(
        f"Translate the following plain-language legal explanation accurately into {lang_name}. "
        "Keep legal certainty clear and natural. Return only the translated text.",
        text,
    )
    return {
        "source_text": text,
        "translated_text": translated or f"[Configure OPENAI_API_KEY to translate into {lang_name}] {text}",
        "target_language": lang_name,
    }
