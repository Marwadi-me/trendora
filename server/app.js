const path = require("path");
const express = require("express");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const config = require("./config");
const { initDatabase } = require("./db");
const { seedDatabase } = require("./seed");
const { createAuthMiddleware } = require("./middleware/auth");
const { createAuthRouter } = require("./routes/auth");
const { createCatalogRouter } = require("./routes/catalog");
const { createWardrobeRouter } = require("./routes/wardrobe");

function createApp(options = {}) {
  const dbPath = options.dbPath || config.DB_PATH;
  const db = initDatabase(dbPath);
  seedDatabase(db);

  const app = express();
  app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false
    })
  );

  if (config.CORS_ORIGINS.length > 0) {
    app.use(
      cors({
        origin: config.CORS_ORIGINS,
        credentials: true
      })
    );
  }

  app.use(cookieParser());
  app.use(express.json({ limit: "1mb" }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: options.authRateLimit || 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many authentication requests. Please wait a few minutes." }
  });

  const authMiddleware = createAuthMiddleware(db);

  app.get("/api/health", (_req, res) => {
    const row = db.prepare("SELECT COUNT(*) AS users FROM users").get();
    res.json({
      status: "ok",
      db: "connected",
      usersSeeded: row.users,
      env: config.NODE_ENV,
      timestamp: new Date().toISOString()
    });
  });

  app.use("/api/auth", authLimiter, createAuthRouter(db, authMiddleware));
  app.use("/api/wardrobe", createWardrobeRouter(db, authMiddleware));
  app.use("/api", createCatalogRouter(db, authMiddleware));

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  // Serve static frontend files
  const publicDir = path.join(__dirname, "..", "prototype");
  app.use(express.static(publicDir));

  // Fallback to index.html for clean root/unknown non-API GET routes
  app.get("/{*splat}", (_req, res) => {
    res.sendFile(path.join(publicDir, "index.html"));
  });

  // Global error handler
  app.use((err, _req, res, _next) => {
    if (!config.IS_PROD) {
      console.error("[TRENDORA Error]", err);
    }
    res.status(err.status || 500).json({
      error: config.IS_PROD ? "Internal server error." : err.message || "Internal server error."
    });
  });

  return { app, db };
}

module.exports = { createApp };
