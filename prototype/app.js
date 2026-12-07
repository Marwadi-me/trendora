/**
 * TRENDORA — Full-Stack Frontend Application Controller
 * Hydrates catalog, authentication, authorization (RBAC), and wardrobes from backend REST API.
 */

(function () {
  let STYLE_SECTIONS = window.TRENDORA_DATA?.STYLE_SECTIONS || [];
  let DEPARTMENTS = window.TRENDORA_DATA?.DEPARTMENTS || [];
  let INFLUENCERS = window.TRENDORA_DATA?.INFLUENCERS || [];
  let CREATOR_LOOKS = window.TRENDORA_DATA?.CREATOR_LOOKS || [];
  let CATALOG_ITEMS = window.TRENDORA_DATA?.CATALOG_ITEMS || [];

  let currentUser = null;
  let userData = {
    isPublic: true,
    followedInfluencers: [],
    customWardrobes: [],
    savedItems: [],
    influencerProfile: null
  };

  let activeTab = "discover";
  let previousTab = "influencers";
  let activeFilter = "all";
  let activeRetailer = null;
  let activeInfFilter = "all";
  let searchQuery = "";

  let activeMegaDeptId = "men";
  let megaHoverOpenedAt = 0;
  let megaDeptHoverTimer = null;
  let shopFilters = {
    department: "all",
    category: "",
    productType: "",
    brand: "",
    priceRange: "",
    style: "all",
    retailer: "",
    sort: "featured"
  };

  let currentOpenLook = null;
  let currentInfluencerId = null;
  let activeClosetCategory = "all";
  let pendingRedirectItem = null;
  let activeMySubtab = "saved";

  const SECTION_THUMBS = {
    "modern-classy": "assets/look-modern-classy-1.jpg",
    "old-fashion": "assets/look-old-fashion-1.jpg",
    "old-money": "assets/look4.jpg",
    "indo-fusion": "assets/look-indo-fusion-1.jpg",
    minimalist: "assets/look-minimalist-1.jpg",
    streetwear: "assets/look1.jpg",
    "baggy-denim": "assets/look2.jpg",
    y2k: "assets/look5.jpg",
    "party-night": "assets/look3.jpg"
  };

  // ==========================================
  // 1. INITIALIZATION & API HYDRATION
  // ==========================================
  document.addEventListener("DOMContentLoaded", async () => {
    setupEventListeners();
    await hydrateAllData();
  });

  async function hydrateAllData() {
    const api = window.TrendoraAuth.apiRequest;
    try {
      currentUser = await window.TrendoraAuth.getSession();

      const [secRes, deptRes, lookRes, infRes, catRes] = await Promise.all([
        api("/api/sections"),
        api("/api/departments"),
        api("/api/looks"),
        api("/api/influencers"),
        api("/api/catalog/items")
      ]);

      STYLE_SECTIONS = secRes.sections || STYLE_SECTIONS;
      DEPARTMENTS = deptRes.departments || DEPARTMENTS;
      CREATOR_LOOKS = lookRes.looks || CREATOR_LOOKS;
      INFLUENCERS = infRes.influencers || INFLUENCERS;
      CATALOG_ITEMS = catRes.items || CATALOG_ITEMS;

      if (currentUser) {
        userData = await api("/api/wardrobe/me");
      } else {
        userData = {
          isPublic: true,
          followedInfluencers: [],
          customWardrobes: [],
          savedItems: [],
          influencerProfile: null
        };
      }
    } catch (err) {
      showToast(`⚠️ Could not sync with server: ${err.message}`);
    }

    syncAuthUI();
    renderCategoriesMegaMenu();
    renderDepartmentDropStrip();
    renderStyleCardsStrip();
    renderFeaturedInfluencers();
    renderLooksGrid();
    renderShopCatalog();
    renderStyleSectionsDirectory();
    renderInfluencersDirectory();
    renderMyWardrobe();

    const sharedItem = new URLSearchParams(window.location.search).get("item");
    if (sharedItem) {
      const targetItem = CATALOG_ITEMS.find((i) => i.id === sharedItem);
      if (targetItem) {
        shopFilters.department = targetItem.department || "all";
        searchQuery = targetItem.name;
        const searchInput = document.getElementById("searchInput");
        if (searchInput) searchInput.value = targetItem.name;
        switchTab("shop");
      }
    }

    const sharedSlug = new URLSearchParams(window.location.search).get("w");
    if (sharedSlug) {
      const targetHandle = `@${sharedSlug.replace(/^@/, "").toLowerCase()}`;
      const matchedInf = INFLUENCERS.find((i) => i.handle.toLowerCase() === targetHandle);
      if (matchedInf) {
        await window.openInfluencerWardrobe(matchedInf.id);
      } else if (currentUser && currentUser.handle.toLowerCase() === targetHandle) {
        window.switchTab("my-wardrobe");
      }
    }
  }

  function syncAuthUI() {
    const authNavActions = document.getElementById("authNavActions");
    const userMenuWrapper = document.getElementById("userMenuWrapper");
    const guestBanner = document.getElementById("myWardrobeGuestBanner");
    const creatorTabBtn = document.getElementById("subtabCreatorStudio");

    if (currentUser) {
      if (authNavActions) authNavActions.style.display = "none";
      if (userMenuWrapper) userMenuWrapper.style.display = "block";
      if (guestBanner) guestBanner.style.display = "none";

      const avatarEl = document.getElementById("navUserAvatar");
      if (avatarEl) {
        avatarEl.textContent = currentUser.avatar;
        avatarEl.style.background = currentUser.avatarGradient || "";
      }
      setText("navUserName", currentUser.name);
      setText("navUserHandle", `${currentUser.handle} · ${currentUser.role}`);
      setText("dropdownUserName", `${currentUser.name} (${currentUser.role})`);
      setText("dropdownUserEmail", currentUser.email);

      const isCreator = currentUser.role === "influencer" || currentUser.role === "admin";
      if (creatorTabBtn) {
        creatorTabBtn.style.display = isCreator ? "inline-flex" : "none";
      }
    } else {
      if (authNavActions) authNavActions.style.display = "flex";
      if (userMenuWrapper) userMenuWrapper.style.display = "none";
      if (guestBanner) guestBanner.style.display = "flex";
      if (creatorTabBtn) creatorTabBtn.style.display = "none";
    }
  }

  function requireSignedIn(actionLabel = "save items") {
    if (currentUser) return true;
    showToast(`🔒 Please sign in to ${actionLabel}. Redirecting to login...`);
    setTimeout(() => {
      window.location.href = "login.html";
    }, 900);
    return false;
  }

  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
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

  function formatINR(num) {
    return Number(num || 0).toLocaleString("en-IN");
  }

  function computeWardrobeValue(items) {
    return (items || []).reduce((sum, i) => sum + (Number(i.price) || 0), 0);
  }

  // ==========================================
  // 2. RENDER: CATEGORIES MEGA-MENU & SHOP DROP
  // ==========================================
  function toggleMegaMenu(forceState) {
    const menu = document.getElementById("categoriesMegaMenu");
    const btn = document.getElementById("categoriesMenuBtn");
    if (!menu || !btn) return;
    const shouldOpen =
      typeof forceState === "boolean" ? forceState : menu.style.display !== "grid";
    menu.style.display = shouldOpen ? "grid" : "none";
    btn.classList.toggle("open", shouldOpen);
    btn.setAttribute("aria-expanded", String(shouldOpen));
  }

  function renderCategoriesMegaMenu() {
    const rail = document.getElementById("megaDeptRail");
    const panel = document.getElementById("megaSubcatsPanel");
    if (!rail || !panel || !DEPARTMENTS.length) return;

    const activeDept = DEPARTMENTS.find((d) => d.id === activeMegaDeptId) || DEPARTMENTS[0];

    rail.innerHTML =
      DEPARTMENTS.map(
        (dept) => `
      <button type="button" class="mega-dept-item ${dept.id === activeDept.id ? "active" : ""}" data-mega-dept="${esc(dept.id)}">
        <span>${esc(dept.label)}</span>
        <span class="mega-dept-arrow">›</span>
      </button>
    `
      ).join("") +
      `<div class="mega-dept-divider"></div>
       <button type="button" class="mega-dept-item" data-mega-all="true">
         <span>All Departments</span>
         <span class="mega-dept-arrow">→</span>
       </button>`;

    panel.innerHTML = `
      <div class="mega-panel-header">
        <div>
          <h3>${esc(activeDept.label)}</h3>
          <span>${esc(activeDept.subtitle)}</span>
        </div>
        <button type="button" class="link-action-btn" onclick="openShopDepartment('${esc(activeDept.id)}')">
          View All ${esc(activeDept.shortLabel)} →
        </button>
      </div>
      <div class="mega-subcats-columns">
        ${(activeDept.groups || [])
          .map(
            (group) => `
          <div class="mega-group-col">
            <h4 onclick="openShopDepartment('${esc(activeDept.id)}', '${esc(group.title)}')">${esc(group.title)}</h4>
            <div class="mega-subcat-links">
              ${(group.items || [])
                .map(
                  (subItem) => `
                <button type="button" class="mega-subcat-link" onclick="openShopDepartment('${esc(activeDept.id)}', '${esc(group.title)}', '${esc(subItem)}')">
                  ${esc(subItem)}
                </button>
              `
                )
                .join("")}
            </div>
          </div>
        `
          )
          .join("")}
      </div>
    `;

    rail.querySelectorAll("[data-mega-dept]").forEach((btn) => {
      btn.addEventListener("mouseenter", () => {
        const nextDept = btn.dataset.megaDept;
        clearTimeout(megaDeptHoverTimer);
        megaDeptHoverTimer = setTimeout(() => {
          if (activeMegaDeptId !== nextDept) {
            activeMegaDeptId = nextDept;
            renderCategoriesMegaMenu();
          }
        }, 90);
      });
      btn.addEventListener("mouseleave", () => {
        clearTimeout(megaDeptHoverTimer);
      });
      btn.addEventListener("click", () => {
        clearTimeout(megaDeptHoverTimer);
        openShopDepartment(btn.dataset.megaDept);
      });
    });

    rail.querySelector("[data-mega-all]")?.addEventListener("click", () => {
      openShopDepartment("all");
    });
  }

  function renderDepartmentDropStrip() {
    const container = document.getElementById("departmentCardsStrip");
    if (!container) return;

    const dropCards = [
      {
        title: "WOMEN'S FASHION",
        sub: "Blazers, Dresses & Co-ords",
        tag: "Women",
        thumb: "assets/look-modern-classy-2.jpg",
        dept: "women",
        cat: "",
        type: ""
      },
      {
        title: "MEN'S FASHION",
        sub: "Tees, Polos & Korean Fits",
        tag: "Men",
        thumb: "assets/men-polo-navy.jpg",
        dept: "men",
        cat: "",
        type: ""
      },
      {
        title: "KID'S WEAR",
        sub: "Hoodies, Dresses & Co-ords",
        tag: "Kids",
        thumb: "assets/kids-girl-coord.jpg",
        dept: "kids",
        cat: "",
        type: ""
      },
      {
        title: "MEN'S TEES & POLOS",
        sub: "Trendy Fits · Under ₹1,199",
        tag: "Trending",
        thumb: "assets/men-oversized-graphic-tee.jpg",
        dept: "men",
        cat: "Tops",
        type: ""
      },
      {
        title: "WOMEN'S ETHNIC & CHIC",
        sub: "Chanderi Kurtis & Dresses",
        tag: "Curated",
        thumb: "assets/women-kurti-2.jpg",
        dept: "women",
        cat: "Indian & Indo-Fusion",
        type: ""
      },
      {
        title: "KIDS STREET & FESTIVE",
        sub: "Pocket-Friendly Kids Fits",
        tag: "New Drop",
        thumb: "assets/kids-boy-hoodie.jpg",
        dept: "kids",
        cat: "Boys Clothing",
        type: ""
      }
    ];

    container.innerHTML = dropCards
      .map(
        (card) => `
      <article class="dept-drop-card" onclick="openShopDepartment('${esc(card.dept)}', '${esc(card.cat)}', '${esc(card.type)}')">
        <div class="dept-drop-media">
          <img src="${esc(card.thumb)}" alt="${esc(card.title)}" loading="lazy">
          <span class="dept-drop-tag">${esc(card.tag)}</span>
        </div>
        <div class="dept-drop-body">
          <div class="dept-drop-title">${esc(card.title)}</div>
          <div class="dept-drop-sub">${esc(card.sub)}</div>
        </div>
      </article>
    `
      )
      .join("");
  }

  // ==========================================
  // 2B. RENDER: DISCOVER STYLE CARDS & INFLUENCERS
  // ==========================================
  function renderStyleCardsStrip() {
    const container = document.getElementById("styleCardsStrip");
    if (!container) return;

    const sections = STYLE_SECTIONS.filter((s) => s.id !== "all");
    container.innerHTML = sections
      .map((sec) => {
        const count = CREATOR_LOOKS.filter(
          (l) => l.tags.includes(sec.id) || l.aesthetic === sec.id
        ).length;
        const thumb = SECTION_THUMBS[sec.id] || "assets/look1.jpg";
        const isActive = activeFilter === sec.id ? "active" : "";
        return `
          <div class="style-section-card ${isActive}" data-section-id="${sec.id}">
            <img src="${thumb}" alt="${sec.label}" loading="lazy">
            <div class="style-section-overlay">
              <span class="style-eyebrow">${sec.eyebrow}</span>
              <h3 class="style-card-title">${sec.label}</h3>
              <span class="style-card-count">${count} Curated Look${count === 1 ? "" : "s"} →</span>
            </div>
          </div>
        `;
      })
      .join("");

    container.querySelectorAll(".style-section-card").forEach((card) => {
      card.addEventListener("click", () => {
        applyStyleFilter(card.dataset.sectionId);
        document.getElementById("looksGridSection")?.scrollIntoView({ behavior: "smooth" });
      });
    });
  }

  function renderFeaturedInfluencers() {
    const container = document.getElementById("featuredInfluencersGrid");
    if (!container) return;
    const featured = INFLUENCERS.slice(0, 4);
    container.innerHTML = featured.map((inf) => buildInfluencerCardHTML(inf)).join("");
  }

  function buildInfluencerCardHTML(inf) {
    const totalVal = inf.wardrobeValue ?? computeWardrobeValue(inf.wardrobeItems);
    const itemCount = inf.wardrobeCount ?? (inf.wardrobeItems || []).length;
    return `
      <article class="influencer-card" onclick="openInfluencerWardrobe('${esc(inf.id)}')">
        <div class="inf-card-banner">
          <img src="${esc(inf.coverLook)}" alt="${esc(inf.name)}" loading="lazy">
          <span class="inf-specialty-badge">${esc(inf.specialty)}</span>
        </div>
        <div class="inf-card-body">
          <div class="inf-identity-row">
            <div class="inf-avatar-lg" style="background: ${esc(inf.avatarGradient)};">${esc(inf.avatar)}</div>
            <div>
              <div class="inf-name-line">
                <span>${esc(inf.name)}</span>
                ${inf.verified ? '<span class="verified-tick" title="Verified Style Creator">✓</span>' : ""}
              </div>
              <div class="inf-handle-sub">${esc(inf.handle)} · ${esc(inf.city)}</div>
            </div>
          </div>
          <p class="inf-bio-text">${esc(inf.bio)}</p>
          <div class="inf-stats-row">
            <div class="inf-stat">
              <strong>${itemCount}</strong>
              <span>Bought</span>
            </div>
            <div class="inf-stat">
              <strong>₹${formatINR(totalVal)}</strong>
              <span>Closet Value</span>
            </div>
            <div class="inf-stat">
              <strong>${inf.followers}</strong>
              <span>Followers</span>
            </div>
          </div>
          <div class="inf-card-footer">
            <button type="button" class="btn-open-wardrobe">Inspect Wardrobe →</button>
          </div>
        </div>
      </article>
    `;
  }

  // ==========================================
  // 3. RENDER: LOOKS GRID & CARDS
  // ==========================================
  function renderLooksGrid() {
    const container = document.getElementById("looksGrid");
    const countBadge = document.getElementById("resultsCount");
    const titleEl = document.getElementById("looksSectionTitle");
    const subEl = document.getElementById("looksSectionSub");
    if (!container) return;

    const currentSection = STYLE_SECTIONS.find((s) => s.id === activeFilter);
    if (titleEl && currentSection) {
      titleEl.textContent =
        currentSection.id === "all" ? "All Curated Looks" : `${currentSection.label} Edit`;
    }
    if (subEl && currentSection) {
      subEl.textContent = currentSection.description;
    }

    const filtered = CREATOR_LOOKS.filter((look) => {
      if (searchQuery.trim() !== "") {
        const q = searchQuery.toLowerCase();
        const inTitle = look.title.toLowerCase().includes(q);
        const inCreator =
          look.creator.toLowerCase().includes(q) || look.creatorName.toLowerCase().includes(q);
        const inAesthetic = look.aestheticLabel.toLowerCase().includes(q);
        const inItems = look.items.some(
          (i) =>
            i.name.toLowerCase().includes(q) ||
            i.brand.toLowerCase().includes(q) ||
            i.retailer.toLowerCase().includes(q)
        );
        if (!inTitle && !inCreator && !inAesthetic && !inItems) return false;
      }

      if (activeFilter !== "all") {
        if (look.aesthetic !== activeFilter && !look.tags.includes(activeFilter)) return false;
      }

      if (activeRetailer) {
        const hasRetailer = look.items.some((i) => i.retailer.toLowerCase().includes(activeRetailer));
        if (!hasRetailer) return false;
      }

      return true;
    });

    if (countBadge) {
      countBadge.textContent = `${filtered.length} Look${filtered.length === 1 ? "" : "s"}`;
    }

    if (filtered.length === 0) {
      container.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 60px 20px; color: var(--text-muted);">
          <p style="font-size: 2rem; margin-bottom: 10px;">🔍</p>
          <h3 style="color: var(--ink); margin-bottom: 8px;">No matching outfits found</h3>
          <p>Try searching for "blazer", "tweed", "Modern Classy", or clear active filters.</p>
          <button class="hero-cta-btn" onclick="resetFilters()" style="margin-top: 16px;">Reset All Filters</button>
        </div>
      `;
      return;
    }

    container.innerHTML = filtered.map((look) => buildLookCardHTML(look)).join("");
  }

  function buildLookCardHTML(look) {
    return `
      <article class="look-card" data-look-id="${look.id}">
        <div class="look-image-wrapper">
          <img src="${look.image}" alt="${look.title}" class="look-image" loading="lazy">

          ${look.items
            .map(
              (item) => `
            <div class="hotspot-pin" style="top: ${item.pinTop}; left: ${item.pinLeft};" onclick="openShopModalWithItem('${look.id}', '${item.id}')" title="Tap to shop ${item.name}">
              <div class="hotspot-pulse"></div>
              <div class="hotspot-dot"></div>
              <div class="hotspot-tooltip">
                <span class="preview-retailer-badge ${item.retailerClass}">${item.retailer}</span>
                <span>${item.name} • <strong>₹${formatINR(item.price)}</strong></span>
              </div>
            </div>
          `
            )
            .join("")}

          <div class="look-card-overlay">
            <button type="button" class="creator-pill" onclick="openInfluencerWardrobe('${look.influencerId}')" title="Open ${look.creatorName}'s wardrobe">
              ${look.creator} ↗
            </button>
            <div class="overlay-actions-right">
              <span class="look-tag-pill">${look.aestheticLabel}</span>
              <button class="btn-like-look ${look.isLiked ? "liked" : ""}" onclick="toggleLikeLook('${look.id}')" title="Like look">
                <span>${look.isLiked ? "❤️" : "🤍"}</span>
                <span>${look.likes}</span>
              </button>
            </div>
          </div>

          <div class="tagged-count-badge">
            <span>📍 Tap pins to shop (${look.items.length} pieces)</span>
          </div>
        </div>

        <div class="look-card-body">
          <div class="look-meta-header">
            <div>
              <h3 class="look-title">${look.title}</h3>
              <span class="look-location">📍 ${look.location}</span>
            </div>
            <div class="look-total-price">
              <span class="price-sub">Full Look</span>
              <span class="price-amount">₹${formatINR(look.totalPrice)}</span>
            </div>
          </div>

          <div class="tagged-items-preview">
            ${look.items
              .map(
                (item) => `
              <div class="preview-item-row">
                <span class="preview-item-name" title="${item.name}">
                  <span class="preview-retailer-badge ${item.retailerClass}">${item.retailer}</span>
                  ${item.name}
                </span>
                <span class="preview-item-price">₹${formatINR(item.price)}</span>
              </div>
            `
              )
              .join("")}
          </div>

          <div class="look-card-actions">
            <button class="btn-shop-look" onclick="openShopModal('${look.id}')">⚡ Shop the Look</button>
            <button class="btn-copy-look" onclick="copyLookToWardrobe('${look.id}')">🎒 Save Fit</button>
          </div>
        </div>
      </article>
    `;
  }

  // ==========================================
  // 4. RENDER: STYLE SECTIONS DIRECTORY
  // ==========================================
  function renderStyleSectionsDirectory() {
    const container = document.getElementById("styleSectionsDirectory");
    if (!container) return;

    const sections = STYLE_SECTIONS.filter((s) => s.id !== "all");
    container.innerHTML = sections
      .map((sec) => {
        const looks = CREATOR_LOOKS.filter(
          (l) => l.aesthetic === sec.id || l.tags.includes(sec.id)
        );
        if (!looks.length) return "";
        return `
          <div class="style-directory-block" id="section-block-${sec.id}">
            <div class="style-directory-head">
              <div>
                <span class="style-eyebrow">${sec.eyebrow}</span>
                <h2>${sec.label}</h2>
                <p>${sec.description}</p>
              </div>
              <button class="btn-secondary-sm" onclick="jumpToStyleSection('${sec.id}')">Filter in Discover →</button>
            </div>
            <div class="looks-grid">
              ${looks.map((l) => buildLookCardHTML(l)).join("")}
            </div>
          </div>
        `;
      })
      .join("");
  }

  // ==========================================
  // 5. RENDER: INFLUENCERS DIRECTORY & DETAIL
  // ==========================================
  function renderInfluencersDirectory() {
    const container = document.getElementById("influencersDirectoryGrid");
    if (!container) return;

    const list =
      activeInfFilter === "all"
        ? INFLUENCERS
        : INFLUENCERS.filter(
            (inf) =>
              inf.aestheticTag === activeInfFilter ||
              inf.styleTags.some((t) =>
                t.toLowerCase().includes(activeInfFilter.replace("-", " "))
              )
          );

    container.innerHTML = list.map((inf) => buildInfluencerCardHTML(inf)).join("");
  }

  window.openInfluencerWardrobe = async function (influencerId) {
    if (activeTab !== "influencer-detail") {
      previousTab = activeTab;
    }
    currentInfluencerId = influencerId;
    activeClosetCategory = "all";

    try {
      const data = await window.TrendoraAuth.apiRequest(`/api/influencers/${influencerId}`);
      const idx = INFLUENCERS.findIndex((i) => i.id === influencerId);
      if (idx >= 0) {
        INFLUENCERS[idx] = data.influencer;
      } else {
        INFLUENCERS.push(data.influencer);
      }
      renderInfluencerDetail(data.influencer, data.looks);
      switchTab("influencer-detail");
    } catch (err) {
      showToast(`Unable to load influencer wardrobe: ${err.message}`);
    }
  };

  function renderInfluencerDetail(inf, infLooksOverride) {
    const container = document.getElementById("influencerDetailContent");
    if (!container) return;

    const isFollowing = (userData.followedInfluencers || []).includes(inf.id);
    const totalVal = computeWardrobeValue(inf.wardrobeItems);
    const infLooks =
      infLooksOverride || CREATOR_LOOKS.filter((l) => l.influencerId === inf.id);

    const categories = ["all", ...new Set((inf.wardrobeItems || []).map((i) => i.category))];
    const visibleItems =
      activeClosetCategory === "all"
        ? inf.wardrobeItems || []
        : (inf.wardrobeItems || []).filter((i) => i.category === activeClosetCategory);

    container.innerHTML = `
      <div class="inf-detail-hero">
        <div class="inf-detail-cover">
          <img src="${inf.coverLook}" alt="${inf.name}">
        </div>
        <div>
          <div class="inf-detail-top-row">
            <div>
              <h1 class="inf-detail-name">
                <span>${esc(inf.name)}</span>
                ${inf.verified ? '<span class="verified-tick">✓</span>' : ""}
              </h1>
              <div class="inf-detail-handle">${esc(inf.handle)} · ${esc(inf.city)} · ${esc(inf.specialty)}</div>
            </div>
            <div class="inf-detail-actions">
              <button class="btn-follow-inf ${isFollowing ? "following" : ""}" id="followInfBtn" onclick="toggleFollowInfluencer('${esc(inf.id)}')">
                ${isFollowing ? "✓ Following" : "+ Follow Creator"}
              </button>
              <button class="btn-primary-sm" onclick="cloneInfluencerWardrobe('${esc(inf.id)}')">
                🎒 Save Entire Wardrobe
              </button>
            </div>
          </div>

          <p class="inf-detail-bio">${esc(inf.bio)}</p>

          <div class="inf-detail-tags">
            ${(inf.styleTags || []).map((t) => `<span class="inf-tag-chip">${esc(t)}</span>`).join("")}
          </div>

          <div class="inf-detail-kpis">
            <div class="inf-kpi">
              <strong>${(inf.wardrobeItems || []).length}</strong>
              <span>Items Bought &amp; Owned</span>
            </div>
            <div class="inf-kpi">
              <strong>₹${formatINR(totalVal)}</strong>
              <span>Total Wardrobe Value</span>
            </div>
            <div class="inf-kpi">
              <strong>${inf.followers}</strong>
              <span>Followers</span>
            </div>
            <div class="inf-kpi">
              <strong>${inf.copies}</strong>
              <span>Wardrobe Clones</span>
            </div>
          </div>
        </div>
      </div>

      <div class="section-header">
        <div>
          <h2 class="section-title">What ${esc(inf.name.split(" ")[0])} Has Bought &amp; Owns</h2>
          <p class="section-sub">Verified purchases, personal fit notes, and direct links to buy the exact same pieces.</p>
        </div>
        <span class="results-badge">${visibleItems.length} Piece${visibleItems.length === 1 ? "" : "s"}</span>
      </div>

      <div class="inf-closet-tabs">
        ${categories
          .map(
            (cat) => `
          <button class="inf-filter-pill ${activeClosetCategory === cat ? "active" : ""}" onclick="setInfluencerClosetCategory('${esc(cat)}')">
            ${cat === "all" ? "All Wardrobe Pieces" : esc(cat)}
          </button>
        `
          )
          .join("")}
      </div>

      <div class="inf-closet-grid">
        ${
          visibleItems.length === 0
            ? `<div style="grid-column: 1 / -1; text-align:center; padding:32px; color:var(--text-muted);">No items published in this wardrobe yet.</div>`
            : visibleItems
                .map(
                  (item) => {
                    const disc =
                      item.oldPrice > item.price
                        ? Math.round(((item.oldPrice - item.price) / item.oldPrice) * 100)
                        : 0;
                    return `
          <article class="bought-item-card">
            <div class="bought-item-media" onclick="openRedirectForInfluencerItem('${esc(inf.id)}', '${esc(item.id)}')" style="cursor: pointer;">
              <img src="${esc(item.thumb)}" alt="${esc(item.name)}" loading="lazy">
            </div>
            <div class="catalog-retailer-label">${esc(item.retailer)} · ${esc(item.brand)}</div>
            <h3 class="bought-item-title">${esc(item.name)}</h3>
            <p class="creator-item-note">“${esc(item.creatorNote)}”</p>
            <div class="catalog-price-row">
              ${item.oldPrice > item.price ? `<span class="catalog-price-old">₹${formatINR(item.oldPrice)}</span>` : ""}
              <span class="catalog-price-now">₹${formatINR(item.price)}</span>
              ${disc > 0 ? `<span class="catalog-discount-off">${disc}% off</span>` : ""}
            </div>
            <div class="catalog-meta-row">
              <span>${esc(item.sizeNote)}</span>
              <a href="${esc(item.retailerUrl)}" target="_blank" rel="noopener noreferrer" class="catalog-shop-text-link">${esc(getRetailerDomain(item.retailerUrl))} ↗</a>
            </div>
            <button type="button" class="btn-copy-trendlink" onclick="copyTrendlink('${esc(item.id)}', '${esc(item.name)}')">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
              <span>Copy Trendlink</span>
            </button>
            <div class="bought-actions-row">
              <button class="btn-save-piece" onclick="saveInfluencerItemToWardrobe('${esc(inf.id)}', '${esc(item.id)}')">🎒 Save Piece</button>
              <button class="btn-buy-piece" onclick="openRedirectForInfluencerItem('${esc(inf.id)}', '${esc(item.id)}')">Shop Now →</button>
            </div>
          </article>
        `;
                  }
                )
                .join("")
        }
      </div>

      ${
        infLooks.length
          ? `
        <div class="section-header" style="margin-top: 16px;">
          <div>
            <h2 class="section-title">Styled Outfits by ${inf.name}</h2>
            <p class="section-sub">Complete looks featuring pieces from this wardrobe.</p>
          </div>
        </div>
        <div class="looks-grid">
          ${infLooks.map((l) => buildLookCardHTML(l)).join("")}
        </div>
      `
          : ""
      }
    `;
  }

  window.setInfluencerClosetCategory = function (cat) {
    activeClosetCategory = cat;
    const inf = INFLUENCERS.find((i) => i.id === currentInfluencerId);
    if (inf) renderInfluencerDetail(inf);
  };

  window.toggleFollowInfluencer = async function (influencerId) {
    if (!requireSignedIn("follow creators")) return;
    try {
      const res = await window.TrendoraAuth.apiRequest(
        `/api/wardrobe/follow/${influencerId}`,
        { method: "POST" }
      );
      userData = res.wardrobe;
      showToast(
        res.following ? "✓ Following creator! Added to your Wardrobe hub." : "Unfollowed creator."
      );
      const inf = INFLUENCERS.find((i) => i.id === influencerId);
      if (inf) renderInfluencerDetail(inf);
      renderMyWardrobe();
    } catch (err) {
      showToast(err.message);
    }
  };

  window.saveInfluencerItemToWardrobe = async function (influencerId, itemId) {
    if (!requireSignedIn("save pieces to your wardrobe")) return;
    const inf = INFLUENCERS.find((i) => i.id === influencerId);
    const item = inf?.wardrobeItems.find((w) => w.id === itemId);
    if (!item) return;

    try {
      const res = await window.TrendoraAuth.apiRequest("/api/wardrobe/saved", {
        method: "POST",
        body: JSON.stringify({
          itemKey: item.id,
          name: item.name,
          brand: item.brand,
          price: item.price,
          retailer: item.retailer,
          retailerClass: item.retailerClass,
          retailerUrl: item.retailerUrl,
          sourceLook: `${inf.name}'s Wardrobe`
        })
      });
      userData = res.wardrobe;
      renderMyWardrobe();
      showToast(
        res.added
          ? `🎒 Saved "${item.name}" to your wardrobe!`
          : "This piece is already in your wardrobe."
      );
    } catch (err) {
      showToast(err.message);
    }
  };

  window.cloneInfluencerWardrobe = async function (influencerId) {
    if (!requireSignedIn("clone an influencer's wardrobe")) return;
    const inf = INFLUENCERS.find((i) => i.id === influencerId);
    if (!inf) return;

    try {
      const res = await window.TrendoraAuth.apiRequest(
        `/api/wardrobe/clone/${influencerId}`,
        { method: "POST" }
      );
      userData = res.wardrobe;
      inf.copies = res.copies;
      renderInfluencerDetail(inf);
      renderInfluencersDirectory();
      renderFeaturedInfluencers();
      renderMyWardrobe();
      showToast(
        res.added > 0
          ? `✨ Saved ${res.added} pieces from ${inf.name}'s wardrobe!`
          : `All pieces from ${inf.name}'s wardrobe are already saved.`
      );
    } catch (err) {
      showToast(err.message);
    }
  };

  window.openRedirectForInfluencerItem = function (influencerId, itemId) {
    const inf = INFLUENCERS.find((i) => i.id === influencerId);
    const item = inf?.wardrobeItems.find((w) => w.id === itemId);
    if (!item) return;
    openRedirectModal(item.retailer, item.name, item.price, item.retailerUrl);
  };

  // ==========================================
  // 6. RENDER: MY WARDROBE & CREATOR STUDIO
  // ==========================================
  function renderMyWardrobe() {
    const saved = userData?.savedItems || [];
    const collections = userData?.customWardrobes || [];
    const followedIds = userData?.followedInfluencers || [];

    if (currentUser) {
      const profAv = document.getElementById("myProfileAvatar");
      if (profAv) {
        profAv.textContent = currentUser.avatar;
        profAv.style.background = currentUser.avatarGradient || "";
      }
      setText("myProfileName", currentUser.name);
      setText(
        "myProfileRole",
        `${currentUser.role.toUpperCase()} · ${currentUser.city}`
      );
      setText("myProfileBio", currentUser.bio);
    } else {
      setText("myProfileName", "Guest Wardrobe");
      setText("myProfileRole", "Sign in required to save");
      setText(
        "myProfileBio",
        "Sign in or register to persist saved items, custom collections, and followed influencers."
      );
    }

    const totalVal = computeWardrobeValue(saved);
    setText("myWardrobeCount", saved.length);
    setText("mySavedCount", saved.length);
    setText("savedItemsBadge", saved.length);
    setText("myCollectionsCount", collections.length);
    setText("collectionsBadge", collections.length);
    setText("myFollowingCount", followedIds.length);
    setText("followingBadge", followedIds.length);
    setText("myWardrobeValue", formatINR(totalVal));

    const privacyBadge = document.getElementById("wardrobePrivacyBadge");
    if (privacyBadge) {
      const pub = userData.isPublic !== false;
      privacyBadge.textContent = pub ? "🌐 Public" : "🔒 Private";
      privacyBadge.style.color = pub ? "#0b0b0b" : "#b45309";
    }

    // Saved Items
    const savedGrid = document.getElementById("savedItemsGrid");
    if (savedGrid) {
      if (!saved.length) {
        savedGrid.innerHTML = `
          <div style="grid-column: 1 / -1; text-align: center; padding: 48px 20px; color: var(--text-muted);">
            <p style="font-size: 2rem; margin-bottom: 8px;">🎒</p>
            <p>No saved pieces yet. Explore influencer closets or looks to build your archive.</p>
            <button class="btn-primary-sm" onclick="switchTab('influencers')" style="margin-top: 12px;">Explore Influencer Wardrobes</button>
          </div>
        `;
      } else {
        savedGrid.innerHTML = saved
          .map(
            (item, idx) => `
          <div class="saved-item-card">
            <div class="saved-item-top">
              <span class="preview-retailer-badge ${esc(item.retailerClass)}">${esc(item.retailer)}</span>
              <button class="btn-remove-item" onclick="removeSavedItem('${esc(item.id)}')" title="Remove">✕</button>
            </div>
            <h4 class="saved-item-title">${esc(item.name)}</h4>
            <div class="saved-item-meta">
              <span>${esc(item.sourceLook || item.brand)}</span>
              <strong style="color: var(--ink);">₹${formatINR(item.price)}</strong>
            </div>
            <button class="btn-shop-item-direct" style="width: 100%; margin-top: auto;" onclick="openRedirectForSavedIndex(${idx})">
              Shop on ${esc(item.retailer)} →
            </button>
          </div>
        `
          )
          .join("");
      }
    }

    // Collections
    const colGrid = document.getElementById("myCollectionsGrid");
    if (colGrid) {
      if (!collections.length) {
        colGrid.innerHTML = `
          <div style="grid-column: 1 / -1; text-align: center; padding: 44px 20px; color: var(--text-muted);">
            <p>You haven't created a custom collection yet.</p>
            <button class="btn-primary-sm" onclick="openCreateWardrobeModal()" style="margin-top: 12px;">+ Create Collection</button>
          </div>
        `;
      } else {
        colGrid.innerHTML = collections
          .map(
            (c) => `
          <div class="wardrobe-card">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span class="badge-role">${c.isPublic ? "🌐 Public" : "🔒 Private"}</span>
              <button class="btn-remove-item" onclick="deleteCollection('${esc(c.id)}')" title="Delete collection">✕</button>
            </div>
            <h3 class="wardrobe-title">${esc(c.title)}</h3>
            <p class="wardrobe-desc">${esc(c.desc)}</p>
            <div class="wardrobe-stack-preview">
              ${(c.thumbs || [
                "assets/look-modern-classy-1.jpg",
                "assets/look-old-fashion-1.jpg",
                "assets/look4.jpg"
              ])
                .map(
                  (t) =>
                    `<div class="stack-item-thumb"><img src="${t}" alt="Collection piece"></div>`
                )
                .join("")}
            </div>
          </div>
        `
          )
          .join("");
      }
    }

    // Followed Influencers
    const folGrid = document.getElementById("myFollowingGrid");
    if (folGrid) {
      const followed = INFLUENCERS.filter((inf) => followedIds.includes(inf.id));
      if (!followed.length) {
        folGrid.innerHTML = `
          <div style="grid-column: 1 / -1; text-align: center; padding: 44px 20px; color: var(--text-muted);">
            <p>You aren't following any influencers yet.</p>
            <button class="btn-primary-sm" onclick="switchTab('influencers')" style="margin-top: 12px;">Discover Creators</button>
          </div>
        `;
      } else {
        folGrid.innerHTML = followed.map((inf) => buildInfluencerCardHTML(inf)).join("");
      }
    }

    // Creator Studio (Only for authenticated influencers/admins)
    const infProf = userData?.influencerProfile;
    const csItems = infProf?.items || [];
    setText("creatorStudioCount", csItems.length);
    const csGrid = document.getElementById("creatorPublishedGrid");
    if (csGrid) {
      if (!csItems.length) {
        csGrid.innerHTML = `<div style="grid-column:1/-1; color:var(--text-muted); padding:16px 0;">No items published yet. Use the form above to add pieces you bought!</div>`;
      } else {
        csGrid.innerHTML = csItems
          .map(
            (item) => `
          <div class="saved-item-card">
            <div class="saved-item-top">
              <span class="preview-retailer-badge ${esc(item.retailerClass)}">${esc(item.retailer)}</span>
              <button class="btn-remove-item" onclick="deleteCreatorItem('${esc(item.id)}')" title="Remove from my wardrobe">✕</button>
            </div>
            <span class="bought-item-cat">${esc(item.category)}</span>
            <h4 class="saved-item-title">${esc(item.name)}</h4>
            <div class="saved-item-meta">
              <span>${esc(item.brand)} · ${esc(item.sizeNote)}</span>
              <strong style="color: var(--ink);">₹${formatINR(item.price)}</strong>
            </div>
          </div>
        `
          )
          .join("");
      }
    }
  }

  window.openRedirectForSavedIndex = function (idx) {
    const item = userData.savedItems[idx];
    if (!item) return;
    openRedirectModal(
      item.retailer,
      item.name,
      item.price,
      item.retailerUrl || "https://www.myntra.com"
    );
  };

  window.removeSavedItem = async function (itemKey) {
    if (!requireSignedIn("edit your wardrobe")) return;
    try {
      const res = await window.TrendoraAuth.apiRequest(`/api/wardrobe/saved/${itemKey}`, {
        method: "DELETE"
      });
      userData = res.wardrobe;
      renderMyWardrobe();
      showToast("Removed item from your wardrobe.");
    } catch (err) {
      showToast(err.message);
    }
  };

  window.deleteCollection = async function (colId) {
    if (!requireSignedIn("delete collections")) return;
    try {
      const res = await window.TrendoraAuth.apiRequest(`/api/wardrobe/collections/${colId}`, {
        method: "DELETE"
      });
      userData = res.wardrobe;
      renderMyWardrobe();
      showToast("Collection deleted.");
    } catch (err) {
      showToast(err.message);
    }
  };

  window.deleteCreatorItem = async function (itemId) {
    if (!requireSignedIn("manage creator items")) return;
    try {
      await window.TrendoraAuth.apiRequest(`/api/influencers/me/items/${itemId}`, {
        method: "DELETE"
      });
      await hydrateAllData();
      showToast("Removed item from your influencer wardrobe.");
    } catch (err) {
      showToast(err.message);
    }
  };

  window.openCreateWardrobeModal = function () {
    if (!requireSignedIn("create a collection")) return;
    const modal = document.getElementById("createWardrobeModalOverlay");
    if (modal) modal.style.display = "flex";
  };

  // ==========================================
  // 7. MODALS & SHOPPING FLOW
  // ==========================================
  window.openShopModal = function (lookId) {
    const look = CREATOR_LOOKS.find((l) => l.id === lookId);
    if (!look) return;
    currentOpenLook = look;

    document.getElementById("modalLookImg").src = look.image;
    document.getElementById("modalCreatorHandleBtn").textContent = `${look.creator} (Open Closet →)`;
    document.getElementById("modalAestheticTag").textContent = look.aestheticLabel;
    document.getElementById("modalLookTitle").textContent = look.title;
    document.getElementById(
      "modalLookDesc"
    ).textContent = `Styled by ${look.creatorName} (${look.location}). Buy any piece directly from the official store:`;

    const itemsList = document.getElementById("modalItemsList");
    itemsList.innerHTML = look.items
      .map(
        (item) => `
      <div class="modal-item-row" id="modal-row-${item.id}">
        <div>
          <span class="item-category-tag">${item.category} · ${item.type}</span>
          <div class="modal-item-name">${item.name}</div>
          <div class="modal-item-retailer">
            <span class="preview-retailer-badge ${item.retailerClass}">${item.retailer}</span>
            <span>${item.brand}</span>
          </div>
        </div>
        <div class="modal-item-pricing">
          <span class="modal-price-tag">₹${formatINR(item.price)}</span>
          <span class="modal-old-price">₹${formatINR(item.oldPrice)} (${item.discount})</span>
          <button class="btn-shop-item-direct" onclick="openRedirectForLookItem('${look.id}', '${item.id}')">Shop Now →</button>
        </div>
      </div>
    `
      )
      .join("");

    document.getElementById("shopModalOverlay").style.display = "flex";
  };

  window.openRedirectForLookItem = function (lookId, itemId) {
    const look = CREATOR_LOOKS.find((l) => l.id === lookId);
    const item = look?.items.find((i) => i.id === itemId);
    if (!item) return;
    openRedirectModal(item.retailer, item.name, item.price, item.retailerUrl);
  };

  window.openShopModalWithItem = function (lookId, itemId) {
    openShopModal(lookId);
    setTimeout(() => {
      const el = document.getElementById(`modal-row-${itemId}`);
      if (el) {
        el.style.border = "2px solid var(--accent-coral)";
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 150);
  };

  window.closeShopModal = function () {
    document.getElementById("shopModalOverlay").style.display = "none";
    currentOpenLook = null;
  };

  window.openRedirectModal = function (retailer, itemName, price, url) {
    pendingRedirectItem = { retailer, itemName, price, url };
    setText("redirectRetailerName", retailer);
    setText("redirectBtnRetailer", retailer);
    setText("redirectItemName", itemName);
    setText("redirectItemPrice", `₹${formatINR(price)}`);
    document.getElementById("redirectModalOverlay").style.display = "flex";
  };

  window.closeRedirectModal = function () {
    document.getElementById("redirectModalOverlay").style.display = "none";
    pendingRedirectItem = null;
  };

  window.toggleLikeLook = async function (lookId) {
    if (!requireSignedIn("like outfits")) return;
    try {
      const res = await window.TrendoraAuth.apiRequest(`/api/looks/${lookId}/like`, {
        method: "POST"
      });
      const look = CREATOR_LOOKS.find((l) => l.id === lookId);
      if (look) {
        look.isLiked = res.isLiked;
        look.likes = res.likes;
      }
      renderLooksGrid();
      renderStyleSectionsDirectory();
      if (res.isLiked && look) showToast(`❤️ Saved "${look.title}" to inspirations!`);
    } catch (err) {
      showToast(err.message);
    }
  };

  window.copyLookToWardrobe = async function (lookId) {
    if (!requireSignedIn("save outfits to your wardrobe")) return;
    const look = CREATOR_LOOKS.find((l) => l.id === lookId);
    if (!look) return;

    try {
      const res = await window.TrendoraAuth.apiRequest("/api/wardrobe/saved/bulk", {
        method: "POST",
        body: JSON.stringify({ items: look.items, sourceLook: look.title })
      });
      userData = res.wardrobe;
      renderMyWardrobe();
      showToast(`🎒 Saved ${look.items.length} pieces from ${look.creator} to your wardrobe!`);
    } catch (err) {
      showToast(err.message);
    }
  };

  // ==========================================
  // 8. SHOP CATALOG (MEN, WOMEN, KIDS, ACCESSORIES)
  // ==========================================
  const PRICE_RANGES = [
    { id: "under-999", label: "Under ₹999", min: 0, max: 999 },
    { id: "1000-1499", label: "₹1,000 – ₹1,499", min: 1000, max: 1499 },
    { id: "1500-1999", label: "₹1,500 – ₹1,999", min: 1500, max: 1999 },
    { id: "2000-plus", label: "₹2,000 & Above", min: 2000, max: Infinity }
  ];

  function matchesPriceRange(price, rangeId) {
    if (!rangeId) return true;
    const found = PRICE_RANGES.find((r) => r.id === rangeId);
    if (!found) return true;
    return price >= found.min && price <= found.max;
  }

  function getFilteredShopItems(overrides = {}) {
    const f = { ...shopFilters, ...overrides };
    const q = searchQuery.trim().toLowerCase();

    const list = (CATALOG_ITEMS || []).filter((item) => {
      if (f.department && f.department !== "all") {
        const matchDept =
          (item.department || "").toLowerCase() === f.department ||
          (item.secondaryDepartment || "").toLowerCase() === f.department;
        if (!matchDept) return false;
      }
      if (f.category) {
        if ((item.categoryGroup || "").toLowerCase() !== f.category.toLowerCase()) return false;
      }
      if (f.productType) {
        if ((item.productType || "").toLowerCase() !== f.productType.toLowerCase()) return false;
      }
      if (f.brand) {
        if ((item.brand || "").toLowerCase() !== f.brand.toLowerCase()) return false;
      }
      if (f.style && f.style !== "all") {
        if ((item.styleSection || "").toLowerCase() !== f.style.toLowerCase()) return false;
      }
      if (f.retailer) {
        if ((item.retailer || "").toLowerCase() !== f.retailer.toLowerCase()) return false;
      }
      if (!matchesPriceRange(Number(item.price) || 0, f.priceRange)) {
        return false;
      }
      if (q) {
        const hay = `${item.name} ${item.brand} ${item.productType} ${item.categoryGroup} ${item.retailer} ${item.influencerHandle || ""} ${item.styleSection}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (f.sort === "price-asc") {
      return [...list].sort((a, b) => a.price - b.price);
    }
    if (f.sort === "price-desc") {
      return [...list].sort((a, b) => b.price - a.price);
    }
    if (f.sort === "discount") {
      return [...list].sort((a, b) => (b.discountPct || 0) - (a.discountPct || 0));
    }
    return list;
  }

  window.openShopDepartment = function (deptId = "all", categoryGroup = "", productType = "") {
    shopFilters.department = deptId || "all";
    shopFilters.category = categoryGroup || "";
    shopFilters.productType = productType || "";
    shopFilters.brand = "";
    shopFilters.priceRange = "";
    shopFilters.retailer = "";
    toggleMegaMenu(false);
    switchTab("shop");
    renderShopCatalog();
  };

  window.setShopFilter = function (key, value) {
    if (key === "department") {
      shopFilters.department = value;
      shopFilters.category = "";
      shopFilters.productType = "";
      shopFilters.brand = "";
    } else if (key === "category") {
      shopFilters.category = shopFilters.category === value ? "" : value;
      shopFilters.productType = "";
    } else if (key === "productType") {
      shopFilters.productType = shopFilters.productType === value ? "" : value;
    } else if (key === "brand") {
      shopFilters.brand = shopFilters.brand === value ? "" : value;
    } else if (key === "priceRange") {
      shopFilters.priceRange = shopFilters.priceRange === value ? "" : value;
    } else if (key === "style") {
      shopFilters.style = shopFilters.style === value ? "all" : value;
    } else if (key === "retailer") {
      shopFilters.retailer = shopFilters.retailer === value ? "" : value;
    }
    syncDeptQuickTabs();
    renderShopCatalog();
  };

  window.clearAllShopFilters = function () {
    shopFilters = {
      department: "all",
      category: "",
      productType: "",
      brand: "",
      priceRange: "",
      style: "all",
      retailer: "",
      sort: shopFilters.sort || "featured"
    };
    syncDeptQuickTabs();
    renderShopCatalog();
  };

  function syncDeptQuickTabs() {
    document.querySelectorAll(".dept-quick-tab").forEach((btn) => {
      const isMatch = activeTab === "shop" && shopFilters.department === btn.dataset.dept;
      btn.classList.toggle("active", isMatch);
    });
  }

  function renderShopCatalog() {
    const grid = document.getElementById("shopCatalogGrid");
    if (!grid) return;

    const activeDeptObj = DEPARTMENTS.find((d) => d.id === shopFilters.department);
    const items = getFilteredShopItems();

    // Header & Breadcrumb
    const crumbs = ["TRENDORA", "Shop Catalog"];
    if (activeDeptObj) crumbs.push(activeDeptObj.label);
    if (shopFilters.category) crumbs.push(shopFilters.category);
    if (shopFilters.productType) crumbs.push(shopFilters.productType);
    setText("shopBreadcrumb", crumbs.join(" / "));

    const titleText =
      shopFilters.productType ||
      shopFilters.category ||
      activeDeptObj?.label ||
      "Shop All Departments";
    setText("shopPageTitle", titleText);
    setText(
      "shopPageSub",
      activeDeptObj
        ? activeDeptObj.description
        : "Browse Women's Fashion, Men's Fashion & Kid's Fashion with instant filters."
    );
    setText("shopResultsCount", `${items.length} Item${items.length === 1 ? "" : "s"}`);

    // Applied Filter Chips
    const appliedBox = document.getElementById("appliedFiltersBox");
    if (appliedBox) {
      const chips = [];
      if (shopFilters.department !== "all" && activeDeptObj) {
        chips.push({ key: "department", resetVal: "all", label: `Department: ${activeDeptObj.label}` });
      }
      if (shopFilters.category) {
        chips.push({ key: "category", resetVal: "", label: `Category: ${shopFilters.category}` });
      }
      if (shopFilters.productType) {
        chips.push({ key: "productType", resetVal: "", label: `Type: ${shopFilters.productType}` });
      }
      if (shopFilters.brand) {
        chips.push({ key: "brand", resetVal: "", label: `Brand: ${shopFilters.brand}` });
      }
      if (shopFilters.priceRange) {
        const pr = PRICE_RANGES.find((r) => r.id === shopFilters.priceRange);
        if (pr) chips.push({ key: "priceRange", resetVal: "", label: `Price: ${pr.label}` });
      }
      if (shopFilters.style && shopFilters.style !== "all") {
        const st = STYLE_SECTIONS.find((s) => s.id === shopFilters.style);
        chips.push({ key: "style", resetVal: "all", label: `Style: ${st ? st.label : shopFilters.style}` });
      }
      if (shopFilters.retailer) {
        chips.push({ key: "retailer", resetVal: "", label: `Retailer: ${shopFilters.retailer}` });
      }

      appliedBox.innerHTML = chips.length
        ? chips
            .map(
              (c) => `
          <button type="button" class="applied-filter-chip" onclick="setShopFilter('${c.key}', '${esc(c.key === "department" ? "all" : c.key === "style" ? "all" : shopFilters[c.key])}')">
            <span>${esc(c.label)}</span>
            <span>×</span>
          </button>
        `
            )
            .join("")
        : `<span style="font-size:0.74rem; color:var(--text-dim);">No active filters — showing full catalog.</span>`;
    }

    // Sidebar Options scoped dynamically
    const deptScopeItems = getFilteredShopItems({
      category: "",
      productType: "",
      brand: "",
      priceRange: "",
      style: "all",
      retailer: ""
    });

    const deptListEl = document.getElementById("filterDepartmentList");
    if (deptListEl) {
      const allCount = (CATALOG_ITEMS || []).length;
      deptListEl.innerHTML =
        `<button type="button" class="filter-option-btn ${shopFilters.department === "all" ? "active" : ""}" onclick="setShopFilter('department', 'all')">
          <span>All Departments</span>
          <span class="filter-option-count">${allCount}</span>
        </button>` +
        DEPARTMENTS.map((d) => {
          const count = (CATALOG_ITEMS || []).filter(
            (i) => i.department === d.id || i.secondaryDepartment === d.id
          ).length;
          return `
            <button type="button" class="filter-option-btn ${shopFilters.department === d.id ? "active" : ""}" onclick="setShopFilter('department', '${esc(d.id)}')">
              <span>${esc(d.label)}</span>
              <span class="filter-option-count">${count}</span>
            </button>
          `;
        }).join("");
    }

    const catMap = new Map();
    for (const item of deptScopeItems) {
      const cat = item.categoryGroup || "Other";
      catMap.set(cat, (catMap.get(cat) || 0) + 1);
    }
    const catListEl = document.getElementById("filterCategoryList");
    if (catListEl) {
      catListEl.innerHTML = [...catMap.entries()]
        .map(
          ([cat, cnt]) => `
        <button type="button" class="filter-option-btn ${shopFilters.category === cat ? "active" : ""}" onclick="setShopFilter('category', '${esc(cat)}')">
          <span>${esc(cat)}</span>
          <span class="filter-option-count">${cnt}</span>
        </button>
      `
        )
        .join("");
    }

    const catScopeItems = getFilteredShopItems({
      productType: "",
      brand: "",
      priceRange: "",
      style: "all",
      retailer: ""
    });
    const typeMap = new Map();
    for (const item of catScopeItems) {
      const pt = item.productType || item.categoryGroup || "Piece";
      typeMap.set(pt, (typeMap.get(pt) || 0) + 1);
    }
    const typeListEl = document.getElementById("filterProductTypeList");
    if (typeListEl) {
      typeListEl.innerHTML = [...typeMap.entries()]
        .map(
          ([pt, cnt]) => `
        <button type="button" class="filter-option-btn ${shopFilters.productType === pt ? "active" : ""}" onclick="setShopFilter('productType', '${esc(pt)}')">
          <span>${esc(pt)}</span>
          <span class="filter-option-count">${cnt}</span>
        </button>
      `
        )
        .join("");
    }

    const brandMap = new Map();
    for (const item of catScopeItems) {
      brandMap.set(item.brand, (brandMap.get(item.brand) || 0) + 1);
    }
    const brandListEl = document.getElementById("filterBrandList");
    if (brandListEl) {
      brandListEl.innerHTML = [...brandMap.entries()]
        .slice(0, 12)
        .map(
          ([brand, cnt]) => `
        <button type="button" class="filter-option-btn ${shopFilters.brand === brand ? "active" : ""}" onclick="setShopFilter('brand', '${esc(brand)}')">
          <span>${esc(brand)}</span>
          <span class="filter-option-count">${cnt}</span>
        </button>
      `
        )
        .join("");
    }

    const priceListEl = document.getElementById("filterPriceList");
    if (priceListEl) {
      priceListEl.innerHTML = PRICE_RANGES.map((pr) => {
        const cnt = catScopeItems.filter((i) => matchesPriceRange(i.price, pr.id)).length;
        return `
          <button type="button" class="filter-option-btn ${shopFilters.priceRange === pr.id ? "active" : ""}" onclick="setShopFilter('priceRange', '${pr.id}')">
            <span>${esc(pr.label)}</span>
            <span class="filter-option-count">${cnt}</span>
          </button>
        `;
      }).join("");
    }

    const styleListEl = document.getElementById("filterStyleList");
    if (styleListEl) {
      styleListEl.innerHTML = STYLE_SECTIONS.filter((s) => s.id !== "all")
        .map((st) => {
          const cnt = catScopeItems.filter((i) => i.styleSection === st.id).length;
          if (!cnt && shopFilters.style !== st.id) return "";
          return `
            <button type="button" class="filter-option-btn ${shopFilters.style === st.id ? "active" : ""}" onclick="setShopFilter('style', '${esc(st.id)}')">
              <span>${esc(st.label)}</span>
              <span class="filter-option-count">${cnt}</span>
            </button>
          `;
        })
        .join("");
    }

    const retMap = new Map();
    for (const item of catScopeItems) {
      retMap.set(item.retailer, (retMap.get(item.retailer) || 0) + 1);
    }
    const retListEl = document.getElementById("filterRetailerList");
    if (retListEl) {
      retListEl.innerHTML = [...retMap.entries()]
        .map(
          ([ret, cnt]) => `
        <button type="button" class="filter-option-btn ${shopFilters.retailer === ret ? "active" : ""}" onclick="setShopFilter('retailer', '${esc(ret)}')">
          <span>${esc(ret)}</span>
          <span class="filter-option-count">${cnt}</span>
        </button>
      `
        )
        .join("");
    }

    // Render 4-Column Product Grid
    if (!items.length) {
      grid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 60px 20px; background: #fff; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); color: var(--text-muted);">
          <p style="font-size: 2rem; margin-bottom: 8px;">🛍️</p>
          <h3 style="color: var(--ink); margin-bottom: 6px;">No matching items in this filter</h3>
          <p>Try clearing one of your active filters or switching departments.</p>
          <button type="button" class="hero-cta-btn" onclick="clearAllShopFilters()" style="margin-top: 14px;">Clear All Filters</button>
        </div>
      `;
      return;
    }

    const savedKeys = new Set((userData?.savedItems || []).map((s) => s.itemKey || s.id));

    grid.innerHTML = items
      .map((item) => {
        const isSaved = savedKeys.has(item.id);
        const disc =
          item.discountPct ||
          (item.oldPrice > item.price
            ? Math.round(((item.oldPrice - item.price) / item.oldPrice) * 100)
            : 0);
        return `
          <article class="catalog-product-card">
            <div class="catalog-card-media" onclick="openRedirectForCatalogItem('${esc(item.id)}')" style="cursor: pointer;">
              <img src="${esc(item.thumb)}" alt="${esc(item.name)}" loading="lazy">
              <button type="button" class="catalog-save-btn ${isSaved ? "saved" : ""}" onclick="event.stopPropagation(); saveCatalogItem('${esc(item.id)}')" title="${isSaved ? "Saved in Wardrobe" : "Save to My Wardrobe"}">
                ${isSaved ? "✓" : "♡"}
              </button>
            </div>
            <div class="catalog-card-body">
              <div class="catalog-retailer-label">${esc(item.retailer)}</div>
              <h3 class="catalog-product-title" title="${esc(item.name)}">${esc(item.name.startsWith(item.brand) ? item.name : `${item.brand} · ${item.name}`)}</h3>
              <div class="catalog-price-row">
                ${item.oldPrice > item.price ? `<span class="catalog-price-old">₹${formatINR(item.oldPrice)}</span>` : ""}
                <span class="catalog-price-now">₹${formatINR(item.price)}</span>
                ${disc > 0 ? `<span class="catalog-discount-off">${disc}% off</span>` : ""}
              </div>
              <div class="catalog-meta-row">
                ${
                  item.influencerHandle
                    ? `<button type="button" class="catalog-creator-link" onclick="openInfluencerWardrobe('${esc(item.influencerId)}')">Worn by ${esc(item.influencerHandle)} ↗</button>`
                    : `<span>${esc(item.productType || item.categoryGroup)}</span>`
                }
                <a href="${esc(item.retailerUrl)}" target="_blank" rel="noopener noreferrer" class="catalog-shop-text-link">${esc(getRetailerDomain(item.retailerUrl))} ↗</a>
              </div>
              <button type="button" class="btn-copy-trendlink" onclick="copyTrendlink('${esc(item.id)}', '${esc(item.name)}')">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                <span>Copy Trendlink</span>
              </button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function getRetailerDomain(url) {
    try {
      return new URL(url).hostname.replace(/^www2?\./, "");
    } catch {
      return "store.com";
    }
  }

  window.copyTrendlink = function (itemId, itemName) {
    const shareUrl = `${window.location.origin}/?item=${encodeURIComponent(itemId)}`;
    navigator.clipboard?.writeText(shareUrl);
    showToast(`🔗 Copied Trendlink for "${String(itemName || "").slice(0, 32)}"`);
  };

  window.saveCatalogItem = async function (itemId) {
    if (!requireSignedIn("save pieces to your wardrobe")) return;
    const item = CATALOG_ITEMS.find((i) => i.id === itemId);
    if (!item) return;

    try {
      const res = await window.TrendoraAuth.apiRequest("/api/wardrobe/saved", {
        method: "POST",
        body: JSON.stringify({
          itemKey: item.id,
          name: item.name,
          brand: item.brand,
          price: item.price,
          retailer: item.retailer,
          retailerClass: item.retailerClass,
          retailerUrl: item.retailerUrl,
          sourceLook: item.influencerName ? `${item.influencerName}'s Wardrobe` : item.categoryGroup
        })
      });
      userData = res.wardrobe;
      renderShopCatalog();
      renderMyWardrobe();
      showToast(
        res.added
          ? `🎒 Saved "${item.name}" to your wardrobe!`
          : "This piece is already in your wardrobe."
      );
    } catch (err) {
      showToast(err.message);
    }
  };

  window.openRedirectForCatalogItem = function (itemId) {
    const item = CATALOG_ITEMS.find((i) => i.id === itemId);
    if (!item) return;
    openRedirectModal(item.retailer, item.name, item.price, item.retailerUrl);
  };

  // ==========================================
  // 9. NAVIGATION, FILTERS & EVENTS
  // ==========================================
  window.applyStyleFilter = function (styleId) {
    activeFilter = styleId || "all";
    activeRetailer = null;

    document.querySelectorAll(".chip-btn").forEach((c) => {
      c.classList.toggle("active", c.dataset.filter === activeFilter);
    });
    renderStyleCardsStrip();
    renderLooksGrid();
  };

  window.jumpToStyleSection = function (styleId) {
    switchTab("discover");
    applyStyleFilter(styleId);
    setTimeout(() => {
      document.getElementById("looksGridSection")?.scrollIntoView({ behavior: "smooth" });
    }, 80);
  };

  window.switchTab = function (tabName) {
    activeTab = tabName;

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      if (btn.classList.contains("dept-quick-tab")) {
        btn.classList.toggle("active", tabName === "shop" && shopFilters.department === btn.dataset.dept);
      } else {
        btn.classList.toggle("active", btn.dataset.tab === tabName);
      }
    });
    document.querySelectorAll(".mobile-nav-item").forEach((item) => {
      item.classList.toggle("active", item.dataset.tab === tabName);
    });

    const panes = {
      discover: "paneDiscover",
      shop: "paneShop",
      sections: "paneSections",
      influencers: "paneInfluencers",
      "influencer-detail": "paneInfluencerDetail",
      "my-wardrobe": "paneMyWardrobe"
    };

    Object.entries(panes).forEach(([key, id]) => {
      const el = document.getElementById(id);
      if (el) el.style.display = key === tabName ? "block" : "none";
    });

    const chipsBar = document.getElementById("filterChipsContainer");
    if (chipsBar) {
      chipsBar.style.display = tabName === "discover" ? "block" : "none";
    }

    if (tabName === "shop") {
      renderShopCatalog();
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  window.resetFilters = function () {
    activeFilter = "all";
    activeRetailer = null;
    searchQuery = "";
    const searchInput = document.getElementById("searchInput");
    if (searchInput) searchInput.value = "";
    const clearBtn = document.getElementById("clearSearchBtn");
    if (clearBtn) clearBtn.style.display = "none";
    applyStyleFilter("all");
  };

  function setupEventListeners() {
    document.getElementById("closeTopBarBtn")?.addEventListener("click", () => {
      document.getElementById("topEditorialBar")?.remove();
    });

    document.getElementById("brandLogo")?.addEventListener("click", (e) => {
      e.preventDefault();
      switchTab("discover");
    });

    const searchInput = document.getElementById("searchInput");
    const clearBtn = document.getElementById("clearSearchBtn");
    searchInput?.addEventListener("input", (e) => {
      searchQuery = e.target.value;
      if (clearBtn) clearBtn.style.display = searchQuery ? "block" : "none";
      if (activeTab === "shop") {
        renderShopCatalog();
      } else {
        if (activeTab !== "discover") switchTab("discover");
        renderLooksGrid();
      }
    });
    clearBtn?.addEventListener("click", () => {
      if (searchInput) searchInput.value = "";
      searchQuery = "";
      clearBtn.style.display = "none";
      if (activeTab === "shop") {
        renderShopCatalog();
      } else {
        renderLooksGrid();
      }
    });

    // Categories Mega-Menu Trigger & Outside Click Close
    const megaWrapper = document.getElementById("categoriesMegaWrapper");
    const megaBtn = document.getElementById("categoriesMenuBtn");
    megaBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      const menu = document.getElementById("categoriesMegaMenu");
      const isOpen = menu?.style.display === "grid";
      if (isOpen && Date.now() - megaHoverOpenedAt < 450) {
        return;
      }
      toggleMegaMenu(!isOpen);
    });
    megaWrapper?.addEventListener("mouseenter", () => {
      if (window.innerWidth > 920) {
        const menu = document.getElementById("categoriesMegaMenu");
        if (menu?.style.display !== "grid") {
          megaHoverOpenedAt = Date.now();
          toggleMegaMenu(true);
        }
      }
    });
    megaWrapper?.addEventListener("mouseleave", () => {
      if (window.innerWidth > 920) toggleMegaMenu(false);
    });
    document.addEventListener("click", (e) => {
      if (megaWrapper && !megaWrapper.contains(e.target)) {
        toggleMegaMenu(false);
      }
    });

    // Shop Catalog Toolbar & Mobile Filter Drawer
    document.getElementById("clearShopFiltersBtn")?.addEventListener("click", () => {
      clearAllShopFilters();
    });
    document.getElementById("shopSortSelect")?.addEventListener("change", (e) => {
      shopFilters.sort = e.target.value;
      renderShopCatalog();
    });
    document.getElementById("toggleMobileFiltersBtn")?.addEventListener("click", () => {
      document.getElementById("shopFiltersSidebar")?.classList.toggle("mobile-open");
    });

    document.querySelectorAll(".quick-tag-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        jumpToStyleSection(pill.dataset.style);
      });
    });

    document.querySelectorAll(".chip-btn").forEach((chip) => {
      chip.addEventListener("click", () => {
        document.querySelectorAll(".chip-btn").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        if (chip.dataset.filter) {
          activeFilter = chip.dataset.filter;
          activeRetailer = null;
        } else if (chip.dataset.retailer) {
          activeRetailer = chip.dataset.retailer;
          activeFilter = "all";
        }
        renderStyleCardsStrip();
        renderLooksGrid();
      });
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.classList.contains("dept-quick-tab")) {
          openShopDepartment(btn.dataset.dept);
        } else {
          switchTab(btn.dataset.tab);
        }
      });
    });
    document.querySelectorAll(".mobile-nav-item").forEach((item) => {
      item.addEventListener("click", () => switchTab(item.dataset.tab));
    });

    document.getElementById("heroExploreBtn")?.addEventListener("click", () => {
      document.getElementById("looksGridSection")?.scrollIntoView({ behavior: "smooth" });
    });
    document
      .getElementById("heroInfluencersBtn")
      ?.addEventListener("click", () => switchTab("influencers"));
    document
      .getElementById("heroSectionsBtn")
      ?.addEventListener("click", () => switchTab("sections"));

    document.querySelectorAll("#influencerFilterBar .inf-filter-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        document
          .querySelectorAll("#influencerFilterBar .inf-filter-pill")
          .forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");
        activeInfFilter = pill.dataset.infFilter;
        renderInfluencersDirectory();
      });
    });

    document.getElementById("backFromInfluencerBtn")?.addEventListener("click", () => {
      switchTab(previousTab === "influencer-detail" ? "influencers" : previousTab);
    });

    // User Dropdown Menu
    const profileBtn = document.getElementById("userProfileBtn");
    const dropdown = document.getElementById("userDropdown");
    profileBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = dropdown.style.display === "block";
      dropdown.style.display = open ? "none" : "block";
    });
    document.addEventListener("click", () => {
      if (dropdown) dropdown.style.display = "none";
    });

    document.getElementById("menuMyWardrobeBtn")?.addEventListener("click", () => {
      if (dropdown) dropdown.style.display = "none";
      switchTab("my-wardrobe");
    });
    document.getElementById("menuCreateWardrobeBtn")?.addEventListener("click", () => {
      if (dropdown) dropdown.style.display = "none";
      openCreateWardrobeModal();
    });
    document.getElementById("menuSignOutBtn")?.addEventListener("click", async () => {
      await window.TrendoraAuth.logout();
      if (dropdown) dropdown.style.display = "none";
      await hydrateAllData();
      showToast("Signed out cleanly.");
    });

    // My Wardrobe Subtabs
    document.querySelectorAll(".sub-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".sub-tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        activeMySubtab = btn.dataset.subtab;
        document.getElementById("savedItemsGrid").style.display =
          activeMySubtab === "saved" ? "grid" : "none";
        document.getElementById("myCollectionsGrid").style.display =
          activeMySubtab === "collections" ? "grid" : "none";
        document.getElementById("myFollowingGrid").style.display =
          activeMySubtab === "following" ? "grid" : "none";
        const csPanel = document.getElementById("creatorStudioPanel");
        if (csPanel) {
          csPanel.style.display = activeMySubtab === "creator-studio" ? "flex" : "none";
        }
      });
    });

    // Privacy & Share
    document.getElementById("togglePrivacyBtn")?.addEventListener("click", async () => {
      if (!requireSignedIn("change privacy settings")) return;
      try {
        const res = await window.TrendoraAuth.apiRequest("/api/wardrobe/privacy", {
          method: "PATCH",
          body: JSON.stringify({ isPublic: userData.isPublic === false })
        });
        userData = res.wardrobe;
        renderMyWardrobe();
        showToast(res.isPublic ? "Wardrobe set to Public." : "Wardrobe set to Private.");
      } catch (err) {
        showToast(err.message);
      }
    });

    document.getElementById("shareWardrobeBtn")?.addEventListener("click", () => {
      const handleSlug = (currentUser?.handle || "@guest").replace("@", "");
      const url = `${window.location.origin}/?w=${encodeURIComponent(handleSlug)}`;
      navigator.clipboard?.writeText(url);
      showToast(`🔗 Copied share link: ${url}`);
    });

    // Creator Studio Form Submit (RBAC: influencer/admin only)
    document.getElementById("creatorAddItemForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!requireSignedIn("publish items")) return;

      const payload = {
        name: document.getElementById("csItemName").value,
        brand: document.getElementById("csBrand").value,
        department: document.getElementById("csDepartment")?.value || "women",
        category: document.getElementById("csCategory").value,
        retailer: document.getElementById("csRetailer").value,
        price: Number(document.getElementById("csPrice").value),
        sizeNote: document.getElementById("csSizeNote").value,
        creatorNote: document.getElementById("csCreatorNote").value
      };

      try {
        await window.TrendoraAuth.apiRequest("/api/influencers/me/items", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        e.target.reset();
        await hydrateAllData();
        showToast("✦ Published new piece to your Influencer Wardrobe!");
      } catch (err) {
        showToast(`⛔ ${err.message}`);
      }
    });

    // Shop Look Modal Actions
    document.getElementById("closeShopModalBtn")?.addEventListener("click", closeShopModal);
    document.getElementById("shopModalOverlay")?.addEventListener("click", (e) => {
      if (e.target.id === "shopModalOverlay") closeShopModal();
    });
    document.getElementById("modalCopyLookBtn")?.addEventListener("click", async () => {
      if (currentOpenLook) {
        await copyLookToWardrobe(currentOpenLook.id);
        closeShopModal();
      }
    });
    document.getElementById("modalCreatorHandleBtn")?.addEventListener("click", () => {
      if (currentOpenLook) {
        const infId = currentOpenLook.influencerId;
        closeShopModal();
        openInfluencerWardrobe(infId);
      }
    });
    document.getElementById("modalViewCreatorClosetBtn")?.addEventListener("click", () => {
      if (currentOpenLook) {
        const infId = currentOpenLook.influencerId;
        closeShopModal();
        openInfluencerWardrobe(infId);
      }
    });

    // Redirect Modal
    document
      .getElementById("closeRedirectModalBtn")
      ?.addEventListener("click", closeRedirectModal);
    document.getElementById("redirectModalOverlay")?.addEventListener("click", (e) => {
      if (e.target.id === "redirectModalOverlay") closeRedirectModal();
    });
    document.getElementById("copyCouponBtn")?.addEventListener("click", () => {
      navigator.clipboard?.writeText("TRENDORA15");
      showToast("🎟️ Copied 'TRENDORA15' for 15% OFF!");
    });
    document.getElementById("proceedRetailerBtn")?.addEventListener("click", async () => {
      if (!pendingRedirectItem) return;
      const { retailer, itemName, price, url } = pendingRedirectItem;
      try {
        await window.TrendoraAuth.apiRequest("/api/analytics/outbound", {
          method: "POST",
          body: JSON.stringify({ retailer, itemName, price })
        });
      } catch {
        // Non-blocking analytics
      }
      closeRedirectModal();
      closeShopModal();
      showToast(`⚡ Opening ${retailer} for "${itemName.slice(0, 26)}..."`, "toast-redirect");
      if (url && url.startsWith("http")) {
        window.open(url, "_blank", "noopener,noreferrer");
      }
    });

    // Create Wardrobe Modal
    const createModal = document.getElementById("createWardrobeModalOverlay");
    [
      document.getElementById("openCreateWardrobeBtn"),
      document.getElementById("btnCreateNewWardrobe2")
    ].forEach((btn) => {
      btn?.addEventListener("click", openCreateWardrobeModal);
    });
    document.getElementById("closeCreateWardrobeBtn")?.addEventListener("click", () => {
      if (createModal) createModal.style.display = "none";
    });
    createModal?.addEventListener("click", (e) => {
      if (e.target.id === "createWardrobeModalOverlay") createModal.style.display = "none";
    });

    document.getElementById("createWardrobeForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!requireSignedIn("create collections")) return;
      const title = document.getElementById("wardrobeTitleInput")?.value.trim();
      const desc = document.getElementById("wardrobeDescInput")?.value.trim();
      const isPublic =
        document.querySelector('input[name="visibility"]:checked')?.value === "public";
      if (!title) return;

      try {
        const res = await window.TrendoraAuth.apiRequest("/api/wardrobe/collections", {
          method: "POST",
          body: JSON.stringify({ title, desc, isPublic })
        });
        userData = res.wardrobe;
        renderMyWardrobe();
        if (createModal) createModal.style.display = "none";
        e.target.reset();
        showToast(`✨ Collection "${title}" added to My Wardrobe!`);
        switchTab("my-wardrobe");
        document.getElementById("subtabCollections")?.click();
      } catch (err) {
        showToast(err.message);
      }
    });
  }

  function showToast(message, type = "toast-success") {
    const container = document.getElementById("toastContainer");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.transition = "all 0.28s ease";
      toast.style.opacity = "0";
      toast.style.transform = "translateX(30px)";
      setTimeout(() => toast.remove(), 300);
    }, 3200);
  }
})();
