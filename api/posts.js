export default async function handler(req, res) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  const key = "ramana:nimma-posts";

  if (!url || !token) {
    return res.status(500).json({ error: "Missing Upstash env vars" });
  }

  try {
    if (req.method === "GET") {
      const r = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(["GET", key]),
      });
      const data = await r.json();
      const posts = typeof data.result === "string" ? JSON.parse(data.result) : data.result || [];
      return res.status(200).json({ posts });
    }

    if (req.method === "POST") {
      const posts = Array.isArray(req.body?.posts) ? req.body.posts : [];
      const r = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(["SET", key, JSON.stringify(posts)]),
      });
      const data = await r.json();
      return res.status(200).json({ ok: data?.result === "OK", count: posts.length });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return res.status(500).json({ error: "Redis proxy error" });
  }
}
