/* Proxy Serverless do Mentor JOTA (Vercel) — Protege a GEMINI_API_KEY */
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  const parsedUrl = new URL(req.url || "/", "http://localhost");
  const isTeste = parsedUrl.searchParams.get("teste") === "1";

  // Status simples: /api/jota | Teste real na IA: /api/jota?teste=1
  if (req.method === "GET" && !isTeste) {
    return res.status(200).json({
      ok: true,
      status: "Mentor JOTA API ativa",
      hasKey: Boolean(apiKey)
    });
  }

  if (req.method !== "POST" && !isTeste) {
    return res.status(405).json({ error: "Método não permitido" });
  }

  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY não configurada na Vercel" });
  }

  try {
    let contents = [];
    let systemPrompt = "Você é o Mentor JOTA do SENAI/SC. Responda em 1 frase curta de teste.";

    if (isTeste) {
      contents = [{ role: "user", parts: [{ text: "Olá Mentor JOTA, confirme se você está online." }] }];
    } else {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
      const { historico = [], systemPrompt: sp = "" } = body;
      if (sp) systemPrompt = String(sp);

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
    }

    if (contents.length === 0) {
      return res.status(400).json({ error: "Mensagem vazia" });
    }

    const modelos = [
      process.env.GEMINI_MODEL || "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
      "gemini-2.0-flash"
    ];

    let ultimoStatus = 500;
    let ultimoErro = "Falha desconhecida";

    for (const modelo of modelos) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const upstream = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: { temperature: 0.55, maxOutputTokens: 1024 }
        })
      });

      if (!upstream.ok) {
        ultimoStatus = upstream.status;
        ultimoErro = await upstream.text();
        continue;
      }

      const data = await upstream.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const resposta = parts
        .filter((p) => p && typeof p.text === "string" && !p.thought)
        .map((p) => p.text)
        .join("\n")
        .trim();

      if (resposta) {
        return res.status(200).json({ ok: true, modelo, resposta });
      }

      ultimoStatus = 502;
      ultimoErro = JSON.stringify(data);
    }

    return res.status(ultimoStatus).json({
      ok: false,
      error: `Falha nos modelos (${ultimoStatus})`,
      detail: ultimoErro.slice(0, 400)
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: "Erro interno no proxy", detail: err.message });
  }
};