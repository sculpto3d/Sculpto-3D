import OpenAI from "openai";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "8mb",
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
    const { messages, imageBase64, generateVisualDraft } = req.body || {};
    const safeMessages = Array.isArray(messages) ? messages : [];
    const lastUserMessage =
      (safeMessages.length > 0 ? safeMessages[safeMessages.length - 1].content : "") ||
      "Analizza questa foto per creare una bozza della statuetta.";

    const systemPrompt = `Sei l'assistente ufficiale di Sculpto3D per statuette 3D personalizzate in vinile stile Funko Pop classico (figura intera in piedi di fronte su base circolare, testa grande squadrata con angoli arrotondati, occhi neri tondi minimali, corpo compatto, capelli scolpiti).
Rispondi in italiano in modo chiaro, amichevole e sintetico, confermando tutte le modifiche richieste (es. colore maglia, accessori, posa) e chiudendo con un breve riepilogo delle specifiche.`;

    const apiMessages = [{ role: "system", content: systemPrompt }];

    safeMessages.forEach((msg, idx) => {
      if (idx === 0 && msg.role === "user" && imageBase64) {
        apiMessages.push({
          role: "user",
          content: [
            {
              type: "text",
              text: msg.content || "Analizza questa foto per la statuetta.",
            },
            {
              type: "image_url",
              image_url: { url: imageBase64 },
            },
          ],
        });
      } else if (msg?.role && msg?.content) {
        apiMessages.push({
          role: msg.role,
          content: msg.content,
        });
      }
    });

    // 1. Risposta chat testuale (sempre prioritaria)
    let reply = "";
    try {
      const completion = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: apiMessages,
        max_tokens: 400,
      });
      reply = completion.choices?.[0]?.message?.content || "Modifica registrata.";
    } catch (chatErr) {
      const status = chatErr?.status || chatErr?.statusCode || 500;
      const msg = chatErr?.error?.message || chatErr?.message || String(chatErr);
      return res.status(500).json({
        error: `Errore Chat [HTTP ${status}]: ${msg}`,
      });
    }

    // 2. Generazione bozza immagine (se spuntata)
    let draftImageUrl = null;
    if (generateVisualDraft) {
      try {
        const imgPrompt = `Studio catalog product photo of a single collectible vinyl figurine in classic Funko Pop style, full body standing front-facing on a round base, oversized rounded square head, classic black round eyes, compact small body, sculpted matte vinyl hair and outfit, clean light gray studio background. Requested customization: ${lastUserMessage}`;

        const imgRes = await openai.images.generate({
          model: "dall-e-3",
          prompt: imgPrompt,
          size: "1024x1024",
          quality: "standard",
          n: 1,
        });

        draftImageUrl = imgRes.data?.[0]?.url || null;
      } catch (imgErr) {
        const imgStatus = imgErr?.status || imgErr?.statusCode || "";
        const imgMsg = imgErr?.error?.message || imgErr?.message || String(imgErr);
        reply += `\n\n⚠️ Immagine non generata ${imgStatus ? `[HTTP ${imgStatus}]` : ""}: ${imgMsg}`;
      }
    }

    return res.status(200).json({ reply, draftImageUrl });
  } catch (err) {
    return res.status(500).json({
      error: `Errore server: ${err?.message || String(err)}`,
    });
  }
}
