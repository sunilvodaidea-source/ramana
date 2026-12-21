// ramana-posts.js
(function () {
  const REDIS_URL = "https://quiet-quail-219578.upstash.io";
  const REDIS_POSTS_KEY = "ramana:nimma-posts";

  // ನಿಮ್ಮ ನಿಜವಾದ Upstash REST Token ಅನ್ನು ಇಲ್ಲಿ ಹಾಕಿ
  const REDIS_TOKEN = "ನಿಮ್ಮ_UPSTASH_REDIS_REST_TOKEN_ಇಲ್ಲಿ_ಹಾಕಿ";

  // Migration ಮುಗಿದ ಮೇಲೆ USE_FIREBASE = false ಮಾಡಿ
  const USE_FIREBASE = true;
  const USE_REDIS = true;

  let postsLoadedOnce = false;
  if (typeof window.cachedPosts === "undefined") {
    window.cachedPosts = [];
  }

  window.getPosts = function () {
    return window.cachedPosts;
  };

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

  window.savePostsDirect = async function (posts) {
    window.cachedPosts = Array.isArray(posts) ? posts : [];
    if (USE_REDIS) {
      await redisSet(REDIS_POSTS_KEY, window.cachedPosts);
    }
    if (USE_FIREBASE) {
      try {
        if (typeof db !== "undefined" && db) {
          await db.collection("site").doc("nimma-posts").set({ posts: window.cachedPosts });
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
      els.forEach((el, i) => {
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
                const d = doc.data();
                if (d && Array.isArray(d.posts)) {
                  // ಖಾಲಿ ಪೋಸ್ಟ್ ಮಾತ್ರ ಇದ್ದರೆ ಮತ್ತು ಈಗಾಗಲೇ Redis ನಲ್ಲಿ ಡೇಟಾ ಇದ್ದರೆ ಓವರ್‌ರೈಟ್ ಮಾಡಬೇಡಿ
                  const hasRealPost = d.posts.some(
                    (p) => p && ((p.text && p.text.trim()) || p.img || p.megaLink || (p.comments && p.comments.length))
                  );
                  if (!hasRealPost && foundInRedis) return;

                  window.cachedPosts = d.posts;
                  postsLoadedOnce = true;
                  if (USE_REDIS && !foundInRedis && hasRealPost) {
                    redisSet(REDIS_POSTS_KEY, d.posts);
                  }
                  if (typeof window.renderPosts === "function") window.renderPosts();
                }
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
