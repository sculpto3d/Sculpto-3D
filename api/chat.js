import OpenAI from "openai";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "10mb",
    },
  },
};

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Metodo non consentito" });
  }

  try {
    const { messages, imageBase64, generateVisualDraft } = req.body;

    const systemPrompt = `Sei l'assistente ufficiale di Sculpto3D, uno studio specializzato nella creazione di statuette 3D personalizzate partendo da foto reali.
Il tuo compito:
1. Analizzare la foto caricata dal cliente (posa, abbigliamento, colori, accessori, espressione).
2. Rispondere in italiano in modo chiaro, amichevole e professionale, confermando le modifiche richieste (es. cambio colore maglia, aggiunta dettagli, stile statuetta).
3. Riassumere sempre alla fine in 2 righe le specifiche aggiornate della statuetta per la produzione.
4. Se l'utente chiede una bozza visiva o conferma una modifica estetica, prepara una descrizione dettagliata della statuetta finale.`;

    const apiMessages = [{ role: "system", content: systemPrompt }];

    messages.forEach((msg, idx) => {
      // Allega l'immagine al primo messaggio utente se presente
      if (idx === 0 && msg.role === "user" && imageBase64) {
        apiMessages.push({
          role: "user",
          content: [
            { type: "text", text: msg.content || "Ecco la foto della mia statuetta, vorrei una bozza." },
            {
              type: "image_url",
              image_url: { url: imageBase64 },
            },
          ],
        });
      } else {
        apiMessages.push({
          role: msg.role,
          content: msg.content,
        });
      }
    });

    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: apiMessages,
      max_tokens: 500,
    });

    const reply = completion.choices[0].message.content;
    let draftImageUrl = null;

    // Se richiesto, genera una bozza visiva della statuetta modificata
    if (generateVisualDraft) {
      const promptBuilder = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          ...apiMessages,
          { role: "assistant", content: reply },
          {
            role: "user",
            content:
              "Scrivi solo un prompt in inglese (max 60 parole) per generare il render 3D da studio di questa statuetta collezionabile su base circolare, includendo soggetto della foto e tutte le modifiche richieste finora (colori, abiti, dettagli). Nessun altro testo.",
          },
        ],
        max_tokens: 120,
      });

      const imagePrompt = promptBuilder.choices[0].message.content;

      const imageResponse = await openai.images.generate({
        model: "dall-e-3",
        prompt: `3D collectible figurine studio product render on a clean circular pedestal, soft studio lighting, high detail resin finish: ${imagePrompt}`,
        size: "1024x1024",
        quality: "standard",
        n: 1,
      });

      draftImageUrl = imageResponse.data[0].url;
    }

    return res.status(200).json({ reply, draftImageUrl });
  } catch (error) {
    console.error("Errore API:", error);
    return res.status(500).json({
      error: "Errore nella comunicazione con OpenAI. Controlla la API Key su Vercel.",
    });
  }
}
