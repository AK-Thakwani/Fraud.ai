#!/usr/bin/env python3
"""
Generate FAST-NUCES Karachi Campus SRS & SDS Word (.docx) documents
with rendered UML/architecture diagrams from docs/SRS_FAST_NUCES.md and docs/SDS_FAST_NUCES.md.
"""

import io
import os
import re
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, Circle

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Inches, Pt, RGBColor

DOCS_DIR = os.path.dirname(os.path.abspath(__file__))
FIG_DIR = os.path.join(DOCS_DIR, "figures")
os.makedirs(FIG_DIR, exist_ok=True)

FAST_BLUE = RGBColor(0x00, 0x5A, 0x9C)
DARK_TEXT = RGBColor(0x1F, 0x29, 0x37)


# ---------------------------------------------------------------------------
# 1. Diagram Rendering Helpers (200 DPI crisp PNGs)
# ---------------------------------------------------------------------------

def _new_canvas(w=10, h=5.2, title=""):
    fig, ax = plt.subplots(figsize=(w, h), dpi=200)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis("off")
    if title:
        ax.text(50, 96, title, ha="center", va="top", fontsize=12, fontweight="bold", color="#003D6B")
    return fig, ax


def _box(ax, x, y, w, h, text, fc="#EFF6FF", ec="#1D4ED8", tc="#1E293B", fs=8.5, bold=True):
    patch = FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.8,rounding_size=2", facecolor=fc, edgecolor=ec, linewidth=1.4)
    ax.add_patch(patch)
    ax.text(x + w / 2, y + h / 2, text, ha="center", va="center", fontsize=fs, fontweight="bold" if bold else "normal", color=tc)


def _arrow(ax, x1, y1, x2, y2, label="", color="#334155", label_offset=(0, 2.2)):
    ax.annotate("", xy=(x2, y2), xytext=(x1, y1), arrowprops=dict(arrowstyle="->", color=color, lw=1.3))
    if label:
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2
        ax.text(mx + label_offset[0], my + label_offset[1], label, ha="center", va="bottom", fontsize=7.2, color="#334155",
                bbox=dict(boxstyle="round,pad=0.2", fc="white", ec="none", alpha=0.85))


