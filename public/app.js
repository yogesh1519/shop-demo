const $ = (s) => document.querySelector(s);
const money = (cents) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(cents / 100);

// Create DOM nodes safely (text is never parsed as HTML).
function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  node.append(...kids);
  return node;
}

const MAX_QTY = 10;
const FREE_SHIPPING_MIN = 5000;
const SHIPPING_FEE = 599;

const state = { catalog: new Map(), cart: loadCart(), view: "cart", order: null, error: "", busy: false };

function loadCart() {
  try {
    const c = JSON.parse(localStorage.getItem("cart") || "{}");
    return c && typeof c === "object" ? c : {};
  } catch { return {}; }
}
function saveCart() {
  try { localStorage.setItem("cart", JSON.stringify(state.cart)); } catch { /* ignore */ }
}

function cartLines() {
  return Object.entries(state.cart)
    .map(([id, qty]) => ({ product: state.catalog.get(Number(id)), qty }))
    .filter((l) => l.product);
}
function totals() {
  const subtotal = cartLines().reduce((s, l) => s + l.product.price * l.qty, 0);
  const shipping = subtotal === 0 || subtotal >= FREE_SHIPPING_MIN ? 0 : SHIPPING_FEE;
  return { subtotal, shipping, total: subtotal + shipping };
}
function cartCount() {
  return cartLines().reduce((s, l) => s + l.qty, 0);
}

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 1600);
}

function addToCart(id) {
  state.cart[id] = Math.min((state.cart[id] || 0) + 1, MAX_QTY);
  saveCart();
  updateCount();
  toast("Added to cart");
}
function changeQty(id, delta) {
  const next = (state.cart[id] || 0) + delta;
  if (next <= 0) delete state.cart[id];
  else state.cart[id] = Math.min(next, MAX_QTY);
  saveCart();
  updateCount();
  renderDrawer();
}
function updateCount() { $("#cartCount").textContent = cartCount(); }

function renderGrid(list) {
  const grid = $("#grid");
  grid.replaceChildren();
  $("#empty").hidden = list.length > 0;
  for (const p of list) {
    grid.append(
      el("article", { class: "card" },
        el("div", { class: "pic", style: `background:${p.color}` }, p.emoji),
        el("div", { class: "info" },
          el("span", { class: "cat" }, p.category),
          el("h3", {}, p.name),
          el("p", {}, p.description),
          el("div", { class: "row" },
            el("span", { class: "price" }, money(p.price)),
            el("button", { class: "btn", onclick: () => addToCart(p.id) }, "Add to cart")
          )
        )
      )
    );
  }
}

async function loadProducts() {
  const params = new URLSearchParams();
  const q = $("#search").value.trim();
  if (q) params.set("q", q);
  if ($("#category").value) params.set("category", $("#category").value);
  if ($("#sort").value) params.set("sort", $("#sort").value);
  try {
    const res = await fetch("/api/products?" + params);
    renderGrid(await res.json());
  } catch {
    toast("Could not load products");
  }
}

function openDrawer(view) {
  if (view) state.view = view;
  $("#drawer").classList.add("open");
  $("#drawer").setAttribute("aria-hidden", "false");
  $("#overlay").hidden = false;
  renderDrawer();
}
function closeDrawer() {
  $("#drawer").classList.remove("open");
  $("#drawer").setAttribute("aria-hidden", "true");
  $("#overlay").hidden = true;
  if (state.view === "done") state.view = "cart";
}

function totalsBlock() {
  const t = totals();
  return el("div", { class: "totals" },
    el("div", {}, el("span", {}, "Subtotal"), el("span", {}, money(t.subtotal))),
    el("div", {}, el("span", {}, "Shipping"), el("span", {}, t.shipping ? money(t.shipping) : "Free")),
    el("div", { class: "grand" }, el("span", {}, "Total"), el("span", {}, money(t.total)))
  );
}

