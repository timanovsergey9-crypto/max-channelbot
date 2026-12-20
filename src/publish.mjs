const required = ["MAX_BOT_TOKEN", "MAX_CHAT_ID", "GROQ_API_KEY"];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing GitHub secret: ${key}`);
}

const today = new Date().toISOString().slice(0, 10);
const slot = process.env.POST_SLOT === "evening" ? "evening" : "morning";
const slotLabel = slot === "morning" ? "утренний выпуск" : "вечерний выпуск";

// Рубрики чередуются, чтобы лента не превращалась в набор одинаковых советов.
const topics = [
  ["Деньги без лишних трат", "Практичные способы экономить, сравнивать цены и избегать ненужных покупок."],
  ["Смартфон умеет больше", "Неочевидные функции Android и iPhone, настройки и цифровые инструменты."],
  ["Дом без лишних хлопот", "Проверенные бытовые решения, уборка, хранение и организация пространства."],
  ["Цифровая безопасность", "Защита аккаунтов, распознавание мошенничества и безопасное поведение в сети."],
  ["Еда с умом", "Планирование покупок, хранение продуктов и простые идеи для кухни."],
  ["Полезная привычка", "Небольшие действия, которые помогают экономить время и силы."],
  ["Разобраться за минуту", "Понятное объяснение технологии, явления или привычной вещи."],
  ["Искусственный интеллект", "Практические способы использовать ИИ в работе и повседневной жизни."],
  ["Покупаем разумно", "На что смотреть перед покупкой и как не переплачивать за ненужные функции."],
  ["Маленькая инструкция", "Пошаговое решение одной распространённой повседневной проблемы."],
  ["Миф или правда?", "Разбор популярного бытового или цифрового заблуждения без сенсаций."],
  ["Экономим время", "Полезные настройки, короткие алгоритмы и способы упростить рутину."]
];

const imageSearchTerms = [
  "saving money household budget",
  "smartphone settings mobile phone",
  "home organization household",
  "cybersecurity computer security",
  "healthy food kitchen ingredients",
  "daily habits notebook",
  "science everyday objects",
  "artificial intelligence technology",
  "shopping consumer products",
  "DIY instruction tools",
  "myth fact question mark",
  "time management planning"
];
const dayNumber = Math.floor(Date.parse(today) / 86400000);
const topicIndex = (dayNumber * 2 + (slot === "evening" ? 1 : 0)) % topics.length;
const [rubric, description] = topics[topicIndex];

async function generatePost() {
  const prompt = `Ты — сильный редактор полезного русскоязычного медиа «ПРОСТО ПОЛЕЗНО».
Подготовь ${slotLabel} на тему рубрики «${rubric}».
Направление: ${description}
Дата: ${today}.

Задача: сделать публикацию, которую человек захочет дочитать, сохранить или переслать.
Правила:
- Выбери один конкретный полезный сюжет внутри рубрики, не пиши общий обзор.
- Начни с живого заголовка, который обещает понятную пользу, но не использует кликбейт.
- Дай конкретные действия, пример или короткую инструкцию; избегай пустых общих советов.
- Пиши естественно, короткими абзацами, простым русским языком.
- Не выдумывай цифры, исследования, законы, цены, функции приложений и медицинские факты.
- Если факт может быстро устареть или требует проверки, не утверждай его без уверенности.
- Не повторяй формулировки и очевидные советы.
- Заверши одной короткой мыслью и ненавязчивым вопросом читателю.
- 2–4 уместных эмодзи максимум. До 1800 символов.
Верни только готовый текст публикации. Не добавляй дату, название рубрики, пояснения редактора или Markdown-заголовки.`;

  const model = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
  const body = {
    model,
    messages: [{ role: "user", content: prompt }],
    temperature: 0.75,
    max_completion_tokens: 1200
  };
  if (model.startsWith("openai/gpt-oss")) body.reasoning_effort = "low";

  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${process.env.GROQ_API_KEY}`
    },
    body: JSON.stringify(body)
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(`Groq API ${response.status}: ${JSON.stringify(data).slice(0, 700)}`);
  }
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("Groq returned an empty publication");
  if (text.length > 3900) throw new Error("Publication is too long for MAX");
  return text;
}

