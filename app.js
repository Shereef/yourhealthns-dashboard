/* Medical Records & Blood Test Visualizer */
(() => {
  "use strict";

  const PALETTE = [
    "#2563eb", "#7c3aed", "#0d9488", "#db2777", "#ea580c",
    "#0284c7", "#65a30d", "#9333ea", "#d97706", "#e11d48"
  ];

  const CATEGORY_RULES = {
    liver: ["alt", "ast", "bilirubin", "alkaline phosphatase", "ggt", "gamma", "albumin", "protein total", "ldh"],
    cbc: ["wbc", "rbc", "hemoglobin", "hematocrit", "platelet", "mcv", "mch", "mchc", "rdw", "mpv", "neutrophil", "lymphocyte", "monocyte", "eosinophil", "basophil", "immature", "nucleated"],
    lipids: ["cholesterol", "triglyceride", "hdl", "ldl", "non-hdl", "chol/hdl"],
    renal: ["creatinine", "egfr", "urea", "bun", "sodium", "potassium", "chloride", "co2", "anion gap", "calcium", "magnesium", "phosphorus"],
    metabolic: ["glucose", "a1c", "ferritin", "iron", "tibc", "saturation", "transferrin", "b12", "folate", "tsh", "vitamin d", "uric acid", "crp"]
  };

  const PRESETS = {
    liver: ["Alanine Aminotransferase (ALT)", "Aspartate Aminotransferase (AST)", "Bilirubin Total", "Alkaline Phosphatase", "Albumin"],
    lipids: ["Cholesterol", "LDL Cholesterol Calculated", "HDL Cholesterol", "Non-HDL Cholesterol", "Triglycerides"],
    cbc: ["Hemoglobin (Hgb)", "White Blood Cell Count (WBC)", "Platelets", "Neutrophils (Absolute)", "Lymphocytes (Absolute)"],
    renal: ["Creatinine", "eGFR", "Sodium", "Potassium", "Calcium"]
  };

  const state = {
    raw: window.MEDICAL_RECORDS_DATA || null,
    dateRange: "all", // all | 2y | 1y | 6m
    activeTab: "overview",
    bloodSearch: "",
    bloodCategory: "all",
    selectedTests: new Set(["Alanine Aminotransferase (ALT)", "Bilirubin Total"]),
    plotMode: "stacked", // stacked | normalized
    overlayHospital: false,
    overlayMeds: false,
    medsView: "grouped",
    visitsType: "all"
  };

  // ---------- Utilities ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getCutoffDate() {
    if (state.dateRange === "all" || !state.raw) return null;
    const allDates = [
      ...(state.raw.blood_tests || []).map(r => r.date),
      ...(state.raw.hospital_visits || []).map(r => r.date),
      ...(state.raw.health_visits || []).map(r => r.date),
      ...(state.raw.medications || []).map(r => r.date)
    ].filter(Boolean).sort();
    const maxStr = allDates[allDates.length - 1] || new Date().toISOString().slice(0, 10);
    const maxD = new Date(maxStr + "T00:00:00");
    if (state.dateRange === "6m") maxD.setMonth(maxD.getMonth() - 6);
    else if (state.dateRange === "1y") maxD.setFullYear(maxD.getFullYear() - 1);
    else if (state.dateRange === "2y") maxD.setFullYear(maxD.getFullYear() - 2);
    return maxD.toISOString().slice(0, 10);
  }

  function inRange(dateStr) {
    const cutoff = getCutoffDate();
    if (!cutoff || !dateStr) return true;
    return dateStr >= cutoff;
  }

  function categorizeTest(name) {
    const lower = name.toLowerCase();
    for (const [cat, kws] of Object.entries(CATEGORY_RULES)) {
      if (kws.some(kw => lower.includes(kw))) return cat;
    }
    return "other";
  }

  function groupBloodTests(rows) {
    const map = new Map();
    for (const r of rows) {
      if (!inRange(r.date)) continue;
      if (!map.has(r.canonical_test)) map.set(r.canonical_test, []);
      map.get(r.canonical_test).push(r);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => (a.date + a.datetime_utc).localeCompare(b.date + b.datetime_utc));
    }
    return map;
  }

  function showTooltip(html, clientX, clientY) {
    const tip = $("#chart-tooltip");
    tip.innerHTML = html;
    tip.style.display = "block";
    const pad = 14;
    const rect = tip.getBoundingClientRect();
    let left = clientX + pad;
    let top = clientY + pad;
    if (left + rect.width > window.innerWidth - 10) left = clientX - rect.width - pad;
    if (top + rect.height > window.innerHeight - 10) top = clientY - rect.height - pad;
    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${Math.max(8, top)}px`;
  }

  function hideTooltip() {
    $("#chart-tooltip").style.display = "none";
  }

  // ---------- Theme & Init ----------
  function initTheme() {
    const saved = localStorage.getItem("mr_theme") || "light";
    document.documentElement.setAttribute("data-theme", saved);
    updateThemeIcon(saved);
    $("#theme-toggle").addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme");
      const next = cur === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("mr_theme", next);
      updateThemeIcon(next);
    });
  }

  function updateThemeIcon(theme) {
    $("#theme-icon-moon").style.display = theme === "dark" ? "none" : "block";
    $("#theme-icon-sun").style.display = theme === "dark" ? "block" : "none";
  }

  function init() {
    initTheme();
    bindEvents();

    if (!state.raw) {
      $("#patient-meta").textContent = "No embedded data found. Use 'Import CSV/JSON' to load records.";
      return;
    }
    renderAll();
  }

  function bindEvents() {
    // Tabs
    $$(".nav-tab").forEach(btn => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // Global date range
    $$(".date-range-group .pill-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        $$(".date-range-group .pill-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        state.dateRange = btn.dataset.range;
        renderAll();
      });
    });

    // File import (CSV or JSON)
    $("#file-input").addEventListener("change", handleFileImport);

    // Blood tests controls
    $("#blood-search").addEventListener("input", e => {
      state.bloodSearch = e.target.value.trim().toLowerCase();
      renderBloodSidebar();
    });

    $$("#blood-category-pills .pill-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        $$("#blood-category-pills .pill-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        state.bloodCategory = btn.dataset.cat;
        renderBloodSidebar();
      });
    });

    $$(".preset-bar .link-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.preset;
        state.selectedTests.clear();
        if (key !== "clear" && PRESETS[key]) {
          const grouped = groupBloodTests(state.raw.blood_tests || []);
          PRESETS[key].forEach(name => {
            if (grouped.has(name)) state.selectedTests.add(name);
          });
        }
        renderBloodSidebar();
        renderBloodChartsAndTable();
      });
    });

    $$("#plot-mode-toggle .seg-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        $$("#plot-mode-toggle .seg-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        state.plotMode = btn.dataset.mode;
        renderBloodChartsAndTable();
      });
    });

    $("#overlay-hospital").addEventListener("change", e => {
      state.overlayHospital = e.target.checked;
      renderBloodChartsAndTable();
    });
    $("#overlay-meds").addEventListener("change", e => {
      state.overlayMeds = e.target.checked;
      renderBloodChartsAndTable();
    });
    $("#export-blood-csv").addEventListener("click", exportFilteredBloodCSV);

    // Timeline filters
    $("#timeline-search").addEventListener("input", renderTimeline);
    $$("#timeline-type-filters input").forEach(cb => cb.addEventListener("change", renderTimeline));

    // Meds
    $("#meds-search").addEventListener("input", renderMedications);
    $$("#meds-view-toggle .seg-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        $$("#meds-view-toggle .seg-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        state.medsView = btn.dataset.view;
        renderMedications();
      });
    });

    // Visits
    $("#visits-search").addEventListener("input", renderVisits);
    $$("#visits-type-toggle .seg-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        $$("#visits-type-toggle .seg-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        state.visitsType = btn.dataset.vtype;
        renderVisits();
      });
    });

    // Imaging
    $("#imaging-search").addEventListener("input", renderImaging);
    $("#imaging-only-reports").addEventListener("change", renderImaging);

    // Modal
    $("#modal-close").addEventListener("click", () => $("#report-modal").style.display = "none");
    $("#report-modal").addEventListener("click", e => {
      if (e.target.id === "report-modal") $("#report-modal").style.display = "none";
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") $("#report-modal").style.display = "none";
    });
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    $$(".nav-tab").forEach(t => t.classList.toggle("active", t.dataset.tab === tabId));
    $$(".tab-panel").forEach(p => p.classList.toggle("active", p.id === `tab-${tabId}`));
  }

  function renderAll() {
    const d = state.raw;
    const p = d.patient || {};
    $("#patient-meta").textContent = `${p.name || "Patient"} • DOB: ${p.dob || "—"} • HCN: ${p.health_card || "—"} • Snapshot: ${d.generated_at || "—"}`;

    const groupedBlood = groupBloodTests(d.blood_tests || []);
    const meds = (d.medications || []).filter(r => inRange(r.date));
    const hosp = (d.hospital_visits || []).filter(r => inRange(r.date));
    const hv = (d.health_visits || []).filter(r => inRange(r.date));
    const img = (d.imaging || []).filter(r => inRange(r.date));
    const imm = (d.immunizations || []).filter(r => inRange(r.date));

    $("#badge-blood").textContent = groupedBlood.size;
    $("#badge-meds").textContent = meds.length;
    $("#badge-visits").textContent = hosp.length + hv.length;
    $("#badge-imaging").textContent = img.length;
    $("#badge-imm").textContent = (d.conditions || []).length + imm.length;

    renderOverview();
    renderBloodSidebar();
    renderBloodChartsAndTable();
    renderTimeline();
    renderMedications();
    renderVisits();
    renderImaging();
    renderImmunizationsAndConditions();
  }

  // ---------- 1. OVERVIEW ----------
  function renderOverview() {
    const d = state.raw;
    const blood = (d.blood_tests || []).filter(r => inRange(r.date));
    const grouped = groupBloodTests(d.blood_tests || []);
    const abnormalRows = blood.filter(r => r.flag === "HIGH" || r.flag === "LOW");
    const meds = (d.medications || []).filter(r => inRange(r.date));
    const hosp = (d.hospital_visits || []).filter(r => inRange(r.date));
    const hv = (d.health_visits || []).filter(r => inRange(r.date));
    const img = (d.imaging || []).filter(r => inRange(r.date));
    const edCount = hosp.filter(h => (h.category || "").toLowerCase().includes("emergency")).length;

    const kpis = [
      { label: "Blood Test Results", value: blood.length, sub: `${grouped.size} distinct tests`, tab: "blood-tests" },
      { label: "Out-of-Range Flags", value: abnormalRows.length, sub: blood.length ? `${Math.round((abnormalRows.length / blood.length) * 100)}% of results` : "—", tab: "blood-tests" },
      { label: "Medications", value: meds.length, sub: `${new Set(meds.map(m => m.title.split(" ")[0])).size} distinct drugs`, tab: "medications" },
      { label: "Hospital & ED Visits", value: hosp.length, sub: `${edCount} Emergency Dept`, tab: "visits" },
      { label: "Primary Care Visits", value: hv.length, sub: "Consultations", tab: "visits" },
      { label: "Diagnostic Imaging", value: img.length, sub: `${img.filter(i => i.report_text).length} full reports`, tab: "imaging" }
    ];

    $("#overview-kpis").innerHTML = kpis.map(k => `
      <div class="kpi-card" data-jump="${k.tab}">
        <div class="kpi-label">${esc(k.label)}</div>
        <div class="kpi-value">${k.value}</div>
        <div class="kpi-sub">${esc(k.sub)}</div>
      </div>
    `).join("");

    $$("#overview-kpis .kpi-card").forEach(el => {
      el.addEventListener("click", () => switchTab(el.dataset.jump));
    });

    // Latest abnormal tests
    const latestAbnormal = [];
    for (const [name, rows] of grouped.entries()) {
      const last = rows[rows.length - 1];
      if (last && (last.flag === "HIGH" || last.flag === "LOW")) {
        latestAbnormal.push({ name, last, count: rows.length });
      }
    }
    latestAbnormal.sort((a, b) => b.last.date.localeCompare(a.last.date));

    const abEl = $("#overview-abnormal-list");
    if (!latestAbnormal.length) {
      abEl.innerHTML = `<div class="empty-state">No out-of-range latest results in this date range.</div>`;
    } else {
      abEl.innerHTML = latestAbnormal.map(item => `
        <div class="abnormal-item" data-test="${esc(item.name)}">
          <div>
            <div style="font-weight:600;font-size:0.86rem;">${esc(item.name)}</div>
            <div class="muted small">${esc(item.last.date)} • Ref: ${esc(item.last.ref_range_raw || "—")} (${item.count} results)</div>
          </div>
          <div style="text-align:right;">
            <div style="font-weight:700;">${esc(item.last.raw_value)} ${esc(item.last.unit)}</div>
            <span class="flag-pill flag-${item.last.flag}">${item.last.flag}</span>
          </div>
        </div>
      `).join("");

      $$("#overview-abnormal-list .abnormal-item").forEach(el => {
        el.addEventListener("click", () => {
          state.selectedTests = new Set([el.dataset.test]);
          switchTab("blood-tests");
          renderBloodSidebar();
          renderBloodChartsAndTable();
        });
      });
    }

    // Activity chart
    renderActivityChart();

    // Upcoming appointments
    const appts = d.appointments || [];
    $("#overview-appointments").innerHTML = appts.length
      ? appts.map(a => `
          <div class="condition-card">
            <div style="font-weight:700;">${esc(a.title)}</div>
            <div class="muted small">${esc(a.datetime_local || a.date)} • ${esc(a.category)}</div>
            ${Object.entries(a.meta || {}).map(([k, v]) => `<div class="small" style="margin-top:3px;"><strong>${esc(k)}:</strong> ${esc(v)}</div>`).join("")}
          </div>
        `).join("")
      : `<div class="empty-state">No upcoming appointments.</div>`;

    // Recent records
    const recent = buildTimelineEvents().slice(0, 8);
    $("#overview-recent").innerHTML = recent.map(ev => `
      <div style="display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-bottom:1px solid var(--border);font-size:0.83rem;">
        <div>
          <span class="type-badge type-${ev.type}">${esc(ev.typeLabel)}</span>
          <strong style="margin-left:6px;">${esc(ev.title)}</strong>
          <div class="muted small">${esc(ev.subtitle)}</div>
        </div>
        <div class="muted small" style="white-space:nowrap;">${esc(ev.date)}</div>
      </div>
    `).join("");
  }

  function renderActivityChart() {
    const d = state.raw;
    const months = new Map();
    const addMonth = (dateStr, key) => {
      if (!dateStr || !inRange(dateStr)) return;
      const ym = dateStr.slice(0, 7);
      if (!months.has(ym)) months.set(ym, { lab: 0, primary: 0, hospital: 0, meds: 0, imaging: 0 });
      months.get(ym)[key]++;
    };

    // Count unique lab panel dates (record_id) so one panel isn't counted 20x
    const seenLabIds = new Set();
    for (const r of (d.blood_tests || [])) {
      if (!seenLabIds.has(r.record_id)) {
        seenLabIds.add(r.record_id);
        addMonth(r.date, "lab");
      }
    }
    (d.health_visits || []).forEach(r => addMonth(r.date, "primary"));
    (d.hospital_visits || []).forEach(r => addMonth(r.date, "hospital"));
    (d.medications || []).forEach(r => addMonth(r.date, "meds"));
    (d.imaging || []).forEach(r => addMonth(r.date, "imaging"));

    const keys = Array.from(months.keys()).sort();
    const series = [
      { key: "lab", label: "Lab Reports", color: "#2563eb" },
      { key: "primary", label: "Primary Care", color: "#0d9488" },
      { key: "hospital", label: "Hospital/ED", color: "#dc2626" },
      { key: "meds", label: "Medications", color: "#7c3aed" },
      { key: "imaging", label: "Imaging", color: "#d97706" }
    ];

    $("#activity-legend").innerHTML = series.map(s =>
      `<span><span class="legend-dot" style="background:${s.color}"></span>${s.label}</span>`
    ).join("");

    const box = $("#overview-activity-chart");
    if (!keys.length) {
      box.innerHTML = `<div class="empty-state">No activity data in range.</div>`;
      return;
    }

    const W = 720, H = 250, padL = 36, padR = 12, padT = 14, padB = 34;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const maxTotal = Math.max(1, ...keys.map(k => {
      const m = months.get(k);
      return m.lab + m.primary + m.hospital + m.meds + m.imaging;
    }));
    const barW = Math.max(4, Math.min(22, plotW / keys.length - 2));

    let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;
    // Y gridlines
    for (let i = 0; i <= 4; i++) {
      const val = Math.round((maxTotal * i) / 4);
      const y = padT + plotH - (plotH * i) / 4;
      svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="3,3"/>`;
      svg += `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="var(--text-muted)">${val}</text>`;
    }

    keys.forEach((ym, idx) => {
      const m = months.get(ym);
      const x = padL + (idx + 0.5) * (plotW / keys.length) - barW / 2;
      let yCur = padT + plotH;
      const tipParts = [`<strong>${ym}</strong>`];
      series.forEach(s => {
        const v = m[s.key];
        if (!v) return;
        const bh = (v / maxTotal) * plotH;
        yCur -= bh;
        tipParts.push(`${s.label}: ${v}`);
        svg += `<rect class="act-bar" data-tip="${esc(tipParts.join("<br>"))}" x="${x.toFixed(1)}" y="${yCur.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" fill="${s.color}" rx="1.5"/>`;
      });
      if (keys.length <= 18 || idx % Math.ceil(keys.length / 10) === 0) {
        svg += `<text x="${(x + barW / 2).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10" fill="var(--text-muted)">${ym}</text>`;
      }
    });
    svg += `</svg>`;
    box.innerHTML = svg;

    $$(".act-bar", box).forEach(el => {
      el.addEventListener("mousemove", e => showTooltip(el.dataset.tip, e.clientX, e.clientY));
      el.addEventListener("mouseleave", hideTooltip);
    });
  }

  // ---------- 2. BLOOD TESTS ----------
  function renderBloodSidebar() {
    const grouped = groupBloodTests(state.raw.blood_tests || []);
    const listEl = $("#blood-test-list");

    const items = [];
    for (const [name, rows] of grouped.entries()) {
      const last = rows[rows.length - 1];
      const cat = categorizeTest(name);
      if (state.bloodSearch && !name.toLowerCase().includes(state.bloodSearch)) continue;
      if (state.bloodCategory === "abnormal") {
        if (last.flag !== "HIGH" && last.flag !== "LOW") continue;
      } else if (state.bloodCategory !== "all" && cat !== state.bloodCategory) {
        continue;
      }
      items.push({ name, rows, last });
    }
    items.sort((a, b) => a.name.localeCompare(b.name));

    if (!items.length) {
      listEl.innerHTML = `<div class="empty-state">No tests match your filter.</div>`;
      return;
    }

    listEl.innerHTML = items.map(({ name, rows, last }) => {
      const selected = state.selectedTests.has(name);
      const flag = last.flag || "NONE";
      return `
        <div class="test-item ${selected ? "selected" : ""}" data-test="${esc(name)}">
          <input type="checkbox" ${selected ? "checked" : ""} aria-label="Select ${esc(name)}" />
          <div class="test-item-info">
            <div class="test-item-name" title="${esc(name)}">${esc(name)}</div>
            <div class="test-item-sub">
              <span>${rows.length} pts • ${esc(last.date)}</span>
              <span><strong>${esc(last.raw_value)}</strong> ${esc(last.unit)}</span>
            </div>
          </div>
          <span class="flag-pill flag-${flag}">${flag === "NONE" ? "—" : flag}</span>
        </div>
      `;
    }).join("");

    $$(".test-item", listEl).forEach(el => {
      el.addEventListener("click", e => {
        const name = el.dataset.test;
        if (state.selectedTests.has(name)) state.selectedTests.delete(name);
        else state.selectedTests.add(name);
        renderBloodSidebar();
        renderBloodChartsAndTable();
      });
    });
  }

  function renderBloodChartsAndTable() {
    const grouped = groupBloodTests(state.raw.blood_tests || []);
    const selected = Array.from(state.selectedTests).filter(n => grouped.has(n));
    const container = $("#blood-charts-container");

    if (!selected.length) {
      container.innerHTML = `<div class="card empty-state">Select one or more blood tests from the sidebar (or click a preset like <strong>Liver Panel</strong>) to plot their trends.</div>`;
      $("#blood-table-subtitle").textContent = "No tests selected";
      $("#blood-data-table tbody").innerHTML = "";
      return;
    }

    const hospitalEvents = state.overlayHospital
      ? (state.raw.hospital_visits || []).filter(h => inRange(h.date))
      : [];
    const medEvents = state.overlayMeds
      ? getUniqueMedStarts().filter(m => inRange(m.date))
      : [];

    if (state.plotMode === "normalized") {
      container.innerHTML = renderNormalizedChartCard(selected, grouped, hospitalEvents, medEvents);
    } else {
      container.innerHTML = selected.map((name, i) =>
        renderSingleTestChartCard(name, grouped.get(name), PALETTE[i % PALETTE.length], hospitalEvents, medEvents)
      ).join("");
    }

    // Bind SVG tooltips & export
    $$(".plot-pt", container).forEach(pt => {
      pt.addEventListener("mousemove", e => showTooltip(pt.dataset.tip, e.clientX, e.clientY));
      pt.addEventListener("mouseleave", hideTooltip);
    });
    $$(".overlay-marker", container).forEach(mk => {
      mk.addEventListener("mousemove", e => showTooltip(mk.dataset.tip, e.clientX, e.clientY));
      mk.addEventListener("mouseleave", hideTooltip);
    });
    $$(".btn-save-svg", container).forEach(btn => {
      btn.addEventListener("click", () => {
        const svgEl = btn.closest(".chart-card").querySelector("svg");
        if (!svgEl) return;
        const blob = new Blob([svgEl.outerHTML], { type: "image/svg+xml;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${btn.dataset.filename || "blood-test-chart"}.svg`;
        a.click();
        URL.revokeObjectURL(url);
      });
    });

    // Render table
    const allSelectedRows = selected.flatMap(n => grouped.get(n))
      .sort((a, b) => (b.date + b.datetime_utc).localeCompare(a.date + a.datetime_utc));

    $("#blood-table-subtitle").textContent = `Showing ${allSelectedRows.length} measurements across ${selected.length} test(s)`;
    $("#blood-data-table tbody").innerHTML = allSelectedRows.map(r => `
      <tr>
        <td style="white-space:nowrap;">${esc(r.date)}</td>
        <td><strong>${esc(r.canonical_test)}</strong></td>
        <td><strong>${esc(r.raw_value)}</strong></td>
        <td>${esc(r.unit)}</td>
        <td>${esc(r.ref_range_raw || "—")}</td>
        <td><span class="flag-pill flag-${r.flag || "NONE"}">${r.flag || "—"}</span></td>
        <td>${esc(r.lab_location)}</td>
        <td>${esc(r.ordering_provider)}</td>
      </tr>
    `).join("");
  }

  function getUniqueMedStarts() {
    const seen = new Map();
    const sorted = [...(state.raw.medications || [])].sort((a, b) => a.date.localeCompare(b.date));
    for (const m of sorted) {
      const base = (m.title || "").split(" ")[0];
      if (base && !seen.has(base)) {
        seen.set(base, { date: m.date, label: m.title });
      }
    }
    return Array.from(seen.values());
  }

  function renderSingleTestChartCard(name, rows, color, hospitalEvents, medEvents) {
    const numericRows = rows.filter(r => r.numeric_value !== "" && r.numeric_value !== null && !isNaN(Number(r.numeric_value)));
    if (!numericRows.length) {
      return `
        <div class="chart-card">
          <div class="card-header">
            <div><h2>${esc(name)}</h2><p class="muted">Qualitative / non-numeric results (${rows.length} entries)</p></div>
          </div>
          <div class="empty-state">No numeric values to plot. See measurements table below.</div>
        </div>
      `;
    }

    const vals = numericRows.map(r => Number(r.numeric_value));
    const lows = numericRows.map(r => r.ref_low).filter(v => v !== "" && v !== null).map(Number);
    const highs = numericRows.map(r => r.ref_high).filter(v => v !== "" && v !== null).map(Number);
    const refLow = lows.length ? Math.min(...lows) : null;
    const refHigh = highs.length ? Math.max(...highs) : null;

    const unit = numericRows.find(r => r.unit)?.unit || "";
    const minV = Math.min(...vals, refLow ?? Infinity);
    const maxV = Math.max(...vals, refHigh ?? -Infinity);
    const span = maxV - minV || Math.abs(maxV) * 0.2 || 1;
    const yMin = minV - span * 0.12;
    const yMax = maxV + span * 0.14;

    const latest = numericRows[numericRows.length - 1];
    const prev = numericRows.length > 1 ? numericRows[numericRows.length - 2] : null;
    const delta = prev ? (Number(latest.numeric_value) - Number(prev.numeric_value)) : null;

    const W = 860, H = 270, padL = 54, padR = 20, padT = 18, padB = 34;
    const plotW = W - padL - padR, plotH = H - padT - padB;

    const times = numericRows.map(r => new Date(r.date + "T00:00:00").getTime());
    const tMin = Math.min(...times);
    const tMax = Math.max(...times);
    const tSpan = tMax - tMin || 86400000 * 30;

    const xOf = t => padL + ((t - tMin) / tSpan) * plotW;
    const yOf = v => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

    let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;

    // Normal range band
    if (refLow !== null && refHigh !== null) {
      const yTop = yOf(refHigh);
      const yBot = yOf(refLow);
      svg += `<rect x="${padL}" y="${yTop.toFixed(1)}" width="${plotW}" height="${Math.max(1, yBot - yTop).toFixed(1)}" fill="rgba(22, 163, 74, 0.11)"/>`;
      svg += `<line x1="${padL}" y1="${yTop.toFixed(1)}" x2="${W - padR}" y2="${yTop.toFixed(1)}" stroke="rgba(22, 163, 74, 0.45)" stroke-dasharray="4,4"/>`;
      svg += `<line x1="${padL}" y1="${yBot.toFixed(1)}" x2="${W - padR}" y2="${yBot.toFixed(1)}" stroke="rgba(22, 163, 74, 0.45)" stroke-dasharray="4,4"/>`;
    } else if (refHigh !== null) {
      const yTop = yOf(refHigh);
      svg += `<line x1="${padL}" y1="${yTop.toFixed(1)}" x2="${W - padR}" y2="${yTop.toFixed(1)}" stroke="rgba(22, 163, 74, 0.55)" stroke-dasharray="4,4"/>`;
    } else if (refLow !== null) {
      const yBot = yOf(refLow);
      svg += `<line x1="${padL}" y1="${yBot.toFixed(1)}" x2="${W - padR}" y2="${yBot.toFixed(1)}" stroke="rgba(22, 163, 74, 0.55)" stroke-dasharray="4,4"/>`;
    }

    // Y axis grid
    for (let i = 0; i <= 4; i++) {
      const v = yMin + ((yMax - yMin) * i) / 4;
      const y = yOf(v);
      svg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-width="1"/>`;
      svg += `<text x="${padL - 7}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--text-muted)">${Number(v.toFixed(2))}</text>`;
    }

    // X axis labels
    const tickCount = Math.min(6, numericRows.length);
    for (let i = 0; i < tickCount; i++) {
      const t = tickCount === 1 ? tMin : tMin + (tSpan * i) / (tickCount - 1);
      const dStr = new Date(t).toISOString().slice(0, 10);
      const x = xOf(t);
      svg += `<text x="${x.toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="var(--text-muted)">${dStr}</text>`;
    }

    // Clinical overlays
    hospitalEvents.forEach(h => {
      const t = new Date(h.date + "T00:00:00").getTime();
      if (t < tMin || t > tMax) return;
      const x = xOf(t);
      const tip = `<strong>${esc(h.category)}</strong><br>${esc(h.date)}<br>${esc(h.location)}${h.reason ? "<br>Reason: " + esc(h.reason) : ""}`;
      svg += `<line class="overlay-marker" data-tip="${esc(tip)}" x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}" stroke="#dc2626" stroke-width="1.5" stroke-dasharray="2,3" opacity="0.7"/>`;
    });
    medEvents.forEach(m => {
      const t = new Date(m.date + "T00:00:00").getTime();
      if (t < tMin || t > tMax) return;
      const x = xOf(t);
      const tip = `<strong>Rx Start: ${esc(m.label)}</strong><br>${esc(m.date)}`;
      svg += `<line class="overlay-marker" data-tip="${esc(tip)}" x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}" stroke="#7c3aed" stroke-width="1.3" stroke-dasharray="2,3" opacity="0.65"/>`;
    });

    // Line path
    const pts = numericRows.map((r, idx) => [xOf(times[idx]), yOf(Number(r.numeric_value)), r]);
    if (pts.length > 1) {
      const pathD = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
      svg += `<path d="${pathD}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round"/>`;
    }

    // Data points
    pts.forEach(([x, y, r]) => {
      const ptColor = r.flag === "HIGH" ? "#dc2626" : r.flag === "LOW" ? "#d97706" : r.flag === "NORMAL" ? "#16a34a" : color;
      const tip = `<strong>${esc(name)}</strong><br>Date: ${esc(r.datetime_local || r.date)}<br>Value: <strong>${esc(r.raw_value)} ${esc(r.unit)}</strong> <span class="flag-pill flag-${r.flag || "NONE"}">${r.flag || "—"}</span><br>Ref: ${esc(r.ref_range_raw || "—")}<br>${esc(r.lab_location)}`;
      svg += `<circle class="plot-pt" data-tip="${esc(tip)}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.8" fill="${ptColor}" stroke="var(--surface)" stroke-width="1.6" style="cursor:pointer"/>`;
    });

    svg += `</svg>`;

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    return `
      <div class="chart-card">
        <div class="card-header">
          <div>
            <h2>${esc(name)} ${unit ? `<span class="muted small">(${esc(unit)})</span>` : ""}</h2>
            <div class="chart-stats-row">
              <span>Count: <strong>${numericRows.length}</strong></span>
              <span>Min: <strong>${Math.min(...vals)}</strong></span>
              <span>Max: <strong>${Math.max(...vals)}</strong></span>
              <span>Latest (${esc(latest.date)}): <strong>${esc(latest.raw_value)} ${esc(unit)}</strong> <span class="flag-pill flag-${latest.flag || "NONE"}">${latest.flag || "—"}</span></span>
              ${delta !== null ? `<span>vs Prev: <strong>${delta >= 0 ? "+" : ""}${Number(delta.toFixed(2))}</strong></span>` : ""}
              ${latest.ref_range_raw ? `<span>Ref: <strong>${esc(latest.ref_range_raw)}</strong></span>` : ""}
            </div>
          </div>
          <button class="btn btn-secondary btn-save-svg" data-filename="${esc(slug)}">Save SVG</button>
        </div>
        <div class="chart-box">${svg}</div>
      </div>
    `;
  }

  function renderNormalizedChartCard(selected, grouped, hospitalEvents, medEvents) {
    const seriesList = [];
    selected.forEach((name, idx) => {
      const rows = grouped.get(name).filter(r =>
        r.numeric_value !== "" && r.ref_low !== "" && r.ref_high !== "" && Number(r.ref_high) > Number(r.ref_low)
      );
      if (rows.length) {
        seriesList.push({
          name,
          color: PALETTE[idx % PALETTE.length],
          pts: rows.map(r => {
            const lo = Number(r.ref_low), hi = Number(r.ref_high), val = Number(r.numeric_value);
            return { ...r, pct: ((val - lo) / (hi - lo)) * 100, t: new Date(r.date + "T00:00:00").getTime() };
          })
        });
      }
    });

    if (!seriesList.length) {
      return `<div class="chart-card empty-state">Normalized overlay requires tests with both lower and upper reference bounds. Switch to <strong>Stacked Charts</strong> to view these tests.</div>`;
    }

    const allPts = seriesList.flatMap(s => s.pts);
    const tMin = Math.min(...allPts.map(p => p.t));
    const tMax = Math.max(...allPts.map(p => p.t));
    const tSpan = tMax - tMin || 86400000 * 30;
    const yMin = Math.min(0, ...allPts.map(p => p.pct)) - 15;
    const yMax = Math.max(100, ...allPts.map(p => p.pct)) + 15;

    const W = 860, H = 320, padL = 54, padR = 20, padT = 18, padB = 34;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const xOf = t => padL + ((t - tMin) / tSpan) * plotW;
    const yOf = v => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

    let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;
    // 0% to 100% normal band
    const y100 = yOf(100), y0 = yOf(0);
    svg += `<rect x="${padL}" y="${y100.toFixed(1)}" width="${plotW}" height="${Math.max(1, y0 - y100).toFixed(1)}" fill="rgba(22, 163, 74, 0.11)"/>`;
    svg += `<line x1="${padL}" y1="${y100.toFixed(1)}" x2="${W - padR}" y2="${y100.toFixed(1)}" stroke="rgba(22, 163, 74, 0.5)" stroke-dasharray="4,4"/>`;
    svg += `<line x1="${padL}" y1="${y0.toFixed(1)}" x2="${W - padR}" y2="${y0.toFixed(1)}" stroke="rgba(22, 163, 74, 0.5)" stroke-dasharray="4,4"/>`;

    for (let i = 0; i <= 4; i++) {
      const v = yMin + ((yMax - yMin) * i) / 4;
      const y = yOf(v);
      svg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--border)"/>`;
      svg += `<text x="${padL - 7}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--text-muted)">${Math.round(v)}%</text>`;
    }

    hospitalEvents.forEach(h => {
      const t = new Date(h.date + "T00:00:00").getTime();
      if (t >= tMin && t <= tMax) {
        const x = xOf(t);
        svg += `<line class="overlay-marker" data-tip="${esc(h.category + ' (' + h.date + ')')}" x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}" stroke="#dc2626" stroke-dasharray="2,3" opacity="0.7"/>`;
      }
    });

    seriesList.forEach(s => {
      if (s.pts.length > 1) {
        const pathD = s.pts.map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.t).toFixed(1)},${yOf(p.pct).toFixed(1)}`).join(" ");
        svg += `<path d="${pathD}" fill="none" stroke="${s.color}" stroke-width="2.2"/>`;
      }
      s.pts.forEach(p => {
        const tip = `<strong>${esc(s.name)}</strong><br>${esc(p.date)}: <strong>${esc(p.raw_value)} ${esc(p.unit)}</strong> (${Math.round(p.pct)}% of ref)<br>Ref: ${esc(p.ref_range_raw)}`;
        svg += `<circle class="plot-pt" data-tip="${esc(tip)}" cx="${xOf(p.t).toFixed(1)}" cy="${yOf(p.pct).toFixed(1)}" r="4.2" fill="${s.color}" stroke="var(--surface)" stroke-width="1.4"/>`;
      });
    });

    svg += `</svg>`;
    const legend = seriesList.map(s => `<span><span class="legend-dot" style="background:${s.color}"></span>${esc(s.name)}</span>`).join("");

    return `
      <div class="chart-card">
        <div class="card-header">
          <div>
            <h2>Normalized Comparison (% of Reference Range)</h2>
            <p class="muted">0% = Lower limit, 100% = Upper limit (green band = normal zone)</p>
          </div>
          <div class="legend-inline">${legend}</div>
        </div>
        <div class="chart-box">${svg}</div>
      </div>
    `;
  }

  function exportFilteredBloodCSV() {
    const grouped = groupBloodTests(state.raw.blood_tests || []);
    const selected = Array.from(state.selectedTests).filter(n => grouped.has(n));
    const rows = selected.flatMap(n => grouped.get(n));
    if (!rows.length) return;
    const cols = ["date", "datetime_local", "canonical_test", "raw_value", "unit", "ref_range_raw", "flag", "lab_location", "ordering_provider"];
    const lines = [cols.join(",")];
    rows.forEach(r => {
      lines.push(cols.map(c => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(","));
    });
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "filtered_blood_tests.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  // ---------- 3. UNIFIED TIMELINE ----------
  function buildTimelineEvents() {
    const d = state.raw;
    const events = [];

    // Group lab tests by record_id + date so timeline isn't flooded with 837 individual analytes
    const labGroups = new Map();
    for (const r of (d.blood_tests || [])) {
      if (!inRange(r.date)) continue;
      const key = `${r.date}|${r.lab_location}`;
      if (!labGroups.has(key)) labGroups.set(key, { date: r.date, loc: r.lab_location, count: 0, abnormal: 0, provider: r.ordering_provider });
      const g = labGroups.get(key);
      g.count++;
      if (r.flag === "HIGH" || r.flag === "LOW") g.abnormal++;
    }
    for (const g of labGroups.values()) {
      events.push({
        type: "lab",
        typeLabel: "Lab",
        date: g.date,
        title: `Blood Panel (${g.count} tests${g.abnormal ? `, ${g.abnormal} out of range` : ""})`,
        subtitle: `${g.loc}${g.provider ? " • Ordered by " + g.provider : ""}`,
        flag: g.abnormal ? "HIGH" : "NORMAL"
      });
    }

    (d.medications || []).filter(r => inRange(r.date)).forEach(m => {
      events.push({
        type: "medication",
        typeLabel: "Medication",
        date: m.date,
        title: m.title,
        subtitle: `${m.prescriber ? "Prescribed by " + m.prescriber : ""} ${m.directions ? "• " + m.directions : ""}`
      });
    });

    (d.hospital_visits || []).filter(r => inRange(r.date)).forEach(h => {
      events.push({
        type: "hospital",
        typeLabel: h.category || "Hospital",
        date: h.date,
        title: `${h.location || h.title}`,
        subtitle: `${h.provider ? h.provider + " • " : ""}${h.reason ? "Reason: " + h.reason : h.clinic || ""}`
      });
    });

    (d.health_visits || []).filter(r => inRange(r.date)).forEach(v => {
      events.push({
        type: "health_visit",
        typeLabel: "Primary Care",
        date: v.date,
        title: v.provider || v.title,
        subtitle: v.location || v.category
      });
    });

    (d.imaging || []).filter(r => inRange(r.date)).forEach(i => {
      events.push({
        type: "imaging",
        typeLabel: "Imaging",
        date: i.date,
        title: `${i.modality ? i.modality + " — " : ""}${i.body_part || i.title}`,
        subtitle: `${i.location || ""} ${i.report_text ? "• Full Report Available" : ""}`
      });
    });

    (d.immunizations || []).filter(r => inRange(r.date)).forEach(im => {
      events.push({
        type: "immunization",
        typeLabel: "Vaccine",
        date: im.date,
        title: `${im.agent} (${im.trade_name})`,
        subtitle: "VaxRecordNS"
      });
    });

    events.sort((a, b) => b.date.localeCompare(a.date));
    return events;
  }

  function renderTimeline() {
    const q = ($("#timeline-search").value || "").trim().toLowerCase();
    const enabledTypes = new Set($$("#timeline-type-filters input:checked").map(i => i.value));
    const all = buildTimelineEvents();
    $("#badge-timeline").textContent = all.length;

    const filtered = all.filter(ev => {
      if (!enabledTypes.has(ev.type)) return false;
      if (q && !(ev.title + " " + ev.subtitle + " " + ev.date).toLowerCase().includes(q)) return false;
      return true;
    });

    $("#timeline-count").textContent = `${filtered.length} events`;
    const listEl = $("#timeline-list");
    if (!filtered.length) {
      listEl.innerHTML = `<div class="card empty-state">No timeline events match your filters.</div>`;
      return;
    }

    listEl.innerHTML = filtered.slice(0, 300).map(ev => `
      <div class="timeline-item">
        <div style="font-weight:700;font-variant-numeric:tabular-nums;">${esc(ev.date)}</div>
        <div><span class="type-badge type-${ev.type}">${esc(ev.typeLabel)}</span></div>
        <div>
          <div style="font-weight:600;">${esc(ev.title)}</div>
          <div class="muted small">${esc(ev.subtitle)}</div>
        </div>
        <div>${ev.flag ? `<span class="flag-pill flag-${ev.flag}">${ev.flag === "HIGH" ? "Abnormal" : "Normal"}</span>` : ""}</div>
      </div>
    `).join("") + (filtered.length > 300 ? `<div class="card empty-state">Showing first 300 of ${filtered.length} events. Use search to narrow down.</div>` : "");
  }

  // ---------- 4. MEDICATIONS ----------
  function renderMedications() {
    const q = ($("#meds-search").value || "").trim().toLowerCase();
    const meds = (state.raw.medications || []).filter(m => {
      if (!inRange(m.date)) return false;
      if (q && !(m.title + " " + m.prescriber + " " + m.din + " " + m.directions).toLowerCase().includes(q)) return false;
      return true;
    });

    $("#meds-count").textContent = `${meds.length} records`;
    const container = $("#meds-container");

    if (!meds.length) {
      container.innerHTML = `<div class="card empty-state">No medications match your filter.</div>`;
      return;
    }

    if (state.medsView === "grouped") {
      const byDrug = new Map();
      meds.forEach(m => {
        const key = m.title || "Unknown";
        if (!byDrug.has(key)) byDrug.set(key, []);
        byDrug.get(key).push(m);
      });
      const cards = Array.from(byDrug.entries()).sort((a, b) => b[1][0].date.localeCompare(a[1][0].date));
      container.innerHTML = `<div class="meds-grid">${cards.map(([name, list]) => `
        <div class="med-card">
          <h3>${esc(name)}</h3>
          <div class="muted small">${list.length} dispense(s) • Latest: ${esc(list[0].date)} • Prescriber: ${esc(list[0].prescriber || "—")}</div>
          ${list[0].directions ? `<div class="small" style="margin-top:6px;">${esc(list[0].directions)}</div>` : ""}
          <div class="med-history-dates">
            ${list.map(x => `<span class="date-chip">${esc(x.date)}</span>`).join("")}
          </div>
        </div>
      `).join("")}</div>`;
    } else {
      container.innerHTML = `
        <div class="card"><div class="table-wrap"><table class="data-table">
          <thead><tr><th>Date</th><th>Medication</th><th>Strength</th><th>Prescriber</th><th>DIN</th><th>Directions</th></tr></thead>
          <tbody>
            ${meds.map(m => `
              <tr>
                <td style="white-space:nowrap;">${esc(m.date)}</td>
                <td><strong>${esc(m.title)}</strong></td>
                <td>${esc(m.strength)}</td>
                <td>${esc(m.prescriber)}</td>
                <td>${esc(m.din)}</td>
                <td>${esc(m.directions)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table></div></div>
      `;
    }
  }

  // ---------- 5. VISITS ----------
  function renderVisits() {
    const q = ($("#visits-search").value || "").trim().toLowerCase();
    const hosp = (state.raw.hospital_visits || []).filter(r => inRange(r.date)).map(r => ({
      ...r,
      vkind: (r.category || "").toLowerCase().includes("emergency") ? "ed" : "hospital"
    }));
    const prim = (state.raw.health_visits || []).filter(r => inRange(r.date)).map(r => ({
      ...r,
      vkind: "primary"
    }));

    const allVisits = [...hosp, ...prim].sort((a, b) => b.date.localeCompare(a.date));

    // Charts
    renderVisitsCharts(allVisits);

    const filtered = allVisits.filter(v => {
      if (state.visitsType !== "all" && v.vkind !== state.visitsType) return false;
      const hay = `${v.date} ${v.location} ${v.clinic} ${v.provider} ${v.reason} ${v.category}`.toLowerCase();
      if (q && !hay.includes(q)) return false;
      return true;
    });

    $("#visits-count").textContent = `${filtered.length} visits`;
    $("#visits-table tbody").innerHTML = filtered.map(v => `
      <tr>
        <td style="white-space:nowrap;">${esc(v.datetime_local || v.date)}</td>
        <td><span class="type-badge type-${v.vkind === "primary" ? "health_visit" : "hospital"}">${esc(v.category || v.vkind)}</span></td>
        <td><strong>${esc(v.location || "—")}</strong>${v.clinic ? `<div class="muted small">${esc(v.clinic)}</div>` : ""}</td>
        <td>${esc(v.provider || "—")}</td>
        <td>${esc(v.reason || v.disposition || "—")}</td>
      </tr>
    `).join("");
  }

  function renderVisitsCharts(allVisits) {
    // Year chart
    const byYear = new Map();
    allVisits.forEach(v => {
      const yr = (v.date || "").slice(0, 4);
      if (!yr) return;
      if (!byYear.has(yr)) byYear.set(yr, { ed: 0, hospital: 0, primary: 0 });
      byYear.get(yr)[v.vkind]++;
    });
    const years = Array.from(byYear.keys()).sort();
    const yBox = $("#visits-year-chart");
    if (!years.length) {
      yBox.innerHTML = `<div class="empty-state">No visits in range.</div>`;
    } else {
      const W = 460, H = 200, padL = 34, padR = 12, padT = 12, padB = 28;
      const plotW = W - padL - padR, plotH = H - padT - padB;
      const maxY = Math.max(1, ...years.map(y => {
        const o = byYear.get(y);
        return o.ed + o.hospital + o.primary;
      }));
      const bw = Math.min(38, plotW / years.length - 8);
      let svg = `<svg viewBox="0 0 ${W} ${H}">`;
      years.forEach((yr, i) => {
        const o = byYear.get(yr);
        const x = padL + (i + 0.5) * (plotW / years.length) - bw / 2;
        let yCur = padT + plotH;
        [["primary", "#0d9488"], ["hospital", "#2563eb"], ["ed", "#dc2626"]].forEach(([k, col]) => {
          if (!o[k]) return;
          const h = (o[k] / maxY) * plotH;
          yCur -= h;
          svg += `<rect x="${x.toFixed(1)}" y="${yCur.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${col}" rx="2"/>`;
        });
        svg += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="var(--text-muted)">${yr}</text>`;
      });
      svg += `</svg>`;
      yBox.innerHTML = svg;
    }

    // Top locations horizontal bars
    const locCounts = new Map();
    allVisits.forEach(v => {
      const loc = v.location || "Unknown";
      locCounts.set(loc, (locCounts.get(loc) || 0) + 1);
    });
    const topLocs = Array.from(locCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const bBox = $("#visits-breakdown-chart");
    const maxL = topLocs[0]?.[1] || 1;
    bBox.innerHTML = topLocs.map(([loc, cnt]) => `
      <div style="margin-bottom:8px;">
        <div style="display:flex;justify-content:space-between;font-size:0.8rem;margin-bottom:3px;">
          <span>${esc(loc)}</span><strong>${cnt}</strong>
        </div>
        <div style="height:8px;border-radius:999px;background:var(--surface-2);overflow:hidden;">
          <div style="height:100%;width:${(cnt / maxL) * 100}%;background:var(--accent);border-radius:999px;"></div>
        </div>
      </div>
    `).join("");
  }

  // ---------- 6. IMAGING ----------
  function renderImaging() {
    const q = ($("#imaging-search").value || "").trim().toLowerCase();
    const onlyRep = $("#imaging-only-reports").checked;
    const list = (state.raw.imaging || []).filter(i => {
      if (!inRange(i.date)) return false;
      if (onlyRep && !i.report_text) return false;
      if (q && !(i.title + " " + i.modality + " " + i.body_part + " " + i.report_text + " " + i.location).toLowerCase().includes(q)) return false;
      return true;
    });

    $("#imaging-count").textContent = `${list.length} studies`;
    const grid = $("#imaging-grid");
    if (!list.length) {
      grid.innerHTML = `<div class="card empty-state">No imaging records match your filters.</div>`;
      return;
    }

    grid.innerHTML = list.map((i, idx) => `
      <div class="imaging-card">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
            <span class="type-badge type-imaging">${esc(i.modality || "Imaging")}</span>
            <span class="muted small">${esc(i.date)}</span>
          </div>
          <div style="font-weight:700;font-size:0.95rem;">${esc(i.body_part || i.title)}</div>
          <div class="muted small" style="margin-top:4px;">${esc(i.location || "—")} • Ordered by ${esc(i.ordering_provider || "—")}</div>
        </div>
        <div>
          ${i.report_text
            ? `<button class="btn open-report-btn" data-idx="${idx}">View Full Radiology Report</button>`
            : `<span class="muted small">No full report text archived</span>`}
        </div>
      </div>
    `).join("");

    $$(".open-report-btn", grid).forEach(btn => {
      btn.addEventListener("click", () => {
        const item = list[Number(btn.dataset.idx)];
        $("#modal-title").textContent = `${item.modality || "Imaging"} — ${item.body_part || item.title}`;
        $("#modal-subtitle").textContent = `${item.datetime_local || item.date} • ${item.location} • Ordered by ${item.ordering_provider}`;
        $("#modal-body").textContent = item.report_text;
        $("#report-modal").style.display = "grid";
      });
    });
  }

  // ---------- 7. IMMUNIZATIONS & CONDITIONS ----------
  function renderImmunizationsAndConditions() {
    const conds = state.raw.conditions || [];
    $("#conditions-list").innerHTML = conds.length
      ? conds.map(c => `
          <div class="condition-card">
            <div style="display:flex;justify-content:space-between;gap:8px;">
              <strong>${esc(c.condition)}</strong>
              <span class="flag-pill flag-NORMAL">${esc(c.status || "confirmed")}</span>
            </div>
            <div class="muted small" style="margin-top:3px;">Onset: ${esc(c.onset_date || "—")} • Recorded: ${esc(c.recorded_date || "—")}</div>
          </div>
        `).join("")
      : `<div class="empty-state">No conditions recorded.</div>`;

    const imms = state.raw.immunizations || [];
    $("#immunizations-table tbody").innerHTML = imms.map(im => `
      <tr>
        <td style="white-space:nowrap;">${esc(im.date_raw || im.date)}</td>
        <td><strong>${esc(im.agent)}</strong></td>
        <td>${esc(im.trade_name)}</td>
      </tr>
    `).join("");
  }

  // ---------- CSV / JSON IMPORT ----------
  function handleFileImport(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      if (file.name.toLowerCase().endsWith(".csv")) {
        const rows = parseCSV(text);
        if (!state.raw) {
          state.raw = { patient: { name: "Imported CSV" }, conditions: [], medications: [], hospital_visits: [], health_visits: [], imaging: [], appointments: [], immunizations: [] };
        }
        state.raw.blood_tests = rows;
        state.selectedTests = new Set(rows.length ? [rows[0].canonical_test] : []);
        renderAll();
        switchTab("blood-tests");
      } else if (file.name.toLowerCase().endsWith(".json")) {
        try {
          const parsed = JSON.parse(text);
          if (parsed.blood_tests) {
            state.raw = parsed;
            renderAll();
          } else {
            alert("Imported JSON does not match the Medical Records bundle schema. Run build_records.py to generate records_data.js.");
          }
        } catch (err) {
          alert("Invalid JSON file: " + err.message);
        }
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function parseCSV(text) {
    const lines = text.split(/\r?\n/).filter(l => l.trim());
    if (lines.length < 2) return [];
    const splitLine = line => {
      const out = [];
      let cur = "", inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
          else inQ = !inQ;
        } else if (ch === "," && !inQ) {
          out.push(cur); cur = "";
        } else cur += ch;
      }
      out.push(cur);
      return out;
    };
    const headers = splitLine(lines[0]);
    return lines.slice(1).map(l => {
      const vals = splitLine(l);
      const obj = {};
      headers.forEach((h, i) => obj[h] = vals[i] ?? "");
      return obj;
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
