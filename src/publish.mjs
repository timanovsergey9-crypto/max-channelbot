import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HISTORY_PATH = path.join(HERE, "..", "data", "recent-titles.json");
const HISTORY_LIMIT = 20;
const CARD_PATH = "/tmp/max-card.png";

const required = ["MAX_BOT_TOKEN", "MAX_CHAT_ID", "GROQ_API_KEY"];
for (const key of required) {
  if (!process.env[key]) throw new Error("Missing GitHub secret: " + key);
}

// ---------- Дата и слот (Москва, UTC+3) ----------
const nowMsk = new Date(Date.now() + 3 * 60 * 60 * 1000);
const today = nowMsk.toISOString().slice(0, 10);
const weekday = nowMsk.getUTCDay(); // 0 = воскресенье
const monthIndex = nowMsk.getUTCMonth();
const monthsRu = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];
const seasonsRu = ["зима", "зима", "весна", "весна", "весна", "лето", "лето", "лето", "осень", "осень", "осень", "зима"];
const weekdaysRu = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
const currentMonth = monthsRu[monthIndex];
const currentSeason = seasonsRu[monthIndex];

const slot = process.env.POST_SLOT === "evening" ? "evening" : "morning";
const slotIndex = slot === "evening" ? 1 : 0;
const slotLabel = slot === "morning" ? "утренний пост" : "вечерний пост";
const dayNumber = Math.floor(Date.parse(today) / 86400000);

function isoWeekNumber(d) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
}

// ---------- Недельная сетка рубрик ----------
const GRID = {
  1: { morning: "Здоровье", evening: "Советы" },
  2: { morning: "Экономия", evening: "Дача и дом" },
  3: { morning: "Советы", evening: "Идеи" },
  4: { morning: "Здоровье", evening: "Экономия" },
  5: { morning: "Дача и дом", evening: "Идеи" },
  6: { morning: "Экономия", evening: "Дача и дом" },
  0: { morning: "Здоровье", evening: null }, // вечер воскресенья чередуется по номеру недели
};
function rubricForDay() {
  const row = GRID[weekday];
  if (weekday === 0 && slot === "evening") return isoWeekNumber(nowMsk) % 2 === 0 ? "Советы" : "Идеи";
  return row[slot];
}
const rubric = rubricForDay();

const HASHTAGS = { "Советы": "#советы", "Идеи": "#идеи", "Экономия": "#экономия", "Здоровье": "#здоровье", "Дача и дом": "#дачаидом" };
const hashtag = HASHTAGS[rubric];

const winter = currentSeason === "зима";
const BRIEFS = {
  "Советы": {
    base: "Один конкретный бытовой или житейский приём: 1 проблема → решение за 2 минуты, или разбор «3 ошибки, которые делают почти все». Без выдуманных пунктов меню техники.",
    winter: "Зимние бытовые боли: конденсат и наледь на окнах при −10° (прижим створок, зимний режим фурнитуры, шторы над батареей), смартфон быстро разряжается на морозе, солевые разводы от реагентов на обуви и скользкая подошва, чистка и уход без лишней химии.",
  },
  "Идеи": {
    base: "Простая полезная идея для дома, кухни, порядка, выходных или досуга; можно «3 нестандартных способа использовать обычную вещь» или простой рецепт из 3–4 ингредиентов.",
    winter: "«Меню из остатков» до и после праздников, чтобы не выбрасывать продукты; короткие ритуалы на 10–15 минут против зимней хандры, когда темнеет в 16:00; порядок в маленькой зимней прихожей (мокрая обувь, шапки, пуховики); идеи для выходных без бюджета.",
  },
  "Экономия": {
    base: "Бытовая экономия без финансовых и инвестиционных советов: дешёвые аналоги дорогих средств и продуктов, где незаметно утекают деньги в быту, расчёт цены за кг/литр, продление жизни вещам. Это временная альтернатива до партнёрских подборок.",
    winter: "Тихие «пожиратели» электричества зимой (обогреватель, тёплый пол, бойлер, режим ожидания); правило трёх списков перед предновогодними распродажами; ревизия подписок и автосписаний; дешёвые аналоги дорогих средств; цена за кг/литр; продление жизни вещам.",
  },
  "Здоровье": {
    base: "Только простые безопасные бытовые привычки: сон, вода, движение, осанка, режим. Строго без диагнозов, лекарств, лечения и выдуманных исследований.",
    winter: "Сухой воздух от батарей и влажность дома; сонливость в короткий световой день и яркий свет утром; защита кожи рук и лица на морозе и ветру (только бытовой уход); простые привычки для сна, спины и движения.",
  },
  "Дача и дом": {
    base: "Уборка, хранение, мелкий ремонт, уют, комнатные растения, сад и огород по сезону; сезонные шпаргалки «что сделать именно сейчас».",
    winter: "Снег на теплице и поликарбонате (как чистить, чтобы не сломать дуги); защита труб, насосов и воды на даче при зимних наездах; зимняя ревизия инструмента и проверка старых семян на всхожесть; уборка, хранение и мелкий ремонт в квартире.",
  },
};
const brief = BRIEFS[rubric].base + (winter ? " Сезонные углы на зиму: " + BRIEFS[rubric].winter : "");

