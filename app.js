"use strict";
const $ = selector => document.querySelector(selector);
const server = Boolean($('meta[name="stockroom"]'));
const groups = {
  Workspace: ["Dashboard", "Inventory", "Products", "Warehouses"],
  Operations: ["Receive", "Dispatch", "Transfer"],
  Insights: ["History", "Reorder", "Guide"]
};
const pages = Object.values(groups).flat();
const paths = {
  Dashboard: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  Inventory: "m3 7 9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10 M8 4l9 5",
  Products: "M3 3h9l10 10-9 9L3 12z M8 8h.01",
  Warehouses: "M2 21V8l10-6 10 6v13H2z M6 21V11h12v10 M6 15h12 M6 18h12",
  Receive: "M4 16v5h16v-5 M12 3v12 M7 10l5 5 5-5",
  Dispatch: "M4 16v5h16v-5 M12 15V3 M7 8l5-5 5 5",
  Transfer: "M3 7h18l-5-5 M21 17H3l5 5",
  History: "M3 12a9 9 0 1 0 2-6L3 8 M3 3v5h5 M12 7v5l4 2",
  Reorder: "M12 3 2 21h20z M12 10v4 M12 17v.1",
  Guide: "M3 4h6q3 0 3 3 0-3 3-3h6v15h-6q-3 0-3 2 0-2-3-2H3z M12 7v14",
  Plus: "M12 5v14 M5 12h14"
};
const icon = name => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + paths[name] + '"/></svg>';
const esc = value => String(value ?? "—").replaceAll("&","&amp;").replaceAll("<","&lt;")
  .replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const num = value => Number(value).toLocaleString("en-IN");
const sum = rows => rows.reduce((a, b) => a + b, 0);
const kind = m => !m[3] ? "Receive" : !m[4] ? "Dispatch" : "Transfer";
const title = (name, link = "", text = "View all →") =>
  '<div class="row"><h2>' + name + "</h2>" + (link ? '<a href="#' + link + '">' + text + "</a>" : "") + "</div>";
const button = (page, text, secondary = false) =>
  '<a class="btn' + (secondary ? " secondary" : "") + '" href="#' + page + '">' + icon(secondary ? page : "Plus") + text + "</a>";
const tag = (name, style) => '<span class="tag ' + style + '">' + esc(name) + "</span>";
let data;

function table(headings, rows) {
  if (!rows.length) return '<p class="empty">No matching records.</p>';
  // Rows contain UI markup. All free text is escaped when the rows are built.
  return '<div class="table"><table><thead><tr>' +
    headings.map(h => "<th>" + esc(h) + "</th>").join("") +
    "</tr></thead><tbody>" + rows.map(row => "<tr>" +
      row.map(cell => "<td>" + cell + "</td>").join("") + "</tr>").join("") +
    "</tbody></table></div>";
}

function movementTable(moves, compact = false) {
  const labels = ["Movement", "SKU", "Route", "Units"];
  if (!compact) labels.splice(0, 0, "ID", "Date & time", "Reference");
  return table(labels, moves.map(m => {
    const [id, stamp, sku, from, to, qty, ref] = m;
    const row = [tag(kind(m), kind(m).toLowerCase()), esc(sku),
      esc(from || "External") + " → " + esc(to || "External"), num(qty)];
    if (!compact) row.unshift("#" + num(id), esc(new Date(stamp).toLocaleString("en-IN")), esc(ref || "—"));
    return row;
  }));
}

function chart() {
  const days = Array.from({length:7}, (_, i) => {
    const day = new Date();
    day.setDate(day.getDate() - 6 + i);
    const rows = data.moves.filter(m => new Date(m[1]).toDateString() === day.toDateString());
    const total = type => sum(rows.filter(m => kind(m) === type).map(m => m[5]));
    return [day.toLocaleDateString("en", {weekday:"short"}), total("Receive"), total("Dispatch")];
  });
  const max = Math.max(1, ...days.flatMap(d => d.slice(1)));
  const bar = n => '<i style="height:' + (100 * n / max) + '%"></i>';
  return '<section class="chartwrap"><div class="row"><h2>Stock movement</h2>' +
    '<div class="legend"><span>Received</span><span>Dispatched</span></div></div>' +
    '<small>Units over the last 7 days</small><div class="chart">' +
    days.map(([day, a, b]) => {
      const hint = day + " · " + num(a) + " received · " + num(b) + " dispatched";
      return '<div class="day" role="img" aria-label="' + hint + '" title="' + hint + '">' +
        bar(a) + bar(b) + "<small>" + day + "</small></div>";
    }).join("") + "</div></section>";
}

function locations() {
  const total = sum(data.products.map(p => p[3]));
  return data.warehouses.map(([id, name]) => [id, name,
    sum(data.products.map(p => data.stock[p[0]][id]))])
    .sort((a,b) => b[2] - a[2]).map(([id, name, n]) =>
      '<div class="row"><span>' + esc(name) + ' <small>· ' + esc(id) + '</small></span><b>' +
      num(n) + '</b></div><div class="track"><i style="width:' +
      (100 * n / (total || 1)) + '%"></i></div>').join("");
}

