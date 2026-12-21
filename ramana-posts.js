// ramana-posts.js
(function () {
  const REDIS_URL = "https://quiet-quail-219578.upstash.io";
  const REDIS_POSTS_KEY = "ramana:nimma-posts";

  // ನಿಮ್ಮ ನಿಜವಾದ Upstash REST Token ಅನ್ನು ಇಲ್ಲಿ ಹಾಕಿ
  const REDIS_TOKEN = UPSTASH_REDIS_REST_URL="https://quiet-quail-219578.upstash.io"
UPSTASH_REDIS_REST_TOKEN="gQAAAAAAA1m6AAIgcDE2NWNkZDYxMjgzNjY0ZTJmODgzZTk2NzczMGY1YmNhZQ";

  // ಹಂತ 1 (Migration): ಎರಡೂ true ಇರಲಿ
  // ಹಂತ 2 (Firebase ನಿಲ್ಲಿಸಲು): USE_FIREBASE = false ಮಾಡಿ
  const USE_FIREBASE = true;
  const USE_REDIS = true;

  let postsLoadedOnce = false;
  let migrationDoneThisSession = false;

  if (typeof window.cachedPosts === "undefined") {
    window.cachedPosts = [];
  }

  window.getPosts = function () {
    return window.cachedPosts;
  };

  function hasMeaningfulPosts(posts) {
    if (!Array.isArray(posts) || posts.length === 0) return false;
    return posts.some(function (p) {
      if (!p) return false;
      const text = String(p.text || "").replace(/<[^>]*>/g, "").trim();
      return Boolean(
        text ||
        p.img ||
        p.megaLink ||
        (typeof p.likes === "number" && p.likes > 0) ||
        (Array.isArray(p.comments) && p.comments.length > 0)
      );
    });
  }

  async function redisSet(key, valueObj) {
    if (!USE_REDIS || !REDIS_TOKEN || REDIS_TOKEN.includes("ಇಲ್ಲಿ_ಹಾಕಿ")) return false;
    try {
      const res = await fetch(`${REDIS_URL}/set/${encodeURIComponent(key)}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${REDIS_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(valueObj),
      });
      const data = await res.json();
      return Boolean(data && data.result === "OK");
    } catch (e) {
      console.error("Redis SET error:", e);
      return false;
    }
  }

  async function redisGet(key) {
    if (!USE_REDIS || !REDIS_TOKEN || REDIS_TOKEN.includes("ಇಲ್ಲಿ_ಹಾಕಿ")) return null;
    try {
      const res = await fetch(`${REDIS_URL}/get/${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${REDIS_TOKEN}` },
      });
      const data = await res.json();
      if (!data || data.result == null) return null;
      return typeof data.result === "string" ? JSON.parse(data.result) : data.result;
    } catch (e) {
      console.error("Redis GET error:", e);
      return null;
    }
  }

  // Firebase Firestore (site/nimma-posts) ನಿಂದ ಡೇಟಾ ಓದಿ Upstash Redis ಗೆ ಒಮ್ಮೆ ಮಾತ್ರ ಕಾಪಿ ಮಾಡುತ್ತದೆ
  window.migratePostsToRedis = async function (forceOverwrite) {
    if (!USE_REDIS) {
      console.warn("USE_REDIS is false");
      return { ok: false, reason: "REDIS_DISABLED" };
    }
    if (typeof db === "undefined" || !db) {
      console.warn("Firestore db not available");
      return { ok: false, reason: "NO_DB" };
    }

    try {
      const existingRedis = await redisGet(REDIS_POSTS_KEY);
      if (hasMeaningfulPosts(existingRedis) && !forceOverwrite) {
        console.log("Redis ನಲ್ಲಿ ಈಗಾಗಲೇ ಪೋಸ್ಟ್‌ಗಳಿವೆ. Overwrite ಮಾಡಿಲ್ಲ.");
        return { ok: true, skipped: true, count: existingRedis.length };
      }

      const doc = await db.collection("site").doc("nimma-posts").get();
      if (!doc || !doc.exists) {
        console.warn("Firestore site/nimma-posts doc ಇಲ್ಲ.");
        return { ok: false, reason: "DOC_NOT_FOUND" };
      }

      const data = doc.data() || {};
      const posts = Array.isArray(data.posts) ? data.posts : [];
      if (!hasMeaningfulPosts(posts)) {
        console.warn("Firestore ನಲ್ಲಿ ಸೇವ್ ಮಾಡಲು ಅರ್ಥಪೂರ್ಣ ಪೋಸ್ಟ್‌ಗಳಿಲ್ಲ.");
        return { ok: false, reason: "EMPTY_POSTS" };
      }

      const saved = await redisSet(REDIS_POSTS_KEY, posts);
      if (saved) {
        migrationDoneThisSession = true;
        window.cachedPosts = posts;
        postsLoadedOnce = true;
        if (typeof window.renderPosts === "function") window.renderPosts();
        console.log("Migration ಯಶಸ್ವಿ! Redis ಗೆ ಹೋದ ಪೋಸ್ಟ್‌ಗಳು:", posts.length);
      }
      return { ok: saved, count: posts.length };
    } catch (e) {
      console.error("Migration error:", e);
      return { ok: false, reason: e.message || "ERROR" };
    }
  };

  window.savePostsDirect = async function (posts) {
    const safePosts = Array.isArray(posts) ? posts : [];
    window.cachedPosts = safePosts;

    if (USE_REDIS) {
      await redisSet(REDIS_POSTS_KEY, safePosts);
    }

    if (USE_FIREBASE) {
      try {
        if (typeof db !== "undefined" && db) {
          await db.collection("site").doc("nimma-posts").set({ posts: safePosts });
        }
      } catch (e) {
        console.error("Firebase save error:", e);
      }
    }
  };

  window.savePosts = function () {
    try {
      const els = document.querySelectorAll(".post-text");
      const ps = window.getPosts();
      els.forEach(function (el, i) {
        if (ps[i]) ps[i].text = el.innerHTML;
      });
      localStorage.setItem("posts", JSON.stringify(ps));
      window.savePostsDirect(ps);
    } catch (e) {
      console.error("savePosts error:", e);
    }
  };

  window.loadPostsFromRedis = async function () {
    if (!USE_REDIS) return false;
    const rPosts = await redisGet(REDIS_POSTS_KEY);
    if (Array.isArray(rPosts) && rPosts.length > 0) {
      window.cachedPosts = rPosts;
      postsLoadedOnce = true;
      if (typeof window.renderPosts === "function") window.renderPosts();
      return true;
    }
    return false;
  };

  window.loadPostsFromFirebase = function () {
    window.loadPostsFromRedis().then(function (foundInRedis) {
      if (foundInRedis && !USE_FIREBASE) return;
      if (!USE_FIREBASE) return;

      try {
        if (typeof db !== "undefined" && db) {
          db.collection("site")
            .doc("nimma-posts")
            .onSnapshot(function (doc) {
              try {
                if (!doc || !doc.exists) return;
                const d = doc.data() || {};
                if (!Array.isArray(d.posts)) return;

                const realFirePosts = hasMeaningfulPosts(d.posts);
                if (!realFirePosts && foundInRedis) return;

                window.cachedPosts = d.posts;
                postsLoadedOnce = true;

                if (USE_REDIS && !foundInRedis && !migrationDoneThisSession && realFirePosts) {
                  migrationDoneThisSession = true;
                  redisSet(REDIS_POSTS_KEY, d.posts);
                }

                if (typeof window.renderPosts === "function") window.renderPosts();
              } catch (e) {}
            });
        }
      } catch (e) {}
    });
  };

  window.googleLogin = function (targetId) {
    if (typeof window.askPassword === "function") {
      return window.askPassword(targetId);
    }
  };

  window.addEventListener("load", function () {
    if (typeof window.forceNormalView === "function") window.forceNormalView();
    if (typeof window.loadCornerPhoto === "function") window.loadCornerPhoto();
    window.loadPostsFromFirebase();
  });
})();
