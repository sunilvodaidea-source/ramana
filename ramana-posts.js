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
