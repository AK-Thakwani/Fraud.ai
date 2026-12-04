#!/usr/bin/env python3
"""Populate the supplied FYP-I SRS and SDS templates with reviewed Fraud.ai content."""

import argparse
import re
from copy import deepcopy
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, Rectangle
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from docx.table import Table
from docx.text.paragraph import Paragraph


DOCS = Path(__file__).resolve().parent
FIGURES = DOCS / "figures"
PROJECT_TITLE = "Fraud.ai: Real-Time Financial Fraud, APP Scam and Mule-Ring Detection Platform"
TODAY = "04 December 2026"
TEAM = "Project team details not supplied"
SUPERVISOR = "Supervisor name not supplied"

NO_INSTRUCTIONS = (
    "[Instructions]",
    "[Insert ",
    "Example (delete before submission)",
    "Formatting Guidelines",
    "[Project Title]",
    "[Project code]",
    "[Name]",
    "[Name of Supervisor]",
    "[Supervisor Name]",
    "[Student",
    "[e.g.",
    "[Function ",
    "[Objective ",
    "[Deliverable]",
    "[Constraint]",
    "[Assumption]",
    "[Dependency]",
    "[Stakeholder]",
    "[Class]",
    "[Column]",
    "[Name]",
)

ENTITY_DESCRIPTIONS = {
    "Users": "Registered user accounts, authorization roles, account status, and login counters.",
    "Transactions": "Payment records, settlement workflow state, and soft-delete metadata.",
    "TransactionAuditEvents": "Append-only records of user-initiated transaction deletion events.",
    "TransactionIdempotency": "Per-user transaction submission keys, request hashes, and replay responses.",
    "ApiRateLimitBuckets": "Shared PostgreSQL counters used by API rate limiters.",
    "FraudAnalysis": "Model scores, review flags, explanations, and fraud-analysis metadata.",
    "LoginAttempts": "Login attempt outcomes and associated account, email, and network information.",
    "SpendingPatterns": "Per-user spending baselines grouped by transaction category.",
    "FraudAlerts": "Customer-facing alerts associated with users and transactions.",
    "CoolingOffHolds": "Durable APP-scam cooling-off decisions and their lifecycle.",
    "FraudTargetReports": "User-submitted target reports and privileged review outcomes.",
    "FraudTargetReportAttempts": "Reporter activity used for the shared rolling-hour report cap.",
    "merchant_reputation": "Merchant reputation attributes maintained by its separate migration.",
}

COLUMN_DESCRIPTIONS = {
    "id": "Unique row identifier.",
    "user_id": "User account associated with this record.",
    "transaction_id": "Transaction associated with this record.",
    "reporter_id": "User account that submitted the report.",
    "reviewed_by": "Privileged user who reviewed the report, when present.",
    "created_at": "Timestamp when the row was created.",
    "updated_at": "Timestamp when the row was last updated.",
    "deleted_at": "Timestamp of user-requested soft deletion; null means active.",
    "deleted_by": "User account that requested the soft deletion.",
    "status": "Workflow state constrained to the values defined in the schema.",
    "expires_at": "Time after which the record may be cleaned up or expired.",
    "unlock_at": "Earliest time at which a cooling-off hold can be confirmed.",
    "reset_at": "Time when the rate-limit bucket window resets.",
    "idempotency_key": "Client-supplied key that identifies a replay-safe submission.",
    "request_hash": "SHA-256 digest binding the idempotency key to its request body.",
    "response_body": "Stored response returned for a completed idempotent submission.",
    "response_status": "HTTP status stored with a completed idempotent response.",
    "event_data": "Structured details recorded for the audit event.",
    "event_type": "Code identifying the type of audit event.",
    "answers": "Customer responses recorded while resolving a cooling-off hold.",
    "target_identifier": "Normalized identifier of the reported target.",
    "target_type": "Target category, constrained by the database schema.",
    "reason": "Reporter-provided explanation or event reason.",
    "hits": "Number of requests charged to this rate-limit bucket.",
    "bucket_key": "Unique key identifying a rate-limit bucket.",
    "role": "Server-controlled authorization role.",
    "password_hash": "One-way password hash; plaintext passwords are not stored.",
    "fraud_probability": "Legacy field name for the uncalibrated model score index.",
}


def norm(text):
    return re.sub(r"\s+", " ", text or "").strip()


def table_rows(table):
    return [[norm(cell.text) for cell in row.cells] for row in table.rows]


def set_cell(cell, value):
    if not cell.paragraphs:
        cell.text = value
        return
    paragraph = cell.paragraphs[0]
    for run in paragraph.runs:
        run.text = ""
    if paragraph.runs:
        paragraph.runs[0].text = value
    else:
        paragraph.add_run(value)
    for extra in cell.paragraphs[1:]:
        for run in extra.runs:
            run.text = ""