function setup() {
  const page = !data.warehouses.length ? "Warehouses" : !data.products.length ? "Products" : "Receive";
  return '<section><h2>Set up your first delivery</h2><p>Add a warehouse, register a product and receive units into stock.</p><br>' +
    button(page, {Warehouses:"Add warehouse", Products:"Add product", Receive:"Receive stock"}[page]) + "</section>";
}

function dashboard(low) {
  const stats = [["Inventory", "Units on hand", sum(data.products.map(r => r[3])), ""],
    ["Products", "Product SKUs", data.products.length, "purple"],
    ["Warehouses", "Warehouses", data.warehouses.length, "green"],
    ["Reorder", "Low stock", low.length, "orange"]];
  const cards = '<div class="stats">' + stats.map(([key, label, n, cls]) =>
    '<a class="stat" href="#' + key + '"><div class="row">' + label +
    '<span class="icon ' + cls + '">' + icon(key) + '</span></div><strong>' + num(n) +
    "</strong></a>").join("") + "</div>";
  if (!data.moves.length) return cards + setup();
  const alerts = low.slice(0,5).map(([s, n, l, t, gap]) =>
    '<div class="line"><div><b>' + esc(n) + "</b><small>" + esc(s) + " · " + num(t) +
    " left</small></div>" + tag("Need " + num(gap), "orange") + "</div>").join("");
  return cards + '<div class="two">' + chart() +
    "<section>" + title("Stock by warehouse", "Warehouses") + '<div class="bars">' +
    locations() + '</div></section></div><div class="two"><section>' +
    title("Recent activity", "History") + movementTable(data.moves.slice(0,5), true) +
    "</section><section>" + title("Low stock", "Reorder", "Review →") +
    (alerts || "<p>All products meet their minimum.</p>") + "</section></div>";
}

function input(label, name, type = "text", min = 0) {
  return "<label>" + label + '<input name="' + name + '" type="' + type +
    '" min="' + min + '" max="999999999" maxlength="100" ' +
    (name === "note" ? "" : "required") + "></label>";
}
function pick(label, name, rows) {
  return "<label>" + label + '<select name="' + name + '" required>' + rows.map(([code,n]) =>
    '<option value="' + esc(code) + '">' + esc(code + " · " + n) + "</option>").join("") +
    "</select></label>";
}
function form(action, label, fields) {
  return "<section><h2>" + label + '</h2><form><input type="hidden" name="action" value="' +
    action + '">' + fields + '<button type="submit">' + label + "</button></form></section>";
}

function operations(page) {
  const {products, warehouses} = data;
  if (!products.length || !warehouses.length) return setup();
  if (page === "Transfer" && warehouses.length < 2)
    return "<section>" + button("Warehouses", "Add a second warehouse") + "</section>";
  const dest = page === "Transfer" ? warehouses.slice(1).concat([warehouses[0]]) : warehouses;
  const fields = pick("Product", "sku", products) +
    (page === "Receive" ? "" : pick("From warehouse", "origin", warehouses)) +
    (page === "Dispatch" ? "" : pick("To warehouse", "destination", dest)) +
    input("Quantity", "qty", "number", 1) + input("Reference (optional)", "note");
  return '<div class="split">' + form(page, page + " stock", fields) +
    '<section id="availability"></section></div>';
}

function availability() {
  const sku = $('select[name="sku"]').value;
  const rows = data.warehouses.map(([code, name]) => [esc(code), esc(name), num(data.stock[sku][code])]);
  $("#availability").innerHTML = title("Available units · " + esc(sku)) + table(["Code","Warehouse","Units"], rows);
}

function filterTable(page) {
  const q = $("#search").value.toLowerCase().trim();
  if (page === "History") {
    const type = $("#type").value;
    $("#results").innerHTML = movementTable(data.moves.filter(m => (!type || kind(m) === type) &&
      m.join(" ").toLowerCase().includes(q)));
  } else {
    $("#results").innerHTML = table(["SKU", "Product", ...data.warehouses.map(w => w[0]), "Total"],
      data.products.filter(p => p.slice(0,2).join(" ").toLowerCase().includes(q)).map(([s,n,l,t,g]) =>
        [esc(s), esc(n), ...data.warehouses.map(w => num(data.stock[s][w[0]])), tag(num(t), g ? "orange" : "green")]));
  }
}

