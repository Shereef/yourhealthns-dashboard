"""CLI tool to list, inspect, and plot blood test history from blood_tests_log.csv."""

from __future__ import annotations

import argparse
import csv
from collections import defaultdict
from datetime import datetime
from pathlib import Path

DEFAULT_CSV = Path(__file__).resolve().parent / "output" / "blood_tests_log.csv"


def load_rows(csv_path: Path) -> dict[str, list[dict[str, str]]]:
    """Load blood test rows grouped by canonical_test."""
    if not csv_path.exists():
        fallback = Path(__file__).resolve().parent / "blood_tests_log.csv"
        if fallback.exists():
            csv_path = fallback
        else:
            raise FileNotFoundError(
                f"CSV file not found: {csv_path}. Run build_records.py first or pass --csv <path>."
            )
    grouped: dict[str, list[dict[str, str]]] = defaultdict(list)
    with csv_path.open("r", encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            grouped[row["canonical_test"]].append(row)
    return grouped


def print_test_table(test_name: str, rows: list[dict[str, str]]) -> None:
    """Print chronological history for a single test."""
    print(f"\n=== {test_name} ({len(rows)} results) ===")
    print(f"{'Date':<12} {'Value':<12} {'Unit':<16} {'Normal Range':<24} {'Flag':<8} {'Location'}")
    print("-" * 95)
    for r in rows:
        print(
            f"{r['date']:<12} {r['raw_value']:<12} {r['unit']:<16} "
            f"{r['ref_range_raw']:<24} {r['flag']:<8} {r['lab_location']}"
        )


def plot_tests(test_names: list[str], grouped: dict[str, list[dict[str, str]]], save_path: str | None) -> None:
    """Plot one or more tests over time with reference range shading."""
    try:
        import matplotlib.dates as mdates
        import matplotlib.pyplot as plt
    except ImportError:
        print("matplotlib is not installed. Install it with: pip install matplotlib")
        return

    n = len(test_names)
    fig, axes = plt.subplots(n, 1, figsize=(10, 4 * n), squeeze=False)
    for idx, name in enumerate(test_names):
        ax = axes[idx][0]
        rows = grouped.get(name, [])
        dates, vals, lows, highs = [], [], [], []
        unit = ""
        for r in rows:
            if not r["numeric_value"]:
                continue
            dates.append(datetime.strptime(r["date"], "%Y-%m-%d"))
            vals.append(float(r["numeric_value"]))
            if r["unit"]:
                unit = r["unit"]
            if r["ref_low"]:
                lows.append(float(r["ref_low"]))
            if r["ref_high"]:
                highs.append(float(r["ref_high"]))

        if not dates:
            ax.set_title(f"{name} (no numeric values)")
            continue

        ax.plot(dates, vals, marker="o", linewidth=2, label=name)
        if lows and highs:
            ax.axhspan(min(lows), max(highs), color="green", alpha=0.12, label="Normal Range")
        elif highs:
            ax.axhline(max(highs), color="green", linestyle="--", alpha=0.5, label=f"Upper Limit ({max(highs)})")
        elif lows:
            ax.axhline(min(lows), color="green", linestyle="--", alpha=0.5, label=f"Lower Limit ({min(lows)})")

        for d, v in zip(dates, vals):
            ax.annotate(f"{v:g}", (d, v), textcoords="offset points", xytext=(0, 6), ha="center", fontsize=8)

        ax.set_title(f"{name} ({unit})" if unit else name)
        ax.set_ylabel(unit or "Value")
        ax.xaxis.set_major_formatter(mdates.DateFormatter("%Y-%m-%d"))
        ax.grid(True, alpha=0.3)
        ax.legend(loc="best")

    fig.autofmt_xdate()
    plt.tight_layout()
    if save_path:
        plt.savefig(save_path, dpi=150)
        print(f"Saved plot to {save_path}")
    else:
        plt.show()


def main() -> None:
    parser = argparse.ArgumentParser(description="Inspect or plot blood test history.")
    parser.add_argument("tests", nargs="*", help="Test name(s) or substring(s) to inspect/plot")
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV, help="Path to blood_tests_log.csv")
    parser.add_argument("--list", action="store_true", help="List all available tests and counts")
    parser.add_argument("--table-only", action="store_true", help="Print table without opening plot window")
    parser.add_argument("--save", help="Save plot image to file (e.g. out.png) instead of showing GUI")
    args = parser.parse_args()

    grouped = load_rows(args.csv)
    if args.list or not args.tests:
        print(f"Available blood tests ({len(grouped)}):")
        for name in sorted(grouped):
            rows = grouped[name]
            latest = rows[-1]
            print(f"  - {name} ({len(rows)} results; latest {latest['date']}: {latest['raw_value']} {latest['unit']})")
        return

    matched_names: list[str] = []
    for query in args.tests:
        q = query.lower()
        exact = [k for k in grouped if k.lower() == q]
        if exact:
            matched_names.extend(exact)
        else:
            partial = [k for k in sorted(grouped) if q in k.lower()]
            if not partial:
                print(f"No test matching '{query}'")
            matched_names.extend(partial)

    matched_names = list(dict.fromkeys(matched_names))
    for name in matched_names:
        print_test_table(name, grouped[name])

    if matched_names and not args.table_only:
        plot_tests(matched_names, grouped, args.save)


if __name__ == "__main__":
    main()