def resize_table(table, row_count):
    while len(table.rows) < row_count:
        table.add_row()
    while len(table.rows) > row_count:
        last = table.rows[-1]._tr
        last.getparent().remove(last)


def fill_table(table, source_rows):
    if not source_rows:
        return
    expected_cols = len(table.columns)
    if any(len(row) != expected_cols for row in source_rows):
        raise ValueError(f"Table column mismatch: expected {expected_cols}, got source rows")
    resize_table(table, len(source_rows))
    for row_index, values in enumerate(source_rows):
        for col_index, value in enumerate(values):
            set_cell(table.cell(row_index, col_index), value)


def fill_from_source(target, source):
    rows = table_rows(source)
    if len(target.columns) != len(source.columns):
        raise ValueError(
            f"Table schema mismatch: template has {len(target.columns)} columns, "
            f"source has {len(source.columns)}"
        )
    fill_table(target, rows)


def set_paragraph_text(paragraph, value):
    if paragraph.runs:
        paragraph.runs[0].text = value
        for run in paragraph.runs[1:]:
            run.text = ""
    else:
        paragraph.add_run(value)


def body_elements(document):
    return list(document.element.body.iterchildren())


def paragraph_for(element, document):
    if element.tag == qn("w:p"):
        return Paragraph(element, document)
    return None


def heading_level(paragraph):
    if paragraph is None or not paragraph.style.name.startswith("Heading"):
        return None
    match = re.search(r"(\d+)$", paragraph.style.name)
    return int(match.group(1)) if match else None


def heading_indices(document, text):
    return [
        i for i, element in enumerate(body_elements(document))
        if (p := paragraph_for(element, document)) is not None
        and norm(p.text) == text
    ]


def source_section_paragraphs(source, heading):
    elements = body_elements(source)
    start = None
    for i, element in enumerate(elements):
        paragraph = paragraph_for(element, source)
        if paragraph is not None and norm(paragraph.text) == heading:
            start = i
            break
    if start is None:
        return []

    content = []
    for element in elements[start + 1:]:
        paragraph = paragraph_for(element, source)
        if paragraph is not None:
            if heading_level(paragraph) is not None:
                break
            text = norm(paragraph.text)
            if not text or text.startswith("Figure ") or text.startswith("Table "):
                continue
            if "graphicData" in paragraph._p.xml:
                continue
            content.append(paragraph)
    return content


def add_source_paragraph(document, anchor, source_paragraph):
    style_name = source_paragraph.style.name
    if style_name not in document.styles or style_name.startswith("Heading"):
        style_name = "Normal"
    new_paragraph = document.add_paragraph(style=style_name)
    for source_run in source_paragraph.runs:
        if not source_run.text:
            continue
        run = new_paragraph.add_run(source_run.text)
        run.bold = source_run.bold
        run.italic = source_run.italic
        run.underline = source_run.underline
        if source_run.font.name:
            run.font.name = source_run.font.name
        if source_run.font.size:
            run.font.size = source_run.font.size
        if source_run.font.color and source_run.font.color.rgb:
            run.font.color.rgb = source_run.font.color.rgb
    if not new_paragraph.text and source_paragraph.text:
        new_paragraph.add_run(source_paragraph.text)
    anchor.addnext(new_paragraph._p)
    return new_paragraph._p


def inject_section_prose(document, source, skip=()):
    skipped = set(skip)
    section_headings = [
        p for p in document.paragraphs
        if heading_level(p) is not None and norm(p.text) not in skipped
    ]
    for target_heading in section_headings:
        text = norm(target_heading.text)
        source_paragraphs = source_section_paragraphs(source, text)
        anchor = target_heading._p
        for source_paragraph in source_paragraphs:
            anchor = add_source_paragraph(document, anchor, source_paragraph)


def clear_template_prose(document, first_section_heading):
    start_indices = heading_indices(document, first_section_heading)
    if not start_indices:
        raise ValueError(f"Template section not found: {first_section_heading}")
    start_element = body_elements(document)[start_indices[0]]
    body = document.element.body
    active = False
    for element in list(body.iterchildren()):
        if element is start_element:
            active = True
        if not active or element.tag != qn("w:p"):
            continue
        paragraph = Paragraph(element, document)
        if heading_level(paragraph) is not None:
            continue
        text = norm(paragraph.text)
        if not text or text == "Table of Contents" or text.startswith("Figure ") or text.startswith("Table "):
            continue
        element.getparent().remove(element)


def delete_table(document, table):
    table._tbl.getparent().remove(table._tbl)


