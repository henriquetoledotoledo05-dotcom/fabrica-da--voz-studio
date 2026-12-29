const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { MercadoPagoConfig, Preference, Payment } = require("mercadopago");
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
// Controle temporario dos audios dos jingles musicais.
const arquivosJingleTemporarios = new Map();
const limpezaJinglesTemporarios = setInterval(() => {
  const agora = Date.now();

  for (const [token, arquivo] of arquivosJingleTemporarios.entries()) {
    if (arquivo.expiresAt > agora) continue;

    arquivosJingleTemporarios.delete(token);

    const pastaAindaEmUso = [...arquivosJingleTemporarios.values()]
      .some(item => item.pastaTemp === arquivo.pastaTemp);

    if (!pastaAindaEmUso) {
      try {
        fs.rmSync(arquivo.pastaTemp, { recursive: true, force: true });
      } catch (erro) {
        console.error("Falha ao limpar arquivos temporarios de jingle:", erro.message);
      }
    }
  }
}, 60 * 1000);

limpezaJinglesTemporarios.unref();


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
        erro: "Pacote de créditos inválido.",
      });
    }

    const authHeader = req.headers.authorization || "";

    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        erro: "Usuário não autenticado.",
      });
    }

    const accessToken = authHeader.replace("Bearer ", "");

    const {
      data: { user },
      error: erroUsuario,
    } = await supabaseAdmin.auth.getUser(accessToken);

    if (erroUsuario || !user) {
      return res.status(401).json({
        erro: "Sessão do usuário inválida.",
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
      erro: "Não foi possível criar o pagamento.",
    });
  }
});

// =====================================================
// WEBHOOK MERCADO PAGO - PAYMENT + ORDER
// =====================================================
// Webhook do Mercado Pago: tratamento de eventos de pagamentos e pedidos.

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
      "MERCADOPAGO_WEBHOOK_SECRET não configurada no servidor."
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


const paymentClient = new Payment(mercadoPagoClient);

app.post("/api/criar-pagamento-direto", async (req, res) => {
  try {
    const { pacote, formData } = req.body || {};
    const pacoteSelecionado = PACOTES_CREDITOS[pacote];

    if (!pacoteSelecionado) {
      return res.status(400).json({ erro: "Pacote de créditos inválido." });
    }

    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ erro: "Usuário não autenticado." });
    }

    const accessToken = authHeader.replace("Bearer ", "");
    const { data: { user }, error } =
      await supabaseAdmin.auth.getUser(accessToken);

    if (error || !user) {
      return res.status(401).json({ erro: "Sessão do usuário inválida." });
    }

    if (!process.env.MERCADOPAGO_ACCESS_TOKEN) {
      return res.status(500).json({ erro: "Mercado Pago não configurado." });
    }

    if (!formData || typeof formData !== "object") {
      return res.status(400).json({ erro: "Dados do pagamento ausentes." });
    }

    const metodo = String(formData.payment_method_id || "").toLowerCase();

    if (!metodo) {
      return res.status(400).json({ erro: "Método de pagamento não informado." });
    }

    const ehPix = metodo === "pix";
    const tipoPagamento = ehPix
      ? "bank_transfer"
      : String(formData.payment_type_id || "credit_card");

    if (!ehPix && !formData.token) {
      return res.status(400).json({ erro: "Token do cartão não informado." });
    }

    const valor = Number(pacoteSelecionado.valor).toFixed(2);

    const paymentMethod = { id: metodo, type: tipoPagamento };

    if (!ehPix) {
      paymentMethod.token = formData.token;
      paymentMethod.installments = Number(formData.installments || 1);

      if (formData.issuer_id) {
        paymentMethod.issuer_id = String(formData.issuer_id);
      }
    }

    const corpoOrder = {
      type: "online",
      processing_mode: "automatic",
      total_amount: valor,
      external_reference: `${user.id}_${pacote}`,
      description: `${pacoteSelecionado.titulo} - Fábrica da Voz`,
      payer: {
        email: user.email,
        ...(formData.payer?.first_name
          ? { first_name: String(formData.payer.first_name) } : {}),
        ...(formData.payer?.last_name
          ? { last_name: String(formData.payer.last_name) } : {}),
        ...(formData.payer?.identification?.type &&
            formData.payer?.identification?.number
          ? {
              identification: {
                type: String(formData.payer.identification.type),
                number: String(formData.payer.identification.number),
              },
            }
          : {}),
      },
      transactions: {
        payments: [{
          amount: valor,
          payment_method: paymentMethod,
        }],
      },

    };

    const chaveIdempotencia =
      String(req.headers["x-idempotency-key"] || "").trim() ||
      crypto.randomUUID();

    const respostaMP = await fetch("https://api.mercadopago.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
        "X-Idempotency-Key": chaveIdempotencia,
      },
      body: JSON.stringify(corpoOrder),
    });

    const order = await respostaMP.json();

    if (!respostaMP.ok) {
      console.error("ERRO ORDERS API DETALHADO:", respostaMP.status, JSON.stringify(order.errors || order, null, 2));
      return res.status(respostaMP.status).json({
        erro: order.message || "Mercado Pago não conseguiu criar o pagamento.",
        detalhes: order.cause || null,
      });
    }

    const pagamento = order.transactions?.payments?.[0] || {};
    const metodoResposta = pagamento.payment_method || {};

    return res.json({
      id: order.id,
      status: order.status,
      status_detail: order.status_detail,
      payment_id: pagamento.id,
      payment_status: pagamento.status,
      payment_status_detail: pagamento.status_detail,
      point_of_interaction: {
        transaction_data: {
          qr_code: metodoResposta.qr_code || null,
          qr_code_base64: metodoResposta.qr_code_base64 || null,
          ticket_url: metodoResposta.ticket_url || null,
        },
      },
    });
  } catch (erro) {
    console.error("Erro ao criar pagamento direto:", erro);
    return res.status(500).json({
      erro: erro.message || "Não foi possível criar o pagamento.",
    });
  }
});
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
        erro: "ID do recurso não informado.",
      });
    }

    if (!validarAssinaturaMercadoPago(req, dataId)) {
      console.error("Webhook Mercado Pago rejeitado: assinatura inválida.");
      return res.status(401).json({
        erro: "Assinatura do webhook inválida.",
      });
    }

    if (tipo !== "payment" && tipo !== "order") {
      console.log("Webhook ignorado: tipo não suportado:", tipo);
      return res.status(200).json({
        recebido: true,
        processado: false,
      });
    }

    if (!process.env.MERCADOPAGO_ACCESS_TOKEN) {
      throw new Error(
        "MERCADOPAGO_ACCESS_TOKEN não configurado."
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
          erro: "Não foi possível consultar o pagamento no Mercado Pago.",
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
          erro: "Não foi possível consultar a order no Mercado Pago.",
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
        "Pagamento ainda não está aprovado/acreditado. Nenhum crédito será adicionado."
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

    // Compatibilidade com Checkout Pro antigo e Orders API nova.
    const separador = externalReference.indexOf("|");

    if (separador > 0) {
      userId = externalReference.slice(0, separador).trim();
      pacote = externalReference.slice(separador + 1).trim();
    } else {
      const correspondencia = externalReference.match(/^(.+)_(credito(?:1|10|50|100))$/);

      if (correspondencia) {
        userId = correspondencia[1].trim();
        pacote = correspondencia[2].trim();
      }
    }

    if ((!userId || !pacote) && metadata) {
      userId = String(metadata.user_id || "").trim();
      pacote = String(metadata.pacote || "").trim();
    }

    if (!userId || !pacote) {
      console.error(
        "Não foi possível identificar usuário/pacote do pagamento.",
        {
          externalReference,
          metadata,
        }
      );

      return res.status(400).json({
        erro: "Não foi possível identificar o usuário e o pacote do pagamento.",
      });
    }

    const pacoteSelecionado = PACOTES_CREDITOS[pacote];

    if (!pacoteSelecionado) {
      console.error("Pacote não encontrado:", pacote);
      return res.status(400).json({
        erro: "Pacote de créditos não encontrado.",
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
        erro: "Valor do pagamento não corresponde ao pacote.",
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
        erro: "Não foi possível registrar o pagamento no Supabase.",
      });
    }

    console.log("Pagamento processado pelo Supabase:", data);
    console.log(
      "Créditos adicionados:",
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
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      // Comentário técnico.
      // Comentário técnico.
      callback(null, true);
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Idempotency-Key"],
    credentials: false,
  })
);

