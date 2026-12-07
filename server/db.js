const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

function initDatabase(dbPath) {
  if (dbPath !== ":memory:") {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      handle TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'influencer', 'admin')),
      city TEXT NOT NULL DEFAULT 'Mumbai, India',
      bio TEXT NOT NULL DEFAULT '',
      avatar TEXT NOT NULL,
      avatar_gradient TEXT NOT NULL DEFAULT 'linear-gradient(135deg, #0b0b0b, #4b5563)',
      preferred_styles TEXT NOT NULL DEFAULT '[]',
      is_public INTEGER NOT NULL DEFAULT 1,
      verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS influencers (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      handle TEXT NOT NULL UNIQUE,
      avatar TEXT NOT NULL,
      avatar_gradient TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 1,
      city TEXT NOT NULL DEFAULT 'Mumbai, India',
      specialty TEXT NOT NULL DEFAULT 'Modern Classy',
      aesthetic_tag TEXT NOT NULL DEFAULT 'modern-classy',
      followers TEXT NOT NULL DEFAULT '1.2K',
      copies INTEGER NOT NULL DEFAULT 0,
      cover_look TEXT NOT NULL DEFAULT 'assets/look-modern-classy-1.jpg',
      bio TEXT NOT NULL DEFAULT '',
      style_tags TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS wardrobe_items (
      id TEXT PRIMARY KEY,
      influencer_id TEXT NOT NULL REFERENCES influencers(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT 'women',
      secondary_department TEXT NOT NULL DEFAULT '',
      category_group TEXT NOT NULL DEFAULT '',
      product_type TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      brand TEXT NOT NULL,
      retailer TEXT NOT NULL,
      retailer_class TEXT NOT NULL DEFAULT '',
      retailer_url TEXT NOT NULL DEFAULT 'https://www.myntra.com',
      price INTEGER NOT NULL,
      old_price INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'Verified Purchase',
      bought_date TEXT NOT NULL DEFAULT 'Bought recently',
      size_note TEXT NOT NULL DEFAULT 'Standard Fit',
      creator_note TEXT NOT NULL DEFAULT '',
      style_section TEXT NOT NULL DEFAULT 'modern-classy',
      thumb TEXT NOT NULL DEFAULT 'assets/look-modern-classy-1.jpg',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS catalog_items (
      id TEXT PRIMARY KEY,
      department TEXT NOT NULL,
      secondary_department TEXT NOT NULL DEFAULT '',
      category_group TEXT NOT NULL,
      product_type TEXT NOT NULL,
      name TEXT NOT NULL,
      brand TEXT NOT NULL,
      retailer TEXT NOT NULL,
      retailer_class TEXT NOT NULL DEFAULT '',
      retailer_url TEXT NOT NULL DEFAULT 'https://www.myntra.com',
      price INTEGER NOT NULL,
      old_price INTEGER NOT NULL,
      discount_pct INTEGER NOT NULL DEFAULT 0,
      badge TEXT NOT NULL DEFAULT '',
      rating REAL NOT NULL DEFAULT 4.4,
      rating_count INTEGER NOT NULL DEFAULT 18,
      color TEXT NOT NULL DEFAULT 'Classic',
      size_note TEXT NOT NULL DEFAULT 'Standard Fit',
      style_section TEXT NOT NULL DEFAULT 'modern-classy',
      thumb TEXT NOT NULL DEFAULT 'assets/look-modern-classy-1.jpg',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS looks (
      id TEXT PRIMARY KEY,
      influencer_id TEXT NOT NULL REFERENCES influencers(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      creator TEXT NOT NULL,
      creator_name TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT 'India',
      aesthetic TEXT NOT NULL,
      aesthetic_label TEXT NOT NULL,
      image TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      total_price INTEGER NOT NULL DEFAULT 0,
      likes INTEGER NOT NULL DEFAULT 0,
      items TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS look_likes (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      look_id TEXT NOT NULL REFERENCES looks(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, look_id)
    );

    CREATE TABLE IF NOT EXISTS saved_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_key TEXT NOT NULL,
      name TEXT NOT NULL,
      brand TEXT NOT NULL,
      price INTEGER NOT NULL,
      retailer TEXT NOT NULL,
      retailer_class TEXT NOT NULL DEFAULT '',
      retailer_url TEXT NOT NULL DEFAULT 'https://www.myntra.com',
      source_look TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, item_key)
    );

    CREATE TABLE IF NOT EXISTS user_collections (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 1,
      thumbs TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS influencer_follows (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      influencer_id TEXT NOT NULL REFERENCES influencers(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, influencer_id)
    );

    CREATE TABLE IF NOT EXISTS affiliate_clicks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      retailer TEXT NOT NULL,
      item_name TEXT NOT NULL,
      price INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const cols = db
    .prepare("PRAGMA table_info(wardrobe_items)")
    .all()
    .map((c) => c.name);
  const migrations = [
    ["department", "TEXT NOT NULL DEFAULT 'women'"],
    ["secondary_department", "TEXT NOT NULL DEFAULT ''"],
    ["category_group", "TEXT NOT NULL DEFAULT ''"],
    ["product_type", "TEXT NOT NULL DEFAULT ''"]
  ];
  for (const [col, def] of migrations) {
    if (!cols.includes(col)) {
      db.exec(`ALTER TABLE wardrobe_items ADD COLUMN ${col} ${def};`);
    }
  }

  return db;
}

module.exports = { initDatabase };
