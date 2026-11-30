"""Build a reviewed current-season feed. A failed source leaves the published feed intact."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import time
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / ".deps"), str(ROOT)]
from hoklab.coverage_audit import daily_bp_contract, official_bp_contract
from hoklab.daily import SEGMENTS, normalize_current
from hoklab.strength import OFFICIAL_LANES
from hoklab.strength_v2 import score_pool

LEAGUE = "https://prod.comp.smoba.qq.com/leaguesite"
SUSU = "https://api.91m.top/hero/app?"
BP = "https://api.github.com/repos/Fire-Phoenixs/kpl-bp-dataset"
DATA = ROOT / "data/current"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def collect(bp_cache=None):
    raw, receipts = {}, {}

    def get(key, url, post=False):
        headers = {"User-Agent": "HoK-MetaLab/3 public noncommercial research",
                   "Accept": "application/vnd.github.raw+json" if "/contents/" in url else "application/json"}
        if url.startswith(BP + "/") and os.environ.get("GITHUB_TOKEN"):
            headers["Authorization"] = "Bearer " + os.environ["GITHUB_TOKEN"]
        req = urllib.request.Request(url, headers=headers, data=b"" if post else None)
        for attempt in range(3):
            try:
                with urllib.request.urlopen(req, timeout=35) as response:
                    body = response.read()
                break
            except OSError as exc:
                if attempt == 2 or getattr(exc, "code", None) in (401, 403, 429):
                    raise
                time.sleep(2 ** attempt)
        result = json.loads(body)
        if post:
            require(result["status"]["code"] == 200, "Daily provider rejected request")
            time.sleep(2)
        raw[key] = body
        receipts[key] = {"url": url, "sha256": hashlib.sha256(body).hexdigest(),
                         "method": "POST" if post else "GET"}
        return result

    get("heroes", "https://pvp.qq.com/web201605/js/herolist.json")
    leagues = get("leagues", LEAGUE + "/leagues/open")
    event = latest_event(leagues)
    get("arena", LEAGUE + "/league/hero/settle_list/open?league_id=" + event["league_id"])
    info_url = SUSU + "type=getAppInfo&gameType=wzry"
    info = get("daily_info", info_url, True)
    for did in SEGMENTS:
        get(f"daily_{did}", SUSU + f"type=getRanking&aid=0&bid=0&cid=0&did={did}&gameType=wzry", True)
    require(daily_date(info) == daily_date(get("daily_info", info_url, True)), "Daily edition changed during retrieval")
    if bp_cache:
        stored = json.loads((bp_cache / "receipts.json").read_bytes())
        for key in ("bp_version", "bp_stats", "bp_events"):
            raw[key] = (bp_cache / (key + ".json")).read_bytes()
            receipts[key] = stored[key]
            require(hashlib.sha256(raw[key]).hexdigest() == stored[key]["sha256"], "BP cache mismatch")
        return raw, receipts
    head = get("bp_version", BP + "/commits/main")["sha"]
    require(re.fullmatch("[a-f0-9]{40}", head), "Invalid upstream revision")
    for key, file in [("bp_stats", "stats/summary.json"), ("bp_events", "leagues.json")]:
        get(key, BP + f"/contents/data/{file}?ref={head}")
    return raw, receipts


def latest_event(obj):
    return max((e for e in obj["results"] if e["status"] == 2 and e["league_type_name"] == "kpl"),
               key=lambda e: (e["end_time"], e["league_id"]))


def daily_date(info):
    value = info["data"]["appInfo"]["updateInfo"]["daily"][:10]
    return date.fromisoformat(value).isoformat()


def by_id(rows):
    result = {r["hero_id"]: r for r in rows}
    require(len(result) == len(rows), "Duplicate hero identity")
    return result


def score_scene(rows, heroes, arena):
    audit = official_bp_contract(rows) if arena else daily_bp_contract(rows)
    lookup = by_id(rows)
    output, pool = [], []
    for hero in heroes:
        hid = hero["id"]
        r = lookup.get(hid, {})
        win = r.get("winRate")
        reason = ""
        n, wins, losses = r.get("battles"), r.get("wins"), r.get("losses")
        if not r:
            reason = "来源无记录"
        elif win is None or not 0 <= win <= 1:
            reason = "胜率缺失或越界"
        elif arena and (not all(isinstance(i, int) and i >= 0 for i in (n, wins, losses))
                        or not n or wins + losses != n or abs(wins / n - win) > .000061):
            reason = "胜负计数待核"
        elif not audit[hid]["bp_valid"]:
            reason = audit[hid]["bp_reason"]
        elif arena and n < 30:
            reason = "少于30场"
        if not reason:
            pool.append({"hero_id": hid, "wRaw": (wins + 10) / (n + 20) if arena else win,
                         "bpRate": audit[hid]["bpRate"]})
        output.append({"id": hid, "win": win, "pick": r.get("pickRate"), "ban": r.get("banRate"),
                       "n": n, "wins": wins, "reason": reason})
    scored = score_pool(pool)
    require(len(scored) >= 5, "Too few eligible observations to release a ranking")
    for row in output:
        s = scored.get(row["id"])
        row.update({key: round(s[key], 8) if s else None for key in ("score", "E", "B", "wRaw")})
    return output


def build(raw, receipts):
    obj = {k: json.loads(v) for k, v in raw.items()}
    heroes = [{"id": int(h["ename"]), "name": h["cname"], "lanes": [
        OFFICIAL_LANES[k] for k in str(h.get("roles", "")).split("|") if k in OFFICIAL_LANES]}
              for h in obj["heroes"]]
    ids = {h["id"] for h in heroes}
    require(len(ids) == len(heroes) and len(ids) >= 100, "Incomplete or duplicate catalog")
    event = latest_event(obj["leagues"])
    require(receipts["arena"]["url"].endswith("=" + event["league_id"]), "League mismatch")
    arena = []
    for r in obj["arena"]["data"]:
        s, bp = r["statistics_info"], r["bp_statistics_info"]
        arena.append({"hero_id": int(r["hero_info"]["hero_id"]), "battles": s.get("battle_count"),
                      "wins": s.get("victory_battle_count"), "losses": s.get("defeated_battle_count"),
                      "winRate": s.get("win_rate"), "pickRate": bp.get("pick_rate"), "banRate": bp.get("ban_rate"),
                      "picks": bp.get("pick_num"), "bans": bp.get("ban_num")})
    observed = daily_date(obj["daily_info"])
    segments, extra = {}, {}
    for did, label in SEGMENTS.items():
        rows = normalize_current(obj[f"daily_{did}"], label, observed)
        require(len(rows) >= len(ids) * .75, f"Incomplete daily response for {label}")
        extra[label] = [r["hero"] for r in rows if r["hero_id"] not in ids]
        segments[label] = score_scene(rows, heroes, False)
    stats = obj["bp_stats"]
    events = []
    for e in obj["bp_events"]:
        n, games = e["games_complete"], e["games"]
        s = stats["side_stats_by_league"].get(str(e["league_id"]), {})
        blue, red = s.get("blue_wins", 0), s.get("red_wins", 0)
        require(0 <= n <= games and blue + red == n, "BP outcomes do not reconcile")
        events.append({"id": e["league_id"], "name": e["league_name"], "year": e["year"], "games": games,
                       "complete": n, "blue": blue, "red": red})
    require(len({e["id"] for e in events}) == len(events), "Duplicate BP event")
    for key, total in [("complete", "games_complete"), ("games", "games")]:
        require(sum(e[key] for e in events) == stats["coverage"][total], "BP totals disagree")
    return {"version": 1, "day": observed, "event": event["league_name"], "eventEnd": event["end_time"][:10],
            "eventId": event["league_id"], "heroes": heroes, "arena": score_scene(arena, heroes, True),
            "daily": segments, "excludedDaily": extra, "bpDate": stats["generated_at"][:10],
            "bpVersion": obj["bp_version"]["sha"], "bpEvents": events, "sources": receipts}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--bp-cache", type=Path, help="Use a hash-verified, revision-pinned BP archive")
    args = parser.parse_args()
    if args.offline:
        receipts = json.loads((DATA / "receipts.json").read_bytes())
        raw = {k: (DATA / "raw" / (k + ".json")).read_bytes() for k in receipts}
        for k, body in raw.items():
            require(hashlib.sha256(body).hexdigest() == receipts[k]["sha256"], f"Hash mismatch: {k}")
    else:
        raw, receipts = collect(args.bp_cache)
    feed = build(raw, receipts)
    path = DATA / "feed.json"
    if path.exists():
        old = json.loads(path.read_bytes())
        require(feed["day"] >= old["day"] and feed["eventEnd"] >= old["eventEnd"], "Source edition regressed")
    (DATA / "raw").mkdir(parents=True, exist_ok=True)
    for k, body in raw.items():
        (DATA / "raw" / (k + ".json")).write_bytes(body)
    (DATA / "receipts.json").write_text(json.dumps(receipts, indent=2), encoding="utf-8")
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(feed, ensure_ascii=False, allow_nan=False, separators=(",", ":")), encoding="utf-8")
    temp.replace(path)
    print(feed["day"], feed["event"], len(feed["heroes"]), "catalog heroes", len(feed["bpEvents"]), "BP events")


if __name__ == "__main__":
    main()
