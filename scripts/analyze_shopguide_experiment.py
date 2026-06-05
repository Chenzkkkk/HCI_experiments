# -*- coding: utf-8 -*-
"""Analyze ShopGuide-Pro experiment data and write CSV statistics only.

This script intentionally avoids generating Markdown/Word report text. It is
kept as a reproducible analysis utility for the HCI experiment data collected
by the web application.
"""

from __future__ import annotations

import argparse
import csv
from pathlib import Path
from typing import Iterable, List, Tuple

import numpy as np
import pandas as pd
from scipy import stats


TASK_ORDER = ["T1", "T2", "T3"]
TASK_LABELS = {
    "T1": "T1 无辅助搜索",
    "T2": "T2 聊天式导购",
    "T3": "T3 空间型导购",
}

SURVEY_METRICS = ["ease", "confidence", "workload", "usefulness"]
TASK_METRICS = [
    "duration_s",
    "duration_adjusted_s",
    "score",
    "discounted_success",
    "matchedCandidateRank",
    "failureCount",
    "pageViews",
    "productClicks",
    "searchSubmits",
    "spatialSteps",
    "totalPageDwell_s",
]
BINARY_METRICS = ["success", "optimal"]

METRIC_LABELS = {
    "duration_s": "原始完成时间（秒）",
    "duration_adjusted_s": "校正完成时间（秒，T2/T3 + penalty）",
    "score": "候选匹配得分",
    "discounted_success": "折扣成功得分",
    "matchedCandidateRank": "命中候选排名",
    "failureCount": "失败/选错次数",
    "pageViews": "页面浏览数",
    "productClicks": "商品点击数",
    "searchSubmits": "搜索提交数",
    "spatialSteps": "空间引导步数",
    "totalPageDwell_s": "页面总停留时间（秒）",
    "ease": "寻找容易度",
    "confidence": "选择信心",
    "workload": "任务负荷",
    "usefulness": "辅助有用性",
    "success": "任务成功率",
    "optimal": "最优候选命中率",
}


def read_last_csv_row(path: Path) -> dict:
    if not path.exists():
        return {}
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    return rows[-1] if rows else {}


def parse_bool(value) -> float:
    text = str(value).strip().lower()
    return 1.0 if text in {"1", "true", "yes", "y", "是", "success"} else 0.0


def to_number(series: pd.Series) -> pd.Series:
    return pd.to_numeric(series, errors="coerce")


def discover_round_dirs(data_root: Path) -> List[Path]:
    dirs: list[Path] = []
    for task_id in TASK_ORDER:
        task_dir = data_root / task_id
        if not task_dir.exists():
            continue
        for child in task_dir.iterdir():
            if child.is_dir() and (child / "task-summary.csv").exists():
                dirs.append(child)
    return sorted(dirs)


