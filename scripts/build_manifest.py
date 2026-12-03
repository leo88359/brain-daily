"""檢查 data/news/ 每日題庫格式，刪除 30 天前的舊檔，重建 manifest.json。
排程任務每寫完一天的檔案就可以執行一次，所以中斷後重跑也安全（冪等）。
用法：python3 scripts/build_manifest.py [--today YYYY-MM-DD]"""
import json, pathlib, re, sys, datetime
NEWS = pathlib.Path(__file__).resolve().parent.parent / "data" / "news"
today = datetime.date.today()
if "--today" in sys.argv:
    today = datetime.date.fromisoformat(sys.argv[sys.argv.index("--today") + 1])

def valid(p):
    j = json.loads(p.read_text(encoding="utf-8"))
    assert j["date"] == p.stem, "date mismatch"
    assert j["items"], "no items"
    for it in j["items"]:
        assert it["title"] and it["body"] and it["category"]
        assert it.get("source"), "missing source（每篇都要有出處）"
        assert str(it.get("url", "")).startswith("https://"), "missing url（每篇都要附原文網址）"
        assert 2 <= len(it["questions"]) <= 4
        for q in it["questions"]:
            assert len(q["options"]) >= 3 and 0 <= q["answer"] < len(q["options"])
    return True

dates, bad = [], []
for p in sorted(NEWS.glob("*.json")):
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", p.stem):
        continue
    if datetime.date.fromisoformat(p.stem) < today - datetime.timedelta(days=30):
        p.unlink(); continue
    try:
        valid(p); dates.append(p.stem)
    except Exception as e:
        bad.append(f"{p.name}: {e}")
# 常備題庫也檢查出處
try:
    for it in json.loads((NEWS / "evergreen.json").read_text(encoding="utf-8"))["items"]:
        assert it.get("source") and str(it.get("url", "")).startswith("https://"), it.get("title")
except Exception as e:
    bad.append(f"evergreen.json: missing source/url {e}")
(NEWS / "manifest.json").write_text(json.dumps({"updated": datetime.datetime.now().isoformat(timespec="minutes"), "dates": dates}, ensure_ascii=False, indent=1), encoding="utf-8")
print("dates:", dates[0] if dates else "-", "→", dates[-1] if dates else "-", f"({len(dates)} days)")
if bad:
    print("INVALID:", *bad, sep="\n  "); sys.exit(1)
