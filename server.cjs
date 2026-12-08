const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { MercadoPagoConfig, Preference } = require("mercadopago");
const { createClient } = require("@supabase/supabase-js");
const OpenAI = require("openai");
const ffmpegPath = require("ffmpeg-static");
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");
const os = require("os");
const multer = require("multer");

dotenv.config();

const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const mercadoPagoClient = new MercadoPagoConfig({
  accessToken: process.env.MERCADOPAGO_ACCESS_TOKEN,
});

const preferenceClient = new Preference(mercadoPagoClient);
const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

const app = express();
app.use(express.json());

const uploadAudioClone = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 16 * 1024 * 1024, files: 2 },
  fileFilter: (req, file, cb) => {
    if (file.fieldname === "clip" && file.mimetype?.startsWith("audio/")) return cb(null, true);
    if (file.fieldname === "foto" && ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) return cb(null, true);
    cb(new Error("Formato de arquivo n?o permitido."));
  },
});

const PORT = Number(process.env.PORT) || 3010;
const PACOTES_CREDITOS = {
  credito1: {
    titulo: "1 cr\u00e9dito",
    creditos: 1,
    valor: 4.90,
  },
  credito10: {
    titulo: "10 cr\u00e9ditos",
    creditos: 10,
    valor: 19.90,
  },
  credito50: {
    titulo: "50 cr\u00e9ditos",
    creditos: 50,
    valor: 69.90,
  },
  credito100: {
    titulo: "100 cr\u00e9ditos",
    creditos: 100,
    valor: 119.90,
  },
};
app.post("/api/criar-pagamento", async (req, res) => {
  try {
    const { pacote } = req.body;

    const pacoteSelecionado = PACOTES_CREDITOS[pacote];

    if (!pacoteSelecionado) {
      return res.status(400).json({
        erro: "Pacote de crÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©ditos invÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡lido.",
      });
    }

    const authHeader = req.headers.authorization || "";

    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        erro: "UsuÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡rio nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o autenticado.",
      });
    }

    const accessToken = authHeader.replace("Bearer ", "");

    const {
      data: { user },
      error: erroUsuario,
    } = await supabaseAdmin.auth.getUser(accessToken);

    if (erroUsuario || !user) {
      return res.status(401).json({
        erro: "SessÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o do usuÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡rio invÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡lida.",
      });
    }

    const preference = await preferenceClient.create({
      body: {
        items: [
          {
            title: pacoteSelecionado.titulo,
            quantity: 1,
            currency_id: "BRL",
            unit_price: pacoteSelecionado.valor,
          },
        ],

        external_reference: `${user.id}|${pacote}`,

        metadata: {
          user_id: user.id,
          pacote: pacote,
          creditos: pacoteSelecionado.creditos,
        },
      },
    });

    return res.json({
      id: preference.id,
      init_point: preference.init_point,
    });
  } catch (erro) {
    console.error("Erro ao criar pagamento:", erro);

    return res.status(500).json({
      erro: "NÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­vel criar o pagamento.",
    });
  }
});

// =====================================================
// WEBHOOK MERCADO PAGO - PAYMENT + ORDER
// =====================================================
// Esta aplicaÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o usa Checkout Pro pela API de PreferÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âªncias
// (/checkout/preferences). Para esse fluxo, o evento correto
// ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â© "Pagamentos" (tÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â³pico payment). Mantemos suporte a "order"
// tambÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©m para compatibilidade futura.
// O mesmo pagamento nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o pode gerar crÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©ditos duas vezes porque
// o Supabase controla mercado_pago_id como UNIQUE.

function extrairAssinaturaMercadoPago(xSignature) {
  const resultado = { ts: null, v1: null };

  if (!xSignature || typeof xSignature !== "string") {
    return resultado;
  }

  for (const parte of xSignature.split(",")) {
    const [chave, ...resto] = parte.split("=");
    if (!chave || !resto.length) continue;

    const valor = resto.join("=").trim();
    const chaveLimpa = chave.trim();

    if (chaveLimpa === "ts") resultado.ts = valor;
    if (chaveLimpa === "v1") resultado.v1 = valor;
  }

  return resultado;
}

function validarAssinaturaMercadoPago(req, dataId) {
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;

  if (!secret) {
    throw new Error(
      "MERCADOPAGO_WEBHOOK_SECRET nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o configurada no servidor."
    );
  }

  const xSignature = req.headers["x-signature"];
  const xRequestId = req.headers["x-request-id"];

  if (!xSignature || !xRequestId || !dataId) {
    return false;
  }

  const { ts, v1 } = extrairAssinaturaMercadoPago(xSignature);

  if (!ts || !v1) {
    return false;
  }

  // Manifesto oficial do Mercado Pago.
  // O data.id ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â© usado em minÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âºsculas no cÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡lculo da assinatura.
  const manifest =
    `id:${String(dataId).toLowerCase()};request-id:${xRequestId};ts:${ts};`;

  const assinaturaCalculada = crypto
    .createHmac("sha256", secret)
    .update(manifest)
    .digest("hex");

  const esperado = Buffer.from(assinaturaCalculada, "utf8");
  const recebido = Buffer.from(String(v1), "utf8");

  if (esperado.length !== recebido.length) {
    return false;
  }

  return crypto.timingSafeEqual(esperado, recebido);
}

app.post("/api/mercadopago/webhook", async (req, res) => {
  try {
    console.log("");
    console.log("=================================");
    console.log("WEBHOOK MERCADO PAGO RECEBIDO");
    console.log("=================================");

    const dataId = String(
      req.query["data.id"] ||
      req.body?.data?.id ||
      ""
    ).trim();

    const tipo = String(
      req.query.type ||
      req.body?.type ||
      ""
    ).trim().toLowerCase();

    console.log("Tipo:", tipo);
    console.log("ID do recurso:", dataId);

    if (!dataId) {
      console.error("Webhook recebido sem data.id.");
      return res.status(400).json({
        erro: "ID do recurso nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o informado.",
      });
    }

    if (!validarAssinaturaMercadoPago(req, dataId)) {
      console.error("Webhook Mercado Pago rejeitado: assinatura invÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡lida.");
      return res.status(401).json({
        erro: "Assinatura do webhook invÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡lida.",
      });
    }

    if (tipo !== "payment" && tipo !== "order") {
      console.log("Webhook ignorado: tipo nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o suportado:", tipo);
      return res.status(200).json({
        recebido: true,
        processado: false,
      });
    }

    if (!process.env.MERCADOPAGO_ACCESS_TOKEN) {
      throw new Error(
        "MERCADOPAGO_ACCESS_TOKEN nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o configurado."
      );
    }

    let recurso;
    let statusAprovado = false;
    let externalReference = "";
    let metadata = null;
    let valorPago = NaN;
    let recursoId = dataId;

    if (tipo === "payment") {
      // Checkout Pro via Preferences API: consultar pagamento.
      const respostaPagamento = await fetch(
        `https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`,
        {
          method: "GET",
          headers: {
            Authorization:
              `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}`,
            Accept: "application/json",
          },
        }
      );

      if (!respostaPagamento.ok) {
        const detalhes = await respostaPagamento.text();
        console.error(
          "Erro ao consultar pagamento no Mercado Pago:",
          detalhes
        );
        return res.status(502).json({
          erro: "NÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­vel consultar o pagamento no Mercado Pago.",
        });
      }

      recurso = await respostaPagamento.json();
      recursoId = String(recurso.id || dataId);
      statusAprovado =
        recurso.status === "approved" &&
        (recurso.status_detail === "accredited" ||
          !recurso.status_detail);
      externalReference = String(
        recurso.external_reference || ""
      ).trim();
      metadata = recurso.metadata || null;
      valorPago = Number(recurso.transaction_amount);

      console.log("Status do pagamento:", recurso.status);
      console.log("Status detail:", recurso.status_detail);
      console.log("External reference:", externalReference);
      console.log("Valor do pagamento:", valorPago);
    } else {
      // Compatibilidade com Checkout Pro via Orders API.
      const respostaOrder = await fetch(
        `https://api.mercadopago.com/v1/orders/${encodeURIComponent(dataId)}`,
        {
          method: "GET",
          headers: {
            Authorization:
              `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}`,
            Accept: "application/json",
          },
        }
      );

      if (!respostaOrder.ok) {
        const detalhes = await respostaOrder.text();
        console.error(
          "Erro ao consultar order no Mercado Pago:",
          detalhes
        );
        return res.status(502).json({
          erro: "NÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­vel consultar a order no Mercado Pago.",
        });
      }

      recurso = await respostaOrder.json();
      recursoId = String(recurso.id || dataId);
      statusAprovado =
        recurso.status === "processed" &&
        recurso.status_detail === "accredited";
      externalReference = String(
        recurso.external_reference || ""
      ).trim();
      metadata = recurso.metadata || null;
      valorPago = Number(
        recurso.total_paid_amount ?? recurso.total_amount
      );

      console.log("Status da order:", recurso.status);
      console.log("Status detail:", recurso.status_detail);
      console.log("External reference:", externalReference);
      console.log("Valor da order:", valorPago);
    }

    if (!statusAprovado) {
      console.log(
        "Pagamento ainda nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o estÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ aprovado/acreditado. Nenhum crÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©dito serÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ adicionado."
      );

      return res.status(200).json({
        recebido: true,
        processado: false,
        status: recurso.status,
        status_detail: recurso.status_detail,
      });
    }

    let userId = "";
    let pacote = "";

    // O fluxo atual grava: UUID|pacote
    const separador = externalReference.indexOf("|");

    if (separador > 0) {
      userId = externalReference.slice(0, separador).trim();
      pacote = externalReference.slice(separador + 1).trim();
    }

    // Fallback para metadata caso a referÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âªncia externa nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o esteja disponÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­vel.
    if ((!userId || !pacote) && metadata) {
      userId = String(metadata.user_id || "").trim();
      pacote = String(metadata.pacote || "").trim();
    }

    if (!userId || !pacote) {
      console.error(
        "NÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­vel identificar usuÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡rio/pacote do pagamento.",
        {
          externalReference,
          metadata,
        }
      );

      return res.status(400).json({
        erro: "NÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­vel identificar o usuÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡rio e o pacote do pagamento.",
      });
    }

    const pacoteSelecionado = PACOTES_CREDITOS[pacote];

    if (!pacoteSelecionado) {
      console.error("Pacote nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o encontrado:", pacote);
      return res.status(400).json({
        erro: "Pacote de crÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©ditos nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o encontrado.",
      });
    }

    const valorEsperado = Number(pacoteSelecionado.valor);

    if (
      !Number.isFinite(valorPago) ||
      Math.abs(valorPago - valorEsperado) > 0.01
    ) {
      console.error(
        "Valor do pagamento diferente do pacote:",
        {
          valorPago,
          valorEsperado,
          pacote,
        }
      );

      return res.status(400).json({
        erro: "Valor do pagamento nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o corresponde ao pacote.",
      });
    }

    const { data, error } = await supabaseAdmin.rpc(
      "processar_pagamento_aprovado",
      {
        p_mercado_pago_id: recursoId,
        p_user_id: userId,
        p_pacote: pacote,
        p_creditos: pacoteSelecionado.creditos,
        p_valor: valorPago,
      }
    );

    if (error) {
      console.error(
        "ERRO AO PROCESSAR PAGAMENTO NO SUPABASE:",
        error
      );

      return res.status(500).json({
        erro: "NÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­vel registrar o pagamento no Supabase.",
      });
    }

    console.log("Pagamento processado pelo Supabase:", data);
    console.log(
      "CrÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©ditos adicionados:",
      pacoteSelecionado.creditos
    );

    return res.status(200).json({
      recebido: true,
      processado: true,
      paymentId: recursoId,
      creditos: pacoteSelecionado.creditos,
    });
  } catch (erro) {
    console.error("ERRO NO WEBHOOK MERCADO PAGO:", erro);

    return res.status(500).json({
      erro: erro?.message || "Erro interno no webhook.",
    });
  }
});

// =====================================================
// CONFIGURAÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢O
// =====================================================

const allowedOrigins = [
  "https://www.fabricadavozstudio.com.br",
  "https://fabricadavozstudio.com.br",
  "http://localhost:5173",
  "http://localhost:4173",
  "http://localhost:3010",
];

app.use(
  cors({
    origin(origin, callback) {
      // Permite chamadas sem Origin (ex.: curl, health-checks)
      // e os domÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­nios oficiais da FÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡brica da Voz.
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      // NÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o bloqueia o navegador por CORS; a aplicaÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o continua
      // protegida pelo prÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â³prio domÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­nio/rota.
      callback(null, true);
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: false,
  })
);

app.options(/.*/, cors());

app.use(
  express.json({
    limit: "100mb",
  })
);

// A geraÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o tambÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©m aceita JSON enviado como text/plain.
// Isso evita o preflight OPTIONS que o proxy do domÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­nio estava redirecionando.
app.use(
  express.text({
    type: ["text/plain", "text/plain;charset=UTF-8"],
    limit: "100mb",
  })
);

// Normaliza o corpo para JSON quando o navegador enviar text/plain.
app.use((req, res, next) => {
  if (typeof req.body === "string") {
    try {
      req.body = JSON.parse(req.body);
    } catch {}
  }
  next();
});

app.use(
  express.urlencoded({
    extended: true,
    limit: "100mb",
  })
);

// =====================================================
// FFMPEG
// =====================================================

if (!ffmpegPath) {
  console.error("");
  console.error("ERRO: FFmpeg nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o encontrado.");
  console.error("");
  process.exit(1);
}

console.log("");
console.log("FFmpeg encontrado:");
console.log(ffmpegPath);

// =====================================================
// UTILITÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚ÂRIOS
// =====================================================

function limparBase64(valor) {
  if (!valor || typeof valor !== "string") {
    return null;
  }

  return valor.replace(
    /^data:audio\/[^;]+;base64,/i,
    ""
  );
}

function base64ParaBuffer(valor) {
  const limpo = limparBase64(valor);

  if (!limpo) {
    return null;
  }

  const buffer = Buffer.from(limpo, "base64");

  return buffer.length ? buffer : null;
}

// =====================================================
// PEGAR DURAÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢O DO ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚ÂUDIO
// =====================================================

function obterDuracao(audioPath) {
  return new Promise((resolve, reject) => {
    const ffprobe = spawn(ffmpegPath, [
      "-hide_banner",
      "-i",
      audioPath,
    ]);

    let erro = "";

    ffprobe.stderr.on("data", (data) => {
      erro += data.toString();
    });

    ffprobe.on("error", (err) => {
      reject(err);
    });

    ffprobe.on("close", () => {
      const resultado = erro.match(
        /Duration:\s*(\d+):(\d+):([\d.]+)/
      );

      if (!resultado) {
        reject(
          new Error(
            "NÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­vel descobrir a duraÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o do ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡udio."
          )
        );
        return;
      }

      const horas = Number(resultado[1]);
      const minutos = Number(resultado[2]);
      const segundos = Number(resultado[3]);

      resolve(
        horas * 3600 +
        minutos * 60 +
        segundos
      );
    });
  });
}

// =====================================================

async function aplicarEqualizacaoToledo(audioBuffer) {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(ffmpegPath, [
      "-hide_banner",
      "-loglevel", "error",
      "-i", "pipe:0",
      "-af", "highpass=f=65,equalizer=f=180:width_type=h:width=1.0:g=1.5,equalizer=f=2500:width_type=h:width=1.0:g=1.2,equalizer=f=5000:width_type=h:width=1.0:g=-1.5,deesser=i=0.75:m=0.65:f=0.45:s=o,volume=3dB,alimiter=limit=0.95",
      "-c:a", "libmp3lame",
      "-b:a", "128k",
      "-f", "mp3",
      "pipe:1"
    ]);

    const partes = [];
    let erro = "";

    ffmpeg.stdout.on("data", parte => partes.push(parte));
    ffmpeg.stderr.on("data", parte => { erro += parte.toString(); });
    ffmpeg.on("error", reject);

    ffmpeg.on("close", codigo => {
      if (codigo === 0 && partes.length) {
        resolve(Buffer.concat(partes));
      } else {
        reject(new Error(erro || "Falha na equaliza??o do Toledo."));
      }
    });

    ffmpeg.stdin.on("error", erroEntrada => {
      if (erroEntrada.code !== "EPIPE") reject(erroEntrada);
    });

    ffmpeg.stdin.end(audioBuffer);
  });
}

// ALTERAR VELOCIDADE
// =====================================================

function alterarVelocidade(audioBuffer, speed) {
  return new Promise((resolve, reject) => {
    let velocidade = Number(speed);

    if (!Number.isFinite(velocidade)) {
      velocidade = 1;
    }

    velocidade = Math.max(
      0.5,
      Math.min(2, velocidade)
    );

    const ffmpeg = spawn(ffmpegPath, [
      "-hide_banner",
      "-loglevel",
      "error",

      "-i",
      "pipe:0",

      "-filter:a",
      `atempo=${velocidade}`,

      "-c:a",
      "libmp3lame",

      "-b:a",
      "128k",

      "-f",
      "mp3",

      "pipe:1",
    ]);

    const partes = [];
    let erro = "";

    ffmpeg.stdout.on("data", (parte) => {
      partes.push(parte);
    });

    ffmpeg.stderr.on("data", (parte) => {
      erro += parte.toString();
    });

    ffmpeg.on("error", (err) => {
      reject(err);
    });

    ffmpeg.on("close", (codigo) => {
      if (codigo === 0) {
        resolve(Buffer.concat(partes));
        return;
      }

      reject(
        new Error(
          erro ||
          "Erro ao alterar a velocidade da voz."
        )
      );
    });

    ffmpeg.stdin.end(audioBuffer);
  });
}

// =====================================================
async function aplicarReverbDireto(audioBuffer, volume) {
  const intensidade = Math.max(0, Math.min(100, Number(volume) || 0));

  if (!audioBuffer || !audioBuffer.length || intensidade <= 0) {
    return audioBuffer;
  }

  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(ffmpegPath, [
      "-hide_banner",
      "-loglevel", "error",
      "-i", "pipe:0",
      "-af",
      "aecho=1.0:0.8:80|150:" +
        [0.25, 0.12].map(v => (v * intensidade / 100).toFixed(2)).join("|"),
      "-c:a", "libmp3lame",
      "-b:a", "128k",
      "-f", "mp3",
      "pipe:1"
    ]);

    const partes = [];
    let erro = "";

    ffmpeg.stdout.on("data", parte => partes.push(parte));
    ffmpeg.stderr.on("data", parte => { erro += parte.toString(); });
    ffmpeg.on("error", reject);

    ffmpeg.on("close", codigo => {
      if (codigo === 0 && partes.length) {
        resolve(Buffer.concat(partes));
      } else {
        reject(new Error(erro || "Falha ao aplicar reverb direto."));
      }
    });

    ffmpeg.stdin.on("error", erroEntrada => {
      if (erroEntrada.code !== "EPIPE") reject(erroEntrada);
    });

    ffmpeg.stdin.end(audioBuffer);
  });
}

