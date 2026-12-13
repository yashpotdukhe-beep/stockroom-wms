"use strict";
// Local demonstration only. The Python and MySQL modes never read browser data.
const Demo = (() => {
  const key = "stockroom.wms.demo.v2";

  function sample() {
    const products = [
      ["KB-101", "Mechanical keyboard", 50], ["MS-230", "Wireless mouse", 75],
      ["DK-400", "USB-C dock", 45], ["HD-810", "Studio headphones", 40],
      ["CB-150", "Braided USB cable", 90], ["MN-270", "27-inch monitor", 35],
      ["SD-510", "Portable SSD", 60], ["WC-108", "HD webcam", 45]
    ];
    const warehouses = [["MUM", "Mumbai Central"], ["PUN", "Pune East"], ["NGP", "Nagpur Hub"]];
    const moves = [];
    function add(daysAgo, sku, origin, destination, qty) {
      const date = new Date();
      date.setDate(date.getDate() - daysAgo);
      date.setMinutes(date.getMinutes() - (30 - moves.length) * 9);
      const id = moves.length + 1;
      moves.unshift([id, date.toISOString(), sku, origin, destination, qty,
        (origin ? destination ? "TR-" : "SO-" : "PO-") + (4200 + id)]);
    }
    [120, 165, 65, 86, 195, 40, 110, 95].forEach((n, i) =>
      add(6 - Math.floor(i / 2), products[i][0], null, warehouses[i % 3][0], n));
    add(6, "MS-230", "PUN", null, 39);
    add(5, "DK-400", "NGP", null, 38);
    add(4, "HD-810", "MUM", "NGP", 30);
    add(4, "KB-101", "MUM", null, 64);
    add(3, "MN-270", "NGP", null, 22);
    add(2, "KB-101", null, "PUN", 82);
    add(2, "CB-150", "PUN", null, 74);
    add(1, "HD-810", null, "MUM", 126);
    add(1, "SD-510", "MUM", null, 83);
    add(0, "WC-108", "PUN", "MUM", 25);
    add(0, "MS-230", null, "NGP", 95);
    add(0, "CB-150", "PUN", null, 24);
    add(0, "KB-101", "PUN", "NGP", 32);
    return {products, warehouses, moves};
  }

  function snapshot(data) {
    const {products, warehouses, moves} = data;
    const stock = Object.fromEntries(products.map(([sku]) =>
      [sku, Object.fromEntries(warehouses.map(([code]) => [code, 0]))]));
    for (const [, , sku, src, dst, qty] of moves) {
      if (src) stock[sku][src] -= qty;
      if (dst) stock[sku][dst] += qty;
    }
    return {warehouses, moves, stock, mode: "Browser demo", engine: "JavaScript",
      products: products.map(([sku, name, min]) => {
        const total = Object.values(stock[sku]).reduce((a, b) => a + b, 0);
        return [sku, name, min, total, Math.max(0, min - total)];
      })};
  }

  function change(data, input) {
    const code = v => {
      const s = String(v ?? "").trim();
      if (!/^[a-zA-Z0-9_-]{1,40}$/.test(s)) throw Error("Check your code or SKU.");
      return s.toUpperCase();
    };
    const count = (v, low) => {
      if (!/^[0-9]{1,9}$/.test(String(v)) || Number(v) < low) throw Error("Check the quantity.");
      return Number(v);
    };
    const {products, warehouses, moves} = data;
    const {action} = input;
    if (action === "Product" || action === "Warehouse") {
      const product = action === "Product";
      const rows = product ? products : warehouses;
      const id = code(product ? input.sku : input.code);
      const name = (input.name || "").trim();
      if (!name || name.length > 100) throw Error("Enter a valid name.");
      if (rows.some(row => row[0] === id)) throw Error("That code already exists.");
      rows.push(product ? [id, name, count(input.minimum, 0)] : [id, name]);
      return;
    }
    if (!["Receive", "Dispatch", "Transfer"].includes(action)) throw Error("Invalid action.");
    const sku = code(input.sku);
    const src = action === "Receive" ? null : code(input.origin);
    const dst = action === "Dispatch" ? null : code(input.destination);
    const qty = count(input.qty, 1);
    if (src === dst) throw Error("Choose two different warehouses.");
    const row = snapshot(data).stock[sku];
    if (!row || [src, dst].some(k => k && !Object.hasOwn(row, k))) throw Error("Unknown SKU or warehouse.");
    if (src && row[src] < qty) throw Error("Only " + row[src] + " units available at " + src + ".");
    moves.unshift([moves.length + 1, new Date().toISOString(), sku, src, dst, qty,
      (input.note || "").trim().slice(0, 100)]);
  }

  let memory;
  function run(input) {
    let saved;
    try { saved = localStorage.getItem(key); } catch {}
    const data = memory || (saved ? JSON.parse(saved) : sample());
    if (input) change(data, input);
    try {
      localStorage.setItem(key, JSON.stringify(data));
      memory = null;
    } catch {
      memory = data;
    }
    return {...snapshot(data), temporary: Boolean(memory)};
  }
  return {sample, snapshot, change, run};
})();
if (typeof module !== "undefined") module.exports = Demo;
