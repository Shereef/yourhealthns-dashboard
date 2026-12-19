# Security & Privacy Policy

## Local-First Privacy Guarantee

YourHealthNS Medical Records Dashboard is designed to run **100% locally** on your own machine:

- **No backend server:** All parsing (`build_records.py`) and visualization (`index.html`, `app.js`, `medical_records_portable.html`) execute locally.
- **No external network requests:** The web dashboard makes zero `fetch()` / XHR calls, loads zero external CDN fonts or scripts, and collects zero telemetry.
- **Safe defaults in `.gitignore`:** `raw/`, `output/`, `records_data.js`, `medical_records_portable.html`, `blood_tests_log.csv`, `patient_config.json`, and all generated patient `.md` files are ignored by Git.

## Protecting Your Own Data

1. **Never commit `raw/` or `output/`** if you fork this repository.
2. **Double-check `git status`** before pushing any branch or opening a Pull Request.
3. **Treat `medical_records_portable.html` as sensitive PHI** (Personal Health Information)—store it encrypted or on a device protected by a passcode/FileVault.

## Reporting a Vulnerability

If you discover a security issue (for example, an XSS vulnerability when rendering imported JSON/CSV or radiology report text in `app.js`), please **do not** open a public issue with exploit details. Instead, open a private security advisory on GitHub or contact the maintainer directly.