def remove_instruction_tables(document):
    for table in list(document.tables):
        text = "\n".join(cell.text for row in table.rows for cell in row.cells)
        if any(marker in text for marker in (
            "[Instructions]", "Example (delete before submission)", "[Insert ",
        )):
            delete_table(document, table)


def remove_instruction_paragraphs(document):
    for paragraph in list(document.paragraphs):
        text = norm(paragraph.text)
        if not text.startswith("["):
            continue
        if re.match(r"^\[\d+\]", text) or text.startswith("[Online]"):
            continue
        paragraph._p.getparent().remove(paragraph._p)


def replace_between_headings(document, start_heading, end_heading, source, style_map=None):
    target_elements = body_elements(document)
    source_elements = body_elements(source)

    def find_heading(elements, owner, text):
        for i, element in enumerate(elements):
            paragraph = paragraph_for(element, owner)
            if paragraph is not None and norm(paragraph.text) == text:
                return i, element
        raise ValueError(f"Section heading not found: {text}")

    target_start, target_start_element = find_heading(target_elements, document, start_heading)
    target_end, target_end_element = find_heading(target_elements, document, end_heading)
    source_start, _ = find_heading(source_elements, source, start_heading)
    source_end, _ = find_heading(source_elements, source, end_heading)
    if target_end <= target_start or source_end <= source_start:
        raise ValueError(f"Invalid section range: {start_heading} to {end_heading}")

    body = document.element.body
    for element in target_elements[target_start + 1:target_end]:
        if element.getparent() is body:
            body.remove(element)

    anchor = target_start_element
    for element in source_elements[source_start + 1:source_end]:
        if element.tag == qn("w:sectPr"):
            continue
        cloned = deepcopy(element)
        paragraph = paragraph_for(cloned, document)
        if paragraph is not None and style_map and norm(paragraph.text) in style_map:
            paragraph.style = style_map[norm(paragraph.text)]
        anchor.addnext(cloned)
        anchor = cloned


def set_table_style_from_prototype(table, prototype):
    source_style = prototype._tbl.tblPr.find(qn("w:tblStyle"))
    if source_style is None:
        return
    target_style = table._tbl.tblPr.find(qn("w:tblStyle"))
    if target_style is None:
        target_style = OxmlElement("w:tblStyle")
        table._tbl.tblPr.append(target_style)
    target_style.set(qn("w:val"), source_style.get(qn("w:val")))


def add_image_to_table(table, image_path, width=6.0):
    if len(table.rows) != 1 or len(table.columns) != 1:
        raise ValueError("Diagram placeholder must be a one-cell table")
    cell = table.cell(0, 0)
    set_cell(cell, "")
    paragraph = cell.paragraphs[0]
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.add_run().add_picture(str(image_path), width=Inches(width))


def set_table_source_style(table, prototype):
    set_table_style_from_prototype(table, prototype)


def ensure_toc_field(document):
    for paragraph in document.paragraphs:
        if norm(paragraph.text) == "Table of Contents":
            field_paragraph = document.add_paragraph()
            field = OxmlElement("w:fldSimple")
            field.set(qn("w:instr"), 'TOC \\o "1-3" \\h \\z \\u')
            field.set(qn("w:dirty"), "true")
            field_paragraph._p.append(field)
            paragraph._p.addnext(field_paragraph._p)
            break
    update_fields = document.settings._element.find(qn("w:updateFields"))
    if update_fields is None:
        update_fields = OxmlElement("w:updateFields")
        document.settings._element.append(update_fields)
    update_fields.set(qn("w:val"), "true")


def update_captions(document, captions):
    for paragraph in document.paragraphs:
        old = norm(paragraph.text)
        if old in captions:
            set_paragraph_text(paragraph, captions[old])


def replace_cover_placeholders(document, version="1.3"):
    replacements = {
        "[Project Title]": PROJECT_TITLE,
        "[1.0]": version,
        "Version: [1.0]": f"Version: {version}",
        "[Project code]": "FYP-FRAUD-AI-2026",
        "[Name]": SUPERVISOR,
        "[Name of Supervisor]": SUPERVISOR,
        "[Supervisor Name]": SUPERVISOR,
        "[Student Name – Student ID]": TEAM,
        "[Student Name: Student ID]": TEAM,
        "[Student Name]": TEAM,
        "[Student ID]": "Student ID not supplied",
        "[Evaluation Committee]": "FYP evaluation committee",
    }
    for paragraph in document.paragraphs:
        original = paragraph.text
        updated = original
        for before, after in replacements.items():
            updated = updated.replace(before, after)
        if updated != original:
            set_paragraph_text(paragraph, updated)
    for table in document.tables:
        for row in table.rows:
            for cell in row.cells:
                for paragraph in cell.paragraphs:
                    original = paragraph.text
                    updated = original
                    for before, after in replacements.items():
                        updated = updated.replace(before, after)
                    if updated != original:
                        set_paragraph_text(paragraph, updated)


