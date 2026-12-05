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

const FOUR_ANGLE_LAYOUT =
  "Single cohesive 2x2 grid turnaround sheet on a clean light gray studio background showing the EXACT SAME figurine from 4 angles for a 360-degree view: top-left front view, top-right right side profile view, bottom-left back view, bottom-right left side profile view. Keep identical character likeness, hairstyle, facial hair, glasses, outfit, accessories, colors, proportions, and circular base across all 4 panels, with no text labels or watermarks.";

function buildStyleScript(style, lastUserMessage, cleanReplySummary) {
  const normalized = (style || "funko_pop").toLowerCase();

  if (normalized === "caricatura_semirealistica") {
    return {
      label: "Caricatura semirealistica",
      systemNote:
        "Stile richiesto: caricatura semirealistica (tratti espressivi accentuati ma realistici, texture credibili, proporzioni leggermente stilizzate, base elegante) presentata su layout a 4 angolazioni (fronte, lato destro, retro, lato sinistro) per una vista a 360°.",
      prompt: `Studio product turnaround render of a collectible 3D semi-realistic caricature figurine standing on a circular display base, expressive stylized facial proportions while keeping strong likeness, natural skin and fabric textures. ${FOUR_ANGLE_LAYOUT} User request: ${lastUserMessage}. Specs: ${cleanReplySummary}`,
    };
  }

  if (normalized === "funko_pet") {
    return {
      label: "Funko Pet",
      systemNote:
        "Stile richiesto: Funko Pet (statuetta in vinile stile Funko Pop dedicata a un animale domestico, testa grande, occhi tondi neri, corpo compatto su base circolare) presentata su layout a 4 angolazioni (fronte, lato destro, retro, lato sinistro) per una vista a 360°.",
      prompt: `Studio catalog turnaround photo of a single collectible vinyl pet figurine in classic Funko Pop style on a circular base, oversized stylized head, classic black round eyes, compact vinyl body, sculpted fur and collar/accessories. ${FOUR_ANGLE_LAYOUT} User request: ${lastUserMessage}. Specs: ${cleanReplySummary}`,
    };
  }

  return {
    label: "Funko Pop",
    systemNote:
      "Stile richiesto: Funko Pop classico (figura intera in piedi su base circolare, testa grande squadrata con angoli arrotondati, occhi neri tondi minimali, corpo compatto, capelli scolpiti) presentata su layout a 4 angolazioni (fronte, lato destro, retro, lato sinistro) per una vista a 360°.",
    prompt: `Studio catalog turnaround photo of a single collectible vinyl figurine in classic Funko Pop style on a circular base, oversized rounded square head, classic black round eyes, compact small body, sculpted matte vinyl hair and outfit. ${FOUR_ANGLE_LAYOUT} User request: ${lastUserMessage}. Specs: ${cleanReplySummary}`,
  };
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
    const { messages, imageBase64, generateVisualDraft, style } = req.body || {};
    const safeMessages = Array.isArray(messages) ? messages : [];
    const lastUserMessage =
      (safeMessages.length > 0 ? safeMessages[safeMessages.length - 1].content : "") ||
      "Crea una bozza per la statuetta.";

    const hasValidImage =
      typeof imageBase64 === "string" && imageBase64.startsWith("data:image/");

    const styleConfig = buildStyleScript(style, lastUserMessage, "");

    const systemPrompt = `Sei l'assistente ufficiale di Sculpto3D per statuette personalizzate.
${styleConfig.systemNote}
Analizza la foto quando presente (descrivendo tratti visibili, colori, accessori, posa e base senza inventare elementi assenti), conferma in italiano le modifiche richieste e chiudi con un breve riepilogo.`;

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

      const cleanReplySummary = reply.replace(/\s+/g, " ").slice(0, 500);
      const { prompt: promptImg } = buildStyleScript(style, lastUserMessage, cleanReplySummary);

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

    return res.status(200).json({ reply, draftImageUrl, style: styleConfig.label });
  } catch (err) {
    return res.status(500).json({ error: `Errore server: ${err?.message || String(err)}` });
  }
}