// EFEITOS EXCLUSIVOS DO DJ EXPRESS
async function aplicarEfeitoDJ(audioBuffer, estilo) {
  const filtros = {
    pancadao: "aecho=0.8:0.9:45|90:0.35|0.20",
    reiDaPista: "aecho=0.8:0.9:70|140:0.40|0.25",
    fantasma: "aecho=0.8:0.9:180|320|480:0.35|0.25|0.15",
    explosao: "aecho=0.8:0.9:35|110:0.45|0.30",
    assinaturaDJ: "aecho=0.8:0.8:90|170:0.28|0.16",
    alerta: "aecho=0.8:0.9:30|60:0.38|0.20"
  };

  const filtro = filtros[estilo];

  if (!audioBuffer || !audioBuffer.length || !filtro) {
    throw new Error("Estilo de efeito DJ invÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡lido ou ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡udio vazio.");
  }

  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(ffmpegPath, [
      "-hide_banner",
      "-loglevel", "error",
      "-i", "pipe:0",
      "-af", filtro,
      "-c:a", "libmp3lame",
      "-b:a", "192k",
      "-ar", "44100",
      "-f", "mp3",
      "pipe:1"
    ]);

    const partes = [];
    let erro = "";

    ffmpeg.stdout.on("data", parte => partes.push(parte));
    ffmpeg.stderr.on("data", parte => { erro += parte.toString(); });
    ffmpeg.on("error", reject);

    ffmpeg.on("close", codigo => {
      const resultado = Buffer.concat(partes);

      if (codigo === 0 && resultado.length) {
        resolve(resultado);
      } else {
        reject(new Error(erro || "Falha ao aplicar efeito do DJ Express."));
      }
    });

    ffmpeg.stdin.on("error", erroEntrada => {
      if (erroEntrada.code !== "EPIPE") reject(erroEntrada);
    });

    ffmpeg.stdin.end(audioBuffer);
  });
}

// LASER EXCLUSIVO DO DJ EXPRESS: abertura e encerramento
async function adicionarLaserDJ(audioBuffer) {
  const laserPath = path.join(__dirname, "public", "efeitos", "Laser.mp3");

  if (!fs.existsSync(laserPath)) {
    throw new Error("Arquivo Laser.mp3 nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o encontrado.");
  }

  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(ffmpegPath, [
      "-hide_banner",
      "-loglevel", "error",
      "-i", "pipe:0",
      "-i", laserPath,
      "-filter_complex",
      "[0:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[voz];" +
      "[1:a]atrim=end=0.8,asetpts=PTS-STARTPTS,aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=0.30[laserA];" +
      "[voz][laserA]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[out]",
      "-map", "[out]",
      "-c:a", "libmp3lame",
      "-b:a", "192k",
      "-ar", "44100",
      "-f", "mp3",
      "pipe:1"
    ]);

    const partes = [];
    let erro = "";

    ffmpeg.stdout.on("data", parte => partes.push(parte));
    ffmpeg.stderr.on("data", parte => { erro += parte.toString(); });
    ffmpeg.on("error", reject);

    ffmpeg.on("close", codigo => {
      const resultado = Buffer.concat(partes);

      if (codigo === 0 && resultado.length) {
        resolve(resultado);
      } else {
        reject(new Error(erro || "Falha ao adicionar laser ao jingle."));
      }
    });

    ffmpeg.stdin.on("error", erroEntrada => {
      if (erroEntrada.code !== "EPIPE") reject(erroEntrada);
    });

    ffmpeg.stdin.end(audioBuffer);
  });
}

// ECO FINAL EXCLUSIVO DO DJ EXPRESS
async function adicionarEcoFinalDJ(audioBuffer) {
  if (!audioBuffer || !audioBuffer.length) {
    throw new Error("Audio vazio para aplicar o eco final.");
  }

  function executarFFmpeg(argumentos, entrada) {
    return new Promise((resolve, reject) => {
      const ffmpeg = spawn(ffmpegPath, argumentos);
      const partes = [];
      let erro = "";

      ffmpeg.stdout.on("data", parte => partes.push(parte));
      ffmpeg.stderr.on("data", parte => { erro += parte.toString(); });
      ffmpeg.on("error", reject);

      ffmpeg.on("close", codigo => {
        const resultado = Buffer.concat(partes);
        resolve({ codigo, resultado, erro });
      });

      ffmpeg.stdin.on("error", erroEntrada => {
        if (erroEntrada.code !== "EPIPE") reject(erroEntrada);
      });

      ffmpeg.stdin.end(entrada);
    });
  }

  // Consulta a duraÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o a partir de um arquivo temporÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¡rio.
  const arquivoTemporario = path.join(
    __dirname,
    ".dj-eco-" + process.pid + "-" + Date.now() + ".mp3"
  );

  let textoInfo = "";

  try {
    fs.writeFileSync(arquivoTemporario, audioBuffer);

    textoInfo = await new Promise((resolve, reject) => {
      const proc = spawn(ffmpegPath, [
        "-hide_banner",
        "-i", arquivoTemporario,
        "-f", "null",
        "-"
      ]);

      let erro = "";
      proc.stderr.on("data", parte => { erro += parte.toString(); });
      proc.on("error", reject);
      proc.on("close", () => resolve(erro));
    });
  } finally {
    if (fs.existsSync(arquivoTemporario)) {
      fs.unlinkSync(arquivoTemporario);
    }
  }

  const correspondencia = String(textoInfo).match(
    /Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/
  );

  if (!correspondencia) {
    console.error("DJ EXPRESS - informaÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o de duraÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o:", String(textoInfo).slice(0, 1500));
    throw new Error("NÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â­vel identificar a duraÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o do ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¡udio para o eco final.");
  }

  const duracao =
    Number(correspondencia[1]) * 3600 +
    Number(correspondencia[2]) * 60 +
    Number(correspondencia[3]);
  // Processa apenas os ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âºltimos 1,4 segundos, preservando o restante da fala.
  const inicioCauda = Math.max(0, duracao - 0.8).toFixed(3);

  const resultado = await executarFFmpeg([
    "-hide_banner",
    "-loglevel", "error",
    "-i", "pipe:0",
    "-filter_complex",
    `[0:a]atrim=end=${inicioCauda},asetpts=PTS-STARTPTS[corpo];` +
    `[0:a]atrim=start=${inicioCauda},asetpts=PTS-STARTPTS,` +
    "aecho=0.8:0.85:250|500|750:0.45|0.30|0.18,apad=pad_dur=4.0,afade=t=out:st=1.0:d=3.0[cauda];" +
    "[corpo][cauda]concat=n=2:v=0:a=1[out]",
    "-map", "[out]",
    "-c:a", "libmp3lame",
    "-b:a", "192k",
    "-ar", "44100",
    "-f", "mp3",
    "pipe:1"
  ], audioBuffer);

  if (resultado.codigo !== 0 || !resultado.resultado.length) {
    throw new Error(resultado.erro || "Falha ao aplicar eco final.");
  }

  return resultado.resultado;
}
// MIXAGEM PROFISSIONAL
//
// SEGUNDOS ANTES
// + VOZ
// + SEGUNDOS DEPOIS
// + FADE FINAL DE 2 SEGUNDOS
//
// A TRILHA FICA EM 20% DE VOLUME.
// =====================================================

async function mixarAudio(
  vozBuffer,
  trilhaBuffer,
  segundosInicio,
  segundosFinal,
  reverb = false,
  volumeReverb = 0
) {
  let inicio = Number(segundosInicio);
  let final = Number(segundosFinal);

  if (!Number.isFinite(inicio)) {
    inicio = 5;
  }

  if (!Number.isFinite(final)) {
    final = 5;
  }

  inicio = Math.max(
    0,
    Math.min(60, inicio)
  );

  final = Math.max(
    0,
    Math.min(60, final)
  );

  const pastaTemp = fs.mkdtempSync(
    path.join(
      os.tmpdir(),
      "fabrica-da-voz-"
    )
  );

  const vozPath = path.join(
    pastaTemp,
    "voz.mp3"
  );

  const trilhaPath = path.join(
    pastaTemp,
    "trilha.mp3"
  );

  const saidaPath = path.join(
    pastaTemp,
    "final.mp3"
  );

  try {
    fs.writeFileSync(
      vozPath,
      vozBuffer
    );

    fs.writeFileSync(
      trilhaPath,
      trilhaBuffer
    );

    const duracaoVoz =
      await obterDuracao(vozPath);

    const duracaoTotal =
      inicio +
      duracaoVoz +
      final;

    const inicioFade = Math.max(
      0,
      duracaoTotal - 2
    );

    console.log("");
    console.log(
      "================================="
    );
    console.log("INICIANDO MIXAGEM");
    console.log(
      "Segundos antes:",
      inicio
    );
    console.log(
      "DuraÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o da voz:",
      duracaoVoz
    );
    console.log(
      "Segundos depois:",
      final
    );
    console.log(
      "DuraÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o final:",
      duracaoTotal
    );
    console.log(
      "Fade final:",
      inicioFade,
      "atÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©",
      duracaoTotal
    );
    console.log(
      "================================="
    );

    const delayMs = Math.round(
      inicio * 1000
    );

    const duracaoVozComInicio =
      inicio + duracaoVoz;

    const argumentos = [
      "-hide_banner",
      "-loglevel",
      "error",

      // VOZ
      "-i",
      vozPath,

      // TRILHA em loop para nunca acabar antes da voz
      "-stream_loop",
      "-1",
      "-i",
      trilhaPath,

      "-filter_complex",

      // Voz:
      // comeÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§a apÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â³s os segundos iniciais
      // e recebe silÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âªncio depois.
      `[0:a]adelay=${delayMs}|${delayMs},` + (reverb && Number(volumeReverb ?? 0) > 0 ? `asplit=2[vozOriginal][reverbEntrada];[reverbEntrada]aecho=0.8:0.9:90|180|300:0.7|0.55|0.4,volume=${Math.max(0, Math.min(1, Number(volumeReverb ?? 0) / 100))}[reverbSom];[vozOriginal][reverbSom]amix=inputs=2:duration=longest:dropout_transition=0:weights=1 1,` : "") + `apad=pad_dur=${final}[voz];` +

      // Trilha:
      // 20% de volume, duraÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o final exata
      // e fade out nos ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âºltimos 2 segundos.
      `[1:a]volume=0.20,` +
      `atrim=duration=${duracaoTotal},` +
      `afade=t=out:st=${inicioFade}:d=2[trilha];` +

      // Mistura voz + trilha.
      `[voz][trilha]` +
      `amix=inputs=2:` +
      `duration=first:` +
      `dropout_transition=0:` +
      `normalize=0,` +
      `atrim=duration=${duracaoTotal},` +
      `asetpts=N/SR/TB[out]`,

      "-map",
      "[out]",

      "-c:a",
      "libmp3lame",

      "-b:a",
      "192k",

      "-ar",
      "44100",

      "-ac",
      "2",

      "-y",
      saidaPath,
    ];

    const resultado = await executarFfmpeg(
      argumentos,
      saidaPath
    );

    if (reverb && Number(volumeReverb ?? 0) > 0) {
      fs.copyFileSync(
        saidaPath,
        require("path").join(__dirname, "teste-eco-final.mp3")
      );
      console.log("?UDIO DE TESTE SALVO: teste-eco-final.mp3");
    }

    console.log("");
    console.log(
      "================================="
    );
    console.log("MIXAGEM CONCLUÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚ÂDA");
    console.log(
      "Tamanho:",
      resultado.length,
      "bytes"
    );
    console.log(
      "================================="
    );
    console.log("");

    return resultado;
  } finally {
    try {
      fs.rmSync(
        pastaTemp,
        {
          recursive: true,
          force: true,
        }
      );
    } catch {}
  }
}

// =====================================================
// EXECUTAR FFMPEG
// =====================================================

function executarFfmpeg(
  argumentos,
  saidaPath
) {
  return new Promise(
    (resolve, reject) => {
      const ffmpeg = spawn(
        ffmpegPath,
        argumentos
      );

      let erro = "";

      ffmpeg.stderr.on(
        "data",
        (data) => {
          erro += data.toString();
        }
      );

      ffmpeg.on(
        "error",
        (err) => {
          reject(err);
        }
      );

      ffmpeg.on(
        "close",
        (codigo) => {
          if (codigo !== 0) {
            reject(
              new Error(
                erro ||
                "FFmpeg retornou um erro."
              )
            );
            return;
          }

          try {
            const resultado =
              fs.readFileSync(
                saidaPath
              );

            resolve(resultado);
          } catch (err) {
            reject(err);
          }
        }
      );
    }
  );
}
// =========================================================
// CORRIGIR TEXTO COM IA
// =========================================================

app.post("/api/corrigir-texto", async (req, res) => {
  try {
    try {
      await autenticarUsuario(req);
    } catch (erroAuth) {
      return res.status(401).json({ erro: "Sessao invalida ou expirada. Entre novamente." });
    }

    const { texto } = req.body;

    if (!texto || !texto.trim()) {
      return res.status(400).json({
        erro: "Digite um texto para corrigir.",
      });
    }

    const resposta = await openai.responses.create({
      model: "gpt-5.6-luna",
      instructions: `
VocÃƒÆ’Ã‚Âª ÃƒÆ’Ã‚Â© um revisor especializado em textos para locuÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o de rÃƒÆ’Ã‚Â¡dio em portuguÃƒÆ’Ã‚Âªs do Brasil.

Sua tarefa ÃƒÆ’Ã‚Â© corrigir erros de escrita e preparar a leitura do texto para uma inteligÃƒÆ’Ã‚Âªncia artificial de voz.

REGRAS OBRIGATÃƒÆ’Ã¢â‚¬Å“RIAS:

1. Preserve integralmente o conteÃƒÆ’Ã‚Âºdo, a intenÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o e a ordem das informaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Âµes enviadas pelo cliente.
2. Corrija erros claros de ortografia, acentuaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o e digitaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o.
3. Ajuste a pontuaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o somente quando isso ajudar na leitura natural.
4. NÃƒÆ’Ã‚Â£o reescreva frases, nÃƒÆ’Ã‚Â£o resuma e nÃƒÆ’Ã‚Â£o acrescente informaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Âµes.
5. NÃƒÆ’Ã‚Â£o invente ofertas, vantagens, nomes, endereÃƒÆ’Ã‚Â§os ou qualquer informaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o.
6. Preserve todos os valores, quantidades e nÃƒÆ’Ã‚Âºmeros. Nunca troque, retire ou invente dÃƒÆ’Ã‚Â­gitos.
7. Prepare telefones para leitura natural, seguindo este padrÃƒÆ’Ã‚Â£o:
   (12) 99162-6940 = Doze, nove, nove um, meia dois, meia nove, quarenta.
8. No telefone, mantenha o DDD e todos os dÃƒÆ’Ã‚Â­gitos originais, organizando a leitura em grupos naturais. Use "meia" quando apropriado para o algarismo 6.
9. Escreva os valores monetÃƒÆ’Ã‚Â¡rios por extenso, de forma natural para locuÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o. Exemplos: R$ 11,90 = onze e noventa; R$ 25,00 = vinte e cinco reais; R$ 1,50 = um real e cinquenta centavos. Preserve sempre o valor original, sem arredondar ou alterar a quantia.
10. Prepare horÃƒÆ’Ã‚Â¡rios, datas, porcentagens e medidas para facilitar a pronÃƒÆ’Ã‚Âºncia, sem alterar seu significado.
11. Use as unidades conforme o padrÃƒÆ’Ã‚Â£o: kg como quilo ou quilos; L como litro ou litros; ml como emiÃƒÆ’Ã‚Â©lis; g como gramas.
12. Preserve nomes prÃƒÆ’Ã‚Â³prios, marcas, empresas, produtos e endereÃƒÆ’Ã‚Â§os. NÃƒÆ’Ã‚Â£o invente pronÃƒÆ’Ã‚Âºncias para nomes desconhecidos.
13. Se houver dÃƒÆ’Ã‚Âºvida sobre a leitura de um nÃƒÆ’Ã‚Âºmero ou palavra, preserve a forma original em vez de adivinhar.
14. Retorne somente o texto preparado, sem explicaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Âµes, comentÃƒÆ’Ã‚Â¡rios ou introduÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Âµes.
`,
      input: texto.trim(),
    });

    const textoCorrigido = resposta.output_text?.trim();

    if (!textoCorrigido) {
      return res.status(500).json({
        erro: "A IA n\u00e3o retornou um texto corrigido.",
      });
    }

    res.json({
      texto: textoCorrigido,
    });
  } catch (erro) {
    console.error("ERRO AO CORRIGIR TEXTO:", erro);

    res.status(500).json({
      erro: "NÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­vel corrigir o texto.",
    });
  }
});

// =====================================================
// AUTENTICAÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢O E CRÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â°DITOS
// =====================================================

