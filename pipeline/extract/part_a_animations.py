"""Original animations for Part A questions the papers mark "[This question contains an animated GIF image.]".

The question PDFs hold one still frame and link the animation on IIT Bombay's site. This script
downloads each linked GIF into pipeline/raw/gif/ (git-ignored), checks it is a real multi-frame
GIF, copies it to content/part-a/images/<id>.gif and sets the question's "animation" field.

Run after the Part A extract scripts (they rewrite the question files without this field):
    pipeline/.venv/bin/python -I pipeline/extract/part_a_animations.py

Sources: the link in each official PDF (pipeline/raw/*/<year>-qp.pdf). UCEED 2022's official links
now answer 403; the Internet Archive holds both files as captured from IIT Bombay's own URLs.
UCEED 2021 Q31, 2023 Q56 and 2024 Q31 have no link in any copy found and no archived file: they
stay stills, and the app does not score them.
"""

import json
import shutil
import sys
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "pipeline" / "raw" / "gif"
CONTENT = ROOT / "content" / "part-a"

SOURCES = {
    "ceed-2020-q30": "https://www.ceed.iitb.ac.in/QPGIF/CEED2020_GIF/CEED2020_Q30.gif",
    "ceed-2021-q33": "https://www.ceed.iitb.ac.in/QPGIF/CEED2021_GIF/CEED21_Q33_GIF.gif",
    "ceed-2021-q38": "https://www.ceed.iitb.ac.in/QPGIF/CEED2021_GIF/CEED21_Q38_GIF.gif",
    "ceed-2022-q16": "https://www.ceed.iitb.ac.in/QPGIF/CEED2022_GIF/CEED2022_Q16.gif",
    "ceed-2024-q28": "https://www.ceed.iitb.ac.in/QPGIF/CEED2024_GIF/C1_28.gif",
    "ceed-2025-q20": "https://www.ceed.iitb.ac.in/QPGIF/CEED2025_GIF/CEED2025_Q20.gif",
    "ceed-2025-q35": "https://www.ceed.iitb.ac.in/QPGIF/CEED2025_GIF/CEED2025_Q35.gif",
    "ceed-2026-q05": "https://www.ceed.iitb.ac.in/QPGIF/CEED2026_GIF/CEED2026_Q05.gif",
    "ceed-2026-q16": "https://www.ceed.iitb.ac.in/QPGIF/CEED2026_GIF/CEED2026_Q16.gif",
    "ceed-2026-q35": "https://www.ceed.iitb.ac.in/QPGIF/CEED2026_GIF/CEED2026_Q35.gif",
    "uceed-2022-q06": "http://web.archive.org/web/20220302163557id_/http://www.uceed.iitb.ac.in/2022/assets/downloads/qps/UCEED2022_Q6.gif",
    "uceed-2022-q39": "http://web.archive.org/web/20220308030050id_/http://www.uceed.iitb.ac.in/2022/assets/downloads/qps/UCEED2022_Q39.gif",
}


def fetch(qid: str, url: str) -> Path:
    path = RAW / f"{qid}.gif"
    if not path.exists():
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=120) as r:
            path.write_bytes(r.read())
    with Image.open(path) as im:
        if im.format != "GIF" or getattr(im, "n_frames", 1) < 2:
            sys.exit(f"{qid}: {path} is not an animated GIF")
    return path


def main() -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    found = set()
    for f in sorted(CONTENT.glob("questions*.json")):
        questions = json.loads(f.read_text())
        for q in questions:
            if q["id"] not in SOURCES:
                q.pop("animation", None)
                continue
            if not q["animated"]:
                sys.exit(f"{q['id']} has a source but is not marked animated")
            src = fetch(q["id"], SOURCES[q["id"]])
            rel = f"images/{q['id']}.gif"
            shutil.copyfile(src, CONTENT / rel)
            q["animation"] = rel
            found.add(q["id"])
        f.write_text(json.dumps(questions, indent=2) + "\n")
    missing = set(SOURCES) - found
    if missing:
        sys.exit(f"sources for unknown questions: {sorted(missing)}")
    print(f"animations: {len(found)} set")


if __name__ == "__main__":
    main()
