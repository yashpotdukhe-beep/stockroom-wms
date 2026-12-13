"""Run with python -m unittest -v. All writes go to disposable databases."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import tempfile
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, build_opener, ProxyHandler

from app import offline
from inventory import Inventory, Invalid
from reorder import Planner


class StockTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "test.db"
        self.store = Inventory(self.path)
        for site in ["A", "B"]:
            self.post("Warehouse", code=site, name="Site " + site)
        self.post("Product", name="Test keyboard", minimum=10)
        self.post("Receive", destination="A", qty=12, note="PO-1")

    def post(self, action, **kwargs):
        return self.store.request(dict(action=action, sku="kb-1", **kwargs))

    def test_transfer_dispatch_reopen(self):
        state = self.post("Transfer", origin="A", destination="B", qty=5)
        self.assertEqual(state["products"][0][-2:], [12, 0])
        self.post("Dispatch", origin="B", qty=3)
        saved = Inventory(self.path).request()
        self.assertEqual(saved["stock"]["KB-1"], {"A": 7, "B": 2})
        self.assertEqual(saved["products"][0][-2:], [9, 1])
        self.assertEqual(len(saved["moves"]), 3)

    def test_validation_rolls_back(self):
        original = self.store.request()
        for bad in [0, -1, 1.2, True, "10.0", "1e1", 13]:
            with self.subTest(qty=bad), self.assertRaises(Invalid):
                self.post("Dispatch", origin="A", qty=bad)
        for dst in ["a", "MISSING"]:
            with self.assertRaises(Invalid):
                self.post("Transfer", origin="A", destination=dst, qty=1)
        with self.assertRaises(Invalid):
            self.post("Product", name="Duplicate", minimum=0)
        self.assertEqual(original, self.store.request())

    def test_two_clients_cannot_oversell(self):
        other = Inventory(self.path)

        def dispatch(store):
            try:
                store.request(dict(action="Dispatch", sku="KB-1", origin="A", qty=8))
                return True
            except Invalid:
                return False
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(sum(pool.map(dispatch, [self.store, other])), 1)
        self.assertEqual(self.store.request()["stock"]["KB-1"]["A"], 4)

    def test_http_round_trip(self):
        server = offline(self.store)
        self.addCleanup(server.server_close)
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        self.addCleanup(server.shutdown)
        local = build_opener(ProxyHandler({}))
        url = "http://127.0.0.1:" + str(server.server_port)
        for path, content in [("/", b'content="api"'), ("/style.css", b".brand"),
                              ("/app.js", b"dashboard"), ("/demo.js", b"sample"),
                              ("/health", b"Stockroom"), ("/api/state", b"KB-1")]:
            with local.open(url + path, timeout=5) as r:
                self.assertIn(content, r.read())
        req = Request(url + "/api/changes", headers={"Content-Type": "application/json"},
                      data=json.dumps(dict(action="Dispatch", origin="A", sku="KB-1", qty=9)).encode())
        with local.open(req, timeout=5) as r:
            self.assertEqual(json.load(r)["stock"]["KB-1"]["A"], 3)
        for expected in (400, 403):
            if expected == 403:
                req.add_header("Origin", "https://example.org")
            with self.assertRaises(HTTPError) as err:
                local.open(req, timeout=5)
            self.assertEqual(err.exception.code, expected)
            err.exception.close()
        with self.assertRaises(HTTPError) as err:
            local.open(url + "/data/stockroom.db", timeout=5)
        self.assertEqual(err.exception.code, 404)
        err.exception.close()

    def test_java_matches_python(self):
        planner = Planner()
        if not planner.java:
            self.skipTest("Install JDK 17+ to run the Java integration test.")
        pairs = [(10, 10), (90, 10), (0, 3), (17, 40)]
        self.assertEqual(planner.gaps(pairs), Planner(False).gaps(pairs))
        self.assertTrue(planner.java)


if __name__ == "__main__":
    unittest.main()
