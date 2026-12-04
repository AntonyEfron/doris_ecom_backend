# Ecommerce Platform REST API (`ecommerce-backend`)

A production-ready ecommerce REST API built with **Node.js, Express 4, and MongoDB (Mongoose 8)** using CommonJS JavaScript.

## Features

- **Authentication & Security**: JWT authentication via `Authorization: Bearer <token>` or `httpOnly` cookie, `bcryptjs` password hashing, `helmet`, `cors`, `express-rate-limit`, `express-mongo-sanitize`, `compression`, `morgan`, and `express-validator`.
- **Catalog**: Nested 3-level categories with ancestor caching & cycle prevention, brands, banners, simple & multi-option variant products, bulk variant generation, full-text/regex search, price/rating/stock/descendant-category filtering.
- **Cart & Wishlist**: Server-authoritative live pricing, stock capping, stale-price & out-of-stock flagging, coupon validation & discount calculation.
- **Orders & Inventory**: Atomic conditional stock deduction (`stock: { $gte: qty }`), automatic rollback on partial stock failure, graceful Mongoose transaction usage on replica sets with standalone fallback, immutable order snapshots, enforced status state machine, and full `InventoryLog` audit trail.
- **Reviews & Analytics**: One review per user per product, automatic verified-purchase detection, auto-recomputed `ratingsAverage` and `ratingsCount`, and admin revenue/status/top-products stats.

---

## Setup & Installation

1. **Prerequisites**
   - Node.js `>= 18`
   - MongoDB `>= 6` (local standalone, replica set, or MongoDB Atlas)

2. **Install dependencies**
   ```bash
   cd ecommerce-backend
   npm install
   ```

3. **Configure environment**
   Copy `.env.example` to `.env` and adjust values as needed:
   ```bash
   cp .env.example .env
   ```

4. **Seed sample data (optional)**
   ```bash
   npm run seed
   ```

5. **Run the server**
   ```bash
   # Development (with nodemon)
   npm run dev

   # Production
   npm start
   ```

---

## Environment Variables

| Variable | Description | Default / Example |
|---|---|---|
| `NODE_ENV` | Runtime environment (`development` \| `production`) | `development` |
| `PORT` | HTTP server port | `5000` |
| `MONGO_URI` | MongoDB connection string | `mongodb://127.0.0.1:27017/ecommerce_db` |
| `JWT_SECRET` | Secret key for signing JWTs (use 32+ chars in prod) | *(required)* |
| `JWT_EXPIRES_IN` | JWT lifetime | `7d` |
| `JWT_COOKIE_EXPIRES_IN` | Cookie lifetime in days | `7` |
| `CLIENT_URL` | Allowed CORS origin(s), comma-separated | `http://localhost:3000` |
| `TAX_RATE` | Decimal tax rate applied after discount | `0.18` |
| `FREE_SHIPPING_THRESHOLD` | Post-discount subtotal required for free shipping | `999` |
| `SHIPPING_FLAT_RATE` | Flat shipping fee below threshold | `99` |

---

## Folder Structure

```
ecommerce-backend/
├── src/
│   ├── config/          # MongoDB connection & replica-set detection
│   ├── controllers/     # Thin HTTP handlers
│   ├── middleware/      # Auth, role guard, validator formatter, global error handler
│   ├── models/          # Mongoose schemas, indexes, hooks
│   ├── routes/          # Express routers per resource
│   ├── services/        # Pricing, cart hydration, order & atomic stock logic
│   ├── utils/           # AppError, catchAsync, ApiFeatures, token, slug, seed
│   ├── validators/      # express-validator chains
│   ├── app.js           # Express app setup (no listen)
│   └── server.js        # DB bootstrap, HTTP server, graceful shutdown
├── .env.example
├── .gitignore
├── api.http
├── package.json
└── README.md
```

---

## Entity-Relationship Summary

- **User** `1 ── *` **Address** (single `isDefault` enforced per user)
- **User** `1 ── 1` **Cart**, **User** `1 ── 1` **Wishlist**
- **User** `1 ── *` **Order**, **User** `1 ── *` **Review**
- **Category** `1 ── *` **Category** (`parent` + cached `ancestors[]`)
- **Category** `1 ── *` **Product**, **Brand** `1 ── *` **Product**
- **Product** `1 ── *` **Variant** (unique `(product, optionValues)`)
- **Product** `1 ── *` **Review** (unique `(product, user)`)
- **Product / Variant** `1 ── *` **InventoryLog** (`order`, `cancel`, `return`, `manual`, `restock`)
- **Coupon** `* ── *` **Category / Product** (optional restriction lists)

