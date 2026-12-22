(() => {
  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyBsHc-KypMv0uOghhy71hBotZD6dZjqtog",
    authDomain: "sri-ramana-kannada-website.firebaseapp.com",
    projectId: "sri-ramana-kannada-website",
    storageBucket: "sri-ramana-kannada-website.firebasestorage.app",
    messagingSenderId: "200509926521",
    appId: "1:200509926521:web:920cbeb9eecd0ba65a78a8",
    measurementId: "G-K4Z9FDBHW6"
  };

  function getFirestoreDb() {
    try {
      if (typeof window.db !== "undefined" && window.db && typeof window.db.collection === "function") {
        return window.db;
      }
      if (typeof db !== "undefined" && db && typeof db.collection === "function") {
        return db;
      }
      if (typeof firebase === "undefined" || !firebase.firestore) return null;
      if (!firebase.apps || !firebase.apps.length) {
        firebase.initializeApp(FIREBASE_CONFIG);
      }
      const instance = firebase.firestore();
      window.db = instance;
      return instance;
    } catch (e) {
      console.error("❌ [FIRESTORE INIT]", e);
      return null;
    }
  }

  function sanitizePost(p) {
    const rawImg = typeof p?.img === "string" ? p.img : "";
    const safeImg = rawImg.startsWith("data:") ? "" : rawImg;
    return {
      img: safeImg,
      megaLink: typeof p?.megaLink === "string" ? p.megaLink : "",
      text: typeof p?.text === "string" ? p.text : "",
      dt: p?.dt || new Date().toISOString(),
      likes: Number(p?.likes || 0),
      liked: Boolean(p?.liked),
      comments: Array.isArray(p?.comments)
        ? p.comments.map((c) => ({
            text: typeof c?.text === "string" ? c.text : "",
            dt: c?.dt || new Date().toISOString()
          }))
        : []
    };
  }

  function collectPostsFromDom(baseList) {
    const boxes = Array.from(document.querySelectorAll(".post-box"));
    const base = Array.isArray(baseList) ? baseList.map(sanitizePost) : [];

    if (!boxes.length) return base;

    return boxes.map((box, idx) => {
      const prev = base[idx] || {
        img: "",
        megaLink: "",
        text: "",
        dt: box.dataset?.dt || new Date().toISOString(),
        likes: 0,
        liked: false,
        comments: []
      };

      const txtEl = box.querySelector(".post-text");
      const html = txtEl ? txtEl.innerHTML : prev.text;
      const plain = txtEl ? (txtEl.innerText || txtEl.textContent || "").trim() : "";

      const megaEl = box.querySelector("[data-mega-link], .mega-link, a[href*='mega.nz']");
      const domMega = megaEl ? (megaEl.value ?? megaEl.href ?? megaEl.textContent ?? "").trim() : "";

      return sanitizePost({
        ...prev,
        text: plain ? html : prev.text,
        megaLink: prev.megaLink || domMega || ""
      });
    });
  }

  function readLocalPosts() {
    try {
      const raw = localStorage.getItem("posts");
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(sanitizePost) : [];
    } catch (_) {
      return [];
    }
  }

  function getBestPostsList(explicitList) {
    const candidates = [
      Array.isArray(explicitList) ? explicitList.map(sanitizePost) : null,
      typeof getPosts === "function" && Array.isArray(getPosts()) ? getPosts().map(sanitizePost) : null,
      Array.isArray(window.cachedPosts) ? window.cachedPosts.map(sanitizePost) : null,
      typeof cachedPosts !== "undefined" && Array.isArray(cachedPosts) ? cachedPosts.map(sanitizePost) : null,
      readLocalPosts()
    ].filter((arr) => Array.isArray(arr) && arr.length > 0);

    let best = candidates[0] || [];
    for (const arr of candidates) {
      if (arr.length > best.length) best = arr;
    }

    const domMerged = collectPostsFromDom(best);
    return domMerged.length >= best.length ? domMerged : best;
  }

  function setLocalAndCache(posts) {
    const list = (Array.isArray(posts) ? posts : []).map(sanitizePost);
    window.cachedPosts = list;
    try { cachedPosts = list; } catch (_) {}
    try { localStorage.setItem("posts", JSON.stringify(list)); } catch (_) {}
    return list;
  }

  function showPostsArea() {
    window.postsLoadedOnce = true;
    try { postsLoadedOnce = true; } catch (_) {}

    const current = typeof currentSheet !== "undefined" ? currentSheet : "";
    if (current === "nimma" && typeof renderPosts === "function") {
      renderPosts();
    }

    const el = document.getElementById("posts-area");
    if (el && current === "nimma") {
      el.style.display = "block";
    }
  }

  async function savePostsToFirestore(posts) {
    const db = getFirestoreDb();
    if (!db) throw new Error("Firestore db unavailable");

    const safePosts = (Array.isArray(posts) ? posts : []).map(sanitizePost);
    await db.collection("site").doc("posts").set(
      {
        posts: safePosts,
        count: safePosts.length,
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );
    return { ok: true, count: safePosts.length };
  }

  async function hydratePostsFromFirestore() {
    const db = getFirestoreDb();
    if (!db) return [];
    const snap = await db.collection("site").doc("posts").get();
    if (!snap.exists) return [];
    const data = snap.data() || {};
    return Array.isArray(data.posts) ? data.posts.map(sanitizePost) : [];
  }

  async function hydratePostsFromApi() {
    let redisPosts = [];
    let fsPosts = [];

    try {
      const res = await fetch("/api/posts", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.posts)) redisPosts = data.posts.map(sanitizePost);
      }
    } catch (e) {
      console.warn("⚠️ [HYDRATE] Redis /api/posts:", e?.message || e);
    }

    try {
      fsPosts = await hydratePostsFromFirestore();
    } catch (e) {
      console.warn("⚠️ [HYDRATE] Firestore site/posts:", e?.message || e);
    }

    const chosen =
      fsPosts.length >= redisPosts.length && fsPosts.length > 0
        ? fsPosts
        : (redisPosts.length > 0 ? redisPosts : readLocalPosts());

    if (chosen.length > 0) {
      setLocalAndCache(chosen);
      showPostsArea();
    } else {
      window.postsLoadedOnce = true;
      try { postsLoadedOnce = true; } catch (_) {}
    }
  }

  let activeSavePromise = null;

  async function savePostsToApi(posts) {
    const run = async () => {
      const list = setLocalAndCache(getBestPostsList(posts));
      console.log("⏳ [POST SAVE] start -> count:", list.length);

      let fsOk = false;
      let fsErr = null;
      try {
        const fsRes = await savePostsToFirestore(list);
        fsOk = true;
        console.log("✅ [POST SAVE] Firestore OK (site/posts):", fsRes);
      } catch (e) {
        fsErr = e;
        console.error("❌ [POST SAVE] Firestore FAIL:", e?.code || "", e?.message || e);
      }

      let redisOk = false;
      let redisData = null;
      let redisErr = null;
      try {
        const res = await fetch("/api/posts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ posts: list }),
          cache: "no-store"
        });
        const text = await res.text().catch(() => "");
        if (!res.ok) {
          throw new Error("HTTP " + res.status + (text ? " - " + text : ""));
        }
        try {
          redisData = text ? JSON.parse(text) : { ok: true };
        } catch (_) {
          redisData = { ok: true, raw: text };
        }
        redisOk = true;
        console.log("✅ [POST SAVE] Redis OK (/api/posts):", redisData);
      } catch (e) {
        redisErr = e;
        console.error("❌ [POST SAVE] Redis FAIL (/api/posts):", e?.message || e);
      }

      if (!fsOk && !redisOk) {
        throw new Error(
          "Firestore & Redis both failed: " +
            (fsErr?.message || fsErr) +
            " | " +
            (redisErr?.message || redisErr)
        );
      }

      const summary = { ok: true, count: list.length, fsOk, redisOk };
      console.log("📌 [POST SAVE] DONE:", summary);
      return summary;
    };

    activeSavePromise = (activeSavePromise || Promise.resolve())
      .catch(() => {})
      .then(run);

    return activeSavePromise;
  }

  window.getBestPostsList = getBestPostsList;
  window.savePostsToFirestore = savePostsToFirestore;
  window.hydratePostsFromFirestore = hydratePostsFromFirestore;
  window.hydratePostsFromApi = hydratePostsFromApi;
  window.savePostsToApi = savePostsToApi;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", hydratePostsFromApi);
  } else {
    hydratePostsFromApi();
  }

  const wrapSave = (fnName) => {
    const orig = window[fnName];
    if (typeof orig !== "function" || orig.__ramanaWrapped) return;

    const wrapped = function (...args) {
      const preList = setLocalAndCache(getBestPostsList(args[0]));
      const result = orig.apply(this, args);
      const isNimma = typeof currentSheet !== "undefined" && currentSheet === "nimma";

      if (isNimma) {
        const postList = getBestPostsList(preList);
        Promise.resolve(window.savePostsToApi(postList)).catch((err) => {
          console.error("❌ [POST SAVE] " + fnName + " hook failed:", err);
        });
      }
      return result;
    };

    wrapped.__ramanaWrapped = true;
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
