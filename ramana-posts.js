async function hydratePostsFromApi() {
  try {
    const res = await fetch("/api/posts", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    const posts = Array.isArray(data.posts) ? data.posts : [];

    window.cachedPosts = posts;
    try { cachedPosts = posts; } catch (_) {}
    try { localStorage.setItem("posts", JSON.stringify(posts)); } catch (_) {}

    try { currentSheet = "nimma"; } catch (_) {}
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

function collectPostsFromDomFallback(baseList) {
  const list = Array.isArray(baseList) ? baseList.map((p) => ({ ...p })) : [];
  const boxes = document.querySelectorAll(".post-box");
  if (!boxes.length) return list;

  boxes.forEach((box, idx) => {
    const txtEl = box.querySelector(".post-text");
    const text = txtEl ? (txtEl.value ?? txtEl.textContent ?? "") : undefined;
    if (!list[idx]) {
      list[idx] = {
        img: "",
        megaLink: "",
        text: text ?? "",
        dt: new Date().toISOString(),
        likes: 0,
        liked: false,
        comments: []
      };
    } else if (typeof text === "string" && text.trim() !== "") {
      list[idx].text = text;
    }
  });

  return list;
}

async function savePostsToApi(posts) {
  const rawList = Array.isArray(posts)
    ? posts
    : (window.cachedPosts || (typeof cachedPosts !== "undefined" ? cachedPosts : []));

  const list = collectPostsFromDomFallback(rawList);

  window.cachedPosts = list;
  try { cachedPosts = list; } catch (_) {}
  try { localStorage.setItem("posts", JSON.stringify(list)); } catch (_) {}

  const res = await fetch("/api/posts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ posts: list }),
    cache: "no-store"
  });

  if (!res.ok) throw new Error("Save failed: " + res.status);
  return await res.json();
}

window.hydratePostsFromApi = hydratePostsFromApi;
window.savePostsToApi = savePostsToApi;

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", hydratePostsFromApi);
} else {
  hydratePostsFromApi();
}

(() => {
  const readLocalPosts = () => {
    try {
      const parsed = JSON.parse(localStorage.getItem("posts") || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  };

  const wrapSave = (fnName) => {
    const orig = window[fnName];
    if (typeof orig !== "function" || orig.__redisWrapped) return;

    const wrapped = function (...args) {
      const result = orig.apply(this, args);
      if (typeof window.savePostsToApi === "function") {
        const list =
          (Array.isArray(args[0]) ? args[0] : null) ||
          (typeof getPosts === "function" && Array.isArray(getPosts()) ? getPosts() : null) ||
          (Array.isArray(window.cachedPosts) ? window.cachedPosts : null) ||
          (typeof cachedPosts !== "undefined" && Array.isArray(cachedPosts) ? cachedPosts : null) ||
          readLocalPosts();

        Promise.resolve(window.savePostsToApi(list)).catch((err) => {
          console.error(fnName + " Redis sync failed:", err);
        });
      }
      return result;
    };

    wrapped.__redisWrapped = true;
    window[fnName] = wrapped;
  };

  const attachHooks = () => {
    wrapSave("saveAll");
    wrapSave("saveSheet");
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", attachHooks);
  } else {
    attachHooks();
  }
  setTimeout(attachHooks, 500);
})();