app.options(/.*/, cors());

app.use(
  express.json({
    limit: "100mb",
  })
);

// Comentário técnico.
// Comentário técnico.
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
  console.error("ERRO: FFmpeg não encontrado.");
  console.error("");
  process.exit(1);
}

console.log("");
console.log("FFmpeg encontrado:");
console.log(ffmpegPath);

// =====================================================
// Comentário técnico.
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
// Comentário técnico.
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
            "Não foi possível descobrir a duração do áudio."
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
          throw new Error("Áudio vazio.");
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
    throw new Error("Arquivo Laser.mp3 não encontrado.");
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

  // Comentário técnico.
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
    console.error("DJ EXPRESS - informação de duração:", String(textoInfo).slice(0, 1500));
    throw new Error("Não foi possível identificar a duração do áudio para o eco final.");
  }

  const duracao =
    Number(correspondencia[1]) * 3600 +
    Number(correspondencia[2]) * 60 +
    Number(correspondencia[3]);
  // Comentário técnico.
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
      "Duração da voz:",
      duracaoVoz
    );
    console.log(
      "Segundos depois:",
      final
    );
    console.log(
      "Duração final:",
      duracaoTotal
    );
    console.log(
      "Fade final:",
      inicioFade,
      "até",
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
      // Comentário técnico.
      // Comentário técnico.
      `[0:a]adelay=${delayMs}|${delayMs},` + (reverb && Number(volumeReverb ?? 0) > 0 ? `asplit=2[vozOriginal][reverbEntrada];[reverbEntrada]aecho=0.8:0.9:90|180|300:0.7|0.55|0.4,volume=${Math.max(0, Math.min(1, Number(volumeReverb ?? 0) / 100))}[reverbSom];[vozOriginal][reverbSom]amix=inputs=2:duration=longest:dropout_transition=0:weights=1 1,` : "") + `apad=pad_dur=${final}[voz];` +

      // Trilha:
      // Comentário técnico.
      // Comentário técnico.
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
    console.log("MIXAGEM CONCLUÍDA");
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
      instructions: `Você é um revisor profissional de textos para locução em português brasileiro.

CORRIJA O TEXTO SEM MUDAR SEU CONTEÚDO.

REGRAS OBRIGATÓRIAS:
1. Corrija ortografia, acentuação, digitação e pontuação.
2. Transforme textos em caixa alta em escrita normal.
3. Escreva TODOS os números por extenso. Não deixe algarismos no resultado.
4. PREÇOS: converta o valor completo por extenso. Exemplo: R$ 79,90 = setenta e nove e noventa.
5. TELEFONES: leia e confira cada dígito, sem omitir, trocar ou inverter nenhum. Exemplo: (12) 99162-6940 = doze, nove, nove um, meia dois, meia nove, quarenta. Separe o primeiro nove do segundo e mantenha exatamente essa divisão. Use vírgulas entre os grupos, nunca pontos.
6. Quantidades: 350 megas = trezentos e cinquenta megas.
7. Datas, horários, medidas e percentuais também devem ser escritos por extenso, preservando seu significado.
8. Unidades: kg = quilo(s); L = litro(s); ml = emiélis; g = gramas.
9. Preserve nomes próprios, marcas, empresas, produtos e endereços.
10. Não invente, não resuma, não acrescente ofertas e não mude a ordem das informações.
11. Antes de responder, confira se todos os números foram convertidos e se os telefones mantêm exatamente os dígitos originais.
12. Retorne somente o texto corrigido, sem comentários.`,input: texto.trim(),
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
      erro: "Não foi possível corrigir o texto.",
    });
  }
});

// =====================================================
// Comentário técnico.
// =====================================================

