"""Start the local app. The URL is printed only after a successful HTTP probe."""
import argparse
from functools import partial
import getpass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import socket
import threading
import time
import traceback
from urllib.request import build_opener, ProxyHandler
import webbrowser

from inventory import Inventory, Invalid
from reorder import Planner, ROOT

HOST = "127.0.0.1"
FILES = {"/": ("index.html", "text/html"), "/style.css": ("style.css", "text/css"),
         "/demo.js": ("demo.js", "text/javascript"), "/app.js": ("app.js", "text/javascript")}


def assets():
    result = {}
    for url, (filename, mime) in FILES.items():
        content = (ROOT / filename).read_text(encoding="utf-8")
        if url == "/":
            content = content.replace("<!-- backend -->", '<meta name="stockroom" content="api">')
        result[url] = (content, mime)
    return result


def allowed(headers, port):
    hosts = (f"{HOST}:{port}", f"localhost:{port}")
    origin = headers.get("origin")
    return (headers.get("host") in hosts and
            (origin is None or origin in ["http://" + h for h in hosts]))


def execute(store, body=None):
    try:
        data = None
        if body is not None:
            data = json.loads(body)
            if not isinstance(data, dict):
                raise Invalid("Expected a JSON object.")
        return 200, store.request(data)
    except (Invalid, json.JSONDecodeError, UnicodeDecodeError) as exc:
        return 400, {"error": str(exc)}
    except Exception:
        traceback.print_exc()
        return 500, {"error": "Storage unavailable. Check the server window and reload."}


class Handler(BaseHTTPRequestHandler):
    def __init__(self, *args, store, files, **kwargs):
        self.store, self.files = store, files
        super().__init__(*args, **kwargs)

    def reply(self, status, value, mime="application/json"):
        raw = (json.dumps(value) if mime == "application/json" else value).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if not allowed(self.headers, self.server.server_port):
            return self.reply(403, {"error": "Use the printed local URL."})
        if self.path in self.files:
            return self.reply(200, *self.files[self.path])
        if self.path == "/api/state":
            return self.reply(*execute(self.store))
        if self.path == "/health":
            return self.reply(200, {"app": "Stockroom"})
        self.reply(404, {"error": "Unknown path."})

    def do_POST(self):
        if not allowed(self.headers, self.server.server_port):
            return self.reply(403, {"error": "Use the printed local URL."})
        if self.path != "/api/changes":
            return self.reply(404, {"error": "Unknown path."})
        length = self.headers.get("Content-Length", "")
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, {"error": "Send JSON."})
        if not length.isdigit() or len(length) > 5 or int(length) > 16384:
            return self.reply(413, {"error": "Invalid request size."})
        self.reply(*execute(self.store, self.rfile.read(int(length))))


def offline(store, port=0):
    handler = partial(Handler, store=store, files=assets())
    return ThreadingHTTPServer((HOST, port), handler)


def fast_api(store, port):
    from fastapi import FastAPI, Request
    from fastapi.responses import JSONResponse, Response
    from starlette.concurrency import run_in_threadpool
    api = FastAPI(title="Stockroom WMS", version="2.0")
    files = assets()

    @api.middleware("http")
    async def local_only(request: Request, call_next):
        if not allowed(request.headers, port):
            return JSONResponse({"error": "Use the printed local URL."}, 403)
        result = await call_next(request)
        result.headers["Cache-Control"] = "no-store"
        return result

    @api.get("/health")
    def health():
        return {"app": "Stockroom"}

    @api.get("/api/state")
    def get_inventory():
        status, result = execute(store)
        return JSONResponse(result, status)

    @api.post("/api/changes", openapi_extra={"requestBody": {"required": True, "content": {
        "application/json": {"schema": {"type": "object"}, "example": {
            "action": "Warehouse", "code": "WH1", "name": "Main warehouse"}}}}})
    async def change(request: Request):
        if request.headers.get("content-type", "").split(";")[0] != "application/json":
            return JSONResponse({"error": "Send JSON."}, 415)
        body = bytearray()
        async for part in request.stream():
            body.extend(part)
            if len(body) > 16384:
                return JSONResponse({"error": "Invalid request size."}, 413)
        status, result = await run_in_threadpool(execute, store, bytes(body))
        return JSONResponse(result, status)

    def static(request: Request):
        content, mime = files[request.url.path]
        return Response(content, media_type=mime)

    for url in files:
        api.add_api_route(url, static, methods=["GET"], include_in_schema=False)
    return api


def announce(port, launch):
    url = f"http://{HOST}:{port}/"
    local = build_opener(ProxyHandler({}))
    for _ in range(80):
        try:
            with local.open(url + "health", timeout=0.5) as response:
                if json.load(response).get("app") == "Stockroom":
                    break
        except (OSError, ValueError):
            pass
        time.sleep(0.1)
    else:
        print("Startup check failed. Open index.html for the browser demo.", flush=True)
        return
    print(f"\nStockroom is ready: {url}\nKeep this window open. Ctrl+C stops the server.",
          flush=True)
    if launch:
        webbrowser.open(url)


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--mysql", action="store_true")
    args.add_argument("--no-browser", action="store_true")
    args.add_argument("--no-java", action="store_true")
    args.add_argument("--port", type=int, default=0, help="0 selects a free local port")
    args.add_argument("--db", help="Offline SQLite file")
    cfg = args.parse_args()
    print("Starting Stockroom. Checking the local runtime...", flush=True)
    planner = Planner(use_java=not cfg.no_java)
    print("Reorder calculations:", "Java" if planner.java else "Python", flush=True)
    mysql = None
    if cfg.mysql:
        import uvicorn
        mysql = dict(host=HOST, database="stockroom",
                     user=os.getenv("STOCKROOM_USER") or input("MySQL username: ").strip(),
                     password=os.getenv("STOCKROOM_PASSWORD") or getpass.getpass("MySQL password: "))
    store = Inventory(path=cfg.db, mysql=mysql, planner=planner)
    store.request()
    if cfg.mysql:
        with socket.socket() as sock:
            sock.bind((HOST, cfg.port))
            port = sock.getsockname()[1]
            api = fast_api(store, port)
            server = uvicorn.Server(uvicorn.Config(api, host=HOST, port=port))
            threading.Thread(target=announce, args=(port, not cfg.no_browser), daemon=True).start()
            server.run(sockets=[sock])
    else:
        with offline(store, cfg.port) as server:
            threading.Thread(target=announce, args=(server.server_port, not cfg.no_browser),
                             daemon=True).start()
            server.serve_forever()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("Stockroom stopped.")