// ---------- Ротация форматов, хуков и концовок ----------
const FORMATS = [
  "инструкция «1 проблема → решение»",
  "разбор частой ошибки: как делают обычно и как правильно",
  "короткий чек-лист на 3–5 пунктов",
  "сравнение или дешёвый аналог",
  "сезонная шпаргалка «что сделать именно сейчас»",
];
const HOOKS = [
  "привычная ошибка → быстрая замена: «Если [ситуация], не спешите [привычное действие] — чаще дело в [причина]»",
  "скрытая утечка денег или времени: на какой мелочи тихо уходят лишние деньги/время и как это закрыть за несколько минут",
  "короткий тест на себя: «Проверьте: если [узнаваемая ситуация], причина часто не в [очевидном], а в [неочевидном]»",
  "копеечная вещь против надоевшей проблемы: простой предмет, который уже есть дома",
  "«проще и без покупок»: как упростить привычную задачу, ничего не докупая",
  "разбор популярного бытового мифа: совет, который работает хуже, чем принято думать, и что лучше вместо него",
];
const CTAS = [
  "пересылка конкретному человеку: «Перешлите тому, кто вечно [ситуация из поста]»",
  "быстрый выбор реакцией: «Как у вас: [вариант А] — 👍, [вариант Б] — 🔥»",
  "запрос «народного апгрейда»: «Знаете способ ещё проще? Напишите свой проверенный приём»",
  "сохранение под конкретный момент: «Сохраните, чтобы открыть [перед походом в магазин / в день уборки / когда начнётся сезон]»",
  "честный фильтр: «Какой из пунктов реально попробуете, а какой кажется лишней вознёй?»",
];
const seq = dayNumber * 2 + slotIndex;
const format = FORMATS[seq % FORMATS.length];
const hook = HOOKS[(seq * 5 + 1) % HOOKS.length];
const cta = CTAS[(seq * 3 + 2) % CTAS.length];

