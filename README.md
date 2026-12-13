# Stockroom · Warehouse management

Track inventory across multiple locations, receive deliveries, transfer units and identify which products need replenishment. A transfer is one ledger entry, so the warehouse totals change together.

**Try it first** — Download and extract the complete repository, then open **index.html** in Chrome or Edge. The browser demo starts with three warehouses, eight products and sample transactions. No installation, account or network connection is needed. When browser storage is available, the demo remembers edits on that device.

## Start a local server

| Mode | Start on Windows | Storage | Reorder calculation |
| --- | --- | --- | --- |
| Browser demo | Open `index.html` | Browser storage or memory | JavaScript |
| Local app | Run `Start.cmd` | SQLite in `data/stockroom.db` | Java 17+ or Python |
| FastAPI | Run `Start-MySQL.cmd` | MySQL 8 | Java 17+ or Python |

1. Extract **all** files to a writable folder. Install Python 3.10 or newer for either server mode.
2. Double-click **Start.cmd**. It selects an available loopback port and checks the server before opening your browser. Use the **Stockroom is ready** URL in the window if the browser does not open automatically.
3. Keep the window open while working. Press Ctrl+C to stop. On the next launch, use the new address. Each mode stores its own data. Both database modes start empty.

From a terminal in this folder, use `python app.py` (or `python3 app.py` on Linux/macOS). Set `JAVA_HOME` to your JDK folder or add its bin directory to PATH to enable Java. The app displays the active calculator. For a fixed address use `python app.py --port 8080` when port 8080 is free. Use `--no-java` or `--no-browser` to skip those startup steps.

### FastAPI and MySQL

Start a local MySQL 8.0.16+ server on port 3306. Create a dedicated database once in MySQL Workbench.

```sql
CREATE DATABASE IF NOT EXISTS stockroom CHARACTER SET utf8mb4;
```

Use a local MySQL account with CREATE, REFERENCES, SELECT and INSERT permissions on this database. On Windows, the MySQL launcher creates a virtual environment and installs the packages in requirements.txt on first use. Internet access is required for installation. Enter your database username and password at the prompt. Keep credentials out of source control.

To start manually in an activated environment, run `python -m pip install -r requirements.txt` followed by `python app.py --mysql`. Append `/docs` to the printed base address for the FastAPI explorer. The optional environment variables STOCKROOM_USER and STOCKROOM_PASSWORD are read at runtime. No password is required for SQLite.

## Test a business workflow

| Page | Action | Expected result |
| --- | --- | --- |
| Warehouses | Create MUM and PUN | Two locations |
| Products | Add KB-1 with a minimum of 10 | 10 units needed |
| Receive | Receive 12 at MUM | 12 available |
| Transfer | Move 5 from MUM to PUN | MUM 7, PUN 5 |
| Dispatch | Dispatch 3 from PUN | MUM 7, PUN 2 |
| Reorder | Check KB-1 | 1 unit needed |
| Dispatch | Try to dispatch another 3 from PUN | Request rejected, no extra movement |

Use the Dashboard for the seven-day chart, Inventory for warehouse balances and History to filter by movement type, location or reference. The Guide page explains the flow. In the preloaded demo, MUM and PUN already exist.

## Architecture

```mermaid
flowchart TD
  UI["HTML, CSS and JavaScript"] -->|Demo| Demo["Browser ledger"]
  UI -->|Local HTTP| HTTP["Python HTTP server"]
  UI -->|MySQL mode| API["FastAPI"]
  HTTP --> Logic["Inventory validation and transactions"]
  API --> Logic
  Logic --> SQLite[(SQLite)]
  Logic --> MySQL[(MySQL)]
  Logic --> Java["Java reorder calculator"]
```

- **Stock** equals all incoming units minus all outgoing units for a given SKU and warehouse.
- **Reorder quantity** equals the larger of zero and the SKU minimum minus total stock across locations.
- **Concurrency** uses a SQLite write transaction or a MySQL product row lock before the availability check. A failed request rolls back the whole transaction.
- **Storage** uses a movement history with no separate editable balance. A receipt has no origin, a dispatch has no destination and a transfer has both.

```mermaid
erDiagram
  PRODUCTS ||--o{ MOVEMENTS : tracks
  WAREHOUSES o|--o{ MOVEMENTS : origin
  WAREHOUSES o|--o{ MOVEMENTS : destination
  PRODUCTS {
    varchar sku PK
    varchar name
    int minimum
  }
  WAREHOUSES {
    varchar code PK
    varchar name
  }
  MOVEMENTS {
    int id PK
    varchar stamped
    varchar sku FK
    varchar origin FK
    varchar destination FK
    int qty
    varchar note
  }
```

## HTTP interface

`GET /health` checks readiness. `GET /api/state` returns products, warehouses, movements, balances and the active runtime. Send one JSON object to `POST /api/changes` with the Content-Type header set to application/json. Each successful write returns the new snapshot.

```json
{"action":"Transfer","sku":"KB-1","origin":"MUM","destination":"PUN","qty":5,"note":"TR-1001"}
```

| Action | Required fields in addition to action |
| --- | --- |
| Warehouse | code, name |
| Product | sku, name, minimum |
| Receive | sku, destination, qty |
| Dispatch | sku, origin, qty |
| Transfer | sku, origin, destination, qty |

## Source and tests

- `index.html`, `style.css`, `app.js` implement the ten views. `demo.js` supplies a browser-only ledger.
- `app.py` handles the two local servers. `inventory.py` and `schema.sql` implement database operations.
- `Reorder.java` and `reorder.py` calculate replenishment in batches.
- `python -m unittest -v` runs the SQLite, HTTP, concurrency and Java checks. The Java test is skipped without a working JDK.
- `node --test test_demo.js` runs the browser ledger and rendering tests using Node.js 20+ without npm dependencies.
- `python build_demo.py` builds a standalone Stockroom-Demo.html file for offline sharing.

## Scope and troubleshooting

This is a single-user portfolio project. It listens only on the loopback interface and has no authentication. Use sample data for demonstrations. Browser mode is intended for one tab. The server loads full movement history, so large datasets would require pagination and aggregated balances.

If a bookmarked localhost address fails, restart the launcher and copy the newly printed address. If startup fails, open the extracted folder in a terminal and run `python app.py --no-java` to see the error. If the UI has no styles, ensure you extracted the whole archive. Back up the SQLite file with the app stopped. Never commit local databases, exports or passwords.


## Contributors

- **[yashpotdukhe-beep](https://github.com/yashpotdukhe-beep)** defined the project requirements and published Stockroom.
- **ChatGPT (OpenAI)** assisted with application design, implementation, automated tests and documentation.
