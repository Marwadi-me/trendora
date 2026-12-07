const express = require("express");
const crypto = require("crypto");
const { STYLE_SECTIONS } = require("../../prototype/data");

const RETAILER_META = {
  AJIO: { cls: "badge-ajio", url: "https://www.ajio.com" },
  Myntra: { cls: "badge-myntra", url: "https://www.myntra.com" },
  Zara: { cls: "badge-zara", url: "https://www.zara.com/in" },
  "H&M": { cls: "badge-hm", url: "https://www2.hm.com/en_in" },
  "Bonkers Corner": { cls: "badge-bonkers", url: "https://www.bonkerscorner.com" },
  "Tata CLiQ Luxury": { cls: "badge-tatacliq", url: "https://luxury.tatacliq.com" }
};

function mapLookRow(row, likedSet) {
  let tags = [];
  let items = [];
  try {
    tags = JSON.parse(row.tags || "[]");
  } catch {
    tags = [];
  }
  try {
    items = JSON.parse(row.items || "[]");
  } catch {
    items = [];
  }
  return {
    id: row.id,
    influencerId: row.influencer_id,
    title: row.title,
    creator: row.creator,
    creatorName: row.creator_name,
    location: row.location,
    aesthetic: row.aesthetic,
    aestheticLabel: row.aesthetic_label,
    image: row.image,
    tags,
    totalPrice: row.total_price,
    likes: row.likes,
    isLiked: likedSet ? likedSet.has(row.id) : false,
    items
  };
}

function mapInfluencerRow(row, wardrobeItems = []) {
  let styleTags = [];
  try {
    styleTags = JSON.parse(row.style_tags || "[]");
  } catch {
    styleTags = [];
  }
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    handle: row.handle,
    avatar: row.avatar,
    avatarGradient: row.avatar_gradient,
    verified: Boolean(row.verified),
    city: row.city,
    specialty: row.specialty,
    aestheticTag: row.aesthetic_tag,
    followers: row.followers,
    copies: row.copies,
    coverLook: row.cover_look,
    bio: row.bio,
    styleTags,
    wardrobeCount: row.wardrobe_count ?? wardrobeItems.length,
    wardrobeValue:
      row.wardrobe_value ??
      wardrobeItems.reduce((sum, i) => sum + (Number(i.price) || 0), 0),
    wardrobeItems
  };
}

function mapWardrobeItemRow(row) {
  return {
    id: row.id,
    influencerId: row.influencer_id,
    category: row.category,
    name: row.name,
    brand: row.brand,
    retailer: row.retailer,
    retailerClass: row.retailer_class,
    retailerUrl: row.retailer_url,
    price: row.price,
    oldPrice: row.old_price,
    status: row.status,
    boughtDate: row.bought_date,
    sizeNote: row.size_note,
    creatorNote: row.creator_note,
    styleSection: row.style_section,
    thumb: row.thumb
  };
}