def fill_project_metadata(table):
    values = [
        ("Project Code", "FYP-FRAUD-AI-2026"),
        ("Supervisor", SUPERVISOR),
        ("Co-Supervisor", "Not supplied"),
        ("Project Team", TEAM),
        ("Version", "1.3"),
        ("Document Date", TODAY),
    ]
    resize_table(table, len(values))
    for row, values_row in zip(table.rows, values):
        set_cell(row.cells[0], values_row[0])
        set_cell(row.cells[1], values_row[1])


def source_table(source, index):
    return source.tables[index]


def populate_srs(template, source):
    tables = list(template.tables)
    source_tables = list(source.tables)

    fill_project_metadata(tables[0])
    mapping = {
        2: 1, 3: 2, 4: 3, 5: 4, 6: 5,
        8: 6, 9: 7, 10: 8, 11: 9,
        20: 28, 21: 29, 22: 30, 23: 31, 24: 32, 25: 33, 26: 34,
        27: 35, 28: 36, 29: 37, 30: 38,
    }
    for target_index, source_index in mapping.items():
        fill_from_source(tables[target_index], source_table(source, source_index))

    add_image_to_table(tables[7], FIGURES / "fig_context.png")
    add_image_to_table(tables[12], FIGURES / "fig_usecase.png")

    # Keep the template's actual requirement table formats and its numbered sections.
    clear_template_prose(template, "1. Introduction")
    remove_instruction_tables(template)
    replace_between_headings(
        template, "4.3 Use Case Descriptions", "4.4 Functional Requirements List", source
    )
    inject_section_prose(template, source, skip=("4.3 Use Case Descriptions",))
    replace_cover_placeholders(template)
    remove_instruction_paragraphs(template)
    update_captions(template, {
        "Figure 1: Context diagram showing the system and its external entities":
            "Figure 1: Fraud.ai system context diagram.",
        "Figure 2: Use case diagram": "Figure 2: Fraud.ai use-case diagram.",
    })
    ensure_toc_field(template)
    validate_filled_document(template)


def split_sql_list(text):
    pieces, start, depth, quote = [], 0, 0, None
    i = 0
    while i < len(text):
        char = text[i]
        if quote:
            if char == quote:
                if quote == "'" and i + 1 < len(text) and text[i + 1] == "'":
                    i += 1
                else:
                    quote = None
        elif char in ("'", '"'):
            quote = char
        elif char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
        elif char == "," and depth == 0:
            pieces.append(text[start:i].strip())
            start = i + 1
        i += 1
    tail = text[start:].strip()
    if tail:
        pieces.append(tail)
    return pieces


def extract_create_tables(sql_text):
    sql_text = re.sub(r"--.*?$", "", sql_text, flags=re.MULTILINE)
    pattern = re.compile(
        r"CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+([A-Za-z_][\w]*)\s*\(",
        re.IGNORECASE,
    )
    for match in pattern.finditer(sql_text):
        opening = match.end() - 1
        depth, quote, closing = 0, None, None
        i = opening
        while i < len(sql_text):
            char = sql_text[i]
            if quote:
                if char == quote:
                    if quote == "'" and i + 1 < len(sql_text) and sql_text[i + 1] == "'":
                        i += 1
                    else:
                        quote = None
            elif char in ("'", '"'):
                quote = char
            elif char == "(":
                depth += 1
            elif char == ")":
                depth -= 1
                if depth == 0:
                    closing = i
                    break
            i += 1
        if closing is None:
            continue

        definitions = split_sql_list(sql_text[opening + 1:closing])
        columns = []
        constraints = []
        for definition in definitions:
            if re.match(r"^(CONSTRAINT|PRIMARY|FOREIGN|UNIQUE|CHECK|EXCLUDE)\b", definition, re.I):
                constraints.append(definition)
                continue
            match_column = re.match(r'^\s*"?([A-Za-z_][\w]*)"?\s+(.+)$', definition, re.S)
            if not match_column:
                continue
            name, rest = match_column.groups()
            type_match = re.match(
                r"([A-Za-z_][\w]*(?:\s*\([^)]*\))?(?:\s+(?:WITH|WITHOUT)\s+TIME\s+ZONE)?)",
                rest,
                re.I,
            )
            if not type_match:
                continue
            sql_type = norm(type_match.group(1)).upper()
            nullable = "NO" if re.search(r"\bNOT\s+NULL\b|\bPRIMARY\s+KEY\b", rest, re.I) else "YES"
            default_match = re.search(
                r"\bDEFAULT\s+(.+?)(?=\s+(?:NOT\s+NULL|PRIMARY\s+KEY|UNIQUE|REFERENCES|CHECK|CONSTRAINT)\b|$)",
                rest,
                re.I,
            )
            default = norm(default_match.group(1)) if default_match else "—"
            key = []
            if re.search(r"\bPRIMARY\s+KEY\b", rest, re.I):
                key.append("PK")
            if re.search(r"\bREFERENCES\b", rest, re.I):
                key.append("FK")
            if re.search(r"\bUNIQUE\b", rest, re.I):
                key.append("UK")
            if re.search(r"\bCHECK\b", rest, re.I):
                key.append("CHECK")
            columns.append({
                "name": name,
                "type": sql_type,
                "nullable": nullable,
                "default": default,
                "key": ", ".join(key) or "—",
            })

        for constraint in constraints:
            key_match = re.search(r"\bPRIMARY\s+KEY\s*\(([^)]*)\)", constraint, re.I)
            foreign_match = re.search(r"\bFOREIGN\s+KEY\s*\(([^)]*)\)", constraint, re.I)
            unique_match = re.search(r"\bUNIQUE\s*\(([^)]*)\)", constraint, re.I)
            for mark, found in (("PK", key_match), ("FK", foreign_match), ("UK", unique_match)):
                if found:
                    names = [name.strip().strip('"') for name in found.group(1).split(",")]
                    for column in columns:
                        if column["name"] in names:
                            column["key"] = ", ".join(filter(lambda x: x != "—", (column["key"], mark)))
                            column["nullable"] = "NO" if mark == "PK" else column["nullable"]
        yield match.group(1), columns