async function findCommonsImage() {
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: imageSearchTerms[topicIndex],
    gsrnamespace: "6",
    gsrlimit: "12",
    prop: "imageinfo",
    iiprop: "url|extmetadata",
    iiurlwidth: "1280",
    format: "json",
    origin: "*"
  });
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, {
    headers: { "User-Agent": "ProstoPoleznoMAXBot/1.0 (automated educational channel)" }
  });
  if (!response.ok) throw new Error(`Wikimedia Commons API ${response.status}`);
  const data = await response.json();
  const pages = Object.values(data.query?.pages || {});
  const allowed = pages.find(page => {
    const info = page.imageinfo?.[0];
    const meta = info?.extmetadata || {};
    const license = meta.LicenseShortName?.value || "";
    return info?.thumburl && /CC0|Public domain|CC BY(?:-SA)?/i.test(license);
  });
  if (!allowed) return null;

  const info = allowed.imageinfo[0];
  const meta = info.extmetadata || {};
  const clean = value => String(value || "").replace(/<[^>]*>/g, " ").replace(/\x26amp;/g, "&").replace(/&#0*39;/g, "'").replace(/\x26quot;/g, '"').replace(/\s+/g, " ").trim();
  const author = clean(meta.Artist?.value) || "автор не указан";
  const license = clean(meta.LicenseShortName?.value) || "свободная лицензия";
  const filePage = info.descriptionurl || info.url;
  return { url: info.thumburl, credit: `Фото: ${author}, Wikimedia Commons — ${license}. ${filePage}` };
}

async function uploadImageToMax(imageUrl) {
  const imageResponse = await fetch(imageUrl);
  if (!imageResponse.ok) throw new Error(`Image download failed: ${imageResponse.status}`);
  const imageBlob = await imageResponse.blob();

  const uploadResponse = await fetch("https://platform-api.max.ru/uploads?type=image", {
    method: "POST",
    headers: { "Authorization": process.env.MAX_BOT_TOKEN }
  });
  const uploadData = await uploadResponse.json().catch(() => ({}));
  if (!uploadResponse.ok || !uploadData.url) {
    throw new Error(`MAX upload init failed: ${uploadResponse.status} ${JSON.stringify(uploadData)}`);
  }

  const form = new FormData();
  form.append("data", imageBlob, "publication-image.jpg");
  const fileResponse = await fetch(uploadData.url, { method: "POST", body: form });
  const fileData = await fileResponse.json().catch(() => ({}));
  const token = fileData.token || fileData.retval?.token;
  if (!fileResponse.ok || !token) {
    throw new Error(`MAX image upload failed: ${fileResponse.status} ${JSON.stringify(fileData)}`);
  }
  return token;
}

async function sendToMax(text, image) {
  const url = new URL("https://platform-api.max.ru/messages");
  url.searchParams.set("chat_id", process.env.MAX_CHAT_ID);
  const body = { text, notify: true };
  if (image) {
    try {
      const token = await uploadImageToMax(image.url);
      body.attachments = [{ type: "image", payload: { token } }];
      body.text += `\n\n📷 ${image.credit}`;
      console.log("Image uploaded to MAX successfully.");
    } catch (error) {
      console.warn("MAX image upload failed; sending text only:", error.message);
    }
  }
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": process.env.MAX_BOT_TOKEN,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`MAX API ${response.status}: ${JSON.stringify(data).slice(0, 700)}`);
  }
  console.log(`Publication successfully sent to MAX (${slot}).`, data.message?.body?.mid || "");
}

const post = await generatePost();
console.log("Generated publication:\n" + post);

let image = null;
try {
  image = await findCommonsImage();
  if (image) console.log("Found a reusable Wikimedia Commons image.");
  else console.log("No suitable openly licensed image found; sending text only.");
} catch (error) {
  console.warn("Image search failed; sending text only:", error.message);
}

await sendToMax(post, image);
