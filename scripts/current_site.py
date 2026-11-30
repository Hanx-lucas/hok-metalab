"""Package the lightweight current view alongside the immutable V2 research board."""
import hashlib
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
V2_HTML = "e4b0b16033cd3ae5d03561a4500e318ea3314ed13e668d734408691c3f9e41e4"
V2_SNAPSHOT = "32dd4ac9125d9abcbf4eec6ec603ea968eefe1db68ae5d3b5a58abbaaeb79c5d"


def current_snapshot(existing, build_status):
    path = ROOT / "data/current/feed.json"
    feed = json.loads(path.read_bytes())
    source = {
        "label": "当期英雄评分与逐局 BP 档案",
        "classification": "公开汇总与派生指标",
        "provider": "腾讯赛事公开接口、苏苏助手、Fire-Phoenixs",
        "links": [{"label": k, "url": r["url"]} for k, r in feed["sources"].items()],
        "files": ["data/current/feed.json", "data/current/receipts.json"],
        "metricDefinitions": [{"label":"综合强度", "definition":"双场景 30% T + 70% D，仅日常 100% D，日常缺失留空。"}],
        "caveats": ["日常统计窗口和样本量未公开。BP档案、赛事和排位各自标注日期。"],
    }
    return {"id": existing["id"], "title": "HoK MetaLab · 朱雀门夜报", "surface": "dashboard",
            "buildStatus": build_status, "status": "reviewed", "filters": [],
            "generatedAt": feed["day"] + "T00:00:00+08:00",
            "sourceSnapshotSha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "queries": {"edition": {"rows": [feed], "source": source}}}


def include_current_files(destination):
    published = ROOT / "output/github-pages-repository/docs"
    snapshot = f"snapshot.{V2_SNAPSHOT}.json"
    home = published / "archive.html"
    if not home.exists():
        home = published / "index.html"
    for source, name, digest in [(home, "archive.html", V2_HTML), (published/snapshot, snapshot, V2_SNAPSHOT)]:
        if hashlib.sha256(source.read_bytes()).hexdigest() != digest:
            raise ValueError(f"Invalid archived V2 resource: {name}")
        if source.resolve() != (destination/name).resolve():
            shutil.copy2(source, destination/name)
    shutil.copy2(ROOT / "data/current/feed.json", destination/"current.json")
