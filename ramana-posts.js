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
      if (typeof firebase === "undefined" || !firebase.firestore) return null;
      if (!firebase.apps || !firebase.apps.length) {
        firebase.initializeApp(FIREBASE_CONFIG);
      }
      return firebase.firestore();
    } catch (e) {
      console.error("❌ [POST SAVE] Firestore init failed:", e);
      return null;
    }
  }

  function collectPostsFromDomFallback(baseList) {
    const list = Array.isArray(baseList) ? baseList.map((p) => ({ ...p })) : [];
    const boxes = document.querySelectorAll(".post-box");
    if (!boxes.length) return list;

    boxes.forEach((box, idx) => {
      const txtEl = box.querySelector(".post-text");
      const megaEl = box.querySelector("[data-mega-link], .mega-link, a[href*='mega.nz']");
      const html = txtEl ? txtEl.innerHTML : undefined;
      const plain = txtEl ? (txtEl.innerText || txtEl.textContent || "").trim() : "";
      const domMega = megaEl ? (megaEl.value ?? megaEl.href ?? megaEl.textContent ?? "").trim() : "";

      if (!list[idx]) {
        list[idx] = {
          img: "",
          megaLink: domMega || "",
          text: html || "",
          dt: new Date().toISOString(),
          likes: 0,
          liked: false,
          comments: []
        };
      } else {
        if (typeof html === "string" && plain !== "") list[idx].text = html;
        if (!list[idx].megaLink && domMega) list[idx].megaLink = domMega;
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
          const raw = localStorage.getItem("posts");
          const parsed = raw ? JSON.parse(raw) : null;
          return Array.isArray(parsed) ? parsed : null;
        } catch (_) {
          return null;
        }
      })()
    ].filter(Boolean);

    let best = candidates[0] || [];
    for (const arr of candidates) {
      if (arr.length > best.length) best = arr;
    }
    return collectPostsFromDomFallback(best);
  }

  function setLocalAndCache(posts) {
    const list = Array.isArray(posts) ? posts : [];
    window.cachedPosts = list;
    try { cachedPosts = list; } catch (_) {}
    try { localStorage.setItem("posts", JSON.stringify(list)); } catch (_) {}
  }

  function showPostsArea() {
    try { currentSheet = "nimma"; } catch (_) {}
    window.postsLoadedOnce = true;
    try { postsLoadedOnce = true; } catch (_) {}

    if (typeof renderPosts === "function") renderPosts();

    let el = document.getElementById("posts-area");
    while (el && el !== document.body) {
      if (getComputedStyle(el).display === "none") el.style.display = "block";
      el = el.parentElement;
    }
  }

  async function savePostsToFirestore(posts) {
    const db = getFirestoreDb();
    if (!db) throw new Error("Firestore DB unavailable");

    const safePosts = (Array.isArray(posts) ? posts : []).map((p) => ({
      img: typeof p?.img === "string" && p.img.startsWith("data:") ? "" : (p?.img || ""),
      megaLink: p?.megaLink || "",
      text: p?.text || "",
      dt: p?.dt || new Date().toISOString(),
      likes: Number(p?.likes || 0),
      liked: Boolean(p?.liked),
      comments: Array.isArray(p?.comments) ? p.comments : []
    }));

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
    return Array.isArray(data.posts) ? data.posts : [];
  }

  async function hydratePostsFromApi() {
    let redisPosts = [];
    let fsPosts = [];

    try {
      const res = await fetch("/api/posts", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.posts)) redisPosts = data.posts;
      }
    } catch (e) {
      console.error("❌ [POST HYDRATE] Redis failed:", e);
    }

    try {
      fsPosts = await hydratePostsFromFirestore();
    } catch (e) {
      console.error("❌ [POST HYDRATE] Firestore failed:", e);
    }

    const chosen =
      fsPosts.length > redisPosts.length
        ? fsPosts
        : (redisPosts.length ? redisPosts : fsPosts);

    if (chosen.length) {
      setLocalAndCache(chosen);
      showPostsArea();
    }
  }

  async function savePostsToApi(posts) {
    const list = getBestPostsList(posts);
    setLocalAndCache(list);

    console.log("⏳ [POST SAVE] start -> count:", list.length);

    let fsOk = false;
    let fsResult = null;
    try {
      fsResult = await savePostsToFirestore(list);
      fsOk = true;
      console.log("✅ [POST SAVE] Firestore OK (site/posts):", fsResult);
    } catch (err) {
      console.error("❌ [POST SAVE] Firestore FAIL:", err);
    }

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

    const summary = { ok: true, count: list.length, fsOk, redisOk };
    console.log("📌 [POST SAVE] Summary:", summary);
    return summary;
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
    if (typeof orig !== "function" || orig.__redisWrapped) return;

    const wrapped = function (...args) {
      const preList = getBestPostsList(args[0]);
      setLocalAndCache(preList);

      const result = orig.apply(this, args);
      const postList = getBestPostsList(args[0]);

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
