async function redisSet(key, valueObj) {
  if (!USE_REDIS || !REDIS_TOKEN || REDIS_TOKEN.includes("gQAAAAAAA1m6AAIgcDE2NWNkZDYxMjgzNjY0ZTJmODgzZTk2NzczMGY1YmNhZQ")) return false;
  try {
    const res = await fetch(`${REDIS_URL}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${REDIS_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(["SET", key, JSON.stringify(valueObj)]),
    });
    const data = await res.json();
    return data && data.result === "OK";
  } catch (e) {
    console.error("Redis SET error:", e);
    return false;
  }
}

async function savePostsDirect(posts) {
  const safePosts = Array.isArray(posts) ? posts : window.cachedPosts || [];
  window.cachedPosts = safePosts;
  try {
    localStorage.setItem("posts", JSON.stringify(safePosts));
  } catch (_) {}

  let ok = false;
  if (USE_REDIS) {
    ok = await redisSet(REDIS_POSTS_KEY, safePosts);
  }

  if (USE_FIREBASE) {
    try {
      if (typeof db !== "undefined" && db) {
        await db.collection("site").doc("nimma-posts").set({ posts: safePosts });
        ok = true;
      }
    } catch (e) {
      console.error("Firebase save error:", e);
    }
  }
  return ok;
}
window.savePostsDirect = savePostsDirect;
window.savePosts = savePostsDirect;

document.addEventListener("click", (e) => {
  const btn = e.target.closest(".save-btn, #float-save");
  if (!btn) return;
  setTimeout(async () => {
    const posts = window.cachedPosts || JSON.parse(localStorage.getItem("posts") || "[]");
    const ok = await window.savePostsDirect(posts);
    console.log("Redis auto-sync:", ok, "count:", posts.length);
  }, 400);
});