def load_trials(data_root: Path, agent_penalty_sec: float) -> pd.DataFrame:
    rows: list[dict] = []
    for round_dir in discover_round_dirs(data_root):
        task_row = read_last_csv_row(round_dir / "task-summary.csv")
        survey_row = read_last_csv_row(round_dir / "survey-summary.csv")
        if not task_row:
            continue

        row = dict(task_row)
        for metric in SURVEY_METRICS:
            row[metric] = survey_row.get(metric, np.nan)
        row["survey_durationMs"] = survey_row.get("durationMs", np.nan)
        row["source_dir"] = str(round_dir)
        row["source_folder"] = round_dir.name
        row["has_survey"] = bool(survey_row)
        rows.append(row)

    if not rows:
        raise FileNotFoundError(f"No task-summary.csv found under {data_root}")

    df = pd.DataFrame(rows)

    for col in ["participantId", "taskId", "condition", "roundId", "needId", "selectedProductName"]:
        if col not in df.columns:
            df[col] = ""

    for col in [
        "success",
        "optimal",
        "score",
        "matchedCandidateRank",
        "failureCount",
        "pageViews",
        "productClicks",
        "searchSubmits",
        "spatialSteps",
        "durationMs",
        "totalPageDwellMs",
        *SURVEY_METRICS,
    ]:
        if col not in df.columns:
            df[col] = np.nan

    df["success"] = df["success"].map(parse_bool)
    df["optimal"] = df["optimal"].map(parse_bool)

    numeric_cols = [
        "score",
        "matchedCandidateRank",
        "failureCount",
        "pageViews",
        "productClicks",
        "searchSubmits",
        "spatialSteps",
        "durationMs",
        "totalPageDwellMs",
        *SURVEY_METRICS,
    ]
    for col in numeric_cols:
        df[col] = to_number(df[col])

    df["duration_s"] = df["durationMs"] / 1000.0
    df["totalPageDwell_s"] = df["totalPageDwellMs"] / 1000.0
    df["duration_adjusted_s"] = df["duration_s"] + np.where(df["taskId"].isin(["T2", "T3"]), agent_penalty_sec, 0.0)

    rank = df["matchedCandidateRank"].astype(float)
    rank_quality = np.maximum(0.35, 1.0 - 0.1 * (rank.fillna(99) - 1.0))
    df["discounted_success"] = np.where(df["success"] >= 1.0, rank_quality, 0.0)

    time_col = "timestamp" if "timestamp" in df.columns else "serverReceivedAt"
    if time_col in df.columns:
        df["_time_sort"] = pd.to_datetime(df[time_col], errors="coerce", utc=True)
    else:
        df["_time_sort"] = pd.NaT

    df = df.sort_values(["participantId", "taskId", "_time_sort", "source_folder"])
    df = df.drop_duplicates(["participantId", "taskId"], keep="last")

    complete = complete_participants(df)
    df = df[df["participantId"].isin(complete)].copy()
    df["task_label"] = df["taskId"].map(TASK_LABELS).fillna(df["taskId"])
    df["actual_order"] = (
        df.sort_values(["participantId", "_time_sort", "taskId"]).groupby("participantId").cumcount() + 1
    )
    return df.sort_values(["participantId", "actual_order", "taskId"]).reset_index(drop=True)


def complete_participants(df: pd.DataFrame) -> List[str]:
    counts = df.groupby("participantId")["taskId"].nunique()
    return sorted(counts[counts == len(TASK_ORDER)].index.tolist())


def wide_for_metric(df: pd.DataFrame, metric: str) -> pd.DataFrame:
    return df.pivot_table(index="participantId", columns="taskId", values=metric, aggfunc="first").reindex(columns=TASK_ORDER)


def describe_metrics(df: pd.DataFrame, metrics: Iterable[str]) -> pd.DataFrame:
    rows: list[dict] = []
    for metric in metrics:
        if metric not in df.columns:
            continue
        for task_id in TASK_ORDER:
            values = df.loc[df["taskId"] == task_id, metric].dropna()
            if values.empty:
                continue
            rows.append(
                {
                    "metric": metric,
                    "metric_label": METRIC_LABELS.get(metric, metric),
                    "taskId": task_id,
                    "task_label": TASK_LABELS.get(task_id, task_id),
                    "n": int(values.shape[0]),
                    "mean": float(values.mean()),
                    "sd": float(values.std(ddof=1)) if values.shape[0] > 1 else 0.0,
                    "median": float(values.median()),
                    "q1": float(values.quantile(0.25)),
                    "q3": float(values.quantile(0.75)),
                    "min": float(values.min()),
                    "max": float(values.max()),
                }
            )
    return pd.DataFrame(rows)


def describe_binary(df: pd.DataFrame, metrics: Iterable[str]) -> pd.DataFrame:
    rows: list[dict] = []
    for metric in metrics:
        for task_id in TASK_ORDER:
            values = df.loc[df["taskId"] == task_id, metric].dropna()
            if values.empty:
                continue
            count = int(values.sum())
            n = int(values.shape[0])
            rows.append(
                {
                    "metric": metric,
                    "metric_label": METRIC_LABELS.get(metric, metric),
                    "taskId": task_id,
                    "task_label": TASK_LABELS.get(task_id, task_id),
                    "n": n,
                    "count": count,
                    "rate": count / n if n else np.nan,
                }
            )
    return pd.DataFrame(rows)


def friedman_tests(df: pd.DataFrame, metrics: Iterable[str]) -> pd.DataFrame:
    rows: list[dict] = []
    for metric in metrics:
        wide = wide_for_metric(df, metric).dropna()
        if wide.shape[0] < 2:
            continue
        chi2, p = stats.friedmanchisquare(*(wide[col].values for col in TASK_ORDER))
        rows.append(
            {
                "metric": metric,
                "metric_label": METRIC_LABELS.get(metric, metric),
                "n": int(wide.shape[0]),
                "chi2": float(chi2),
                "df": len(TASK_ORDER) - 1,
                "p": float(p),
                "kendall_w": float(chi2 / (wide.shape[0] * (len(TASK_ORDER) - 1))),
            }
        )
    return pd.DataFrame(rows)


