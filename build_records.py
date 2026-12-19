"""Build structured medical record files, blood test CSV, and portable HTML dashboard from YourHealthNS exports."""

from __future__ import annotations

import argparse
import csv
import json
import re
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

HALIFAX_TZ = ZoneInfo("America/Halifax")
REPO_DIR = Path(__file__).resolve().parent

SKIP_PANELS = {
    "Cancel Information Test Result",
    "Ro Cancel Info Test Result",
    "Patient Fasting? Test Result",
    "Lipid Comment: Test Result",
    "Lipid Interpretation Test Result",
    "Ana Comment Test Result",
    "Urinalysis (Cplt) Test Result",
}

SKIP_TESTS = {
    "Cancel Info",
    "RO Cancel Info",
    "Patient Fasting?",
    "Hours Fasting:",
    "Lipids Comment",
    "Lipid Comment",
    "ANA Comment",
}


def format_local_dt(iso_str: str | None) -> tuple[str, str]:
    """Return (YYYY-MM-DD, YYYY-MM-DD HH:MM TZ) in America/Halifax."""
    if not iso_str:
        return ("", "")
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        local_dt = dt.astimezone(HALIFAX_TZ)
        return (local_dt.strftime("%Y-%m-%d"), local_dt.strftime("%Y-%m-%d %H:%M %Z"))
    except ValueError:
        return (iso_str[:10], iso_str)


def canonicalize_test(panel: str, test_name: str, unit: str) -> str:
    """Map varying lab system test names to a single canonical name for plotting."""
    t = " ".join(test_name.strip().split())
    u = unit.strip()

    # Differential counts: distinguish % vs absolute count by unit
    if t in {"Neut", "Neutrophil % Automated", "Neutrophil Absolute Count"}:
        return "Neutrophils (%)" if "%" in u else "Neutrophils (Absolute)"
    if t in {"Lymph", "Lymphocyte % Automated", "Lymphocyte Absolute Count"}:
        return "Lymphocytes (%)" if "%" in u else "Lymphocytes (Absolute)"
    if t in {"Mono", "Monocyte % Automated", "Monocyte Absolute Count"}:
        return "Monocytes (%)" if "%" in u else "Monocytes (Absolute)"
    if t in {"Eos", "Esosinophil % Automated", "Eosinophil Absolute Count"}:
        return "Eosinophils (%)" if "%" in u else "Eosinophils (Absolute)"
    if t in {"Baso", "Basophil % Automated", "Basophil Absolute Count"}:
        return "Basophils (%)" if "%" in u else "Basophils (Absolute)"
    if t in {"Immature Grans", "Imm Granulocyte % Automated", "Imm Granulocyte Absolute Count"}:
        return "Immature Granulocytes (%)" if "%" in u else "Immature Granulocytes (Absolute)"
    if t in {"NRBC/100 WBC's", "Nucleated RBC % Automated"}:
        return "Nucleated RBC (%)"
    if t == "Nucleated RBC Absolute Count":
        return "Nucleated RBC (Absolute)"

    mapping = {
        "ALT": "Alanine Aminotransferase (ALT)",
        "Alanine Aminotransferase": "Alanine Aminotransferase (ALT)",
        "AST": "Aspartate Aminotransferase (AST)",
        "Aspartate Aminotransferase": "Aspartate Aminotransferase (AST)",
        "Albumin": "Albumin",
        "Albumin Level": "Albumin",
        "Calcium": "Calcium",
        "Calcium Level": "Calcium",
        "Magnesium": "Magnesium",
        "Phosphorus": "Phosphorus",
        "Phosphorus Level": "Phosphorus",
        "PLT": "Platelets",
        "Platelets": "Platelets",
        "MPV": "Mean Platelet Volume (MPV)",
        "Mean Platelet Volume": "Mean Platelet Volume (MPV)",
        "Hgb A1c": "Hemoglobin A1c",
        "Hemoglobin A1c": "Hemoglobin A1c",
        "HDL-Cholesterol": "HDL Cholesterol",
        "HDL Cholesterol": "HDL Cholesterol",
        "LDL Calculated": "LDL Cholesterol Calculated",
        "LDL Cholesterol Calculated": "LDL Cholesterol Calculated",
        "Non HDL Cholesterol": "Non-HDL Cholesterol",
        "Non-HDL Cholesterol": "Non-HDL Cholesterol",
        "Triglycerides": "Triglycerides",
        "Triglyceride": "Triglycerides",
        "eGFR": "eGFR",
        "Estimated Glomerular Fitration Rate": "eGFR",
        "Total CO2": "Total CO2 (TCO2/HCO3)",
        "TCO2/HCO3": "Total CO2 (TCO2/HCO3)",
        "ANA": "Anti-Nuclear Antibody Screen (ANA)",
        "IgG": "Immunoglobulin G (IgG)",
        "Hgb": "Hemoglobin (Hgb)",
        "Hct": "Hematocrit (Hct)",
        "WBC": "White Blood Cell Count (WBC)",
        "RBC": "Red Blood Cell Count (RBC)",
    }
    return mapping.get(t, t)


