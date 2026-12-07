/**
 * TRENDORA — Frontend API Auth Client
 * Communicates with /api/auth/* using HttpOnly JWT cookies.
 */

(function () {
  let cachedUser = null;

  async function apiRequest(url, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body && !(options.body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
    }

    const response = await fetch(url, {
      ...options,
      headers,
      credentials: "include"
    });

    let data = {};
    try {
      data = await response.json();
    } catch {
      data = {};
    }

    if (!response.ok) {
      const err = new Error(data.error || `Request failed (${response.status})`);
      err.status = response.status;
      err.data = data;
      throw err;
    }

    return data;
  }

  async function getSession() {
    try {
      const data = await apiRequest("/api/auth/session", { method: "GET" });
      cachedUser = data.authenticated ? data.user : null;
      return cachedUser;
    } catch {
      cachedUser = null;
      return null;
    }
  }

  function getCurrentUser() {
    return cachedUser;
  }

  function esc(v) {
    return String(v ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  async function getDemoAccounts() {
    try {
      const data = await apiRequest("/api/auth/demo-accounts", { method: "GET" });
      return data.accounts || [];
    } catch {
      return [];
    }
  }

  async function login(identifier, password) {
    try {
      const data = await apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ identifier, password })
      });
      cachedUser = data.user;
      return { ok: true, user: data.user };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function loginAsDemo(userId) {
    try {
      const data = await apiRequest("/api/auth/demo-login", {
        method: "POST",
        body: JSON.stringify({ userId })
      });
      cachedUser = data.user;
      return { ok: true, user: data.user };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function loginWithGoogle(payload = {}) {
    try {
      const data = await apiRequest("/api/auth/google", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      cachedUser = data.user;
      return { ok: true, user: data.user };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function openGoogleAccountPicker({ onSuccess, onError } = {}) {
    let overlay = document.getElementById("googlePickerOverlay");
    if (overlay) overlay.remove();

    const accounts = await getDemoAccounts();
    overlay = document.createElement("div");
    overlay.id = "googlePickerOverlay";
    overlay.className = "google-picker-overlay";
    overlay.innerHTML = `
      <div class="google-picker-card" role="dialog" aria-modal="true" aria-labelledby="gpTitle">
        <button type="button" class="gp-close-btn" id="gpCloseBtn" aria-label="Close">&times;</button>
        <div class="gp-header">
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"/>
          </svg>
          <div>
            <h3 id="gpTitle">Choose an account</h3>
            <p>to continue to <strong>TRENDORA</strong></p>
          </div>
        </div>
        <div class="gp-accounts-list">
          ${accounts
            .map(
              (u) => `
            <button type="button" class="gp-account-row" data-userid="${esc(u.id)}">
              <div class="gp-avatar" style="background: ${esc(u.avatarGradient)};">${esc(u.avatar)}</div>
              <div class="gp-account-info">
                <strong>${esc(u.name)}</strong>
                <span>${esc(u.email)} · ${u.role === "influencer" ? "Influencer" : "Member"}</span>
              </div>
              <span class="gp-arrow">→</span>
            </button>
          `
            )
            .join("")}
        </div>
        <div class="gp-other-divider">or use another Gmail account</div>
        <form id="gpCustomForm" class="gp-custom-form">
          <input type="text" id="gpCustomName" class="auth-input" placeholder="Your Name (e.g. Ananya)" required>
          <input type="email" id="gpCustomEmail" class="auth-input" placeholder="you@gmail.com" required>
          <button type="submit" class="btn-auth-submit">Continue with Gmail →</button>
        </form>
      </div>
    `;

    document.body.appendChild(overlay);
    const close = () => overlay.remove();
    overlay.querySelector("#gpCloseBtn").addEventListener("click", close);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });

    overlay.querySelectorAll(".gp-account-row").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const res = await loginWithGoogle({ userId: btn.dataset.userid });
        close();
        if (res.ok) onSuccess?.(res);
        else onError?.(res.error);
      });
    });

    overlay.querySelector("#gpCustomForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = overlay.querySelector("#gpCustomName").value;
      const email = overlay.querySelector("#gpCustomEmail").value;
      const res = await loginWithGoogle({ name, email });
      close();
      if (res.ok) onSuccess?.(res);
      else onError?.(res.error);
    });
  }

  async function register(payload) {
    try {
      const data = await apiRequest("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      cachedUser = data.user;
      return { ok: true, user: data.user };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function logout() {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // Ignore network error on logout
    }
    cachedUser = null;
  }

  window.TrendoraAuth = {
    apiRequest,
    getSession,
    getCurrentUser,
    getDemoAccounts,
    login,
    loginAsDemo,
    loginWithGoogle,
    openGoogleAccountPicker,
    register,
    logout
  };
})();
