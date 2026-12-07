const bcrypt = require("bcryptjs");
const { INFLUENCERS, CREATOR_LOOKS, CATALOG_ITEMS } = require("../prototype/data");

function seedCatalogItems(db) {
  const existingCatalog = db.prepare("SELECT COUNT(*) AS cnt FROM catalog_items").get();
  if (existingCatalog.cnt > 0) return;

  const insertCatalog = db.prepare(`
    INSERT INTO catalog_items
      (id, department, secondary_department, category_group, product_type, name, brand, retailer, retailer_class, retailer_url, price, old_price, discount_pct, badge, rating, rating_count, color, size_note, style_section, thumb)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const item of CATALOG_ITEMS || []) {
    insertCatalog.run(
      item.id,
      item.department,
      item.secondaryDepartment || "",
      item.categoryGroup,
      item.productType,
      item.name,
      item.brand,
      item.retailer,
      item.retailerClass || "",
      item.retailerUrl || "https://www.myntra.com",
      item.price,
      item.oldPrice || item.price,
      item.discountPct || 0,
      item.badge || "",
      item.rating || 4.4,
      item.ratingCount || 15,
      item.color || "Classic",
      item.sizeNote || "Standard Fit",
      item.styleSection || "modern-classy",
      item.thumb || "assets/look-modern-classy-1.jpg"
    );
  }
}

function syncExistingSeedCatalog(db) {
  db.exec("DELETE FROM catalog_items;");
  seedCatalogItems(db);

  const upsertWardrobe = db.prepare(`
    UPDATE wardrobe_items
    SET name = ?, brand = ?, category = ?, department = ?, secondary_department = ?, category_group = ?, product_type = ?,
        retailer = ?, retailer_class = ?, retailer_url = ?, price = ?, old_price = ?, size_note = ?, creator_note = ?, style_section = ?, thumb = ?
    WHERE id = ?
  `);
  const validIds = new Set();
  for (const inf of INFLUENCERS) {
    for (const item of inf.wardrobeItems || []) {
      validIds.add(item.id);
      upsertWardrobe.run(
        item.name,
        item.brand,
        item.category,
        item.department || "women",
        item.secondaryDepartment || "",
        item.categoryGroup || "",
        item.productType || "",
        item.retailer,
        item.retailerClass || "",
        item.retailerUrl || "https://www.myntra.com",
        item.price,
        item.oldPrice || item.price,
        item.sizeNote || "Standard Fit",
        item.creatorNote || "",
        item.styleSection || inf.aestheticTag,
        item.thumb || inf.coverLook,
        item.id
      );
    }
  }
  const placeholders = [...validIds].map(() => "?").join(",");
  if (placeholders) {
    db.prepare(`DELETE FROM wardrobe_items WHERE id LIKE 'inf-%' AND id NOT IN (${placeholders})`).run(...validIds);
  }
}

function seedDatabase(db) {
  const existingUsers = db.prepare("SELECT COUNT(*) AS cnt FROM users").get();
  if (existingUsers.cnt > 0) {
    syncExistingSeedCatalog(db);
    return;
  }

  const demoPasswordHash = bcrypt.hashSync("trendora123", 10);

  const seedUsers = [
    {
      id: "user-yash",
      name: "Yash Malik",
      handle: "@yash.malik",
      email: "yash@trendora.in",
      passwordHash: demoPasswordHash,
      role: "member",
      city: "Delhi NCR",
      bio: "Curating modern classy tailoring, clean denim rotations, and everyday campus essentials.",
      avatar: "YM",
      avatarGradient: "linear-gradient(135deg, #d4af37, #f59e0b)",
      preferredStyles: ["modern-classy", "streetwear", "baggy-denim"],
      verified: 1
    },
    {
      id: "user-aarav",
      name: "Aarav Kapoor",
      handle: "@aarav.tailored",
      email: "aarav@trendora.in",
      passwordHash: demoPasswordHash,
      role: "influencer",
      city: "South Mumbai",
      bio: "Modern Classy & architectural minimalism. Sharp blazers, pleated trousers, and dress watches.",
      avatar: "AK",
      avatarGradient: "linear-gradient(135deg, #e2c275, #92400e)",
      preferredStyles: ["modern-classy", "minimalist"],
      verified: 1
    },
    {
      id: "user-meera",
      name: "Meera Deshmukh",
      handle: "@meera.classics",
      email: "meera@trendora.in",
      passwordHash: demoPasswordHash,
      role: "influencer",
      city: "New Delhi",
      bio: "Power-chic tailoring & neutral luxury capsules for work, galleries, and evening dinners.",
      avatar: "MD",
      avatarGradient: "linear-gradient(135deg, #ec4899, #8b5cf6)",
      preferredStyles: ["modern-classy", "old-money"],
      verified: 1
    },
    {
      id: "user-vikram",
      name: "Vikramaditya Rao",
      handle: "@vikram.heritage",
      email: "vikram@trendora.in",
      passwordHash: demoPasswordHash,
      role: "influencer",
      city: "Kolkata & South Mumbai",
      bio: "Old Fashion heritage menswear. Tweed jackets, pleated wool, brogues, and timeless vintage silhouettes.",
      avatar: "VR",
      avatarGradient: "linear-gradient(135deg, #d97706, #78350f)",
      preferredStyles: ["old-fashion", "old-money"],
      verified: 1
    },
    {
      id: "user-kavya",
      name: "Kavya Sharma",
      handle: "@kavya.fits",
      email: "kavya@trendora.in",
      passwordHash: demoPasswordHash,
      role: "influencer",
      city: "Connaught Place, Delhi",
      bio: "Streetwear & contemporary campus layering. Heavyweight tees, cargos, and rare sneaker drops.",
      avatar: "KS",
      avatarGradient: "linear-gradient(135deg, #6366f1, #ec4899)",
      preferredStyles: ["streetwear", "y2k"],
      verified: 1
    },
    {
      id: "user-admin",
      name: "TRENDORA Admin",
      handle: "@trendora.admin",
      email: "admin@trendora.in",
      passwordHash: demoPasswordHash,
      role: "admin",
      city: "Mumbai HQ",
      bio: "Platform curator & moderator for TRENDORA.",
      avatar: "TA",
      avatarGradient: "linear-gradient(135deg, #0b0b0b, #ed6326)",
      preferredStyles: ["modern-classy", "old-fashion"],
      verified: 1
    }
  ];

  const userByHandle = new Map(seedUsers.map((u) => [u.handle, u.id]));

  db.exec("BEGIN");
  try {
    const insertUser = db.prepare(`
      INSERT INTO users (id, name, handle, email, password_hash, role, city, bio, avatar, avatar_gradient, preferred_styles, verified)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const u of seedUsers) {
      insertUser.run(
        u.id,
        u.name,
        u.handle,
        u.email,
        u.passwordHash,
        u.role,
        u.city,
        u.bio,
        u.avatar,
        u.avatarGradient,
        JSON.stringify(u.preferredStyles),
        u.verified
      );
    }

    const insertInf = db.prepare(`
      INSERT INTO influencers (id, user_id, name, handle, avatar, avatar_gradient, verified, city, specialty, aesthetic_tag, followers, copies, cover_look, bio, style_tags)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertWardrobeItem = db.prepare(`
      INSERT INTO wardrobe_items (id, influencer_id, category, department, secondary_department, category_group, product_type, name, brand, retailer, retailer_class, retailer_url, price, old_price, status, bought_date, size_note, creator_note, style_section, thumb)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const inf of INFLUENCERS) {
      const linkedUserId = userByHandle.get(inf.handle) || null;
      insertInf.run(
        inf.id,
        linkedUserId,
        inf.name,
        inf.handle,
        inf.avatar,
        inf.avatarGradient,
        inf.verified ? 1 : 0,
        inf.city,
        inf.specialty,
        inf.aestheticTag,
        inf.followers,
        inf.copies,
        inf.coverLook,
        inf.bio,
        JSON.stringify(inf.styleTags || [])
      );

      for (const item of inf.wardrobeItems || []) {
        insertWardrobeItem.run(
          item.id,
          inf.id,
          item.category,
          item.department || "women",
          item.secondaryDepartment || "",
          item.categoryGroup || "",
          item.productType || "",
          item.name,
          item.brand,
          item.retailer,
          item.retailerClass || "",
          item.retailerUrl || "https://www.myntra.com",
          item.price,
          item.oldPrice || item.price,
          item.status || "Verified Purchase",
          item.boughtDate || "Bought recently",
          item.sizeNote || "Standard Fit",
          item.creatorNote || "",
          item.styleSection || inf.aestheticTag,
          item.thumb || inf.coverLook
        );
      }
    }

    seedCatalogItems(db);

    const insertLook = db.prepare(`
      INSERT INTO looks (id, influencer_id, title, creator, creator_name, location, aesthetic, aesthetic_label, image, tags, total_price, likes, items)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const look of CREATOR_LOOKS) {
      insertLook.run(
        look.id,
        look.influencerId,
        look.title,
        look.creator,
        look.creatorName,
        look.location,
        look.aesthetic,
        look.aestheticLabel,
        look.image,
        JSON.stringify(look.tags || []),
        look.totalPrice,
        look.likes,
        JSON.stringify(look.items || [])
      );
    }

    // Seed Yash's starter saved items, collection, and follows
    const insertSaved = db.prepare(`
      INSERT INTO saved_items (user_id, item_key, name, brand, price, retailer, retailer_class, retailer_url, source_look)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertSaved.run(
      "user-yash",
      "item-mc1-1",
      "Structured Charcoal Single-Breasted Blazer",
      "Snitch",
      1999,
      "AJIO",
      "badge-ajio",
      "https://www.ajio.com",
      "Architectural Charcoal Tailoring"
    );
    insertSaved.run(
      "user-yash",
      "item-101",
      "Urban Pulse Heavyweight Graphic Tee (Charcoal)",
      "Bonkers Corner",
      599,
      "Bonkers Corner",
      "badge-bonkers",
      "https://www.bonkerscorner.com",
      "Urban Pulse Streetwear"
    );

    db.prepare(`
      INSERT INTO user_collections (id, user_id, title, description, is_public, thumbs)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      "col-yash-1",
      "user-yash",
      "Everyday Smart-Street Rotation",
      "Clean blazers, oversized tees, and versatile denim under ₹2,000.",
      1,
      JSON.stringify(["assets/look-modern-classy-1.jpg", "assets/look1.jpg", "assets/look2.jpg"])
    );

    const insertFollow = db.prepare(`
      INSERT INTO influencer_follows (user_id, influencer_id) VALUES (?, ?)
    `);
    insertFollow.run("user-yash", "inf-aarav");
    insertFollow.run("user-yash", "inf-vikram");

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

module.exports = { seedDatabase };
