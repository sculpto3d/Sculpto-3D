import OpenAI from "openai";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "8mb",
    },
  },
};

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const FUNKO_STYLE_RULES = `
Stile fisso obbligatorio della statuetta Sculpto3D:
- Statuetta collezionabile in vinile in stile Funko Pop classico, foto da catalogo su sfondo neutro/studio pulito.
- Figura intera, in piedi e di fronte, su base circolare nera o neutra.
- Testa grande e squadrata con angoli arrotondati, occhi neri tondi minimali in stile Funko Pop, naso piccolo stilizzato.
- Corpo piccolo e compatto con mani e piedi semplificati.
- Capelli, barba, abbigliamento e accessori scolpiti con texture vinile opaca.
`.trim();

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Metodo non consentito" });
  }

  try {
    const { messages, imageBase64, generateVisualDraft } = req.body || {};

    const systemPrompt = `Sei l'assistente ufficiale di Sculpto3D per statuette 3D personalizzate in vinile stile Funko Pop classico.
${FUNKO_STYLE_RULES}

Rispondi in italiano confermando le modifiche richieste (colori, abiti, accessori) e chiudi SEMPRE la risposta aggiungendo alla fine, su una nuova riga, il tag:
PROMPT_EN: [descrizione dettagliata in inglese max 45 parole della persona nella foto, capelli, tratti e tutte le modifiche richieste]`;

    const apiMessages = [{ role: "system", content: systemPrompt }];

    (messages || []).forEach((msg, idx) => {
      if (idx === 0 && msg.role === "user" && imageBase64) {
        apiMessages.push({
          role: "user",
          content: [
            {
              type: "text",
              text: msg.content || "Analizza questa foto per creare una bozza della statuetta.",
            },
            {
              type: "image_url",
              image_url: { url: imageBase64 },
            },
          ],
        });
      } else {
        apiMessages.push({ role: msg.role, content: msg.content });
      }
    });

    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: apiMessages,
      max_tokens: 450,
    });

    const fullText = completion.choices[0]?.message?.content || "";
    const parts = fullText.split("PROMPT_EN:");
    const cleanReply = parts[0].trim();
    const englishSubject = (parts[1] || "custom person figurine with casual outfit").trim();

    let draftImageUrl = null;
    let imageErrorNote = "";

    if (generateVisualDraft) {
      try {
        const imageResponse = await openai.images.generate({
          model: "dall-e-3",
          prompt: `Studio catalog product photo of a single vinyl collectible figurine in classic Funko Pop style, full body standing front-facing on a round base, oversized square head with rounded corners, black round button eyes, compact small body, sculpted matte vinyl hair and clothes, light gray studio background: ${englishSubject}`,
          size: "1024x1024",
          quality: "standard",
          n: 1,
        });

        draftImageUrl = imageResponse.data?.[0]?.url || null;
      } catch (imgErr) {
        imageErrorNote = `\n\n⚠️ Immagine non generata: ${imgErr?.message || "errore OpenAI"}`;
      }
    }

    return res.status(200).json({
      reply: cleanReply + imageErrorNote,
      draftImageUrl,
    });
  } catch (error) {
    return res.status(500).json({
      error: error?.message || "Errore nella comunicazione con OpenAI.",
    });
  }
}