def parse_value_and_unit(raw_text: str) -> tuple[float | None, str, str]:
    """Parse '27.5 umol/L' or '< 0.5 U/mL' or '> 90 mL/min/1.73mE2' -> (num, raw_val, unit)."""
    s = raw_text.strip()
    if not s or s in {"Not Available", "Not Specified", "See Note"}:
        return (None, s, "")
    m = re.match(r"^(<=|>=|<|>)?\s*([-+]?\d+(?:\.\d+)?)\s*(.*)$", s)
    if not m:
        return (None, s, "")
    op, num_str, unit = m.group(1) or "", m.group(2), m.group(3).strip()
    try:
        val = float(num_str)
    except ValueError:
        val = None
    return (val, (f"{op}{num_str}" if op else num_str), unit)


def parse_ref_range(ref_raw: str) -> tuple[float | None, float | None]:
    """Parse '0.0 umol/L - 20.4 umol/L', '0.8-1.2', '>=1.00 mmol/L', '<=14.9 U/mL'."""
    s = ref_raw.strip()
    if not s or s == "Not Specified":
        return (None, None)
    m = re.match(r"^([-+]?\d+(?:\.\d+)?)\s*[^\d.\-]*-\s*([-+]?\d+(?:\.\d+)?)", s)
    if m:
        return (float(m.group(1)), float(m.group(2)))
    m_ge = re.match(r"^>=\s*([-+]?\d+(?:\.\d+)?)", s)
    if m_ge:
        return (float(m_ge.group(1)), None)
    m_le = re.match(r"^<=\s*([-+]?\d+(?:\.\d+)?)", s)
    if m_le:
        return (None, float(m_le.group(1)))
    return (None, None)


def compute_flag(val: float | None, raw_val: str, low: float | None, high: float | None) -> str:
    """Determine LOW / HIGH / NORMAL when numeric bounds are available."""
    if val is None or (low is None and high is None):
        return ""
    if raw_val.startswith(">") and high is None:
        return "NORMAL" if (low is None or val >= low) else "LOW"
    if raw_val.startswith("<") and low is None:
        return "NORMAL" if (high is None or val <= high) else "HIGH"
    if low is not None and val < low:
        return "LOW"
    if high is not None and val > high:
        return "HIGH"
    return "NORMAL"


def extract_fields(record: dict[str, Any]) -> tuple[dict[str, str], list[dict[str, Any]]]:
    """Extract top-level metadata fields and test sub-groups from a record."""
    meta: dict[str, str] = {}
    groups: list[dict[str, Any]] = []
    for fg in record.get("fieldGroups") or []:
        title_obj = fg.get("title")
        if title_obj is None:
            for f in fg.get("fields") or []:
                k = ((f.get("title") or {}).get("text") or "").strip()
                v = ((f.get("value") or {}).get("text") or "").strip()
                if k:
                    meta[k] = v
        else:
            g_title = (title_obj.get("text") or "").strip()
            g_fields = {
                ((f.get("title") or {}).get("text") or "").strip(): ((f.get("value") or {}).get("text") or "").strip()
                for f in (fg.get("fields") or [])
            }
            groups.append({"name": g_title, "fields": g_fields})
    return meta, groups


