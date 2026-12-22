const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
require("dotenv").config();

const { createClient } = require("@supabase/supabase-js");

const app = express();

app.use(
  cors({
    origin: [
      "http://localhost:5500",
      "http://127.0.0.1:5500",
      "https://muzrabot-edu-ai.vercel.app",
    ],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json());

const {
  PORT = 3000,
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  TELEGRAM_BOT_TOKEN,
} = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !TELEGRAM_BOT_TOKEN) {
  throw new Error("Backend .env sozlamalari to'liq emas!");
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

// Telegram Mini App initData tekshiruvi
function verifyTelegramData(initData) {
  const params = new URLSearchParams(initData);
  const receivedHash = params.get("hash");

  if (!receivedHash) return null;

  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = crypto
    .createHmac("sha256", "WebAppData")
    .update(TELEGRAM_BOT_TOKEN)
    .digest();

  const calculatedHash = crypto
    .createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  const a = Buffer.from(receivedHash, "hex");
  const b = Buffer.from(calculatedHash, "hex");

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  const authDate = Number(params.get("auth_date"));

  // Eski Telegram ma'lumotlarini qabul qilmaymiz
  if (!authDate || Date.now() / 1000 - authDate > 86400) {
    return null;
  }

  try {
    return JSON.parse(params.get("user"));
  } catch {
    return null;
  }
}

function telegramEmail(telegramId) {
  return `tg_${telegramId}@telegram.muzrabot.invalid`;
}

// Server ishlayotganini tekshirish
app.get("/health", (req, res) => {
  res.json({ status: "ok", project: "MUZRABOT EDU AI" });
});

// Sinflar ro'yxatini olish
app.get("/api/classes", async (req, res) => {
  const { data, error } = await supabase
    .from("school_classes")
    .select("id, name, grade")
    .order("grade")
    .order("name");

  if (error) {
    console.error("SUPABASE XATOSI:", error);

    return res.status(500).json({
      error: error.message,
      details: error.details,
      hint: error.hint,
    });
  }

  res.json({ classes: data });
});

// Telegram orqali ro'yxatdan o'tish
app.post("/api/register", async (req, res) => {
  try {
    const { initData, fullName, classId } = req.body;

    if (
      typeof initData !== "string" ||
      typeof fullName !== "string" ||
      typeof classId !== "string" ||
      fullName.trim().length < 3 ||
      fullName.trim().length > 100
    ) {
      return res.status(400).json({
        error: "Ma'lumotlar noto'g'ri yoki to'liq emas",
      });
    }

    // Telegram akkauntini haqiqiyligini tekshirish
    const telegramUser = verifyTelegramData(initData);

    if (!telegramUser || !telegramUser.id) {
      return res.status(401).json({
        error: "Telegram akkaunti tasdiqlanmadi",
      });
    }

    const telegramId = String(telegramUser.id);
    const email = telegramEmail(telegramId);

    // Tanlangan sinf mavjudligini tekshirish
    const { data: schoolClass, error: classError } = await supabase
      .from("school_classes")
      .select("id")
      .eq("id", classId)
      .maybeSingle();

    if (classError || !schoolClass) {
      return res.status(400).json({
        error: "Tanlangan sinf topilmadi",
      });
    }

    // Telegram akkaunti oldin ro'yxatdan o'tganmi?
    const { data: existingProfile, error: profileError } = await supabase
      .from("profiles")
      .select("id")
      .eq("telegram_id", telegramId)
      .maybeSingle();

    if (profileError) throw profileError;

    let userId = existingProfile?.id;

    // Yangi foydalanuvchi yaratish
    if (!userId) {
      const { data: created, error: createError } =
        await supabase.auth.admin.createUser({
          email,
          password: crypto.randomBytes(32).toString("hex"),
          email_confirm: true,
          user_metadata: {
            telegram_id: telegramId,
          },
        });

      if (createError) throw createError;

      userId = created.user.id;

      const { error: insertError } = await supabase.from("profiles").insert({
        id: userId,
        full_name: fullName.trim(),
        role: "student",
        telegram_id: telegramId,
        telegram_username: telegramUser.username || null,
        class_id: classId,
        registration_type: "open",
      });

      if (insertError) throw insertError;
    } else {
      // Mavjud foydalanuvchi qayta kirsa, sinf va ism yangilanadi
      const { error: updateError } = await supabase
        .from("profiles")
        .update({
          full_name: fullName.trim(),
          class_id: classId,
          telegram_username: telegramUser.username || null,
        })
        .eq("id", userId);

      if (updateError) throw updateError;
    }

    // Frontendga Supabase orqali xavfsiz kirish tokeni berish
    const { data: linkData, error: linkError } =
      await supabase.auth.admin.generateLink({
        type: "magiclink",
        email,
      });

    if (linkError) throw linkError;

    const tokenHash = linkData.properties?.hashed_token;

    if (!tokenHash) {
      throw new Error("Kirish tokeni yaratilmadi");
    }

    res.json({
      success: true,
      token_hash: tokenHash,
      message: "Ro'yxatdan o'tish muvaffaqiyatli!",
    });
  } catch (error) {
    console.error("Registration error:", error.message);

    res.status(500).json({
      error: "Ro'yxatdan o'tishda xatolik yuz berdi",
    });
  }
});

app.listen(PORT, () => {
  console.log(`MUZRABOT EDU AI backend: http://localhost:${PORT}`);
});