def sql_entities():
    files = [DOCS.parent / "backend" / "db" / "schema.sql"]
    files += sorted((DOCS.parent / "backend" / "db" / "migrations").glob("*.sql"))
    entities = {}
    for path in files:
        if path.is_file():
            for name, columns in extract_create_tables(path.read_text(encoding="utf-8")):
                entities.setdefault(name, columns)
    return entities


def humanize(name):
    return name.replace("_", " ").replace("-", " ").strip().capitalize()


def column_description(entity, column):
    if column in COLUMN_DESCRIPTIONS:
        return COLUMN_DESCRIPTIONS[column]
    return f"{humanize(column)} stored for the {humanize(entity)} record."


def column_length(sql_type):
    match = re.search(r"\(([^)]*)\)", sql_type)
    return match.group(1) if match else "—"


def dictionary_rows(entity, columns):
    rows = [[
        "Entity", "Column", "Description", "Type",
        "Length / precision", "Nullable", "Default", "Key / constraint",
    ]]
    for column in columns:
        rows.append([
            entity,
            column["name"],
            column_description(entity, column["name"]),
            column["type"],
            column_length(column["type"]),
            column["nullable"],
            column["default"],
            column["key"],
        ])
    return rows


def add_heading_before(document, anchor, text, style="Heading 4"):
    paragraph = document.add_paragraph(text, style=style)
    anchor.addprevious(paragraph._p)
    return paragraph._p


def add_table_after(document, anchor, rows, style_name):
    table = document.add_table(rows=1, cols=len(rows[0]))
    table.style = style_name
    fill_table(table, rows)
    anchor.addnext(table._tbl)
    return table._tbl


def make_er_diagram(path):
    fig, ax = plt.subplots(figsize=(11, 6.5), dpi=180)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis("off")
    ax.set_title("Fraud.ai core entity relationships", fontsize=12, weight="bold", color="#17365D")

    nodes = {
        "Users": (4, 71, "PK id | UK email\nrole, account status"),
        "Transactions": (36, 71, "PK id | FK user_id\namount, settlement_status"),
        "FraudAnalysis": (68, 71, "PK id | FK transaction_id\nuncalibrated score, model"),
        "CoolingOffHolds": (4, 43, "PK id | FK user_id, transaction_id\nstatus, unlock_at, expires_at"),
        "TransactionIdempotency": (36, 43, "PK user_id + key\nrequest_hash, status"),
        "FraudTargetReports": (68, 43, "PK id | FK reporter_id\ntarget_type, status"),
        "FraudTargetReportAttempts": (4, 15, "PK id | FK reporter_id\ncreated_at"),
        "FraudAlerts": (36, 15, "PK id | FK user_id, transaction_id\nseverity, resolution state"),
        "merchant_reputation": (68, 15, "PK merchant_name\nrisk_score, verification state"),
    }

    for start, end, label in (
        ((31, 80), (36, 80), "1:N"),
        ((63, 80), (68, 80), "1:N"),
        ((17, 71), (17, 61), "1:N"),
        ((37, 71), (26, 61), "1:N"),
        ((24, 71), (37, 61), "1:N"),
        ((29, 71), (68, 61), "1:N"),
        ((24, 71), (37, 33), "1:N"),
        ((31, 24), (36, 24), "1:N"),
    ):
        ax.annotate("", xy=end, xytext=start,
                    arrowprops={"arrowstyle": "->", "color": "#718096", "lw": 1})
        ax.text((start[0] + end[0]) / 2, (start[1] + end[1]) / 2 + 1.5,
                label, fontsize=6, color="#526579", ha="center")

    for name, (x, y, fields) in nodes.items():
        ax.add_patch(FancyBboxPatch(
            (x, y), 28, 19, boxstyle="round,pad=0.8,rounding_size=1.5",
            facecolor="#EFF4F9", edgecolor="#50627A", linewidth=1.1,
        ))
        ax.text(x + 14, y + 14, name, ha="center", va="center",
                fontsize=7.1, weight="bold", color="#17365D")
        ax.text(x + 14, y + 7, fields, ha="center", va="center",
                fontsize=5.8, color="#34495E")

    ax.text(
        50, 5,
        "Audit, rate-limit, login and spending-baseline entities are detailed in the data dictionary.",
        ha="center", fontsize=7, color="#526579",
    )
    fig.savefig(path, bbox_inches="tight")
    plt.close(fig)