def render_all_figures():
    paths = {}

    # 1. SRS Context Diagram
    fig, ax = _new_canvas(10, 4.8, "Fraud.ai System Context")
    _box(ax, 38, 42, 24, 20, "Fraud.ai Platform\n(Express :5000 + ML)", fc="#DBEAFE", ec="#005A9C", fs=9.5)
    _box(ax, 4, 65, 22, 16, "React Web App\n(frontend/)", fc="#F0FDF4", ec="#15803D")
    _box(ax, 4, 20, 22, 16, "React Native App\n(mobile_rn/)", fc="#F0FDF4", ec="#15803D")
    _box(ax, 74, 70, 22, 16, "ml_service (:5001)\nXGB + Iso + Mule", fc="#FEF3C7", ec="#B45309")
    _box(ax, 74, 42, 22, 16, "ai-engine (:5002)\nURL / SMS / SHAP", fc="#FEF3C7", ec="#B45309")
    _box(ax, 74, 14, 22, 16, "PostgreSQL + Redis\n+ NVIDIA/HF/Ollama", fc="#F3E8FF", ec="#7E22CE")
    _arrow(ax, 26, 72, 38, 56, "HTTPS / WSS")
    _arrow(ax, 26, 28, 38, 48, "HTTPS / WSS")
    _arrow(ax, 62, 56, 74, 78, "HTTP /score")
    _arrow(ax, 62, 50, 74, 50, "HTTP /scan-*")
    _arrow(ax, 62, 44, 74, 22, "SQL / Cache / LLM")
    p = os.path.join(FIG_DIR, "fig_context.png")
    fig.savefig(p, bbox_inches="tight"); plt.close(fig)
    paths["fig_context"] = p

    # 2. SRS Use Case Diagram
    fig, ax = _new_canvas(10, 5.4, "Fraud.ai Use Case Diagram")
    _box(ax, 28, 8, 44, 82, "", fc="#F8FAFC", ec="#64748B")
    ax.text(50, 86, "Fraud.ai System Boundary", ha="center", va="top", fontsize=9.5, fontweight="bold", color="#334155")
    ucs = [
        (72, "UC-USER-01: Login / OAuth / OTP"),
        (59, "UC-USER-02: Submit Transaction & Score"),
        (46, "UC-USER-03: Resolve Cooling-Off Hold"),
        (33, "UC-USER-04: Scan URL / Message"),
        (20, "UC-ANALYST-01: Alerts & Mule Clusters"),
        (10, "UC-ANALYST-02: Export FinCEN SAR"),
    ]
    for y, lbl in ucs:
        _box(ax, 33, y, 34, 8.5, lbl, fc="#EFF6FF", ec="#1D4ED8", fs=8)
    _box(ax, 3, 55, 18, 16, "Customer\n(Web / Mobile)", fc="#ECFDF5", ec="#059669")
    _box(ax, 3, 18, 18, 16, "Fraud\nAnalyst", fc="#ECFDF5", ec="#059669")
    _box(ax, 79, 40, 18, 22, "ML / AI\nEngines\n(:5001/:5002)", fc="#FEF3C7", ec="#D97706")
    for y in (76, 63, 50, 37):
        _arrow(ax, 21, 63, 33, y)
    for y in (24, 14):
        _arrow(ax, 21, 26, 33, y)
    _arrow(ax, 67, 63, 79, 53)
    _arrow(ax, 67, 37, 79, 48)
    p = os.path.join(FIG_DIR, "fig_usecase.png")
    fig.savefig(p, bbox_inches="tight"); plt.close(fig)
    paths["fig_usecase"] = p

    # 3. SDS System Architecture
    fig, ax = _new_canvas(10, 5.4, "System-Level Component Architecture")
    _box(ax, 5, 72, 26, 16, "React SPA + Mobile RN\n(UI + Telemetry)", fc="#F0FDF4", ec="#15803D")
    _box(ax, 37, 68, 28, 22, "Express Gateway (:5000)\nAuth, RateLimit, Biometrics\nSocket.IO + BullMQ", fc="#DBEAFE", ec="#005A9C")
    _box(ax, 71, 72, 24, 16, "PostgreSQL (durable)\nRedis (optional cache)", fc="#F3E8FF", ec="#7E22CE")
    _box(ax, 10, 36, 36, 20, "Services Layer\nfraudService | appScamService\nmuleGraphService | aiService", fc="#EFF6FF", ec="#2563EB")
    _box(ax, 54, 36, 38, 20, "Python AI/ML Services\nml_service (:5001) | ai-engine (:5002)\nShared: fraud_ml_core", fc="#FEF3C7", ec="#B45309")
    _box(ax, 28, 8, 44, 16, "External LLM Providers\nNVIDIA NIM -> Hugging Face -> Local Ollama", fc="#FFE4E6", ec="#BE123C")
    _arrow(ax, 31, 80, 37, 80, "HTTPS/WSS")
    _arrow(ax, 65, 80, 71, 80, "SQL/Cache")
    _arrow(ax, 51, 68, 28, 56)
    _arrow(ax, 46, 46, 54, 46, "X-Internal-API-Key")
    _arrow(ax, 28, 36, 46, 24, "Circuit Breaker")
    p = os.path.join(FIG_DIR, "fig_sys_arch.png")
    fig.savefig(p, bbox_inches="tight"); plt.close(fig)
    paths["fig_sys_arch"] = p

    # 4. SDS Layered Architecture
    fig, ax = _new_canvas(10, 4.6, "Layered Software Architecture")
    layers = [
        (72, "Presentation Layer: React Web Dashboard & React Native Mobile App", "#ECFDF5", "#059669"),
        (52, "Middleware Layer: Auth JWT, RateLimiter, Biometrics & HMAC, Validators", "#EFF6FF", "#2563EB"),
        (32, "Business Logic Layer: fraudService, appScamService, muleGraphService, aiService", "#FEF3C7", "#D97706"),
        (12, "Data & ML Layer: PostgreSQL, Redis, ml_service (:5001), ai-engine (:5002), fraud_ml_core", "#F3E8FF", "#7E22CE"),
    ]
    for i, (y, txt, fc, ec) in enumerate(layers):
        _box(ax, 10, y, 80, 14, txt, fc=fc, ec=ec, fs=8.8)
        if i < len(layers) - 1:
            _arrow(ax, 50, y, 50, layers[i + 1][0] + 14)
    p = os.path.join(FIG_DIR, "fig_layered.png")
    fig.savefig(p, bbox_inches="tight"); plt.close(fig)
    paths["fig_layered"] = p

    # 5. SDS Deployment Architecture
    fig, ax = _new_canvas(10, 4.6, "Deployment Architecture")
    _box(ax, 4, 38, 20, 24, "Client Devices\nBrowser / Expo App", fc="#F0FDF4", ec="#15803D")
    _box(ax, 34, 34, 28, 32, "Application Host\nNode Cluster (:5000)\nQueue Worker\nml_service (:5001)\nai-engine (:5002)", fc="#DBEAFE", ec="#005A9C")
    _box(ax, 72, 62, 24, 18, "Neon PostgreSQL\n(SSL :5432)", fc="#F3E8FF", ec="#7E22CE")
    _box(ax, 72, 36, 24, 18, "Redis (:6379)\nOptional cache", fc="#FEF3C7", ec="#B45309")
    _box(ax, 72, 10, 24, 18, "Cloud LLM APIs\nNVIDIA / HF", fc="#FFE4E6", ec="#BE123C")
    _arrow(ax, 24, 50, 34, 50, "HTTPS/WSS")
    _arrow(ax, 62, 58, 72, 70, "SSL")
    _arrow(ax, 62, 48, 72, 45, "TCP")
    _arrow(ax, 62, 38, 72, 19, "HTTPS")
    p = os.path.join(FIG_DIR, "fig_deploy.png")
    fig.savefig(p, bbox_inches="tight"); plt.close(fig)
    paths["fig_deploy"] = p

    # 6. SDS ER Diagram
    fig, ax = _new_canvas(10, 6.0, "PostgreSQL Entity-Relationship Diagram")
    _box(ax, 3, 73, 27, 18, "Users\nPK: id | role\nemail (UK), password_hash", fc="#EFF6FF", ec="#1D4ED8", fs=7.4)
    _box(ax, 36, 73, 27, 18, "Transactions\nPK: id | FK: user_id\namount, merchant_name\nsettlement_status", fc="#DBEAFE", ec="#005A9C", fs=7.4)
    _box(ax, 69, 73, 27, 18, "FraudAnalysis\nFK: transaction_id\nfraud_probability* | is_fraud\nmodel_used, explanation", fc="#FEF3C7", ec="#B45309", fs=7.2)
    _box(ax, 3, 43, 27, 18, "CoolingOffHolds\nFK: user_id, transaction_id\nstatus, unlock_at, expires_at", fc="#FFE4E6", ec="#BE123C", fs=7.2)
    _box(ax, 36, 43, 27, 18, "TransactionIdempotency\nPK: user_id + key\nrequest_hash, status\nresponse_body", fc="#F3E8FF", ec="#7E22CE", fs=7.0)
    _box(ax, 69, 43, 27, 18, "FraudTargetReports\nFK: reporter_id\n target_type, identifier\nstatus, reviewed_by", fc="#ECFDF5", ec="#059669", fs=7.2)
    _box(ax, 3, 13, 27, 18, "FraudTargetReportAttempts\nFK: reporter_id\ncreated_at (rolling window)", fc="#F1F5F9", ec="#475569", fs=6.9)
    _box(ax, 36, 13, 27, 18, "FraudAlerts\nFK: user_id, transaction_id\nseverity, status", fc="#FFE4E6", ec="#BE123C", fs=7.2)
    _box(ax, 69, 13, 27, 18, "MerchantRegistry\nPK: name\ntrust_score, is_verified\nis_blocked", fc="#F3E8FF", ec="#7E22CE", fs=7.2)
    _arrow(ax, 30, 82, 36, 82, "1:N")
    _arrow(ax, 63, 82, 69, 82, "1:1")
    _arrow(ax, 17, 73, 17, 61, "1:N")
    _arrow(ax, 30, 73, 45, 61, "1:N")
    p = os.path.join(FIG_DIR, "fig_er.png")
    fig.savefig(p, bbox_inches="tight"); plt.close(fig)
    paths["fig_er"] = p

    # 7. SDS Class / Component Diagram
    fig, ax = _new_canvas(10, 5.0, "Core Service & ML Wrapper Class Diagram")
    _box(ax, 6, 56, 26, 28, "FraudService\n+scoreRisk()\n+detectGraphMuleRing()\n+createFraudAnalysis()\n+blockTarget()", fc="#EFF6FF", ec="#1D4ED8", fs=7.8)
    _box(ax, 37, 56, 26, 28, "AppScamService\n+evaluateAppScamRisk()\n+createCoolingOffHold()\n+resolveCoolingOffHold()", fc="#FFE4E6", ec="#BE123C", fs=7.8)
    _box(ax, 68, 56, 26, 28, "MuleGraphService\n+detectFanInAndSmurfing()\n+clusterMuleRing()", fc="#FEF3C7", ec="#B45309", fs=7.8)
    _box(ax, 22, 12, 56, 26, "TrainedModel (ml_service :5001)\nxgb_model | iso_forest | iso_score_range | mule_model | mule_typology_model\n+predict(tx)  +predict_mule(graph)", fc="#F3E8FF", ec="#7E22CE", fs=8)
    _arrow(ax, 32, 70, 37, 70)
    _arrow(ax, 32, 62, 68, 62)
    _arrow(ax, 19, 56, 36, 38, "HTTP /score")
    _arrow(ax, 81, 56, 64, 38, "HTTP /score-mule")
    p = os.path.join(FIG_DIR, "fig_class.png")
    fig.savefig(p, bbox_inches="tight"); plt.close(fig)
    paths["fig_class"] = p

    # 8. SDS DFD Level 0 & Level 1
    fig, ax = _new_canvas(10, 4.2, "Data Flow Diagram - Level 0 (Context)")
    _box(ax, 5, 36, 20, 22, "Customer /\nAnalyst", fc="#F0FDF4", ec="#15803D")
    _box(ax, 38, 32, 24, 30, "0.0\nFraud.ai\nPlatform", fc="#DBEAFE", ec="#005A9C", fs=9.5)
    _box(ax, 75, 54, 20, 18, "PostgreSQL\n& Redis", fc="#F3E8FF", ec="#7E22CE")
    _box(ax, 75, 22, 20, 18, "ML & AI\nModels", fc="#FEF3C7", ec="#B45309")
    _arrow(ax, 25, 50, 38, 50, "TX + Telemetry")
    _arrow(ax, 38, 42, 25, 42, "Risk + Alerts")
    _arrow(ax, 62, 54, 75, 62, "Records")
    _arrow(ax, 62, 40, 75, 32, "Features / Scores")
    p = os.path.join(FIG_DIR, "fig_dfd0.png")
    fig.savefig(p, bbox_inches="tight"); plt.close(fig)
    paths["fig_dfd0"] = p

    fig, ax = _new_canvas(10, 4.8, "Data Flow Diagram - Level 1")
    _box(ax, 4, 58, 20, 18, "1.0 Biometrics\n& Validation", fc="#ECFDF5", ec="#059669")
    _box(ax, 30, 58, 22, 18, "2.0 Parallel\nContext Gather", fc="#EFF6FF", ec="#1D4ED8")
    _box(ax, 58, 58, 22, 18, "3.0 ML & Mule\nScoring (:5001)", fc="#FEF3C7", ec="#B45309")
    _box(ax, 38, 16, 26, 20, "4.0 APP Coercion\n& Cooling-Off Gate", fc="#FFE4E6", ec="#BE123C")
    _box(ax, 74, 16, 22, 20, "D1: Postgres\n& Redis Store", fc="#F3E8FF", ec="#7E22CE")
    _arrow(ax, 24, 67, 30, 67)
    _arrow(ax, 52, 67, 58, 67)
    _arrow(ax, 69, 58, 54, 36)
    _arrow(ax, 64, 26, 74, 26)
    p = os.path.join(FIG_DIR, "fig_dfd1.png")
    fig.savefig(p, bbox_inches="tight"); plt.close(fig)
    paths["fig_dfd1"] = p

    # 9. SDS Sequence Diagram
    fig, ax = _new_canvas(10, 5.2, "Sequence Diagram: Transaction Scoring & APP Cooling-Off")
    actors = [
        (8, "Client"),
        (25, "Express\n(:5000)"),
        (42, "ml_service\n(:5001)"),
        (59, "ai-engine\n(:5002)"),
        (76, "PostgreSQL"),
        (93, "Optional\nCache"),
    ]
    for x, lbl in actors:
        _box(ax, x - 6, 80, 12, 11, lbl, fc="#EFF6FF", ec="#1D4ED8", fs=7.2)
        ax.plot([x, x], [10, 80], linestyle="--", color="#94A3B8", lw=1)
    _arrow(ax, 8, 74, 25, 74, "1. POST /api/transactions")
    _arrow(ax, 25, 63, 59, 63, "2. /scan-url & /scan-message")
    _arrow(ax, 25, 52, 42, 52, "3. /score & /score-mule")
    _arrow(ax, 42, 41, 25, 41, "4. riskScore + muleTypology")
    _arrow(ax, 25, 30, 76, 30, "5. Commit durable hold")
    _arrow(ax, 25, 19, 93, 19, "6. Optional cache update")
    _arrow(ax, 25, 9, 8, 9, "7. WS + REST response")
    p = os.path.join(FIG_DIR, "fig_sequence.png")
    fig.savefig(p, bbox_inches="tight"); plt.close(fig)
    paths["fig_sequence"] = p

    # 10. SDS State Transition Diagram
    fig, ax = _new_canvas(10, 5.0, "State Transition Diagram: Transaction & Cooling-Off Lifecycle")
    _box(ax, 6, 44, 18, 16, "EVALUATING", fc="#EFF6FF", ec="#1D4ED8")
    _box(ax, 38, 70, 20, 14, "SETTLED /\nAPPROVED", fc="#ECFDF5", ec="#059669")
    _box(ax, 38, 44, 24, 16, "HELD_COOLING_OFF\n(60s - 180s)", fc="#FEF3C7", ec="#B45309")
    _box(ax, 38, 14, 20, 14, "BLOCKED", fc="#FFE4E6", ec="#BE123C")
    _box(ax, 74, 68, 22, 14, "CONFIRMED_AFTER\nCOOLING_OFF", fc="#ECFDF5", ec="#059669", fs=7.5)
    _box(ax, 74, 38, 22, 14, "CANCELLED_BY\nUSER", fc="#FFE4E6", ec="#BE123C", fs=7.5)
    _box(ax, 74, 8, 22, 14, "CANCELLED\nUNANSWERED", fc="#FFE4E6", ec="#BE123C", fs=7.5)
    _arrow(ax, 24, 56, 38, 76, "score < 0.5")
    _arrow(ax, 24, 52, 38, 52, "coercion >= 0.45")
    _arrow(ax, 24, 46, 38, 22, "score >= 0.7")
    _arrow(ax, 62, 56, 74, 75, "CONFIRM after unlock", label_offset=(-3, -1))
    _arrow(ax, 62, 48, 74, 45, "CANCEL anytime")
    _arrow(ax, 62, 44, 74, 15, "Expiry worker")
    p = os.path.join(FIG_DIR, "fig_state.png")
    state_image = io.BytesIO()
    fig.savefig(state_image, format="png", bbox_inches="tight")
    with open(p, "wb") as state_file:
        state_file.write(state_image.getvalue())
    plt.close(fig)
    paths["fig_state"] = p

    # 11. SDS Screen Navigation Flow
    fig, ax = _new_canvas(10, 4.0, "User Interface Navigation Flow")
    _box(ax, 5, 42, 16, 18, "Login / OAuth\n/ OTP Reset", fc="#EFF6FF", ec="#1D4ED8")
    _box(ax, 29, 42, 18, 18, "Dashboard\n(Stats + Charts)", fc="#DBEAFE", ec="#005A9C")
    _box(ax, 56, 70, 18, 14, "Transactions\n& Cooling-Off", fc="#ECFDF5", ec="#059669")
    _box(ax, 56, 46, 18, 14, "Risk Analysis\n& Mule Rings", fc="#FEF3C7", ec="#B45309")
    _box(ax, 56, 22, 18, 14, "SAR Reports &\nAI Chat", fc="#F3E8FF", ec="#7E22CE")
    _box(ax, 80, 46, 16, 14, "Settings &\nSecurity Rules", fc="#F1F5F9", ec="#475569")
    _arrow(ax, 21, 51, 29, 51)
    _arrow(ax, 47, 56, 56, 76)
    _arrow(ax, 47, 51, 56, 53)
    _arrow(ax, 47, 46, 56, 29)
    _arrow(ax, 47, 51, 80, 53)
    p = os.path.join(FIG_DIR, "fig_nav.png")
    fig.savefig(p, bbox_inches="tight"); plt.close(fig)
    paths["fig_nav"] = p

    return paths