app.post("/api/gerar-letra-jingle", async (req, res) => {
  try {
    await autenticarUsuario(req);

    const nome = String(req.body?.nome || "").trim().slice(0, 80);
    const descricao = String(req.body?.descricao || "").trim().slice(0, 1500);
    const titulo = String(req.body?.titulo || "").trim().slice(0, 120);
    const duracao = Number(req.body?.duracao);
    const estilo = String(req.body?.estilo || "").trim();

    if (!nome || !descricao || !titulo) {
      return res.status(400).json({ erro: "Informe o nome, os detalhes e o tema do jingle." });
    }

    if (![30, 60].includes(duracao)) {
      return res.status(400).json({ erro: "Escolha uma duracao valida." });
    }

    if (!openai) {
      return res.status(500).json({ erro: "A integracao com a IA nao esta configurada." });
    }

    const resposta = await openai.responses.create({
      model: "gpt-5.6-luna",
      instructions: `
Voce e um compositor profissional de jingles comerciais brasileiros.
Crie uma letra ORIGINAL em portugues brasileiro, com rimas naturais, ritmo, energia e um refrão marcante.
Use o nome do estabelecimento exatamente como informado.
Use somente os dados fornecidos. Nao invente precos, ofertas, enderecos ou vantagens.
O tema/titulo deve orientar a mensagem da letra.
A letra deve ser curta e adequada para a duracao solicitada.
Para 15 segundos, seja muito objetivo. Para 30 segundos, crie uma letra curta. Para 60 segundos, desenvolva um pouco mais.
REGRA FUNDAMENTAL: o estilo musical informado e uma orientacao EXCLUSIVA para a geracao do audio. Ele NAO e tema, assunto ou conteudo da letra. E PROIBIDO escrever o nome do genero musical ou fazer referencias ao ritmo escolhido. Nao escreva frases como 'no balanco sertanejo', 'no ritmo do pagode', 'vem dancar esse piseiro' ou semelhantes. Nao fale sobre estilos musicais, instrumentos ou batidas na letra. Escreva somente sobre o estabelecimento, sua marca, produtos, servicos e informacoes fornecidas pelo cliente. A letra deve soar como uma propaganda cantada, com linguagem natural, rimas coerentes e refrao marcante.
Retorne somente a letra, sem explicacoes ou comentarios.
`,
      input: `
Nome do estabelecimento: ${nome}
Tema ou titulo: ${titulo}
Informacoes fornecidas: ${descricao}
Estilo musical: ${estilo}
Duracao: ${duracao} segundos.
`
    });

    const letra = resposta.output_text?.trim();

    if (!letra) {
      return res.status(500).json({ erro: "A IA nao conseguiu criar a letra." });
    }

    try {
      const verificacao = await openai.moderations.create({
        model: "omni-moderation-latest",
        input: letra
      });

      if (verificacao.results?.[0]?.flagged) {
        return res.status(400).json({
          erro: "A letra gerada contém conteúdo impróprio. Tente criar outra letra."
        });
      }
    } catch (erroModeracao) {
      console.error("Falha na moderacao da letra do jingle:", erroModeracao.status || "erro");
      return res.status(503).json({
        erro: "Verificacao de seguranca indisponivel. Tente novamente."
      });
    }
    return res.json({ letra });
  } catch (erro) {
    console.error("ERRO AO CRIAR LETRA DO JINGLE:", erro);
    return res.status(500).json({
      erro: erro?.message || "Nao foi possivel criar a letra."
    });
  }
});
async function autenticarUsuario(req) {
  const authHeader = req.headers.authorization || "";

  if (!authHeader.startsWith("Bearer ")) {
    throw new Error("UsuÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡rio nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o autenticado.");
  }

  const accessToken = authHeader.replace("Bearer ", "").trim();

  if (!accessToken) {
    throw new Error("Token de autenticaÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o informado.");
  }

  const {
    data: { user },
    error,
  } = await supabaseAdmin.auth.getUser(accessToken);

  if (error || !user) {
    throw new Error("SessÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o do usuÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡rio invÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡lida.");
  }

  return user;
}

async function consumirRegeneracao(userId) {
  const { data, error } = await supabaseAdmin.rpc(
    "consumir_regeneracao",
    { p_user_id: userId }
  );

  if (error) {
    console.error("ERRO AO CONSUMIR REGENERACAO:", error);
    throw new Error("N?o foi poss?vel consumir a regenera??o.");
  }

  if (data !== true) {
    throw new Error("Voc? n?o possui regenera??es dispon?veis.");
  }

  return true;
}

async function devolverRegeneracao(userId) {
  const { data, error } = await supabaseAdmin.rpc(
    "devolver_regeneracao",
    { p_user_id: userId }
  );

  if (error) {
    console.error("ERRO AO DEVOLVER REGENERACAO:", error);
    throw new Error("N?o foi poss?vel devolver a regenera??o.");
  }

  return data;
}

async function consumirCreditos(userId, quantidade) {
  const { data, error } = await supabaseAdmin.rpc(
    "consumir_creditos",
    {
      p_user_id: userId,
      p_quantidade: quantidade,
    }
  );

  if (error) {
    console.error("ERRO AO CONSUMIR CRÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â°DITOS:", error);
    throw new Error(
      error.message || "NÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­vel consumir os crÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©ditos."
    );
  }

  return data;
}

async function devolverCreditos(userId, quantidade) {
  const { data, error } = await supabaseAdmin.rpc(
    "devolver_creditos",
    {
      p_user_id: userId,
      p_quantidade: quantidade,
    }
  );

  if (error) {
    console.error("ERRO AO DEVOLVER CRÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â°DITOS:", error);
    return null;
  }

  return data;
}

app.post(
  "/api/clonar-voz",
  (req, res, next) => {
    uploadAudioClone.fields([{ name: "clip", maxCount: 1 }, { name: "foto", maxCount: 1 }])(req, res, (erro) => {
      if (erro) {
        return res.status(400).json({
          erro: erro.message || "Arquivo de ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¡udio invÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¡lido."
        });
      }
      next();
    });
  },
  async (req, res) => {
    let usuarioId = null;
    let creditosConsumidos = false;
    let cartesiaVoiceId = null;
    let vozSalva = false;

    try {


    const usuario = await autenticarUsuario(req);
      usuarioId = usuario.id;

      if (!process.env.CARTESIA_API_KEY) {
        throw new Error("CARTESIA_API_KEY nÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o configurada.");
      }

      const nome = String(req.body.nome || "").trim();

      if ((!nome || nome.length > 60) && demonstrativo !== true) {
        return res.status(400).json({
          erro: "Informe um nome de 1 a 60 caracteres."
        });
      }

      if (req.body.confirmacaoAudio !== "true") {
        return res.status(400).json({
          erro: "Confirme que possui autorizaÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o para clonar esta voz."
        });
      }

      const arquivo = req.files?.clip?.[0];

      if (!arquivo) {
        return res.status(400).json({
          erro: "Envie uma gravaÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o de ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¡udio."
        });
      }

      const extensao = path.extname(arquivo.originalname).toLowerCase();
      const formatosPermitidos = [
        ".mp3", ".mpeg", ".mpga", ".wav",
        ".flac", ".oga", ".ogg", ".webm"
      ];

      if (!formatosPermitidos.includes(extensao)) {
        return res.status(400).json({
          erro: "Formato nÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o aceito. Use MP3, WAV, FLAC, OGG ou WEBM."
        });
      }

      const foto = req.files?.foto?.[0];

      if (foto && foto.size > 2 * 1024 * 1024) {
        return res.status(400).json({
          erro: "A foto deve ter no mÃƒÆ’Ã‚Â¡ximo 2 MB."
        });
      }

      if (
        foto &&
        !["image/jpeg", "image/png", "image/webp"].includes(foto.mimetype)
      ) {
        return res.status(400).json({
          erro: "A foto deve estar no formato JPG, PNG ou WebP."
        });
      }

      await consumirCreditos(usuarioId, 5);
      creditosConsumidos = true;

      const formulario = new FormData();

      formulario.append(
        "clip",
        new Blob([arquivo.buffer], {
          type: arquivo.mimetype || "application/octet-stream"
        }),
        arquivo.originalname
      );

      formulario.append("name", nome);
      formulario.append("language", "pt");
      formulario.append("access", "private");

      const resposta = await fetch(
        "https://api.cartesia.ai/voices/clone",
        {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${process.env.CARTESIA_API_KEY}`,
            "Cartesia-Version": process.env.CARTESIA_API_VERSION || "2026-08-14"
          },
          body: formulario
        }
      );

      const resultado = await resposta.json().catch(() => ({}));

      if (!resposta.ok || !resultado.id) {
        throw new Error(
          resultado.message ||
          resultado.error ||
          "A Cartesia nÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o conseguiu criar a voz."
        );
      }

      cartesiaVoiceId = resultado.id;

      const { data, error } = await supabaseAdmin
        .from("vozes_clonadas")
        .insert({
          user_id: usuarioId,
          nome,
          cartesia_voice_id: cartesiaVoiceId
        })
        .select("id, nome, created_at")
        .single();

      if (error) {
        throw new Error("NÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â­vel salvar a voz no cadastro.");
      }

      vozSalva = true;

      let caminhoFoto = null;
      let avisoFoto = null;

      if (foto) {
        const extensoesFoto = {
          "image/jpeg": "jpg",
          "image/png": "png",
          "image/webp": "webp"
        };

        const extensaoFoto = extensoesFoto[foto.mimetype];
        caminhoFoto = `${usuarioId}/${data.id}.${extensaoFoto}`;

        const { error: erroUploadFoto } = await supabaseAdmin
          .storage
          .from("fotos-vozes-clonadas")
          .upload(caminhoFoto, foto.buffer, {
            contentType: foto.mimetype,
            upsert: false
          });

        if (erroUploadFoto) {
          console.error("ERRO AO ENVIAR FOTO DA VOZ:", erroUploadFoto);
          caminhoFoto = null;
          avisoFoto = "A voz foi criada, mas nÃƒÆ’Ã‚Â£o foi possÃƒÆ’Ã‚Â­vel salvar a foto.";
        } else {
          const { error: erroAtualizarFoto } = await supabaseAdmin
            .from("vozes_clonadas")
            .update({ foto_path: caminhoFoto })
            .eq("id", data.id)
            .eq("user_id", usuarioId);

          if (erroAtualizarFoto) {
            console.error("ERRO AO VINCULAR FOTO ÃƒÆ’Ã¢â€šÂ¬ VOZ:", erroAtualizarFoto);
            await supabaseAdmin.storage
              .from("fotos-vozes-clonadas")
              .remove([caminhoFoto]);
            caminhoFoto = null;
            avisoFoto = "A voz foi criada, mas nÃƒÆ’Ã‚Â£o foi possÃƒÆ’Ã‚Â­vel vincular a foto.";
          }
        }
      }


      return res.status(201).json({
        sucesso: true,
        voz: { ...data, foto_path: caminhoFoto },
        avisoFoto,
        creditosConsumidos: 5
      });

    } catch (erro) {
      console.error("ERRO AO CLONAR VOZ:", erro.message);

      if (cartesiaVoiceId && !vozSalva) {
        try {
          const exclusao = await fetch(
            `https://api.cartesia.ai/voices/${encodeURIComponent(cartesiaVoiceId)}`,
            {
              method: "DELETE",
              headers: {
                "Authorization": `Bearer ${process.env.CARTESIA_API_KEY}`,
                "Cartesia-Version": process.env.CARTESIA_API_VERSION || "2026-08-14"
              }
            }
          );

          if (!exclusao.ok) {
            console.error("NÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â­vel excluir o clone ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â³rfÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o.");
          }
        } catch (erroExclusao) {
          console.error("Falha ao excluir clone:", erroExclusao.message);
        }
      }

      if (usuarioId && creditosConsumidos) {
        const devolucao = await devolverCreditos(usuarioId, 5);

        if (devolucao === null) {
          console.error("ATENÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢O: FALHA NA DEVOLUÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢O DOS 5 CRÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â°DITOS.");
        } else {
          console.log("5 crÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©ditos devolvidos apÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â³s falha na clonagem.");
        }
      }

      const mensagem = erro.message || "NÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â­vel clonar a voz.";

      return res.status(
        mensagem.toLowerCase().includes("crÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©ditos insuficientes") ? 402 : 500
      ).json({ erro: mensagem });
    }
  }
);
app.get("/api/minhas-vozes-clonadas", async (req, res) => {
  try {


    const usuario = await autenticarUsuario(req);

    const { data, error } = await supabaseAdmin
      .from("vozes_clonadas")
      .select("id, nome, created_at, foto_path")
      .eq("user_id", usuario.id)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("ERRO AO BUSCAR VOZES CLONADAS:", error);
      return res.status(500).json({
        erro: "NÃƒÆ’Ã‚Â£o foi possÃƒÆ’Ã‚Â­vel carregar suas vozes clonadas."
      });
    }

    const vozesComFoto = await Promise.all(
      (data || []).map(async (voz) => {
        let foto_url = null;

        if (voz.foto_path) {
          const { data: foto, error: erroFoto } = await supabaseAdmin
            .storage
            .from("fotos-vozes-clonadas")
            .createSignedUrl(voz.foto_path, 3600);

          if (erroFoto) {
            console.error("ERRO AO GERAR LINK DA FOTO:", erroFoto);
          } else {
            foto_url = foto?.signedUrl || null;
          }
        }

        return { ...voz, foto_url };
      })
    );

    return res.json({ vozes: vozesComFoto });

  } catch (erro) {
    return res.status(401).json({
      erro: erro.message || "UsuÃƒÆ’Ã‚Â¡rio nÃƒÆ’Ã‚Â£o autenticado."
    });
  }
});

