import { put } from "@vercel/blob";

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

  try {
    const { imageUrl, draftNumber = 1, style = "funko_pop" } = req.body || {};

    if (!imageUrl || typeof imageUrl !== "string") {
      return res.status(400).json({ error: "Immagine bozza mancante" });
    }

    let buffer;
    let contentType = "image/png";

    const dataUriMatch = imageUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (dataUriMatch) {
      contentType = dataUriMatch[1];
      buffer = Buffer.from(dataUriMatch[2], "base64");
    } else if (/^https?:\/\//i.test(imageUrl)) {
      const fetched = await fetch(imageUrl);
      if (!fetched.ok) {
        return res.status(400).json({ error: "Impossibile scaricare l'immagine remota" });
      }
      contentType = fetched.headers.get("content-type") || "image/png";
      const arrayBuf = await fetched.arrayBuffer();
      buffer = Buffer.from(arrayBuf);
    } else {
      return res.status(400).json({ error: "Formato immagine non supportato" });
    }

    const ext = contentType.includes("jpeg") || contentType.includes("jpg") ? "jpg" : "png";
    const cleanStyle = String(style || "bozza").replace(/[^a-zA-Z0-9_-]/g, "_");
    const filename = `bozze/bozza-${draftNumber}-${cleanStyle}-${Date.now()}.${ext}`;

    const blob = await put(filename, buffer, {
      access: "public",
      contentType,
      addRandomSuffix: true,
    });

    return res.status(200).json({ url: blob.url });
  } catch (err) {
    return res.status(500).json({
      error: `Errore upload bozza: ${err?.message || String(err)}`,
    });
  }
}
