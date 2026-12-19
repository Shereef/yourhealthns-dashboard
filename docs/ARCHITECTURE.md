# Architecture & Data Schemas

## Data Flow

```mermaid
flowchart LR
    A["raw/all_yourhealthns_records.json"] --> B["build_records.py"]
    C["raw/patient_summary_sections.json (optional)"] --> B
    D["raw/diagnostic_imaging_reports.json (optional)"] --> B
    E["raw/vaxrecordns.txt (optional)"] --> B

    B --> F["output/blood_tests_log.csv"]
    B --> G["output/*.md (Reports)"]
    B --> H["output/records_data.js"]
    H --> I["index.html + app.js + styles.css"]
    B --> J["output/medical_records_portable.html (All-in-One)"]
    F --> K["plot_blood_tests.py (CLI / Matplotlib)"]
```

## `blood_tests_log.csv` Schema

| Column | Description |
| :--- | :--- |
| `date` | Local date (`YYYY-MM-DD` in `America/Halifax`) |
| `datetime_local` | Full local timestamp (`YYYY-MM-DD HH:MM TZ`) |
| `datetime_utc` | Original ISO-8601 UTC timestamp |
| `canonical_test` | Normalized test name (unifies legacy & OPOR names) |
| `raw_test_name` | Original test name from the lab report |
| `panel` | Lab panel title |
| `numeric_value` | Parsed numeric value (blank if non-numeric) |
| `raw_value` | Original value string (including `<` / `>` operators) |
| `unit` | Measurement unit |
| `ref_low` / `ref_high` | Parsed numeric reference bounds |
| `ref_range_raw` | Original reference range string |
| `flag` | `LOW`, `HIGH`, `NORMAL`, or blank |
| `lab_location` | Performing laboratory or hospital |
| `ordering_provider` | Ordering clinician |
| `record_id` | Source record ID |

## `records_data.js` Bundle Schema

`records_data.js` assigns `window.MEDICAL_RECORDS_DATA = { ... }` with:
- `generated_at`: Build timestamp (`America/Halifax`)
- `patient`: `{ name, dob, health_card }`
- `conditions`: Array of `{ condition, status, onset_date, recorded_date }`
- `blood_tests`: Array matching `blood_tests_log.csv` rows
- `medications`: Array of prescription/dispensed records
- `hospital_visits`: Array of hospital & ED encounters
- `health_visits`: Array of primary care / consultation visits
- `imaging`: Array of diagnostic imaging records with optional `report_text`
- `appointments`: Array of upcoming appointments
- `immunizations`: Array of `{ agent, trade_name, date, date_raw }`

## Portable Single-File Build

`build_records.py` reads `index.html`, `styles.css`, and `app.js`, escapes any `</script` sequences inside the payload, and inlines everything into `output/medical_records_portable.html` so it can be opened offline on any desktop or mobile browser.