def holm_adjust(p_values: List[float]) -> List[float]:
    indexed = sorted(enumerate(p_values), key=lambda item: item[1])
    adjusted = [np.nan] * len(p_values)
    running_max = 0.0
    m = len(p_values)
    for rank, (idx, p_value) in enumerate(indexed):
        value = min(1.0, (m - rank) * p_value)
        running_max = max(running_max, value)
        adjusted[idx] = running_max
    return adjusted


def wilcoxon_pairwise(df: pd.DataFrame, metrics: Iterable[str]) -> pd.DataFrame:
    rows: list[dict] = []
    pairs = [("T1", "T2"), ("T1", "T3"), ("T2", "T3")]
    for metric in metrics:
        metric_rows: list[dict] = []
        wide = wide_for_metric(df, metric)
        for a, b in pairs:
            pair_df = wide[[a, b]].dropna()
            if pair_df.shape[0] < 2:
                continue
            diff = pair_df[b] - pair_df[a]
            non_zero = diff[diff != 0]
            if non_zero.empty:
                stat, p_value, rbc = 0.0, 1.0, 0.0
            else:
                stat, p_value = stats.wilcoxon(pair_df[a], pair_df[b], zero_method="wilcox", alternative="two-sided")
                ranks = stats.rankdata(np.abs(non_zero.values))
                pos = float(ranks[non_zero.values > 0].sum())
                neg = float(ranks[non_zero.values < 0].sum())
                rbc = (pos - neg) / (pos + neg) if (pos + neg) else 0.0
            metric_rows.append(
                {
                    "metric": metric,
                    "metric_label": METRIC_LABELS.get(metric, metric),
                    "comparison": f"{a} vs {b}",
                    "n": int(pair_df.shape[0]),
                    "mean_a": float(pair_df[a].mean()),
                    "mean_b": float(pair_df[b].mean()),
                    "mean_diff_b_minus_a": float(diff.mean()),
                    "wilcoxon_stat": float(stat),
                    "p": float(p_value),
                    "rank_biserial_r": float(rbc),
                }
            )
        adjusted = holm_adjust([float(row["p"]) for row in metric_rows])
        for row, p_holm in zip(metric_rows, adjusted):
            row["p_holm"] = p_holm
            rows.append(row)
    return pd.DataFrame(rows)


def cochran_q(matrix: np.ndarray) -> Tuple[float, float]:
    n, k = matrix.shape
    col_sum = matrix.sum(axis=0)
    row_sum = matrix.sum(axis=1)
    numerator = (k - 1) * (k * np.sum(col_sum**2) - np.sum(col_sum) ** 2)
    denominator = k * np.sum(row_sum) - np.sum(row_sum**2)
    if denominator == 0:
        return 0.0, 1.0
    q_stat = float(numerator / denominator)
    return q_stat, float(1.0 - stats.chi2.cdf(q_stat, k - 1))


def exact_mcnemar(a_vals: np.ndarray, b_vals: np.ndarray) -> Tuple[int, int, float]:
    a_success_b_fail = int(((a_vals == 1) & (b_vals == 0)).sum())
    a_fail_b_success = int(((a_vals == 0) & (b_vals == 1)).sum())
    discordant = a_success_b_fail + a_fail_b_success
    if discordant == 0:
        return a_success_b_fail, a_fail_b_success, 1.0
    p_value = stats.binomtest(min(a_success_b_fail, a_fail_b_success), discordant, 0.5).pvalue
    return a_success_b_fail, a_fail_b_success, float(p_value)