# ---------------------------------------------------------------------------
# 2. Word (.docx) Styling & Markdown-to-Docx Builder
# ---------------------------------------------------------------------------

def set_cell_shading(cell, fill_hex):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    tcPr.append(shd)


def set_table_borders(table):
    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        '<w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
        '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
        '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
        '<w:left w:val="none"/><w:right w:val="none"/><w:insideV w:val="none"/>'
        '</w:tblBorders>'
    )
    tblPr.append(borders)


def configure_styles(doc):
    normal = doc.styles["Normal"]
    normal.font.name = "Arial"
    normal.font.size = Pt(10)
    normal.font.color.rgb = DARK_TEXT
    normal.paragraph_format.space_after = Pt(4)
    normal.paragraph_format.line_spacing = 1.15

    for level, size in ((1, 14), (2, 12), (3, 11), (4, 10)):
        st = doc.styles[f"Heading {level}"]
        st.font.name = "Arial"
        st.font.size = Pt(size)
        st.font.bold = True
        st.font.color.rgb = FAST_BLUE
        st.paragraph_format.space_before = Pt(10 if level <= 2 else 6)
        st.paragraph_format.space_after = Pt(4)


def add_cover_page(doc, doc_title, version="1.0"):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(28)
    r = p.add_run("FAST School of Computing\nNational University of Computer and Emerging Sciences\nKarachi Campus")
    r.bold = True
    r.font.name = "Arial"
    r.font.size = Pt(13)
    r.font.color.rgb = FAST_BLUE

    p2 = doc.add_paragraph()
    p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p2.paragraph_format.space_before = Pt(24)
    r2 = p2.add_run(doc_title)
    r2.bold = True
    r2.font.name = "Arial"
    r2.font.size = Pt(20)
    r2.font.color.rgb = DARK_TEXT

    p3 = doc.add_paragraph()
    p3.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r3 = p3.add_run("Fraud.ai — Real-Time Financial Fraud, APP Scam & Mule-Ring Detection Platform\nVersion: " + version)
    r3.font.name = "Arial"
    r3.font.size = Pt(11.5)
    r3.font.color.rgb = RGBColor(0x47, 0x55, 0x69)

    doc.add_paragraph()
    meta = [
        ("Project Code", "FYP-FRAUD-AI-2026"),
        ("Supervisor", "[Supervisor Name]"),
        ("Co-Supervisor", "N/A"),
        ("Project Team", "[Student Name – Student ID]"),
        ("Submission Date", "29 November 2026"),
    ]
    add_styled_table(doc, ["Field", "Details"], meta)

    # TOC field page
    doc.add_page_break()
    h = doc.add_heading("Table of Contents", level=1)
    p_toc = doc.add_paragraph()
    run = p_toc.add_run("Right-click and select 'Update Field' (or press Ctrl+A then F9 in Word) to refresh page numbers.")
    run.italic = True
    run.font.size = Pt(9)
    fld = OxmlElement("w:fldSimple")
    fld.set(qn("w:instr"), 'TOC \\o "1-3" \\h \\z \\u')
    p_toc._p.append(fld)
    doc.add_page_break()