def write_generic_records_md(
    out_dir: Path,
    filename: str,
    heading: str,
    records: list[dict[str, Any]],
    intro: str = "",
) -> None:
    """Write a chronological markdown document for any YourHealthNS record list."""
    lines = [f"# {heading}", ""]
    if intro:
        lines.extend([intro, ""])
    lines.append(f"Total records: **{len(records)}**")
    lines.append("")

    for idx, rec in enumerate(records, 1):
        date_str, dt_local = format_local_dt(rec.get("date"))
        title = rec.get("title", "Record")
        cat = rec.get("category") or rec.get("description") or ""
        meta, groups = extract_fields(rec)
        lines.append(f"## {idx}. {title} — {date_str}")
        if cat:
            lines.append(f"- **Category:** {cat}")
        if dt_local:
            lines.append(f"- **Date/Time:** {dt_local}")
        for k, v in meta.items():
            if k in {"View report"}:
                continue
            if "Date and Time" in k and v.endswith("Z"):
                _, v_fmt = format_local_dt(v)
                v = v_fmt
            lines.append(f"- **{k}:** {v}")
        for g in groups:
            lines.append(f"- **{g['name']}:**")
            for fk, fv in g["fields"].items():
                lines.append(f"  - {fk}: {fv}")
        lines.append(f"- **Record ID:** `{rec.get('id', '')}`")
        lines.append("")

    (out_dir / filename).write_text("\n".join(lines), encoding="utf-8")


def match_imaging_reports(
    imaging_records: list[dict[str, Any]],
    reports: list[dict[str, Any]],
) -> dict[str, str]:
    """Match full radiology reports from Patient Summary to Diagnostic imaging records."""
    matched: dict[str, str] = {}
    parsed_reports = []
    for rep in reports:
        card = rep.get("cardText", "")
        modality = ""
        body_part = ""
        dt_str = ""
        m_mod = re.search(r"Imaging Modality:\s*\n+([^\n]+)", card)
        if m_mod:
            modality = m_mod.group(1).strip()
        m_bp = re.search(r"Body Part:\s*\n+([^\n]+)", card)
        if m_bp:
            body_part = m_bp.group(1).strip()
        m_dt = re.search(r"Report Date and Time:\s*\n+([^\n]+)", card)
        if m_dt:
            raw_dt = m_dt.group(1).strip().replace("p.m.", "PM").replace("a.m.", "AM")
            raw_dt = re.sub(r"\s+[A-Z]{2,3}$", "", raw_dt)
            try:
                parsed = datetime.strptime(raw_dt, "%Y-%m-%d, %I:%M %p")
                dt_str = parsed.strftime("%Y-%m-%d %H:%M")
            except ValueError:
                dt_str = raw_dt[:10]
        text = rep.get("reportText", "").strip()
        if text.endswith("\nClose"):
            text = text[:-6].strip()
        parsed_reports.append((modality.lower(), body_part.lower(), dt_str, text))

    used = set()
    for rec in imaging_records:
        meta, _ = extract_fields(rec)
        mod = meta.get("Imaging Modality", "").lower()
        bp = meta.get("Body Part", "").lower()
        _, dt_local = format_local_dt(rec.get("date"))
        dt_prefix = dt_local[:16]
        for i, (r_mod, r_bp, r_dt, r_text) in enumerate(parsed_reports):
            if i in used:
                continue
            if r_mod == mod and r_bp == bp and (r_dt == dt_prefix or r_dt[:10] == dt_prefix[:10]):
                matched[rec["id"]] = r_text
                used.add(i)
                break
    return matched


def parse_conditions(raw_text: str) -> list[dict[str, str]]:
    """Parse conditions text blocks from Patient Summary."""
    blocks = re.split(r"\n(?=Condition:\s*\n)", raw_text.strip())
    out: list[dict[str, str]] = []
    for blk in blocks:
        if not blk.strip().startswith("Condition:"):
            continue

        def grab(label: str) -> str:
            m = re.search(rf"{re.escape(label)}:\s*\n+([^\n]+)", blk)
            return m.group(1).strip() if m else ""

        out.append({
            "condition": grab("Condition"),
            "status": grab("Verification Status"),
            "onset_date": grab("Onset Date"),
            "recorded_date": grab("Recorded Date"),
        })
    return out