// ---------- История ----------
function readHistory() {
  try {
    const data = JSON.parse(fs.readFileSync(HISTORY_PATH, "utf8"));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}
const history = readHistory();
const recentTitles = history.slice(-HISTORY_LIMIT).map((h) => (typeof h === "string" ? h : h?.title)).filter(Boolean);

// ---------- Очистка текста ----------
function sanitizeText(raw, { keepHashtag = false } = {}) {
  let s = String(raw || "")
    .replace(/\r\n/g, "\n")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .replace(/`+/g, "")
    .replace(/(^|\s)\*(\S[^*]*?)\*(?=\s|[.,!?;:]|$)/g, "$1$2")
    .replace(/(^|\s)_(\S[^_]*?)_(?=\s|[.,!?;:]|$)/g, "$1$2")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (keepHashtag) {
    // Убираем любые хэштеги, затем ставим хэштег рубрики последней строкой
    s = s.replace(/#[\p{L}\p{N}_]+/gu, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    s = s + "\n\n" + hashtag;
  }
  return s;
}

function parseJson(raw) {
  let s = String(raw || "").trim();
  s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  if (a >= 0 && b > a) s = s.slice(a, b + 1);
  return JSON.parse(s);
}

// ---------- Groq ----------
function buildPrompt() {
  const recent = recentTitles.length
    ? "Не повторяй эти недавние темы и заголовки:\n" + recentTitles.map((t) => "- " + t).join("\n")
    : "Недавних публикаций пока нет.";
  return "Ты — редактор русскоязычного канала «ПРОСТО ПОЛЕЗНО | Каждый день». Напиши " + slotLabel + " для рубрики «" + rubric + "».\n" +
    "Дата: " + today + " (" + weekdaysRu[weekday] + ", " + currentMonth + ", " + currentSeason + ").\n" +
    "Фокус рубрики: " + brief + "\n\n" +
    "Формат этого поста: " + format + ".\n" +
    "Тип захода (хук) для первой строки: " + hook + ".\n" +
    "Тип концовки: " + cta + ".\n\n" +
    recent + "\n\n" +
    "Голос автора: толковый знакомый практик, который делится проверенной мелочью. Спокойно, без менторства, восторгов и панибратства.\n" +
    "Структура post_text (700–1200 символов):\n" +
    "- Первая строка — конкретная узнаваемая бытовая ситуация или польза, без вводных «Сегодня поговорим».\n" +
    "- Одна конкретная идея на пост, с бытовыми деталями: минуты, градусы, граммы, рубли, конкретные вещи. В одном предложении поясни, почему это работает.\n" +
    "- Короткие абзацы по 2–3 строки, разная длина предложений.\n" +
    "- Последняя строка текста — живая концовка указанного типа. Затем отдельной строкой хэштег " + hashtag + ".\n" +
    "- Максимум 1–2 эмодзи.\n\n" +
    "Жёсткие запреты:\n" +
    "- Штампы и клише: «в современном мире», «каждый из нас», «не секрет, что», «давайте разберёмся», «стоит отметить», «важно помнить», «подведём итог», «в заключение», «лайфхак», «эффективный способ», «простой, но действенный», «попробуйте прямо сегодня», «а вы уже пользуетесь», «вы удивитесь», «99% людей не знают», «секрет прост», «сохраните, чтобы не потерять».\n" +
    "- Никакой Markdown-разметки: ни **, ни *, ни # в начале строк, ни обратных кавычек. Хэштег рубрики в конце — единственное исключение.\n" +
    "- Никаких подписей про бота или ИИ, никакой политики, войны, СВО, новостей.\n" +
    "- Никаких медицинских диагнозов, лекарств и лечения; никаких инвестиционных и финансовых рекомендаций.\n" +
    "- Не выдумывай статистику, проценты, исследования и законы.\n\n" +
    "Примеры хорошего тона (не копируй темы):\n" +
    "Пример 1: «Почему пачка по акции часто выходит дороже. Сравнивайте не цену на ценнике, а цену за килограмм: пачка 800 г за 120 ₽ — это 150 ₽ за кг, а килограммовая за 135 ₽ выходит дешевле, хотя выглядит дороже. Перед кассой достаточно глянуть на мелкую строчку с ценой за кг.»\n" +
    "Пример 2: «Если укроп в холодильнике желтеет через два дня, дело чаще в пакете. В закрытом пакете скапливается влага, и зелень преет. Заверните пучок в сухое бумажное полотенце и уберите в контейнер — так он держится заметно дольше. А как вы храните зелень?»\n\n" +
    "Карточка к посту: card_headline — короткий цепляющий заголовок 5–9 слов по сути поста; card_points — ровно 3 коротких практических тезиса из поста, каждый до 95 символов, без нумерации в начале.\n\n" +
    "Верни ТОЛЬКО валидный JSON без пояснений и без ограждений кода:\n" +
    '{"card_headline": "короткий цепляющий заголовок 5–9 слов", "card_points": ["тезис 1 до 95 символов", "тезис 2 до 95 символов", "тезис 3 до 95 символов"], "post_text": "готовый пост 700–1200 символов с хэштегом рубрики в конце"}';
}

let groqJsonMode = true;
async function callGroq() {
  const model = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
  const body = {
    model,
    messages: [{ role: "user", content: buildPrompt() }],
    temperature: 0.65,
    max_completion_tokens: 1800,
  };
  if (groqJsonMode) body.response_format = { type: "json_object" };
  if (model.startsWith("openai/gpt-oss")) body.reasoning_effort = "medium";
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + process.env.GROQ_API_KEY },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok && groqJsonMode && response.status === 400 && /json/i.test(JSON.stringify(data))) {
    console.warn("Groq JSON mode failed (" + (data.error?.code || response.status) + "), retrying without response_format...");
    groqJsonMode = false;
    return callGroq();
  }
  if (!response.ok) throw new Error("Groq API " + response.status + ": " + JSON.stringify(data).slice(0, 500));
  return data.choices?.[0]?.message?.content ?? "";
}

async function callGroqPlain() {
  return callGroq();
}

function normalize(obj) {
  const headline = sanitizeText(obj.card_headline).replace(/#[\p{L}\p{N}_]+/gu, "").replace(/\s+/g, " ").trim();
  const points = Array.isArray(obj.card_points)
    ? obj.card_points.map((p) => sanitizeText(p).replace(/^\s*(?:\d+[.)]|[—–-])\s*/, "").replace(/#[\p{L}\p{N}_]+/gu, "").replace(/\s+/g, " ").trim()).filter(Boolean)
    : [];
  const postText = sanitizeText(obj.post_text, { keepHashtag: true });
  if (!headline) throw new Error("JSON без card_headline");
  if (points.length !== 3) throw new Error("JSON: нужно ровно 3 card_points, получено " + points.length);
  if (postText.replace(hashtag, "").trim().length < 200) throw new Error("JSON: слишком короткий post_text");
  if (postText.length > 3900) throw new Error("Публикация слишком длинная для MAX");
  return { headline, points, postText };
}

async function generatePost() {
  let lastErr;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const raw = await callGroq();
      return normalize(parseJson(raw));
    } catch (e) {
      lastErr = e;
      console.warn("Groq attempt " + attempt + " failed: " + e.message);
    }
  }
  throw lastErr;
}

// ---------- MAX ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function uploadPngToMax(pngPath) {
  const uploadResponse = await fetch("https://platform-api.max.ru/uploads?type=image", {
    method: "POST",
    headers: { "Authorization": process.env.MAX_BOT_TOKEN },
  });
  const uploadData = await uploadResponse.json().catch(() => ({}));
  if (!uploadResponse.ok || !uploadData.url) {
    throw new Error("MAX upload init failed: " + uploadResponse.status + " " + JSON.stringify(uploadData).slice(0, 300));
  }
  const form = new FormData();
  form.append("data", new Blob([fs.readFileSync(pngPath)], { type: "image/png" }), "card.png");
  const fileResponse = await fetch(uploadData.url, { method: "POST", body: form });
  const fileData = await fileResponse.json().catch(() => ({}));
  const token = fileData.token || fileData.retval?.token || (fileData.photos && Object.values(fileData.photos)[0]?.token);
  if (!fileResponse.ok || !token) {
    throw new Error("MAX image upload failed: " + fileResponse.status + " " + JSON.stringify(fileData).slice(0, 300));
  }
  console.log("Image uploaded to MAX successfully.");
  return token;
}

async function postMessage(body) {
  const url = new URL("https://platform-api.max.ru/messages");
  url.searchParams.set("chat_id", process.env.MAX_CHAT_ID);
  const response = await fetch(url, {
    method: "POST",
    headers: { "Authorization": process.env.MAX_BOT_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

async function sendToMax(text, imageToken) {
  if (imageToken) {
    const body = { text, notify: true, attachments: [{ type: "image", payload: { token: imageToken } }] };
    for (let attempt = 0; attempt <= 2; attempt++) {
      const r = await postMessage(body);
      if (r.ok) {
        console.log("Publication successfully sent to MAX with card (" + slot + ", rubric: " + rubric + ").", r.data.message?.body?.mid || "");
        return;
      }
      const notReady = r.status === 400 && JSON.stringify(r.data).includes("attachment.not.ready");
      if (notReady && attempt < 2) {
        console.warn("MAX attachment not ready, retrying in 2 s (" + (attempt + 1) + "/2)...");
        await sleep(2000);
        continue;
      }
      console.warn("MAX rejected message with card: " + r.status + " " + JSON.stringify(r.data).slice(0, 300) + "; sending text only.");
      break;
    }
  }
  const r = await postMessage({ text, notify: true });
  if (!r.ok) throw new Error("MAX API " + r.status + ": " + JSON.stringify(r.data).slice(0, 500));
  console.log("Publication successfully sent to MAX as text only (" + slot + ", rubric: " + rubric + ").", r.data.message?.body?.mid || "");
}

function saveHistory(title) {
  const next = [...history, { date: today, slot, rubric, title }].slice(-HISTORY_LIMIT);
  fs.mkdirSync(path.dirname(HISTORY_PATH), { recursive: true });
  fs.writeFileSync(HISTORY_PATH, JSON.stringify(next, null, 2) + "\n");
  console.log("data/recent-titles.json updated (" + next.length + " entries).");
}

// ---------- Запуск ----------
console.log("Slot: " + slot + ", MSK date: " + today + " (" + weekdaysRu[weekday] + "), rubric: " + rubric + ", format: " + format);
const post = await generatePost();
console.log("Card headline: " + post.headline);
console.log("Card points:\n- " + post.points.join("\n- "));
console.log("Generated publication [" + rubric + "]:\n" + post.postText);

let imageToken = null;
try {
  const repoRoot = path.join(HERE, "..");
  if (!fs.existsSync(path.join(repoRoot, "node_modules", "@resvg", "resvg-js"))) {
    console.log("Installing card renderer dependencies (npm ci)...");
    execFileSync("npm", ["ci", "--no-audit", "--no-fund"], { cwd: repoRoot, stdio: "inherit" });
  }
  const { renderCard } = await import("./render-card.mjs");
  const r = renderCard({ rubric, headline: post.headline, points: post.points, outPath: CARD_PATH });
  console.log("Card PNG rendered cleanly: " + CARD_PATH + " (" + fs.statSync(CARD_PATH).size + " bytes, font " + r.fonts.family + ", overflow=" + r.info.overflow + ")");
  imageToken = await uploadPngToMax(CARD_PATH);
} catch (e) {
  console.warn("Card render/upload failed; sending text only:", e.message);
}

await sendToMax(post.postText, imageToken);
saveHistory(post.headline);
