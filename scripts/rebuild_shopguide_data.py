#!/usr/bin/env python3
"""Rebuild ShopGuide aggregate data files from existing run folders.

Use this after deleting invalid participant/run folders under shopguide-data.
The script rewrites aggregate files only:
  shopguide-data/events.ndjson
  shopguide-data/task-summary.csv
  shopguide-data/survey-summary.csv
  shopguide-data/T*/events.ndjson
  shopguide-data/T*/task-summary.csv
  shopguide-data/T*/survey-summary.csv

Run-level files are treated as the source of truth and are not modified.
"""

from __future__ import annotations

import argparse
import csv
from pathlib import Path
from typing import Dict, Iterable, List


TASK_HEADERS = [
    "serverReceivedAt",
    "timestamp",
    "participantId",
    "taskId",
    "condition",
    "recommendedOrderKey",
    "recommendedOrder",
    "sessionId",
    "roundId",
    "needId",
    "targetId",
    "selectedProductId",
    "selectedProductName",
    "success",
    "optimal",
    "score",
    "matchedCandidateRank",
    "acceptedCandidateIds",
    "terminalReason",
    "durationMs",
    "failureCount",
    "pageViews",
    "productClicks",
    "searchSubmits",
    "spatialSteps",
    "totalPageDwellMs",
    "currentPageDwellMs",
]

SURVEY_HEADERS = [
    "serverReceivedAt",
    "timestamp",
    "participantId",
    "taskId",
    "condition",
    "recommendedOrderKey",
    "recommendedOrder",
    "sessionId",
    "roundId",
    "needId",
    "selectedProductId",
    "selectedProductName",
    "ease",
    "confidence",
    "workload",
    "usefulness",
    "trust",
    "durationMs",
    "failureCount",
    "pageViews",
    "productClicks",
    "searchSubmits",
    "preferencePrompt",
    "preferenceWeights",
]


def run_dirs(condition_dir: Path) -> List[Path]:
    if not condition_dir.exists():
        return []
    result = []
    for child in condition_dir.iterdir():
        if not child.is_dir():
            continue
        if any((child / name).exists() for name in ("events.ndjson", "task-summary.csv", "survey-summary.csv")):
            result.append(child)
    return sorted(result, key=lambda path: path.name.lower())


def iter_event_lines(runs: Iterable[Path]) -> Iterable[str]:
    for run in runs:
        event_file = run / "events.ndjson"
        if not event_file.exists():
            continue
        with event_file.open("r", encoding="utf-8") as handle:
            for line in handle:
                line = line.rstrip("\n")
                if line:
                    yield line


def read_csv_rows(path: Path) -> Iterable[Dict[str, str]]:
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        return list(reader)


def write_events(path: Path, lines: List[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if lines:
        path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    else:
        path.write_text("", encoding="utf-8")


def write_csv(path: Path, headers: List[str], rows: List[Dict[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=headers, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow({key: row.get(key, "") for key in headers})


def rebuild(data_dir: Path) -> Dict[str, int]:
    condition_names = [name for name in ("T1", "T2", "T3", "unassigned") if (data_dir / name).exists()]
    all_events: List[str] = []
    all_tasks: List[Dict[str, str]] = []
    all_surveys: List[Dict[str, str]] = []
    run_count = 0

    for condition_name in condition_names:
        condition_dir = data_dir / condition_name
        runs = run_dirs(condition_dir)
        run_count += len(runs)

        condition_events = list(iter_event_lines(runs))
        condition_tasks: List[Dict[str, str]] = []
        condition_surveys: List[Dict[str, str]] = []
        for run in runs:
            condition_tasks.extend(read_csv_rows(run / "task-summary.csv"))
            condition_surveys.extend(read_csv_rows(run / "survey-summary.csv"))

        write_events(condition_dir / "events.ndjson", condition_events)
        write_csv(condition_dir / "task-summary.csv", TASK_HEADERS, condition_tasks)
        write_csv(condition_dir / "survey-summary.csv", SURVEY_HEADERS, condition_surveys)

        all_events.extend(condition_events)
        all_tasks.extend(condition_tasks)
        all_surveys.extend(condition_surveys)

    write_events(data_dir / "events.ndjson", all_events)
    write_csv(data_dir / "task-summary.csv", TASK_HEADERS, all_tasks)
    write_csv(data_dir / "survey-summary.csv", SURVEY_HEADERS, all_surveys)

    return {
        "conditions": len(condition_names),
        "runs": run_count,
        "events": len(all_events),
        "task_rows": len(all_tasks),
        "survey_rows": len(all_surveys),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", default="shopguide-data", help="Path to shopguide-data")
    args = parser.parse_args()
    stats = rebuild(Path(args.data_dir))
    print(
        "rebuilt data: "
        f"conditions={stats['conditions']} runs={stats['runs']} events={stats['events']} "
        f"task_rows={stats['task_rows']} survey_rows={stats['survey_rows']}"
    )


if __name__ == "__main__":
    main()
