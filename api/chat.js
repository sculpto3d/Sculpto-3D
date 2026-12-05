import OpenAI from "openai";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "10mb",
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

    const hasValidImage =
      typeof imageBase64 === "string" && imageBase64.startsWith("data:image/");

    const systemPrompt = `Sei l'assistente ufficiale di Sculpto3D per statuette 3D personalizzate in vinile stile Funko Pop classico (figura intera in piedi di fronte su base circolare, testa grande squadrata con angoli arrotondati, occhi neri tondi minimali, corpo compatto, capelli scolpiti).
Quando ricevi una foto, analizza con precisione i tratti visibili (acconciatura, occhiali, espressione, abbigliamento) e rispondi in italiano confermando le modifiche richieste dall'utente.`;

    const apiMessages = [{ role: "system", content: systemPrompt }];

    safeMessages.forEach((msg, idx) => {
      if (idx === 0 && msg.role === "user" && hasValidImage) {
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

    // 1. Risposta chat testuale
    let reply = "";
    try {
      const completion = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: apiMessages,
        max_tokens: 450,
      });
      reply = completion.choices?.[0]?.message?.content || "Modifica registrata.";
    } catch (chatErr) {
      const status = chatErr?.status || chatErr?.statusCode || 500;
      const msg = chatErr?.error?.message || chatErr?.message || String(chatErr);
      return res.status(500).json({
        error: `Errore Chat [HTTP ${status}]: ${msg}`,
      });
    }

    // 2. Generazione bozza immagine con gpt-image-1
    let draftImageUrl = null;
    if (generateVisualDraft) {
      try {
        const imgPrompt = `Studio catalog product photo of a single collectible vinyl figurine in classic Funko Pop style, full body standing front-facing on a round base, oversized rounded square head, classic black round eyes, compact small body, sculpted matte vinyl hair and outfit, clean light gray studio background. Details & customization: ${lastUserMessage}`;

        const imgRes = await openai.images.generate({
          model: "gpt-image-1",
          prompt: imgPrompt,
          size: "1024x1024",
        });

        const b64 = imgRes.data?.[0]?.b64_json;
        const url = imgRes.data?.[0]?.url;
        if (b64) {
          draftImageUrl = `data:image/png;base64,${b64}`;
        } else if (url) {
          draftImageUrl = url;
        } else {
          reply += "\n\n⚠️ Immagine non restituita dal modello.";
        }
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