function render() {
  const page = pages.find(k => location.hash === "#" + k) || "Dashboard";
  const {products:p, warehouses:w} = data;
  const low = p.filter(r => r[4] > 0).sort((a,b) => b[4] - a[4]);
  document.title = page + " · Stockroom";
  $("nav").innerHTML = Object.entries(groups).map(([name, items]) =>
    "<label>" + name + "</label>" + items.map(k => '<a href="#' + k + '"' +
      (k === page ? ' aria-current="page" class="active"' : "") + ">" + icon(k) + k +
      (k === "Reorder" && low.length ? "<span>" + low.length + "</span>" : "") +
      "</a>").join("")).join("");
  $("#storage").textContent = data.mode + " · " + data.engine;
  $("#crumb").textContent = (data.temporary ? "Temporary demo" : data.mode) + "  /  " +
    Object.keys(groups).find(k => groups[k].includes(page));
  $("h1").textContent = page;
  $(".actions").innerHTML = button("Transfer","Transfer",true) + button("Receive","Receive stock");
  let html = "";
  if (page === "Dashboard") html = dashboard(low);
  if (page === "Products") html = '<div class="split">' + form("Product","Add product",
    input("SKU", "sku") + input("Product name", "name") + input("Minimum stock across all locations","minimum","number")) +
    "<section>" + title("Product catalog") + table(["SKU","Name","Minimum","On hand"],
      p.map(([s,n,l,t]) => [esc(s),esc(n),num(l),num(t)])) + "</section></div>";
  if (page === "Warehouses") html = '<div class="split">' + form("Warehouse","Add warehouse",
    input("Location code","code") + input("Warehouse name","name")) +
    "<section>" + title("Stock by warehouse") + (locations() || "<p>No locations added.</p>") + "</section></div>";
  if (page === "Inventory" || page === "History") html =
    "<section>" + title(page === "Inventory" ? "Stock by location" : "All movements") +
    '<div class="controls"><input type="search" id="search" aria-label="Search" placeholder="Search ' +
    (page === "Inventory" ? 'SKU or product">' : 'SKU, reference or warehouse"><select id="type" aria-label="Movement type"><option value="">All movements</option><option>Receive</option><option>Dispatch</option><option>Transfer</option></select>') +
    '</div><div id="results"></div></section>';
  if (groups.Operations.includes(page)) html = operations(page);
  if (page === "Reorder") html = "<section>" + title("Replenishment list", "Receive", "Receive stock →") +
    "<p>" + esc(data.engine) + " calculates the shortfall across all warehouses.</p><br>" +
    (low.length ? table(["SKU","Name","Minimum","Available","Order qty"],
      low.map(([s,n,l,t,g]) => [esc(s),esc(n),num(l),num(t),tag(num(g),"orange")])) :
      "<p>All products meet their minimum.</p>") + "</section>";
  if (page === "Guide") html = '<section class="guide"><h2>How Stockroom works</h2><p>' +
    (server ? "Your changes are stored in the local database. Keep the server window open. Restart with the same launcher and use the new URL each time." :
      "You are viewing sample data. Changes stay in this browser when storage is available. Open Start.cmd on Windows for a separate, persistent SQLite database.") +
    '</p><h3>1. Set up your catalog</h3><p>Add locations in <a href="#Warehouses">Warehouses</a>. Create a SKU and a minimum quantity in <a href="#Products">Products</a>.</p>' +
    '<h3>2. Move goods</h3><p>Receive a delivery into a warehouse. Transfer units between locations or dispatch units to a customer. Add a PO or order number to find the entry in History.</p>' +
    '<h3>3. Check the balance</h3><p>Inventory shows receipts minus outgoing units by SKU and location. Transfers keep the total unchanged. Reorder lists the units needed to meet the minimum.</p>' +
    '<h3>Data model</h3><p>One product can have many movements. Each movement links to a source warehouse, destination warehouse or both. A transfer creates one record.</p></section>';
  $("#view").innerHTML = html;
  if ($("#search")) {
    $("#search").oninput = () => filterTable(page);
    if ($("#type")) $("#type").onchange = () => filterTable(page);
    filterTable(page);
  }
  if ($("#availability")) {
    $("form").onchange = availability;
    availability();
  }
}

async function load(input) {
  const msg = $("#message");
  try {
    if (server) {
      const response = await fetch(input ? "/api/changes" : "/api/state", input ?
        {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(input)} : {});
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Please reload the page.");
      data = result;
    } else data = Demo.run(input);
    render();
    msg.className = "";
    msg.textContent = input ? "Saved. Inventory is up to date." : "";
    if (data.temporary) msg.textContent += " Browser storage is blocked. Changes last until reload.";
  } catch (e) {
    msg.className = "error";
    msg.textContent = e instanceof TypeError && server ?
      "Connection lost. Restart Start.cmd and use the new address. Check History before retrying." : e.message;
    if (!data) $("#view").textContent = "Reload after checking your connection.";
  }
}
window.addEventListener("hashchange", () => {
  $("#message").textContent = "";
  if (data) render();
  window.scrollTo(0,0);
});
document.addEventListener("submit", async event => {
  event.preventDefault();
  const submit = event.target.querySelector("button");
  if (submit.disabled) return;
  submit.disabled = true;
  await load(Object.fromEntries(new FormData(event.target)));
  submit.disabled = false;
});
load();
