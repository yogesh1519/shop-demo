const { test, before, after } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "shop-test-"));
const app = require("../server");
const products = require("../products.json");

let server, base;
before(async () => {
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = (url, body) =>
  fetch(base + url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const customer = { name: "Test User", email: "test@example.com", address: "1 Test Street" };

test("health check", async () => {
  const res = await fetch(base + "/health");
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(await res.json(), { status: "ok" });
});

test("lists all products", async () => {
  const list = await (await fetch(base + "/api/products")).json();
  assert.strictEqual(list.length, products.length);
});

test("filters by category", async () => {
  const list = await (await fetch(base + "/api/products?category=Home")).json();
  assert.ok(list.length > 0);
  assert.ok(list.every((p) => p.category === "Home"));
});

test("searches by name", async () => {
  const list = await (await fetch(base + "/api/products?q=keyboard")).json();
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].name, "Mechanical Keyboard");
});

test("sorts by price ascending", async () => {
  const list = await (await fetch(base + "/api/products?sort=price_asc")).json();
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].price <= list[i].price);
});

test("returns 404 for unknown product", async () => {
  assert.strictEqual((await fetch(base + "/api/products/9999")).status, 404);
});

test("creates an order with server-calculated totals", async () => {
  const res = await post("/api/orders", { items: [{ id: 9, qty: 2 }], customer });
  assert.strictEqual(res.status, 201);
  const order = await res.json();
  const mug = products.find((p) => p.id === 9);
  assert.strictEqual(order.subtotal, mug.price * 2);
  assert.strictEqual(order.shipping, 599); // under free-shipping threshold
  assert.strictEqual(order.total, mug.price * 2 + 599);
  assert.match(order.id, /^ORD-[0-9A-F]{8}$/);
});

test("free shipping above threshold", async () => {
  const order = await (await post("/api/orders", { items: [{ id: 3, qty: 1 }], customer })).json();
  assert.strictEqual(order.shipping, 0);
});

test("ignores client-supplied prices", async () => {
  const order = await (await post("/api/orders", { items: [{ id: 3, qty: 1, price: 1 }], customer })).json();
  assert.strictEqual(order.subtotal, products.find((p) => p.id === 3).price);
});

test("rejects bad quantity, unknown product, bad email and empty cart", async () => {
  assert.strictEqual((await post("/api/orders", { items: [{ id: 1, qty: 0 }], customer })).status, 400);
  assert.strictEqual((await post("/api/orders", { items: [{ id: 1, qty: 99 }], customer })).status, 400);
  assert.strictEqual((await post("/api/orders", { items: [{ id: 999, qty: 1 }], customer })).status, 400);
  assert.strictEqual((await post("/api/orders", { items: [{ id: 1, qty: 1 }], customer: { ...customer, email: "nope" } })).status, 400);
  assert.strictEqual((await post("/api/orders", { items: [], customer })).status, 400);
});

test("fetches a saved order by id", async () => {
  const created = await (await post("/api/orders", { items: [{ id: 1, qty: 1 }], customer })).json();
  const res = await fetch(base + "/api/orders/" + created.id);
  assert.strictEqual(res.status, 200);
  assert.strictEqual((await res.json()).id, created.id);
  assert.strictEqual((await fetch(base + "/api/orders/ORD-NOPE")).status, 404);
});
