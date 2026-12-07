# TRENDORA — Full-Stack Social Fashion & Influencer Wardrobe Platform

TRENDORA is a full-stack web application built with **Node.js (v24+)**, **Express 5**, **SQLite (`node:sqlite`)**, **JWT (`HttpOnly` cookies)**, and **bcryptjs** password hashing, paired with a clean Wishlink-inspired light-editorial frontend.

## Features

- **Authentication**: User registration, sign-in, sign-out, bcrypt password hashing, and signed `HttpOnly` JWT sessions (`/api/auth/*`).
- **Role-Based Authorization (RBAC) & Ownership Checks**:
  - `member`: Browse catalog, save items, create custom collections, clone wardrobes, follow influencers, like outfits.
  - `influencer`: All member permissions plus **Creator Studio** access (`POST /api/influencers/me/items`, `DELETE /api/influencers/me/items/:itemId`) to publish and manage items in their own public influencer wardrobe. Cross-creator edits/deletes are blocked with `403 Forbidden`.
  - `admin`: Full moderation access across creator wardrobes. Client registration cannot self-assign `admin`.
- **Style Sections & Curated Catalog**: Modern Classy, Old Fashion, Old Money, Indo-Fusion, Minimalist, Streetwear, Baggy Denim, Y2K, and Night Out.
- **Persistent SQLite Database**: Stores users, influencer profiles, wardrobe items, looks, saved pieces, collections, follows, likes, and outbound affiliate click analytics.

## Run Locally

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Configure environment variables
cp .env.example .env

# 3. Start the full-stack server (serves API + frontend)
npm start
```

Open in your browser:
- Main platform: `http://localhost:3000`
- Login page: `http://localhost:3000/login.html`
- Registration page: `http://localhost:3000/register.html`
- Healthcheck: `http://localhost:3000/api/health`

## Run Automated Tests

```bash
npm test
```

## Demo Accounts (Password: `trendora123`)

- **Member**: `yash@trendora.in` (`@yash.malik`)
- **Influencers**:
  - `aarav@trendora.in` (`@aarav.tailored`) — Modern Classy
  - `meera@trendora.in` (`@meera.classics`) — Power Chic
  - `vikram@trendora.in` (`@vikram.heritage`) — Old Fashion Heritage
  - `kavya@trendora.in` (`@kavya.fits`) — Streetwear
- **Admin**: `admin@trendora.in` (`@trendora.admin`)

## Deployment

### Option A: Render (Blueprint)
1. Push this repository to GitHub.
2. In Render, choose **New → Blueprint** and select the repo (`render.yaml` is already configured).
3. Attach a persistent disk if you want SQLite data retained across deploys and set `DB_PATH` to the mounted disk path.

### Option B: Docker
```bash
docker build -t trendora .
docker run -p 3000:3000 -e JWT_SECRET="your-strong-secret" -v trendora_data:/app/data trendora
```

### Option C: Railway / Fly.io / VPS
- Ensure Node.js `>= 22.5.0` (Node 24 recommended).
- Set `NODE_ENV=production`, `JWT_SECRET=<random-secret>`, and `DB_PATH=<persistent-path>`.
- Start command: `npm start`.
