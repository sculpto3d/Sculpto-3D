import OpenAI, { toFile } from "openai";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "8mb",
    },
  },
};

function base64ToFile(dataUrl, filename = "reference.jpg") {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  const mimeType = match[1];
  const buffer = Buffer.from(match[2], "base64");
  return toFile(buffer, filename, { type: mimeType });
}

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
      "Crea una bozza per la statuetta.";

    const hasValidImage =
      typeof imageBase64 === "string" && imageBase64.startsWith("data:image/");

    const systemPrompt = `Sei l'assistente ufficiale di Sculpto3D per statuette in vinile stile Funko Pop classico (figura intera in piedi e di fronte su base circolare, testa grande squadrata con angoli arrotondati, occhi neri tondi minimali, corpo compatto, capelli scolpiti).
Analizza la foto quando presente (descrivendo con precisione tratti visibili come taglio/colore capelli, barba/baffi, occhiali, espressione, abiti e accessori senza mai inventare abiti o oggetti assenti), conferma in modo chiaro e conciso in italiano le modifiche richieste e chiudi con un breve riepilogo delle specifiche.`;

    const apiMessages = [{ role: "system", content: systemPrompt }];

    safeMessages.forEach((msg, idx) => {
      if (idx === 0 && msg.role === "user" && hasValidImage) {
        apiMessages.push({
          role: "user",
          content: [
            { type: "text", text: msg.content || "Analizza questa foto per la statuetta." },
            { type: "image_url", image_url: { url: imageBase64 } },
          ],
        });
      } else if (msg?.role && msg?.content) {
        apiMessages.push({ role: msg.role, content: msg.content });
      }
    });

    const chatModels = ["gpt-6-luna", "gpt-6.1-terra", "gpt-4o-mini"];
    let reply = "";
    let chatErrFinal = null;

    for (const model of chatModels) {
      try {
        const completion = await openai.chat.completions.create({
          model,
          messages: apiMessages,
          max_tokens: 450,
        });
        reply = completion.choices?.[0]?.message?.content || "Modifica registrata.";
        chatErrFinal = null;
        break;
      } catch (err) {
        chatErrFinal = err;
      }
    }

    if (chatErrFinal) {
      const status = chatErrFinal?.status || chatErrFinal?.statusCode || 500;
      const detail =
        chatErrFinal?.error?.message || chatErrFinal?.message || String(chatErrFinal);
      return res.status(500).json({ error: `Errore Chat [HTTP ${status}]: ${detail}` });
    }

    let draftImageUrl = null;
    if (generateVisualDraft) {
      const imageModels = [
        "gpt-image-2.6-sunburst",
        "gpt-image-2.6-flare",
        "gpt-image-2.5-sunburst-2026-09-08",
        "gpt-image-2.5-flare-2026-09-08",
        "gpt-image-2.5-flare",
        "gpt-image-2.5-sunburst",
        "gpt-image-2",
        "gpt-image-2-2026-04-21",
        "gpt-image-1.5",
        "gpt-image-1",
        "gpt-image-1-mini",
        "dall-e-3",
      ];

      const cleanReplySummary = reply.replace(/\s+/g, " ").slice(0, 550);
      const promptImg = `Studio catalog product photo of a single collectible vinyl figurine in classic Funko Pop style, full body standing front-facing on a circular base, oversized rounded square head, classic black round eyes, compact small body, sculpted matte vinyl hair and outfit, clean light gray studio background. Keep exact likeness, hair, facial hair, glasses, and outfit from the reference and conversation. User request: ${lastUserMessage}. Design specs: ${cleanReplySummary}`;

      let imgErrorText = "";
      const refFile = hasValidImage ? await base64ToFile(imageBase64) : null;

      for (const imgModel of imageModels) {
        try {
          let imgRes = null;

          if (refFile && typeof openai.images?.edit === "function") {
            try {
              imgRes = await openai.images.edit({
                model: imgModel,
                image: refFile,
                prompt: promptImg,
                size: "1024x1024",
              });
            } catch (_) {
              imgRes = null;
            }
          }

          if (!imgRes) {
            imgRes = await openai.images.generate({
              model: imgModel,
              prompt: promptImg,
              size: "1024x1024",
            });
          }

          const b64 = imgRes?.data?.[0]?.b64_json;
          const url = imgRes?.data?.[0]?.url;

          if (b64) {
            draftImageUrl = `data:image/png;base64,${b64}`;
            break;
          } else if (url) {
            draftImageUrl = url;
            break;
          }
        } catch (imgErr) {
          imgErrorText = `${imgModel}: ${imgErr?.error?.message || imgErr?.message || String(imgErr)}`;
        }
      }

      if (!draftImageUrl && imgErrorText) {
        reply += `\n\n⚠️ Foto non generata dall'API: ${imgErrorText}`;
      }
    }

    return res.status(200).json({ reply, draftImageUrl });
  } catch (err) {
    return res.status(500).json({ error: `Errore server: ${err?.message || String(err)}` });
  }
}