def replace_dictionary_section(document, prototype, entities):
    start_list = heading_indices(document, "5.1.2 Data Dictionary")
    end_list = heading_indices(document, "5.2 Class and Component Design")
    if not start_list or not end_list or start_list[0] >= end_list[0]:
        raise ValueError("SDS data dictionary section boundaries are invalid")
    elements = body_elements(document)
    start = elements[start_list[0]]
    end = elements[end_list[0]]
    body = document.element.body
    style_name = prototype.style.name

    # Remove the sample box, generic instructions, and the merged example table.
    cursor = start.getnext()
    while cursor is not None and cursor is not end:
        next_element = cursor.getnext()
        if cursor.getparent() is body:
            body.remove(cursor)
        cursor = next_element

    anchor = start
    for entity, columns in entities.items():
        if not columns:
            continue
        label = f"Entity: {entity} — {ENTITY_DESCRIPTIONS.get(entity, humanize(entity) + ' records.')}"
        label = document.add_paragraph(label, style="Heading 4")
        anchor.addnext(label._p)
        rows = dictionary_rows(entity, columns)
        table_node = add_table_after(document, label._p, rows, style_name)
        anchor = table_node
    if not entities:
        raise ValueError("No database tables were found for the SDS data dictionary")


def make_wireframe(path):
    fig, axes = plt.subplots(1, 2, figsize=(12, 5.8), dpi=180)
    fig.suptitle("Fraud.ai interface wireframes — illustrative design, not production screenshots",
                 fontsize=12, fontweight="bold", color="#17365D")
    for ax in axes:
        ax.set_xlim(0, 100)
        ax.set_ylim(0, 100)
        ax.axis("off")

    # Analyst dashboard.
    ax = axes[0]
    ax.add_patch(FancyBboxPatch((3, 3), 94, 91, boxstyle="round,pad=1",
                                facecolor="#FFFFFF", edgecolor="#50627A", linewidth=1.5))
    ax.add_patch(Rectangle((4, 4), 19, 89, facecolor="#17365D", edgecolor="none"))
    ax.text(13.5, 85, "Fraud.ai", ha="center", color="white", fontsize=9, weight="bold")
    for y, label in ((72, "Dashboard"), (62, "Transactions"), (52, "Risk analysis"),
                     (42, "Reports"), (32, "Settings")):
        ax.text(7, y, label, color="white", fontsize=7)
    ax.text(28, 84, "Analyst dashboard", fontsize=9, weight="bold", color="#17365D")
    for x, label, value in ((28, "Open alerts", "12"), (50, "Review queue", "5"), (72, "Model status", "Advisory")):
        ax.add_patch(Rectangle((x, 65), 19, 14, facecolor="#EFF4F9", edgecolor="#8FA3B8"))
        ax.text(x + 1.5, 75, label, fontsize=6, color="#50627A")
        ax.text(x + 1.5, 68, value, fontsize=8, weight="bold", color="#17365D")
    ax.text(28, 58, "Recent alerts", fontsize=7, weight="bold")
    ax.add_patch(Rectangle((28, 20), 63, 34, facecolor="#FFFFFF", edgecolor="#8FA3B8"))
    for y, label in ((47, "Time        Customer        Risk        Status"),
                     (40, "09:12       Customer A      Review      Open"),
                     (33, "09:04       Customer B      High        Open"),
                     (26, "08:51       Customer C      Medium      Resolved")):
        ax.text(30, y, label, fontsize=5.8, color="#34495E")

    # Customer transaction review.
    ax = axes[1]
    ax.add_patch(FancyBboxPatch((3, 3), 94, 91, boxstyle="round,pad=1",
                                facecolor="#FFFFFF", edgecolor="#50627A", linewidth=1.5))
    ax.text(9, 84, "Review transfer", fontsize=9, weight="bold", color="#17365D")
    ax.add_patch(Rectangle((9, 55), 82, 22, facecolor="#EFF4F9", edgecolor="#8FA3B8"))
    ax.text(12, 70, "Payee: Example merchant", fontsize=7, color="#34495E")
    ax.text(12, 63, "Amount: PKR amount     Risk: Review required", fontsize=7, color="#34495E")
    ax.add_patch(Rectangle((9, 30), 82, 18, facecolor="#FFF4D6", edgecolor="#D2A743"))
    ax.text(12, 41, "Cooling-off status", fontsize=7, weight="bold", color="#725A16")
    ax.text(12, 35, "Review the warning. You may cancel now or confirm after the hold.", fontsize=6, color="#725A16")
    ax.add_patch(Rectangle((12, 14), 26, 9, facecolor="#FCE8E6", edgecolor="#B15B54"))
    ax.text(25, 17, "Cancel transfer", ha="center", fontsize=6, color="#7B302A")
    ax.add_patch(Rectangle((43, 14), 26, 9, facecolor="#E8EEF5", edgecolor="#8FA3B8"))
    ax.text(56, 17, "Confirm later", ha="center", fontsize=6, color="#34495E")

    fig.tight_layout(rect=(0, 0, 1, 0.94))
    fig.savefig(path, bbox_inches="tight")
    plt.close(fig)


