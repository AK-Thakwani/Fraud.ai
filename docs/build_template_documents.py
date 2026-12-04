#!/usr/bin/env python3
"""Apply the supplied FYP-I document templates to the reviewed Fraud.ai drafts."""

import argparse
import re
from pathlib import Path

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from build_srs_sds_from_templates import build_documents as build_srs_sds_documents


DOCS_DIR = Path(__file__).resolve().parent
PLACEHOLDER_REPLACEMENTS = {
    "[Dr./Mr./Ms. Supervisor Name]": "Supervisor name not supplied",
    "[Name of Supervisor]": "Supervisor name not supplied",
    "[Supervisor Name]": "Supervisor name not supplied",
    "[Student Name – Student ID]": "Project team details not supplied",
    "[Student Name: Student ID]": "Project team details not supplied",
    "[Student Name]  [Student ID]": "Project team details not supplied",
    "[Student Name]": "Student name not supplied",
    "[Student ID]": "Student ID not supplied",
    "[Evaluation Committee]": "FYP evaluation committee",
    "[Name]": "Name not supplied",
}

INSTRUCTION_MARKERS = (
    "[Instructions]",
    "[Insert ",
    "Example (delete before submission)",
    "Formatting Guidelines",
    "Right-click and select 'Update Field'",
)


def normalized(text):
    return re.sub(r"\s+", " ", text or "").strip()


def iter_paragraphs(document):
    for paragraph in document.paragraphs:
        yield paragraph
    for table in document.tables:
        for row in table.rows:
            for cell in row.cells:
                yield from cell.paragraphs


def replace_paragraph_text(paragraph, replacements):
    original = paragraph.text
    updated = original
    for before, after in replacements.items():
        updated = updated.replace(before, after)
    if updated == original:
        return

    if paragraph.runs:
        paragraph.runs[0].text = updated
        for run in paragraph.runs[1:]:
            run.text = ""
    else:
        paragraph.add_run(updated)


def set_cell_text(cell, text):
    if cell.paragraphs:
        replace_paragraph_text(cell.paragraphs[0], {cell.paragraphs[0].text: text})
        for paragraph in cell.paragraphs[1:]:
            replace_paragraph_text(paragraph, {paragraph.text: ""})
    else:
        cell.text = text