app.post("/api/preview-clone", async (req, res) => {
  try {


    const usuario = await autenticarUsuario(req);
    const voiceId = String(req.body.voiceId || "").trim();

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(voiceId)) {
      return res.status(400).json({ erro: "Identificador de voz invalido." });
    }

    const { data: voz, error } = await supabaseAdmin
      .from("vozes_clonadas")
      .select("cartesia_voice_id")
      .eq("id", voiceId)
      .eq("user_id", usuario.id)
      .single();

    if (error || !voz || !voz.cartesia_voice_id) {
      return res.status(404).json({ erro: "Voz clonada nao encontrada." });
    }

    if (!process.env.CARTESIA_API_KEY) {
      return res.status(500).json({ erro: "CARTESIA_API_KEY nao configurada." });
    }

    const resposta = await fetch("https://api.cartesia.ai/tts/bytes", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.CARTESIA_API_KEY}`,
        "Cartesia-Version": process.env.CARTESIA_API_VERSION || "2026-08-14",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model_id: "sonic-3.6",
        transcript: "Tudo bem? Seja bem-vindo!",
        voice: {
          mode: "id",
          id: voz.cartesia_voice_id
        },
        locale: "pt-BR",
        output_format: {
          container: "mp3",
          sample_rate: 44100,
          bit_rate: 128000
        }
      })
    });

    if (!resposta.ok) {
      const erroApi = await resposta.text();
      console.error("ERRO NA PREVIA CARTESIA:", erroApi);
      return res.status(502).json({ erro: "Nao foi possivel gerar a previa da voz." });
    }

    const audio = Buffer.from(await resposta.arrayBuffer());

    if (!audio.length) {
      return res.status(502).json({ erro: "A Cartesia retornou um audio vazio." });
    }

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", audio.length);
    res.setHeader("Cache-Control", "no-store");
    return res.send(audio);

  } catch (erro) {
    console.error("ERRO NA PREVIA DO CLONE:", erro.message);
    return res.status(500).json({ erro: erro.message || "Erro ao gerar previa." });
  }
});

function textosSaoSemelhantes(textoOriginal, textoNovo) {
  const normalizar = (texto) =>
    String(texto || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();

  const original = normalizar(textoOriginal);
  const novo = normalizar(textoNovo);

  if (!original || !novo) return false;
  if (original === novo) return true;

  const palavrasOriginais = new Set(original.split(" "));
  const palavrasNovas = new Set(novo.split(" "));

  let emComum = 0;
  for (const palavra of palavrasOriginais) {
    if (palavrasNovas.has(palavra)) emComum++;
  }

  const menorQuantidade = Math.min(
    palavrasOriginais.size,
    palavrasNovas.size
  );

  const maiorQuantidade = Math.max(
    palavrasOriginais.size,
    palavrasNovas.size
  );

  const sobreposicao = emComum / menorQuantidade;
  const semelhancaGlobal = emComum / maiorQuantidade;

  // Textos curtos: permitir pequenas correcoes.
  if (Math.max(original.length, novo.length) <= 30) {
    return Math.abs(original.length - novo.length) <= 8 &&
      emComum >= 2 &&
      sobreposicao >= 0.5;
  }

  // Textos maiores: permitir corrigir palavras e acrescentar
  // informacoes sem liberar anuncios completamente diferentes.
  return emComum >= 3 &&
    sobreposicao >= 0.75 &&
    semelhancaGlobal >= 0.45;
}
function calcularCreditosNecessarios(texto) {
  const quantidadeCaracteres = texto.trim().length;

  if (quantidadeCaracteres <= 0) {
    return 0;
  }

  return Math.ceil(quantidadeCaracteres / 800);
}

// =====================================================
// GERAR VOZ - ELEVENLABS
// =====================================================


// Acrescenta uma sobra natural ao final da locuÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o.
// Usa o FFmpeg jÃƒÆ’Ã‚Â¡ configurado no servidor.
async function adicionarCaudaSilencio(audioBuffer, segundos = 0.5) {
  return new Promise((resolve, reject) => {
    const processo = spawn(ffmpegPath, [
      "-hide_banner",
      "-loglevel", "error",
      "-i", "pipe:0",
      "-af", `areverse,afade=t=in:st=0:d=0.1,areverse,apad=pad_dur=${segundos}`,
      "-c:a", "libmp3lame",
      "-b:a", "128k",
      "-f", "mp3",
      "pipe:1"
    ]);

    const partes = [];
    const erros = [];

    processo.stdout.on("data", parte => partes.push(parte));
    processo.stderr.on("data", parte => erros.push(parte));
    processo.on("error", reject);

    processo.on("close", codigo => {
      if (codigo === 0 && partes.length) {
        resolve(Buffer.concat(partes));
      } else {
        reject(new Error(
          "Falha ao adicionar silÃƒÆ’Ã‚Âªncio: " +
          Buffer.concat(erros).toString()
        ));
      }
    });

    processo.stdin.on("error", erro => {
      if (erro.code !== "EPIPE") {
        console.error("Erro ao enviar ÃƒÆ’Ã‚Â¡udio ao FFmpeg:", erro.message);
      }
    });

    processo.stdin.end(audioBuffer);
  });
}
app.post(
  "/api/gerar-voz",
  async (req, res) => {
    let usuarioId = null;
    let creditosConsumidos = 0;
    let regeneracaoConsumida = false;

    try {
      const {
        texto,
        voiceId,
        speed,
        categoria,
        estilo,
        reverb,
        volumeReverb,
        instrucaoPersonalizada,
        regenerar = false,
      } = req.body;

      console.log("ESTILO RECEBIDO:", estilo);

      const vozesPermitidasAoVivo = [
        "rpNe0HOx7heUulPiOEaG",
        "xyyAflT5WWJ3HeqszUn0",
        "g2E836wHBXhsWq15NkoD",
      ];

      if (
        estilo === "aoVivoLoja" &&
        !vozesPermitidasAoVivo.includes(voiceId)
      ) {
        return res.status(400).json({
          erro: "O estilo Ao Vivo - Loja e Ofertas esta disponivel apenas para Celso, Henrique e Gustavo.",
        });
      }

      console.log("");
      console.log("=================================");
      console.log("GERANDO VOZ - ESTILO:", estilo);
      console.log("=================================");

      if (
        !texto ||
        typeof texto !== "string" ||
        !texto.trim()
      ) {
        return res.status(400).json({
          erro: "Digite um texto.",
        });
      }

      if (!voiceId) {
        return res.status(400).json({
          erro: "Nenhuma voz foi selecionada.",
        });
      }

      const textoLimpo = texto.trim();
      // MODERACAO DE SEGURANCA ANTES DO CONSUMO DE CREDITOS
      if (!openai) {
        return res.status(503).json({
          erro: "Verificacao de seguranca indisponivel. Nenhum credito foi consumido."
        });
      }

      try {
        const verificacao = await openai.moderations.create({
          model: "omni-moderation-latest",
          input: textoLimpo
        });

        if (verificacao.results?.[0]?.flagged) {
          return res.status(400).json({
            erro: "Este texto precisa ser revisado. Nenhum credito foi consumido."
          });
        }
      } catch (erroModeracao) {
        console.error("Falha na verificacao de seguranca:", erroModeracao.status || "erro");
        return res.status(503).json({
          erro: "Verificacao de seguranca indisponivel. Nenhum credito foi consumido."
        });
      }

      const quantidadeCaracteres = textoLimpo.length;
      const creditosNecessarios =
        calcularCreditosNecessarios(textoLimpo);

      console.log("Quantidade de caracteres:", quantidadeCaracteres);
      console.log("CrÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©ditos necessÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡rios:", creditosNecessarios);

      // =====================================================
      // AUTENTICAR USUÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚ÂRIO
      // =====================================================



    const usuario = await autenticarUsuario(req);
      usuarioId = usuario.id;

      // =====================================================
      // CONSUMIR CRÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â°DITOS
      //
      // 1 a 800       = 1 crÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©dito
      // 801 a 1600    = 2 crÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©ditos
      // 1601 a 2400   = 3 crÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©ditos
      // etc.
      // =====================================================

      if (regenerar === true) {
        const { data: ultimaGeracao, error: erroUltimaGeracao } =
          await supabaseAdmin
            .from("ultima_geracao_regeneracao")
            .select("texto")
            .eq("user_id", usuarioId)
            .maybeSingle();

        if (erroUltimaGeracao) {
          console.error("ERRO AO VALIDAR ULTIMA GERACAO:", erroUltimaGeracao);
          throw new Error("Nao foi possivel validar a ultima locucao.");
        }

        if (
          !ultimaGeracao ||
          !textosSaoSemelhantes(ultimaGeracao.texto, textoLimpo)
        ) {
          return res.status(400).json({
            erro: "A regeneracao permite corrigir o texto da ultima locucao, mas nao criar um anuncio diferente. Use os creditos normais para isso."
          });
        }

        await consumirRegeneracao(usuarioId);
        regeneracaoConsumida = true;
        console.log("Uma regeneracao foi consumida.");
      } else {
        await consumirCreditos(
          usuarioId,
          creditosNecessarios
        );

        creditosConsumidos = creditosNecessarios;
        console.log("Creditos consumidos:", creditosConsumidos);
      }

      console.log("Voice ID:", voiceId);
      console.log("Texto:", textoLimpo);

      // =====================================================
      // ESTILOS DE LOCUÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢O - ELEVEN V3
      // =====================================================

      let textoParaVoz = textoLimpo;
let estabilidadeEstilo = 0.50;

if (estilo === "animado") {
  textoParaVoz = `[excited] ${textoLimpo}`;
  estabilidadeEstilo = 0.45;

} else if (estilo === "muitoAnimado") {
  textoParaVoz = `[excited] ${textoLimpo}`;
  estabilidadeEstilo = 0.40;

} else if (estilo === "superImpacto") {
  textoParaVoz = `[shouts] ${textoLimpo}`;
  estabilidadeEstilo = 0.42;

} else if (estilo === "serio") {
  textoParaVoz = `[serious] ${textoLimpo}`;
  estabilidadeEstilo = 0.65;

} else if (estilo === "urgente") {
  textoParaVoz = `[shouts] ${textoLimpo}`;
  estabilidadeEstilo = 0.40;

} else if (estilo === "comercial") {
  textoParaVoz = `[excited] ${textoLimpo}`;
  estabilidadeEstilo = 0.45;

} else if (estilo === "festa") {
  textoParaVoz = `[happily] ${textoLimpo}`;
  estabilidadeEstilo = 0.42;

} else if (estilo === "solene") {
  textoParaVoz = `[calm] [serious] ${textoLimpo}`;
  estabilidadeEstilo = 0.72;

} else if (estilo === "aoVivoLoja") {
  textoParaVoz = `[excited] [happily] ${textoLimpo}`;
  estabilidadeEstilo = 0.42;
}

      // INSTRUÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢O PERSONALIZADA - INTERPRETAÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢O COM IA
      // =====================================================

      if (
        estilo !== "aoVivoLoja" &&
        instrucaoPersonalizada &&
        instrucaoPersonalizada.trim()
      ) {
        try {
          console.log("INSTRUÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢O PERSONALIZADA:", instrucaoPersonalizada);

          const interpretacao = await openai.responses.create({
            model: "gpt-5.6-luna",
            instructions: `
VocÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âª ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â© um diretor de voz para locuÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âµes profissionais em portuguÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âªs do Brasil.

Receba a instruÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o do cliente e transforme-a SOMENTE em uma combinaÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o de tags de interpretaÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o compatÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­veis com o ElevenLabs V3.

Tags permitidas:
[excited]
[happily]
[shouts]
[serious]
[calm]

Regras:
- Entenda o sentido completo da instruÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o.
- "locutor de rÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡dio", "rÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡dio", "chamada de rÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡dio" normalmente indica [excited].
- "futebol", "narraÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o de gol", "narrador esportivo" pode usar [excited] [shouts].
- "muito animado", "empolgado", "muita energia" pode usar [excited] [happily].
- "forte", "impactante", "chamando atenÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o" pode usar [shouts].
- "sÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©rio", "institucional", "autoridade", "profissional" pode usar [serious].
- "calmo", "tranquilo", "emocional" pode usar [calm].
- Combine tags quando fizer sentido.
- Nunca invente tags.
- Nunca escreva explicaÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âµes.
- Retorne SOMENTE as tags, separadas por espaÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§o.
- Se nenhuma tag for adequada, retorne [calm].
            `,
            input: instrucaoPersonalizada.trim(),
          });

          const tagsInterpretadas =
            interpretacao.output_text?.trim() || "[calm]";

          const tagsValidas = tagsInterpretadas
            .match(/\[(excited|happily|shouts|serious|calm)\]/g);

          if (tagsValidas && tagsValidas.length > 0) {
            const tagsUnicas = [...new Set(tagsValidas)];

            textoParaVoz =
              `${tagsUnicas.join(" ")} ${textoLimpo}`;

            console.log(
              "TAGS INTERPRETADAS PELA IA:",
              tagsUnicas
            );
          } else {
            console.log(
              "IA nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o retornou tags vÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡lidas. Mantendo estilo selecionado."
            );
          }

        } catch (erroInstrucao) {
          console.error(
            "ERRO AO INTERPRETAR INSTRUÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢O PERSONALIZADA:",
            erroInstrucao.message
          );

          console.log(
            "Continuando geraÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o com o estilo selecionado."
          );
        }
      }
      // IDENTIFICAR PROVEDOR DA VOZ
      // =====================================================

      const ehUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(voiceId));

      let vozClonada = null;
      let erroVozClonada = null;

      if (ehUuid) {
        const resultadoVozClonada = await supabaseAdmin
          .from("vozes_clonadas")
          .select("cartesia_voice_id")
          .eq("id", voiceId)
          .eq("user_id", usuarioId)
          .maybeSingle();

        vozClonada = resultadoVozClonada.data;
        erroVozClonada = resultadoVozClonada.error;
      }

      if (erroVozClonada) {
        console.error("ERRO AO IDENTIFICAR VOZ CLONADA:");
        console.error(JSON.stringify(erroVozClonada, null, 2));
        console.log("Continuando pelo fluxo ElevenLabs.");
      }

      let resposta;

      if (vozClonada) {
        if (!vozClonada.cartesia_voice_id) {
          throw new Error("O identificador da voz Cartesia nÃƒÆ’Ã‚Â£o estÃƒÆ’Ã‚Â¡ cadastrado.");
        }

        if (!process.env.CARTESIA_API_KEY) {
          throw new Error("CARTESIA_API_KEY nÃƒÆ’Ã‚Â£o configurada.");
        }

        console.log("GERANDO COM CARTESIA. VOZ:", vozClonada.cartesia_voice_id);

        resposta = await fetch("https://api.cartesia.ai/tts/bytes", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${process.env.CARTESIA_API_KEY}`,
            "Cartesia-Version": process.env.CARTESIA_API_VERSION || "2026-08-14",
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            model_id: "sonic-3",
            transcript: textoParaVoz,
            voice: {
              mode: "id",
              id: vozClonada.cartesia_voice_id
            },
            language: "pt",
            output_format: {
              container: "mp3",
              sample_rate: 44100,
              bit_rate: 128000
            }
          })
        });
      } else {
        if (!process.env.ELEVENLABS_API_KEY) {
          throw new Error("ELEVENLABS_API_KEY nÃƒÆ’Ã‚Â£o configurada.");
        }

        console.log("GERANDO COM ELEVENLABS. VOZ:", voiceId);

        resposta = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
          {
            method: "POST",
            headers: {
              "xi-api-key": process.env.ELEVENLABS_API_KEY,
              "Content-Type": "application/json",
              "Accept": "audio/mpeg"
            },
            body: JSON.stringify({
              text: textoParaVoz,
              model_id: "eleven_v3",
              language_code: "pt",
              voice_settings: {
                stability: estabilidadeEstilo,
                style: 0
              },
              output_format: "mp3_44100_128"
            })
          }
        );
      }

      if (!resposta.ok) {
        const erroApi = await resposta.text();
        console.error("ERRO NO PROVEDOR DE VOZ:", erroApi);
        throw new Error(erroApi || "Erro ao gerar ÃƒÆ’Ã‚Â¡udio.");
      }

      let audio = Buffer.from(await resposta.arrayBuffer());

      if (!audio.length) {
        throw new Error("O provedor retornou um ÃƒÆ’Ã‚Â¡udio vazio.");
      }

      console.log("ÃƒÆ’Ã‚ÂUDIO RECEBIDO:", audio.length, "bytes");
      // =====================================================

      if (voiceId === "Gxi5hLxJ4skjTWK8XHBJ") {
        console.log("Aplicando equaliza??o exclusiva do Toledo.");
        audio = await aplicarEqualizacaoToledo(audio);
      }

      // VELOCIDADE OPCIONAL
      // =====================================================

      if (
        speed !== undefined &&
        speed !== null &&
        Number(speed) !== 1
      ) {
        audio =
          await alterarVelocidade(
            audio,
            Number(speed)
          );
      }

      if (!audio.length) {
        throw new Error(
          "O ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡udio ficou vazio apÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â³s o processamento."
        );
      }

      res.set({
        "Content-Type":
          "audio/mpeg",

        "Content-Length":
          audio.length.toString(),

        "Cache-Control":
          "no-store",

        // Informa ao frontend quantos crÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©ditos foram usados.
        "X-Creditos-Consumidos":
          creditosConsumidos.toString(),
      });

      const aplicarEco =
        estilo === "aoVivoLoja" || Boolean(reverb);

      if (aplicarEco) {
        const intensidadeEco =
          estilo === "aoVivoLoja"
            ? 65
            : Number(volumeReverb ?? 0);

        console.log(
          "APLICANDO REVERB DIRETO:",
          estilo,
          intensidadeEco + "%"
        );

        audio = await aplicarReverbDireto(
          audio,
          intensidadeEco
        );

        if (!audio || !audio.length) {
          throw new Error("O reverb retornou um ?udio vazio.");
        }

        res.set(
          "Content-Length",
          audio.length.toString()
        );
      }

      {
        const { error: erroSalvarUltimaGeracao } = await supabaseAdmin
          .from("ultima_geracao_regeneracao")
          .upsert(
            { user_id: usuarioId, texto: textoLimpo, updated_at: new Date().toISOString() },
            { onConflict: "user_id" }
          );

        if (erroSalvarUltimaGeracao) {
          console.error("ERRO AO SALVAR ULTIMA GERACAO:", erroSalvarUltimaGeracao);
          throw new Error("Nao foi possivel registrar a ultima locucao.");
        }
      }

      audio = await adicionarCaudaSilencio(audio, 0.5);
      res.set("Content-Length", audio.length.toString());
      res.send(audio);
    } catch (erro) {
      console.error("");
      console.error(
        "ERRO AO GERAR VOZ:"
      );
      console.error(erro);

      // =====================================================
      // DEVOLVER CRÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â°DITOS SE A GERAÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢O FALHAR
      // =====================================================

      if (usuarioId && regeneracaoConsumida) {
        try {
          await devolverRegeneracao(usuarioId);
          console.log("Regeneracao devolvida apos falha na geracao.");
        } catch (erroDevolucao) {
          console.error("ERRO AO DEVOLVER REGENERACAO:", erroDevolucao);
        }
      }

      if (
        usuarioId &&
        creditosConsumidos > 0
      ) {
        await devolverCreditos(
          usuarioId,
          creditosConsumidos
        );

        console.log(
          "CrÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©ditos devolvidos:",
          creditosConsumidos
        );
      }

      const mensagem =
        erro?.message ||
        "NÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­vel gerar a voz.";

      const semCreditos =
        mensagem.toLowerCase().includes(
          "crÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©ditos insuficientes"
        );

      res.status(
        semCreditos ? 402 : 500
      ).json({
        erro: semCreditos
          ? "VocÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âª nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o possui crÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©ditos suficientes para gerar essa locuÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o."
          : mensagem,
      });
    }
  }
);


// =====================================================
// MIXAGEM COM TRILHA DA FÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚ÂBRICA
//
// O frontend envia:
// - audioBase64
// - trilhaSelecionada
// - segundosInicio
// - segundosFinal
// =====================================================

// =====================================================
// DJ EXPRESS - GERACAO DE JINGLES COM EFEITOS
// Custo: 1 credito a cada 100 caracteres
// =====================================================


// =====================================================
// CRIAR JINGLE MUSICAL - GERACAO INDEPENDENTE
// 30 segundos = 2 creditos | 60 segundos = 3 creditos
// =====================================================