app.post("/api/gerar-letra-jingle", async (req, res) => {
  try {
    await autenticarUsuario(req);

    const tipo = String(req.body?.tipo || "comercial").trim();
    const nome = String(req.body?.nome || "").trim().slice(0, 80);
    const descricao = String(req.body?.descricao || "").trim().slice(0, 1500);
    const titulo = String(req.body?.titulo || "").trim().slice(0, 120);
    const duracao = Number(req.body?.duracao);
    const estilo = String(req.body?.estilo || "").trim();

    const orientacoesTipo = {
      comercial: "Crie uma propaganda cantada para divulgar a marca, produtos ou serviços. Use somente as informações fornecidas e não invente preços, ofertas ou vantagens.",
      aniversario: "Crie uma música de aniversário alegre, emocionante e personalizada. Celebre a pessoa, sua história e as características informadas.",
      homenagem: "Crie uma música de homenagem emocionante e sincera. Valorize a pessoa homenageada e os sentimentos descritos pelo cliente.",
      casamento: "Crie uma música romântica e personalizada para celebrar o casal, sua história de amor e o casamento.",
      evento: "Crie uma música para celebrar ou divulgar o evento, valorizando sua ocasião, participantes e informações fornecidas.",
      livre: "Crie uma música original sobre o tema apresentado pelo cliente, respeitando a ideia e o sentimento desejado."
    };

    if (!orientacoesTipo[tipo]) {
      return res.status(400).json({ erro: "Escolha uma categoria válida." });
    }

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
Você é um compositor profissional de músicas personalizadas brasileiras.
Crie uma letra ORIGINAL em português brasileiro, com rimas naturais, ritmo e um refrão marcante.
${orientacoesTipo[tipo]}
Use o nome ou identificação informado pelo cliente exatamente como fornecido, quando fizer sentido para a ocasião.
Use somente os dados fornecidos. Não invente fatos, nomes, datas, preços ou informações.
O tema e o título devem orientar a mensagem da letra.
A letra deve ser curta e adequada à duração solicitada: 30 ou 60 segundos.
O estilo musical é orientação exclusiva para a geração do áudio. Não transforme o nome do gênero em assunto da letra.
Retorne somente a letra, sem explicacoes ou comentarios.`,
      input: `
Nome ou identificacao: ${nome}
Tema ou título: ${titulo}
Informações fornecidas: ${descricao}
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
    throw new Error("Usuário não autenticado.");
  }

  const accessToken = authHeader.replace("Bearer ", "").trim();

  if (!accessToken) {
    throw new Error("Token de autenticação não informado.");
  }

  const {
    data: { user },
    error,
  } = await supabaseAdmin.auth.getUser(accessToken);

  if (error || !user) {
    throw new Error("Sessão do usuário inválida.");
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
    console.error("ERRO AO CONSUMIR CRÃ‰DITOS:", error);
    throw new Error(
      error.message || "Não foi possível consumir os créditos."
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
    console.error("ERRO AO DEVOLVER CRÃ‰DITOS:", error);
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
          erro: erro.message || "Arquivo de áudio inválido."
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
        throw new Error("CARTESIA_API_KEY não configurada.");
      }

      const nome = String(req.body.nome || "").trim();

      if ((!nome || nome.length > 60) && demonstrativo !== true) {
        return res.status(400).json({
          erro: "Informe um nome de 1 a 60 caracteres."
        });
      }

      if (req.body.confirmacaoAudio !== "true") {
        return res.status(400).json({
          erro: "Confirme que possui autorização para clonar esta voz."
        });
      }

      const arquivo = req.files?.clip?.[0];

      if (!arquivo) {
        return res.status(400).json({
          erro: "Envie uma gravação de áudio."
        });
      }

      const extensao = path.extname(arquivo.originalname).toLowerCase();
      const formatosPermitidos = [
        ".mp3", ".mpeg", ".mpga", ".wav",
        ".flac", ".oga", ".ogg", ".webm"
      ];

      if (!formatosPermitidos.includes(extensao)) {
        return res.status(400).json({
          erro: "Formato não aceito. Use MP3, WAV, FLAC, OGG ou WEBM."
        });
      }

      const foto = req.files?.foto?.[0];

      if (foto && foto.size > 2 * 1024 * 1024) {
        return res.status(400).json({
          erro: "A foto deve ter no máximo 2 MB."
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
          "A Cartesia não conseguiu criar a voz."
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
        throw new Error("Não foi possível salvar a voz no cadastro.");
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
          avisoFoto = "A voz foi criada, mas não foi possível salvar a foto.";
        } else {
          const { error: erroAtualizarFoto } = await supabaseAdmin
            .from("vozes_clonadas")
            .update({ foto_path: caminhoFoto })
            .eq("id", data.id)
            .eq("user_id", usuarioId);

          if (erroAtualizarFoto) {
            console.error("ERRO AO VINCULAR FOTO ì VOZ:", erroAtualizarFoto);
            await supabaseAdmin.storage
              .from("fotos-vozes-clonadas")
              .remove([caminhoFoto]);
            caminhoFoto = null;
            avisoFoto = "A voz foi criada, mas não foi possível vincular a foto.";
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
            console.error("Não foi possível excluir o clone órfão.");
          }
        } catch (erroExclusao) {
          console.error("Falha ao excluir clone:", erroExclusao.message);
        }
      }

      if (usuarioId && creditosConsumidos) {
        const devolucao = await devolverCreditos(usuarioId, 5);

        if (devolucao === null) {
          console.error("ATENÇÃO: FALHA NA DEVOLUÇÃO DOS 5 CRÉDITOS.");
        } else {
          console.log("5 créditos devolvidos após falha na clonagem.");
        }
      }

      const mensagem = erro.message || "Não foi possível clonar a voz.";

      return res.status(
        mensagem.toLowerCase().includes("créditos insuficientes") ? 402 : 500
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
        erro: "Não foi possível carregar suas vozes clonadas."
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
      erro: erro.message || "Usuário não autenticado."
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


// Comentário técnico.
// Comentário técnico.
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
          "Falha ao adicionar silêncio: " +
          Buffer.concat(erros).toString()
        ));
      }
    });

    processo.stdin.on("error", erro => {
      if (erro.code !== "EPIPE") {
        console.error("Erro ao enviar áudio ao FFmpeg:", erro.message);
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
      console.log("Créditos necessários:", creditosNecessarios);

      // =====================================================
      // Comentário técnico.
      // =====================================================



    const usuario = await autenticarUsuario(req);
      usuarioId = usuario.id;

      // =====================================================
      // Comentário técnico.
      //
      // Comentário técnico.
      // Comentário técnico.
      // Comentário técnico.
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
      // Comentário técnico.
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

      // Comentário técnico.
      // =====================================================

      if (
        estilo !== "aoVivoLoja" &&
        instrucaoPersonalizada &&
        instrucaoPersonalizada.trim()
      ) {
        try {
          console.log("INSTRUÇÃO PERSONALIZADA:", instrucaoPersonalizada);

          const interpretacao = await openai.responses.create({
            model: "gpt-5.6-luna",
            instructions: `Você é um diretor de voz para locuções profissionais em português do Brasil.

Receba a instrução do cliente e transforme-a SOMENTE em uma combinação de tags de interpretação compatíveis com o ElevenLabs V3.

Tags permitidas:
[excited]
[happily]
[shouts]
[serious]
[calm]

Regras:
- Entenda o sentido completo da instrução.
- "locutor de rádio", "rádio", "chamada de rádio" normalmente indica [excited].
- "futebol", "narração de gol", "narrador esportivo" pode usar [excited] [shouts].
- "muito animado", "empolgado", "muita energia" pode usar [excited] [happily].
- "forte", "impactante", "chamando atenção" pode usar [shouts].
- "sério", "institucional", "autoridade", "profissional" pode usar [serious].
- "calmo", "tranquilo", "emocional" pode usar [calm].
- Combine tags quando fizer sentido.
- Nunca invente tags.
- Nunca escreva explicações.
- Retorne SOMENTE as tags, separadas por espaço.
- Se nenhuma tag for adequada, retorne [calm].`,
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
              "A IA não retornou tags válidas. Mantendo estilo selecionado."
            );
          }

        } catch (erroInstrucao) {
          console.error(
            "ERRO AO INTERPRETAR INSTRUÇÃO PERSONALIZADA:",
            erroInstrucao.message
          );

          console.log(
            "Continuando geração com as configurações disponíveis."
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
          throw new Error("O identificador da voz Cartesia não está cadastrado.");
        }

        if (!process.env.CARTESIA_API_KEY) {
          throw new Error("CARTESIA_API_KEY não configurada.");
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
          throw new Error("ELEVENLABS_API_KEY não configurada.");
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
        throw new Error(erroApi || "Erro ao gerar áudio.");
      }

      let audio = Buffer.from(await resposta.arrayBuffer());

      if (!audio.length) {
        throw new Error("O provedor retornou um áudio vazio.");
      }

      console.log("ÁUDIO RECEBIDO:", audio.length, "bytes");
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
          "O áudio ficou vazio após o processamento."
        );
      }

      res.set({
        "Content-Type":
          "audio/mpeg",

        "Content-Length":
          audio.length.toString(),

        "Cache-Control":
          "no-store",

        // Comentário técnico.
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
      // Comentário técnico.
      // =====================================================

      if (
        usuarioId &&
        creditosConsumidos > 0
      ) {
        await devolverCreditos(
          usuarioId,
          creditosConsumidos
        );

        console.log(
          "Créditos devolvidos:",
          creditosConsumidos
        );
      }

      const mensagem =
        erro?.message ||
        "Não foi possível gerar a voz.";

      const semCreditos =
        mensagem.toLowerCase().includes(
          "créditos insuficientes"
        );

      res.status(
        semCreditos ? 402 : 500
      ).json({
        erro: semCreditos
          ? "Você não possui créditos suficientes para gerar essa locução."
          : mensagem,
      });
    }
  }
);


// =====================================================
// Comentário técnico.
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

app.get("/api/jingle-musical-audio/:token", async (req, res) => {
  try {
    const usuario = await autenticarUsuario(req);
    const token = String(req.params.token || "");

    if (!/^[a-f0-9]{64}$/i.test(token)) {
      return res.status(404).json({ erro: "Audio nao encontrado." });
    }

    const arquivo = arquivosJingleTemporarios.get(token);

    if (!arquivo || arquivo.userId !== usuario.id || arquivo.expiresAt <= Date.now()) {
      return res.status(404).json({ erro: "Audio nao encontrado ou expirado." });
    }

    if (!fs.existsSync(arquivo.filePath)) {
      return res.status(404).json({ erro: "Arquivo de audio indisponivel." });
    }

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Disposition", "inline");

    return res.sendFile(path.resolve(arquivo.filePath));
  } catch (erro) {
    return res.status(401).json({ erro: "Acesso nao autorizado." });
  }
});
app.post("/api/gerar-jingle-musical", async (req, res) => {
  let usuarioId = null;
  let creditosConsumidos = 0;
  let pastaTempJingle = null;

  try {
    const tipo = String(req.body?.tipo || "comercial").trim();
    const tiposMusicais = ["comercial", "aniversario", "homenagem", "casamento", "evento", "livre"];
    if (!tiposMusicais.includes(tipo)) {
      return res.status(400).json({ erro: "Escolha uma categoria válida." });
    }
    const nome = String(req.body?.nome || "").trim().slice(0, 80);
    const descricao = String(req.body?.descricao || "").trim().slice(0, 1500);
    const estilo = String(req.body?.estilo || "").trim();
    const voz = String(req.body?.voz || "feminina");
    const entrada = String(req.body?.entrada || "introducao");
    const modo = String(req.body?.modo || "").trim();
    const letra = typeof req.body?.letra === "string" ? req.body.letra.trim() : "";
    const letraAprovada = req.body?.letraAprovada === true;

    if (!nome || !descricao) {
      return res.status(400).json({
        erro: "Informe o nome ou identificação e os detalhes da música."
      });
    }


    if (!["ia", "propria"].includes(modo)) {
      return res.status(400).json({ erro: "Escolha como deseja criar a letra." });
    }

    if (!letra || letra.length > 1000) {
      return res.status(400).json({ erro: "Informe uma letra com até 4000 caracteres." });
    }

    if (modo === "ia" && !letraAprovada) {
      return res.status(400).json({ erro: "Aprove a letra criada pela IA antes de gerar a música." });
    }
    const estilosMusicais = {
      "sertanejo": true,
      "forro": true,
      "pagode": true,
      "pop": true,
      "funk": true,
      "gospel": true,
      "eletronica": true,
      "axe": true,
      "disco": true,
      "arrocha": true,
      "piseiro": true,
      "brega": true,
      "tecnobrega": true,
      "brega_funk": true,
      "samba": true,
      "pagode_baiano": true,
      "lambada": true,
      "reggae": true,
      "rock": true,
      "rap": true,
      "trap": true,
      "mpb": true,
      "cumbia": true,
      "bachata": true,
      "merengue": true,
      "bolero": true,
      "vanerao": true,
      "marchinha": true,
      "frevo": true
    };

    if (!estilosMusicais[estilo]) {
      return res.status(400).json({
        erro: "Estilo musical inválido."
      });
    }

    if (!["feminina", "masculina"].includes(voz)) {
      return res.status(400).json({ erro: "Escolha uma voz válida." });
    }

    if (!["cantando", "introducao"].includes(entrada)) {
      return res.status(400).json({ erro: "Escolha uma entrada válida." });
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

    if (!process.env.USEAPI_TOKEN) {
      throw new Error("A integracao Lyria 4 nao esta configurada.");
    }

    const custo = 2;

    const direcoesEstilo = {
      sertanejo: "Authentic modern Brazilian sertanejo universitario. Strong acoustic steel-string guitars, viola caipira, expressive melodic electric guitar, optional accordion accents, sertanejo rhythm section and emotional Brazilian country vocal. Do not turn into generic pop.",
      forro: "Authentic Brazilian northeastern forro. Accordion sanfona leads the melody, zabumba drives the bass drum groove and triangle maintains the characteristic rhythm. Traditional lively pe de serra dance feel. No generic pop beat.",
      pagode: "Authentic Brazilian pagode. Cavaquinho and banjo harmonies, pandeiro, tantan, reco-reco and repique de mao, swinging samba percussion, warm melodic bass and joyful roda de pagode groove.",
      pop: "Contemporary Brazilian pop radio production. Strong pop drums, melodic bass, bright keyboards, synthesizers and clean electric guitars. Catchy modern pop melody, without regional folk instruments.",
      funk: "Authentic Brazilian funk carioca. Characteristic tamborzao or modern baile funk beat, powerful electronic kick, syncopated caixa percussion, deep sub bass and rhythmic MC-style vocal phrasing. No forro or sertanejo groove.",
      gospel: "Brazilian contemporary gospel worship. Expressive piano, Hammond organ, atmospheric keyboards, melodic electric guitar, live drums, bass and an uplifting worship chorus. Emotional devotional delivery, not secular pop.",
      eletronica: "Electronic dance music EDM. Four-on-the-floor kick, powerful electronic bass, sidechain synthesizers, arpeggiators, electronic percussion, build-ups and energetic drops. Clearly electronic club production.",
      axe: "Authentic Bahia axe music with Salvador carnival energy. Samba-reggae percussion, surdo, timbau, repique, agogo, rhythmic electric guitar and swinging bass. Joyful street carnival groove.",
      disco: "Classic disco groove. Steady four-on-the-floor kick, funky octave bass, rhythmic clean guitar, orchestral strings, bright brass, handclaps and dancefloor energy. Vintage disco character.",
      arrocha: "Authentic Brazilian arrocha romantico from Bahia, with a slow-to-midtempo swaying dance groove. Prominent expressive electronic keyboard playing sentimental melodic phrases, romantic electric guitar fills, deep steady bass, simple measured drum pattern and emotional melodic singing. The keyboard and arrocha groove must lead the arrangement. Do not use sertanejo acoustic guitar, viola caipira, sanfona, zabumba or forro rhythm. Do not turn into sertanejo or generic pop.",
      piseiro: "Authentic modern Brazilian piseiro. Strong syncopated electronic keyboard riffs, punchy electronic bass, tight dance kick and percussion, repetitive infectious northeastern groove and energetic popular Brazilian vocal delivery. Keyboard riff must define the rhythm. Not forro pe de serra.",
      brega: "Authentic Brazilian brega romantico. Sentimental keyboard melodies, expressive electric guitar, warm bass, straightforward romantic drum groove and dramatic heartfelt vocal delivery. Nostalgic popular romantic dance music, not sertanejo.",
      tecnobrega: "Authentic Para tecnobrega from Belem. Electronic keyboard hooks, synthesized melodies, powerful programmed dance beat, electronic bass, bright synth textures and energetic aparelhagem party atmosphere. Clearly northern Brazilian tecnobrega, not generic EDM.",
      brega_funk: "Authentic Recife brega funk. Distinctive syncopated brega funk percussion pattern, punchy electronic bass, dry kick, claps, playful keyboard stabs and danceable street-party groove. Not carioca tamborzao and not generic pop.",
      samba: "Authentic Brazilian samba. Syncopated samba percussion, pandeiro, surdo, tamborim, cuica, cavaquinho and acoustic guitar, lively swinging groove and traditional samba melodic phrasing.",
      pagode_baiano: "Authentic Bahia pagode baiano party groove. Powerful swingueira percussion, timbau, surdo, repique, handclaps, syncopated bass and energetic call-and-response vocals. Strong Salvador dance-party rhythm, distinct from Rio pagode.",
      lambada: "Authentic Brazilian lambada dance music from northern Brazil. Fast swaying tropical rhythm, bright electric guitar melodic lines, syncopated percussion, lively bass and accordion or keyboard accents. Romantic tropical dance feel, not generic salsa.",
      reggae: "Authentic reggae groove. Offbeat skank guitar and keyboard chops, deep rounded bass, one-drop drum pattern, relaxed percussion and laid-back melodic vocal phrasing. Keep the characteristic reggae offbeat pulse.",
      rock: "Brazilian pop rock band sound. Distorted and clean electric guitars, electric bass, live acoustic drum kit, strong backbeat, guitar riffs and powerful melodic rock vocals. No regional dance rhythm.",
      rap: "Brazilian hip-hop rap production. Strong programmed hip-hop drums, deep bass, sampled or keyboard textures and rhythmic spoken-rapped verses with clear flow. Keep vocals in rap phrasing rather than pop singing.",
      trap: "Modern Brazilian trap. Rolling hi-hat patterns, deep 808 sub bass, sharp snare, sparse atmospheric synthesizers, dark melodic motifs and contemporary rhythmic trap vocal flow. Clearly trap production.",
      mpb: "Brazilian musica popular brasileira. Organic acoustic guitar, piano, warm bass, subtle Brazilian percussion, sophisticated melodic harmony and expressive intimate Brazilian Portuguese singing. Elegant live musicianship.",
      cumbia: "Authentic Latin American cumbia dance rhythm. Repetitive syncopated cumbia percussion, guiro, congas, bass tumbao, bright keyboard or accordion melodic phrases and steady swaying dance groove. Clearly cumbia, not forro.",
      bachata: "Authentic Dominican bachata. Bright requinto electric guitar melodic fills, syncopated bachata rhythm guitar, bongos, guira and warm bass. Romantic swaying four-beat groove with characteristic bachata guitar phrasing.",
      merengue: "Authentic Dominican merengue. Fast steady dance pulse, prominent tambora drum, guira scraping rhythm, lively piano montuno, bright brass and energetic bass. Festive unmistakable merengue groove.",
      bolero: "Traditional romantic Latin bolero. Slow measured rhythm, expressive nylon-string guitar, gentle piano, soft bass, subtle brushed percussion and intimate emotional vocal performance. Elegant serenade atmosphere, not sertanejo.",
      vanerao: "Authentic southern Brazilian gaucho vanerao. Fast lively gaucho dance rhythm, prominent accordion gaita, guitar, bass and driving regional percussion. Strong baile gaucho pulse and characteristic southern Brazilian melodic phrasing.",
      marchinha: "Traditional Brazilian carnival marchinha. Bright brass band, tuba bass, snare drum, cymbals, cheerful marching two-beat rhythm, playful melody and festive bloco de carnaval atmosphere.",
      frevo: "Authentic Pernambuco frevo de rua. Extremely energetic brass ensemble with trumpets, trombones and saxophones, fast snare and bass drum, agile syncopated frevo rhythm and exuberant carnival street-band melody."
    };

    const direcaoMusical = direcoesEstilo[estilo];

    const orientacaoComposicao = {
      comercial: "Create a professional Brazilian commercial jingle focused on promoting the brand, products and services.",
      aniversario: "Create a joyful and emotional personalized birthday song celebrating the person and making them feel special.",
      homenagem: "Create a heartfelt and emotional tribute song, expressing affection, admiration and sincere feelings.",
      casamento: "Create a romantic and emotional wedding song celebrating the couple, their love story and their union.",
      evento: "Create an energetic and memorable song celebrating the event and its occasion.",
      livre: "Create an original personalized song faithfully expressing the theme, story and emotions described by the customer."
    };

    const instrucoesBase = [
      orientacaoComposicao[tipo],
      "STRICT MUSICAL STYLE: " + direcaoMusical,
      "The selected genre must remain unmistakable from beginning to end.",
      "Do not blend this genre with another musical genre.",
      "Do not replace its characteristic rhythm or instruments with generic pop music.",
      "Brazilian Portuguese sung vocals, natural pronunciation and clear articulation.",
      voz === "feminina"
        ? "Lead singer: Brazilian female voice with emotional delivery appropriate to the song."
        : "Lead singer: Brazilian male voice with emotional delivery appropriate to the song.",
      "Name or person: " + nome + ".",
      "Main subject and story: " + descricao + ".",
      entrada === "cantando"
        ? "Start singing immediately."
        : "Use a short instrumental intro before the vocals.",
      "Sing the supplied lyrics exactly. Do not invent, omit or change words.",
      "Create a memorable melody and professional studio-quality mix appropriate to the occasion."
    ];
    const promptVersao1 = instrucoesBase.concat([
      "VERSION 1: Create an original catchy melody, chord progression and complete arrangement."
    ]).join(" ");

    const promptVersao2 = instrucoesBase.concat([
      "VERSION 2: Create a completely different melody, chord progression, vocal phrasing and instrumental arrangement from version 1. Keep the same lyrics and selected genre. This must be a new composition, never a shortened copy or edit of version 1."
    ]).join(" ");

    await consumirCreditos(usuarioId, custo);
    creditosConsumidos = custo;
    pastaTempJingle = fs.mkdtempSync(
      path.join(os.tmpdir(), "fabrica-jingle-")
    );

    async function gerarVersaoCompleta(prompt, numero) {
      const cabecalhosUseAPI = {
        "Authorization": "Bearer " + process.env.USEAPI_TOKEN,
        "Content-Type": "application/json"
      };

      console.log("Iniciando Lyria 4 - versao " + numero);

      const resposta = await fetch(
        "https://api.useapi.net/v1/flowmusic/music",
        {
          method: "POST",
          headers: cabecalhosUseAPI,
          body: JSON.stringify({
            model: "lyria-4",
            prompt,
            lyrics: letra,
            instrumental: false,
            mode: "sync"
          })
        }
      );

      if (!resposta.ok && resposta.status !== 202) {
        const detalhe = await resposta.text();
        console.error("Erro UseAPI versao " + numero + ":", resposta.status, detalhe.slice(0, 1000));
        throw new Error("A Lyria 4 nao conseguiu iniciar a versao " + numero + ".");
      }

      let resultado = await resposta.json();

      if (!resultado.jobid && resultado.status !== "completed") {
        throw new Error("A UseAPI nao retornou o identificador da versao " + numero + ".");
      }

      const inicioGeracao = Date.now();

      while (resultado.status !== "completed") {
        if (resultado.status === "failed") {
          throw new Error("A geracao da versao " + numero + " falhou na Lyria 4.");
        }

        if (!resultado.jobid) {
          throw new Error("Identificador da versao " + numero + " nao encontrado.");
        }

        if (Date.now() - inicioGeracao > 20 * 60 * 1000) {
          throw new Error("A geracao da versao " + numero + " demorou mais que vinte minutos.");
        }

        await new Promise(resolve => setTimeout(resolve, 10000));

        const consulta = await fetch(
          "https://api.useapi.net/v1/flowmusic/jobs/" +
            encodeURIComponent(resultado.jobid),
          { headers: cabecalhosUseAPI }
        );

        if (!consulta.ok) {
          const detalhe = await consulta.text();
          console.error("Erro ao consultar Lyria versao " + numero + ":", consulta.status, detalhe.slice(0, 500));
          throw new Error("Nao foi possivel consultar a versao " + numero + ".");
        }

        resultado = await consulta.json();
      }

      const clipGerado = resultado.clips?.[0];

      if (!clipGerado?.clip) {
        throw new Error("A Lyria 4 nao disponibilizou a versao " + numero + ".");
      }

      const download = await fetch(
        "https://api.useapi.net/v1/flowmusic/music/download?id=" +
          encodeURIComponent(clipGerado.clip) +
          "&format=mp3",
        { headers: cabecalhosUseAPI }
      );

      if (!download.ok) {
        throw new Error("Nao foi possivel baixar a versao " + numero + ".");
      }

      const audio = Buffer.from(await download.arrayBuffer());

      if (!audio.length) {
        throw new Error("A versao " + numero + " retornou vazia.");
      }

      return audio;
    }

    console.log("Gerando versão 1 do jingle...");
    const audioVersao1 = await gerarVersaoCompleta(promptVersao1, 1);

    console.log("Gerando versão 2 do jingle...");
    const audioVersao2 = await gerarVersaoCompleta(promptVersao2, 2);

    const versao1Path = path.join(pastaTempJingle, "versao-1.mp3");
    const versao2Path = path.join(pastaTempJingle, "versao-2.mp3");

    fs.writeFileSync(versao1Path, audioVersao1);
    fs.writeFileSync(versao2Path, audioVersao2);

    const duracaoVersao1 = await obterDuracao(versao1Path);
    const duracaoVersao2 = await obterDuracao(versao2Path);

    if (
      !Number.isFinite(duracaoVersao1) || duracaoVersao1 <= 0 ||
      !Number.isFinite(duracaoVersao2) || duracaoVersao2 <= 0
    ) {
      throw new Error("Não foi possível identificar a duração das duas versões.");
    }

    const tokenVersao1 = crypto.randomBytes(32).toString("hex");
    const tokenVersao2 = crypto.randomBytes(32).toString("hex");
    const expiraEm = Date.now() + 24 * 60 * 60 * 1000;

    arquivosJingleTemporarios.set(tokenVersao1, {
      userId: usuarioId,
      filePath: versao1Path,
      pastaTemp: pastaTempJingle,
      expiresAt: expiraEm
    });

    arquivosJingleTemporarios.set(tokenVersao2, {
      userId: usuarioId,
      filePath: versao2Path,
      pastaTemp: pastaTempJingle,
      expiresAt: expiraEm
    });

    res.set("Cache-Control", "no-store");

    return res.json({
      audioVersao1Token: tokenVersao1,
      audioVersao2Token: tokenVersao2,
      duracaoVersao1,
      duracaoVersao2,
      creditosConsumidos: custo
    });
  } catch (erro) {
    console.error("ERRO AO GERAR JINGLE MUSICAL:", erro);

    if (pastaTempJingle) {
      for (const [token, arquivo] of arquivosJingleTemporarios.entries()) {
        if (arquivo.pastaTemp === pastaTempJingle) {
          arquivosJingleTemporarios.delete(token);
        }
      }

      try {
        fs.rmSync(pastaTempJingle, { recursive: true, force: true });
      } catch (erroLimpeza) {
        console.error("Falha ao limpar pasta temporaria do jingle:", erroLimpeza.message);
      }
    }

    if (usuarioId && creditosConsumidos > 0) {
      await devolverCreditos(usuarioId, creditosConsumidos);
      console.log("Créditos devolvidos após falha no jingle:", creditosConsumidos);
    }

    const mensagem = erro?.message || "Não foi possível gerar o jingle.";
    const semCreditos = mensagem.toLowerCase().includes("insuficiente");

    res.status(semCreditos ? 402 : 500).json({
      erro: semCreditos
        ? "Você não possui créditos suficientes para gerar esse jingle."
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

    const semCreditos = /cr[eÒ©]ditos insuficientes/i.test(mensagem);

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
    forro: ["forró"],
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
        reject(new Error(stderr || "Falha na mixagem da vinheta Rádio IA."));
      }
    });

    processo.stdin.end(audioBuffer);
  });
}
async function mixarVinhetaPacoteNatal(audioBuffer, caminhoTrilha) {
  if (!Buffer.isBuffer(audioBuffer) || !audioBuffer.length) {
    throw new Error("Audio da locucao vazio.");
  }

  if (!fs.existsSync(caminhoTrilha)) {
    throw new Error("Trilha nao encontrada.");
  }

  const diretorioTemporario = fs.mkdtempSync(
    path.join(os.tmpdir(), "fabrica-pacote-fade-")
  );

  try {
    const caminhoVoz = path.join(diretorioTemporario, "voz.mp3");
    fs.writeFileSync(caminhoVoz, audioBuffer);

    const duracaoVoz = await obterDuracao(caminhoVoz);
    const atrasoVoz = 1.5;
    const segundosCauda = 3;
    const inicioFade = atrasoVoz + duracaoVoz;
    const duracaoTotal = inicioFade + segundosCauda;

    return await new Promise((resolve, reject) => {
      const processo = spawn(ffmpegPath, [
        "-hide_banner", "-loglevel", "error",
        "-i", "pipe:0",
        "-stream_loop", "-1", "-i", caminhoTrilha,
        "-filter_complex",
        "[0:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=1.15,adelay=1500|1500,apad=pad_dur=3[voz];" +
        "[1:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=0.32,atrim=duration=" + duracaoTotal + ",afade=t=out:st=" + inicioFade + ":d=3[trilha];" +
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
          reject(new Error(stderr || "Falha na mixagem do pacote de radio."));
        }
      });

      processo.stdin.end(audioBuffer);
    });
  } finally {
    fs.rmSync(diretorioTemporario, {
      recursive: true,
      force: true
    });
  }
}
async function aplicarTratamentoRadioPacote(audioBuffer) {
  if (!Buffer.isBuffer(audioBuffer) || !audioBuffer.length) {
    throw new Error("Audio vazio para tratamento das vinhetas de radio.");
  }

  return new Promise((resolve, reject) => {
    const processo = spawn(ffmpegPath, [
      "-hide_banner", "-loglevel", "error",
      "-i", "pipe:0",
      "-af", "equalizer=f=3500:t=q:w=1:g=1.5,equalizer=f=8500:t=q:w=1.2:g=3,acompressor=threshold=0.125:ratio=2.5:attack=15:release=120:makeup=2,aecho=0.8:0.22:75:0.12,loudnorm=I=-14:TP=-1.5:LRA=7",
      "-codec:a", "libmp3lame",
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
        reject(new Error(stderr || "Falha no tratamento da vinheta de radio."));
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
        erro: "Informe o nome da rádio, com no máximo 60 caracteres."
      });
    }

    if (assinatura.length > 100) {
      return res.status(400).json({
        erro: "O slogan deve ter no máximo 100 caracteres."
      });
    }

    if (!estilosPermitidos.includes(estilo)) {
      return res.status(400).json({ erro: "Estilo de rádio inválido." });
    }

    if (voiceId !== "auto" &&
        (typeof voiceId !== "string" || !vozesPermitidas.includes(voiceId))) {
      return res.status(400).json({ erro: "Selecione uma voz válida." });
    }

    if (!openai || !process.env.ELEVENLABS_API_KEY) {
      return res.status(503).json({
        erro: "Serviço de geração indisponível. Nenhum crédito foi consumido."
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
        erro: "Os dados informados precisam ser revisados. Nenhum crédito foi consumido."
      });
    }

    const respostaRoteiros = await openai.responses.create({
      model: "gpt-5.6-luna",
      instructions: [
        "Você é diretor de criação de uma rádio brasileira.",
        `Crie exatamente ${quantidadeSolicitada} chamadas de identifica??o de emissora.`,
        "Escreva em português brasileiro natural, para locução profissional.",
        "Cada chamada deve ser curta, distinta e ter entre 8 e 14 palavras.",
        "Use o nome da rádio em todas as chamadas.",
        "Use o slogan quando fornecido, sem forçar sua inclusão em todas.",
        `Se o campo tema estiver preenchido, crie as ${quantidadeSolicitada} chamadas seguindo esse tema com criatividade e coer?ncia.`,
        "As chamadas devem ser diferentes entre si, sem repetir frases ou ideias.",
        "Se o tema estiver vazio, crie identificações gerais da rádio, como no funcionamento original.",
        "Não invente frequências, cidades, prêmios ou informações não fornecidas.",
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
      throw new Error("Não foi possível preparar os cinco roteiros. Tente novamente.");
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
      throw new Error("A IA não retornou cinco roteiros válidos. Tente novamente.");
    }


    await consumirCreditos(usuarioId, quantidadeSolicitada);
    creditosReservados = quantidadeSolicitada;

    const vozEscolhida = voiceId === "auto"
      ? vozesPermitidas[Math.floor(Math.random() * vozesPermitidas.length)]
      : voiceId;

    const titulos = [
      "Assinatura da rádio",
      "Identidade sonora",
      "Chamada de programação",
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
          throw new Error("Falha na geração do áudio.");
        }

        let audio = Buffer.from(await respostaAudio.arrayBuffer());

        if (!audio.length) {
          throw new Error("Áudio vazio.");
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
          `VINHETAS RADIO IA - falha no áudio ${i + 1}:`,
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
          "VINHETAS RADIO IA - ATENÇÃO: não foi possível confirmar a devolução.",
          { usuarioId, creditosADevolver }
        );
      }
    }

    // Comentário técnico.
    creditosReservados = 0;

    if (vinhetas.length === 0) {
      return res.status(500).json({
        erro: devolucaoConfirmada
          ? "Nenhuma vinheta foi gerada. Os cinco créditos foram devolvidos."
          : "Nenhuma vinheta foi gerada. Não foi possível confirmar a devolução automática; entre em contato com o suporte.",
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
        ? "A devolução dos créditos dos áudios que falharam precisa ser conferida pelo suporte."
        : undefined
    });
  } catch (erro) {
    console.error("VINHETAS RADIO IA - falha na operação:", erro);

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
            "VINHETAS RADIO IA - ATENÇÃO: devolução não confirmada.",
            saldoDevolucao
          );
        }
      } catch (erroDevolucao) {
        console.error(
          "VINHETAS RADIO IA - falha na devolução:",
          erroDevolucao
        );
      }
    }

    if (res.headersSent) return;

    const mensagem = erro?.message || "Não foi possível gerar as vinhetas.";
    const semCreditos = /cr[eÒ©]ditos insuficientes/i.test(mensagem);

    return res.status(semCreditos ? 402 : 500).json({
      erro: semCreditos
        ? "Você não possui cinco créditos disponíveis para este pacote."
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
        pasta: "vinhetas jovem novas",
        voz: "g2E836wHBXhsWq15NkoD"
      },
      gospel: {
        pasta: path.join("radio ia", "gospel"),
        voz: "xyyAflT5WWJ3HeqszUn0"
      },
      natal: {
        pasta: path.join("trilhas", "natal"),
        voz: "UaeEQHfiDI8l58WWXiwS"
      },
      "ano-novo": {
        pasta: "vinhetas ano novo novas",
        voz: "x724yrPZYJi77baQl5Ns"
      }
    };

    if (!nome || nome.length > 60) {
      return res.status(400).json({
        erro: "Informe o nome da rádio, com no máximo 60 caracteres."
      });
    }

    if (typeof pacote !== "string" || !pacotesPermitidos[pacote]) {
      return res.status(400).json({
        erro: "Selecione um pacote válido."
      });
    }

    if (!openai || !process.env.ELEVENLABS_API_KEY) {
      return res.status(503).json({
        erro: "Serviço de personalização indisponível. Nenhum crédito foi consumido."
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
        erro: "O nome informado precisa ser revisado. Nenhum crédito foi consumido."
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

      await consumirCreditos(usuarioId, 2);
      creditosReservados = 2;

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

        let audioFinal = await mixarVinhetaPacoteNatal(
          audioVoz,
          trilhasDisponiveis[i]
        );
        audioFinal = await aplicarTratamentoRadioPacote(audioFinal);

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
        creditosConsumidos: 2
      });
    }

    // PACOTES JOVEM E GOSPEL - cinco locucoes completas
    if (pacote === "jovem" || pacote === "gospel" || pacote === "ano-novo") {
      const roteiros = {
        jovem: [
          "A energia que contagia, a m\u00fasica que conecta e a sintonia que n\u00e3o para! " + nome + "!",
          "Prepare o volume, sinta a vibe e fique ligado! Aqui a m\u00fasica tem atitude e a sua companhia \u00e9 especial! " + nome + "!",
          "Os maiores sucessos, muita energia e uma programa\u00e7\u00e3o feita para voc\u00ea! A sintonia certa est\u00e1 aqui! " + nome + "!",
          "Conecte-se com a alegria, curta cada momento e deixe a m\u00fasica falar mais alto! " + nome + "!",
          "Sua trilha sonora, sua melhor companhia e a energia que acompanha voc\u00ea em todos os momentos! " + nome + "!"
        ],
        gospel: [
          "Uma palavra de f\u00e9, uma mensagem de esperan\u00e7a e louvores que fortalecem o cora\u00e7\u00e3o! " + nome + "!",
          "Que a paz de Deus alcance sua casa e que a f\u00e9 renove suas for\u00e7as a cada novo dia! " + nome + "!",
          "Aqui a adora\u00e7\u00e3o toca a alma, fortalece a f\u00e9 e nos aproxima ainda mais de Deus! " + nome + "!",
          "Em cada louvor, uma mensagem. Em cada palavra, uma b\u00ean\u00e7\u00e3o. Que Deus aben\u00e7oe voc\u00ea! " + nome + "!",
          "Declare sua f\u00e9, fortale\u00e7a sua esperan\u00e7a e permita que a presen\u00e7a de Deus ilumine seu caminho! " + nome + "!"
        ],
        "ano-novo": [
          "A contagem regressiva começou! Vem aí um novo ano, cheio de música, alegria e boas energias! " + nome + "!",
          "Prepare o coração, aumente o som e celebre! O Ano Novo chegou com tudo na sua programação! " + nome + "!",
          "Novos sonhos, novas conquistas e muita música! Que venha um ano extraordinário! " + nome + "!",
          "É tempo de renovar as esperanças e comemorar a vida! Feliz Ano Novo, com muita paz e alegria! " + nome + "!",
          "A festa não pode parar! Entre no clima da virada e comece o novo ano na melhor sintonia! " + nome + "!"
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

      await consumirCreditos(usuarioId, 2);
      creditosReservados = 2;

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

        let audioFinal = await mixarVinhetaPacoteNatal(audioVoz, trilhas[i]);
        audioFinal = await aplicarTratamentoRadioPacote(audioFinal);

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
        creditosConsumidos: 2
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
      throw new Error("A configuração do pacote está incompleta.");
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
        throw new Error("Um dos arquivos originais ou seus tempos não foi encontrado.");
      }
    }

    await consumirCreditos(usuarioId, 2);
    creditosReservados = 2;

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
      throw new Error("Não foi possível gerar a identificação da rádio.");
    }

    const audioIdentificacao = Buffer.from(
      await respostaAudio.arrayBuffer()
    );

    if (!audioIdentificacao.length) {
      throw new Error("A identificação gerada veio vazia.");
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
          " não possui música suficiente para receber a identificação e o encerramento."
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

      let audioFinal = fs.readFileSync(caminhoSaida);
      audioFinal = await aplicarTratamentoRadioPacote(audioFinal);

      if (!audioFinal.length) {
        throw new Error("A vinheta " + (i + 1) + " ficou vazia.");
      }

      vinhetas.push({
        titulo: "Vinheta " + (i + 1),
        audioBase64: audioFinal.toString("base64")
      });
    }

    if (vinhetas.length !== 5) {
      throw new Error("Não foi possível concluir as cinco vinhetas.");
    }

    creditosReservados = 0;

    return res.json({
      vinhetas,
      creditosConsumidos: 2
    });

  } catch (erro) {
    console.error(
      "VINHETAS RADIO PACOTE - falha na operação:",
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
            "VINHETAS RADIO PACOTE - ATENÇÃO: devolução não confirmada.",
            { usuarioId, creditos: creditosReservados, saldoDevolucao }
          );
        }
      } catch (erroDevolucao) {
        console.error(
          "VINHETAS RADIO PACOTE - falha na devolução:",
          erroDevolucao
        );
      }
    }

    if (res.headersSent) return;

    const mensagem = erro?.message ||
      "Não foi possível personalizar o pacote.";

    const semCreditos = /cr[eÒ©]ditos insuficientes/i.test(mensagem);

    return res.status(semCreditos ? 402 : 500).json({
      erro: semCreditos
        ? "Você não possui dois créditos disponíveis para este pacote."
        : mensagem,
      creditosDevolvidos: devolucaoConfirmada ? 2 : 0,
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
          "VINHETAS RADIO PACOTE - falha ao limpar temporários:",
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
        "MIXAGEM - TRILHA DA FÁBRICA"
      );
      console.log(
        "================================="
      );

      if (!audioBase64) {
        return res.status(400).json({
          erro:
            "Áudio da voz não informado.",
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
            "Áudio da voz vazio ou inválido.",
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
          "Trilha não encontrada:",
          trilhaPath
        );

        return res.status(404).json({
          erro:
            `Trilha não encontrada: ${nomeTrilha}`,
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
          "Erro ao mixar os áudios.",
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
            "Áudio da voz não informado.",
        });
      }

      if (!trilhaBase64) {
        return res.status(400).json({
          erro:
            "A trilha enviada pelo cliente não foi encontrada.",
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
            "Áudio da voz vazio ou inválido.",
        });
      }

      if (!trilhaBuffer) {
        return res.status(400).json({
          erro:
            "Áudio da trilha vazio ou inválido.",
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
        "Mixagem da trilha do cliente concluída."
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
          "Não foi possível mixar a trilha enviada.",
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
            "Áudio WAV vazio ou inválido.",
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
                "FFmpeg conversão:",
                erro
              );

              if (!res.headersSent) {
                res.status(500).json({
                  erro:
                    erro ||
                    "Não foi possível converter o áudio para MP3.",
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
        "ERRO NA CONVERSÃO PARA MP3:",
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
      res.status(413).json({ erro: "Arquivo de áudio maior que 100 MB." });
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });

  req.on("end", () => {
    if (excedeuLimite || res.headersSent) return;
    const entrada = Buffer.concat(chunks);
    if (!entrada.length) {
      return res.status(400).json({ erro: "Nenhum áudio enviado." });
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
        if (!res.headersSent) res.status(500).json({ erro: "Não foi possível masterizar." });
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
    servidor: "Fábrica da Voz",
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
        "Fábrica da Voz",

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
// Comentário técnico.
// As rotas /api/* continuam sendo atendidas acima.
// =====================================================

const distPath = path.join(__dirname, "dist");

if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));

  app.get("/central-demonstrativos", (req, res) => {
    res.sendFile(path.join(distPath, "central-demonstrativos.html"));
  });

  // Comentário técnico.
  app.get(/^(?!\/api(?:\/|$)).*/, (req, res) => {
    const indexPath = path.join(distPath, "index.html");

    if (fs.existsSync(indexPath)) {
      res.sendFile(indexPath);
      return;
    }

    res.status(500).send(
      "Frontend não encontrado. Execute npm run build no deploy."
    );
  });
} else {
  console.warn(
    "AVISO: pasta dist não encontrada. O frontend não será exibido até o build do Vite ser executado."
  );

  app.get(/^(?!\/api(?:\/|$)).*/, (req, res) => {
    res.status(503).send(
      "Fábrica da Voz: frontend ainda não foi compilado. Execute npm run build."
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
        "        FÁBRICA DA VOZ"
      );
      console.log(
        "================================="
      );
      console.log(
        `Servidor: http://localhost:${PORT}`
      );
      console.log(
        "Geração de voz: ATIVADA"
      );
      console.log(
        "Segundos antes/depois: ATIVADOS"
      );
      console.log(
        "Fade final: 2 segundos"
      );
      console.log(
        "Trilha da fábrica: ATIVADA"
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
        erro: "Voz clonada não encontrada."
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
        erro: "Não foi possível excluir a voz na Cartesia. O cadastro foi preservado."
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
        erro: "A voz foi excluída na Cartesia, mas não foi possível remover o cadastro."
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
      erro: erro.message || "Usuário não autenticado."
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












