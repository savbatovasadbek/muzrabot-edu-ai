const API_URL = "https://muzrabot-edu-ai-backend.onrender.com";

// Supabase ma'lumotlari
const SUPABASE_URL = "https://cxfdffdlhtikaxpejgvk.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_hx_cvUZirdLAGk8HSAs8wQ_Zwmgkkyl";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

const telegram = window.Telegram.WebApp;

telegram.ready();
telegram.expand();

// HTML elementlari
const form = document.getElementById("registerForm");
const classSelect = document.getElementById("classId");
const message = document.getElementById("message");
const button = document.getElementById("registerButton");

const registrationSection = document.getElementById("registration-section");
const dashboardSection = document.getElementById("dashboard-section");

// Sinflar ro'yxati
let classes = [];
let currentStudentProfile = null;

// Sinflarni backenddan olish
async function loadClasses() {
  const response = await fetch(`${API_URL}/api/classes`);

  if (!response.ok) {
    throw new Error("Sinflarni olish imkoni bo'lmadi.");
  }

  const result = await response.json();
  classes = result.classes || [];

  classSelect.innerHTML = '<option value="">Sinfingizni tanlang</option>';

  classes.forEach((item) => {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = item.name;
    classSelect.appendChild(option);
  });
}

// Shaxsiy kabinetni ko'rsatish
function showDashboard(profile) {
  const studentClass = classes.find((item) => item.id === profile.class_id);

  document.getElementById("studentName").textContent =
    profile.full_name || "O‘quvchi";

  document.getElementById("studentClass").textContent = studentClass
    ? `Sinf: ${studentClass.name}`
    : "Sinf aniqlanmadi";

  document.getElementById("studentXP").textContent = "0";
  document.getElementById("studentLevel").textContent = "Boshlovchi";

  registrationSection.hidden = true;
  dashboardSection.hidden = false;
}

// Supabase bazasidan o'quvchi profilini olish
async function loadStudentProfile(userId) {
  const { data: profile, error } = await supabaseClient
    .from("profiles")
    .select("full_name, class_id, role")
    .eq("id", userId)
    .single();

  if (error) {
    throw new Error("O‘quvchi profilini olishda xatolik: " + error.message);
  }
  currentStudentProfile = profile;

  if (profile.role !== "student") {
    throw new Error("Bu kabinet faqat o‘quvchilar uchun.");
  }

  showDashboard(profile);
}

// Sahifa ochilganda
async function initializeApp() {
  try {
    await loadClasses();

    const { data, error } = await supabaseClient.auth.getSession();

    if (error) throw error;

    if (data.session) {
      await loadStudentProfile(data.session.user.id);
    }
  } catch (error) {
    console.error(error);
    message.textContent = error.message;
  }
}