---

## API Endpoints (`/api/v1`)

| Group | Method & Path | Access | Description |
|---|---|---|---|
| **Health** | `GET /health` | Public | Health check |
| **Auth** | `POST /auth/register` | Public | Register customer account |
| | `POST /auth/login` | Public | Login & receive JWT + cookie |
| | `POST /auth/logout` | Public | Clear auth cookie |
| | `GET /auth/me` | Auth | Get current user profile |
| | `PATCH /auth/me` | Auth | Update profile (`name`, `phone`, `avatar`) |
| | `PATCH /auth/change-password` | Auth | Change password |
| | `POST /auth/forgot-password` | Public | Generate reset token (logged to console) |
| | `PATCH /auth/reset-password/:token` | Public | Reset password with token |
| **Users** | `GET /users` | Admin | List users (paginated/filtered) |
| | `GET /users/:id` | Admin | Get user by ID |
| | `PATCH /users/:id` | Admin | Update user role/status |
| | `DELETE /users/:id` | Admin | Soft-deactivate user |
| **Addresses** | `GET /users/me/addresses` | Auth | List my addresses |
| | `POST /users/me/addresses` | Auth | Create address |
| | `GET /users/me/addresses/:id` | Auth | Get my address |
| | `PATCH /users/me/addresses/:id` | Auth | Update my address |
| | `DELETE /users/me/addresses/:id` | Auth | Delete my address |
| | `PATCH /users/me/addresses/:id/default` | Auth | Set default address |
| **Categories** | `GET /categories` | Public | List categories (`?tree=true` for nested) |
| | `GET /categories/:idOrSlug` | Public | Get category + active children |
| | `POST /categories` | Admin | Create category |
| | `PATCH /categories/:id` | Admin | Update category & rebuild descendants |
| | `DELETE /categories/:id` | Admin | Delete if no children/products |
| **Brands** | `GET /brands`, `GET /brands/:idOrSlug` | Public | List/get brands |
| | `POST /brands`, `PATCH /brands/:id`, `DELETE /brands/:id` | Admin | Create, update, soft-deactivate if used |
| **Banners** | `GET /banners` | Public | List storefront banners |
| | `POST /banners`, `PATCH /banners/:id`, `DELETE /banners/:id` | Admin | Manage banners |
| **Products** | `GET /products` | Public | Filter/search/sort/paginate products |
| | `GET /products/featured` | Public | List featured products |
| | `GET /products/:idOrSlug` | Public | Get product & increment `viewCount` |
| | `GET /products/:id/related` | Public | Related products |
| | `POST /products` | Admin/Vendor | Create product |
| | `PATCH /products/:id` | Admin/Vendor | Update product (vendors: own only) |
| | `DELETE /products/:id` | Admin/Vendor | Soft-archive product |
| | `PATCH /products/:id/stock` | Admin/Vendor | Adjust simple product stock + log |
| **Variants** | `GET /products/:productId/variants` | Public | List product variants |
| | `POST /products/:productId/variants` | Admin/Vendor | Create variant |
| | `POST /products/:productId/variants/bulk` | Admin/Vendor | Bulk generate option combinations |
| | `PATCH /variants/:id`, `DELETE /variants/:id` | Admin/Vendor | Update/delete variant |
| | `PATCH /variants/:id/stock` | Admin/Vendor | Adjust variant stock + log |
| **Cart** | `GET /cart`, `DELETE /cart` | Auth | Get hydrated cart / clear cart |
| | `POST /cart/items` | Auth | Add/merge item in cart |
| | `PATCH /cart/items/:itemId`, `DELETE /cart/items/:itemId` | Auth | Update qty / remove item |
| | `POST /cart/coupon`, `DELETE /cart/coupon` | Auth | Apply / remove coupon |
| **Wishlist** | `GET /wishlist` | Auth | Get wishlist |
| | `POST /wishlist/:productId`, `DELETE /wishlist/:productId` | Auth | Add / remove product |
| **Orders** | `POST /orders` | Auth | Checkout from cart |
| | `GET /orders/my` | Auth | List my orders |
| | `GET /orders/:id` | Auth/Admin | Get order details (owner or admin) |
| | `PATCH /orders/:id/cancel` | Auth/Admin | Cancel order before shipped & restore stock |
| | `GET /orders` | Admin | List all orders |
| | `GET /orders/stats` | Admin | Revenue, status counts, top products |
| | `PATCH /orders/:id/status` | Admin | Advance order lifecycle |
| | `PATCH /orders/:id/payment` | Admin | Update payment status |
| | `PATCH /orders/:id/tracking` | Admin | Set shipping carrier & tracking |
| **Reviews** | `GET /products/:productId/reviews` | Public | List approved product reviews |
| | `POST /products/:productId/reviews` | Auth | Create review (1 per user per product) |
| | `PATCH /reviews/:id`, `DELETE /reviews/:id` | Auth/Admin | Update/delete (owner or admin) |
| | `PATCH /reviews/:id/approve` | Admin | Moderate review approval |
| **Coupons** | `POST /coupons/validate` | Auth | Validate coupon against current cart |
| | `GET /coupons`, `POST /coupons`, `GET/PATCH/DELETE /coupons/:id` | Admin | Coupon CRUD |
| **Inventory** | `GET /inventory/logs` | Admin | Stock movement audit trail |
| | `GET /inventory/low-stock` | Admin | Products & variants below threshold |