def populate_sds(template, source):
    tables = list(template.tables)
    source_tables = list(source.tables)
    fill_project_metadata(tables[0])
    mapping = {
        2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 9: 7, 12: 8, 25: 12, 26: 14,
    }
    for target_index, source_index in mapping.items():
        fill_from_source(tables[target_index], source_table(source, source_index))

    # Fill the template's design-strategy rows rather than leaving its prompt text.
    strategy = [
        ["Future extension / enhancement", "Add temporal evaluation, calibrated thresholds, and a real settlement adapter only after their data and operational prerequisites are met."],
        ["Reuse", "React, React Native, Express, Socket.IO, PostgreSQL, Redis, and the shared fraud_ml_core are used across the current prototype."],
        ["User interface paradigm", "Responsive web and mobile clients provide customer transaction review and analyst investigation views; the wireframes are illustrative."],
        ["Data management", "PostgreSQL is authoritative for transactions, holds, idempotency, reports, shared rate limits, and audit events. Redis is a non-authoritative cache."],
        ["Concurrency and synchronization", "Transactions use database constraints and row locks; expiry workers use SKIP LOCKED. Cross-worker Socket.IO delivery requires deployment of a shared adapter."],
        ["Error handling and logging", "Request validation and centralized error handling return explicit failures; sensitive submitted identifiers are excluded from reviewed scan/controller logs."],
    ]
    fill_table(tables[13], strategy)

    # Fill the component-class summary with concrete core services.
    component_rows = [
        ["Class / component", "Responsibility", "Key methods / interfaces"],
        ["FraudService", "Coordinates transaction scoring and fraud analysis.", "scoreRisk; createFraudAnalysis"],
        ["AppScamService", "Evaluates coercion context and manages hold decisions.", "evaluateAppScamRisk; createCoolingOffHold; resolveCoolingOffHold"],
        ["HoldRepository", "Persists and atomically resolves cooling-off holds.", "create; resolve; expireDueHolds"],
        ["TransactionIdempotencyRepository", "Claims request keys and stores replay responses.", "claim; complete; fail"],
        ["MuleGraphService", "Computes mule signals and connected account clusters.", "detectFanInAndSmurfing; clusterMuleRing"],
        ["PostgresRateLimitStore", "Shares API rate-limit buckets between workers.", "increment; reset expired bucket"],
    ]
    fill_table(tables[18], component_rows)

    # Replace the template's example dictionary with schema-derived entity tables.
    entities = sql_entities()
    dictionary_prototype = tables[16]

    # The template's expected visual form is an eight-column data dictionary.
    replace_dictionary_section(template, dictionary_prototype, entities)
    er_diagram = FIGURES / "fig_er_template.png"
    make_er_diagram(er_diagram)

    diagram_files = {
        8: "fig_sys_arch.png",
        10: "fig_layered.png",
        11: "fig_deploy.png",
        14: er_diagram.name,
        17: "fig_class.png",
        19: "fig_dfd0.png",
        20: "fig_dfd1.png",
        21: "fig_sequence.png",
        22: "fig_state.png",
        23: "fig_nav.png",
    }
    wireframe_path = FIGURES / "fig_wireframes.png"
    make_wireframe(wireframe_path)
    diagram_files[24] = wireframe_path.name
    for index, filename in diagram_files.items():
        add_image_to_table(tables[index], FIGURES / filename)

    # The source has a security-status table absent from the template. Its facts are
    # summarized in the section prose instead of adding a new template section.
    clear_template_prose(template, "1. Introduction")
    remove_instruction_tables(template)
    inject_section_prose(
        template,
        source,
        skip=("5.1.2 Data Dictionary",),
    )

    # Incorporate the source's implemented-controls summary under the existing
    # Security Design section because the template has no separate §5.7.
    security_heading = next(
        (p for p in template.paragraphs if norm(p.text) == "5.6 Security Design"),
        None,
    )
    source_status = source_section_paragraphs(source, "5.7 Implemented Controls and Remaining Verification")
    if security_heading and source_status:
        anchor = security_heading._p
        for paragraph in source_status:
            anchor = add_source_paragraph(template, anchor, paragraph)

    # The template explicitly asks for an activity diagram only when the workflow needs one.
    activity_heading = next(
        (p for p in template.paragraphs if norm(p.text) == "5.3.4 Activity Diagrams"),
        None,
    )
    if activity_heading and not source_section_paragraphs(source, "5.3.4 Activity Diagrams"):
        fallback = template.add_paragraph(
            "No separate activity diagram is included; the primary workflows are represented by the use-case, sequence, and state diagrams.",
            style="Normal",
        )
        activity_heading._p.addnext(fallback._p)
    replace_cover_placeholders(template)
    remove_instruction_paragraphs(template)
    update_captions(template, {
        "Figure 1: System-level architecture (component/package diagram)":
            "Figure 1: Fraud.ai system-level component architecture.",
        "Figure 2: Layered software architecture": "Figure 2: Fraud.ai layered software architecture.",
        "Figure 3: Deployment diagram": "Figure 3: Prototype deployment architecture.",
        "Figure 4: Entity-relationship diagram":
            "Figure 4: Core entity relationships; supporting tables appear in the data dictionary.",
        "Figure 5: Class diagram": "Figure 5: Core service and repository design.",
        "Figure 6: DFD Level 0": "Figure 6: Level 0 data-flow diagram.",
        "Figure 7: DFD Level 1": "Figure 7: Level 1 data-flow diagram.",
        "Figure 8: Sequence diagram – [use case name]": "Figure 8: Transaction scoring and cooling-off sequence.",
        "Figure 9: State diagram – [object/process]": "Figure 9: Cooling-off hold state transitions.",
        "Figure 10: Navigation flow between screens": "Figure 10: Client screen-flow diagram.",
        "Figure 11: Wireframes of main screens":
            "Figure 11: Illustrative dashboard and transaction-review wireframes; not production screenshots.",
    })
    ensure_toc_field(template)
    validate_filled_document(template)