function renderDrawer() {
  const body = $("#drawerBody");
  body.replaceChildren();

  if (state.view === "cart") {
    $("#drawerTitle").textContent = "Your cart";
    const lines = cartLines();
    if (!lines.length) {
      body.append(el("p", { class: "muted" }, "Your cart is empty."));
      return;
    }
    for (const { product: p, qty } of lines) {
      body.append(
        el("div", { class: "line" },
          el("span", { class: "em" }, p.emoji),
          el("div", { class: "meta" }, el("div", {}, p.name), el("div", { class: "muted" }, money(p.price))),
          el("div", { class: "qty" },
            el("button", { onclick: () => changeQty(p.id, -1), "aria-label": "Decrease" }, "−"),
            el("span", {}, String(qty)),
            el("button", { onclick: () => changeQty(p.id, 1), "aria-label": "Increase" }, "+")
          )
        )
      );
    }
    body.append(totalsBlock(), el("button", { class: "btn", onclick: () => { state.error = ""; state.view = "checkout"; renderDrawer(); } }, "Checkout"));
    body.append(el("p", { class: "muted", style: "font-size:12px;margin:0" }, `Free shipping over ${money(FREE_SHIPPING_MIN)}`));
  }

  else if (state.view === "checkout") {
    $("#drawerTitle").textContent = "Checkout";
    const form = el("form", { class: "checkout" },
      el("label", {}, "Full name", el("input", { name: "name", required: "", maxlength: "100", autocomplete: "name" })),
      el("label", {}, "Email", el("input", { name: "email", type: "email", required: "", maxlength: "120", autocomplete: "email" })),
      el("label", {}, "Shipping address", el("textarea", { name: "address", rows: "3", required: "", maxlength: "300", autocomplete: "street-address" })),
      totalsBlock(),
      el("button", { class: "btn", type: "submit" }, state.busy ? "Placing order..." : "Place order"),
      el("button", { class: "btn secondary", type: "button", onclick: () => { state.view = "cart"; renderDrawer(); } }, "Back to cart")
    );
    if (state.error) body.append(el("div", { class: "error" }, state.error));
    form.addEventListener("submit", placeOrder);
    body.append(form);
  }

  else if (state.view === "done") {
    $("#drawerTitle").textContent = "Order placed";
    const o = state.order;
    body.append(
      el("div", { class: "success" },
        el("div", { class: "big" }, "✅"),
        el("h3", {}, "Thank you, " + o.customer.name + "!"),
        el("p", {}, "Order number: ", el("strong", {}, o.id)),
        el("p", { class: "muted" }, "Total charged (demo): " + money(o.total))
      ),
      el("button", { class: "btn", onclick: closeDrawer }, "Continue shopping")
    );
  }
}

async function placeOrder(e) {
  e.preventDefault();
  if (state.busy) return;
  const f = new FormData(e.target);
  const payload = {
    items: cartLines().map((l) => ({ id: l.product.id, qty: l.qty })),
    customer: { name: f.get("name"), email: f.get("email"), address: f.get("address") },
  };
  state.busy = true;
  state.error = "";
  try {
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Order failed");
    state.order = data;
    state.cart = {};
    saveCart();
    updateCount();
    state.view = "done";
  } catch (err) {
    state.error = err.message;
  } finally {
    state.busy = false;
    renderDrawer();
  }
}

async function init() {
  try {
    const [all, cats] = await Promise.all([
      fetch("/api/products").then((r) => r.json()),
      fetch("/api/categories").then((r) => r.json()),
    ]);
    all.forEach((p) => state.catalog.set(p.id, p));
    const sel = $("#category");
    sel.append(el("option", { value: "" }, "All categories"));
    cats.forEach((c) => sel.append(el("option", { value: c }, c)));
    renderGrid(all);
  } catch {
    toast("Could not load products");
  }
  updateCount();

  let timer;
  $("#search").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(loadProducts, 250); });
  $("#category").addEventListener("change", loadProducts);
  $("#sort").addEventListener("change", loadProducts);
  $("#cartBtn").addEventListener("click", () => openDrawer("cart"));
  $("#closeBtn").addEventListener("click", closeDrawer);
  $("#overlay").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });
}
init();