def update_report_claims(document):
    paragraph_updates = {
        "Fraud.ai is an academic advisory prototype for transaction-risk review, APP-scam friction, mule-network analysis, and text/URL scanning. It is not connected to a bank or payment-processor settlement rail: the stored settlement_status is a simulated application workflow and cannot reserve or stop real funds. Historical tabular ROC-AUC 0.7979 came from a random split; historical AI-engine ROC-AUC 0.7227 is below the earlier 0.75 target; neither is reproduced here on a temporal holdout or calibrated. Mule-model ROC-AUC 1.0 is a synthetic-data pipeline check only. Backend Jest previously passed 146 tests across 14 suites and AI-engine Python unit tests previously passed 16 tests; these are not PostgreSQL integration tests. Hold, idempotency, role and report migrations are present but unapplied. Known code gaps still include cross-user profile access, unrestricted HTTP CORS, incomplete/process-local rate limits, unsafe cache-clearing behavior, hard-delete evidence loss, and untrusted APP input assumptions. This report does not claim production readiness.": (
            "Fraud.ai is an academic advisory prototype for transaction-risk review, APP-scam friction, mule-network analysis, and text/URL scanning. It is not connected to a bank or payment-processor settlement rail: settlement_status is a simulated application workflow and cannot reserve or stop real funds. Historical tabular ROC-AUC 0.7979 came from a random split; historical AI-engine ROC-AUC 0.7227 is below the earlier 0.75 target. Neither result has been reproduced on a temporal holdout or calibrated. Mule-model ROC-AUC 1.0 is a synthetic-data pipeline check only. The latest local checks passed 160 tests across 19 backend Jest suites and 16 AI-engine Python tests. These are not PostgreSQL integration tests. The required migrations are present but unapplied. The code now includes self-only profile access, configurable HTTP CORS and trusted-proxy settings, shared PostgreSQL API rate limits, namespaced cache operations, audit events for user-initiated soft deletion, and explicit handling of untrusted APP inputs. Production configuration, live database behavior, real-data temporal evaluation, calibration, weighted reporting and appeals, credential rotation and history cleanup, and payment-rail integration remain unverified or out of scope. This report does not claim production readiness."
        ),
        "The results support three claims and no more. The pipeline works end to end and its components agree on features and thresholds. The scanners and the scoring service respond quickly enough for a pre-settlement check. The tabular and AI-engine models are only moderately accurate and the mule results cannot yet be taken as evidence of real-world detection. Chapter 7 turns these limits into planned work.": (
            "The local tests show that the components share feature definitions and that the scoring and scanning paths meet the measured latency in this test setup. Model evidence remains limited: tabular and AI-engine discrimination is modest, and the near-perfect mule results come from synthetic data. They do not establish real-world detection. These are prototype results, not production evidence. FYP-II work will focus on temporal and real-benchmark evaluation, calibration, and database-backed integration checks."
        ),
        "FYP-II priority 1: apply and verify PostgreSQL role/hold/idempotency/report migrations; run database-backed concurrency and expiry tests; close the user-profile IDOR; configure HTTP CORS and trusted proxy hops; cover password-reset and general API rate limits with shared storage for clustered deployments; fix Redis namespace clearing and socket disconnect races; replace hard-delete evidence behavior with an approved auditable retention design; remove or server-verify client-asserted APP inputs; then conduct credential rotation/history-aware secret review and model evaluation.": (
            "FYP-II priority 1: apply and verify the PostgreSQL role, hold, idempotency, report, rate-limit and audit migrations, including supporting-table setup; run database-backed hold concurrency, expiry, transaction-replay and multi-worker tests; configure production CORS, trusted proxy hops, cache namespace, secrets and a shared Socket.IO adapter; review cascade behavior, audit retention and access policy; complete credential rotation and history-aware secret review; and assess which APP signals can be verified server-side."
        ),
    }
    for paragraph in document.paragraphs:
        if paragraph.text in paragraph_updates:
            replace_paragraph_text(paragraph, {paragraph.text: paragraph_updates[paragraph.text]})

    table_updates = {
        "Security hardening": (
            "Security hardening",
            "Implemented: production/non-loopback internal API key enforcement with constant-time comparison, analyst/admin route guards, customer-only public registration, authenticated socket ownership checks, self-only profile access, PostgreSQL-backed holds/idempotency and pending-review reports, configured CORS/proxy support, shared API rate limits, namespaced cache operations, and soft-delete audit events. Remaining: apply migrations, verify production settings and database/cluster behavior, configure a shared Socket.IO adapter, complete secret rotation/history cleanup, approve retention and cascade policy, implement weighted report reputation/appeals, and replace untrusted client APP signals where production requires verified inputs.",
            "Targeted backend and AI-engine tests cover selected implemented controls. Live PostgreSQL, cluster, production-origin/proxy and external payment-rail behavior remain unverified. securityHardening.test.js; Flask checks: no key gives 401, valid key 200, train 403."
        ),
        "Socket room or user spoofing; missing analyst role checks": (
            "Socket room or user spoofing; missing analyst role checks",
            "Medium",
            "High",
            "Analyst/admin guards, socket authentication and transaction ownership checks are implemented; profile-by-ID access is self-only. Apply the role migration, assign privileged roles through an operator-controlled process, and configure a shared Socket.IO adapter before clustered deployment. Verify these paths against PostgreSQL and multiple workers."
        ),
        "Hold state lost when cache falls back to memory": (
            "Hold state lost when cache falls back to memory",
            "Medium",
            "High",
            "Holds are stored in PostgreSQL; cache and in-memory fallback are non-authoritative. Apply the hold and idempotency migrations, then verify atomic resolution and unanswered-hold expiry against PostgreSQL and across workers. settlement_status remains simulated and does not reserve or stop real funds."
        ),
    }
    for table in document.tables:
        for row in table.rows:
            key = row.cells[0].text.strip()
            if key in table_updates:
                values = table_updates[key]
                if len(row.cells) != len(values):
                    raise ValueError(f"Unexpected table width for report row: {key}")
                for cell, value in zip(row.cells, values):
                    set_cell_text(cell, value)
    if not any("The latest local checks passed 160 tests across 19 backend Jest suites" in p.text for p in document.paragraphs):
        raise ValueError("Report summary test results were not updated")


