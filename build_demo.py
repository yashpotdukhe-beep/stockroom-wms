"""Create a single downloadable demo. No server or build tools required to open it."""
from pathlib import Path
import sys

base = Path(__file__).resolve().parent
html = (base / "index.html").read_text(encoding="utf-8")
css = (base / "style.css").read_text(encoding="utf-8")
html = html.replace('<link rel="stylesheet" href="style.css">', "<style>" + css + "</style>")
for asset in ("demo.js", "app.js"):
    source = (base / asset).read_text(encoding="utf-8")
    html = html.replace(f'<script defer src="{asset}"></script>', "")
    html = html.replace("</body>", "<script>\n" + source + "\n</script>\n</body>")
target = Path(sys.argv[1] if len(sys.argv) > 1 else "Stockroom-Demo.html")
target.write_text(html, encoding="utf-8")
print("Built", target)
