"""Generate synthetic, PII-free sample YourHealthNS export files for testing the dashboard."""

from __future__ import annotations

import json
from pathlib import Path

SAMPLE_RAW_DIR = Path(__file__).resolve().parent / "sample_raw"


def make_lab_record(rec_id: str, date_iso: str, panel: str, tests: list[tuple[str, str, str]]) -> dict:
    """Create a synthetic YourHealthNS lab record."""
    return {
        "id": rec_id,
        "date": date_iso,
        "title": panel,
        "category": "Laboratory report",
        "fieldGroups": [
            {
                "title": None,
                "fields": [
                    {"title": {"text": "Lab Location"}, "value": {"text": "QEII Health Sciences Centre (Sample)"}},
                    {"title": {"text": "Ordering Provider"}, "value": {"text": "Dr. Jordan Sample"}},
                ],
            },
            *[
                {
                    "title": {"text": test_name},
                    "fields": [
                        {"title": {"text": "Result"}, "value": {"text": result}},
                        {"title": {"text": "Normal Range"}, "value": {"text": ref_range}},
                    ],
                }
                for test_name, result, ref_range in tests
            ],
        ],
    }


def main() -> None:
    SAMPLE_RAW_DIR.mkdir(parents=True, exist_ok=True)

    all_records = {
        "lab-diagnostics": {
            "records": [
                make_lab_record("lab-001", "2025-06-15T12:30:00Z", "Liver Panel", [
                    ("ALT", "54 U/L", "0 - 40 U/L"),
                    ("AST", "38 U/L", "0 - 35 U/L"),
                    ("Bilirubin Total", "18.2 umol/L", "0.0 umol/L - 20.4 umol/L"),
                    ("Albumin", "44 g/L", "35 - 50 g/L"),
                ]),
                make_lab_record("lab-002", "2025-12-10T13:15:00Z", "Liver Panel", [
                    ("Alanine Aminotransferase", "36 U/L", "0 - 40 U/L"),
                    ("Aspartate Aminotransferase", "29 U/L", "0 - 35 U/L"),
                    ("Bilirubin Total", "14.5 umol/L", "0.0 umol/L - 20.4 umol/L"),
                    ("Albumin Level", "45 g/L", "35 - 50 g/L"),
                ]),
                make_lab_record("lab-003", "2026-06-20T12:00:00Z", "CBC & Lipids", [
                    ("Alanine Aminotransferase", "28 U/L", "0 - 40 U/L"),
                    ("Hgb", "146 g/L", "135 - 175 g/L"),
                    ("WBC", "6.2 x10E9/L", "4.5 - 11.0 x10E9/L"),
                    ("PLT", "240 x10E9/L", "150 - 400 x10E9/L"),
                    ("HDL-Cholesterol", "1.35 mmol/L", ">=1.00 mmol/L"),
                    ("LDL Calculated", "2.40 mmol/L", "0.0 - 3.5 mmol/L"),
                ]),
                {
                    "id": "img-001",
                    "date": "2025-12-12T15:00:00Z",
                    "title": "Abdominal Ultrasound",
                    "category": "Diagnostic imaging",
                    "fieldGroups": [
                        {
                            "title": None,
                            "fields": [
                                {"title": {"text": "Imaging Modality"}, "value": {"text": "Ultrasound"}},
                                {"title": {"text": "Body Part"}, "value": {"text": "Abdomen"}},
                                {"title": {"text": "Ordering Provider"}, "value": {"text": "Dr. Jordan Sample"}},
                                {"title": {"text": "Lab Location"}, "value": {"text": "Halifax Infirmary (Sample)"}},
                            ],
                        }
                    ],
                },
            ]
        },
        "medication": {
            "records": [
                {
                    "id": "med-001",
                    "date": "2025-06-16T14:00:00Z",
                    "title": "Vitamin D3 1000 IU",
                    "category": "Dispensed Medication",
                    "fieldGroups": [
                        {
                            "title": None,
                            "fields": [
                                {"title": {"text": "Prescriber"}, "value": {"text": "Dr. Jordan Sample"}},
                                {"title": {"text": "Strength and Unit"}, "value": {"text": "1000 IU"}},
                                {"title": {"text": "Directions"}, "value": {"text": "Take 1 tablet daily with food"}},
                            ],
                        }
                    ],
                }
            ]
        },
        "hospital-visit": {
            "records": [
                {
                    "id": "hosp-001",
                    "date": "2025-06-14T18:30:00Z",
                    "title": "Outpatient Clinic Visit",
                    "category": "Hospital Visit",
                    "fieldGroups": [
                        {
                            "title": None,
                            "fields": [
                                {"title": {"text": "Visit Location"}, "value": {"text": "QEII Health Sciences Centre (Sample)"}},
                                {"title": {"text": "Provider"}, "value": {"text": "Dr. Jordan Sample"}},
                                {"title": {"text": "Reason for Visit"}, "value": {"text": "Follow-up lab review"}},
                            ],
                        }
                    ],
                }
            ]
        },
        "consultations": {
            "records": [
                {
                    "id": "visit-001",
                    "date": "2026-06-22T14:00:00Z",
                    "title": "Annual Checkup",
                    "category": "Primary Care",
                    "fieldGroups": [
                        {
                            "title": None,
                            "fields": [
                                {"title": {"text": "Provider"}, "value": {"text": "Dr. Jordan Sample"}},
                                {"title": {"text": "Visit Location"}, "value": {"text": "Halifax Community Clinic (Sample)"}},
                            ],
                        }
                    ],
                }
            ]
        },
        "appointment": {
            "records": [
                {
                    "id": "appt-001",
                    "date": "2027-01-15T14:30:00Z",
                    "title": "Routine Lab Follow-Up",
                    "category": "Appointment",
                    "fieldGroups": [
                        {
                            "title": None,
                            "fields": [
                                {"title": {"text": "Location"}, "value": {"text": "Halifax Community Clinic (Sample)"}}
                            ],
                        }
                    ],
                }
            ]
        },
    }

    summary_sections = {
        "Current Medical Conditions 1": (
            "Condition:\n\nVitamin D Deficiency (Sample)\n"
            "Verification Status:\n\nConfirmed\n"
            "Onset Date:\n\n2025-06-15\n"
            "Recorded Date:\n\n2025-06-15\n"
        )
    }

    imaging_reports = [
        {
            "cardText": (
                "Imaging Modality:\n\nUltrasound\n"
                "Body Part:\n\nAbdomen\n"
                "Report Date and Time:\n\n2025-12-12, 11:00 a.m. AT\n"
            ),
            "reportText": "FINDINGS:\nNormal abdominal ultrasound (synthetic sample report).\n\nIMPRESSION:\nNo acute abnormality.",
        }
    ]

    vax_text = (
        "Immunizing Agent\n\t\nTrade Name\n\tDate\n"
        "COVID-19 mRNA\n\t\nComirnaty (Sample)\n\t2025-OCT-15\n"
        "Influenza\n\t\nFluzone (Sample)\n\t2025-NOV-02\n"
    )

    patient_cfg = {
        "name": "Alex Sample",
        "dob": "1990-01-01",
        "health_card": "0000 000 000",
    }

    (SAMPLE_RAW_DIR / "all_yourhealthns_records.json").write_text(json.dumps(all_records, indent=2), encoding="utf-8")
    (SAMPLE_RAW_DIR / "patient_summary_sections.json").write_text(json.dumps(summary_sections, indent=2), encoding="utf-8")
    (SAMPLE_RAW_DIR / "diagnostic_imaging_reports.json").write_text(json.dumps(imaging_reports, indent=2), encoding="utf-8")
    (SAMPLE_RAW_DIR / "vaxrecordns.txt").write_text(vax_text, encoding="utf-8")
    (SAMPLE_RAW_DIR / "patient_config.json").write_text(json.dumps(patient_cfg, indent=2), encoding="utf-8")
    print(f"Generated synthetic sample raw data in {SAMPLE_RAW_DIR}")


if __name__ == "__main__":
    main()
