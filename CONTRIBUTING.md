# Contributing to YourHealthNS Medical Records Dashboard

Thank you for helping improve this tool for Nova Scotia residents!

## Ways to Contribute

- **Add Lab Name Normalizations:** Nova Scotia Health uses both legacy and One Person One Record (OPOR) test names. If you notice a test appearing under two different names, you can add a mapping in `canonicalize_test()` inside `build_records.py`.
- **Improve Export Documentation:** YourHealthNS portal endpoints or UI may evolve over time—updates to `docs/EXPORT_GUIDE.md` are always welcome.
- **Dashboard & Plotting Enhancements:** UI/UX improvements, accessibility fixes, or new panel presets in `app.js`.
- **Bug Reports:** Open an issue with steps to reproduce (using synthetic data, never real medical records).

## Pull Request Checklist

1. **Zero Personal Health Information (PHI):** Never include real patient names, health card numbers, dates of birth, or real lab exports in commits, screenshots, or issue descriptions.
2. **Test with Synthetic Data:**
   ```bash
   python3 examples/generate_sample_data.py
   python3 build_records.py --raw-dir examples/sample_raw --out-dir examples/sample_out
   python3 plot_blood_tests.py --csv examples/sample_out/blood_tests_log.csv --list
   ```
3. **Keep Dependencies Minimal:** `build_records.py` and the web frontend (`index.html`, `styles.css`, `app.js`) should remain dependency-free (Python standard library + vanilla JS/CSS).
