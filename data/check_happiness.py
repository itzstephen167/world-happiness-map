"""Check data/happiness.csv and data/happiness_history.csv before the site uses them.

Confirms that scores, years and regions are valid, that no country is listed twice, and that the
latest year in the history matches happiness.csv exactly. Exits with code 1 if anything is wrong.

Run from anywhere with plain Python 3 (no packages needed): python3 data/check_happiness.py
"""
import csv
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
LATEST = 2024
YEARS = set(range(2011, LATEST + 1)) - {2013}   # the report has no 2013 scores
REGIONS = {
    "Western Europe", "Central and Eastern Europe", "Commonwealth of Independent States",
    "North America and ANZ", "Latin America and Caribbean", "Middle East and North Africa",
    "Sub-Saharan Africa", "South Asia", "Southeast Asia", "East Asia",
}


def read(path, columns, problems):
    """Rows as (line number, dict) pairs, or none if the header is not what the site expects."""
    with path.open(newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != columns:
            problems.append(f"{path.name}: columns are {reader.fieldnames}, expected {columns}")
            return []
        rows = []
        for r in reader:
            # DictReader files extra cells under None and fills missing ones with None.
            if None in r or None in r.values():
                problems.append(f"{path.name} line {reader.line_num}: expected {len(columns)} values")
            else:
                rows.append((reader.line_num, r))
        return rows


def check_row(where, row, problems):
    """Checks shared by both files. Returns the score, or None if it is not a valid one."""
    if not row["country"] or row["country"] != row["country"].strip():
        problems.append(f"{where}: country name {row['country']!r} is empty or has stray spaces")
    # Exactly what build_happiness.py writes, which also rules out blanks, "nan" and negatives.
    if not re.fullmatch(r"[0-9]+\.[0-9]{3}", row["score"]) or not 0 < float(row["score"]) <= 10:
        problems.append(f"{where}: score {row['score']!r} for {row['country']} is not a 0-10 score with 3 decimals")
        return None
    return float(row["score"])


def main(folder=HERE):
    problems = []

    latest, regions_seen = {}, set()
    for line, r in read(folder / "happiness.csv", ["country", "score", "region"], problems):
        where = f"happiness.csv line {line}"
        score = check_row(where, r, problems)
        if r["region"] not in REGIONS:
            problems.append(f"{where}: unknown region {r['region']!r} for {r['country']}")
        if r["country"] in latest:
            problems.append(f"{where}: {r['country']} is listed twice")
        latest[r["country"]] = score
        regions_seen.add(r["region"])
    for region in sorted(REGIONS - regions_seen):
        problems.append(f"happiness.csv: no countries in {region}")

    history = {}
    for line, r in read(folder / "happiness_history.csv", ["country", "year", "score"], problems):
        where = f"happiness_history.csv line {line}"
        score = check_row(where, r, problems)
        if r["year"] not in map(str, YEARS):
            problems.append(f"{where}: unexpected year {r['year']!r} for {r['country']}")
            continue
        key = (r["country"], int(r["year"]))
        if key in history:
            problems.append(f"{where}: {key[0]} has two scores for {key[1]}")
        history[key] = score

    for year in sorted(YEARS - {y for _, y in history}):
        problems.append(f"happiness_history.csv: no scores at all for {year}")

    # Both files must tell the same story about the latest year.
    newest = {c: s for (c, y), s in history.items() if y == LATEST}
    for c in sorted(latest.keys() | newest.keys()):
        if c not in newest:
            problems.append(f"{c} is in happiness.csv but has no {LATEST} score in happiness_history.csv")
        elif c not in latest:
            problems.append(f"{c} has a {LATEST} score in happiness_history.csv but is not in happiness.csv")
        elif latest[c] != newest[c]:
            problems.append(f"{c}: happiness.csv says {latest[c]}, happiness_history.csv says {newest[c]} for {LATEST}")

    if problems:
        print(f"{len(problems)} problem{'' if len(problems) == 1 else 's'}:")
        print("\n".join(f"  - {p}" for p in problems))
        return 1
    print(f"OK: {len(latest)} countries in {len(REGIONS)} regions, {len(history)} yearly scores "
          f"from {min(YEARS)} to {LATEST} (no 2013), and both files agree on {LATEST}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