// Ro'yxatdan o'tish
form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!telegram.initData) {
    message.textContent =
      "Ro‘yxatdan o‘tish uchun bot ichidagi Mini App'ni oching.";
    return;
  }

  const fullName = document.getElementById("fullName").value.trim();
  const classId = classSelect.value;

  if (!fullName || !classId) {
    message.textContent = "Barcha maydonlarni to‘ldiring.";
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
      throw new Error(result.error || "Ro‘yxatdan o‘tishda xatolik.");
    }

    const { data, error } = await supabaseClient.auth.verifyOtp({
      token_hash: result.token_hash,
      type: "magiclink",
    });

    if (error) throw error;

    if (!data.user) {
      throw new Error("O‘quvchi sessiyasi yaratilmadi.");
    }

    message.textContent = "Muvaffaqiyatli! Kabinet ochilmoqda...";

    await loadStudentProfile(data.user.id);
  } catch (error) {
    console.error(error);
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

// Dasturni ishga tushirish
initializeApp();

/* ===== FANLAR VA CHORAKLAR ===== */

const subjectSection = document.getElementById("subject-section");
const backToDashboard = document.getElementById("backToDashboard");
const selectedSubject = document.getElementById("selectedSubject");
const topicsContainer = document.getElementById("topics-container");

let currentSubject = null;
let currentQuarter = null;

// Fan tanlash
document.querySelectorAll(".subject-card").forEach((button) => {
  button.addEventListener("click", () => {
    currentSubject = button.dataset.subject;

    selectedSubject.textContent = currentSubject;
    topicsContainer.innerHTML = "";

    dashboardSection.hidden = true;
    subjectSection.hidden = false;
  });
});

// Kabinetga qaytish
backToDashboard.addEventListener("click", () => {
  subjectSection.hidden = true;
  dashboardSection.hidden = false;
});

// Chorak tanlash

/* ===== SUPABASE'DAN MAVZULARNI YUKLASH ===== */

/* ===== BACKEND ORQALI MAVZULARNI YUKLASH ===== */

async function loadTopics() {
  topicsContainer.replaceChildren();

  const loading = document.createElement("p");
  loading.textContent = "Mavzular yuklanmoqda...";
  topicsContainer.appendChild(loading);

  try {
    if (!currentStudentProfile?.class_id) {
      throw new Error("O‘quvchi sinfi aniqlanmadi.");
    }

    const params = new URLSearchParams({
      classId: currentStudentProfile.class_id,
      subjectName: currentSubject,
      quarter: String(currentQuarter),
    });

    const response = await fetch(`${API_URL}/api/topics?${params.toString()}`);

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Mavzularni yuklashda xatolik.");
    }

    const topics = result.topics || [];

    topicsContainer.replaceChildren();

    if (topics.length === 0) {
      const emptyMessage = document.createElement("div");
      emptyMessage.className = "dashboard-card";
      emptyMessage.textContent = "Bu chorak uchun hali mavzular kiritilmagan.";

      topicsContainer.appendChild(emptyMessage);
      return;
    }

    // Mavzularni ekranga chiqarish
    topics.forEach((topic, index) => {
      const card = document.createElement("div");
      card.className = "dashboard-card";
      card.dataset.topicId = topic.id;

      const title = document.createElement("h3");
      title.textContent = `${index + 1}. ${topic.title}`;

      card.appendChild(title);

      if (topic.description) {
        const description = document.createElement("p");
        description.textContent = topic.description;
        card.appendChild(description);
      }

      topicsContainer.appendChild(card);
    });

    console.log("Mavzular muvaffaqiyatli yuklandi:", result.total);
  } catch (error) {
    console.error(error);

    topicsContainer.replaceChildren();

    const errorMessage = document.createElement("div");
    errorMessage.className = "dashboard-card";
    errorMessage.textContent = error.message;

    topicsContainer.appendChild(errorMessage);
  }
}

// Chorak tanlash
document.querySelectorAll(".quarter-button").forEach((button) => {
  button.addEventListener("click", async () => {
    currentQuarter = Number(button.dataset.quarter);

    try {
      await loadTopics();
    } catch (error) {
      console.error(error);
      topicsContainer.textContent = error.message;
    }
  });
});

/* ===== DOIMIY QOR YOG'ISH EFFEKTI ===== */

function createSnowfall() {
  // Qorlar takroran yaratilishining oldini olish
  if (document.querySelector(".snowflake")) return;

  const snowSymbols = ["❄", "❅", "❆", "·"];

  const snowCount = window.innerWidth < 600 ? 22 : 35;

  for (let i = 0; i < snowCount; i++) {
    const snow = document.createElement("span");

    snow.className = "snowflake";
    snow.textContent =
      snowSymbols[Math.floor(Math.random() * snowSymbols.length)];

    snow.style.left = Math.random() * 100 + "vw";
    snow.style.fontSize = 10 + Math.random() * 15 + "px";
    snow.style.animationDuration = 9 + Math.random() * 12 + "s";
    snow.style.animationDelay = -Math.random() * 20 + "s";
    snow.style.opacity = (0.35 + Math.random() * 0.5).toString();

    document.body.appendChild(snow);
  }
}

createSnowfall();
