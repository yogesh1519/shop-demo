const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const products = require("./products.json");

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const ORDERS_FILE = path.join(DATA_DIR, "orders.json");
fs.mkdirSync(DATA_DIR, { recursive: true });

const byId = new Map(products.map((p) => [p.id, p]));
const FREE_SHIPPING_MIN = 5000; // cents
const SHIPPING_FEE = 599; // cents
const MAX_QTY = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function loadOrders() {
  try { return JSON.parse(fs.readFileSync(ORDERS_FILE, "utf8")); }
  catch { return []; }
}
function saveOrders(orders) {
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2));
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "10kb" }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});
app.use(express.static(path.join(__dirname, "public")));

app.get("/health", (req, res) => res.json({ status: "ok" }));

app.get("/api/categories", (req, res) => {
  res.json([...new Set(products.map((p) => p.category))].sort());
});

app.get("/api/products", (req, res) => {
  const { q, category, sort } = req.query;
  let list = products.slice();

  if (typeof category === "string" && category) {
    list = list.filter((p) => p.category.toLowerCase() === category.toLowerCase());
  }
  if (typeof q === "string" && q.trim()) {
    const term = q.trim().toLowerCase();
    list = list.filter(
      (p) => p.name.toLowerCase().includes(term) || p.description.toLowerCase().includes(term)
    );
  }
  if (sort === "price_asc") list.sort((a, b) => a.price - b.price);
  else if (sort === "price_desc") list.sort((a, b) => b.price - a.price);
  else if (sort === "name") list.sort((a, b) => a.name.localeCompare(b.name));

  res.json(list);
});

app.get("/api/products/:id", (req, res) => {
  const product = byId.get(Number(req.params.id));
  if (!product) return res.status(404).json({ error: "Product not found" });
  res.json(product);
});

app.post("/api/orders", (req, res) => {
  const { items, customer } = req.body || {};
  const errors = [];

  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return res.status(400).json({ error: "Cart is empty or invalid" });
  }

  const lines = [];
  for (const item of items) {
    const product = byId.get(Number(item && item.id));
    const qty = item && item.qty;
    if (!product) { errors.push(`Unknown product: ${item && item.id}`); continue; }
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
      errors.push(`Quantity for ${product.name} must be 1-${MAX_QTY}`);
      continue;
    }
    lines.push({ id: product.id, name: product.name, unitPrice: product.price, qty });
  }

  const name = customer && typeof customer.name === "string" ? customer.name.trim() : "";
  const email = customer && typeof customer.email === "string" ? customer.email.trim() : "";
  const address = customer && typeof customer.address === "string" ? customer.address.trim() : "";
  if (!name || name.length > 100) errors.push("Name is required (max 100 characters)");
  if (!EMAIL_RE.test(email) || email.length > 120) errors.push("A valid email is required");
  if (!address || address.length > 300) errors.push("Address is required (max 300 characters)");

  if (errors.length) return res.status(400).json({ error: errors.join("; "), errors });

  // Prices are always calculated on the server, never trusted from the client.
  const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
  const shipping = subtotal >= FREE_SHIPPING_MIN ? 0 : SHIPPING_FEE;
  const order = {
    id: "ORD-" + crypto.randomBytes(4).toString("hex").toUpperCase(),
    createdAt: new Date().toISOString(),
    items: lines,
    subtotal,
    shipping,
    total: subtotal + shipping,
    customer: { name, email, address },
  };

  const orders = loadOrders();
  orders.push(order);
  saveOrders(orders);
  res.status(201).json(order);
});

app.get("/api/orders/:id", (req, res) => {
  const order = loadOrders().find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: "Order not found" });
  res.json(order);
});

app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
  console.error(err);
  res.status(500).json({ error: "Server error" });
});

module.exports = app;

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => console.log(`Shop demo running on port ${PORT}`));
}