app.post("/api/gerar-jingle-musical", async (req, res) => {
  let usuarioId = null;
  let creditosConsumidos = 0;

  try {
    const nome = String(req.body?.nome || "").trim().slice(0, 80);
    const descricao = String(req.body?.descricao || "").trim().slice(0, 1500);
    const estilo = String(req.body?.estilo || "").trim();
    const duracao = Number(req.body?.duracao);
    const voz = String(req.body?.voz || "feminina");
    const entrada = String(req.body?.entrada || "cantando");
    const modo = String(req.body?.modo || "").trim();
    const letra = typeof req.body?.letra === "string" ? req.body.letra.trim() : "";
    const letraAprovada = req.body?.letraAprovada === true;

    if (!nome || !descricao) {
      return res.status(400).json({
        erro: "Informe o nome do estabelecimento e os detalhes do jingle."
      });
    }

    if (![30, 60].includes(duracao)) {
      return res.status(400).json({
        erro: "Escolha uma duraÃƒÂ§ÃƒÂ£o vÃƒÂ¡lida: 30 ou 60 segundos."
      });
    }

    if (!["ia", "propria"].includes(modo)) {
      return res.status(400).json({ erro: "Escolha como deseja criar a letra." });
    }

    if (!letra || letra.length > 4000) {
      return res.status(400).json({ erro: "Informe uma letra com até 4000 caracteres." });
    }

    if (modo === "ia" && !letraAprovada) {
      return res.status(400).json({ erro: "Aprove a letra criada pela IA antes de gerar a música." });
    }
    const estilosMusicais = {
      "sertanejo": [
        "modern Brazilian sertanejo universitario hit",
        "upbeat contemporary Brazilian country pop",
        "bright rhythmic acoustic steel string guitar strumming",
        "catchy electric guitar melodic riffs and fills",
        "strong live pop country drum kit with energetic kick snare and cymbals",
        "driving melodic bass guitar",
        "modern polished radio production",
        "expressive Brazilian Portuguese melodic lead vocals",
        "rich male and female backing harmonies",
        "big catchy emotional sing along chorus"
      ],
      "forro": [
        "very lively traditional northeastern Brazilian festa junina forro",
        "authentic joyful Sao Joao festival atmosphere",
        "prominent energetic accordion sanfona melodies throughout",
        "strong swinging zabumba rhythm",
        "bright fast triangle percussion",
        "full live drum kit with energetic kick snare toms and cymbals",
        "driving electric bass supporting the dance groove",
        "traditional northeastern forro rhythm combined with a powerful modern live band",
        "festive melodic Brazilian Portuguese singing",
        "exciting group backing vocals and joyful chorus",
        "high energy danceable Sao Joao band arrangement"
      ],
      "piseiro": [
        "modern Brazilian piseiro popular northeastern dance music",
        "contemporary piseiro groove with authentic vaquejada swing",
        "prominent rhythmic electronic keyboard and regional keyboard riffs",
        "deep bouncy syncopated bass groove",
        "tight punchy electronic kick and snare piseiro beat",
        "distinctive repetitive piseiro percussion pattern",
        "accordion used for melodic northeastern accents, not a traditional full forro arrangement",
        "modern clean keyboard textures and rhythmic instrumental hooks",
        "melodic expressive northeastern Brazilian Portuguese singing",
        "catchy repeated sung chorus with strong rhythmic phrasing",
        "modern energetic vaquejada party atmosphere",
        "polished contemporary Brazilian piseiro production"
      ],
      "pagode": [
        "modern upbeat Brazilian pagode hit",
        "joyful contemporary pagode groove made for dancing and singing along",
        "prominent bright rhythmic cavaquinho riffs",
        "punchy tantan and surdo percussion",
        "lively pandeiro and repique de mao patterns",
        "tight modern pagode percussion ensemble",
        "warm melodic electric bass groove",
        "modern polished band arrangement",
        "expressive joyful Brazilian Portuguese lead singing",
        "energetic group backing vocals and call and response",
        "catchy uplifting chorus with strong melody",
        "festive contemporary Brazilian pagode production"
      ],
      "gospel": [
        "uplifting high-energy Brazilian contemporary gospel",
        "inspiring joyful Christian praise music",
        "expressive piano and powerful church organ",
        "dynamic live band arrangement",
        "strong uplifting drums and warm bass",
        "bright melodic electric guitar accents",
        "powerful heartfelt lead vocals",
        "rich gospel choir harmonies",
        "joyful congregational vocal responses",
        "memorable inspiring Brazilian Portuguese chorus",
        "emotional musical build with a triumphant uplifting finish"
      ],
      "pop-rock": [
        "modern Brazilian mainstream pop music with a subtle pop rock touch",
        "strong pop songwriting and catchy commercial melody",
        "polished contemporary pop production",
        "bright clean electric guitar accents and melodic hooks",
        "light crunchy guitars used as accents, never heavy distorted riffs",
        "tight energetic modern pop drum kit",
        "smooth melodic bass supporting the pop groove",
        "modern synthesizer textures used subtly behind the band",
        "expressive melodic Brazilian Portuguese lead vocals",
        "layered catchy backing vocal harmonies",
        "big memorable radio friendly pop chorus",
        "predominantly pop arrangement with a tasteful rock flavor"
      ],
      "funk": [
        "authentic modern Brazilian funk carioca DJ production",
        "powerful Brazilian baile funk beat",
        "distinctive tamborzao and contemporary funk percussion patterns",
        "heavy punchy sub bass and deep 808 bass hits",
        "strong electronic kick drum and sharp syncopated snare",
        "creative DJ rhythmic cuts fills and beat variations",
        "electronic percussion loops and energetic dance groove",
        "short rhythmic Brazilian Portuguese vocal phrases",
        "catchy repetitive chant style chorus",
        "high energy Brazilian baile atmosphere",
        "club ready modern Brazilian funk production",
        "strong beat drops and DJ style transitions"
      ],
      "eletronica": [
        "high-energy Brazilian electronic dance pop",
        "modern polished electronic dance music production",
        "powerful bright synthesizer melodies and hooks",
        "punchy electronic kick and dance drums",
        "deep powerful electronic bass",
        "driving energetic dance groove",
        "uplifting synth layers and rhythmic builds",
        "catchy melodic drops between vocal sections",
        "clear energetic Brazilian Portuguese sung vocals",
        "big memorable dance chorus",
        "professional radio-ready electronic arrangement"
      ]
    };

    const estilosNegativos = {
      "sertanejo": [
        "pagode percussion", "samba groove", "cavaquinho lead",
        "traditional forro", "zabumba led arrangement", "piseiro beat",
        "funk carioca", "baile funk", "heavy EDM"
      ],
      "forro": [
        "pagode groove", "samba pagode", "cavaquinho led arrangement",
        "sertanejo universitario groove", "piseiro keyboard beat",
        "funk carioca", "baile funk", "trap", "house music", "techno"
      ],
      "piseiro": [
        "traditional slow pe de serra forro arrangement",
        "zabumba and triangle as the dominant entire arrangement",
        "traditional acoustic forro band sound",
        "funk carioca", "baile funk", "tamborzao",
        "trap beat", "hip hop beat", "spoken rap",
        "house music", "techno", "trance", "EDM",
        "heavy rock", "pagode", "samba"
      ],
      "pagode": [
        "sertanejo", "forro", "piseiro", "funk carioca",
        "rock guitar riffs", "heavy rock", "EDM",
        "electronic dance beat", "traditional acoustic samba only"
      ],
      "gospel": [
        "pagode", "samba", "forro", "piseiro",
        "secular party music", "heavy electronic dance music"
      ],
      "pop-rock": [
        "heavy metal", "hard rock", "punk rock",
        "aggressive distorted guitar riffs",
        "heavy rock drums", "pagode", "samba",
        "forro", "piseiro", "funk carioca"
      ],
      "funk": [
        "sertanejo", "forro", "piseiro", "pagode",
        "acoustic country music", "traditional samba",
        "rock band arrangement", "heavy metal",
        "house music", "trance", "generic EDM",
        "soft acoustic pop", "cavaquinho led arrangement"
      ],
      "eletronica": [
        "pagode", "samba", "forro", "piseiro tradicional",
        "acoustic sertanejo", "traditional country music"
      ]
    };


    if (!estilosMusicais[estilo]) {
      return res.status(400).json({
        erro: "Estilo musical invÃƒÂ¡lido."
      });
    }

    if (!["feminina", "masculina"].includes(voz)) {
      return res.status(400).json({ erro: "Escolha uma voz vÃ¡lida." });
    }

    if (!["cantando", "introducao"].includes(entrada)) {
      return res.status(400).json({ erro: "Escolha uma entrada vÃ¡lida." });
    }

    const usuario = await autenticarUsuario(req);
    usuarioId = usuario.id;
    // MODERACAO DE SEGURANCA DO JINGLE
    if (!openai) {
      return res.status(503).json({
        erro: "Verificacao de seguranca indisponivel. Nenhum credito foi consumido."
      });
    }

    try {
      const verificacao = await openai.moderations.create({
        model: "omni-moderation-latest",
        input: nome + ". " + descricao + ". " + letra
      });

      if (verificacao.results?.[0]?.flagged) {
        return res.status(400).json({
          erro: "Conteudo impróprio identificado. Revise o texto. Nenhum credito foi consumido."
        });
      }
    } catch (erroModeracao) {
      console.error("Falha na moderacao do jingle:", erroModeracao.status || "erro");
      return res.status(503).json({
        erro: "Verificacao de seguranca indisponivel. Nenhum credito foi consumido."
      });
    }

    if (!process.env.ELEVENLABS_API_KEY) {
      throw new Error("A integraÃƒÂ§ÃƒÂ£o de geraÃƒÂ§ÃƒÂ£o musical nÃƒÂ£o estÃƒÂ¡ configurada.");
    }

    const custo = duracao === 30 ? 2 : 3;

    await consumirCreditos(usuarioId, custo);
    creditosConsumidos = custo;

    const estilosVocais = {
      "sertanejo": [
        "expressive modern Brazilian sertanejo universitario singing",
        "strong melodic lead vocal with emotional interpretation",
        "confident rhythmic phrasing and catchy chorus",
        "rich harmonized backing vocals"
      ],
      "forro": [
        "joyful energetic northeastern Brazilian Sao Joao forro singing",
        "lively expressive regional vocal delivery",
        "strong melodic phrases dancing with accordion and full drum band",
        "festive powerful sing along chorus"
      ],
      "piseiro": [
        "modern northeastern Brazilian piseiro melodic singing",
        "expressive regional vocal character with contemporary popular delivery",
        "rhythmic melodic phrasing locked to the modern piseiro beat",
        "catchy repeated sung chorus with vaquejada energy",
        "confident natural singing, not rap and not traditional slow forro"
      ],
      "pagode": [
        "joyful animated modern Brazilian pagode singing",
        "warm expressive melodic lead vocal",
        "swinging rhythmic phrasing following the pagode groove",
        "lively group call and response vocals",
        "energetic catchy contemporary pagode chorus"
      ],
      "pop-rock": [
        "clear melodic contemporary Brazilian pop singing",
        "polished expressive radio friendly lead vocal",
        "catchy pop phrasing with a subtle rock attitude",
        "memorable melodic chorus, never aggressive rock singing"
      ],
      "funk": [
        "authentic energetic Brazilian funk DJ style vocal delivery",
        "confident rhythmic spoken sung phrasing",
        "short catchy repetitive chant style vocal lines",
        "strong syncopated accents locked tightly to the funk beat",
        "energetic Brazilian baile funk chorus"
      ]
    };


    const estilosComVoz = [
      ...estilosMusicais[estilo],
      ...(estilosVocais[estilo] || [
        "expressive Brazilian Portuguese lead singing",
        "catchy commercial chorus"
      ]),
      voz === "feminina" ? "clear natural female lead voice" : "clear natural male lead voice",
      "accurately pitched vocals in the musical key",
      "stable vocal intonation and controlled melodic notes",
      "lead vocal melody follows the instrumental harmony and chord progression",
      "precise vocal timing tightly locked to the instrumental beat",
      "every syllable naturally aligned with the musical meter",
      "consistent tempo without rushing or dragging the lyrics",
      "natural melodic phrasing with clear beginnings and endings",
      "professional balanced lead vocal clearly integrated with the instruments",
      "Brazilian Portuguese lyrics with clear intelligible pronunciation"
    ];
    const introMs = 3000;

    const chunksJingle = entrada === "introducao"
      ? [
          {
            text: "[Intro]\n{short instrumental intro}",
            duration_ms: introMs,
            positive_styles: [
              ...estilosMusicais[estilo].filter(item => !/vocal|sung/i.test(item)),
              "short instrumental intro"
            ],
            negative_styles: [...estilosNegativos[estilo], "vocals", "singing"],
            context_adherence: "high"
          },
          {
            text: "[Chorus]\n" + letra,
            duration_ms: (duracao * 1000) - introMs,
            positive_styles: estilosComVoz,
            negative_styles: [...estilosNegativos[estilo], "spoken narration", "instrumental only"],
            context_adherence: "high"
          }
        ]
      : [
          {
            text: "[Chorus]\n" + letra,
            duration_ms: duracao * 1000,
            positive_styles: estilosComVoz,
            negative_styles: [...estilosNegativos[estilo], "spoken narration", "instrumental only"],
            context_adherence: "high"
          }
        ];
    const respostaMusica = await fetch(
      "https://api.elevenlabs.io/v1/music",
      {
        method: "POST",
        headers: {
          "xi-api-key": process.env.ELEVENLABS_API_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model_id: "music_v2_5",
          composition_plan: {
            chunks: chunksJingle
          }
        })
      }
    );

    if (!respostaMusica.ok) {
      const erroAPI = await respostaMusica.text();
      console.error("ERRO ELEVENLABS MUSIC:", erroAPI);
      throw new Error("A plataforma musical nÃƒÂ£o conseguiu gerar o jingle. Tente novamente.");
    }

    const audio = Buffer.from(await respostaMusica.arrayBuffer());

    if (!audio.length) {
      throw new Error("A plataforma retornou um ÃƒÂ¡udio vazio.");
    }

    res.set("Content-Type", "audio/mpeg");
    res.set("Content-Length", audio.length.toString());
    res.set("Cache-Control", "no-store");
    res.set("X-Creditos-Consumidos", custo.toString());
    res.send(audio);

  } catch (erro) {
    console.error("ERRO AO GERAR JINGLE MUSICAL:", erro);

    if (usuarioId && creditosConsumidos > 0) {
      await devolverCreditos(usuarioId, creditosConsumidos);
      console.log("CrÃƒÂ©ditos devolvidos apÃƒÂ³s falha no jingle:", creditosConsumidos);
    }

    const mensagem = erro?.message || "NÃƒÂ£o foi possÃƒÂ­vel gerar o jingle.";
    const semCreditos = mensagem.toLowerCase().includes("insuficiente");

    res.status(semCreditos ? 402 : 500).json({
      erro: semCreditos
        ? "VocÃƒÂª nÃƒÂ£o possui crÃƒÂ©ditos suficientes para gerar esse jingle."
        : mensagem
    });
  }
});

app.post("/api/gerar-jingle-dj", async (req, res) => {
  let usuarioId = null;
  let creditosConsumidos = 0;
  let custoDJ = 1;

  try {
    const { texto, nomeDJ, voiceId, estilo } = req.body || {};

    const estilosPermitidos = [
      "pancadao",
      "reiDaPista",
      "fantasma",
      "explosao",
      "assinaturaDJ",
      "alerta"
    ];

    const textoLimpo = typeof texto === "string" ? texto.trim() : "";
    const nomeLimpo = typeof nomeDJ === "string" ? nomeDJ.trim() : "";

    if (!nomeLimpo || nomeLimpo.length > 60) {
      return res.status(400).json({
        erro: "Informe o nome do DJ, com no maximo 60 caracteres."
      });
    }

    if (!textoLimpo || textoLimpo.length > 800) {
      return res.status(400).json({
        erro: "Digite o texto do jingle, com no maximo 800 caracteres."
      });
    }

    const vozesPermitidasDJ = [
      "rz25pon9uanPpUGOW98Y",
      "cxaKsaoZvZoce6kBBu0n",
      "rpNe0HOx7heUulPiOEaG",
      "0utPdY4y5ppoXQxzubar",
      "xyyAflT5WWJ3HeqszUn0",
      "xqmVsyH6TEc0qQYSNT8P",
      "B7HqRIxroDpybJI9vXMj",
      "a5zGngtwpITbxmy3Sekk",
      "DQRaZFBAlsnenMlFVe0R",
      "g2E836wHBXhsWq15NkoD",
      "8Rw0UhFNLhw1t75pidLJ",
      "3T1fxRR4KTmnl9K43DtE",
      "Tkf2paIF3z04RS9egsf2",
      "myEJoaX0UkuoJmX7w2Rf",
      "qn85SVnJvSWg5wutkjZa",
      "u1vCfFgLgJ3YbJEqXmbf",
      "exVv2CbwvTu1WNVuSWXs",
      "gyiJ08WU9Wi2LNY7nTcB",
      "Oxtl4GQ22m0Q0rh8YGCI",
      "0Np4P6bO9DGhECZoT8Ls",
      "qPAKBzRQkQs6EIhLSbMi",
      "UaeEQHfiDI8l58WWXiwS",
      "oQL5kq26ctJzupM0mJot",
      "mmUpm90TBHi5276nYDJk",
      "GiNbP6xPhrH6X8DJBD08",
      "g0iauLqQtYFe6LlIx8oy",
      "QbKKWw1Bp1k0ycDNqoY7",
];

    if (
      typeof voiceId !== "string" ||
      !vozesPermitidasDJ.includes(voiceId)
    ) {
      return res.status(400).json({
        erro: "Selecione uma voz valida."
      });
    }

    if (!estilosPermitidos.includes(estilo)) {
      return res.status(400).json({
        erro: "Selecione um efeito DJ valido."
      });
    }

    if (!process.env.ELEVENLABS_API_KEY) {
      return res.status(500).json({
        erro: "ELEVENLABS_API_KEY nao configurada."
      });
    }

    if (!openai) {
      return res.status(503).json({
        erro: "Verificacao de seguranca indisponivel. Nenhum credito foi consumido."
      });
    }

    try {
      const verificacao = await openai.moderations.create({
        model: "omni-moderation-latest",
        input: nomeLimpo + ". " + textoLimpo
      });

      if (verificacao.results?.[0]?.flagged) {
        return res.status(400).json({
          erro: "Este texto precisa ser revisado. Nenhum credito foi consumido."
        });
      }
    } catch (erroModeracao) {
      console.error("DJ EXPRESS - erro na moderacao:", erroModeracao.message);
      return res.status(503).json({
        erro: "Verificacao de seguranca indisponivel. Nenhum credito foi consumido."
      });
    }



    const usuario = await autenticarUsuario(req);
    usuarioId = usuario.id;

    custoDJ = Math.ceil(textoLimpo.length / 100);
    await consumirCreditos(usuarioId, custoDJ);
    creditosConsumidos = custoDJ;

    console.log(
      "DJ EXPRESS - caracteres:",
      textoLimpo.length,
      "| creditos cobrados:",
      custoDJ
    );

    const textoParaVoz = "[excited] " + nomeLimpo + "! " + textoLimpo;

    const resposta = await fetch(
      "https://api.elevenlabs.io/v1/text-to-speech/" +
        encodeURIComponent(voiceId),
      {
        method: "POST",
        headers: {
          "xi-api-key": process.env.ELEVENLABS_API_KEY,
          "Content-Type": "application/json",
          "Accept": "audio/mpeg"
        },
        body: JSON.stringify({
          text: textoParaVoz,
          model_id: "eleven_v3",
          language_code: "pt",
          voice_settings: {
            stability: 0.42,
            style: 0
          },
          output_format: "mp3_44100_128"
        })
      }
    );

    if (!resposta.ok) {
      const detalhe = (await resposta.text()).slice(0, 500);
      console.error("DJ EXPRESS - erro ElevenLabs:", detalhe);
      throw new Error("A ElevenLabs nao conseguiu gerar o jingle. Tente novamente.");
    }

    let audio = Buffer.from(await resposta.arrayBuffer());

    if (!audio.length) {
      throw new Error("A ElevenLabs retornou um audio vazio.");
    }

    audio = await aplicarEfeitoDJ(audio, estilo);
    audio = await adicionarEcoFinalDJ(audio);
    audio = await adicionarLaserDJ(audio);

    if (!audio || !audio.length) {
      throw new Error("Nao foi possivel aplicar o efeito DJ.");
    }

    res.set({
      "Content-Type": "audio/mpeg",
      "Content-Length": audio.length.toString(),
      "Cache-Control": "no-store",
      "X-Creditos-Consumidos": String(creditosConsumidos)
    });

    return res.send(audio);
  } catch (erro) {
    console.error("DJ EXPRESS - falha na geracao:", erro);

    if (usuarioId && creditosConsumidos > 0) {
      try {
        const devolucao = await devolverCreditos(
          usuarioId,
          creditosConsumidos
        );

        if (typeof devolucao === "number" && Number.isFinite(devolucao)) {
          console.log(
            "DJ EXPRESS - devolucao confirmada. Novo saldo:",
            devolucao
          );
        } else {
          console.error(
            "DJ EXPRESS - ATENCAO: retorno inesperado ao devolver creditos:",
            devolucao
          );
        }
      } catch (erroDevolucao) {
        console.error(
          "DJ EXPRESS - FALHA AO DEVOLVER CREDITOS:",
          erroDevolucao
        );
      }
    }

    if (res.headersSent) {
      return;
    }

    const mensagem =
      erro?.message || "Nao foi possivel gerar o jingle DJ.";

    const semCreditos = /cr[eÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â©]ditos insuficientes/i.test(mensagem);

    return res.status(semCreditos ? 402 : 500).json({
      erro: semCreditos
        ? `Voce nao possui creditos suficientes. Sao necessarios ${custoDJ} creditos.`
        : mensagem
    });
  }
});
async function mixarVinhetaRadioIA(audioBuffer, estilo, trilhasUsadas, efeitosUsados) {
  const base = path.join(__dirname, "public", "radio ia");

  const categoriasPorEstilo = {
    popular: ["variado", "radio", "eletronica"],
    sertanejo: ["sertanejo"],
    jovem: ["eletronica"],
    gospel: ["gospel"],
    adulta: ["romantico", "radio"],
    moderna: ["eletronica"],
    forro: ["forrÃƒÆ’Ã‚Â³"],
    esporte: ["esporte"],
    noticias: ["noticias"],
    natal: ["natal"]
  };

  const categorias = categoriasPorEstilo[estilo] || ["variado", "radio"];

  const trilhas = categorias.flatMap(categoria => {
    const pasta = path.join(base, categoria);
    if (!fs.existsSync(pasta)) return [];

    return fs.readdirSync(pasta)
      .filter(nome => /\.mp3$/i.test(nome))
      .map(nome => path.join(pasta, nome));
  });

  if (!trilhas.length) {
    throw new Error("Nenhuma trilha encontrada para o estilo " + estilo);
  }

  const pastaEfeitos = path.join(base, "efeito");
  const efeitos = fs.existsSync(pastaEfeitos)
    ? fs.readdirSync(pastaEfeitos)
        .filter(nome => /\.mp3$/i.test(nome))
        .map(nome => path.join(pastaEfeitos, nome))
    : [];

  function sortear(arquivos, usados) {
    let disponiveis = arquivos.filter(arquivo => !usados.has(arquivo));

    if (!disponiveis.length) {
      usados.clear();
      disponiveis = arquivos;
    }

    const escolhido = disponiveis[Math.floor(Math.random() * disponiveis.length)];
    usados.add(escolhido);
    return escolhido;
  }

  const trilha = sortear(trilhas, trilhasUsadas);
  const efeito = efeitos.length ? sortear(efeitos, efeitosUsados) : null;

  const args = [
    "-hide_banner", "-loglevel", "error",
    "-i", "pipe:0",
    "-stream_loop", "-1", "-i", trilha
  ];

  if (efeito) args.push("-i", efeito);

  let filtro =
    "[0:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,adelay=delays=2000:all=1,apad=pad_dur=2[voz];" +
    "[1:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=0.14[trilha];";

  if (efeito) {
    filtro +=
      "[2:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo," +
      "atrim=duration=1.8,asetpts=PTS-STARTPTS,adelay=250|250,volume=0.22[fx];" +
      "[voz][trilha][fx]amix=inputs=3:duration=first:dropout_transition=0:normalize=0," +
      "alimiter=limit=0.95,areverse,afade=t=in:d=2,areverse[out]";
  } else {
    filtro +=
      "[voz][trilha]amix=inputs=2:duration=first:dropout_transition=0:normalize=0," +
      "alimiter=limit=0.95,areverse,afade=t=in:d=2,areverse[out]";
  }

  args.push(
    "-filter_complex", filtro,
    "-map", "[out]",
    "-c:a", "libmp3lame",
    "-b:a", "192k",
    "-ar", "44100",
    "-ac", "2",
    "-f", "mp3",
    "pipe:1"
  );

  return new Promise((resolve, reject) => {
    const processo = spawn(ffmpegPath, args);
    const partes = [];
    let stderr = "";

    processo.stdout.on("data", parte => partes.push(parte));
    processo.stderr.on("data", parte => {
      stderr += parte.toString();
    });

    processo.on("error", reject);

    processo.stdin.on("error", erro => {
      if (erro.code !== "EPIPE") reject(erro);
    });

    processo.on("close", codigo => {
      const resultado = Buffer.concat(partes);

      if (codigo === 0 && resultado.length > 0) {
        resolve(resultado);
      } else {
        reject(new Error(stderr || "Falha na mixagem da vinheta RÃƒÆ’Ã‚Â¡dio IA."));
      }
    });

    processo.stdin.end(audioBuffer);
  });
}
async function mixarVinhetaPacoteNatal(audioBuffer, caminhoTrilha) {
  if (!Buffer.isBuffer(audioBuffer) || !audioBuffer.length) {
    throw new Error("?udio da locu??o natalina vazio.");
  }

  if (!fs.existsSync(caminhoTrilha)) {
    throw new Error("Trilha natalina n?o encontrada.");
  }

  return new Promise((resolve, reject) => {
    const processo = spawn(ffmpegPath, [
      "-hide_banner", "-loglevel", "error",
      "-i", "pipe:0",
      "-stream_loop", "-1", "-i", caminhoTrilha,
      "-filter_complex",
      "[0:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=1.15,adelay=1500|1500,apad=pad_dur=3[voz];" +
      "[1:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=0.32[trilha];" +
      "[voz][trilha]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[out]",
      "-map", "[out]",
      "-c:a", "libmp3lame",
      "-b:a", "192k",
      "-ar", "44100",
      "-ac", "2",
      "-f", "mp3",
      "pipe:1"
    ]);

    const partes = [];
    let stderr = "";

    processo.stdout.on("data", parte => partes.push(parte));
    processo.stderr.on("data", parte => {
      stderr += parte.toString();
    });
    processo.on("error", reject);
    processo.stdin.on("error", erro => {
      if (erro.code !== "EPIPE") reject(erro);
    });
    processo.on("close", codigo => {
      const resultado = Buffer.concat(partes);

      if (codigo === 0 && resultado.length > 0) {
        resolve(resultado);
      } else {
        reject(new Error(stderr || "Falha na mixagem da vinheta natalina."));
      }
    });

    processo.stdin.end(audioBuffer);
  });
}

