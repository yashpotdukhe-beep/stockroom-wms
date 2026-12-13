// Run with node --test test_demo.js. No npm packages required.
const test = require("node:test");
const assert = require("node:assert/strict");
const demo = require("./demo.js");

test("Demo stock, transfers, dispatch, and reorder calculations", () => {
  const d = demo.sample();
  const snap = () => demo.snapshot(d);
  assert.equal(snap().products.filter(row => row[4] > 0).length, 3);
  const submit = (action, fields) => demo.change(d, {action, sku:"p-1", ...fields});
  submit("Product", {name:"Example", minimum:10});
  submit("Receive", {destination:"MUM", qty:12});
  submit("Transfer", {origin:"MUM", destination:"PUN", qty:5});
  submit("Dispatch", {origin:"PUN", qty:3});
  assert.deepEqual(snap().stock["P-1"], {MUM:7, PUN:2, NGP:0});
  assert.equal(snap().products.at(-1)[4], 1);
  const before = JSON.stringify(d);
  assert.throws(() => submit("Dispatch", {origin:"PUN", qty:3}), /Only 2/);
  assert.throws(() => submit("Transfer", {origin:"MUM", destination:"MUM", qty:1}));
  assert.throws(() => submit("Product", {name:"Duplicate", minimum:1}));
  assert.equal(JSON.stringify(d), before);
});

test("Local demo can run with browser storage disabled", () => {
  assert.equal(demo.run().temporary, true);
  demo.run({action:"Warehouse", code:"NEW", name:"New warehouse"});
  assert.equal(demo.run().warehouses.length, 4);
});

// Small DOM test doubles exercise the markup for every route without a browser.
test("Render the ten views with sample stock", () => {
  const fs = require("node:fs");
  const vm = require("node:vm");
  const nodes = {};
  const location = {hash:""};
  const document = {
    addEventListener(){},
    querySelector(key) {
      if (key.startsWith("meta")) return null;
      const html = nodes["#view"]?.innerHTML || "";
      if (["#search", "#availability", "#type"].includes(key) &&
          !html.includes('id="' + key.slice(1) + '"')) return null;
      return nodes[key] ??= {value:key.startsWith("select") ? "KB-101" : "", innerHTML:""};
    }
  };
  const context = vm.createContext({Demo:demo, location, document, window:{addEventListener(){}}});
  vm.runInContext(fs.readFileSync(__dirname + "/app.js", "utf8"), context);
  const routes = vm.runInContext("pages", context);
  assert.equal(routes.length, 10);
  for (const page of routes) {
    location.hash = "#" + page;
    nodes["#view"].innerHTML = "";
    context.render();
    assert.equal(nodes.h1.textContent, page);
    assert.ok(nodes["#view"].innerHTML.includes("<section"), page);
  }
});
