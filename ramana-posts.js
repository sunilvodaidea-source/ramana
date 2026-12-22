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
  const list =
    typeof getBestPostsList === "function"
      ? getBestPostsList(posts)
      : (Array.isArray(posts) ? posts : []);

  window.cachedPosts = list;
  try { cachedPosts = list; } catch (_) {}
  try { localStorage.setItem("posts", JSON.stringify(list)); } catch (_) {}

  console.log("⏳ [POST SAVE] count:", list.length);

  // 1) Firestore (site/posts) - ಮೊದಲು ಖಚಿತವಾಗಿ save ಮಾಡಿ
  let fsOk = false;
  let fsResult = null;
  try {
    const fsFn =
      window.savePostsToFirestore ||
      (typeof savePostsToFirestore === "function" ? savePostsToFirestore : null);

    if (fsFn) {
      fsResult = await fsFn(list);
      fsOk = true;
      console.log("✅ [POST SAVE] Firestore OK (site/posts):", fsResult);
    } else if (typeof firebase !== "undefined" && firebase.firestore) {
      const db = firebase.firestore();
      const safePosts = list.map((p) => ({
        img: typeof p?.img === "string" && p.img.startsWith("data:") ? "" : (p?.img || ""),
        megaLink: p?.megaLink || "",
        text: p?.text || "",
        dt: p?.dt || new Date().toISOString(),
        likes: Number(p?.likes || 0),
        liked: Boolean(p?.liked),
        comments: Array.isArray(p?.comments) ? p.comments : []
      }));
      await db.collection("site").doc("posts").set(
        { posts: safePosts, count: safePosts.length, updatedAt: new Date().toISOString() },
        { merge: true }
      );
      fsOk = true;
      fsResult = { ok: true, count: safePosts.length };
      console.log("✅ [POST SAVE] Firestore Direct OK (site/posts):", fsResult);
    } else {
      console.warn("⚠️ [POST SAVE] Firestore SDK ಸಿಗಲಿಲ್ಲ");
    }
  } catch (err) {
    console.error("❌ [POST SAVE] Firestore FAIL:", err);
  }

  // 2) Redis (/api/posts) - mirror / sync
  let redisOk = false;
  let redisResult = null;
  try {
    const res = await fetch("/api/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ posts: list }),
      cache: "no-store"
    });
    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      throw new Error("HTTP " + res.status + (bodyText ? " - " + bodyText : ""));
    }
    redisResult = await res.json();
    redisOk = true;
    console.log("✅ [POST SAVE] Redis OK (/api/posts):", redisResult);
  } catch (err) {
    console.error("❌ [POST SAVE] Redis FAIL (/api/posts):", err);
  }

  if (!fsOk && !redisOk) {
    throw new Error("Both Firestore and Redis save failed");
  }

  return { ok: true, count: list.length, fsOk, redisOk };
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
      const preList =
        typeof getBestPostsList === "function"
          ? getBestPostsList(args[0])
          : (Array.isArray(args[0]) ? args[0] : (window.cachedPosts || []));

      window.cachedPosts = preList;
      try { cachedPosts = preList; } catch (_) {}

      const result = orig.apply(this, args);

      const postList =
        typeof getBestPostsList === "function"
          ? getBestPostsList(args[0])
          : (Array.isArray(args[0]) ? args[0] : (window.cachedPosts || []));

      Promise.resolve(window.savePostsToApi(postList)).catch((err) => {
        console.error("❌ [POST SAVE] " + fnName + " sync failed:", err);
      });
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
