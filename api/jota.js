/* Proxy Serverless do Mentor JOTA (Vercel) — Protege a GEMINI_API_KEY */
module.exports = async function handler(req, res) {
  const origin = req.headers.origin || "";
  const isAllowed =
    origin === "https://faguiar01.github.io" ||
    origin === "https://portal-ensino.vercel.app" ||
    /^https:\/\/portal-ensino-[a-z0-9-]+\.vercel\.app$/.test(origin) ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

  if (isAllowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  // Teste rápido abrindo https://portal-ensino.vercel.app/api/jota no navegador
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      status: "Mentor JOTA API ativa",
      hasKey: Boolean(process.env.GEMINI_API_KEY)
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método não permitido" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY não configurada na Vercel" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const { historico = [], systemPrompt = "" } = body;

    // Normaliza o histórico: começa sempre com "user" e alterna papéis sem duplicar
    const contents = [];
    for (const m of historico.slice(-12)) {
      const role = m.role === "user" ? "user" : "model";
      const text = String(m.text || "").trim();
      if (!text) continue;
      if (contents.length === 0 && role === "model") continue;

      const last = contents[contents.length - 1];
      if (last && last.role === role) {
        last.parts[0].text += "\n" + text;
      } else {
        contents.push({ role, parts: [{ text }] });
      }
    }

    if (contents.length === 0) {
      return res.status(400).json({ error: "Mensagem vazia" });
    }

    const modelo = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const upstream = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: String(systemPrompt) }] },
        contents,
        generationConfig: { temperature: 0.55, maxOutputTokens: 340 }
      })
    });

    if (!upstream.ok) {
      const errDetail = await upstream.text();
      return res.status(upstream.status).json({ error: "Falha no modelo", detail: errDetail });
    }

    const data = await upstream.json();
    const resposta = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!resposta) {
      return res.status(502).json({ error: "Resposta vazia do modelo" });
    }

    return res.status(200).json({ resposta });
  } catch (err) {
    return res.status(500).json({ error: "Erro interno no proxy", detail: err.message });
  }
};