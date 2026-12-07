const path = require("path");
const crypto = require("crypto");

const NODE_ENV = process.env.NODE_ENV || "development";
const IS_PROD = NODE_ENV === "production";

let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  jwtSecret = crypto.randomBytes(32).toString("hex");
  if (IS_PROD) {
    console.warn(
      "[TRENDORA] Warning: JWT_SECRET env var not set; using an ephemeral secret (sessions reset on restart)."
    );
  }
}

module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  NODE_ENV,
  IS_PROD,
  JWT_SECRET: jwtSecret,
  JWT_EXPIRES_IN: "7d",
  COOKIE_NAME: "trendora_token",
  COOKIE_MAX_AGE_MS: 7 * 24 * 60 * 60 * 1000,
  DB_PATH: process.env.DB_PATH || path.join(__dirname, "..", "data", "trendora.db"),
  CORS_ORIGINS: (process.env.CORS_ORIGIN || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  DISABLE_DEMO_LOGIN: process.env.DISABLE_DEMO_LOGIN === "true"
};
