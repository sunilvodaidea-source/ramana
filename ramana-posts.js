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

function getBestPostsList(explicitList) {
  const candidates = [
    Array.isArray(explicitList) ? explicitList : null,
    typeof getPosts === "function" && Array.isArray(getPosts()) ? getPosts() : null,
    Array.isArray(window.cachedPosts) ? window.cachedPosts : null,
    typeof cachedPosts !== "undefined" && Array.isArray(cachedPosts) ? cachedPosts : null,
    (() => {
      try {
        const parsed = JSON.parse(localStorage.getItem("posts") || "[]");
        return Array.isArray(parsed) ? parsed : null;
      } catch (_) {
        return null;
      }
    })()
  ].filter(Boolean);

  // ಅತಿ ಹೆಚ್ಚು ಪೋಸ್ಟ್‌ಗಳಿರುವ array ಅನ್ನು ಆಯ್ಕೆ ಮಾಡಿ (stale empty/shorter array ತಪ್ಪಿಸಲು)
  let best = candidates[0] || [];
  for (const arr of candidates) {
    if (arr.length > best.length) best = arr;
  }
  return collectPostsFromDomFallback(best);
}

async function savePostsToApi(posts) {
  const list = getBestPostsList(posts);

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
  const wrapSave = (fnName) => {
    const orig = window[fnName];
    if (typeof orig !== "function" || orig.__redisWrapped) return;

    const wrapped = function (...args) {
      // ಮೂಲ save ನಡೆಯುವ ಮುನ್ನ DOM text ಅನ್ನು local/cache ಗೆ ತರಲು ಪ್ರಯತ್ನ
      const preList = getBestPostsList(args[0]);
      window.cachedPosts = preList;
      try { cachedPosts = preList; } catch (_) {}

      const result = orig.apply(this, args);

      if (typeof window.savePostsToApi === "function") {
        const postList = getBestPostsList(args[0]);
        Promise.resolve(window.savePostsToApi(postList)).catch((err) => {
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
