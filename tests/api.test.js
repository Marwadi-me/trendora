const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../server/app");

async function startTestServer() {
  const { app, db } = createApp({ dbPath: ":memory:", authRateLimit: 1000 });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  return { server, db, baseUrl };
}

function extractCookie(res) {
  const raw = res.headers.get("set-cookie");
  if (!raw) return "";
  return raw.split(";")[0];
}

test("TRENDORA Full-Stack Auth, RBAC Authorization & Wardrobe Persistence", async (t) => {
  const { server, db, baseUrl } = await startTestServer();
  t.after(() => {
    server.close();
    db.close();
  });

  // 1. Healthcheck & Public Catalog
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.status, "ok");
  assert.equal(health.db, "connected");
  assert.ok(health.usersSeeded >= 5);

  const infRes = await fetch(`${baseUrl}/api/influencers`);
  assert.equal(infRes.status, 200);
  const infJson = await infRes.json();
  assert.equal(infJson.influencers.length, 8);

  // 1b. Departments & Catalog Items (Women, Men, Kids only — no Accessories)
  const deptRes = await fetch(`${baseUrl}/api/departments`);
  assert.equal(deptRes.status, 200);
  const deptJson = await deptRes.json();
  assert.deepEqual(
    deptJson.departments.map((d) => d.id),
    ["women", "men", "kids"]
  );

  for (const dept of ["men", "women", "kids"]) {
    const catRes = await fetch(`${baseUrl}/api/catalog/items?department=${dept}`);
    assert.equal(catRes.status, 200);
    const catJson = await catRes.json();
    const minCount = dept === "kids" ? 6 : 10;
    assert.ok(catJson.items.length >= minCount, `Expected >=${minCount} items for department ${dept}`);
  }

  const poloRes = await fetch(
    `${baseUrl}/api/catalog/items?department=men&category=Tops&productType=${encodeURIComponent("Polo T-Shirts")}&sort=price-asc`
  );
  assert.equal(poloRes.status, 200);
  const poloJson = await poloRes.json();
  assert.ok(poloJson.items.length >= 2);
  assert.ok(poloJson.items[0].price <= poloJson.items[1].price);

  // 1c. Verify unique model photos (zero duplicates), budget pricing, and specific retailer links
  const allCatRes = await fetch(`${baseUrl}/api/catalog/items`);
  assert.equal(allCatRes.status, 200);
  const allCatJson = await allCatRes.json();
  assert.equal(allCatJson.items.length, 36);
  const thumbSet = new Set(allCatJson.items.map((i) => i.thumb));
  assert.equal(thumbSet.size, allCatJson.items.length, "Every item must have a unique image");
  assert.ok(allCatJson.items.every((i) => i.price <= 2500), "All items must be budget-friendly <= ₹2500");
  assert.ok(
    allCatJson.items.every((i) => typeof i.retailerUrl === "string" && i.retailerUrl.startsWith("https://") && i.retailerUrl.length > 22),
    "Every item must have a specific retailer website URL"
  );

  // 2. Unauthenticated access to protected routes must return 401
  const unauthMe = await fetch(`${baseUrl}/api/auth/me`);
  assert.equal(unauthMe.status, 401);

  const unauthWardrobe = await fetch(`${baseUrl}/api/wardrobe/me`);
  assert.equal(unauthWardrobe.status, 401);

  const unauthSave = await fetch(`${baseUrl}/api/wardrobe/saved`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ itemKey: "x", name: "Item", retailer: "AJIO" })
  });
  assert.equal(unauthSave.status, 401);

  // 3. Register a new member (even if client tries to send role: "admin", server enforces "member")
  const regMember = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Riya Malhotra",
      handle: "@riya.m",
      email: "riya@example.com",
      password: "Password123",
      role: "admin",
      city: "Mumbai",
      preferredStyles: ["modern-classy", "old-fashion"]
    })
  });
  assert.equal(regMember.status, 201);
  const memberData = await regMember.json();
  assert.equal(memberData.user.role, "member");
  const memberCookie = extractCookie(regMember);
  assert.ok(memberCookie.includes("trendora_token="));

  // 4. Member can save items, create collection, follow & clone influencer wardrobe
  const saveRes = await fetch(`${baseUrl}/api/wardrobe/saved`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: memberCookie },
    body: JSON.stringify({
      itemKey: "inf-aarav-1",
      name: "Tailored Charcoal Wool Single-Breasted Blazer",
      brand: "Massimo Dutti",
      price: 8990,
      retailer: "AJIO"
    })
  });
  assert.equal(saveRes.status, 201);
  const saveJson = await saveRes.json();
  assert.equal(saveJson.wardrobe.savedItems.length, 1);

  // 5. RBAC Check: Member MUST receive 403 Forbidden on influencer Creator Studio routes
  const forbiddenCreate = await fetch(`${baseUrl}/api/influencers/me/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: memberCookie },
    body: JSON.stringify({
      name: "Unauthorized Blazer",
      brand: "Test",
      retailer: "AJIO",
      price: 4999
    })
  });
  assert.equal(forbiddenCreate.status, 403);

  // 6. Register a new Influencer and publish an item to their own wardrobe
  const regCreator = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Kabir Anand",
      handle: "@kabir.classics",
      email: "kabir@example.com",
      password: "Password123",
      role: "influencer",
      city: "Delhi",
      preferredStyles: ["old-fashion"]
    })
  });
  assert.equal(regCreator.status, 201);
  const creatorData = await regCreator.json();
  assert.equal(creatorData.user.role, "influencer");
  const creatorCookie = extractCookie(regCreator);

  const publishRes = await fetch(`${baseUrl}/api/influencers/me/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: creatorCookie },
    body: JSON.stringify({
      category: "Outerwear",
      name: "Vintage Brown Corduroy Jacket",
      brand: "Marks & Spencer",
      retailer: "Myntra",
      price: 5499,
      sizeNote: "Size M",
      creatorNote: "Crisp 70s collar cut."
    })
  });
  assert.equal(publishRes.status, 201);
  const publishedJson = await publishRes.json();
  assert.equal(publishedJson.item.name, "Vintage Brown Corduroy Jacket");

  // 7. Ownership Authorization: Kabir CANNOT delete Aarav Kapoor's wardrobe item (403 Forbidden)
  const crossDelete = await fetch(`${baseUrl}/api/influencers/me/items/inf-aarav-1`, {
    method: "DELETE",
    headers: { Cookie: creatorCookie }
  });
  assert.equal(crossDelete.status, 403);

  // 8. Kabir CAN delete his own published item
  const ownDelete = await fetch(`${baseUrl}/api/influencers/me/items/${publishedJson.item.id}`, {
    method: "DELETE",
    headers: { Cookie: creatorCookie }
  });
  assert.equal(ownDelete.status, 200);

  // 9. Login with seeded user password & verify invalid password fails
  const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier: "aarav@trendora.in", password: "wrongpassword" })
  });
  assert.equal(badLogin.status, 401);

  const goodLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier: "aarav@trendora.in", password: "trendora123" })
  });
  assert.equal(goodLogin.status, 200);
  const aaravJson = await goodLogin.json();
  assert.equal(aaravJson.user.role, "influencer");
});
