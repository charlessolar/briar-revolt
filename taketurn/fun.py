#!/usr/bin/env python3
"""Measure the 7 Signs of Fun for Briar Revolt.

Standalone Python 3 (stdlib only). Supports two modes:
  1. Self-test verifying good passes and dull + pure-luck are rejected:
       python taketurn/fun.py --self-test
  2. Evaluate TakeTurn saved attempts OR headless Vitest JSON summaries:
       python taketurn/fun.py [--dir .taketurn/attempts] [--json-input path/to/runs.json]

Expected headless JSON schema (--json-input):
  A JSON array (or {"runs": [...]}) of run objects. Fields (camelCase or snake_case):
    version (str), player (str: lazy|newbie|newbie_plus1|good|choice_a|choice_b|
    shortcut|tuned|replay_swap), seed (int|str), level (int), won (bool),
    seconds (float), progress (0..1), roots (float), maxRoots (float),
    halfwayLead (-1..1), halfwayRootRatio (0..1), halfwayProgress (0..1),
    turnaround (bool), closeFinish (bool), unfairFailures (int),
    maxDeadTimeS (float), inputSequence (list[str]),
    firstThirdRootLoss (float), lastThirdRootLoss (float),
    firstThirdThreatRate (float), lastThirdThreatRate (float),
    firstThirdActionRate (float), lastThirdActionRate (float),
    branchFlipChanged (bool), branchPauseChanged (bool),
    branchOptimalChoice ("A"|"B"|null), replaySourceSeed (int|str|null),
    replayWon (bool|null).
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass, field
import difflib
import json
from pathlib import Path
import random
import statistics
import sys
from typing import Any, Iterable

# Thresholds (documented here so tuning stays transparent)
S1_MIN_CHOICE_MARGIN = 0.10
S1_MIN_FLIP_RATE = 0.15
S2_MIN_SKILL_MARGIN = 0.05
S2_MIN_NEWBIE_PROGRESS = 0.05
S2_MIN_NEWBIE_PLUS1_GAIN = 0.03
S3_MIN_WR = 0.25
S3_MAX_WR = 0.75
S3_MIN_RUNS = 4
S3_MAX_PREDICTABILITY = 0.80
S3_MIN_TURNAROUND = 0.05
S3_MAX_TURNAROUND = 0.80
S3_MIN_CLOSE_FINISH = 0.15
S4_MAX_DEAD_MEDIAN_S = 8.0
S4_MAX_DEAD_WORST_S = 12.0
S5_MIN_DIVERSITY = 0.15
S5_MIN_REPLAY_DROP = 0.25
S6_MIN_SHORTCUT_GAP = 0.15
S7_MIN_ESCALATION_RATIO = 1.15
S7_MIN_HP_COST_DELTA = 0.15

ACTIVE_PLAYER_ORDER = (
    "lazy",
    "newbie",
    "newbie_plus1",
    "tuned",
    "good",
    "choice_a",
    "choice_b",
    "shortcut",
    "replay_swap",
)


@dataclass
class RunRecord:
    run_id: str
    version: str
    player: str
    seed: Any
    level: int = 1
    won: bool = False
    seconds: float = 0.0
    progress: float = 0.0
    roots: float = 0.0
    max_roots: float = 5.0
    halfway_lead: float | None = None
    halfway_root_ratio: float | None = None
    halfway_progress: float | None = None
    turnaround: bool | None = None
    close_finish: bool | None = None
    unfair_failures: int = 0
    max_dead_time_s: float | None = None
    input_sequence: list[str] = field(default_factory=list)
    first_third_root_loss: float | None = None
    last_third_root_loss: float | None = None
    first_third_threat_rate: float | None = None
    last_third_threat_rate: float | None = None
    first_third_action_rate: float | None = None
    last_third_action_rate: float | None = None
    branch_flip_changed: bool | None = None
    branch_pause_changed: bool | None = None
    branch_optimal_choice: str | None = None
    replay_source_seed: Any = None
    replay_won: bool | None = None

    def __post_init__(self) -> None:
        if self.halfway_lead is None and self.halfway_root_ratio is not None and self.halfway_progress is not None:
            self.halfway_lead = (self.halfway_root_ratio + self.halfway_progress) - 1.0
        if self.turnaround is None and self.halfway_lead is not None:
            self.turnaround = (self.halfway_lead < -0.02 and self.won) or (self.halfway_lead > 0.02 and not self.won)
        if self.close_finish is None:
            self.close_finish = (self.won and self.root_ratio <= 0.45) or (not self.won and self.progress >= 0.70)

    @property
    def perf(self) -> float:
        return 0.7 * (1.0 if self.won else 0.0) + 0.3 * max(0.0, min(1.0, self.progress))

    @property
    def root_ratio(self) -> float:
        if self.max_roots <= 0:
            return 0.0
        return max(0.0, min(1.0, self.roots / self.max_roots))


@dataclass
class SignResult:
    sign: int
    name: str
    version: str
    player: str
    status: str  # PASS | FAIL | N/A | INFO
    metric: str
    note: str
    is_verdict_row: bool = True


def _pick(data: dict[str, Any], *keys: str, default: Any = None) -> Any:
    for key in keys:
        if key in data and data[key] is not None:
            return data[key]
    return default


def _infer_player_name(raw_name: str) -> str:
    stem = Path(raw_name).stem.lower().replace("-", "_")
    if "replay" in stem or "swap" in stem:
        return "replay_swap"
    if "choice_a" in stem or "always_a" in stem:
        return "choice_a"
    if "choice_b" in stem or "always_b" in stem:
        return "choice_b"
    if "shortcut" in stem or "pattern" in stem or "fixed" in stem:
        return "shortcut"
    if "newbie_plus" in stem or "newbie1" in stem or "newbie_r1" in stem:
        return "newbie_plus1"
    if "newbie" in stem or "casual" in stem:
        return "newbie"
    if "tuned" in stem or "mid" in stem or "fifty" in stem:
        return "tuned"
    if "lazy" in stem or "lose" in stem or "idle" in stem:
        return "lazy"
    if stem in ("script", "good", "win", "optimal", "reading"):
        return "good"
    return stem or "unknown"


def _read_jsonl(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    if not path.exists():
        return rows
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(obj, dict):
                rows.append(obj)
    return rows


def _extract_decision_stream(log_rows: list[dict[str, Any]]) -> tuple[list[float], list[str]]:
    """Extract timestamps and deduplicated decision tokens from a TakeTurn log."""
    times: list[float] = []
    tokens: list[str] = []
    last_move_bucket: tuple[int, int] | None = None
    last_token: str | None = None

    for row in log_rows:
        kind = row.get("kind")
        t = float(row.get("t", 0.0) or 0.0)
        token: str | None = None

        if kind == "rule":
            rule_name = str(row.get("rule", "")).strip()
            if rule_name:
                token = f"rule:{rule_name[:28]}"
        elif kind == "input":
            action = str(row.get("action", "")).strip()
            control = str(row.get("control", "")).strip()
            if action or control:
                token = f"in:{action}:{control}"
        elif kind == "action":
            action = str(row.get("action", "")).strip()
            args = row.get("args") or {}
            if action == "move":
                x = float(args.get("x", 0.0) or 0.0)
                z = float(args.get("z", 0.0) or 0.0)
                bucket = (round(x * 2), round(z * 2))
                if bucket != last_move_bucket:
                    last_move_bucket = bucket
                    if bucket != (0, 0):
                        token = f"mv:{bucket[0]},{bucket[1]}"
            elif action:
                token = f"act:{action}"

        if token and token != last_token:
            last_token = token
            times.append(t)
            tokens.append(token)

    return times, tokens


def _compute_max_dead_time(total_s: float, decision_times: list[float]) -> float:
    if total_s <= 0:
        return 0.0
    if not decision_times:
        return total_s
    pts = [0.0] + sorted(t for t in decision_times if 0.0 <= t <= total_s) + [total_s]
    return max(pts[i + 1] - pts[i] for i in range(len(pts) - 1))


def _load_taketurn_attempt(json_path: Path) -> RunRecord | None:
    try:
        data = json.loads(json_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    if not isinstance(data, dict) or "result" not in data:
        return None

    run_id = str(data.get("n", json_path.stem))
    versions = data.get("versions") or []
    version = str(
        data.get("gameVersion")
        or (f"v{versions[-1]}" if versions else "unknown")
    )
    player_raw = str(data.get("player") or data.get("scriptFile") or "unknown")
    player = _infer_player_name(player_raw)
    seed = data.get("seed", run_id)
    level = int(data.get("level", 1) or 1)
    seconds = float(data.get("seconds", 0.0) or 0.0)
    won = data.get("result") == "won"
    values = data.get("values") or {}
    progress = float(values.get("progress", 1.0 if won else 0.0) or 0.0)
    max_roots = float(values.get("maxRoots", 5.0) or 5.0)
    roots = float(values.get("roots", max_roots if won else 0.0))
    unfair = int(_pick(data, "unfairFailures", "unfair_failures", default=values.get("unfairFailures", 0)) or 0)

    stem = json_path.stem
    states_path = json_path.with_name(f"{stem}.states.jsonl")
    log_path = json_path.with_name(f"{stem}.log.jsonl")
    state_rows = _read_jsonl(states_path)
    log_rows = _read_jsonl(log_path)

    total_s = seconds
    if state_rows:
        total_s = max(total_s, float(state_rows[-1].get("t", 0.0) or 0.0))

    decision_times, input_seq = _extract_decision_stream(log_rows)
    # Include discrete loss/stake events as decision-relevant world events
    event_times = list(decision_times)
    losses = data.get("losses") or []
    for loss in losses:
        if isinstance(loss, dict) and "t" in loss:
            event_times.append(float(loss["t"] or 0.0))

    max_dead_s = _compute_max_dead_time(total_s, event_times) if (log_rows or losses or total_s > 0) else None

    halfway_lead: float | None = None
    halfway_root_ratio: float | None = None
    halfway_progress: float | None = None
    turnaround: bool | None = None
    close_finish: bool | None = None
    first_threat: float | None = None
    last_threat: float | None = None

    if state_rows and total_s > 0:
        half_t = total_s / 2.0
        half_row = min(state_rows, key=lambda r: abs(float(r.get("t", 0.0) or 0.0) - half_t))
        hs = half_row.get("state") or {}
        h_max = float(hs.get("maxRoots", max_roots) or max_roots or 1.0)
        h_roots = float(hs.get("roots", roots))
        h_prog = float(hs.get("progress", 0.0) or 0.0)
        halfway_root_ratio = max(0.0, min(1.0, h_roots / h_max))
        halfway_progress = max(0.0, min(1.0, h_prog))
        halfway_lead = (halfway_root_ratio + halfway_progress) - 1.0
        turnaround = (halfway_lead < -0.02 and won) or (halfway_lead > 0.02 and not won)
        close_finish = (won and (roots / max(max_roots, 1.0)) <= 0.45) or (not won and progress >= 0.70)

        t1 = total_s / 3.0
        t2 = 2.0 * total_s / 3.0
        first_threats = []
        last_threats = []
        prev_stake_count = 0
        for sr in state_rows:
            t = float(sr.get("t", 0.0) or 0.0)
            st = sr.get("state") or {}
            stakes = len(st.get("stakes") or [])
            enemies = len(st.get("enemies") or [])
            if stakes > prev_stake_count:
                event_times.append(t)
            prev_stake_count = stakes
            threat = float(enemies + stakes * 2)
            if t <= t1:
                first_threats.append(threat)
            elif t >= t2:
                last_threats.append(threat)
        if first_threats:
            first_threat = statistics.fmean(first_threats)
        if last_threats:
            last_threat = statistics.fmean(last_threats)
        if log_rows or losses:
            max_dead_s = _compute_max_dead_time(total_s, event_times)

    first_hp_loss: float | None = None
    last_hp_loss: float | None = None
    first_act_rate: float | None = None
    last_act_rate: float | None = None

    if total_s > 0:
        third = total_s / 3.0
        t1 = third
        t2 = 2.0 * third
        if losses or state_rows:
            first_hp_loss = 0.0
            last_hp_loss = 0.0
            if losses:
                for loss in losses:
                    t = float(loss.get("t", 0.0) or 0.0)
                    amt = float(loss.get("lost", 0.0) or 0.0)
                    if t <= t1:
                        first_hp_loss += amt
                    elif t >= t2:
                        last_hp_loss += amt
            elif len(state_rows) >= 2:
                prev_r: float | None = None
                for sr in state_rows:
                    t = float(sr.get("t", 0.0) or 0.0)
                    cur_r = float((sr.get("state") or {}).get("roots", max_roots))
                    if prev_r is not None and cur_r < prev_r:
                        drop = prev_r - cur_r
                        if t <= t1:
                            first_hp_loss += drop
                        elif t >= t2:
                            last_hp_loss += drop
                    prev_r = cur_r
        if decision_times:
            first_cnt = sum(1 for t in decision_times if t <= t1)
            last_cnt = sum(1 for t in decision_times if t >= t2)
            first_act_rate = first_cnt / max(third, 1e-6)
            last_act_rate = last_cnt / max(third, 1e-6)

    return RunRecord(
        run_id=run_id,
        version=version,
        player=player,
        seed=seed,
        level=level,
        won=won,
        seconds=seconds,
        progress=progress,
        roots=roots,
        max_roots=max_roots,
        halfway_lead=halfway_lead,
        halfway_root_ratio=halfway_root_ratio,
        halfway_progress=halfway_progress,
        turnaround=turnaround,
        close_finish=close_finish,
        unfair_failures=unfair,
        max_dead_time_s=max_dead_s,
        input_sequence=input_seq,
        first_third_root_loss=first_hp_loss,
        last_third_root_loss=last_hp_loss,
        first_third_threat_rate=first_threat,
        last_third_threat_rate=last_threat,
        first_third_action_rate=first_act_rate,
        last_third_action_rate=last_act_rate,
    )


def load_taketurn_dir(directory: Path) -> list[RunRecord]:
    if not directory.exists():
        return []
    records: list[RunRecord] = []
    json_files = sorted(
        (p for p in directory.glob("*.json") if not p.name.endswith(".tape.json")),
        key=lambda p: (int(p.stem) if p.stem.isdigit() else 10**9, p.name),
    )
    for path in json_files:
        rec = _load_taketurn_attempt(path)
        if rec is not None:
            records.append(rec)
    return records


def _parse_headless_record(item: dict[str, Any], idx: int) -> RunRecord:
    version = str(_pick(item, "version", default="v1"))
    player = _infer_player_name(str(_pick(item, "player", default="good")))
    won = bool(_pick(item, "won", default=item.get("result") == "won"))
    max_roots = float(_pick(item, "maxRoots", "max_roots", default=5.0))
    roots = float(_pick(item, "roots", default=max_roots if won else 0.0))
    progress = float(_pick(item, "progress", default=1.0 if won else 0.0))

    raw_seq = _pick(item, "inputSequence", "input_sequence", default=[])
    seq = [str(x) for x in raw_seq] if isinstance(raw_seq, list) else []

    h_lead = _pick(item, "halfwayLead", "halfway_lead")
    h_rr = _pick(item, "halfwayRootRatio", "halfway_root_ratio")
    h_prog = _pick(item, "halfwayProgress", "halfway_progress")
    if h_lead is None and h_rr is not None and h_prog is not None:
        h_lead = (float(h_rr) + float(h_prog)) - 1.0

    turnaround = _pick(item, "turnaround")
    if turnaround is None and h_lead is not None:
        lead_f = float(h_lead)
        turnaround = (lead_f < -0.02 and won) or (lead_f > 0.02 and not won)

    close_finish = _pick(item, "closeFinish", "close_finish")
    if close_finish is None:
        close_finish = (won and (roots / max(max_roots, 1.0)) <= 0.45) or (not won and progress >= 0.70)

    def _opt_float(*keys: str) -> float | None:
        val = _pick(item, *keys)
        return float(val) if val is not None else None

    def _opt_bool(*keys: str) -> bool | None:
        val = _pick(item, *keys)
        return bool(val) if val is not None else None

    return RunRecord(
        run_id=str(_pick(item, "runId", "run_id", "id", default=idx)),
        version=version,
        player=player,
        seed=_pick(item, "seed", default=idx),
        level=int(_pick(item, "level", default=1)),
        won=won,
        seconds=float(_pick(item, "seconds", default=0.0)),
        progress=progress,
        roots=roots,
        max_roots=max_roots,
        halfway_lead=float(h_lead) if h_lead is not None else None,
        halfway_root_ratio=float(h_rr) if h_rr is not None else None,
        halfway_progress=float(h_prog) if h_prog is not None else None,
        turnaround=bool(turnaround) if turnaround is not None else None,
        close_finish=bool(close_finish) if close_finish is not None else None,
        unfair_failures=int(_pick(item, "unfairFailures", "unfair_failures", default=0)),
        max_dead_time_s=_opt_float("maxDeadTimeS", "max_dead_time_s"),
        input_sequence=seq,
        first_third_root_loss=_opt_float("firstThirdRootLoss", "first_third_root_loss"),
        last_third_root_loss=_opt_float("lastThirdRootLoss", "last_third_root_loss"),
        first_third_threat_rate=_opt_float("firstThirdThreatRate", "first_third_threat_rate"),
        last_third_threat_rate=_opt_float("lastThirdThreatRate", "last_third_threat_rate"),
        first_third_action_rate=_opt_float("firstThirdActionRate", "first_third_action_rate"),
        last_third_action_rate=_opt_float("lastThirdActionRate", "last_third_action_rate"),
        branch_flip_changed=_opt_bool("branchFlipChanged", "branch_flip_changed"),
        branch_pause_changed=_opt_bool("branchPauseChanged", "branch_pause_changed"),
        branch_optimal_choice=_pick(item, "branchOptimalChoice", "branch_optimal_choice"),
        replay_source_seed=_pick(item, "replaySourceSeed", "replay_source_seed"),
        replay_won=_opt_bool("replayWon", "replay_won"),
    )


def load_json_input(path: Path) -> list[RunRecord]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(payload, dict) and isinstance(payload.get("runs"), list):
        items = payload["runs"]
    elif isinstance(payload, list):
        items = payload
    else:
        raise ValueError(f"{path} must contain a JSON array or an object with a 'runs' array")
    return [_parse_headless_record(item, idx) for idx, item in enumerate(items) if isinstance(item, dict)]


def _mean_wr(runs: list[RunRecord]) -> float:
    return statistics.fmean(1.0 if r.won else 0.0 for r in runs) if runs else 0.0


def _mean_prog(runs: list[RunRecord]) -> float:
    return statistics.fmean(r.progress for r in runs) if runs else 0.0


def _mean_perf(runs: list[RunRecord]) -> float:
    return statistics.fmean(r.perf for r in runs) if runs else 0.0


def _ordered_players(by_player: dict[str, list[RunRecord]]) -> list[str]:
    known = [p for p in ACTIVE_PLAYER_ORDER if p in by_player]
    extra = sorted(p for p in by_player if p not in ACTIVE_PLAYER_ORDER)
    return known + extra


def _eval_sign1(version: str, by_player: dict[str, list[RunRecord]]) -> SignResult:
    good = by_player.get("good", [])
    ca = by_player.get("choice_a", [])
    cb = by_player.get("choice_b", [])
    all_runs = [r for grp in by_player.values() for r in grp]
    flip_vals = [r.branch_flip_changed for r in all_runs if r.branch_flip_changed is not None]
    pause_vals = [r.branch_pause_changed for r in all_runs if r.branch_pause_changed is not None]
    opt_choices = {str(r.branch_optimal_choice).upper() for r in all_runs if r.branch_optimal_choice}

    missing = [name for name, grp in (("good", good), ("choice_a", ca), ("choice_b", cb)) if not grp]
    if missing:
        metric = f"good={_mean_perf(good):.2f} ({_mean_wr(good):.0%} WR)" if good else "no good runs"
        return SignResult(1, "S1 Choice real", version, "good vs A/B", "N/A", metric, f"N/A (need runs: {', '.join(missing)})")

    pg, pa, pb = _mean_perf(good), _mean_perf(ca), _mean_perf(cb)
    da, db = pg - pa, pg - pb
    parts = [f"good={pg:.2f} A={pa:.2f} B={pb:.2f} (dA={da:+.2f} dB={db:+.2f})"]
    ok = da >= S1_MIN_CHOICE_MARGIN and db >= S1_MIN_CHOICE_MARGIN
    notes: list[str] = []
    if not ok:
        notes.append("reading does not beat both A and B")

    if flip_vals and pause_vals:
        flip_rate = statistics.fmean(1.0 if v else 0.0 for v in flip_vals)
        pause_rate = statistics.fmean(1.0 if v else 0.0 for v in pause_vals)
        parts.append(f"flip={flip_rate:.0%} pause={pause_rate:.0%}")
        if flip_rate <= pause_rate or flip_rate < S1_MIN_FLIP_RATE:
            ok = False
            notes.append("branch flip <= tiny pause")
        if opt_choices and not ({"A", "B"}.issubset(opt_choices)):
            ok = False
            notes.append("only one branch wins")
    else:
        notes.append("branch probes omitted")

    return SignResult(1, "S1 Choice real", version, "good vs A/B", "PASS" if ok else "FAIL", " | ".join(parts), "; ".join(notes) or "choice matters")


def _eval_sign2(version: str, by_player: dict[str, list[RunRecord]]) -> SignResult:
    lazy = by_player.get("lazy", [])
    newbie = by_player.get("newbie", [])
    plus1 = by_player.get("newbie_plus1", [])
    good = by_player.get("good", [])
    unfair = sum(r.unfair_failures for grp in by_player.values() for r in grp)

    missing = [name for name, grp in (("lazy", lazy), ("newbie", newbie), ("good", good)) if not grp]
    if missing:
        have = " ".join(f"{k}={_mean_perf(by_player[k]):.2f}" for k in ("lazy", "newbie", "good") if by_player.get(k))
        metric = f"{have} unfair={unfair}".strip()
        if unfair > 0:
            return SignResult(2, "S2 Skill pays", version, "lazy/newbie/good", "FAIL", metric, f"{unfair} invisible unfair failure(s)")
        return SignResult(2, "S2 Skill pays", version, "lazy/newbie/good", "N/A", metric, f"N/A (need runs: {', '.join(missing)})")

    pl, pn, pg = _mean_perf(lazy), _mean_perf(newbie), _mean_perf(good)
    np_prog = _mean_prog(newbie)
    parts = [f"lazy={pl:.2f} new={pn:.2f}(p={np_prog:.2f}) good={pg:.2f}"]
    notes: list[str] = []
    ok = True

    if pg <= pn + S2_MIN_SKILL_MARGIN:
        ok = False
        notes.append("good <= newbie")
    if pn <= pl + S2_MIN_SKILL_MARGIN:
        ok = False
        notes.append("newbie <= lazy")
    if np_prog <= S2_MIN_NEWBIE_PROGRESS:
        ok = False
        notes.append("newbie makes no progress")
    if plus1:
        pp1 = _mean_perf(plus1)
        parts.append(f"new+1={pp1:.2f}")
        if pp1 < pn + S2_MIN_NEWBIE_PLUS1_GAIN:
            ok = False
            notes.append("newbie+1 did not improve")
    parts.append(f"unfair={unfair}")
    if unfair > 0:
        ok = False
        notes.append(f"{unfair} unfair invisible failure(s)")

    return SignResult(2, "S2 Skill pays", version, "lazy/newbie/good", "PASS" if ok else "FAIL", " ".join(parts), "; ".join(notes) or "skill ladder clear")


def _eval_sign3(version: str, by_player: dict[str, list[RunRecord]]) -> SignResult:
    candidates: list[tuple[str, list[RunRecord]]] = []
    for player, grp in by_player.items():
        if player in ("choice_a", "choice_b", "shortcut", "replay_swap"):
            continue
        with_hw = [r for r in grp if r.halfway_lead is not None]
        if len(with_hw) >= S3_MIN_RUNS:
            wr = _mean_wr(with_hw)
            if S3_MIN_WR <= wr <= S3_MAX_WR:
                candidates.append((player, with_hw))

    if not candidates:
        return SignResult(3, "S3 Stays open", version, "tuned (~50% WR)", "N/A", "no ~50% WR group", "N/A (need runs: tuned ~50% WR)")

    candidates.sort(key=lambda item: (0 if item[0] == "tuned" else 1, abs(_mean_wr(item[1]) - 0.5)))
    player, runs = candidates[0]
    wr = _mean_wr(runs)
    leads = [r.halfway_lead for r in runs if r.halfway_lead is not None]
    median_lead = statistics.median(leads)

    # Check both forward predictability (ahead -> win) and inverted rubber-banding (behind -> win)
    pos_hits = sum(1 for r in runs if ((r.halfway_lead >= median_lead) == r.won))
    neg_hits = sum(1 for r in runs if ((r.halfway_lead < median_lead) == r.won))
    acc_pos = pos_hits / len(runs)
    acc_neg = neg_hits / len(runs)
    predictability = max(acc_pos, acc_neg)

    turnarounds = [bool(r.turnaround) for r in runs if r.turnaround is not None]
    turn_rate = statistics.fmean(1.0 if x else 0.0 for x in turnarounds) if turnarounds else 0.0
    closes = [bool(r.close_finish) for r in runs if r.close_finish is not None]
    close_rate = statistics.fmean(1.0 if x else 0.0 for x in closes) if closes else 0.0

    # Degenerate zero-variance halfway states cannot show openness
    spread = max(leads) - min(leads)
    notes: list[str] = []
    ok = True
    if spread < 1e-6:
        notes.append("flat halfway state")
    if predictability > S3_MAX_PREDICTABILITY:
        ok = False
        notes.append("100% comeback/inverted" if acc_neg > acc_pos else "outcome decided by t/2")
    if turn_rate < S3_MIN_TURNAROUND:
        ok = False
        notes.append("too few turnarounds")
    elif turn_rate > S3_MAX_TURNAROUND:
        ok = False
        notes.append("too many scripted comebacks")
    if close_rate < S3_MIN_CLOSE_FINISH:
        ok = False
        notes.append("too few close finishes")

    metric = f"WR={wr:.0%} pred={predictability:.0%} turn={turn_rate:.0%} close={close_rate:.0%} (n={len(runs)})"
    return SignResult(3, "S3 Stays open", version, player, "PASS" if ok else "FAIL", metric, "; ".join(notes) or "contested to the end")


def _eval_sign4(version: str, by_player: dict[str, list[RunRecord]]) -> list[SignResult]:
    results: list[SignResult] = []
    for player in _ordered_players(by_player):
        if player in ("replay_swap",):
            continue
        grp = by_player[player]
        deads = [r.max_dead_time_s for r in grp if r.max_dead_time_s is not None]
        if not deads:
            results.append(SignResult(4, "S4 No dead time", version, player, "N/A", "no timeline", "N/A (need runs: timing)", is_verdict_row=False))
            continue
        med_d = statistics.median(deads)
        max_d = max(deads)
        metric = f"med={med_d:.1f}s max={max_d:.1f}s (n={len(deads)})"
        if player == "lazy":
            results.append(SignResult(4, "S4 No dead time", version, player, "INFO", metric, "idle baseline", is_verdict_row=False))
            continue
        ok = med_d <= S4_MAX_DEAD_MEDIAN_S and max_d <= S4_MAX_DEAD_WORST_S
        is_verdict = player in ("good", "newbie", "tuned")
        note = "brisk decisions" if ok else f"gap > {S4_MAX_DEAD_MEDIAN_S:.0f}/{S4_MAX_DEAD_WORST_S:.0f}s"
        results.append(SignResult(4, "S4 No dead time", version, player, "PASS" if ok else "FAIL", metric, note, is_verdict_row=is_verdict))
    if not results:
        results.append(SignResult(4, "S4 No dead time", version, "-", "N/A", "no runs", "N/A (need runs)"))
    return results


def _seq_difference(a: list[str], b: list[str]) -> float:
    if not a and not b:
        return 0.0
    if a == b:
        return 0.0
    return 1.0 - difflib.SequenceMatcher(None, a, b).ratio()


def _eval_sign5(version: str, by_player: dict[str, list[RunRecord]]) -> SignResult:
    target_player = "good" if by_player.get("good") else next((p for p in _ordered_players(by_player) if p != "lazy"), "good")
    runs = by_player.get(target_player, [])
    by_seed: dict[Any, list[str]] = {}
    for r in runs:
        if r.seed not in by_seed and r.input_sequence:
            by_seed[r.seed] = r.input_sequence

    seed_items = list(by_seed.items())
    unique_seqs = {tuple(seq) for _, seq in seed_items}
    if len(seed_items) < 2:
        return SignResult(5, "S5 Own story/seed", version, target_player, "N/A", f"seeds={len(seed_items)} seqs={len(unique_seqs)}", "N/A (need runs: >=2 seeds, replay_swap)")

    # Cap pair sampling so huge batches remain fast
    pairs: list[tuple[list[str], list[str]]] = []
    for i in range(len(seed_items)):
        for j in range(i + 1, len(seed_items)):
            pairs.append((seed_items[i][1], seed_items[j][1]))
            if len(pairs) >= 60:
                break
        if len(pairs) >= 60:
            break
    diversity = statistics.fmean(_seq_difference(a, b) for a, b in pairs)

    # Cross-seed replay degradation: separate replay_swap runs OR inline replay_won fields
    replay_runs = by_player.get("replay_swap", [])
    if not replay_runs:
        replay_runs = [r for grp in by_player.values() for r in grp if r.replay_source_seed is not None and r.replay_source_seed != r.seed]
    inline_replays = [r.replay_won for r in runs if r.replay_won is not None]

    if replay_runs:
        base_wr = _mean_wr(runs)
        rep_wr = _mean_wr(replay_runs)
    elif inline_replays:
        base_wr = _mean_wr(runs)
        rep_wr = statistics.fmean(1.0 if w else 0.0 for w in inline_replays)
    else:
        return SignResult(
            5,
            "S5 Own story/seed",
            version,
            target_player,
            "N/A",
            f"div={diversity:.2f} uniq={len(unique_seqs)}/{len(seed_items)}",
            "N/A (need runs: replay_swap)",
        )

    drop = base_wr - rep_wr
    notes: list[str] = []
    ok = True
    if diversity < S5_MIN_DIVERSITY or len(unique_seqs) < 2:
        ok = False
        notes.append("inputs too similar across seeds")
    if drop < S5_MIN_REPLAY_DROP:
        ok = False
        notes.append("replayed inputs still win")
    metric = f"div={diversity:.2f} base={base_wr:.0%} replay={rep_wr:.0%} (drop={drop:+.0%})"
    return SignResult(5, "S5 Own story/seed", version, target_player, "PASS" if ok else "FAIL", metric, "; ".join(notes) or "seed-specific play")


def _eval_sign6(version: str, by_player: dict[str, list[RunRecord]]) -> SignResult:
    good = by_player.get("good", [])
    shortcut = by_player.get("shortcut", [])
    missing = [name for name, grp in (("good", good), ("shortcut", shortcut)) if not grp]
    if missing:
        metric = f"good={_mean_perf(good):.2f}" if good else "no good runs"
        return SignResult(6, "S6 No shortcut", version, "good vs shortcut", "N/A", metric, f"N/A (need runs: {', '.join(missing)})")

    pg = _mean_perf(good)
    ps = _mean_perf(shortcut)
    gap = pg - ps
    ok = gap >= S6_MIN_SHORTCUT_GAP
    metric = f"good={pg:.2f} shortcut={ps:.2f} (gap={gap:+.2f})"
    note = "shortcut fails to match" if ok else "fixed pattern matches reading"
    return SignResult(6, "S6 No shortcut", version, "good vs shortcut", "PASS" if ok else "FAIL", metric, note)


def _eval_sign7(version: str, by_player: dict[str, list[RunRecord]]) -> list[SignResult]:
    results: list[SignResult] = []
    preferred = [p for p in ("tuned", "newbie", "newbie_plus1", "good", "lazy") if p in by_player]
    verdict_player = "tuned" if "tuned" in by_player else ("newbie" if "newbie" in by_player else None)

    for player in preferred:
        grp = by_player[player]
        t_pairs = [(r.first_third_threat_rate, r.last_third_threat_rate) for r in grp if r.first_third_threat_rate is not None and r.last_third_threat_rate is not None]
        a_pairs = [(r.first_third_action_rate, r.last_third_action_rate) for r in grp if r.first_third_action_rate is not None and r.last_third_action_rate is not None]
        h_pairs = [(r.first_third_root_loss, r.last_third_root_loss) for r in grp if r.first_third_root_loss is not None and r.last_third_root_loss is not None]
        if not (t_pairs or a_pairs or h_pairs):
            continue

        parts: list[str] = []
        threat_grows = False
        action_grows = False
        if t_pairs:
            t1 = statistics.fmean(p[0] for p in t_pairs)
            t2 = statistics.fmean(p[1] for p in t_pairs)
            parts.append(f"thr={t1:.2f}->{t2:.2f}")
            threat_grows = t2 > max(t1 * S7_MIN_ESCALATION_RATIO, t1 + 0.05)
        if a_pairs:
            a1 = statistics.fmean(p[0] for p in a_pairs)
            a2 = statistics.fmean(p[1] for p in a_pairs)
            parts.append(f"act={a1:.2f}->{a2:.2f}")
            action_grows = a2 > max(a1 * S7_MIN_ESCALATION_RATIO, a1 + 0.05)
        hp_grows = False
        hp_available = bool(h_pairs)
        if h_pairs:
            h1 = statistics.fmean(p[0] for p in h_pairs)
            h2 = statistics.fmean(p[1] for p in h_pairs)
            parts.append(f"hp={h1:.2f}->{h2:.2f}")
            hp_grows = (h2 - h1) > S7_MIN_HP_COST_DELTA

        metric = " ".join(parts)
        if player == "lazy":
            results.append(SignResult(7, "S7 Grows", version, player, "INFO", metric, "idle baseline", is_verdict_row=False))
            continue

        if player == verdict_player:
            if not hp_available or not (t_pairs or a_pairs):
                results.append(SignResult(7, "S7 Grows", version, player, "N/A", metric, "N/A (need runs: threat/HP thirds)"))
                continue
            ok = (threat_grows or action_grows) and hp_grows
            notes = []
            if not (threat_grows or action_grows):
                notes.append("threat/action flat")
            if not hp_grows:
                notes.append("late HP cost did not rise")
            results.append(SignResult(7, "S7 Grows", version, player, "PASS" if ok else "FAIL", metric, "; ".join(notes) or "late game escalates"))
        else:
            note = "N/A (need runs: newbie/tuned)" if verdict_player is None else "context"
            status = "N/A" if verdict_player is None else "INFO"
            results.append(SignResult(7, "S7 Grows", version, player, status, metric, note, is_verdict_row=False))

    if not results:
        results.append(SignResult(7, "S7 Grows", version, "newbie/tuned", "N/A", "no third-split data", "N/A (need runs: newbie/tuned)"))
    return results


def evaluate_version(version: str, runs: list[RunRecord]) -> tuple[list[SignResult], str]:
    by_player: dict[str, list[RunRecord]] = {}
    for r in runs:
        by_player.setdefault(r.player, []).append(r)

    rows: list[SignResult] = [
        _eval_sign1(version, by_player),
        _eval_sign2(version, by_player),
        _eval_sign3(version, by_player),
    ]
    rows.extend(_eval_sign4(version, by_player))
    rows.append(_eval_sign5(version, by_player))
    rows.append(_eval_sign6(version, by_player))
    rows.extend(_eval_sign7(version, by_player))

    verdict_rows = [r for r in rows if r.is_verdict_row]
    failed = sorted({f"S{r.sign}" for r in verdict_rows if r.status == "FAIL"})
    nas = sorted({f"S{r.sign}" for r in verdict_rows if r.status == "N/A"})
    s1_ok = any(r.sign == 1 and r.status == "PASS" for r in verdict_rows)
    s2_ok = any(r.sign == 2 and r.status == "PASS" for r in verdict_rows)

    if failed:
        verdict = "FAIL"
    elif s1_ok and s2_ok and not nas:
        verdict = "PASS"
    else:
        verdict = "INCOMPLETE"
    return rows, verdict


def evaluate_all(records: list[RunRecord]) -> dict[str, tuple[list[SignResult], str]]:
    grouped: dict[str, list[RunRecord]] = {}
    for rec in records:
        grouped.setdefault(rec.version, []).append(rec)
    return {ver: evaluate_version(ver, grouped[ver]) for ver in sorted(grouped)}


def print_report(results_by_version: dict[str, tuple[list[SignResult], str]]) -> None:
    if not results_by_version:
        print("No runs found. N/A (need runs)")
        return

    header = f"{'Version':<14} | {'Sign':<17} | {'Player':<16} | {'Status':<6} | {'Metric':<56} | Note"
    sep = f"{'-'*14}-+-{'-'*17}-+-{'-'*16}-+-{'-'*6}-+-{'-'*56}-+-{'-'*24}"
    print(header)
    print(sep)
    for version, (rows, verdict) in results_by_version.items():
        for r in rows:
            print(f"{r.version:<14} | {r.name:<17} | {r.player:<16} | {r.status:<6} | {r.metric:<56} | {r.note}")
        verdict_rows = [r for r in rows if r.is_verdict_row]
        failed = sorted({f"S{r.sign}" for r in verdict_rows if r.status == "FAIL"})
        nas = sorted({f"S{r.sign}" for r in verdict_rows if r.status == "N/A"})
        parts = []
        if failed:
            parts.append(f"failed: {', '.join(failed)}")
        if nas:
            parts.append(f"N/A: {', '.join(nas)}")
        suffix = f" ({'; '.join(parts)})" if parts else " (all 7 signs passed)"
        print(f"VERDICT [{version}]: {verdict}{suffix}")
        print(sep)


def _synthetic_good_game(rng: random.Random) -> list[RunRecord]:
    runs: list[RunRecord] = []
    n = 20
    for seed in range(n):
        lane = "north" if seed % 2 == 0 else "south"
        stake_t = f"yank@{seed % 4}"
        seq_good = [f"plant:{lane}", f"dash:{lane}", "sprout", stake_t, f"gale:{seed % 3}"]
        seq_mid = [f"plant:{lane}", "sprout", stake_t]

        runs.append(RunRecord(
            f"g-lazy-{seed}", "good-skill", "lazy", seed, won=False, seconds=28.0,
            progress=0.08 + rng.uniform(0.0, 0.08), roots=0, max_roots=5,
            max_dead_time_s=24.0, input_sequence=["idle"],
            first_third_root_loss=1.5, last_third_root_loss=2.0,
            first_third_threat_rate=0.6, last_third_threat_rate=1.4,
            first_third_action_rate=0.1, last_third_action_rate=0.0,
        ))
        n_won = seed < 7
        runs.append(RunRecord(
            f"g-new-{seed}", "good-skill", "newbie", seed, won=n_won, seconds=46.0,
            progress=1.0 if n_won else 0.55 + rng.uniform(0.0, 0.15),
            roots=1 if n_won else 0, max_roots=5,
            max_dead_time_s=rng.uniform(4.0, 6.5), input_sequence=seq_mid,
            first_third_root_loss=0.3, last_third_root_loss=1.8,
            first_third_threat_rate=0.6, last_third_threat_rate=1.6,
            first_third_action_rate=0.6, last_third_action_rate=1.3,
        ))
        p1_won = seed < 11
        runs.append(RunRecord(
            f"g-p1-{seed}", "good-skill", "newbie_plus1", seed, won=p1_won, seconds=46.0,
            progress=1.0 if p1_won else 0.72, roots=2 if p1_won else 0, max_roots=5,
            max_dead_time_s=rng.uniform(3.5, 5.5), input_sequence=seq_good[:4],
            first_third_root_loss=0.2, last_third_root_loss=1.4,
            first_third_threat_rate=0.6, last_third_threat_rate=1.6,
            first_third_action_rate=0.8, last_third_action_rate=1.5,
        ))
        g_won = seed < 17
        runs.append(RunRecord(
            f"g-good-{seed}", "good-skill", "good", seed, won=g_won, seconds=45.0,
            progress=1.0 if g_won else 0.85, roots=3 if g_won else 0, max_roots=5,
            max_dead_time_s=rng.uniform(2.0, 4.2), input_sequence=seq_good,
            first_third_root_loss=0.0, last_third_root_loss=0.9,
            first_third_threat_rate=0.6, last_third_threat_rate=1.6,
            first_third_action_rate=1.0, last_third_action_rate=1.9,
            branch_flip_changed=(seed % 10) < 7,
            branch_pause_changed=(seed % 10) == 0,
            branch_optimal_choice="A" if seed % 2 == 0 else "B",
        ))
        ca_won = seed % 2 == 0 and seed < 16
        runs.append(RunRecord(
            f"g-ca-{seed}", "good-skill", "choice_a", seed, won=ca_won, seconds=42.0,
            progress=1.0 if ca_won else 0.50, roots=2 if ca_won else 0, max_roots=5,
            max_dead_time_s=4.0, input_sequence=["plant:north", "gale:0"],
        ))
        cb_won = seed % 2 == 1 and seed < 15
        runs.append(RunRecord(
            f"g-cb-{seed}", "good-skill", "choice_b", seed, won=cb_won, seconds=42.0,
            progress=1.0 if cb_won else 0.45, roots=2 if cb_won else 0, max_roots=5,
            max_dead_time_s=4.0, input_sequence=["plant:south", "gale:1"],
        ))
        sc_won = seed < 7
        runs.append(RunRecord(
            f"g-sc-{seed}", "good-skill", "shortcut", seed, won=sc_won, seconds=40.0,
            progress=1.0 if sc_won else 0.48, roots=1 if sc_won else 0, max_roots=5,
            max_dead_time_s=5.0, input_sequence=["plant:p2", "wait", "gale:0"],
        ))
        t_won = seed < 10
        # 60% forward predictability, 40% turnarounds, 50% close finishes
        if t_won:
            h_lead = 0.25 if seed < 6 else -0.20
            roots_end = 1 if seed < 6 else 2
            prog_end = 1.0
        else:
            h_lead = -0.25 if seed < 16 else 0.20
            roots_end = 0
            prog_end = 0.80 if seed < 14 else 0.55
        runs.append(RunRecord(
            f"g-tun-{seed}", "good-skill", "tuned", seed, won=t_won, seconds=45.0,
            progress=prog_end, roots=roots_end, max_roots=5,
            halfway_lead=h_lead, max_dead_time_s=rng.uniform(2.5, 4.8),
            input_sequence=seq_good,
            first_third_root_loss=0.2, last_third_root_loss=1.9,
            first_third_threat_rate=0.6, last_third_threat_rate=1.6,
            first_third_action_rate=0.9, last_third_action_rate=1.7,
        ))
        rep_won = seed < 5
        runs.append(RunRecord(
            f"g-rep-{seed}", "good-skill", "replay_swap", seed, won=rep_won, seconds=38.0,
            progress=1.0 if rep_won else 0.40, roots=1 if rep_won else 0, max_roots=5,
            replay_source_seed=(seed + 1) % n,
        ))
    return runs


def _synthetic_dull_game() -> list[RunRecord]:
    runs: list[RunRecord] = []
    n = 20
    flat_seq = ["plant:p2", "wait"]
    for seed in range(n):
        runs.append(RunRecord(
            f"d-lazy-{seed}", "dull-trivial", "lazy", seed, won=(seed < 19), seconds=30.0,
            progress=1.0 if seed < 19 else 0.8, roots=5 if seed < 19 else 0, max_roots=5,
            max_dead_time_s=28.0, input_sequence=["idle"],
            first_third_root_loss=0.0, last_third_root_loss=0.0,
            first_third_threat_rate=0.5, last_third_threat_rate=0.5,
            first_third_action_rate=0.1, last_third_action_rate=0.0,
        ))
        for player in ("newbie", "newbie_plus1", "good", "choice_a", "choice_b", "shortcut", "replay_swap"):
            runs.append(RunRecord(
                f"d-{player}-{seed}", "dull-trivial", player, seed, won=True, seconds=30.0,
                progress=1.0, roots=5, max_roots=5, max_dead_time_s=22.0,
                input_sequence=flat_seq,
                first_third_root_loss=0.0, last_third_root_loss=0.0,
                first_third_threat_rate=0.5, last_third_threat_rate=0.5,
                first_third_action_rate=0.2, last_third_action_rate=0.0,
                branch_flip_changed=False, branch_pause_changed=False,
                branch_optimal_choice="A",
                replay_source_seed=((seed + 1) % n) if player == "replay_swap" else None,
            ))
        t_won = seed < 10
        runs.append(RunRecord(
            f"d-tun-{seed}", "dull-trivial", "tuned", seed, won=t_won, seconds=30.0,
            progress=1.0 if t_won else 0.30, roots=5 if t_won else 0, max_roots=5,
            halfway_lead=0.80 if t_won else -0.80,
            max_dead_time_s=22.0, input_sequence=flat_seq,
            first_third_root_loss=0.0, last_third_root_loss=0.0,
            first_third_threat_rate=0.5, last_third_threat_rate=0.5,
            first_third_action_rate=0.2, last_third_action_rate=0.0,
        ))
    return runs


def _synthetic_pure_luck_game(rng: random.Random) -> list[RunRecord]:
    """Pure coin-flip game that fakes S3/S4/S5-div/S7 while failing S1/S2/S5-replay/S6."""
    runs: list[RunRecord] = []
    n = 40
    for seed in range(n):
        for player in ("lazy", "newbie", "newbie_plus1", "good", "choice_a", "choice_b", "shortcut", "tuned", "replay_swap"):
            # Balanced 50/50 outcome independent of player skill
            won = ((seed + sum(ord(c) for c in player)) % 2) == 0
            prog = 1.0 if won else 0.65
            roots_end = 1 if won else 0
            h_lead = rng.uniform(-0.35, 0.35)
            # Random input jitter fakes sequence diversity, but replay still wins ~50%
            rand_seq = [f"rng:{rng.randint(0, 5)}", f"tap:{rng.randint(0, 5)}", f"btn:{rng.randint(0, 5)}"]
            runs.append(RunRecord(
                f"l-{player}-{seed}", "pure-luck", player, seed, won=won, seconds=40.0,
                progress=prog, roots=roots_end, max_roots=5,
                halfway_lead=h_lead,
                max_dead_time_s=rng.uniform(2.0, 4.0),
                input_sequence=rand_seq,
                first_third_root_loss=0.3, last_third_root_loss=1.8,
                first_third_threat_rate=0.5, last_third_threat_rate=1.6,
                first_third_action_rate=0.8, last_third_action_rate=1.5,
                branch_flip_changed=(seed % 2 == 0),
                branch_pause_changed=(seed % 2 == 0),
                branch_optimal_choice="A" if seed % 2 == 0 else "B",
                replay_source_seed=((seed + 1) % n) if player == "replay_swap" else None,
            ))
    return runs


def _run_self_test() -> int:
    rng = random.Random(42)
    records = (
        _synthetic_good_game(rng)
        + _synthetic_dull_game()
        + _synthetic_pure_luck_game(rng)
    )
    results = evaluate_all(records)
    print_report(results)

    failures: list[str] = []

    def _status_map(version: str) -> dict[int, set[str]]:
        rows, _ = results[version]
        mapping: dict[int, set[str]] = {}
        for r in rows:
            if r.is_verdict_row:
                mapping.setdefault(r.sign, set()).add(r.status)
        return mapping

    _, good_verdict = results["good-skill"]
    good_map = _status_map("good-skill")
    if good_verdict != "PASS":
        failures.append(f"Expected good-skill VERDICT=PASS, got {good_verdict}")
    for s in range(1, 8):
        if good_map.get(s) != {"PASS"}:
            failures.append(f"Expected good-skill S{s}=PASS, got {good_map.get(s)}")

    _, dull_verdict = results["dull-trivial"]
    dull_map = _status_map("dull-trivial")
    if dull_verdict != "FAIL":
        failures.append(f"Expected dull-trivial VERDICT=FAIL, got {dull_verdict}")
    for s in range(1, 8):
        if "FAIL" not in dull_map.get(s, set()):
            failures.append(f"Expected dull-trivial S{s} to FAIL, got {dull_map.get(s)}")

    _, luck_verdict = results["pure-luck"]
    luck_map = _status_map("pure-luck")
    if luck_verdict != "FAIL":
        failures.append(f"Expected pure-luck VERDICT=FAIL, got {luck_verdict}")
    for s in (1, 2, 5, 6):
        if "FAIL" not in luck_map.get(s, set()):
            failures.append(f"Expected pure-luck S{s} to FAIL, got {luck_map.get(s)}")
    # Confirm pure luck really can fake S3/S4/S7 yet still gets rejected decisively by S1/S2/S5/S6
    if luck_map.get(3) != {"PASS"}:
        failures.append(f"Expected pure-luck fixture to fake S3=PASS, got {luck_map.get(3)}")

    # Edge-case guard 1: 100% scripted comebacks must fail Sign 3
    rubber_runs = [
        RunRecord(f"rb-{i}", "rubber", "tuned", i, won=(i < 5), progress=(1.0 if i < 5 else 0.75),
                  roots=(2 if i < 5 else 0), max_roots=5, halfway_lead=(-0.5 if i < 5 else 0.5))
        for i in range(10)
    ]
    rb_res = _eval_sign3("rubber", {"tuned": rubber_runs})
    if rb_res.status != "FAIL":
        failures.append(f"Expected 100% comeback game to FAIL S3, got {rb_res.status}")

    # Edge-case guard 2: any invisible unfair failure must fail Sign 2
    unfair_runs = _synthetic_good_game(random.Random(7))
    unfair_runs[0].unfair_failures = 1
    uf_by_p: dict[str, list[RunRecord]] = {}
    for r in unfair_runs:
        uf_by_p.setdefault(r.player, []).append(r)
    uf_res = _eval_sign2("unfair", uf_by_p)
    if uf_res.status != "FAIL":
        failures.append(f"Expected unfair failure game to FAIL S2, got {uf_res.status}")

    if failures:
        print("\nSELF-TEST FAILED:")
        for msg in failures:
            print(f"  - {msg}")
        return 1

    print("\nSELF-TEST PASSED: good-skill passed all 7 signs; dull-trivial, pure-luck, 100%-comeback, and unfair-failure were rejected.")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Evaluate the 7 Signs of Fun for Briar Revolt.")
    parser.add_argument("--self-test", action="store_true", help="Run synthetic good/dull/pure-luck validation checks.")
    parser.add_argument("--dir", type=Path, default=Path(".taketurn/attempts"), help="TakeTurn attempts directory.")
    parser.add_argument("--json-input", type=Path, default=None, help="JSON array (or {runs: [...]}) from headless fun-lab.")
    args = parser.parse_args(argv)

    if args.self_test:
        return _run_self_test()

    if args.json_input is not None:
        if not args.json_input.exists():
            print(f"Error: JSON input file not found: {args.json_input}", file=sys.stderr)
            return 2
        records = load_json_input(args.json_input)
    else:
        records = load_taketurn_dir(args.dir)

    print_report(evaluate_all(records))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