def template_headings(template):
    headings = {}
    ordered = []
    for paragraph in template.paragraphs:
        if paragraph.style.name.startswith("Heading") and normalized(paragraph.text):
            title = normalized(paragraph.text)
            headings[title] = paragraph.style.name
            ordered.append(title)
    return headings, ordered


def apply_template_layout(document, template):
    template_section = template.sections[0]
    for section in document.sections:
        section.page_width = template_section.page_width
        section.page_height = template_section.page_height
        section.orientation = template_section.orientation
        section.top_margin = template_section.top_margin
        section.bottom_margin = template_section.bottom_margin
        section.left_margin = template_section.left_margin
        section.right_margin = template_section.right_margin
        section.header_distance = template_section.header_distance
        section.footer_distance = template_section.footer_distance

    for style_name in ("Normal", "Heading 1", "Heading 2", "Heading 3", "Heading 4"):
        if style_name not in document.styles or style_name not in template.styles:
            continue
        target = document.styles[style_name]
        source = template.styles[style_name]
        target.font.name = source.font.name
        target.font.size = source.font.size
        target.font.bold = source.font.bold
        target.font.italic = source.font.italic
        target.font.color.rgb = source.font.color.rgb
        target.paragraph_format.space_before = source.paragraph_format.space_before
        target.paragraph_format.space_after = source.paragraph_format.space_after
        target.paragraph_format.line_spacing = source.paragraph_format.line_spacing


def apply_template_headings(document, heading_styles):
    for paragraph in document.paragraphs:
        title = normalized(paragraph.text)
        if title in heading_styles:
            paragraph.style = heading_styles[title]

        if "Right-click and select 'Update Field'" in paragraph.text:
            for run in paragraph.runs:
                if "Right-click and select 'Update Field'" in run.text:
                    run.text = ""
            for field in paragraph._p.findall(qn("w:fldSimple")):
                field.set(qn("w:dirty"), "true")

    settings = document.settings._element
    update_fields = settings.find(qn("w:updateFields"))
    if update_fields is None:
        update_fields = OxmlElement("w:updateFields")
        settings.append(update_fields)
    update_fields.set(qn("w:val"), "true")


def validate_output(document, required_headings):
    actual_headings = [
        normalized(p.text)
        for p in document.paragraphs
        if p.style.name.startswith("Heading") and normalized(p.text)
    ]
    cursor = 0
    for required in required_headings:
        try:
            cursor = actual_headings.index(required, cursor) + 1
        except ValueError as error:
            raise ValueError(f"Required template heading missing or out of order: {required}") from error

    all_text = [p.text for p in iter_paragraphs(document)]
    for text in all_text:
        for marker in INSTRUCTION_MARKERS:
            if marker in text:
                raise ValueError(f"Template instruction remains in output: {marker}")


def build_document(template_path, source_path, output_path):
    template = Document(template_path)
    document = Document(source_path)
    if source_path.name == "Fraud_ai_FYP-I_Final_Report_Updated.docx":
        update_report_claims(document)
    heading_styles, required_headings = template_headings(template)
    apply_template_layout(document, template)
    apply_template_headings(document, heading_styles)

    for paragraph in iter_paragraphs(document):
        replace_paragraph_text(paragraph, PLACEHOLDER_REPLACEMENTS)

    for paragraph in document.paragraphs:
        if normalized(paragraph.text) == "Supervisor Review Addendum: Findings, Fixes, and Remaining Work":
            paragraph.text = "Appendix D (continued): Supervisor Review Findings, Fixes, and Remaining Work"
            paragraph.style = "Heading 2"
            break

    validate_output(document, required_headings)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    document.save(output_path)
    print(f"Created {output_path}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report-template", type=Path, required=True)
    parser.add_argument("--srs-template", type=Path, required=True)
    parser.add_argument("--sds-template", type=Path, required=True)
    args = parser.parse_args()

    if not args.report_template.is_file():
        raise FileNotFoundError(f"Template not found: {args.report_template}")
    if not (DOCS_DIR / "Fraud_ai_FYP-I_Final_Report_Updated.docx").is_file():
        raise FileNotFoundError("Reviewed report source document not found")

    build_document(
        args.report_template,
        DOCS_DIR / "Fraud_ai_FYP-I_Final_Report_Updated.docx",
        DOCS_DIR / "Fraud_ai_FYP-I_Final_Report_Final.docx",
    )
    build_srs_sds_documents(args.srs_template, args.sds_template)


if __name__ == "__main__":
    main()