def add_formatted_runs(p, text):
    # Handle **bold**, `code`, and markdown links [label](url) cleanly
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    tokens = re.split(r"(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)", text)
    for tok in tokens:
        if not tok:
            continue
        if tok.startswith("**") and tok.endswith("**"):
            r = p.add_run(tok[2:-2])
            r.bold = True
        elif tok.startswith("`") and tok.endswith("`"):
            r = p.add_run(tok[1:-1])
            r.font.name = "Consolas"
            r.font.size = Pt(9.5)
        elif tok.startswith("*") and tok.endswith("*"):
            r = p.add_run(tok[1:-1])
            r.italic = True
        else:
            p.add_run(tok)


def add_styled_table(doc, headers, rows):
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(table)

    hdr_cells = table.rows[0].cells
    for i, h in enumerate(headers):
        set_cell_shading(hdr_cells[i], "005A9C")
        p = hdr_cells[i].paragraphs[0]
        p.paragraph_format.space_after = Pt(2)
        r = p.add_run(h.strip())
        r.bold = True
        r.font.name = "Arial"
        r.font.size = Pt(9.5)
        r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    for r_idx, row_vals in enumerate(rows):
        cells = table.rows[r_idx + 1].cells
        bg = "F8FAFC" if r_idx % 2 == 1 else "FFFFFF"
        for c_idx in range(len(headers)):
            val = row_vals[c_idx] if c_idx < len(row_vals) else ""
            set_cell_shading(cells[c_idx], bg)
            p = cells[c_idx].paragraphs[0]
            p.paragraph_format.space_after = Pt(2)
            add_formatted_runs(p, val.strip())
            for r in p.runs:
                r.font.size = Pt(9)
    doc.add_paragraph()


