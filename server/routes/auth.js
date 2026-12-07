const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const config = require("../config");
const {
  signAuthToken,
  setAuthCookie,
  clearAuthCookie,
  sanitizeUser
} = require("../middleware/auth");

const DEMO_ALLOWLIST = new Set([
  "user-yash",
  "user-aarav",
  "user-meera",
  "user-vikram",
  "user-kavya"
]);

function getInitials(name) {
  const parts = String(name || "TR").trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function createAuthRouter(db, { authenticateOptional, requireAuth }) {
  const router = express.Router();

  router.get("/session", authenticateOptional, (req, res) => {
    res.json({
      authenticated: Boolean(req.user),
      user: req.user || null
    });
  });

  router.get("/me", requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  router.get("/demo-accounts", (_req, res) => {
    if (config.DISABLE_DEMO_LOGIN) {
      return res.json({ demoEnabled: false, accounts: [] });
    }
    const rows = db
      .prepare(
        "SELECT id, name, handle, email, role, avatar, avatar_gradient FROM users WHERE id IN ('user-yash','user-aarav','user-meera','user-vikram','user-kavya')"
      )
      .all();
    return res.json({
      demoEnabled: true,
      accounts: rows.map((r) => ({
        id: r.id,
        name: r.name,
        handle: r.handle,
        email: r.email,
        role: r.role,
        avatar: r.avatar,
        avatarGradient: r.avatar_gradient
      }))
    });
  });

  router.post("/register", (req, res) => {
    const { name, handle, email, password, role, city, bio, preferredStyles } = req.body || {};
    const cleanName = String(name || "").trim();
    const cleanEmail = String(email || "").trim().toLowerCase();
    let cleanHandle = String(handle || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "");

    if (cleanHandle && !cleanHandle.startsWith("@")) {
      cleanHandle = `@${cleanHandle}`;
    }
    if (!cleanHandle && cleanName) {
      cleanHandle = `@${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "")}`;
    }

    if (cleanName.length < 2) {
      return res.status(400).json({ error: "Full name must be at least 2 characters." });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters." });
    }

    // Never allow client-supplied admin escalation
    const normalizedRole =
      String(role || "").toLowerCase() === "influencer" ? "influencer" : "member";

    const existingEmail = db.prepare("SELECT id FROM users WHERE lower(email) = ?").get(cleanEmail);
    if (existingEmail) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }
    const existingHandle = db.prepare("SELECT id FROM users WHERE lower(handle) = ?").get(cleanHandle);
    if (existingHandle) {
      return res.status(409).json({ error: "This @handle is already taken. Please choose another." });
    }

    const gradients = [
      "linear-gradient(135deg, #0b0b0b, #ed6326)",
      "linear-gradient(135deg, #6366f1, #ec4899)",
      "linear-gradient(135deg, #d97706, #78350f)",
      "linear-gradient(135deg, #059669, #0284c7)"
    ];
    const userId = `user-${crypto.randomUUID()}`;
    const passwordHash = bcrypt.hashSync(String(password), 10);
    const avatar = getInitials(cleanName);
    const avatarGradient = gradients[Math.floor(Math.random() * gradients.length)];
    const stylesArr = Array.isArray(preferredStyles) && preferredStyles.length
      ? preferredStyles.map((s) => String(s))
      : ["modern-classy", "old-fashion"];
    const cleanCity = String(city || "Mumbai, India").trim() || "Mumbai, India";
    const cleanBio =
      String(bio || "").trim() ||
      (normalizedRole === "influencer"
        ? "Curating personal wardrobe edits and shoppable outfits on TRENDORA."
        : "Exploring curated wardrobes and building a personal style archive on TRENDORA.");

    db.exec("BEGIN");
    try {
      db.prepare(`
        INSERT INTO users (id, name, handle, email, password_hash, role, city, bio, avatar, avatar_gradient, preferred_styles, verified)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        userId,
        cleanName,
        cleanHandle,
        cleanEmail,
        passwordHash,
        normalizedRole,
        cleanCity,
        cleanBio,
        avatar,
        avatarGradient,
        JSON.stringify(stylesArr),
        normalizedRole === "influencer" ? 1 : 0
      );

      if (normalizedRole === "influencer") {
        const primaryStyle = stylesArr[0] || "modern-classy";
        const specialtyMap = {
          "modern-classy": "Modern Classy",
          "old-fashion": "Old Fashion",
          "old-money": "Old Money",
          "indo-fusion": "Indo-Fusion",
          minimalist: "Minimalist",
          streetwear: "Streetwear",
          y2k: "Y2K"
        };
        const coverMap = {
          "modern-classy": "assets/look-modern-classy-1.jpg",
          "old-fashion": "assets/look-old-fashion-1.jpg",
          "old-money": "assets/look4.jpg",
          "indo-fusion": "assets/look-indo-fusion-1.jpg",
          minimalist: "assets/look-minimalist-1.jpg",
          streetwear: "assets/look1.jpg",
          y2k: "assets/look5.jpg"
        };
        const infId = `inf-${crypto.randomUUID().slice(0, 8)}`;
        db.prepare(`
          INSERT INTO influencers (id, user_id, name, handle, avatar, avatar_gradient, verified, city, specialty, aesthetic_tag, followers, copies, cover_look, bio, style_tags)
          VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, '1', 0, ?, ?, ?)
        `).run(
          infId,
          userId,
          cleanName,
          cleanHandle,
          avatar,
          avatarGradient,
          cleanCity,
          specialtyMap[primaryStyle] || "Modern Classy",
          primaryStyle,
          coverMap[primaryStyle] || "assets/look-modern-classy-1.jpg",
          cleanBio,
          JSON.stringify(stylesArr.map((s) => specialtyMap[s] || s))
        );
      }

      db.prepare(`
        INSERT INTO user_collections (id, user_id, title, description, is_public, thumbs)
        VALUES (?, ?, ?, ?, 1, ?)
      `).run(
        `col-${crypto.randomUUID().slice(0, 8)}`,
        userId,
        `${cleanName.split(" ")[0]}'s Signature Edit`,
        `Curated ${stylesArr.slice(0, 2).join(" & ")} staples`,
        JSON.stringify(["assets/look-modern-classy-1.jpg", "assets/look-old-fashion-1.jpg", "assets/look4.jpg"])
      );

      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    const createdUser = sanitizeUser(db.prepare("SELECT * FROM users WHERE id = ?").get(userId));
    const token = signAuthToken(createdUser);
    setAuthCookie(res, token);
    return res.status(201).json({ user: createdUser, token });
  });

  router.post("/login", (req, res) => {
    const { identifier, password } = req.body || {};
    const cleanId = String(identifier || "").trim().toLowerCase();
    const normalizedHandle = cleanId.startsWith("@") ? cleanId : `@${cleanId}`;

    if (!cleanId || !password) {
      return res.status(400).json({ error: "Email/handle and password are required." });
    }

    const userRow = db
      .prepare("SELECT * FROM users WHERE lower(email) = ? OR lower(handle) = ?")
      .get(cleanId, normalizedHandle);

    if (!userRow || !bcrypt.compareSync(String(password), userRow.password_hash)) {
      return res.status(401).json({ error: "Invalid email/handle or password." });
    }

    const user = sanitizeUser(userRow);
    const token = signAuthToken(user);
    setAuthCookie(res, token);
    return res.json({ user, token });
  });

  router.post("/demo-login", (req, res) => {
    if (config.DISABLE_DEMO_LOGIN) {
      return res.status(403).json({ error: "Demo logins are disabled in this environment." });
    }
    const { userId } = req.body || {};
    if (!DEMO_ALLOWLIST.has(userId)) {
      return res.status(400).json({ error: "Invalid demo account requested." });
    }
    const userRow = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
    if (!userRow) {
      return res.status(404).json({ error: "Demo account not found." });
    }
    const user = sanitizeUser(userRow);
    const token = signAuthToken(user);
    setAuthCookie(res, token);
    return res.json({ user, token });
  });

  router.post("/google", (req, res) => {
    if (config.DISABLE_DEMO_LOGIN) {
      return res.status(501).json({ error: "Google OAuth is not configured for production yet." });
    }
    const { userId, email, name } = req.body || {};

    let userRow = null;
    if (userId) {
      if (!DEMO_ALLOWLIST.has(userId)) {
        return res.status(400).json({ error: "Invalid Google account selection." });
      }
      userRow = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
    } else if (email) {
      const cleanEmail = String(email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ error: "Please enter a valid Gmail or email address." });
      }
      userRow = db.prepare("SELECT * FROM users WHERE lower(email) = ?").get(cleanEmail);
      if (!userRow) {
        const cleanName = String(name || cleanEmail.split("@")[0]).trim() || "TRENDORA Member";
        const baseHandle = `@${cleanEmail.split("@")[0].toLowerCase().replace(/[^a-z0-9._]/g, "")}`;
        const handleExists = db.prepare("SELECT id FROM users WHERE lower(handle) = ?").get(baseHandle);
        const cleanHandle = handleExists ? `${baseHandle}${Math.floor(100 + Math.random() * 900)}` : baseHandle;
        const newId = `user-${crypto.randomUUID()}`;
        const randomHash = bcrypt.hashSync(crypto.randomBytes(24).toString("hex"), 10);

        db.prepare(`
          INSERT INTO users (id, name, handle, email, password_hash, role, city, bio, avatar, avatar_gradient, preferred_styles, verified)
          VALUES (?, ?, ?, ?, ?, 'member', 'India', 'Joined TRENDORA with Google.', ?, 'linear-gradient(135deg, #0b0b0b, #ed6326)', '["modern-classy","old-fashion"]', 0)
        `).run(newId, cleanName, cleanHandle, cleanEmail, randomHash, getInitials(cleanName));

        userRow = db.prepare("SELECT * FROM users WHERE id = ?").get(newId);
      }
    } else {
      return res.status(400).json({ error: "Please choose an account to sign in with Google." });
    }

    if (!userRow) {
      return res.status(404).json({ error: "Selected account not found." });
    }
    const user = sanitizeUser(userRow);
    const token = signAuthToken(user);
    setAuthCookie(res, token);
    return res.json({ user, token });
  });

  router.post("/logout", (_req, res) => {
    clearAuthCookie(res);
    return res.json({ ok: true });
  });

  return router;
}

module.exports = { createAuthRouter };