---

## Example Requests & Responses

### 1. Register (`POST /api/v1/auth/register`)
**Request:**
```json
{
  "name": "Aarav Sharma",
  "email": "aarav@example.com",
  "password": "Customer@123",
  "phone": "+91-9800000002"
}
```
**Response (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "user": {
      "_id": "6750...",
      "name": "Aarav Sharma",
      "email": "aarav@example.com",
      "phone": "+91-9800000002",
      "role": "customer",
      "isActive": true,
      "isEmailVerified": false
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

### 2. Add to Cart (`POST /api/v1/cart/items`)
**Request:**
```json
{
  "productId": "6750...",
  "variantId": "6750...",
  "quantity": 2
}
```
**Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "_id": "6750...",
        "product": { "_id": "6750...", "name": "Organic Cotton Crewneck T-Shirt" },
        "variant": { "_id": "6750...", "sku": "LMT-TEE-BLACK-M" },
        "quantity": 2,
        "priceSnapshot": 699,
        "currentPrice": 699,
        "lineTotal": 1398,
        "availableStock": 25,
        "outOfStock": false,
        "priceChanged": false
      }
    ],
    "coupon": null,
    "couponError": null,
    "pricing": {
      "subtotal": 1398,
      "discount": 0,
      "shipping": 0,
      "tax": 251.64,
      "total": 1649.64
    },
    "hasOutOfStock": false,
    "hasPriceChanges": false
  }
}
```

### 3. Checkout (`POST /api/v1/orders`)
**Request:**
```json
{
  "shippingAddressId": "6750...",
  "paymentMethod": "upi"
}
```
**Response (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "order": {
      "_id": "6750...",
      "orderNumber": "ORD-20261204-A1B2",
      "status": "pending",
      "pricing": {
        "subtotal": 1398,
        "discount": 139.8,
        "shipping": 0,
        "tax": 226.48,
        "total": 1484.68
      },
      "payment": {
        "method": "upi",
        "status": "pending"
      }
    }
  }
}
```

---

## Design Decisions

- **Transactions & Standalone MongoDB Fallback**: On startup (`src/config/db.js`), the backend runs `{ hello: 1 }` to detect whether MongoDB is a replica set or `mongos`. Order checkout (`src/services/orderService.js`) wraps stock deduction, coupon increment, order creation, and cart clearing in a Mongoose transaction **only** when connected to a replica set. On standalone MongoDB instances, it performs conditional atomic updates (`findOneAndUpdate` with `stock: { $gte: qty }`) and executes an explicit compensating rollback if any item fails or an error occurs mid-checkout.
- **Canonical Variant Option Keys**: `Variant` sorts `optionValues` alphabetically by option name before validation so the unique compound index `{ product: 1, optionValues: 1 }` prevents duplicate combinations regardless of input key ordering.
- **Free Shipping Threshold**: `FREE_SHIPPING_THRESHOLD` is evaluated against the post-discount subtotal (`subtotal - discount`).
- **Centralized Error Handling**: `AppError`, `catchAsync`, and `src/middleware/error.js` normalize Mongoose `CastError`, `11000` duplicate keys, `ValidationError`, JWT errors, and malformed JSON into `{ success: false, message, errors }` while hiding stack traces in production.
