export default async function handler(req, res) {
  const allowedOrigins = [
    "https://faguiar01.github.io",
    "http://localhost:5500",
    "http://127.0.0.1:5500"
  ];
  const origin = req.headers.origin;
  if (allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método não permitido" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY não configurada no servidor" });
  }

  try {
    const { historico = [], systemPrompt = "" } = req.body || {};
    const contents = historico.slice(-12).map((m) => ({
      role: m.role === "user" ? "user" : "model",
      parts: [{ text: String(m.text || "") }]
    }));

    // Ajuste o modelo conforme a disponibilidade ativa no seu projeto do Google AI Studio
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
      return res.status(upstream.status).json({ error: "Falha na consulta ao modelo" });
    }

    const data = await upstream.json();
    const resposta = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!resposta) {
      return res.status(502).json({ error: "Resposta vazia do modelo" });
    }

    return res.status(200).json({ resposta });
  } catch (err) {
    return res.status(500).json({ error: "Erro interno no proxy do Mentor JOTA" });
  }
}