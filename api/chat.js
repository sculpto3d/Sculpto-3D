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
      "Crea una bozza per la statuetta.";

    const hasValidImage =
      typeof imageBase64 === "string" && imageBase64.startsWith("data:image/");

    const systemPrompt = `Sei l'assistente ufficiale di Sculpto3D per statuette in vinile stile Funko Pop classico (figura intera in piedi e di fronte su base circolare, testa grande squadrata con angoli arrotondati, occhi neri tondi minimali, corpo compatto, capelli scolpiti).
Analizza la foto quando presente, conferma in modo chiaro e conciso in italiano le modifiche richieste (colori, abiti, accessori, posa, base) e chiudi con un breve riepilogo delle specifiche.`;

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
          max_tokens: 400,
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
      const imageModels = ["gpt-image-1.5", "gpt-image-1", "gpt-image-1-mini", "dall-e-3"];
      const promptImg = `Studio catalog product photo of a single collectible vinyl figurine in classic Funko Pop style, full body standing front-facing on a circular base, oversized rounded square head, classic black round eyes, compact small body, sculpted matte vinyl hair and outfit, clean light gray studio background. Details: ${lastUserMessage}`;

      let imgErrorText = "";
      for (const imgModel of imageModels) {
        try {
          const imgRes = await openai.images.generate({
            model: imgModel,
            prompt: promptImg,
            size: "1024x1024",
          });

          const b64 = imgRes.data?.[0]?.b64_json;
          const url = imgRes.data?.[0]?.url;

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
function appendMessage(text, sender, draftUrl = null) {
  const div = document.createElement("div");
  div.className = `msg ${sender}`;
  div.textContent = text;

  if (draftUrl) {
    const img = document.createElement("img");
    img.src = draftUrl;
    img.className = "draft";
    img.alt = "Bozza Statuetta 3D";
    img.style.maxWidth = "280px";
    img.style.width = "100%";
    img.style.borderRadius = "10px";
    img.style.marginTop = "8px";
    img.style.display = "block";

    const dl = document.createElement("a");
    dl.href = draftUrl;
    dl.download = "bozza-statuetta-sculpto3d.png";
    dl.textContent = "⬇️ Scarica foto";
    dl.style.display = "inline-block";
    dl.style.marginTop = "8px";
    dl.style.padding = "6px 12px";
    dl.style.background = "#10b981";
    dl.style.color = "#052319";
    dl.style.borderRadius = "8px";
    dl.style.fontWeight = "700";
    dl.style.textDecoration = "none";

    div.appendChild(img);
    div.appendChild(dl);
  }

  chatBox.appendChild(div);
  chatBox.scrollTop = chatBox.scrollHeight;
  return div;
}
