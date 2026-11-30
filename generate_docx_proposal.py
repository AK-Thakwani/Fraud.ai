import os
import docx
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn, nsdecls

def create_proposal_docx(output_path):
    doc = docx.Document()

    # Define A4 Page Size and Margins (1 inch = 72pt = 1440 dxa)
    for section in doc.sections:
        section.page_width = Inches(8.27)
        section.page_height = Inches(11.69)
        section.top_margin = Inches(1.0)
        section.bottom_margin = Inches(1.0)
        section.left_margin = Inches(1.0)
        section.right_margin = Inches(1.0)

    # Base Normal Style Settings
    style_normal = doc.styles['Normal']
    style_normal.font.name = 'Times New Roman'
    style_normal.font.size = Pt(12)
    style_normal.font.color.rgb = RGBColor(0, 0, 0)
    style_normal.paragraph_format.line_spacing = 1.0
    style_normal.paragraph_format.space_after = Pt(6)

    def add_title_block():
        p_style = doc.add_paragraph()
        p_style.paragraph_format.space_after = Pt(2)
        r_style = p_style.add_run("Style Guidelines for Final Year Project Reports\n(Research and Development)")
        r_style.font.size = Pt(11)
        r_style.italic = True
        r_style.font.name = 'Times New Roman'

        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(12)
        p.paragraph_format.space_after = Pt(12)
        run = p.add_run("Fraud.ai: A Hybrid Ensemble, Graph-Aware, and LLM-Explainable Real-Time Fraud Detection Platform")
        run.bold = True
        run.font.size = Pt(18)
        run.font.name = 'Times New Roman'

        p_sub = doc.add_paragraph()
        p_sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_sub.paragraph_format.space_after = Pt(18)
        r_sub = p_sub.add_run("Final Year Project Proposal\nSession FALL 2026\n\nBS in Computer Science\n\nDepartment of Computer Science\nFAST School of Computing\nFAST National University, Karachi Campus\n1st September 2026")
        r_sub.font.size = Pt(12)
        r_sub.font.name = 'Times New Roman'

    def add_registration_section():
        p_reg_head = doc.add_paragraph()
        p_reg_head.paragraph_format.space_before = Pt(12)
        p_reg_head.paragraph_format.space_after = Pt(6)
        r_reg_head = p_reg_head.add_run("Project Registration")
        r_reg_head.bold = True
        r_reg_head.font.size = Pt(14)
        r_reg_head.font.name = 'Times New Roman'

        # Registration Details Table
        t_reg = doc.add_table(rows=6, cols=2)
        t_reg.alignment = WD_TABLE_ALIGNMENT.CENTER
        t_reg.style = 'Table Grid'
        
        reg_rows = [
            ("Project ID (for office use)", "[  Leave Blank  ]"),
            ("Type of Project", "[   ] Traditional            [   ] Industrial            [ X ] Continuing"),
            ("Nature of Project", "[   ] Development          [ X ] Research & Development          [   ] Research"),
            ("Sustainable Development Goals (SDGs)", "[   ] Good Health and Well-Being                  [   ] Quality Education\n[ X ] Industry, Innovation, and Infrastructure    [   ] Gender Equality\n[ X ] Decent Work and Economic Growth          [   ] Climate Action"),
            ("Area of Specialization", "[ X ] Artificial Intelligence (AI)         [ X ] Data Science and Analytics\n[ X ] Cybersecurity                          [   ] Internet of Things (IoT)\n[   ] Blockchain                                   [   ] Mobile App Development        [   ] Web Development\n[   ] Game Development                  [   ] Natural Language Processing (NLP)"),
            ("Declaration", "FYP group members have cleared all prerequisite courses for FYP-I as per their degree requirements.")
        ]

        for i, (label, val) in enumerate(reg_rows):
            cell_lbl = t_reg.rows[i].cells[0]
            cell_val = t_reg.rows[i].cells[1]
            cell_lbl.width = Inches(2.5)
            cell_val.width = Inches(3.77)
            cell_lbl.text = label
            cell_val.text = val
            cell_lbl.paragraphs[0].runs[0].bold = True
            cell_lbl.paragraphs[0].runs[0].font.name = 'Times New Roman'
            cell_lbl.paragraphs[0].runs[0].font.size = Pt(10)
            cell_val.paragraphs[0].runs[0].font.name = 'Times New Roman'
            cell_val.paragraphs[0].runs[0].font.size = Pt(10)

        p_space = doc.add_paragraph()
        p_space.paragraph_format.space_after = Pt(6)

        # Members Table
        p_mem = doc.add_paragraph()
        p_mem.paragraph_format.space_before = Pt(6)
        p_mem.paragraph_format.space_after = Pt(4)
        r_mem = p_mem.add_run("Project Group Members")
        r_mem.bold = True
        r_mem.font.size = Pt(12)
        r_mem.font.name = 'Times New Roman'

        t_mem = doc.add_table(rows=4, cols=7)
        t_mem.alignment = WD_TABLE_ALIGNMENT.CENTER
        t_mem.style = 'Table Grid'
        
        m_headers = ["Sr. #", "Reg. #", "Student Name", "CGPA", "Email ID", "Phone #", "Signature"]
        for j, h in enumerate(m_headers):
            cell = t_mem.rows[0].cells[j]
            cell.text = h
            cell.paragraphs[0].runs[0].bold = True
            cell.paragraphs[0].runs[0].font.name = 'Times New Roman'
            cell.paragraphs[0].runs[0].font.size = Pt(9)

        members_data = [
            ("(i) Group Leader", "22K-4559", "Akshay Kumar", "3.xx", "k224559@nu.edu.pk", "03xx-xxxxxxx", ""),
            ("(ii)", "[ 22K-xxxx ]", "[ Member 2 Name ]", "3.xx", "k22xxxx@nu.edu.pk", "03xx-xxxxxxx", ""),
            ("(iii)", "[ 22K-xxxx ]", "[ Member 3 Name ]", "3.xx", "k22xxxx@nu.edu.pk", "03xx-xxxxxxx", "")
        ]

        for i, row_data in enumerate(members_data):
            row_cells = t_mem.rows[i+1].cells
            for j, val in enumerate(row_data):
                row_cells[j].text = val
                row_cells[j].paragraphs[0].runs[0].font.name = 'Times New Roman'
                row_cells[j].paragraphs[0].runs[0].font.size = Pt(9)

        p_end_space = doc.add_paragraph()
        p_end_space.paragraph_format.space_after = Pt(12)

    def add_heading_1(text):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(14)
        p.paragraph_format.space_after = Pt(6)
        p.paragraph_format.keep_with_next = True
        run = p.add_run(text)
        run.bold = True
        run.font.size = Pt(16)
        run.font.name = 'Times New Roman'
        return p

    def add_heading_2(text):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(10)
        p.paragraph_format.space_after = Pt(4)
        p.paragraph_format.keep_with_next = True
        run = p.add_run(text)
        run.bold = True
        run.font.size = Pt(13)
        run.font.name = 'Times New Roman'
        return p

    def add_heading_3(text):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(8)
        p.paragraph_format.space_after = Pt(2)
        p.paragraph_format.keep_with_next = True
        run = p.add_run(text)
        run.italic = True
        run.font.size = Pt(12)
        run.font.name = 'Times New Roman'
        return p

    def add_p(text):
        p = doc.add_paragraph()
        p.paragraph_format.line_spacing = 1.0
        p.paragraph_format.space_after = Pt(6)
        run = p.add_run(text)
        run.font.size = Pt(12)
        run.font.name = 'Times New Roman'
        return p

    def add_bullet(text):
        p = doc.add_paragraph(style='List Bullet')
        p.paragraph_format.line_spacing = 1.0
        p.paragraph_format.space_after = Pt(3)
        run = p.add_run(text)
        run.font.size = Pt(12)
        run.font.name = 'Times New Roman'
        return p

    # Build Document Content
    add_title_block()
    add_registration_section()

    # 1. Project Abstract
    add_heading_1("1. Project Abstract (mandatory)")
    add_p("This project answers a focused research question: under a zero-leakage, point-in-time evaluation protocol, how much fraud-detection value does lightweight entity-linkage analysis add to a cost-tuned gradient-boosted classifier, and can a constrained large language model (LLM) produce explanations consistent with the model's own attributions?")
    add_p("The design keeps the decision path separate from the explanation path. A synchronous core built on XGBoost and Isolation Forest scores each transaction and produces a decision. Entity-linkage (graph) features are constructed point-in-time, using only history that ends before the scored transaction. Explanations are generated asynchronously, after the decision, for analyst review: the LLM drafts a narrative from the model's SHAP attributions, is constrained to that evidence, and never authorizes or blocks a transaction. Because scoring and explanation are decoupled, LLM latency or downtime cannot delay a fraud decision.")
    add_p("FYP-I establishes the evaluation protocol and re-derives every result under it. Data is split chronologically (70/15/15 train/validation/test); scalers, blend weights, and thresholds are fit on the training and validation sets only; drift is tracked with the Population Stability Index (PSI) and Kolmogorov-Smirnov (KS) tests. Blend weights and the graph signal are selected on the validation set, and their contribution is isolated by ablation rather than fixed in advance. The flagging threshold minimizes an explicit cost function that trades missed fraud against false declines, instead of a fixed false-positive target.")
    add_p("Preliminary figures from the existing prototype, at the default 0.50 threshold, are 90.92% AUC with 71.43% recall and a 1.16% false-positive rate on the ULB credit-card benchmark, and 79.79% AUC with 64.3% recall and a 20.75% false-positive rate on the IEEE-CIS benchmark. These numbers will be re-produced under the formal protocol with a cost-optimal threshold during FYP-I; the IEEE-CIS figures are not yet tuned.")
    add_p("FYP-I delivers the evaluation protocol, dataset-scope analysis, cost-sensitive calibration, ablation results, and system architecture. FYP-II implements the integrated pipeline, the constrained explanation service, and an ISO 20022 payment adapter. A mobile client is a stretch goal attempted only if time permits.")

    # 2. Introduction
    add_heading_1("2. Introduction (mandatory)")
    add_p("Digital payment networks process billions of transactions daily. The expansion of real-time payment rails (such as FedNow in the United States, Faster Payments in the United Kingdom, and UPI in India) has changed how financial institutions manage risk. Because real-time transactions settle within seconds and cannot be reversed, manual review queues are no longer practical. Financial institutions face two distinct pressures: authorized push payment (APP) scams and identity theft cause heavy monetary losses, while false declines cost businesses billions annually in lost revenue and customer churn.")

    add_heading_2("2.1 Research Domain")
    add_p("This project covers applied machine learning, graph analytics, and explainable AI (XAI) for financial crime prevention.")

    add_heading_2("2.2 Domain Importance")
    add_p("Modern fraud schemes rarely look suspicious one transaction at a time. Fraud rings distribute small, sub-threshold transfers across networks of accounts, while social engineering scams trick legitimate account owners into approving transfers themselves. Catching these patterns requires analyzing relationships between accounts and devices without delaying valid payments.")

    add_heading_2("2.3 Current State of Technology")
    add_p("Existing security systems generally rely on single-method detection:")
    add_bullet("Tree-based ensembles (e.g., XGBoost): Perform well on tabular transaction data but miss multi-account fraud rings because they evaluate each row independently [3, 6, 12].")
    add_bullet("Graph Neural Networks (GNNs): Identify network clusters and mule rings, but are usually evaluated in offline batch jobs due to query latency [6, 12].")
    add_bullet("Explainable AI (XAI): Tools like SHAP produce feature-importance matrices [5, 11]. While mathematically sound, these matrices remain difficult for non-technical risk analysts to interpret quickly during an investigation.")
    add_bullet("LLM-assisted analysis: Recent papers examine language models for fraud reporting [4], but single-provider deployments risk service interruptions when API rate limits are hit.")

    add_heading_2("2.4 Computational Relevance")
    add_p("Addressing these gaps requires testing a narrow, measurable claim: that a cost-tuned tree ensemble plus lightweight point-in-time entity linkage catches more mule-style fraud than the ensemble alone, and that a constrained LLM can turn the model's own attributions into readable explanations without ever influencing the decision. We evaluate this claim under a zero-leakage protocol that keeps the decision path separate from the explanation path (Sections 5 and 6).")
    add_p("Recent surveys also cover ML-based fraud detection architectures for high-throughput streaming environments [10].")

    # 3. Problem Statement
    add_heading_1("3. Problem Statement")
    add_p("The scale of the problem is documented by public data. Organizations worldwide lose an estimated 5% of annual revenue to fraud [17]. Reported consumer losses keep rising: consumers in one major market alone reported $12.5 billion in losses in 2024, up 25% from the previous year [15]. Where machine learning is used to assess creditworthiness or transaction risk, regulators are tightening expectations; the European Union's Artificial Intelligence Act, for example, treats high-risk automated decision systems as needing human oversight and documentation of how decisions are explained [16]. The design in this proposal anticipates such expectations; it makes no claim of legal or regulatory compliance.")
    add_p("Beyond scale, published fraud detection literature has three main technical limitations:")
    add_bullet("1. Trade-offs in detection capabilities: Existing platforms typically choose between fast tabular classification, relational network analysis, or natural language reporting. Few systems integrate all three into a single real-time pipeline.")
    add_bullet("2. Methodological data leakage: Published benchmarks frequently fit feature scalers, SHAP selectors, or synthetic oversamplers (such as SMOTE) on entire datasets before splitting into train and test sets. This leaks future test-set distribution statistics into the training phase, pushing accuracy and recall figures above what production conditions would yield [1, 2].")
    add_bullet("3. Single-provider LLM vulnerability: Relying on a single cloud LLM provider creates an operational bottleneck. If the provider experiences downtime or rate limits, the explanation layer fails completely.")
    add_p("The research question for FYP-I is therefore narrow and measurable: under a zero-leakage, point-in-time protocol, (1) how much detection value do entity-linkage features add over a cost-tuned classifier, and (2) can a constrained LLM produce explanations whose named risk factors match the model's SHAP attributions closely enough for analyst review? This proposal claims an honest, reproducible measurement of these two contributions, not a production-ready anti-fraud platform.")

    # 4. Motivation
    add_heading_1("4. Motivation (mandatory)")
    add_p("This project addresses specific technical and operational requirements in financial risk management:")
    add_bullet("Trade false declines against missed fraud explicitly: choose the flagging threshold to minimize a stated cost function (the cost of a false decline versus the cost of a missed fraud), rather than targeting a fixed false-positive rate.")
    add_bullet("Expose relational fraud without leaking the future: compute shared-IP and shared-device features point-in-time, so a transaction is scored only on information known before it happened.")
    add_bullet("Improve analyst efficiency with faithful explanations: the LLM drafts narratives strictly from SHAP attributions, and its output is checked against them.")
    add_bullet("Keep the decision path dependable: the decision path never calls the LLM; explanations are generated after the decision and can fail over or be skipped without affecting fraud scoring.")
    add_bullet("Measure each component's real contribution: ablation experiments isolate the effect of the Isolation Forest signal and the graph features instead of trusting hand-set weights.")

    add_heading_2("a. Aims and Objectives")
    add_heading_3("FYP-I Objectives (Research, Specification, and Proof-of-Concept):")
    add_bullet("Complete a literature review covering gradient boosting, graph-based fraud detection, and LLM explainability in financial applications.")
    add_bullet("Define a zero-leakage evaluation protocol using chronological train-validation-test splitting, train-only feature scaling, point-in-time graph features, and Population Stability Index (PSI) drift tracking.")
    add_bullet("Train and evaluate the core XGBoost + Isolation Forest classification model on both the ULB European Credit Card dataset and the IEEE-CIS E-Commerce dataset, with the validity limits of each dataset stated (Section 5.1).")
    add_bullet("Select the blend weights and graph-signal weight on the validation set and measure their marginal contribution with ablation experiments.")
    add_bullet("Implement cost-sensitive threshold calibration on the validation set with a stated cost ratio.")
    add_bullet("Design the system architecture, separating the synchronous decision path from the asynchronous explanation path.")

    add_heading_3("FYP-II Objectives (Full Implementation and Benchmarking):")
    add_bullet("Build the Node.js/Express backend, Python/Flask ML service, and PostgreSQL database.")
    add_bullet("Implement the entity-linkage (graph) module with point-in-time feature construction and the synthetic-ring validation test.")
    add_bullet("Implement the constrained LLM explanation service with prompt sanitization, output validation, and SHAP cross-checking on the post-decision path.")
    add_bullet("Integrate an ISO 20022 XML payment message adapter (pacs.008) and a draft-mode Suspicious Activity Report (SAR) generator, treated as a human-reviewed drafting aid with no compliance claim.")
    add_bullet("Measure decision-path latency independently of the explanation path, and complete the ablation study across all components.")

    add_heading_2("b. Scope of the Project")
    add_p("In Scope for FYP-I: Literature analysis, evaluation-protocol design (including point-in-time graph features), zero-leakage model training, dual-dataset benchmarking with per-dataset validity limits, cost-sensitive threshold calibration, ablation experiments, and system architecture design.")
    add_p("In Scope for FYP-II: Code implementation of backend services, ML microservices, the point-in-time graph module, the constrained LLM explanation pipeline, ISO 20022 message parsing, draft SAR generation, and the web dashboard. A read-only mobile client is a stretch goal attempted only if time permits.")
    add_p("Out of Scope: Direct connection to live banking production switches, handling real-world customer PII, fully automated filing of regulatory SARs without human compliance review, and any claim of regulatory or legal compliance. Regulations require human compliance officer review before formal SAR submission. All training and evaluation in this project uses public datasets.")

    # 5. Proposed Methodology
    add_heading_1("5. Proposed Methodology")
    add_p("This is a continuing project. A prior prototype, built outside this FYP by the group members, already exposes basic transaction and balance endpoints. That prototype contributed no formal evaluation or research work. FYP-I contributes the evaluation protocol, the dual-dataset benchmark, and the architecture specification on top of that base; FYP-II contributes the new modules (graph linkage, three-tier LLM failover, ISO 20022 adapter, SAR drafting) and their integration. No existing code is counted as FYP-I output.")
    add_p("Our methodology focuses on data integrity, reproducibility, and a clean separation between the two runtime paths. Fig. 1 shows the synchronous decision path and the asynchronous explanation path.")

    add_p("[Fig. 1. Two-path processing workflow. Synchronous (decision) path: Raw Transaction / ISO 20022 Message -> Feature Engineering (including Point-in-Time Graph Features) -> Dual ML Scoring (XGBoost + Isolation Forest) -> Cost-Tuned Decision. Asynchronous (post-decision) path: SHAP Attributions -> Constrained LLM Explanation -> Analyst Review / SAR Draft.]")

    add_heading_2("5.1 Dataset & Benchmark Strategy")
    add_p("To evaluate model generalizability across different payment channels, we benchmarked the pipeline on two reference datasets:")

    add_heading_3("IEEE-CIS Fraud Detection Dataset (E-Commerce Benchmark):")
    add_p("Provided by Vesta Corporation and the IEEE Computational Intelligence Society, this dataset contains 590,540 real-world e-commerce transactions with 20,663 confirmed fraud cases (a 3.50% fraud rate). It includes device metadata (OS, browser type, device ID), card categories (card1-card6), address matches (addr1), and email domain attributes (P_emaildomain). These fields support identity risk and graph linkage analysis [14]. The identity telemetry table only partially overlaps the transaction table, which limits the usable linkage features and contributes to the lower recall and higher false-positive rate reported in the abstract. FYP-II will recover this gap with additional feature engineering and threshold tuning.")

    add_heading_3("ULB European Credit Card Fraud Detection Dataset (Anomaly Benchmark):")
    add_p("Collected by the Université Libre de Bruxelles and Worldline, this dataset contains 284,807 transactions recorded over two days in September 2013, with 492 fraud cases (0.172% fraud prevalence). Features consist of 28 anonymized PCA components (V1-V28), transaction Amount, and elapsed Time. This dataset served as our baseline for testing rare-event classification and zero-leakage data handling [1, 2].")
    add_p("Dataset validity limits: The ULB set can validate binary scoring behavior only (rare-event classification, probability calibration, cost-sensitive thresholding, and zero-leakage handling). It has no identity or device fields, so entity-linkage features cannot be measured on it and no graph-related claim uses this dataset. The IEEE-CIS set can validate identity and device linkage features, but its identity telemetry covers only part of the transactions, so the linkage measurement is limited to the overlapping rows. Neither dataset contains explicitly labeled mule rings; the graph module's ring-detection behavior is therefore validated by a synthetic-ring injection test and by ablation (Section 5.4), and no ring-recall figure is claimed on real data. Earlier explorations of biometric features [8, 9] were dropped from scope because neither benchmark carries the keystroke or behavioral-sensor data those methods require.")

    add_heading_2("5.2 Zero-Data-Leakage Protocol")
    add_p("To prevent data contamination:")
    add_bullet("The dataset is split chronologically into training (approximately 70%), validation (15%), and test (15%) sets based on timestamp order. No modeling decision is made on the test set; the test set is evaluated once, at the end.")
    add_bullet("StandardScaler parameters (mean mu and standard deviation sigma) are calculated from the training set (X_train) only. Validation and test samples are processed in transform-only mode.")
    add_bullet("Point-in-time feature construction: every feature, including the graph features (device and account degree, shared-IP counts), is computed from transaction history with timestamps strictly before the scored transaction. No current or future row is used, so the graph features cannot leak the outcome they are meant to predict.")
    add_bullet("Cost-sensitive thresholding: the flagging threshold is chosen to minimize an explicit cost function Cost = c_FN * (missed fraud) + c_FP * (false declines), evaluated on the validation set, with a default cost ratio of 5:1 and a sensitivity check at 10:1 and 2:1. Reported precision, recall, and false-positive figures are the values at the cost-optimal threshold, not at a fixed 0.50.")
    add_bullet("Population Stability Index (PSI) and Kolmogorov-Smirnov (KS) tests monitor distributional shift across time splits.")

    add_heading_2("5.3 Dual ML Classification Layer")
    add_p("The classification layer combines supervised and unsupervised models:")
    add_bullet("XGBoost Classifier: Uses scale_pos_weight set to the negative-to-positive class ratio so the model does not default to the majority class on imbalanced data.")
    add_bullet("Isolation Forest: Evaluates anomaly depth across feature distributions to identify unusual patterns missed by supervised rules. Its decision_function output (positive for inliers, negative for outliers) is mapped into [0, 1] via S = clip((0.15 - d) / 0.30, 0, 1) so it shares a scale with the XGBoost probability before blending.")
    add_bullet("Combined Score Calculation: Risk Score = w * P_XGBoost + (1 - w) * S_IsoForest. The weight w is not fixed in advance; it is selected on the validation set by grid search over w in {0.0, 0.1, ..., 1.0} at the cost-optimal threshold. The marginal contribution of the Isolation Forest signal is reported as an ablation: detection rate without S versus with S, at the same cost.")

    add_heading_2("5.4 Point-in-Time Graph (Entity Linkage) Module")
    add_p("This module tests the marginal value of entity linkage. For each transaction it computes, from history ending before the transaction, the account degree (how many distinct accounts share its device fingerprint or IP within a rolling 7-day window) and passes these counts to the classifier as features; the learned weight of those features replaces any fixed risk bump. The module is validated in two ways: ablation on the IEEE-CIS dataset with and without the linkage features, and a synthetic-ring injection test in which generated graphs with planted mule rings are scored for ring-level recall. It is a lightweight linkage check, not a trained graph neural network; GNNs appear in this proposal only as background technology [6, 12].")

    add_heading_2("5.5 Constrained LLM Explanation Service (Post-Decision)")
    add_p("The LLM is an explanation assistant, never a decision-maker. It runs on the asynchronous path after a decision has been made, cannot authorize, block, or modify a transaction, has no tool or write access, and its output is a draft for human analysts. Because the decision path never calls the LLM, explanation latency or an external outage cannot delay a fraud decision; the three tiers below only affect when a readable draft is ready.")
    add_bullet("Tier 1 (Primary): NVIDIA NIM hosted Llama-3.1-8B.")
    add_bullet("Tier 2 (Failover 1): Hugging Face Inference API running Llama-3-8B.")
    add_bullet("Tier 3 (Failover 2 / Local): Local Ollama small language model running Llama-3.2-3B.")
    add_p("Prompt-injection defenses: all user-submitted text fields (transaction memos, message strings) are wrapped in structural boundaries ([USER_INPUT_START] ... [USER_INPUT_END]), truncated to a length cap, and the LLM is not given the full transaction dataset. An output validator rejects generated text that contradicts the risk score direction or repeats user-controlled tokens verbatim; such output is marked 'needs review' instead of being shown as final.")
    add_p("Faithfulness check: the narrative is generated from the model's SHAP attributions and cross-checked against them; if the text names a risk factor with negligible SHAP value, it is flagged for review. Explanations never state a conclusion about the transaction decision, carry an uncertainty note when the risk score is close to the threshold (Section 5.8), and any SAR text built from them is a human-reviewed drafting aid. This proposal makes no claim that the output satisfies regulatory filing requirements.")

    add_heading_2("5.6 Privacy & Data Handling")
    add_p("FYP-I and FYP-II use public and synthetic data only; no real customer PII is collected, stored, or transmitted (see Scope). Where the architecture would handle personal data in a future production deployment, the design follows least-privilege access, encryption in transit and at rest, retention limits, and audit logging. Prompt inputs are sanitized before any LLM transmission (Section 5.5), and raw user text is not retained in the prompt cache.")
    add_heading_2("5.7 Adversarial Security")
    add_p("Two adversarial surfaces are addressed. Prompt injection: user-controlled fields are structurally separated, truncated, and post-validated, and the LLM has no tool access (Section 5.5). Model evasion: because the classifiers are benchmarked on public data, FYP-I makes no robustness claim against adaptive adversaries; FYP-II measures how much the risk score changes under small feature perturbations and documents this as a stated limitation rather than a solved property.")
    add_heading_2("5.8 Fairness, Uncertainty & Calibration")
    add_p("Fairness: neither benchmark exposes reliable demographic labels, so the project does not claim group-level fairness; where the data permits, group-wise false-positive rates at the cost-optimal threshold will be reported as a limitation. Uncertainty: the classifier output is a calibrated probability (isotonic regression), and the threshold is set by the cost function of Section 5.2. Explanations carry an explicit note when the risk score is near the threshold, where model confidence is lowest.")
    add_heading_2("5.9 Reproducibility")
    add_p("Every number in this proposal is reproducible from the public datasets of Section 5.1, a fixed random seed, versioned code in the project repository, and the single train-only pipeline. The repository records model checkpoints, scaler parameters, the chosen blend weights, and the cost-optimal thresholds. No external service is required to reproduce the benchmark figures, because the decision path does not call the LLM.")

    # 6. System Architecture
    add_heading_1("6. System Architecture")
    add_p("The proposed system will follow a multi-tier microservices architecture. The major layers and components include:")
    add_bullet("Presentation Layer (User Interface): React with Tailwind CSS for the analyst web dashboard. A read-only mobile client is a stretch goal, not part of the core architecture.")
    add_bullet("Application Layer (Business Logic): Node.js and Express backend handling authentication (JWT, Google OAuth 2.0), security headers (Helmet), rate limiting, and ISO 20022 message parsing.")
    add_bullet("ML & Application Layer (Machine Learning): Python Flask microservice hosting XGBoost, Isolation Forest, and scaler binaries. The decision path within this service never calls the LLM; the constrained LLM explanation service (Section 5.5) is reached only on the asynchronous path.")
    add_bullet("Data Layer (Database & Caching): PostgreSQL for persistent transaction and user records; Redis for merchant trust indexes and task queuing.")
    add_p("The workflow has two paths. Synchronous (decision): User / ISO 20022 Input -> Express API -> Feature Engineering (including point-in-time graph features) -> Flask ML Scoring -> Decision -> PostgreSQL -> Web Dashboard. Asynchronous (post-decision): SHAP Attributions -> Constrained LLM Explanation Service -> Analyst Review / Draft SAR. Redis is used only as an optional task queue for the asynchronous path in FYP-II, if time permits.")

    # 7. Individual Tasks
    add_heading_1("7. Individual Tasks (mandatory if group project)")
    add_p("Table I outlines the individual task breakdown and timeline for FYP-I.")

    add_p("TABLE I. INDIVIDUAL TASK ALLOCATION (FYP-I)")
    t1 = doc.add_table(rows=1, cols=3)
    t1.alignment = WD_TABLE_ALIGNMENT.CENTER
    t1.style = 'Table Grid'
    hdr = t1.rows[0].cells
    hdr[0].text = "Team Member Activity"
    hdr[1].text = "Assigned Member"
    hdr[2].text = "Tentative Date / Duration"
    for cell in hdr:
        cell.paragraphs[0].runs[0].bold = True
        cell.paragraphs[0].runs[0].font.name = 'Times New Roman'

    tasks_data = [
        ("Literature review (ensembles, graph-based detection, LLM XAI)", "All Members", "Weeks 1–3"),
        ("Zero-leakage protocol & point-in-time feature design", "Akshay Kumar (Group Leader)", "Weeks 2–4"),
        ("Core ML re-benchmark under formal zero-leakage protocol", "Akshay Kumar (Group Leader)", "Weeks 4–8"),
        ("Cost-sensitive calibration & ablation experiments", "Akshay Kumar (Group Leader)", "Weeks 8–11"),
        ("Graph module design & synthetic-ring injection test", "[ Group Member 2 ]", "Weeks 5–9"),
        ("Constrained LLM explanation & SAR draft design", "[ Group Member 3 ]", "Weeks 6–10"),
        ("System architecture & API specification document", "All Members", "Weeks 9–12"),
        ("Proposal write-up & FYP-I report preparation", "All Members", "Weeks 12–14")
    ]

    for td, am, dur in tasks_data:
        row = t1.add_row().cells
        row[0].text = td
        row[1].text = am
        row[2].text = dur
        for cell in row:
            cell.paragraphs[0].runs[0].font.name = 'Times New Roman'

    add_p("")

    # 8. Gantt Chart
    add_heading_1("8. Gantt Chart (Mandatory)")
    add_p("Table II shows the project schedule and activity timeline across the 14-week semester.")

    add_p("TABLE II. FYP-I ACTIVITY SCHEDULE (GANTT CHART)")
    t2 = doc.add_table(rows=1, cols=8)
    t2.alignment = WD_TABLE_ALIGNMENT.CENTER
    t2.style = 'Table Grid'
    hdr2 = t2.rows[0].cells
    headers2 = ["Task", "W1-2", "W3-4", "W5-6", "W7-8", "W9-10", "W11-12", "W13-14"]
    for i, h in enumerate(headers2):
        hdr2[i].text = h
        hdr2[i].paragraphs[0].runs[0].bold = True
        hdr2[i].paragraphs[0].runs[0].font.name = 'Times New Roman'

    gantt_data = [
        ("Literature Review", "X", "X", "", "", "", "", ""),
        ("Zero-Leakage Protocol & Point-in-Time Design", "", "X", "X", "", "", "", ""),
        ("Core Ensembles Re-Benchmark (formal protocol)", "", "", "X", "X", "", "", ""),
        ("Graph Linkage Design & Synthetic-Ring Test", "", "", "X", "X", "X", "", ""),
        ("Cost Calibration & Ablation Experiments", "", "", "", "X", "X", "X", ""),
        ("LLM Explanation Service Design", "", "", "", "X", "X", "", ""),
        ("Architecture & System Spec", "", "", "", "", "X", "X", ""),
        ("Report & Proposal Finalization", "", "", "", "", "", "X", "X")
    ]

    for row_info in gantt_data:
        row = t2.add_row().cells
        for idx, val in enumerate(row_info):
            row[idx].text = val
            row[idx].paragraphs[0].runs[0].font.name = 'Times New Roman'

    add_p("")

    # 9. Tools and Technologies
    add_heading_1("9. Tools and Technologies")
    add_bullet("Machine Learning & Data Science: Python 3.12/3.14, XGBoost, Scikit-learn, Pandas, NumPy, SciPy.")
    add_bullet("Language Models & Frameworks: NVIDIA NIM API, Hugging Face Inference API, Ollama (Llama-3.2-3B), Axios Circuit Breaker.")
    add_bullet("Backend Infrastructure: Node.js, Express.js, PostgreSQL, xml2js. (Redis only as an optional task queue for the asynchronous path, if time permits.)")
    add_bullet("Frontend: React 19, Tailwind CSS for the web dashboard. (React Native / Expo only if the mobile stretch goal is attempted.)")
    add_bullet("Testing & Tooling: Jest, Pytest, Git, GitHub.")

    # 10. Expected Deliverables
    add_heading_1("10. Expected Deliverables")
    add_heading_2("10.1 FYP-I Deliverables")
    add_bullet("1. A literature review analyzing tree ensembles, graph-based fraud detection, and LLM explainability.")
    add_bullet("2. A zero-leakage evaluation protocol definition (chronological 70/15/15 split, train-only scaling, point-in-time graph features, PSI/KS drift tracking, cost-sensitive thresholding).")
    add_bullet("3. A dual-dataset benchmark with per-dataset validity limits: ULB (90.92% AUC, 71.43% recall, 1.16% FPR at the default threshold) and IEEE-CIS (79.79% AUC, 64.3% recall, 20.75% FPR at the default threshold), re-derived under the formal protocol with a cost-optimal threshold.")
    add_bullet("4. Cost-sensitive calibration and ablation results isolating the value of the Isolation Forest signal and the point-in-time graph features.")
    add_bullet("5. System architecture and API specifications separating the decision path from the explanation path.")

    add_heading_2("10.2 FYP-II Deliverables")
    add_bullet("1. Full codebase: backend, ML microservice, point-in-time graph module, constrained LLM explanation service, and web dashboard.")
    add_bullet("2. ISO 20022 (pacs.008) message parser [7] and draft Suspicious Activity Report (SAR) generator, treated as a human-reviewed drafting aid with no compliance claim.")
    add_bullet("3. Final benchmark report with cost-optimal thresholds, ablation study, decision-path latency measurement, and the privacy, adversarial-security, fairness, uncertainty, and reproducibility analyses of Sections 5.6-5.9.")

    # 11. References
    add_heading_1("11. References (if needed)")
    refs = [
        "[1] S. Kabane, \"Impact of Sampling Techniques and Data Leakage on XGBoost Performance in Credit Card Fraud Detection,\" arXiv:2412.07437, 2024.",
        "[2] N. Zuberi, M. M. Rahman, S. U. Rashid, M. N. Ahsan, M. S. Rahman, and M. H. O. Mollah, \"A robust machine learning framework for detecting temporal drift in financial fraud prevention,\" Scientific Reports, vol. 16, Art. no. 27776, 2026, doi: 10.1038/s41598-026-58285-5.",
        "[3] \"Graph-Based Neural Networks for Detecting Fraud Rings in Financial Transaction Networks,\" ResearchGate, 2025.",
        "[4] \"Enhancing Card Fraud Detection Using Large Language Model (LLM),\" ResearchGate, 2025.",
        "[5] S. Kamal and Z. U. Rehman, \"Interpretable Ensemble Learning Models for Credit Card Fraud Detection,\" Applied Sciences, vol. 15, no. 22, art. 12073, 2025.",
        "[6] A. Gancz, A. Troyanovsky, J. Salcedo, B. Blanchard, P. Chang, G. Kolovos, S. Vaidya, Md Naim, and Z. Jacobson, \"GNNs: Modernizing fraud prevention in financial services,\" Thoughtworks Insights (with AWS and NVIDIA), 2026.",
        "[7] Federal Reserve Financial Services, \"Using the ISO 20022 Standard to Help Fraud Mitigation,\" Fed360, 2026.",
        "[8] N. Nnamoko, J. Barrowclough, M. Liptrott, and I. Korkontzelos, \"A behaviour biometrics dataset for user identification and authentication,\" Data in Brief, 2022. doi: 10.1016/j.dib.2022.108728.",
        "[9] \"Outlier detection for keystroke biometric user authentication,\" PMC11232596, National Library of Medicine, 2024.",
        "[10] \"Big Data-Driven Fraud Detection Using Machine Learning and Real-Time Stream Processing,\" arXiv:2506.02008, 2025.",
        "[11] S. M. Lundberg, G. Erion, H. Chen, A. DeGrave, J. M. Prutkin, B. Nair, R. Katz, J. Himmelfarb, N. Bansal, and S.-I. Lee, \"From local explanations to global understanding with explainable AI for trees,\" Nature Machine Intelligence, vol. 2, no. 1, pp. 56–67, 2020.",
        "[12] Z. Liu, C. Chen, X. Yang, J. Zhou, X. Li, and L. Song, \"Heterogeneous graph neural networks for malicious account detection,\" in Proc. 27th ACM Int. Conf. on Information and Knowledge Management (CIKM), 2018, pp. 2077–2085.",
        "[13] L. Grinsztajn, E. Oyallon, and G. Varoquaux, \"Why do tree-based models still outperform deep learning on tabular data?,\" in Advances in Neural Information Processing Systems (NeurIPS), vol. 35, 2022, pp. 507–520.",
        "[14] IEEE Computational Intelligence Society and Vesta Corporation, \"IEEE-CIS Fraud Detection,\" Kaggle, 2019.",
        "[15] U.S. Federal Trade Commission, \"New FTC Data Show a Big Jump in Reported Losses to Fraud to $12.5 Billion in 2024,\" Press Release, Mar. 2025. [Online]. Available: https://www.ftc.gov/news-events/news/press-releases/2025/03/new-ftc-data-show-big-jump-reported-losses-fraud-125-billion-2024",
        "[16] European Parliament and Council of the European Union, \"Regulation (EU) 2024/1689 on harmonised rules on artificial intelligence (Artificial Intelligence Act),\" Official Journal of the European Union, L 2024/1689, 12 Jul. 2024. [Online]. Available: https://eur-lex.europa.eu/eli/reg/2024/1689/oj",
        "[17] Association of Certified Fraud Examiners, \"Occupational Fraud 2026: A Report to the Nations,\" Austin, TX, USA, 2026."
    ]

    for r in refs:
        add_p(r)

    doc.save(output_path)
    print(f"✅ Microsoft Word Proposal Document created successfully: {output_path}")

if __name__ == "__main__":
    output_docx = "E:/Fraud.ai/Fraud_ai_FYP_I_Proposal_Final.docx"
    create_proposal_docx(output_docx)
