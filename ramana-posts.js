async function hydratePostsFromApi() {
  try {
    const res = await fetch("/api/posts", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    const posts = Array.isArray(data.posts) ? data.posts : [];
    window.cachedPosts = posts;
    try {
      localStorage.setItem("posts", JSON.stringify(posts));
    } catch (_) {}
    if (typeof window.renderPosts === "function") {
      window.renderPosts(posts);
    } else if (typeof renderPosts === "function") {
      renderPosts(posts);
    }
  } catch (e) {
    console.error("hydratePostsFromApi failed:", e);
  }
}

window.hydratePostsFromApi = hydratePostsFromApi;

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", hydratePostsFromApi);
} else {
  hydratePostsFromApi();
}
async function hydratePostsFromApi() {
  try {
    const res = await fetch("/api/posts", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    const posts = Array.isArray(data.posts) ? data.posts : [];

    window.cachedPosts = posts;
    try { cachedPosts = posts; } catch (_) {}
    try { localStorage.setItem("posts", JSON.stringify(posts)); } catch (_) {}

    currentSheet = "nimma";
    window.postsLoadedOnce = true;
    try { postsLoadedOnce = true; } catch (_) {}

    if (typeof renderPosts === "function") renderPosts();

    let el = document.getElementById("posts-area");
    while (el && el !== document.body) {
      if (getComputedStyle(el).display === "none") el.style.display = "block";
      el = el.parentElement;
    }
  } catch (e) {
    console.error("hydratePostsFromApi failed:", e);
  }
}

window.hydratePostsFromApi = hydratePostsFromApi;

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", hydratePostsFromApi);
} else {
  hydratePostsFromApi();
}
async function savePostsToApi(posts) {
  const list = Array.isArray(posts)
    ? posts
    : (window.cachedPosts || (typeof cachedPosts !== "undefined" ? cachedPosts : []));

  window.cachedPosts = list;
  try { cachedPosts = list; } catch (_) {}
  try { localStorage.setItem("posts", JSON.stringify(list)); } catch (_) {}

  const res = await fetch("/api/posts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ posts: list }),
    cache: "no-store"
  
  await savePostsToApi(posts);

  if (!res.ok) throw new Error("Save failed: " + res.status);
  return await res.json();
}
