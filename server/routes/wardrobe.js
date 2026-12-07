const express = require("express");
const crypto = require("crypto");

function createWardrobeRouter(db, { requireAuth }) {
  const router = express.Router();

  // All personal wardrobe routes require authentication
  router.use(requireAuth);

  function buildMyWardrobePayload(user) {
    const savedRows = db
      .prepare("SELECT * FROM saved_items WHERE user_id = ? ORDER BY id DESC")
      .all(user.id);

    const collectionRows = db
      .prepare("SELECT * FROM user_collections WHERE user_id = ? ORDER BY rowid DESC")
      .all(user.id);

    const followRows = db
      .prepare("SELECT influencer_id FROM influencer_follows WHERE user_id = ?")
      .all(user.id);

    const userRow = db
      .prepare("SELECT is_public FROM users WHERE id = ?")
      .get(user.id);

    let influencerProfile = null;
    if (user.role === "influencer" || user.role === "admin") {
      const inf = db
        .prepare("SELECT * FROM influencers WHERE user_id = ?")
        .get(user.id);
      if (inf) {
        const myItems = db
          .prepare("SELECT * FROM wardrobe_items WHERE influencer_id = ? ORDER BY rowid DESC")
          .all(inf.id);
        influencerProfile = {
          id: inf.id,
          name: inf.name,
          handle: inf.handle,
          specialty: inf.specialty,
          items: myItems.map((row) => ({
            id: row.id,
            category: row.category,
            name: row.name,
            brand: row.brand,
            retailer: row.retailer,
            retailerClass: row.retailer_class,
            price: row.price,
            oldPrice: row.old_price,
            status: row.status,
            boughtDate: row.bought_date,
            sizeNote: row.size_note,
            creatorNote: row.creator_note
          }))
        };
      }
    }

    return {
      isPublic: userRow ? Boolean(userRow.is_public) : true,
      followedInfluencers: followRows.map((f) => f.influencer_id),
      customWardrobes: collectionRows.map((c) => {
        let thumbs = [];
        try {
          thumbs = JSON.parse(c.thumbs || "[]");
        } catch {
          thumbs = [];
        }
        return {
          id: c.id,
          title: c.title,
          desc: c.description,
          isPublic: Boolean(c.is_public),
          createdAt: c.created_at,
          thumbs
        };
      }),
      savedItems: savedRows.map((s) => ({
        dbId: s.id,
        id: s.item_key,
        name: s.name,
        brand: s.brand,
        price: s.price,
        retailer: s.retailer,
        retailerClass: s.retailer_class,
        retailerUrl: s.retailer_url,
        sourceLook: s.source_look
      })),
      influencerProfile
    };
  }

  router.get("/me", (req, res) => {
    return res.json(buildMyWardrobePayload(req.user));
  });

  router.post("/saved", (req, res) => {
    const { itemKey, name, brand, price, retailer, retailerClass, retailerUrl, sourceLook } =
      req.body || {};

    if (!itemKey || !name || !retailer) {
      return res.status(400).json({ error: "itemKey, name, and retailer are required." });
    }

    const result = db
      .prepare(`
        INSERT OR IGNORE INTO saved_items
          (user_id, item_key, name, brand, price, retailer, retailer_class, retailer_url, source_look)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        req.user.id,
        String(itemKey),
        String(name),
        String(brand || retailer),
        Number(price) || 0,
        String(retailer),
        String(retailerClass || ""),
        String(retailerUrl || "https://www.myntra.com"),
        String(sourceLook || "")
      );

    return res.status(result.changes > 0 ? 201 : 200).json({
      added: result.changes > 0,
      wardrobe: buildMyWardrobePayload(req.user)
    });
  });

  router.post("/saved/bulk", (req, res) => {
    const { items, sourceLook } = req.body || {};
    if (!Array.isArray(items) || !items.length) {
      return res.status(400).json({ error: "items array is required." });
    }

    let added = 0;
    const stmt = db.prepare(`
      INSERT OR IGNORE INTO saved_items
        (user_id, item_key, name, brand, price, retailer, retailer_class, retailer_url, source_look)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    db.exec("BEGIN");
    try {
      for (const item of items) {
        const resInsert = stmt.run(
          req.user.id,
          String(item.id || item.itemKey),
          String(item.name),
          String(item.brand || item.retailer),
          Number(item.price) || 0,
          String(item.retailer),
          String(item.retailerClass || ""),
          String(item.retailerUrl || "https://www.myntra.com"),
          String(sourceLook || item.sourceLook || "")
        );
        added += resInsert.changes;
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    return res.json({ added, wardrobe: buildMyWardrobePayload(req.user) });
  });

  router.delete("/saved/:itemKey", (req, res) => {
    const info = db
      .prepare("DELETE FROM saved_items WHERE user_id = ? AND item_key = ?")
      .run(req.user.id, req.params.itemKey);

    if (info.changes === 0) {
      return res.status(404).json({ error: "Saved item not found in your wardrobe." });
    }
    return res.json({ ok: true, wardrobe: buildMyWardrobePayload(req.user) });
  });

  router.post("/collections", (req, res) => {
    const { title, desc, isPublic, thumbs } = req.body || {};
    const cleanTitle = String(title || "").trim();
    if (!cleanTitle) {
      return res.status(400).json({ error: "Collection title is required." });
    }

    const colId = `col-${crypto.randomUUID().slice(0, 8)}`;
    const thumbList = Array.isArray(thumbs) && thumbs.length
      ? thumbs
      : ["assets/look-modern-classy-1.jpg", "assets/look-old-fashion-1.jpg", "assets/look4.jpg"];

    db.prepare(`
      INSERT INTO user_collections (id, user_id, title, description, is_public, thumbs)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      colId,
      req.user.id,
      cleanTitle,
      String(desc || "Curated style collection").trim(),
      isPublic === false ? 0 : 1,
      JSON.stringify(thumbList)
    );

    return res.status(201).json({ id: colId, wardrobe: buildMyWardrobePayload(req.user) });
  });

  router.delete("/collections/:id", (req, res) => {
    const info = db
      .prepare("DELETE FROM user_collections WHERE id = ? AND user_id = ?")
      .run(req.params.id, req.user.id);
    if (info.changes === 0) {
      return res.status(404).json({ error: "Collection not found." });
    }
    return res.json({ ok: true, wardrobe: buildMyWardrobePayload(req.user) });
  });

  router.patch("/privacy", (req, res) => {
    const nextPublic = Boolean(req.body?.isPublic);
    db.prepare("UPDATE users SET is_public = ? WHERE id = ?").run(
      nextPublic ? 1 : 0,
      req.user.id
    );
    return res.json({ isPublic: nextPublic, wardrobe: buildMyWardrobePayload(req.user) });
  });

  router.post("/follow/:influencerId", (req, res) => {
    const infId = req.params.influencerId;
    const inf = db.prepare("SELECT id FROM influencers WHERE id = ?").get(infId);
    if (!inf) {
      return res.status(404).json({ error: "Influencer not found." });
    }

    const existing = db
      .prepare("SELECT 1 FROM influencer_follows WHERE user_id = ? AND influencer_id = ?")
      .get(req.user.id, infId);

    let following;
    if (existing) {
      db.prepare("DELETE FROM influencer_follows WHERE user_id = ? AND influencer_id = ?").run(
        req.user.id,
        infId
      );
      following = false;
    } else {
      db.prepare("INSERT INTO influencer_follows (user_id, influencer_id) VALUES (?, ?)").run(
        req.user.id,
        infId
      );
      following = true;
    }

    return res.json({ following, wardrobe: buildMyWardrobePayload(req.user) });
  });

  router.post("/clone/:influencerId", (req, res) => {
    const inf = db.prepare("SELECT * FROM influencers WHERE id = ?").get(req.params.influencerId);
    if (!inf) {
      return res.status(404).json({ error: "Influencer not found." });
    }

    const items = db
      .prepare("SELECT * FROM wardrobe_items WHERE influencer_id = ?")
      .all(inf.id);

    let added = 0;
    const stmt = db.prepare(`
      INSERT OR IGNORE INTO saved_items
        (user_id, item_key, name, brand, price, retailer, retailer_class, retailer_url, source_look)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    db.exec("BEGIN");
    try {
      for (const item of items) {
        const resInsert = stmt.run(
          req.user.id,
          item.id,
          item.name,
          item.brand,
          item.price,
          item.retailer,
          item.retailer_class,
          item.retailer_url,
          `${inf.name}'s Wardrobe`
        );
        added += resInsert.changes;
      }
      db.prepare("UPDATE influencers SET copies = copies + 1 WHERE id = ?").run(inf.id);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    const updatedInf = db.prepare("SELECT copies FROM influencers WHERE id = ?").get(inf.id);
    return res.json({
      added,
      copies: updatedInf.copies,
      wardrobe: buildMyWardrobePayload(req.user)
    });
  });

  return router;
}

module.exports = { createWardrobeRouter };