async function masterizarVinhetaRadioIA(audioBuffer) {
  return new Promise((resolve, reject) => {
    const processo = spawn(ffmpegPath, [
      "-hide_banner", "-loglevel", "error",
      "-i", "pipe:0",
      "-af", "loudnorm=I=-14:TP=-1.5:LRA=11,volume=2dB,alimiter=limit=0.891",
      "-c:a", "libmp3lame",
      "-b:a", "192k",
      "-ar", "44100",
      "-ac", "2",
      "-f", "mp3",
      "pipe:1"
    ]);

    const partes = [];
    let stderr = "";

    processo.stdout.on("data", parte => partes.push(parte));
    processo.stderr.on("data", parte => {
      stderr += parte.toString();
    });
    processo.on("error", reject);
    processo.stdin.on("error", erro => {
      if (erro.code !== "EPIPE") reject(erro);
    });
    processo.on("close", codigo => {
      const resultado = Buffer.concat(partes);
      if (codigo === 0 && resultado.length > 0) {
        resolve(resultado);
      } else {
        reject(new Error(stderr || "Falha na masterizacao."));
      }
    });

    processo.stdin.end(audioBuffer);
  });
}

app.post("/api/gerar-vinhetas-radio-ia", async (req, res) => {
  let usuarioId = null;
  let creditosReservados = 0;

  try {
    const { nomeRadio, slogan, tema, estilo, voiceId, quantidade, modoAudio } = req.body || {};
    const quantidadeSolicitada = Number(quantidade ?? 5);
    const modoAudioEscolhido = modoAudio ?? "completo";

    const nome = typeof nomeRadio === "string" ? nomeRadio.trim() : "";
    const assinatura = typeof slogan === "string" ? slogan.trim() : "";
    const estilosPermitidos = [
      "popular", "sertanejo", "jovem", "gospel", "adulta", "moderna",
      "forro", "esporte", "noticias", "natal"
    ];

    const vozesPermitidas = [
      "rz25pon9uanPpUGOW98Y", "cxaKsaoZvZoce6kBBu0n",
      "rpNe0HOx7heUulPiOEaG", "0utPdY4y5ppoXQxzubar",
      "xyyAflT5WWJ3HeqszUn0", "xqmVsyH6TEc0qQYSNT8P",
      "B7HqRIxroDpybJI9vXMj", "a5zGngtwpITbxmy3Sekk",
      "DQRaZFBAlsnenMlFVe0R", "g2E836wHBXhsWq15NkoD",
      "8Rw0UhFNLhw1t75pidLJ", "3T1fxRR4KTmnl9K43DtE",
      "Tkf2paIF3z04RS9egsf2", "myEJoaX0UkuoJmX7w2Rf",
      "qn85SVnJvSWg5wutkjZa", "u1vCfFgLgJ3YbJEqXmbf",
      "exVv2CbwvTu1WNVuSWXs", "gyiJ08WU9Wi2LNY7nTcB",
      "Oxtl4GQ22m0Q0rh8YGCI", "0Np4P6bO9DGhECZoT8Ls",
      "qPAKBzRQkQs6EIhLSbMi", "UaeEQHfiDI8l58WWXiwS",
      "oQL5kq26ctJzupM0mJot", "mmUpm90TBHi5276nYDJk",
      "GiNbP6xPhrH6X8DJBD08", "g0iauLqQtYFe6LlIx8oy",
      "QbKKWw1Bp1k0ycDNqoY7",
      "5ZHkTB2DBtlPdKeuCgxu",
      "Gxi5hLxJ4skjTWK8XHBJ"
    ];

    if (!Number.isInteger(quantidadeSolicitada) || quantidadeSolicitada < 1 || quantidadeSolicitada > 5) {
      return res.status(400).json({ erro: "Escolha de 1 a 5 vinhetas." });
    }

    if (!["off", "completo"].includes(modoAudioEscolhido)) {
      return res.status(400).json({ erro: "Tipo de ?udio inv?lido." });
    }

    if (!nome || nome.length > 60) {
      return res.status(400).json({
        erro: "Informe o nome da rÃƒÆ’Ã‚Â¡dio, com no mÃƒÆ’Ã‚Â¡ximo 60 caracteres."
      });
    }

    if (assinatura.length > 100) {
      return res.status(400).json({
        erro: "O slogan deve ter no mÃƒÆ’Ã‚Â¡ximo 100 caracteres."
      });
    }

    if (!estilosPermitidos.includes(estilo)) {
      return res.status(400).json({ erro: "Estilo de rÃƒÆ’Ã‚Â¡dio invÃƒÆ’Ã‚Â¡lido." });
    }

    if (voiceId !== "auto" &&
        (typeof voiceId !== "string" || !vozesPermitidas.includes(voiceId))) {
      return res.status(400).json({ erro: "Selecione uma voz vÃƒÆ’Ã‚Â¡lida." });
    }

    if (!openai || !process.env.ELEVENLABS_API_KEY) {
      return res.status(503).json({
        erro: "ServiÃƒÆ’Ã‚Â§o de geraÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o indisponÃƒÆ’Ã‚Â­vel. Nenhum crÃƒÆ’Ã‚Â©dito foi consumido."
      });
    }



    const usuario = await autenticarUsuario(req);
    usuarioId = usuario.id;

    const verificacao = await openai.moderations.create({
      model: "omni-moderation-latest",
      input: nome + ". " + assinatura
    });

    if (verificacao.results?.[0]?.flagged) {
      return res.status(400).json({
        erro: "Os dados informados precisam ser revisados. Nenhum crÃƒÆ’Ã‚Â©dito foi consumido."
      });
    }

    const respostaRoteiros = await openai.responses.create({
      model: "gpt-5.6-luna",
      instructions: [
        "VocÃƒÆ’Ã‚Âª ÃƒÆ’Ã‚Â© diretor de criaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o de uma rÃƒÆ’Ã‚Â¡dio brasileira.",
        `Crie exatamente ${quantidadeSolicitada} chamadas de identifica??o de emissora.`,
        "Escreva em portuguÃƒÆ’Ã‚Âªs brasileiro natural, para locuÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o profissional.",
        "Cada chamada deve ser curta, distinta e ter entre 8 e 14 palavras.",
        "Use o nome da rÃƒÆ’Ã‚Â¡dio em todas as chamadas.",
        "Use o slogan quando fornecido, sem forÃƒÆ’Ã‚Â§ar sua inclusÃƒÆ’Ã‚Â£o em todas.",
        `Se o campo tema estiver preenchido, crie as ${quantidadeSolicitada} chamadas seguindo esse tema com criatividade e coer?ncia.`,
        "As chamadas devem ser diferentes entre si, sem repetir frases ou ideias.",
        "Se o tema estiver vazio, crie identificaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Âµes gerais da rÃƒÆ’Ã‚Â¡dio, como no funcionamento original.",
        "NÃƒÆ’Ã‚Â£o invente frequÃƒÆ’Ã‚Âªncias, cidades, prÃƒÆ’Ã‚Âªmios ou informaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Âµes nÃƒÆ’Ã‚Â£o fornecidas.",
        "Adapte a linguagem ao estilo informado.",
        `Retorne somente um array JSON com ${quantidadeSolicitada} strings, sem Markdown.`
      ].join(" "),
      input: JSON.stringify({
        radio: nome,
        slogan: assinatura,
        tema: typeof tema === "string" ? tema.trim().slice(0, 120) : "",
        estilo
      })
    });

    let roteiros;
    try {
      let textoJSON = respostaRoteiros.output_text?.trim() || "";
      textoJSON = textoJSON
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "");
      roteiros = JSON.parse(textoJSON);
    } catch {
      throw new Error("NÃƒÆ’Ã‚Â£o foi possÃƒÆ’Ã‚Â­vel preparar os cinco roteiros. Tente novamente.");
    }

    if (
      !Array.isArray(roteiros) ||
      roteiros.length !== quantidadeSolicitada ||
      !roteiros.every(
        item => typeof item === "string" &&
          item.trim().length >= 5 &&
          item.trim().length <= 180
      )
    ) {
      throw new Error("A IA nÃƒÆ’Ã‚Â£o retornou cinco roteiros vÃƒÆ’Ã‚Â¡lidos. Tente novamente.");
    }


    await consumirCreditos(usuarioId, quantidadeSolicitada);
    creditosReservados = quantidadeSolicitada;

    const vozEscolhida = voiceId === "auto"
      ? vozesPermitidas[Math.floor(Math.random() * vozesPermitidas.length)]
      : voiceId;

    const titulos = [
      "Assinatura da rÃƒÆ’Ã‚Â¡dio",
      "Identidade sonora",
      "Chamada de programaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o",
      "Vinheta de impacto",
      "Encerramento da emissora"
    ];

    const vinhetas = [];
    const falhas = [];

    const trilhasRadioIAUsadas = new Set();
    const efeitosRadioIAUsados = new Set();

    for (let i = 0; i < quantidadeSolicitada; i++) {
      try {
        const respostaAudio = await fetch(
          "https://api.elevenlabs.io/v1/text-to-speech/" +
            encodeURIComponent(vozEscolhida),
          {
            method: "POST",
            headers: {
              "xi-api-key": process.env.ELEVENLABS_API_KEY,
              "Content-Type": "application/json",
              "Accept": "audio/mpeg"
            },
            body: JSON.stringify({
              text: roteiros[i].trim(),
              model_id: "eleven_v3",
              language_code: "pt",
              voice_settings: {
                stability: 0.42,
                style: 0
              },
              output_format: "mp3_44100_128"
            })
          }
        );

        if (!respostaAudio.ok) {
          const detalhe = (await respostaAudio.text()).slice(0, 300);
          console.error("VINHETAS RADIO IA - erro ElevenLabs:", detalhe);
          throw new Error("Falha na geraÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o do ÃƒÆ’Ã‚Â¡udio.");
        }

        let audio = Buffer.from(await respostaAudio.arrayBuffer());

        if (!audio.length) {
          throw new Error("ÃƒÆ’Ã‚Âudio vazio.");
        }

        if (modoAudioEscolhido === "completo") {
          // Mixagem completa original, preservada.
          try {
            audio = await aplicarReverbDireto(audio, 15);
          } catch (erroEfeito) {
            console.warn("VINHETAS RADIO IA - reverb ignorado:", erroEfeito.message);
          }

          try {
            audio = await adicionarCaudaSilencio(audio, 0.25);
          } catch (erroCauda) {
            console.warn("VINHETAS RADIO IA - cauda ignorada:", erroCauda.message);
          }

          audio = await mixarVinhetaRadioIA(audio, estilo, trilhasRadioIAUsadas, efeitosRadioIAUsados);
        }

        try {
          audio = await masterizarVinhetaRadioIA(audio);
        } catch (erroMasterizacao) {
          console.warn("VINHETAS RADIO IA - masterizacao ignorada:", erroMasterizacao.message);
        }

        vinhetas.push({
          titulo: titulos[i],
          texto: roteiros[i].trim(),
          audioBase64: audio.toString("base64")
        });
      } catch (erroAudio) {
        console.error(
          `VINHETAS RADIO IA - falha no ÃƒÆ’Ã‚Â¡udio ${i + 1}:`,
          erroAudio.message
        );
        falhas.push(i + 1);
      }
    }

    const creditosADevolver = quantidadeSolicitada - vinhetas.length;
    let devolucaoConfirmada = creditosADevolver === 0;

    if (creditosADevolver > 0) {
      const saldoDevolucao = await devolverCreditos(
        usuarioId,
        creditosADevolver
      );

      devolucaoConfirmada =
        typeof saldoDevolucao === "number" &&
        Number.isFinite(saldoDevolucao);

      if (!devolucaoConfirmada) {
        console.error(
          "VINHETAS RADIO IA - ATENÃƒÆ’Ã¢â‚¬Â¡ÃƒÆ’Ã†â€™O: nÃƒÆ’Ã‚Â£o foi possÃƒÆ’Ã‚Â­vel confirmar a devoluÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o.",
          { usuarioId, creditosADevolver }
        );
      }
    }

    // Impede uma segunda devoluÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o no bloco catch.
    creditosReservados = 0;

    if (vinhetas.length === 0) {
      return res.status(500).json({
        erro: devolucaoConfirmada
          ? "Nenhuma vinheta foi gerada. Os cinco crÃƒÆ’Ã‚Â©ditos foram devolvidos."
          : "Nenhuma vinheta foi gerada. NÃƒÆ’Ã‚Â£o foi possÃƒÆ’Ã‚Â­vel confirmar a devoluÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o automÃƒÆ’Ã‚Â¡tica; entre em contato com o suporte.",
        creditosConsumidos: 0,
        creditosDevolvidos: devolucaoConfirmada ? quantidadeSolicitada : 0
      });
    }

    return res.json({
      vinhetas,
      creditosConsumidos: vinhetas.length,
      creditosDevolvidos: devolucaoConfirmada ? creditosADevolver : 0,
      devolucaoConfirmada,
      aviso: !devolucaoConfirmada
        ? "A devoluÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o dos crÃƒÆ’Ã‚Â©ditos dos ÃƒÆ’Ã‚Â¡udios que falharam precisa ser conferida pelo suporte."
        : undefined
    });
  } catch (erro) {
    console.error("VINHETAS RADIO IA - falha na operaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o:", erro);

    if (usuarioId && creditosReservados > 0) {
      try {
        const saldoDevolucao = await devolverCreditos(
          usuarioId,
          creditosReservados
        );

        if (typeof saldoDevolucao === "number" &&
            Number.isFinite(saldoDevolucao)) {
          creditosReservados = 0;
        } else {
          console.error(
            "VINHETAS RADIO IA - ATENÃƒÆ’Ã¢â‚¬Â¡ÃƒÆ’Ã†â€™O: devoluÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o nÃƒÆ’Ã‚Â£o confirmada.",
            saldoDevolucao
          );
        }
      } catch (erroDevolucao) {
        console.error(
          "VINHETAS RADIO IA - falha na devoluÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o:",
          erroDevolucao
        );
      }
    }

    if (res.headersSent) return;

    const mensagem = erro?.message || "NÃƒÆ’Ã‚Â£o foi possÃƒÆ’Ã‚Â­vel gerar as vinhetas.";
    const semCreditos = /cr[eÃƒÆ’Ã‚Â©]ditos insuficientes/i.test(mensagem);

    return res.status(semCreditos ? 402 : 500).json({
      erro: semCreditos
        ? "VocÃƒÆ’Ã‚Âª nÃƒÆ’Ã‚Â£o possui cinco crÃƒÆ’Ã‚Â©ditos disponÃƒÆ’Ã‚Â­veis para este pacote."
        : mensagem
    });
  }
});
app.post("/api/gerar-vinhetas-radio-pacote", async (req, res) => {
  let usuarioId = null;
  let creditosReservados = 0;
  let diretorioTemporario = null;

  try {
    const { nomeRadio, pacote } = req.body || {};
    const nome = typeof nomeRadio === "string" ? nomeRadio.trim() : "";

    const pacotesPermitidos = {
      jovem: {
        pasta: path.join("radio ia", "eletronica"),
        voz: "g2E836wHBXhsWq15NkoD"
      },
      gospel: {
        pasta: path.join("radio ia", "gospel"),
        voz: "xyyAflT5WWJ3HeqszUn0"
      },
      natal: {
        pasta: path.join("trilhas", "natal"),
        voz: "UaeEQHfiDI8l58WWXiwS"
      }
    };

    if (!nome || nome.length > 60) {
      return res.status(400).json({
        erro: "Informe o nome da rÃƒÆ’Ã‚Â¡dio, com no mÃƒÆ’Ã‚Â¡ximo 60 caracteres."
      });
    }

    if (typeof pacote !== "string" || !pacotesPermitidos[pacote]) {
      return res.status(400).json({
        erro: "Selecione um pacote vÃƒÆ’Ã‚Â¡lido."
      });
    }

    if (!openai || !process.env.ELEVENLABS_API_KEY) {
      return res.status(503).json({
        erro: "ServiÃƒÆ’Ã‚Â§o de personalizaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o indisponÃƒÆ’Ã‚Â­vel. Nenhum crÃƒÆ’Ã‚Â©dito foi consumido."
      });
    }



    const usuario = await autenticarUsuario(req);
    usuarioId = usuario.id;

    const verificacao = await openai.moderations.create({
      model: "omni-moderation-latest",
      input: nome
    });

    if (verificacao.results?.[0]?.flagged) {
      return res.status(400).json({
        erro: "O nome informado precisa ser revisado. Nenhum crÃƒÆ’Ã‚Â©dito foi consumido."
      });
    }

    // PACOTE NATAL - gera??o das cinco locu??es
    if (pacote === "natal") {
      const roteirosNatal = [
        "Aten\u00e7\u00e3o! O Natal chegou trazendo alegria, emo\u00e7\u00e3o e momentos inesquec\u00edveis! \u00c9 tempo de celebrar, compartilhar e espalhar amor! " + nome + "!",
        "Existe uma magia especial no ar... \u00c9 o esp\u00edrito do Natal tocando os cora\u00e7\u00f5es e renovando a esperan\u00e7a. Que essa alegria esteja presente em cada lar! " + nome + "!",
        "\u00c9 tempo de reunir a fam\u00edlia, abra\u00e7ar os amigos e celebrar a vida! Prepare o cora\u00e7\u00e3o, porque a alegria do Natal j\u00e1 est\u00e1 chegando! " + nome + "!",
        "Luzes brilhando, cora\u00e7\u00f5es felizes e sonhos renovados... O encanto do Natal est\u00e1 no ar! Uma \u00e9poca especial para acreditar, agradecer e compartilhar! " + nome + "!",
        "Que n\u00e3o faltem paz, amor, uni\u00e3o e esperan\u00e7a em sua vida! A todos os ouvintes, um Natal maravilhoso, cheio de b\u00ean\u00e7\u00e3os e felicidade! " + nome + "!"
      ];

      const pastaNatal = path.join(
        __dirname,
        "public",
        "trilhas",
        "natal"
      );

      if (!fs.existsSync(pastaNatal)) {
        throw new Error("A pasta de trilhas natalinas n?o foi encontrada.");
      }

      const trilhasDisponiveis = fs.readdirSync(pastaNatal)
        .filter(arquivo => /\.mp3$/i.test(arquivo))
        .map(arquivo => path.join(pastaNatal, arquivo));

      if (trilhasDisponiveis.length < 5) {
        throw new Error("S?o necess?rias pelo menos cinco trilhas natalinas em MP3.");
      }

      for (let i = trilhasDisponiveis.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [trilhasDisponiveis[i], trilhasDisponiveis[j]] =
          [trilhasDisponiveis[j], trilhasDisponiveis[i]];
      }

      await consumirCreditos(usuarioId, 5);
      creditosReservados = 5;

      diretorioTemporario = fs.mkdtempSync(
        path.join(os.tmpdir(), "fabrica-radio-natal-")
      );

      const vinhetasNatal = [];

      for (let i = 0; i < roteirosNatal.length; i++) {
        const respostaAudio = await fetch(
          "https://api.elevenlabs.io/v1/text-to-speech/" +
            encodeURIComponent(pacotesPermitidos.natal.voz),
          {
            method: "POST",
            headers: {
              "xi-api-key": process.env.ELEVENLABS_API_KEY,
              "Content-Type": "application/json",
              "Accept": "audio/mpeg"
            },
            body: JSON.stringify({
              text: roteirosNatal[i],
              model_id: "eleven_v3",
              language_code: "pt",
              voice_settings: {
                stability: 0.42,
                style: 0
              },
              output_format: "mp3_44100_128"
            })
          }
        );

        if (!respostaAudio.ok) {
          const detalhe = (await respostaAudio.text()).slice(0, 300);
          console.error("PACOTE NATAL - erro ElevenLabs:", detalhe);
          throw new Error("N?o foi poss?vel gerar a vinheta natalina " + (i + 1) + ".");
        }

        const audioVoz = Buffer.from(await respostaAudio.arrayBuffer());

        if (!audioVoz.length) {
          throw new Error("A locu??o natalina " + (i + 1) + " veio vazia.");
        }

        const audioFinal = await mixarVinhetaPacoteNatal(
          audioVoz,
          trilhasDisponiveis[i]
        );

        if (!audioFinal.length) {
          throw new Error("A mixagem da vinheta natalina " + (i + 1) + " ficou vazia.");
        }

        const caminhoSaida = path.join(
          diretorioTemporario,
          "natal-" + (i + 1) + ".mp3"
        );

        fs.writeFileSync(caminhoSaida, audioFinal);

        vinhetasNatal.push({
          titulo: "Vinheta Natal " + (i + 1),
          audioBase64: audioFinal.toString("base64")
        });
      }

      if (vinhetasNatal.length !== 5) {
        throw new Error("N?o foi poss?vel concluir as cinco vinhetas natalinas.");
      }

      creditosReservados = 0;

      return res.json({
        vinhetas: vinhetasNatal,
        creditosConsumidos: 5
      });
    }

    // PACOTES JOVEM E GOSPEL - cinco locucoes completas
    if (pacote === "jovem" || pacote === "gospel") {
      const roteiros = {
        jovem: [
          "A energia que contagia, a mÃƒÂºsica que conecta e a sintonia que nÃƒÂ£o para! " + nome + "!",
          "Prepare o volume, sinta a vibe e fique ligado! Aqui a mÃƒÂºsica tem atitude, e a sua companhia ÃƒÂ© especial! " + nome + "!",
          "Os maiores sucessos, muita energia e uma programaÃƒÂ§ÃƒÂ£o feita para vocÃƒÂª! A sintonia certa estÃƒÂ¡ aqui! " + nome + "!",
          "Conecte-se com a alegria, curta cada momento e deixe a mÃƒÂºsica falar mais alto! " + nome + "!",
          "Sua trilha sonora, sua melhor companhia e a energia que acompanha vocÃƒÂª em todos os momentos! " + nome + "!"
        ],
        gospel: [
          "Uma palavra de fÃƒÂ©, uma mensagem de esperanÃƒÂ§a e louvores que fortalecem o coraÃƒÂ§ÃƒÂ£o! " + nome + "!",
          "Que a paz de Deus alcance sua casa e que a fÃƒÂ© renove suas forÃƒÂ§as a cada novo dia! " + nome + "!",
          "Aqui a adoraÃƒÂ§ÃƒÂ£o toca a alma, fortalece a fÃƒÂ© e nos aproxima ainda mais de Deus! " + nome + "!",
          "Em cada louvor, uma mensagem. Em cada palavra, uma bÃƒÂªnÃƒÂ§ÃƒÂ£o! Que Deus abenÃƒÂ§oe vocÃƒÂª! " + nome + "!",
          "Declare sua fÃƒÂ©, fortaleÃƒÂ§a sua esperanÃƒÂ§a e permita que a presenÃƒÂ§a de Deus ilumine seu caminho! " + nome + "!"
        ]
      };

      const pacoteEscolhido = pacotesPermitidos[pacote];
      const pastaPacote = path.join(__dirname, "public", pacoteEscolhido.pasta);

      if (!fs.existsSync(pastaPacote)) {
        throw new Error("A pasta de trilhas do pacote nao foi encontrada.");
      }

      const trilhas = fs.readdirSync(pastaPacote)
        .filter(arquivo => /\.mp3$/i.test(arquivo))
        .map(arquivo => path.join(pastaPacote, arquivo));

      if (trilhas.length < 5) {
        throw new Error("Sao necessarias pelo menos cinco trilhas em MP3.");
      }

      for (let i = trilhas.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [trilhas[i], trilhas[j]] = [trilhas[j], trilhas[i]];
      }

      await consumirCreditos(usuarioId, 5);
      creditosReservados = 5;

      diretorioTemporario = fs.mkdtempSync(
        path.join(os.tmpdir(), "fabrica-radio-" + pacote + "-")
      );

      const vinhetas = [];

      for (let i = 0; i < 5; i++) {
        const texto = roteiros[pacote][i];

        const respostaAudio = await fetch(
          "https://api.elevenlabs.io/v1/text-to-speech/" +
            encodeURIComponent(pacoteEscolhido.voz),
          {
            method: "POST",
            headers: {
              "xi-api-key": process.env.ELEVENLABS_API_KEY,
              "Content-Type": "application/json",
              "Accept": "audio/mpeg"
            },
            body: JSON.stringify({
              text: texto,
              model_id: "eleven_v3",
              language_code: "pt",
              voice_settings: {
                stability: 0.42,
                style: 0
              },
              output_format: "mp3_44100_128"
            })
          }
        );

        if (!respostaAudio.ok) {
          const detalhe = (await respostaAudio.text()).slice(0, 300);
          console.error("PACOTE " + pacote.toUpperCase() + " - erro ElevenLabs:", detalhe);
          throw new Error("Nao foi possivel gerar a vinheta " + (i + 1) + ".");
        }

        const audioVoz = Buffer.from(await respostaAudio.arrayBuffer());

        if (!audioVoz.length) {
          throw new Error("A locucao " + (i + 1) + " veio vazia.");
        }

        const audioFinal = await mixarVinhetaPacoteNatal(audioVoz, trilhas[i]);

        if (!audioFinal.length) {
          throw new Error("A mixagem da vinheta " + (i + 1) + " ficou vazia.");
        }

        fs.writeFileSync(
          path.join(diretorioTemporario, "vinheta-" + (i + 1) + ".mp3"),
          audioFinal
        );

        vinhetas.push({
          titulo: "Vinheta " + (i + 1),
          audioBase64: audioFinal.toString("base64")
        });
      }

      if (vinhetas.length !== 5) {
        throw new Error("Nao foi possivel concluir as cinco vinhetas.");
      }

      creditosReservados = 0;

      return res.json({
        vinhetas,
        creditosConsumidos: 5
      });
    }

    const caminhoConfig = path.join(
      __dirname,
      "config",
      "vinhetas-radio.json"
    );

    const configVinhetas = JSON.parse(
      fs.readFileSync(caminhoConfig, "utf8")
    );

    const pontos = configVinhetas[pacote];
    const arquivos = Object.keys(pontos || {});

    if (
      arquivos.length !== 5 ||
      !Number.isFinite(configVinhetas.pausaAntesIdentificacao) ||
      !Number.isFinite(configVinhetas.musicaAposIdentificacao)
    ) {
      throw new Error("A configuraÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o do pacote estÃƒÆ’Ã‚Â¡ incompleta.");
    }

    const pacoteEscolhido = pacotesPermitidos[pacote];
    const pastaOriginais = path.join(
      __dirname,
      "public",
      pacoteEscolhido.pasta
    );

    for (const arquivo of arquivos) {
      const caminhoOriginal = path.join(pastaOriginais, arquivo);
      const ponto = pontos[arquivo];

      if (
        !fs.existsSync(caminhoOriginal) ||
        !Number.isFinite(ponto) ||
        ponto < 0
      ) {
        throw new Error("Um dos arquivos originais ou seus tempos nÃƒÆ’Ã‚Â£o foi encontrado.");
      }
    }

    await consumirCreditos(usuarioId, 5);
    creditosReservados = 5;

    diretorioTemporario = fs.mkdtempSync(
      path.join(os.tmpdir(), "fabrica-radio-pacote-")
    );

    const respostaAudio = await fetch(
      "https://api.elevenlabs.io/v1/text-to-speech/" +
        encodeURIComponent(pacoteEscolhido.voz),
      {
        method: "POST",
        headers: {
          "xi-api-key": process.env.ELEVENLABS_API_KEY,
          "Content-Type": "application/json",
          "Accept": "audio/mpeg"
        },
        body: JSON.stringify({
          text: nome,
          model_id: "eleven_v3",
          language_code: "pt",
          voice_settings: {
            stability: 0.42,
            style: 0
          },
          output_format: "mp3_44100_128"
        })
      }
    );

    if (!respostaAudio.ok) {
      const detalhe = (await respostaAudio.text()).slice(0, 300);
      console.error("VINHETAS RADIO PACOTE - erro ElevenLabs:", detalhe);
      throw new Error("NÃƒÆ’Ã‚Â£o foi possÃƒÆ’Ã‚Â­vel gerar a identificaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o da rÃƒÆ’Ã‚Â¡dio.");
    }

    const audioIdentificacao = Buffer.from(
      await respostaAudio.arrayBuffer()
    );

    if (!audioIdentificacao.length) {
      throw new Error("A identificaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o gerada veio vazia.");
    }

    const caminhoIdentificacao = path.join(
      diretorioTemporario,
      "identificacao.mp3"
    );

    fs.writeFileSync(caminhoIdentificacao, audioIdentificacao);

    const duracaoIdentificacao = await obterDuracao(
      caminhoIdentificacao
    );

    const pausa = configVinhetas.pausaAntesIdentificacao;
    const cauda = configVinhetas.musicaAposIdentificacao;
    const vinhetas = [];

    for (let i = 0; i < arquivos.length; i++) {
      const arquivo = arquivos[i];
      const caminhoOriginal = path.join(pastaOriginais, arquivo);
      const caminhoSaida = path.join(
        diretorioTemporario,
        "vinheta-" + (i + 1) + ".mp3"
      );

      const duracaoOriginal = await obterDuracao(caminhoOriginal);
      const inicioIdentificacao = pontos[arquivo] + pausa;
      const fimIdentificacao = inicioIdentificacao + duracaoIdentificacao;
      const duracaoFinal = fimIdentificacao + cauda;

      if (duracaoFinal > duracaoOriginal) {
        throw new Error(
          "A vinheta " + (i + 1) +
          " nÃƒÆ’Ã‚Â£o possui mÃƒÆ’Ã‚Âºsica suficiente para receber a identificaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o e o encerramento."
        );
      }

      const atrasoMs = Math.round(inicioIdentificacao * 1000);

      const filtro = [
        "[0:a]volume='if(between(t," + inicioIdentificacao + "," + fimIdentificacao + "),0.35,1)',atrim=duration=" + duracaoFinal +
          ",afade=t=out:st=" + fimIdentificacao +
          ":d=" + cauda + "[base]",
        "[1:a]volume=3.0,adelay=" + atrasoMs + "|" + atrasoMs + "[id]",
        "[base][id]amix=inputs=2:duration=longest:" +
          "dropout_transition=0:normalize=0," +
          "atrim=duration=" + duracaoFinal + "[out]"
      ].join(";");

      await executarFfmpeg(
        [
          "-y",
          "-i", caminhoOriginal,
          "-i", caminhoIdentificacao,
          "-filter_complex", filtro,
          "-map", "[out]",
          "-codec:a", "libmp3lame",
          "-b:a", "192k",
          "-t", String(duracaoFinal),
          caminhoSaida
        ],
        caminhoSaida
      );

      const audioFinal = fs.readFileSync(caminhoSaida);

      if (!audioFinal.length) {
        throw new Error("A vinheta " + (i + 1) + " ficou vazia.");
      }

      vinhetas.push({
        titulo: "Vinheta " + (i + 1),
        audioBase64: audioFinal.toString("base64")
      });
    }

    if (vinhetas.length !== 5) {
      throw new Error("NÃƒÆ’Ã‚Â£o foi possÃƒÆ’Ã‚Â­vel concluir as cinco vinhetas.");
    }

    creditosReservados = 0;

    return res.json({
      vinhetas,
      creditosConsumidos: 5
    });

  } catch (erro) {
    console.error(
      "VINHETAS RADIO PACOTE - falha na operaÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o:",
      erro
    );

    let devolucaoConfirmada = false;

    if (usuarioId && creditosReservados > 0) {
      try {
        const saldoDevolucao = await devolverCreditos(
          usuarioId,
          creditosReservados
        );

        devolucaoConfirmada =
          typeof saldoDevolucao === "number" &&
          Number.isFinite(saldoDevolucao);

        if (devolucaoConfirmada) {
          creditosReservados = 0;
        } else {
          console.error(
            "VINHETAS RADIO PACOTE - ATENÃƒÆ’Ã¢â‚¬Â¡ÃƒÆ’Ã†â€™O: devoluÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o nÃƒÆ’Ã‚Â£o confirmada.",
            { usuarioId, creditos: creditosReservados, saldoDevolucao }
          );
        }
      } catch (erroDevolucao) {
        console.error(
          "VINHETAS RADIO PACOTE - falha na devoluÃƒÆ’Ã‚Â§ÃƒÆ’Ã‚Â£o:",
          erroDevolucao
        );
      }
    }

    if (res.headersSent) return;

    const mensagem = erro?.message ||
      "NÃƒÆ’Ã‚Â£o foi possÃƒÆ’Ã‚Â­vel personalizar o pacote.";

    const semCreditos = /cr[eÃƒÆ’Ã‚Â©]ditos insuficientes/i.test(mensagem);

    return res.status(semCreditos ? 402 : 500).json({
      erro: semCreditos
        ? "VocÃƒÆ’Ã‚Âª nÃƒÆ’Ã‚Â£o possui cinco crÃƒÆ’Ã‚Â©ditos disponÃƒÆ’Ã‚Â­veis para este pacote."
        : mensagem,
      creditosDevolvidos: devolucaoConfirmada ? 5 : 0,
      devolucaoConfirmada
    });

  } finally {
    if (diretorioTemporario) {
      try {
        fs.rmSync(diretorioTemporario, {
          recursive: true,
          force: true
        });
      } catch (erroLimpeza) {
        console.error(
          "VINHETAS RADIO PACOTE - falha ao limpar temporÃƒÆ’Ã‚Â¡rios:",
          erroLimpeza
        );
      }
    }
  }
});
app.post(
  "/api/mixar-voz",
  async (req, res) => {
    try {
      const {
        audioBase64,
        trilhaSelecionada,
        segundosInicio,
        segundosFinal,
      } = req.body;

      console.log("");
      console.log(
        "================================="
      );
      console.log(
        "MIXAGEM - TRILHA DA FÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚ÂBRICA"
      );
      console.log(
        "================================="
      );

      if (!audioBase64) {
        return res.status(400).json({
          erro:
            "ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âudio da voz nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o informado.",
        });
      }

      if (!trilhaSelecionada) {
        return res.status(400).json({
          erro:
            "Nenhuma trilha foi selecionada.",
        });
      }

      const vozBuffer =
        base64ParaBuffer(
          audioBase64
        );

      if (!vozBuffer) {
        return res.status(400).json({
          erro:
            "ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âudio da voz vazio ou invÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡lido.",
        });
      }

      // Aceita tanto:
      // "TRILHA.mp3"
      // quanto:
      // "/TRILHA.mp3"
      // quanto:
      // "public/TRILHA.mp3"
      const nomeTrilha =
        path.basename(
          String(trilhaSelecionada)
        );

      const trilhaPath =
        path.join(
          __dirname,
          "public",
          nomeTrilha
        );

      if (
        !fs.existsSync(
          trilhaPath
        )
      ) {
        console.error(
          "Trilha nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o encontrada:",
          trilhaPath
        );

        return res.status(404).json({
          erro:
            `Trilha nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o encontrada: ${nomeTrilha}`,
        });
      }

      const trilhaBuffer =
        fs.readFileSync(
          trilhaPath
        );

      const resultado =
        await mixarAudio(
          vozBuffer,
          trilhaBuffer,
          segundosInicio,
          segundosFinal,
          estilo === "aoVivoLoja" || Boolean(reverb),
          estilo === "aoVivoLoja"
            ? 65
            : Number(volumeReverb ?? 0)
        );

      res.set({
        "Content-Type":
          "audio/mpeg",

        "Content-Length":
          resultado.length.toString(),

        "Content-Disposition":
          'attachment; filename="fabrica-da-voz.mp3"',

        "Cache-Control":
          "no-store",
      });

      res.send(resultado);
    } catch (erro) {
      console.error("");
      console.error(
        "ERRO NA MIXAGEM:"
      );
      console.error(erro);

      res.status(500).json({
        erro:
          erro.message ||
          "Erro ao mixar os ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡udios.",
      });
    }
  }
);

