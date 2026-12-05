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
      error: "Variabile OPENAI_API_KEY vuota o assente su Vercel.",
    });
  }

  const openai = new OpenAI({ apiKey });

  try {
    const { messages, imageBase64, generateVisualDraft } = req.body || {};
    const lastUserMessage =
      (messages && messages.length > 0 ? messages[messages.length - 1].content : "") ||
      "Analizza questa foto per la statuetta.";

    const userContent = imageBase64
      ? [
          { type: "text", text: lastUserMessage },
          { type: "image_url", image_url: { url: imageBase64 } },
        ]
      : lastUserMessage;

    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content:
            "Sei l'assistente di Sculpto3D. Rispondi in italiano in modo conciso per configurare una statuetta in vinile stile Funko Pop classico (testa grande squadrata con angoli arrotondati, occhi tondi neri, corpo compatto). Conferma le modifiche richieste dall'utente.",
        },
        { role: "user", content: userContent },
      ],
      max_tokens: 300,
    });

    const reply = completion.choices?.[0]?.message?.content || "Risposta vuota da OpenAI.";
    let draftImageUrl = null;

    if (generateVisualDraft) {
      const img = await openai.images.generate({
        model: "dall-e-3",
        prompt: `Classic Funko Pop vinyl figurine studio product photo, full body standing front-facing on round base, oversized rounded square head, black round eyes, compact body: ${lastUserMessage}`,
        size: "1024x1024",
        quality: "standard",
        n: 1,
      });
      draftImageUrl = img.data?.[0]?.url || null;
    }

    return res.status(200).json({ reply, draftImageUrl });
  } catch (err) {
    const status = err?.status || err?.statusCode || 500;
    const detail =
      err?.error?.message ||
      err?.message ||
      String(err);

    return res.status(500).json({
      error: `[HTTP ${status}] ${detail}`,
    });
  }
}
