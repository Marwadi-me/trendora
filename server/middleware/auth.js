const jwt = require("jsonwebtoken");
const config = require("../config");

function extractToken(req) {
  const cookieToken = req.cookies?.[config.COOKIE_NAME];
  if (cookieToken) return cookieToken;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function signAuthToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      handle: user.handle
    },
    config.JWT_SECRET,
    { expiresIn: config.JWT_EXPIRES_IN }
  );
}

function setAuthCookie(res, token) {
  res.cookie(config.COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.IS_PROD,
    maxAge: config.COOKIE_MAX_AGE_MS,
    path: "/"
  });
}

function clearAuthCookie(res) {
  res.clearCookie(config.COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.IS_PROD,
    path: "/"
  });
}

function sanitizeUser(row) {
  if (!row) return null;
  let preferredStyles = [];
  try {
    preferredStyles = JSON.parse(row.preferred_styles || "[]");
  } catch {
    preferredStyles = [];
  }
  return {
    id: row.id,
    name: row.name,
    handle: row.handle,
    email: row.email,
    role: row.role,
    city: row.city,
    bio: row.bio,
    avatar: row.avatar,
    avatarGradient: row.avatar_gradient,
    preferredStyles,
    isPublic: Boolean(row.is_public),
    verified: Boolean(row.verified),
    createdAt: row.created_at
  };
}

function createAuthMiddleware(db) {
  function authenticateOptional(req, _res, next) {
    const token = extractToken(req);
    if (!token) {
      req.user = null;
      return next();
    }
    try {
      const payload = jwt.verify(token, config.JWT_SECRET);
      const user = db.prepare("SELECT * FROM users WHERE id = ?").get(payload.sub);
      req.user = sanitizeUser(user);
    } catch {
      req.user = null;
    }
    return next();
  }

  function requireAuth(req, res, next) {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ error: "Authentication required. Please sign in." });
    }
    try {
      const payload = jwt.verify(token, config.JWT_SECRET);
      const user = db.prepare("SELECT * FROM users WHERE id = ?").get(payload.sub);
      if (!user) {
        return res.status(401).json({ error: "Session user no longer exists. Please sign in again." });
      }
      req.user = sanitizeUser(user);
      return next();
    } catch {
      return res.status(401).json({ error: "Invalid or expired session. Please sign in again." });
    }
  }

  function requireRole(...allowedRoles) {
    return (req, res, next) => {
      if (!req.user) {
        return res.status(401).json({ error: "Authentication required." });
      }
      if (!allowedRoles.includes(req.user.role)) {
        return res.status(403).json({
          error: `Forbidden. Requires ${allowedRoles.join(" or ")} role.`
        });
      }
      return next();
    };
  }

  return { authenticateOptional, requireAuth, requireRole };
}

module.exports = {
  signAuthToken,
  setAuthCookie,
  clearAuthCookie,
  sanitizeUser,
  createAuthMiddleware
};
