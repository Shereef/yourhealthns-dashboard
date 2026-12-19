# Changelog

All notable changes to this project will be documented in this file.

## [1.0.0] - 2026-12-19

### Added
- Initial public release of the YourHealthNS Medical Records Dashboard.
- Generalized `build_records.py` with configurable `--raw-dir`, `--out-dir`, and optional patient header flags (`--patient-name`, `--dob`, `--health-card`), plus graceful handling of optional export files.
- Interactive 7-tab web dashboard (`index.html`, `styles.css`, `app.js`) with dark/light mode, blood test normalization, stacked & normalized overlay charts, hospital/medication overlays, radiology report modal, and in-browser CSV/JSON import.
- Single-file offline export (`medical_records_portable.html`).
- CLI blood test inspector and `matplotlib` plotter (`plot_blood_tests.py`).
- Synthetic sample data generator (`examples/generate_sample_data.py`) for instant local testing.
- Complete documentation (`README.md`, `docs/EXPORT_GUIDE.md`, `docs/ARCHITECTURE.md`, `SECURITY.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`).