def binary_tests(df: pd.DataFrame, metrics: Iterable[str]) -> Tuple[pd.DataFrame, pd.DataFrame]:
    overall_rows: list[dict] = []
    pairwise_rows: list[dict] = []
    pairs = [("T1", "T2"), ("T1", "T3"), ("T2", "T3")]
    for metric in metrics:
        wide = wide_for_metric(df, metric).dropna().astype(int)
        if wide.shape[0] < 2:
            continue
        q_stat, p_value = cochran_q(wide[TASK_ORDER].values)
        overall_rows.append(
            {
                "metric": metric,
                "metric_label": METRIC_LABELS.get(metric, metric),
                "n": int(wide.shape[0]),
                "cochran_q": float(q_stat),
                "df": len(TASK_ORDER) - 1,
                "p": float(p_value),
            }
        )

        metric_rows: list[dict] = []
        for a, b in pairs:
            a_success_b_fail, a_fail_b_success, pair_p = exact_mcnemar(wide[a].values, wide[b].values)
            metric_rows.append(
                {
                    "metric": metric,
                    "metric_label": METRIC_LABELS.get(metric, metric),
                    "comparison": f"{a} vs {b}",
                    "n": int(wide.shape[0]),
                    "rate_a": float(wide[a].mean()),
                    "rate_b": float(wide[b].mean()),
                    "a_success_b_fail": a_success_b_fail,
                    "a_fail_b_success": a_fail_b_success,
                    "p": pair_p,
                }
            )
        adjusted = holm_adjust([float(row["p"]) for row in metric_rows])
        for row, p_holm in zip(metric_rows, adjusted):
            row["p_holm"] = p_holm
            pairwise_rows.append(row)
    return pd.DataFrame(overall_rows), pd.DataFrame(pairwise_rows)


def time_penalty_sensitivity(df: pd.DataFrame, penalties: Iterable[float]) -> pd.DataFrame:
    rows: list[dict] = []
    base = df.copy()
    for penalty in penalties:
        metric = f"duration_adjusted_{penalty:g}s"
        base[metric] = base["duration_s"] + np.where(base["taskId"].isin(["T2", "T3"]), penalty, 0.0)
        friedman = friedman_tests(base, [metric]).iloc[0]
        pairwise = wilcoxon_pairwise(base, [metric])
        for _, pair in pairwise.iterrows():
            rows.append(
                {
                    "agent_penalty_sec": float(penalty),
                    "friedman_chi2": float(friedman["chi2"]),
                    "friedman_p": float(friedman["p"]),
                    "kendall_w": float(friedman["kendall_w"]),
                    "comparison": pair["comparison"],
                    "mean_a": pair["mean_a"],
                    "mean_b": pair["mean_b"],
                    "mean_diff_b_minus_a": pair["mean_diff_b_minus_a"],
                    "p_holm": pair["p_holm"],
                    "rank_biserial_r": pair["rank_biserial_r"],
                }
            )
    return pd.DataFrame(rows)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-root", default="shopguide-data", help="Path to shopguide-data")
    parser.add_argument("--output-dir", default="analysis-output", help="Output directory")
    parser.add_argument(
        "--agent-time-penalty-sec",
        type=float,
        default=5.0,
        help="Seconds added to T2/T3 durations to compensate agent dialogue time",
    )
    args = parser.parse_args()

    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    df = load_trials(Path(args.data_root), args.agent_time_penalty_sec)
    metrics = [metric for metric in TASK_METRICS + SURVEY_METRICS if metric in df.columns]

    df.to_csv(output_dir / "cleaned_trials.csv", index=False, encoding="utf-8-sig")
    describe_metrics(df, metrics).to_csv(output_dir / "descriptives.csv", index=False, encoding="utf-8-sig")
    describe_binary(df, BINARY_METRICS).to_csv(output_dir / "binary_descriptives.csv", index=False, encoding="utf-8-sig")
    friedman_tests(df, metrics).to_csv(output_dir / "friedman_tests.csv", index=False, encoding="utf-8-sig")
    wilcoxon_pairwise(df, metrics).to_csv(output_dir / "pairwise_wilcoxon_holm.csv", index=False, encoding="utf-8-sig")
    binary_overall, binary_pairwise = binary_tests(df, BINARY_METRICS)
    binary_overall.to_csv(output_dir / "binary_tests.csv", index=False, encoding="utf-8-sig")
    binary_pairwise.to_csv(output_dir / "binary_pairwise_mcnemar_holm.csv", index=False, encoding="utf-8-sig")
    time_penalty_sensitivity(df, [0.0, 3.0, 5.0, 8.0]).to_csv(
        output_dir / "time_penalty_sensitivity.csv", index=False, encoding="utf-8-sig"
    )
    wide_for_metric(df, "duration_adjusted_s").to_csv(
        output_dir / "participant_wide_duration_adjusted.csv", encoding="utf-8-sig"
    )

    print(f"Loaded {df['participantId'].nunique()} complete participants, {df.shape[0]} trials.")
    print(f"CSV outputs written to {output_dir.resolve()}")


if __name__ == "__main__":
    main()