def parse_immunizations(raw_vax: str) -> list[dict[str, str]]:
    """Parse tab/newline-separated immunization entries from VaxRecordNS."""
    months = {
        "JAN": "01", "FEB": "02", "MAR": "03", "APR": "04",
        "MAY": "05", "JUN": "06", "JUL": "07", "AUG": "08",
        "SEP": "09", "OCT": "10", "NOV": "11", "DEC": "12",
    }
    out: list[dict[str, str]] = []
    pattern = re.compile(
        r"([A-Za-z0-9 +\-/().]+?)\s*\n\s*\t\s*\n([A-Za-z0-9 +\-/().]+?)\s*\n\s*\t\s*(\d{4})-([A-Z]{3})-(\d{2})"
    )
    for m in pattern.finditer(raw_vax):
        agent = m.group(1).strip()
        if agent in {"Immunizing Agent", "Trade Name"}:
            continue
        yyyy, mon_str, dd = m.group(3), m.group(4), m.group(5)
        iso_date = f"{yyyy}-{months.get(mon_str, '01')}-{dd}"
        out.append({
            "agent": agent,
            "trade_name": m.group(2).strip(),
            "date": iso_date,
            "date_raw": f"{yyyy}-{mon_str}-{dd}",
        })
    return out


def load_patient_info(raw_dir: Path, args: argparse.Namespace) -> dict[str, str]:
    """Load optional patient metadata from CLI args or raw_dir/patient_config.json."""
    info = {"name": "Patient", "dob": "—", "health_card": "—"}
    cfg_path = raw_dir / "patient_config.json"
    if cfg_path.exists():
        cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
        for k in ("name", "dob", "health_card"):
            if cfg.get(k):
                info[k] = str(cfg[k])
    if args.patient_name:
        info["name"] = args.patient_name
    if args.dob:
        info["dob"] = args.dob
    if args.health_card:
        info["health_card"] = args.health_card
    return info