def validate_filled_document(document):
    all_text = [p.text for p in document.paragraphs]
    all_text += [cell.text for table in document.tables for row in table.rows for cell in row.cells]
    combined = "\n".join(all_text)
    for marker in NO_INSTRUCTIONS:
        if marker in combined:
            raise ValueError(f"Template content remains unfilled: {marker}")
    bracketed = re.findall(r"\[([^\]]+)\]", combined)
    remaining = [
        value for value in bracketed
        if not re.fullmatch(r"\s*\d+(?:\s*,\s*\d+)*\s*", value)
        and value.strip() != "Online"
    ]
    if remaining:
        raise ValueError(f"Unresolved bracketed placeholders remain: {remaining[:5]}")
    for paragraph in document.paragraphs:
        if "Right-click and select 'Update Field'" in paragraph.text:
            raise ValueError("Template TOC instruction remains")


def build_documents(srs_template_path, sds_template_path):
    srs_source = Document(DOCS / "Fraud_ai_SRS_v1.3.docx")
    sds_source = Document(DOCS / "Fraud_ai_SDS_v1.3.docx")
    srs_template = Document(srs_template_path)
    sds_template = Document(sds_template_path)

    populate_srs(srs_template, srs_source)
    populate_sds(sds_template, sds_source)
    srs_output = DOCS / "Fraud_ai_SRS_Final.docx"
    sds_output = DOCS / "Fraud_ai_SDS_Final.docx"
    srs_template.save(srs_output)
    sds_template.save(sds_output)
    print(f"Created {srs_output}")
    print(f"Created {sds_output}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--srs-template", type=Path, required=True)
    parser.add_argument("--sds-template", type=Path, required=True)
    args = parser.parse_args()
    build_documents(args.srs_template, args.sds_template)


if __name__ == "__main__":
    main()