// =====================================================
// MIXAGEM COM TRILHA ENVIADA PELO CLIENTE
//
// O frontend envia:
// - audioBase64
// - trilhaBase64
// - segundosInicio
// - segundosFinal
// =====================================================

app.post(
  "/api/mixar-upload",
  async (req, res) => {
    try {
      const {
        audioBase64,
        trilhaBase64,
        segundosInicio,
        segundosFinal,
      } = req.body;

      console.log("");
      console.log(
        "================================="
      );
      console.log(
        "MIXAGEM - TRILHA DO CLIENTE"
      );
      console.log(
        "================================="
      );

      if (!audioBase64) {
        return res.status(400).json({
          erro:
            "ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âudio da voz nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o informado.",
        });
      }

      if (!trilhaBase64) {
        return res.status(400).json({
          erro:
            "A trilha enviada pelo cliente nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o foi encontrada.",
        });
      }

      const vozBuffer =
        base64ParaBuffer(
          audioBase64
        );

      const trilhaBuffer =
        base64ParaBuffer(
          trilhaBase64
        );

      if (!vozBuffer) {
        return res.status(400).json({
          erro:
            "ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âudio da voz vazio ou invÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡lido.",
        });
      }

      if (!trilhaBuffer) {
        return res.status(400).json({
          erro:
            "ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âudio da trilha vazio ou invÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡lido.",
        });
      }

      const resultado =
        await mixarAudio(
          vozBuffer,
          trilhaBuffer,
          segundosInicio,
          segundosFinal
        );

      console.log(
        "Mixagem da trilha do cliente concluÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­da."
      );

      res.set({
        "Content-Type":
          "audio/mpeg",

        "Content-Length":
          resultado.length.toString(),

        "Content-Disposition":
          'attachment; filename="fabrica-da-voz.mp3"',

        "Cache-Control":
          "no-store",
      });

      res.send(resultado);
    } catch (erro) {
      console.error("");
      console.error(
        "ERRO NA MIXAGEM DO CLIENTE:"
      );
      console.error(erro);

      res.status(500).json({
        erro:
          erro.message ||
          "NÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­vel mixar a trilha enviada.",
      });
    }
  }
);
// =====================================================
// CONVERTER WAV PARA MP3
// =====================================================

