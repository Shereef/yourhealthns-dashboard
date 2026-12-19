# YourHealthNS Medical Records Dashboard

A **100% local, offline-first** medical records parser, blood test normalizer, CLI plotter, and interactive web dashboard for **Nova Scotia's YourHealthNS** (`yourhealthns.ca`) and **VaxRecordNS** exports.

Built for Nova Scotia residents who want to track their lab trends over time, search their visits/medications/radiology reports, and carry a single-file portable HTML copy of their records—without uploading sensitive health data to any third-party server.

---

## Features

- **7-Tab Interactive Dashboard** (`index.html` / `medical_records_portable.html`):
  - **Overview:** KPI cards, monthly healthcare activity chart, latest out-of-range blood tests, upcoming appointments, and recent records.
  - **Blood Tests:** Search & filter by category (Liver, CBC, Lipids, Renal, Metabolic), quick panel presets, stacked charts or normalized `% of reference range` overlay, plus optional overlays for Hospital/ED visits and Medication start dates.
  - **Timeline:** Unified chronological feed across labs, visits, medications, and imaging.
  - **Medications:** Grouped or chronological prescription & dispensed fill history.
  - **Visits & Encounters:** Primary care consultations, hospital visits, and Emergency Department encounters.
  - **Imaging & Reports:** Diagnostic imaging list with full radiology report modal viewer.
  - **Conditions & Vaccines:** Active medical conditions and VaxRecordNS immunization table.
- **Single-File Portable Export:** `build_records.py` bundles CSS, JS, and your data into a standalone `medical_records_portable.html` that works offline on desktop or mobile.
- **Lab Name Normalization:** Automatically unifies Nova Scotia Health's legacy lab names and One Person One Record (OPOR) names (e.g., `ALT` + `Alanine Aminotransferase`, `PLT` + `Platelets`, `%` vs absolute differential counts).
- **In-Browser Import:** Load a `blood_tests_log.csv` or `records_data.js` JSON bundle directly in the browser via **Import CSV/JSON**.
- **CLI Blood Test Plotter (`plot_blood_tests.py`):** List all tests, print terminal tables, or generate `matplotlib` trend charts with reference-range shading.
- **Dark & Light Mode:** Built-in theme toggle.

---

## Quick Start (Try with Synthetic Sample Data)

Zero third-party dependencies are required to build and view the dashboard (Python 3.10+ only):

```bash
git clone https://github.com/Shereef/yourhealthns-dashboard.git
cd yourhealthns-dashboard

# 1. Generate synthetic, PII-free sample data
python3 examples/generate_sample_data.py

# 2. Build the dashboard, CSV, and markdown reports
python3 build_records.py --raw-dir examples/sample_raw --out-dir examples/sample_out

# 3. Open the standalone dashboard in your browser
open examples/sample_out/medical_records_portable.html
```

Or open `index.html` directly (since `build_records.py` writes `records_data.js` to the repo root by default unless `--no-root-data` is passed).

---

## Using Your Own YourHealthNS Records

1. **Export your data locally** from YourHealthNS and VaxRecordNS following the step-by-step instructions in [docs/EXPORT_GUIDE.md](docs/EXPORT_GUIDE.md).
2. Place your exported files in `raw/` (gitignored):
   - `raw/all_yourhealthns_records.json` *(required)*
   - `raw/patient_summary_sections.json` *(optional)*
   - `raw/diagnostic_imaging_reports.json` *(optional)*
   - `raw/vaxrecordns.txt` *(optional)*
3. Run the builder:

```bash
python3 build_records.py --patient-name "Your Name" --dob "YYYY-MM-DD"
```

Generated files will be written to `output/` (also gitignored):
- `output/medical_records_portable.html` — single-file offline dashboard
- `output/blood_tests_log.csv` — tidy CSV of all blood tests
- `output/blood_tests_history.md` — chronological markdown tables per test
- `output/patient_summary.md`, `output/medications.md`, `output/lab_and_diagnostics.md`, `output/hospital_visits.md`, `output/health_visits.md`, `output/immunizations.md`, `output/upcoming_appointments.md`

---

## CLI Blood Test Plotter

To use `plot_blood_tests.py` for terminal tables or `matplotlib` charts:

```bash
# Optional dependency for plotting graphs
pip install -r requirements.txt

# List all available blood tests
python3 plot_blood_tests.py --list

# Print a terminal table without opening a chart window
python3 plot_blood_tests.py "ALT" --table-only

# Plot one or more tests and save to PNG
python3 plot_blood_tests.py "Alanine Aminotransferase (ALT)" "Bilirubin Total" --save liver_trends.png
```

---

## Privacy & Medical Disclaimer

- **100% Local Processing:** This project has no backend, no analytics, and no network calls. Your medical records never leave your computer.
- **Git Safety:** `.gitignore` blocks `raw/`, `output/`, `records_data.js`, `medical_records_portable.html`, `blood_tests_log.csv`, and all generated patient `.md` files. Always verify `git status` before committing. See [SECURITY.md](SECURITY.md) for details.
- **Not Medical Advice:** This tool is for personal organization and data visualization only. Always consult a qualified healthcare professional for medical interpretation and decisions.

---

## Documentation

- [Export Guide (Nova Scotia / YourHealthNS)](docs/EXPORT_GUIDE.md)
- [Architecture & Data Schemas](docs/ARCHITECTURE.md)
- [Security & Privacy Policy](SECURITY.md)
- [Contributing Guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Changelog](CHANGELOG.md)

## License

Licensed under the [MIT License](LICENSE).