def main() -> None:
    parser = argparse.ArgumentParser(description="Build YourHealthNS medical records & interactive dashboard.")
    parser.add_argument("--raw-dir", type=Path, default=REPO_DIR / "raw", help="Directory containing raw YourHealthNS exports")
    parser.add_argument("--out-dir", type=Path, default=REPO_DIR / "output", help="Directory to write generated files")
    parser.add_argument("--patient-name", default="", help="Optional patient display name for dashboard header")
    parser.add_argument("--dob", default="", help="Optional date of birth for dashboard header")
    parser.add_argument("--health-card", default="", help="Optional health card number for dashboard header")
    parser.add_argument("--no-root-data", action="store_true", help="Do not copy records_data.js to the repo root")
    args = parser.parse_args()

    raw_dir: Path = args.raw_dir.resolve()
    out_dir: Path = args.out_dir.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    records_path = raw_dir / "all_yourhealthns_records.json"
    if not records_path.exists():
        raise FileNotFoundError(
            f"Missing {records_path}. Place your YourHealthNS export there or run: "
            "python examples/generate_sample_data.py"
        )

    all_records = json.loads(records_path.read_text(encoding="utf-8"))
    summary_path = raw_dir / "patient_summary_sections.json"
    summary_sections: dict[str, str] = json.loads(summary_path.read_text(encoding="utf-8")) if summary_path.exists() else {}

    imaging_reports_path = raw_dir / "diagnostic_imaging_reports.json"
    imaging_reports: list[dict[str, Any]] = (
        json.loads(imaging_reports_path.read_text(encoding="utf-8")) if imaging_reports_path.exists() else []
    )

    vax_path = raw_dir / "vaxrecordns.txt"
    vax_text = vax_path.read_text(encoding="utf-8") if vax_path.exists() else ""

    patient_info = load_patient_info(raw_dir, args)

    def get_records(key: str) -> list[dict[str, Any]]:
        return (all_records.get(key) or {}).get("records") or []

    # 1. Upcoming Appointments, Medications, Hospital Visits, Health Visits
    write_generic_records_md(
        out_dir,
        "upcoming_appointments.md",
        "Upcoming Appointments",
        get_records("appointment"),
        "Exported from YourHealthNS (`/records/appointment`).",
    )
    write_generic_records_md(
        out_dir,
        "medications.md",
        "Medications",
        get_records("medication"),
        "Exported from YourHealthNS (`/records/medication`). Includes prescription and dispensed medication records.",
    )
    write_generic_records_md(
        out_dir,
        "hospital_visits.md",
        "Hospital Visits and Stays",
        get_records("hospital-visit"),
        "Exported from YourHealthNS (`/records/hospital-visit`). Includes Hospital Visits and Emergency Department visits.",
    )
    write_generic_records_md(
        out_dir,
        "health_visits.md",
        "Health Visits (Primary Care)",
        get_records("consultations"),
        "Exported from YourHealthNS (`/records/consultations`).",
    )

    # 2. Patient Summary
    ps_lines = [
        "# Patient Summary",
        "",
        f"- **Name:** {patient_info['name']}",
        f"- **Date of Birth:** {patient_info['dob']}",
        f"- **Health Card Number:** {patient_info['health_card']}",
        "",
    ]
    for sec_key, sec_val in summary_sections.items():
        ps_lines.append(f"## {sec_key}")
        ps_lines.append("")
        ps_lines.append(str(sec_val).strip())
        ps_lines.append("")
    (out_dir / "patient_summary.md").write_text("\n".join(ps_lines), encoding="utf-8")

    # 3. Immunizations (VaxRecordNS)
    imm_lines = [
        "# Immunizations",
        "",
        "Exported from VaxRecordNS (`vaxrecordns.nshealth.ca`) and YourHealthNS Patient Summary.",
        "",
        "```text",
        vax_text.strip() if vax_text.strip() else "No VaxRecordNS export provided.",
        "```",
        "",
    ]
    (out_dir / "immunizations.md").write_text("\n".join(imm_lines), encoding="utf-8")

    # 4. Lab and Diagnostics (with matched Diagnostic Imaging reports embedded)
    lab_diag_records = get_records("lab-diagnostics")
    imaging_records = [r for r in lab_diag_records if r.get("category") == "Diagnostic imaging"]
    matched_reports = match_imaging_reports(imaging_records, imaging_reports)

    ld_lines = [
        "# Lab and Diagnostic Imaging Records",
        "",
        f"Total records: **{len(lab_diag_records)}** "
        f"(Laboratory reports: **{len(lab_diag_records) - len(imaging_records)}**, "
        f"Diagnostic imaging: **{len(imaging_records)}**, "
        f"Full radiology reports matched: **{len(matched_reports)}**).",
        "",
    ]
    for idx, rec in enumerate(lab_diag_records, 1):
        date_str, dt_local = format_local_dt(rec.get("date"))
        title = rec.get("title", "Record")
        cat = rec.get("category", "")
        meta, groups = extract_fields(rec)
        ld_lines.append(f"## {idx}. {title} — {date_str}")
        ld_lines.append(f"- **Category:** {cat}")
        ld_lines.append(f"- **Date/Time:** {dt_local}")
        for k, v in meta.items():
            if k == "View report":
                continue
            if "Date and Time" in k and v.endswith("Z"):
                _, v = format_local_dt(v)
            ld_lines.append(f"- **{k}:** {v}")
        for g in groups:
            res = g["fields"].get("Result", "")
            rng = g["fields"].get("Normal Range", "")
            ld_lines.append(f"- **{g['name']}:** `{res}` (Normal Range: `{rng}`)")
        if rec.get("id") in matched_reports:
            ld_lines.append("")
            ld_lines.append("### Radiology Report")
            ld_lines.append("```text")
            ld_lines.append(matched_reports[rec["id"]])
            ld_lines.append("```")
        ld_lines.append(f"- **Record ID:** `{rec.get('id', '')}`")
        ld_lines.append("")
    (out_dir / "lab_and_diagnostics.md").write_text("\n".join(ld_lines), encoding="utf-8")

    # 5. Blood Tests Log (CSV + grouped history Markdown)
    blood_rows: list[dict[str, Any]] = []
    for rec in lab_diag_records:
        if rec.get("category") != "Laboratory report":
            continue
        panel = rec.get("title", "").strip()
        if panel in SKIP_PANELS:
            continue
        date_str, dt_local = format_local_dt(rec.get("date"))
        meta, groups = extract_fields(rec)
        provider = meta.get("Ordering Provider", "")
        location = meta.get("Lab Location", "")
        for g in groups:
            raw_test = g["name"]
            if raw_test in SKIP_TESTS:
                continue
            raw_result_str = g["fields"].get("Result", "")
            ref_raw = g["fields"].get("Normal Range", "")
            num_val, raw_val, unit = parse_value_and_unit(raw_result_str)
            ref_low, ref_high = parse_ref_range(ref_raw)
            flag = compute_flag(num_val, raw_val, ref_low, ref_high)
            canonical = canonicalize_test(panel, raw_test, unit)
            blood_rows.append(
                {
                    "date": date_str,
                    "datetime_local": dt_local,
                    "datetime_utc": rec.get("date", ""),
                    "canonical_test": canonical,
                    "raw_test_name": raw_test,
                    "panel": panel,
                    "numeric_value": "" if num_val is None else num_val,
                    "raw_value": raw_val if raw_val else raw_result_str,
                    "unit": unit,
                    "ref_low": "" if ref_low is None else ref_low,
                    "ref_high": "" if ref_high is None else ref_high,
                    "ref_range_raw": ref_raw,
                    "flag": flag,
                    "lab_location": location,
                    "ordering_provider": provider,
                    "record_id": rec.get("id", ""),
                }
            )

    blood_rows.sort(key=lambda r: (r["canonical_test"], r["datetime_utc"], r["record_id"]))

    csv_path = out_dir / "blood_tests_log.csv"
    fieldnames = [
        "date", "datetime_local", "datetime_utc", "canonical_test", "raw_test_name",
        "panel", "numeric_value", "raw_value", "unit", "ref_low", "ref_high",
        "ref_range_raw", "flag", "lab_location", "ordering_provider", "record_id",
    ]
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(blood_rows)

    by_test: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in blood_rows:
        by_test[row["canonical_test"]].append(row)

    hist_lines = [
        "# Blood Test History Log",
        "",
        f"Total measurements: **{len(blood_rows)}** across **{len(by_test)}** distinct tests.",
        "",
        "## Index of Tests",
        "",
    ]
    for test_name in sorted(by_test):
        rows = by_test[test_name]
        anchor = re.sub(r"[^a-z0-9]+", "-", test_name.lower()).strip("-")
        latest = rows[-1]
        latest_val = f"{latest['raw_value']} {latest['unit']}".strip()
        hist_lines.append(f"- [{test_name}](#{anchor}) ({len(rows)} results; latest {latest['date']}: `{latest_val}`)")
    hist_lines.append("")

    for test_name in sorted(by_test):
        rows = by_test[test_name]
        nums = [r["numeric_value"] for r in rows if r["numeric_value"] != ""]
        hist_lines.append(f"## {test_name}")
        hist_lines.append("")
        if nums:
            hist_lines.append(
                f"- **Count:** {len(rows)} | **Min:** {min(nums)} | **Max:** {max(nums)} | "
                f"**Latest ({rows[-1]['date']}):** {rows[-1]['raw_value']} {rows[-1]['unit']}".strip()
            )
        else:
            hist_lines.append(f"- **Count:** {len(rows)} | **Latest ({rows[-1]['date']}):** {rows[-1]['raw_value']}")
        hist_lines.append("")
        hist_lines.append("| Date | Value | Unit | Reference Range | Flag | Location | Ordering Provider |")
        hist_lines.append("| :--- | :--- | :--- | :--- | :--- | :--- | :--- |")
        for r in rows:
            hist_lines.append(
                f"| {r['date']} | {r['raw_value']} | {r['unit']} | {r['ref_range_raw']} | "
                f"{r['flag']} | {r['lab_location']} | {r['ordering_provider']} |"
            )
        hist_lines.append("")
    (out_dir / "blood_tests_history.md").write_text("\n".join(hist_lines), encoding="utf-8")

    # 6. Build structured records_data.js for the interactive HTML/JS viewer
    conditions_raw = ""
    for k, v in summary_sections.items():
        if k.startswith("Current Medical Conditions"):
            conditions_raw = str(v)
            break

    medications_data = []
    for rec in get_records("medication"):
        d_str, dt_loc = format_local_dt(rec.get("date"))
        meta, _ = extract_fields(rec)
        medications_data.append({
            "id": rec.get("id", ""),
            "date": d_str,
            "datetime_local": dt_loc,
            "title": rec.get("title", ""),
            "category": rec.get("category", ""),
            "prescriber": meta.get("Prescriber", ""),
            "din": meta.get("Drug Identification Number (DIN)", ""),
            "strength": meta.get("Strength and Unit", ""),
            "directions": meta.get("Directions", ""),
            "dispensed_fill": meta.get("Dispensed Fill", ""),
        })

    hospital_data = []
    for rec in get_records("hospital-visit"):
        d_str, dt_loc = format_local_dt(rec.get("date"))
        meta, _ = extract_fields(rec)
        arr = meta.get("Arrival Date and Time", "")
        if arr.endswith("Z"):
            _, arr = format_local_dt(arr)
        dis = meta.get("Discharge Date and Time", "")
        if dis.endswith("Z"):
            _, dis = format_local_dt(dis)
        hospital_data.append({
            "id": rec.get("id", ""),
            "date": d_str,
            "datetime_local": dt_loc,
            "title": rec.get("title", ""),
            "category": rec.get("category", ""),
            "location": meta.get("Visit Location") or meta.get("Hospital Location") or "",
            "clinic": meta.get("Clinic Location", ""),
            "provider": meta.get("Provider") or meta.get("Attending Provider") or "",
            "encounter_type": meta.get("Encounter Type") or meta.get("Appointment Type") or "",
            "arrival": arr,
            "discharge": dis,
            "reason": meta.get("Reason for Visit", ""),
            "disposition": meta.get("Disposition Status", ""),
        })

    health_visits_data = []
    for rec in get_records("consultations"):
        d_str, dt_loc = format_local_dt(rec.get("date"))
        meta, _ = extract_fields(rec)
        health_visits_data.append({
            "id": rec.get("id", ""),
            "date": d_str,
            "datetime_local": dt_loc,
            "title": rec.get("title", ""),
            "category": rec.get("category", ""),
            "provider": meta.get("Provider", ""),
            "location": meta.get("Visit Location", ""),
        })

    imaging_data = []
    for rec in imaging_records:
        d_str, dt_loc = format_local_dt(rec.get("date"))
        meta, _ = extract_fields(rec)
        imaging_data.append({
            "id": rec.get("id", ""),
            "date": d_str,
            "datetime_local": dt_loc,
            "title": rec.get("title", ""),
            "modality": meta.get("Imaging Modality", ""),
            "body_part": meta.get("Body Part", ""),
            "ordering_provider": meta.get("Ordering Provider", ""),
            "location": meta.get("Lab Location", "") or meta.get("Imaging Location", ""),
            "report_text": matched_reports.get(rec.get("id", ""), ""),
        })

    appointments_data = []
    for rec in get_records("appointment"):
        d_str, dt_loc = format_local_dt(rec.get("date"))
        meta, _ = extract_fields(rec)
        appointments_data.append({
            "id": rec.get("id", ""),
            "date": d_str,
            "datetime_local": dt_loc,
            "title": rec.get("title", ""),
            "category": rec.get("category", ""),
            "meta": meta,
        })

    bundle = {
        "generated_at": datetime.now(HALIFAX_TZ).strftime("%Y-%m-%d %H:%M %Z"),
        "patient": patient_info,
        "conditions": parse_conditions(conditions_raw),
        "blood_tests": blood_rows,
        "medications": medications_data,
        "hospital_visits": hospital_data,
        "health_visits": health_visits_data,
        "imaging": imaging_data,
        "appointments": appointments_data,
        "immunizations": parse_immunizations(vax_text),
    }
    js_payload = "window.MEDICAL_RECORDS_DATA = " + json.dumps(bundle, ensure_ascii=False) + ";\n"
    (out_dir / "records_data.js").write_text(js_payload, encoding="utf-8")
    if not args.no_root_data and out_dir != REPO_DIR:
        (REPO_DIR / "records_data.js").write_text(js_payload, encoding="utf-8")

    # 7. Build single-file portable HTML (inlines CSS, data, and JS for offline/mobile use)
    index_html_path = REPO_DIR / "index.html"
    styles_css_path = REPO_DIR / "styles.css"
    app_js_path = REPO_DIR / "app.js"
    if index_html_path.exists() and styles_css_path.exists() and app_js_path.exists():
        html_src = index_html_path.read_text(encoding="utf-8")
        css_src = styles_css_path.read_text(encoding="utf-8")
        app_src = app_js_path.read_text(encoding="utf-8")
        safe_data = re.sub(r"</(?=script)", r"<\\/", js_payload, flags=re.IGNORECASE)
        safe_app = re.sub(r"</(?=script)", r"<\\/", app_src, flags=re.IGNORECASE)
        portable_html = (
            html_src
            .replace('<link rel="stylesheet" href="styles.css" />', f"<style>\n{css_src}\n</style>")
            .replace('<script src="records_data.js"></script>', f"<script>\n{safe_data}</script>")
            .replace('<script src="app.js"></script>', f"<script>\n{safe_app}\n</script>")
        )
        (out_dir / "medical_records_portable.html").write_text(portable_html, encoding="utf-8")

    print(
        f"Generated output in {out_dir}: {len(blood_rows)} blood test rows across {len(by_test)} tests, "
        f"{len(matched_reports)}/{len(imaging_records)} imaging reports matched."
    )


if __name__ == "__main__":
    main()