function createCatalogRouter(db, { authenticateOptional, requireAuth, requireRole }) {
  const router = express.Router();

  router.get("/sections", (_req, res) => {
    res.json({ sections: STYLE_SECTIONS });
  });

  router.get("/looks", authenticateOptional, (req, res) => {
    const q = String(req.query.q || "").trim().toLowerCase();
    const aesthetic = String(req.query.aesthetic || "all").trim().toLowerCase();
    const retailer = String(req.query.retailer || "").trim().toLowerCase();

    const rows = db.prepare("SELECT * FROM looks ORDER BY rowid ASC").all();
    const likedSet = new Set();
    if (req.user) {
      const likeRows = db
        .prepare("SELECT look_id FROM look_likes WHERE user_id = ?")
        .all(req.user.id);
      for (const lr of likeRows) likedSet.add(lr.look_id);
    }

    const mapped = rows.map((r) => mapLookRow(r, likedSet)).filter((look) => {
      if (q) {
        const matchText =
          look.title.toLowerCase().includes(q) ||
          look.creator.toLowerCase().includes(q) ||
          look.creatorName.toLowerCase().includes(q) ||
          look.aestheticLabel.toLowerCase().includes(q) ||
          look.items.some(
            (i) =>
              i.name.toLowerCase().includes(q) ||
              i.brand.toLowerCase().includes(q) ||
              i.retailer.toLowerCase().includes(q)
          );
        if (!matchText) return false;
      }
      if (aesthetic && aesthetic !== "all") {
        if (look.aesthetic !== aesthetic && !look.tags.includes(aesthetic)) return false;
      }
      if (retailer) {
        const hasRet = look.items.some((i) => i.retailer.toLowerCase().includes(retailer));
        if (!hasRet) return false;
      }
      return true;
    });

    res.json({ looks: mapped });
  });

  router.post("/looks/:id/like", requireAuth, (req, res) => {
    const lookId = req.params.id;
    const look = db.prepare("SELECT id, likes FROM looks WHERE id = ?").get(lookId);
    if (!look) {
      return res.status(404).json({ error: "Look not found." });
    }

    const existing = db
      .prepare("SELECT 1 FROM look_likes WHERE user_id = ? AND look_id = ?")
      .get(req.user.id, lookId);

    let isLiked;
    let likes = look.likes;
    db.exec("BEGIN");
    try {
      if (existing) {
        db.prepare("DELETE FROM look_likes WHERE user_id = ? AND look_id = ?").run(
          req.user.id,
          lookId
        );
        likes = Math.max(0, look.likes - 1);
        isLiked = false;
      } else {
        db.prepare("INSERT INTO look_likes (user_id, look_id) VALUES (?, ?)").run(
          req.user.id,
          lookId
        );
        likes = look.likes + 1;
        isLiked = true;
      }
      db.prepare("UPDATE looks SET likes = ? WHERE id = ?").run(likes, lookId);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    return res.json({ lookId, isLiked, likes });
  });

  router.get("/influencers", (req, res) => {
    const aesthetic = String(req.query.aesthetic || "all").trim().toLowerCase();
    const rows = db
      .prepare(
        `SELECT i.*,
                COUNT(w.id) AS wardrobe_count,
                COALESCE(SUM(w.price), 0) AS wardrobe_value
         FROM influencers i
         LEFT JOIN wardrobe_items w ON w.influencer_id = i.id
         GROUP BY i.id
         ORDER BY i.rowid ASC`
      )
      .all();

    const itemRows = db.prepare("SELECT * FROM wardrobe_items ORDER BY rowid DESC").all();
    const itemsByInf = new Map();
    for (const r of itemRows) {
      if (!itemsByInf.has(r.influencer_id)) itemsByInf.set(r.influencer_id, []);
      itemsByInf.get(r.influencer_id).push(mapWardrobeItemRow(r));
    }

    let list = rows.map((r) => mapInfluencerRow(r, itemsByInf.get(r.id) || []));
    if (aesthetic && aesthetic !== "all") {
      list = list.filter(
        (inf) =>
          inf.aestheticTag === aesthetic ||
          inf.styleTags.some((t) => t.toLowerCase().includes(aesthetic.replace("-", " ")))
      );
    }
    res.json({ influencers: list });
  });

  router.get("/influencers/:id", authenticateOptional, (req, res) => {
    const infRow = db.prepare("SELECT * FROM influencers WHERE id = ?").get(req.params.id);
    if (!infRow) {
      return res.status(404).json({ error: "Influencer wardrobe not found." });
    }
    const items = db
      .prepare("SELECT * FROM wardrobe_items WHERE influencer_id = ? ORDER BY rowid DESC")
      .all(infRow.id)
      .map(mapWardrobeItemRow);

    const likedSet = new Set();
    if (req.user) {
      const likeRows = db
        .prepare("SELECT look_id FROM look_likes WHERE user_id = ?")
        .all(req.user.id);
      for (const lr of likeRows) likedSet.add(lr.look_id);
    }

    const looks = db
      .prepare("SELECT * FROM looks WHERE influencer_id = ? ORDER BY rowid DESC")
      .all(infRow.id)
      .map((l) => mapLookRow(l, likedSet));

    return res.json({
      influencer: mapInfluencerRow(infRow, items),
      looks
    });
  });

  // RBAC-Protected Creator Studio: only influencers & admins can publish items to their wardrobe
  router.post(
    "/influencers/me/items",
    requireAuth,
    requireRole("influencer", "admin"),
    (req, res) => {
      const inf = db.prepare("SELECT * FROM influencers WHERE user_id = ?").get(req.user.id);
      if (!inf) {
        return res.status(404).json({
          error: "No influencer wardrobe profile linked to your account."
        });
      }

      const {
        category,
        name,
        brand,
        retailer,
        price,
        oldPrice,
        status,
        sizeNote,
        creatorNote,
        styleSection
      } = req.body || {};

      const cleanName = String(name || "").trim();
      const cleanBrand = String(brand || "").trim();
      const cleanRetailer = String(retailer || "Myntra").trim();
      const numPrice = Number(price);
      const numOldPrice = Number(oldPrice) || Math.round(numPrice * 1.25);

      if (cleanName.length < 3) {
        return res.status(400).json({ error: "Item name must be at least 3 characters." });
      }
      if (!cleanBrand) {
        return res.status(400).json({ error: "Brand name is required." });
      }
      if (!Number.isFinite(numPrice) || numPrice <= 0) {
        return res.status(400).json({ error: "Price must be a positive number." });
      }

      const meta = RETAILER_META[cleanRetailer] || { cls: "", url: "https://www.myntra.com" };
      const itemId = `item-${crypto.randomUUID().slice(0, 8)}`;

      db.prepare(`
        INSERT INTO wardrobe_items
          (id, influencer_id, category, name, brand, retailer, retailer_class, retailer_url, price, old_price, status, bought_date, size_note, creator_note, style_section, thumb)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        itemId,
        inf.id,
        String(category || "Outerwear").trim(),
        cleanName,
        cleanBrand,
        cleanRetailer,
        meta.cls,
        meta.url,
        Math.round(numPrice),
        Math.round(numOldPrice),
        String(status || "Verified Purchase").trim(),
        "Bought just now",
        String(sizeNote || "True to Size").trim(),
        String(creatorNote || "Added to my TRENDORA closet rotation.").trim(),
        String(styleSection || inf.aesthetic_tag).trim(),
        inf.cover_look
      );

      const created = db.prepare("SELECT * FROM wardrobe_items WHERE id = ?").get(itemId);
      return res.status(201).json({ item: mapWardrobeItemRow(created) });
    }
  );

  // Ownership-authorized delete: only the owning influencer or admin can delete an item
  router.delete(
    "/influencers/me/items/:itemId",
    requireAuth,
    requireRole("influencer", "admin"),
    (req, res) => {
      const item = db
        .prepare("SELECT * FROM wardrobe_items WHERE id = ?")
        .get(req.params.itemId);
      if (!item) {
        return res.status(404).json({ error: "Wardrobe item not found." });
      }

      if (req.user.role !== "admin") {
        const myInf = db
          .prepare("SELECT id FROM influencers WHERE user_id = ?")
          .get(req.user.id);
        if (!myInf || myInf.id !== item.influencer_id) {
          return res
            .status(403)
            .json({ error: "Forbidden: You can only remove items from your own wardrobe." });
        }
      }

      db.prepare("DELETE FROM wardrobe_items WHERE id = ?").run(item.id);
      return res.json({ ok: true, deletedId: item.id });
    }
  );

  router.post("/analytics/outbound", authenticateOptional, (req, res) => {
    const { retailer, itemName, price } = req.body || {};
    if (!retailer || !itemName) {
      return res.status(400).json({ error: "Retailer and itemName are required." });
    }
    db.prepare(
      "INSERT INTO affiliate_clicks (user_id, retailer, item_name, price) VALUES (?, ?, ?, ?)"
    ).run(req.user ? req.user.id : null, String(retailer), String(itemName), Number(price) || 0);
    return res.status(201).json({ ok: true });
  });

  return router;
}

module.exports = { createCatalogRouter };