app.post(
  "/api/converter-mp3",
  async (req, res) => {
    try {
      try {
        await autenticarUsuario(req);
      } catch (erroAuth) {
        return res.status(401).json({ erro: "Sessao invalida ou expirada. Entre novamente." });
      }

      const partes = [];
      const limiteAudio = 100 * 1024 * 1024;
      let totalAudio = 0;
      let excedeuLimite = false;

      req.on("data", (parte) => {
        if (excedeuLimite) return;
        totalAudio += parte.length;
        if (totalAudio > limiteAudio) {
          excedeuLimite = true;
          partes.length = 0;
          if (!res.headersSent) res.status(413).json({ erro: "Audio maior que 100 MB." });
          return;
        }
        partes.push(parte);
      });

      req.on("end", () => {
        if (excedeuLimite || res.headersSent) return;
        const wavBuffer =
          Buffer.concat(partes);

        if (!wavBuffer.length) {
          return res.status(400).json({
            erro:
              "ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âudio WAV nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o informado.",
          });
        }

        const ffmpeg = spawn(
          ffmpegPath,
          [
            "-hide_banner",
            "-loglevel",
            "error",

            "-i",
            "pipe:0",

            "-c:a",
            "libmp3lame",

            "-b:a",
            "192k",

            "-ar",
            "44100",

            "-ac",
            "2",

            "-f",
            "mp3",

            "pipe:1",
          ]
        );

        const partesMp3 = [];
        let erro = "";

        ffmpeg.stdout.on(
          "data",
          (parte) => {
            partesMp3.push(parte);
          }
        );

        ffmpeg.stderr.on(
          "data",
          (parte) => {
            erro += parte.toString();
          }
        );

        ffmpeg.on(
          "error",
          (err) => {
            console.error(
              "ERRO AO CONVERTER MP3:",
              err
            );

            if (!res.headersSent) {
              res.status(500).json({
                erro:
                  "Erro ao converter para MP3.",
              });
            }
          }
        );

        ffmpeg.on(
          "close",
          (codigo) => {
            if (codigo !== 0) {
              console.error(
                "FFmpeg conversÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o:",
                erro
              );

              if (!res.headersSent) {
                res.status(500).json({
                  erro:
                    erro ||
                    "NÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­vel converter o ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡udio para MP3.",
                });
              }

              return;
            }

            const mp3Buffer =
              Buffer.concat(partesMp3);

            res.set({
              "Content-Type":
                "audio/mpeg",

              "Content-Length":
                mp3Buffer.length.toString(),

              "Content-Disposition":
                'attachment; filename="fabrica-da-voz-mixagem.mp3"',

              "Cache-Control":
                "no-store",
            });

            res.send(mp3Buffer);
          }
        );

        ffmpeg.stdin.end(
          wavBuffer
        );
      });
    } catch (erro) {
      console.error(
        "ERRO NA CONVERSÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢O PARA MP3:",
        erro
      );

      res.status(500).json({
        erro:
          erro.message ||
          "Erro ao converter para MP3.",
      });
    }
  }
);
// =====================================================
// ROTA DE MASTERIZACAO

app.post("/api/masterizar-audio", async (req, res) => {
  try {
    await autenticarUsuario(req);
  } catch (erroAuth) {
    return res.status(401).json({ erro: "Sessao invalida ou expirada. Entre novamente." });
  }

  const chunks = [];
  let total = 0;
  let excedeuLimite = false;
  const limite = 100 * 1024 * 1024;

  req.on("data", chunk => {
    total += chunk.length;
    if (total > limite) {
      excedeuLimite = true;
      res.status(413).json({ erro: "ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Âudio maior que 100 MB." });
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });

  req.on("end", () => {
    if (excedeuLimite || res.headersSent) return;
    const entrada = Buffer.concat(chunks);
    if (!entrada.length) {
      return res.status(400).json({ erro: "Nenhum ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡udio enviado." });
    }

    const ffmpeg = spawn(ffmpegPath, [
      "-hide_banner", "-loglevel", "error",
      "-i", "pipe:0",
      "-af", "highpass=f=35,loudnorm=I=-14:TP=-1.5:LRA=11,volume=2dB,alimiter=limit=0.891",
      "-c:a", "libmp3lame", "-b:a", "192k",
      "-ar", "44100", "-ac", "2", "-f", "mp3", "pipe:1"
    ]);

    const saida = [];
    let erros = "";
    let finalizado = false;

    ffmpeg.stdout.on("data", chunk => saida.push(chunk));
    ffmpeg.stderr.on("data", chunk => { erros += chunk.toString(); });
    ffmpeg.on("error", erro => {
      if (finalizado) return;
      finalizado = true;
      console.error("[MASTERIZACAO]", erro);
      if (!res.headersSent) res.status(500).json({ erro: "Falha ao iniciar FFmpeg." });
    });
    ffmpeg.on("close", codigo => {
      if (finalizado) return;
      finalizado = true;
      const audio = Buffer.concat(saida);
      if (codigo !== 0 || !audio.length) {
        console.error("[MASTERIZACAO]", erros);
        if (!res.headersSent) res.status(500).json({ erro: "NÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­vel masterizar." });
        return;
      }
      res.set({
        "Content-Type": "audio/mpeg",
        "Content-Length": String(audio.length),
        "Content-Disposition": 'attachment; filename="fabrica-da-voz-masterizada.mp3"',
        "Cache-Control": "no-store"
      });
      res.send(audio);
    });
    ffmpeg.stdin.on("error", erro => {
      if (erro.code !== "EPIPE") console.error("[MASTERIZACAO - ENTRADA]", erro);
    });
    ffmpeg.stdin.end(entrada);
  });
});

// =====================================================
// ALTERAR VELOCIDADE DO AUDIO GERADO
// =====================================================

app.post("/api/alterar-velocidade", async (req, res) => {
  try {
    await autenticarUsuario(req);
  } catch (erroAuth) {
    return res.status(401).json({
      erro: "Sessao invalida ou expirada. Entre novamente."
    });
  }

  const chunks = [];
  let total = 0;
  const limite = 100 * 1024 * 1024;
  let excedeuLimite = false;

  const speed = Number(req.headers["x-audio-speed"]);

  if (!Number.isFinite(speed) || speed < 0.5 || speed > 2) {
    return res.status(400).json({
      erro: "Velocidade invalida."
    });
  }

  req.on("data", chunk => {
    total += chunk.length;

    if (total > limite) {
      excedeuLimite = true;
      res.status(413).json({
        erro: "Audio maior que 100 MB."
      });
      req.destroy();
      return;
    }

    chunks.push(chunk);
  });

  req.on("end", async () => {
    if (excedeuLimite || res.headersSent) return;

    try {
      const entrada = Buffer.concat(chunks);

      if (!entrada.length) {
        return res.status(400).json({
          erro: "Nenhum audio enviado."
        });
      }

      const audio = await alterarVelocidade(entrada, speed);

      res.set({
        "Content-Type": "audio/mpeg",
        "Content-Length": String(audio.length),
        "Content-Disposition": 'attachment; filename="fabrica-da-voz-velocidade.mp3"',
        "Cache-Control": "no-store"
      });

      res.send(audio);
    } catch (erro) {
      console.error("[ALTERAR VELOCIDADE]", erro);

      if (!res.headersSent) {
        res.status(500).json({
          erro: "Nao foi possivel alterar a velocidade do audio."
        });
      }
    }
  });

  req.on("error", erro => {
    console.error("[ALTERAR VELOCIDADE - ENTRADA]", erro);
  });
});

// =====================================================
// HEALTH CHECK
// =====================================================

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    servidor: "FÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡brica da Voz",
    porta: PORT,
    ffmpeg: !!ffmpegPath,
    geracaoVoz: true,
    trilhaCliente: true,
    mixagem: true,
  });
});

// =====================================================
// STATUS
// =====================================================

app.get(
  "/api/status",
  (req, res) => {
    res.json({
      funcionando: true,

      servidor:
        "FÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡brica da Voz",

      porta:
        PORT,

      ffmpeg:
        !!ffmpegPath,

      geracaoVoz:
        true,

      segundos:
        true,

      fadeFinal:
        true,

      trilhaFabrica:
        true,

      trilhaCliente:
        true,
    });
  }
);

// =====================================================
// FRONTEND VITE / REACT
//
// O Render precisa executar `npm run build` para criar a
// pasta dist. Depois o prÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â³prio Express entrega essa pasta.
// As rotas /api/* continuam sendo atendidas acima.
// =====================================================

const distPath = path.join(__dirname, "dist");

if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));

  app.get("/central-demonstrativos", (req, res) => {
    res.sendFile(path.join(distPath, "central-demonstrativos.html"));
  });

  // SPA: qualquer rota que nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o seja /api/* recebe o index.html.
  app.get(/^(?!\/api(?:\/|$)).*/, (req, res) => {
    const indexPath = path.join(distPath, "index.html");

    if (fs.existsSync(indexPath)) {
      res.sendFile(indexPath);
      return;
    }

    res.status(500).send(
      "Frontend nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o encontrado. Execute npm run build no deploy."
    );
  });
} else {
  console.warn(
    "AVISO: pasta dist nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o encontrada. O frontend nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o serÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ exibido atÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â© o build do Vite ser executado."
  );

  app.get(/^(?!\/api(?:\/|$)).*/, (req, res) => {
    res.status(503).send(
      "FÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡brica da Voz: frontend ainda nÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o foi compilado. Execute npm run build."
    );
  });
}

// =====================================================
// TRATAMENTO DE ERROS
// =====================================================

app.use(
  (err, req, res, next) => {
    console.error(
      "ERRO GERAL:",
      err
    );

    if (res.headersSent) {
      return next(err);
    }

    res.status(500).json({
      erro:
        err.message ||
        "Erro interno do servidor.",
    });
  }
);

// =====================================================
// INICIAR SERVIDOR
// =====================================================

const server =
  app.listen(
    PORT,
    "0.0.0.0",
    () => {
      console.log("");
      console.log(
        "================================="
      );
      console.log(
        "        FÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚ÂBRICA DA VOZ"
      );
      console.log(
        "================================="
      );
      console.log(
        `Servidor: http://localhost:${PORT}`
      );
      console.log(
        "GeraÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â£o de voz: ATIVADA"
      );
      console.log(
        "Segundos antes/depois: ATIVADOS"
      );
      console.log(
        "Fade final: 2 segundos"
      );
      console.log(
        "Trilha da fÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡brica: ATIVADA"
      );
      console.log(
        "Trilha do cliente: ATIVADA"
      );
      console.log(
        "================================="
      );
      console.log("");
    }
  );

// =====================================================
app.delete("/api/minhas-vozes-clonadas/:id", async (req, res) => {
  try {


    const usuario = await autenticarUsuario(req);
    const vozId = req.params.id;

    const { data: voz, error: erroBusca } = await supabaseAdmin
      .from("vozes_clonadas")
      .select("id, cartesia_voice_id, foto_path")
      .eq("id", vozId)
      .eq("user_id", usuario.id)
      .single();

    if (erroBusca || !voz) {
      return res.status(404).json({
        erro: "Voz clonada nÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o encontrada."
      });
    }

    const respostaCartesia = await fetch(
      `https://api.cartesia.ai/voices/${encodeURIComponent(voz.cartesia_voice_id)}`,
      {
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${process.env.CARTESIA_API_KEY}`,
          "Cartesia-Version": process.env.CARTESIA_API_VERSION || "2026-08-14"
        }
      }
    );

    if (!respostaCartesia.ok) {
      const detalhe = await respostaCartesia.text();
      console.error("ERRO AO EXCLUIR VOZ NA CARTESIA:", detalhe);

      return res.status(502).json({
        erro: "NÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â­vel excluir a voz na Cartesia. O cadastro foi preservado."
      });
    }

    const { error: erroExclusao } = await supabaseAdmin
      .from("vozes_clonadas")
      .delete()
      .eq("id", vozId)
      .eq("user_id", usuario.id);

    if (erroExclusao) {
      console.error("ERRO AO EXCLUIR CADASTRO DA VOZ:", erroExclusao);
      return res.status(500).json({
        erro: "A voz foi excluÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â­da na Cartesia, mas nÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o foi possÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â­vel remover o cadastro."
      });
    }

    if (voz.foto_path) {
      const { error: erroFoto } = await supabaseAdmin.storage
        .from("fotos-vozes-clonadas")
        .remove([voz.foto_path]);
      if (erroFoto) console.error("ERRO AO EXCLUIR FOTO DA VOZ:", erroFoto);
    }

    return res.json({ sucesso: true });

  } catch (erro) {
    console.error("ERRO AO EXCLUIR VOZ CLONADA:", erro.message);
    return res.status(401).json({
      erro: erro.message || "UsuÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¡rio nÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o autenticado."
    });
  }
});

// ENCERRAMENTO SEGURO
// =====================================================

function encerrarServidor(sinal) {
  console.log("");
  console.log(
    `Recebido ${sinal}. Encerrando servidor...`
  );

  server.close(() => {
    process.exit(0);
  });

  setTimeout(() => {
    process.exit(1);
  }, 5000);
}

process.on(
  "SIGINT",
  () => encerrarServidor("SIGINT")
);

process.on(
  "SIGTERM",
  () => encerrarServidor("SIGTERM")
);
