# Exporting Your Records from YourHealthNS & VaxRecordNS

This guide explains how Nova Scotia residents can export their own records locally to use with this dashboard.

> [!IMPORTANT]
> Only run browser scripts on the official `yourhealthns.ca` domain while logged into your own account, and save the resulting files directly to your local `raw/` directory. Never share or commit these files.

---

## Option A: Quick Blood Test CSV Only

If you already have a CSV of blood tests (or want to build one manually), you can skip `build_records.py` and load any CSV matching the columns in [docs/ARCHITECTURE.md](ARCHITECTURE.md) using the **Import CSV/JSON** button in `index.html`.

---

## Option B: Full YourHealthNS Export (`all_yourhealthns_records.json`)

1. Log in to **YourHealthNS** in your desktop browser (`https://www.yourhealthns.ca/records/home`).
2. Open **Browser Developer Tools** (`Cmd+Option+I` on macOS, `F12` or `Ctrl+Shift+I` on Windows/Linux) and go to the **Network** or **Console** tab.
3. YourHealthNS loads each record category (`lab-diagnostics`, `medication`, `hospital-visit`, `consultations`, `appointment`) via authenticated JSON requests while you browse `/records/*`.
4. You can capture or download the JSON responses for each category and combine them into `raw/all_yourhealthns_records.json` with the following top-level structure:

```json
{
  "lab-diagnostics": { "records": [ ... ] },
  "medication": { "records": [ ... ] },
  "hospital-visit": { "records": [ ... ] },
  "consultations": { "records": [ ... ] },
  "appointment": { "records": [ ... ] }
}
```

*(Note: Any missing category defaults to an empty list `[]`, so even a partial export works.)*

---

## Optional Exports

### 1. Patient Summary (`raw/patient_summary_sections.json`)
From the **Patient Summary Viewer** in YourHealthNS, you can save a JSON map of section headings to their text content (e.g., `"Current Medical Conditions 3": "..."`).

### 2. Full Radiology Reports (`raw/diagnostic_imaging_reports.json`)
If you export full radiology report modals from the Patient Summary Viewer, save them as an array of objects:
```json
[
  {
    "cardText": "Imaging Modality:\n\nUltrasound\nBody Part:\n\nAbdomen\nReport Date and Time:\n\n2026-01-15, 10:30 a.m. AT\n",
    "reportText": "FINDINGS:\n..."
  }
]
```
`build_records.py` automatically matches each report to the corresponding `Diagnostic imaging` record by modality, body part, and date.

### 3. VaxRecordNS (`raw/vaxrecordns.txt`)
Log in to **VaxRecordNS** (`https://vaxrecordns.nshealth.ca`), copy your immunization table text, and save it to `raw/vaxrecordns.txt`.

---

## Building Your Dashboard

Once your files are in `raw/`:

```bash
python3 build_records.py --patient-name "Your Name" --dob "YYYY-MM-DD"
open output/medical_records_portable.html
```
