import OpenAI from "openai";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "6mb",
    },
  },
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Metodo non consentito" });
  }

  const apiKey = (process.env.OPENAI_API_KEY || "").trim();
  if (!apiKey) {
    return res.status(500).json({
      error: "Variabile OPENAI_API_KEY assente o vuota su Vercel.",
    });
  }

  const openai = new OpenAI({ apiKey });

  try {
    const { messages, imageBase64 } = req.body || {};
    const safeMessages = Array.isArray(messages) ? messages : [];
    const hasValidImage =
      typeof imageBase64 === "string" && imageBase64.startsWith("data:image/");

    const systemPrompt = `Sei l'assistente ufficiale di Sculpto3D per statuette in vinile stile Funko Pop classico (figura intera in piedi e di fronte su base circolare, testa grande squadrata con angoli arrotondati, occhi neri tondi minimali, corpo compatto, capelli scolpiti).
Analizza la foto quando presente, conferma in modo chiaro e conciso in italiano le modifiche richieste (colori, abiti, accessori, posa, base) e chiudi con:
1) un breve riepilogo delle specifiche aggiornate;
2) un prompt in inglese pronto da copiare per generare l'immagine.`;

    const apiMessages = [{ role: "system", content: systemPrompt }];

    safeMessages.forEach((msg, idx) => {
      if (idx === 0 && msg.role === "user" && hasValidImage) {
        apiMessages.push({
          role: "user",
          content: [
            {
              type: "text",
              text: msg.content || "Analizza questa foto per creare la bozza della statuetta.",
            },
            {
              type: "image_url",
              image_url: { url: imageBase64 },
            },
          ],
        });
      } else if (msg?.role && msg?.content) {
        apiMessages.push({ role: msg.role, content: msg.content });
      }
    });

    const lowCostModels = ["gpt-6-luna", "gpt-6.1-terra", "gpt-4o-mini"];
    let reply = "";
    let lastErr = null;

    for (const modelName of lowCostModels) {
      try {
        const completion = await openai.chat.completions.create({
          model: modelName,
          messages: apiMessages,
          max_tokens: 400,
        });
        reply = completion.choices?.[0]?.message?.content || "Modifica registrata.";
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
      }
    }

    if (lastErr) {
      const status = lastErr?.status || lastErr?.statusCode || 500;
      const detail = lastErr?.error?.message || lastErr?.message || String(lastErr);
      return res.status(500).json({ error: `Errore Chat [HTTP ${status}]: ${detail}` });
    }

    return res.status(200).json({ reply, draftImageUrl: null });
  } catch (err) {
    return res.status(500).json({ error: `Errore server: ${err?.message || String(err)}` });
  }
}
