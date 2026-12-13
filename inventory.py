"""One stock ledger, shared between the offline and FastAPI servers."""
from contextlib import closing
from datetime import datetime
from pathlib import Path
import re
import sqlite3
from threading import Lock

from reorder import Planner, ROOT


class Invalid(ValueError):
    """An expected request error that is safe to show in the UI."""


def field(data, key, code=False):
    value = data.get(key)
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= 100:
        raise Invalid(f"Enter a valid {key} (1 to 100 characters).")
    value = value.strip()
    if code and not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", value):
        raise Invalid("Codes allow up to 40 letters, numbers, dashes or underscores.")
    return value.upper() if code else value


def units(data, key, minimum=0):
    raw = str(data.get(key))
    if not re.fullmatch(r"[0-9]{1,9}", raw) or int(raw) < minimum:
        raise Invalid(f"Enter whole units from {minimum} to 999999999.")
    return int(raw)


class Inventory:
    def __init__(self, path=None, mysql=None, planner=None):
        self.path = Path(path) if path else ROOT / "data" / "stockroom.db"
        self.mysql = mysql
        self.planner = planner or Planner(use_java=False)
        self.lock = Lock()
        if not mysql:
            self.path.parent.mkdir(exist_ok=True, parents=True)
        ddl = (ROOT / "schema.sql").read_text(encoding="utf-8")
        if not mysql:
            ddl = ddl.replace("AUTO_INCREMENT", "AUTOINCREMENT")
        with closing(self.connect()) as db:
            for statement in ddl.split(";"):
                if statement.strip():
                    self.query(db, statement)
            db.commit()

    def connect(self):
        if self.mysql:
            import pymysql
            return pymysql.connect(**self.mysql, charset="utf8mb4", connect_timeout=5)
        db = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        db.execute("PRAGMA foreign_keys = ON")
        return db

    def query(self, db, statement, args=()):
        with closing(db.cursor()) as cur:
            cur.execute(statement.replace("?", "%s") if self.mysql else statement, args)
            return cur.fetchall() if cur.description else []

    def request(self, change=None):
        with self.lock, closing(self.connect()) as db:
            try:
                self.query(db, "START TRANSACTION" if self.mysql else
                           ("BEGIN IMMEDIATE" if change is not None else "BEGIN"))
                if change is not None:
                    self.apply(db, change)
                snapshot = self.snapshot(db)
                db.commit()
                return snapshot
            except Exception:
                db.rollback()
                raise

    def apply(self, db, data):
        if not isinstance(data, dict):
            raise Invalid("Expected a JSON object.")
        action = data.get("action")
        if action == "Warehouse":
            code = field(data, "code", True)
            if self.query(db, "SELECT code FROM warehouses WHERE code=?", (code,)):
                raise Invalid("Warehouse code already exists.")
            self.query(db, "INSERT INTO warehouses(code,name) VALUES (?,?)",
                       (code, field(data, "name")))
            return
        sku = field(data, "sku", True)
        if action == "Product":
            if self.query(db, "SELECT sku FROM products WHERE sku=?", (sku,)):
                raise Invalid("SKU already exists.")
            self.query(db, "INSERT INTO products(sku,name,minimum) VALUES (?,?,?)",
                       (sku, field(data, "name"), units(data, "minimum")))
            return
        if action not in ("Receive", "Dispatch", "Transfer"):
            raise Invalid("Unknown action.")
        src = None if action == "Receive" else field(data, "origin", True)
        dst = None if action == "Dispatch" else field(data, "destination", True)
        qty = units(data, "qty", 1)
        note = data.get("note", "")
        if not isinstance(note, str) or len(note) > 100:
            raise Invalid("Use a reference of at most 100 characters.")
        if src == dst:
            raise Invalid("Choose two different warehouses.")
        # Serialize competing movements on this SKU before checking its balance.
        lock = " FOR UPDATE" if self.mysql else ""
        if not self.query(db, "SELECT sku FROM products WHERE sku=?" + lock, (sku,)):
            raise Invalid("Unknown SKU.")
        for location in (src, dst):
            if location and not self.query(db, "SELECT code FROM warehouses WHERE code=?", (location,)):
                raise Invalid("Unknown warehouse.")
        if src:
            available = self.query(db, """
                SELECT COALESCE(SUM(CASE WHEN destination=? THEN qty
                                         WHEN origin=? THEN -qty ELSE 0 END),0)
                FROM movements WHERE sku=?""", (src, src, sku))[0][0]
            if available < qty:
                raise Invalid(f"Only {available} units available at {src}.")
        self.query(db, """INSERT INTO movements(stamped,sku,origin,destination,qty,note)
                          VALUES(?,?,?,?,?,?)""",
                   (datetime.now().isoformat(timespec="seconds"), sku, src, dst, qty, note.strip()))

    def snapshot(self, db):
        products = self.query(db, "SELECT sku,name,minimum FROM products ORDER BY sku")
        sites = self.query(db, "SELECT code,name FROM warehouses ORDER BY code")
        moves = self.query(db, """SELECT id,stamped,sku,origin,destination,qty,note
                                  FROM movements ORDER BY id DESC""")
        balances = {sku: {code: 0 for code, _ in sites} for sku, _, _ in products}
        for _, _, sku, src, dst, qty, _ in moves:
            if src:
                balances[sku][src] -= qty
            if dst:
                balances[sku][dst] += qty
        totals = [(sum(balances[sku].values()), limit) for sku, _, limit in products]
        gaps = self.planner.gaps(totals)
        return {
            "products": [[*row, total[0], gap] for row, total, gap in
                         zip(products, totals, gaps, strict=True)],
            "warehouses": sites, "moves": moves, "stock": balances,
            "mode": "FastAPI + MySQL" if self.mysql else "SQLite",
            "engine": "Java" if self.planner.java else "Python"
        }
