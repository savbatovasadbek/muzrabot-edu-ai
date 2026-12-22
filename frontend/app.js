const API_URL = "https://muzrabot-edu-ai-backend.onrender.com";

// Supabase Project URL va Publishable/anon kalitini kiriting
const SUPABASE_URL = "https://cxfdffdlhtikaxpejgvk.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_hx_cvUZirdLAGk8HSAs8wQ_Zwmgkkyl";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

const telegram = window.Telegram.WebApp;

telegram.ready();
telegram.expand();

const form = document.getElementById("registerForm");
const classSelect = document.getElementById("classId");
const message = document.getElementById("message");
const button = document.getElementById("registerButton");

// Sinflarni backenddan olish
async function loadClasses() {
  try {
    const response = await fetch(`${API_URL}/api/classes`);

    if (!response.ok) {
      throw new Error("Sinflarni olish imkoni bo'lmadi");
    }

    const result = await response.json();

    result.classes.forEach((item) => {
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = item.name;
      classSelect.appendChild(option);
    });
  } catch (error) {
    message.textContent = error.message;
  }
}

// Ro'yxatdan o'tish
form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!telegram.initData) {
    message.textContent =
      "Ro'yxatdan o'tish uchun bot ichidagi Mini App'ni oching.";
    return;
  }

  const fullName = document.getElementById("fullName").value.trim();
  const classId = classSelect.value;

  if (!fullName || !classId) {
    message.textContent = "Barcha maydonlarni to'ldiring.";
    return;
  }

  button.disabled = true;
  message.textContent = "Ma'lumotlar tekshirilmoqda...";

  try {
    const response = await fetch(`${API_URL}/api/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        initData: telegram.initData,
        fullName,
        classId,
      }),
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Ro'yxatdan o'tishda xatolik");
    }

    // Supabase sessiyasini ochish
    const { data, error } = await supabaseClient.auth.verifyOtp({
      token_hash: result.token_hash,
      type: "magiclink",
    });

    if (error) throw error;

    message.textContent = "Muvaffaqiyatli ro'yxatdan o'tdingiz!";

    // Keyingi bosqichda asosiy kabinetga o'tkazamiz
    console.log("O'quvchi sessiyasi yaratildi:", data.user?.id);
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

loadClasses();