def embed_figure(doc, fig_path, caption_text):
    p_img = doc.add_paragraph()
    p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_img.add_run().add_picture(fig_path, width=Inches(6.2))
    p_cap = doc.add_paragraph()
    p_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p_cap.add_run(caption_text)
    r.italic = True
    r.font.size = Pt(9.5)
    r.font.color.rgb = RGBColor(0x47, 0x55, 0x69)


def build_docx_from_md(md_path, out_docx_path, cover_title, figure_map):
    with open(md_path, "r", encoding="utf-8") as f:
        lines = f.read().splitlines()

    doc = Document()
    configure_styles(doc)
    add_cover_page(doc, cover_title, "1.3")

    # Skip top title/metadata table already rendered on cover page
    i = 0
    while i < len(lines) and not lines[i].startswith("## Document History") and not lines[i].startswith("## Document Information"):
        i += 1

    in_mermaid = False
    mermaid_idx = 0
    table_buf = []

    def flush_table():
        nonlocal table_buf
        if len(table_buf) >= 2:
            headers = [c.strip() for c in table_buf[0].strip("|").split("|")]
            data_rows = []
            for rline in table_buf[2:]:
                cols = [c.strip() for c in rline.strip("|").split("|")]
                data_rows.append(cols)
            add_styled_table(doc, headers, data_rows)
        table_buf = []

    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        if stripped.startswith("```mermaid"):
            flush_table()
            in_mermaid = True
            i += 1
            continue
        if in_mermaid:
            if stripped.startswith("```"):
                in_mermaid = False
                # Look ahead for italic caption line
                caption = f"Figure {mermaid_idx + 1}"
                if i + 1 < len(lines) and lines[i + 1].strip().startswith("*Figure"):
                    caption = lines[i + 1].strip().strip("*")
                    i += 1
                if mermaid_idx < len(figure_map):
                    embed_figure(doc, figure_map[mermaid_idx], caption)
                mermaid_idx += 1
            i += 1
            continue

        if stripped.startswith("|") and stripped.endswith("|"):
            table_buf.append(stripped)
            i += 1
            continue
        else:
            flush_table()

        if stripped == "---" or stripped == "":
            i += 1
            continue

        if stripped.startswith("#### "):
            doc.add_heading(stripped[5:].strip(), level=4)
        elif stripped.startswith("### "):
            doc.add_heading(stripped[4:].strip(), level=3)
        elif stripped.startswith("## "):
            doc.add_heading(stripped[3:].strip(), level=1)
        elif stripped.startswith("- "):
            p = doc.add_paragraph(style="List Bullet")
            add_formatted_runs(p, stripped[2:].strip())
        elif re.match(r"^\d+\.\s+", stripped):
            p = doc.add_paragraph(style="List Number")
            add_formatted_runs(p, re.sub(r"^\d+\.\s+", "", stripped))
        else:
            p = doc.add_paragraph()
            add_formatted_runs(p, stripped)

        i += 1

    flush_table()
    doc.save(out_docx_path)
    print(f"Saved Word document: {out_docx_path}")


if __name__ == "__main__":
    figs = render_all_figures()
    srs_figs = [figs["fig_context"], figs["fig_usecase"]]
    sds_figs = [
        figs["fig_sys_arch"],
        figs["fig_layered"],
        figs["fig_deploy"],
        figs["fig_er"],
        figs["fig_class"],
        figs["fig_dfd0"],
        figs["fig_dfd1"],
        figs["fig_sequence"],
        figs["fig_state"],
        figs["fig_nav"],
    ]
    build_docx_from_md(
        os.path.join(DOCS_DIR, "SRS_FAST_NUCES.md"),
        os.path.join(DOCS_DIR, "Fraud_ai_SRS_v1.3.docx"),
        "Software Requirements Specification",
        srs_figs,
    )
    build_docx_from_md(
        os.path.join(DOCS_DIR, "SDS_FAST_NUCES.md"),
        os.path.join(DOCS_DIR, "Fraud_ai_SDS_v1.3.docx"),
        "Software Design Specification",
        sds_figs,
    )
