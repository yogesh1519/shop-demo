# ShopDemo

A small full-stack e-commerce demo: product catalog with search, filtering and sorting, a persistent cart, and a validated checkout that stores orders on the server. Containerised with Docker, tested and built with GitHub Actions, and deployed to AWS EC2.

**Live demo:** http://YOUR_SERVER_IP *(replace with your link)*

## Features

- Product catalog with live search, category filter and sorting
- Shopping cart with quantity controls, saved in the browser (`localStorage`)
- Checkout with server-side validation
- Order totals and shipping are calculated on the server; client-sent prices are ignored
- Free shipping over $50
- Orders saved to disk and retrievable by order ID
- Health endpoint, security headers, non-root container with healthcheck
- Automated API tests run in CI before every image build

## Tech stack

Node.js 20, Express, vanilla JavaScript (no framework), HTML/CSS, Docker, GitHub Actions, GitHub Container Registry, AWS EC2.

## API

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/products?q=&category=&sort=` | List products. `sort`: `price_asc`, `price_desc`, `name` |
| GET | `/api/products/:id` | Single product |
| GET | `/api/categories` | Category list |
| POST | `/api/orders` | Create order: `{ items: [{id, qty}], customer: {name, email, address} }` |
| GET | `/api/orders/:id` | Fetch an order |
| GET | `/health` | Health check |

## Run locally

```bash
npm install
npm test
npm start          # http://localhost:3000
```

With Docker:

```bash
docker build -t shop-demo .
docker run -p 3000:3000 -v shop-data:/app/data shop-demo
```

## Deployment

1. Push to `main`. GitHub Actions runs the tests, builds the image and pushes it to `ghcr.io/<user>/shop-demo`.
2. On the EC2 server (Docker installed):

```bash
docker pull ghcr.io/<user>/shop-demo:latest
docker rm -f shop-demo
docker run -d --name shop-demo --restart unless-stopped \
  -p 80:3000 -v shop-data:/app/data ghcr.io/<user>/shop-demo:latest
```

## Project structure

```
server.js           Express app and REST API
products.json       Product catalog (seed data)
public/             Storefront (HTML, CSS, JS)
test/api.test.js    API tests (node:test)
Dockerfile          Production image
.github/workflows/  CI/CD pipeline
```

## Possible improvements

User accounts and authentication, a real database (PostgreSQL), payment integration (Stripe test mode), stock tracking, HTTPS with a custom domain.
