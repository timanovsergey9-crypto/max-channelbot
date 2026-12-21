const required = ["MAX_BOT_TOKEN", "MAX_CHAT_ID", "GROQ_API_KEY"];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing GitHub secret: ${key}`);
}

const nowMsk = new Date(Date.now() + 3 * 60 * 60 * 1000);
const today = nowMsk.toISOString().slice(0, 10);
const monthIndex = nowMsk.getUTCMonth();
const monthsRu = [
  "январь", "февраль", "март", "апрель", "май", "июнь",
  "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"
];
const seasonsRu = [
  "зима", "зима", "весна", "весна", "весна", "лето",
  "лето", "лето", "осень", "осень", "осень", "зима"
];
const currentMonth = monthsRu[monthIndex];
const currentSeason = seasonsRu[monthIndex];

const slot = process.env.POST_SLOT === "evening" ? "evening" : "morning";
const slotLabel = slot === "morning" ? "утренний пост" : "вечерний пост";

// 5 основных тем канала «ПРОСТО ПОЛЕЗНО | Каждый день»
const topics = [
  [
    "Советы",
    "Один конкретный, проверенный бытовой или житейский приём, который сразу упрощает повседневную задачу."
  ],
  [
    "Идеи",
    "Простая и неочевидная идея для дома, кухни, порядка, полезных мелочей или организации повседневных дел."
  ],
  [
    "Экономия",
    "Практичный способ не переплачивать за продукты, коммуналку, бытовую химию или повседневные покупки: на что смотреть на ценнике, упаковке или в привычках."
  ],
  [
    "Здоровье",
    "Простая и безопасная повседневная привычка для бодрости, сна, спины, питания или самочувствия без медицинских назначений и диагнозов."
  ],
  [
    "Дача и дом",
    "Практичное решение для дома, уборки, хранения, мелкого ремонта, уюта или дачи/сада с учётом текущего сезона."
  ]
];

const dayNumber = Math.floor(Date.parse(today) / 86400000);
const topicIndex = (dayNumber * 2 + (slot === "evening" ? 1 : 0)) % topics.length;
const [rubric, description] = topics[topicIndex];

function sanitizeText(raw) {
  return String(raw || "")
    .replace(/\r\n/g, "\n")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function generatePost() {
  const prompt = `Ты — опытный автор русскоязычного канала «ПРОСТО ПОЛЕЗНО | Каждый день».
Напиши ${slotLabel} по теме «${rubric}».
Фокус темы: ${description}
Дата: ${today} (${currentMonth}, ${currentSeason}). Учитывай сезон, если это важно для темы.

Задача: написать живой, действительно полезный пост, который человек прочитает за 30 секунд и захочет сохранить или применить.

Жёсткие правила:
- Выбери ОДИН конкретный рабочий сюжет, а не общую подборку обо всём на свете.
- Никаких тем про настройки смартфонов, ИИ, нейросети, кибербезопасность, политику, новости, войну, финансы/инвестиции и лечение болезней.
- Пиши живым человеческим русским языком, короткими абзацами, как рассказывает толковый знакомый.
- Запрещены нейросетевые штампы и канцелярит: не используй фразы вроде «Что получаем:», «Попробуйте сегодня вечером и убедитесь», «В современном мире», «Не секрет, что», «А вы уже пользуетесь...?».
- Не используй Markdown-разметку: никаких звёздочек (** или *), решёток (#), подчёркиваний и обратных кавычек. Только чистый текст, абзацы и при необходимости простые пункты через «—» или цифры.
- Не выдумывай цифры, проценты, исследования, законы и медицинские факты.
- Не упоминай бота, ИИ, дату и название рубрики.
- Максимум 2–3 уместных эмодзи на весь пост.
- Длина: 600–1300 символов.

Верни только готовый текст поста без пояснений.`;

  const model = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
  const body = {
    model,
    messages: [{ role: "user", content: prompt }],
    temperature: 0.65,
    max_completion_tokens: 1400
  };
  if (model.startsWith("openai/gpt-oss")) body.reasoning_effort = "medium";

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
  const rawText = data.choices?.[0]?.message?.content?.trim();
  const text = sanitizeText(rawText);
  if (!text) throw new Error("Groq returned an empty publication");
  if (text.length > 3900) throw new Error("Publication is too long for MAX");
  return text;
}

async function sendToMax(text) {
  const url = new URL("https://platform-api.max.ru/messages");
  url.searchParams.set("chat_id", process.env.MAX_CHAT_ID);
  const body = { text, notify: true };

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
  console.log(`Publication successfully sent to MAX (${slot}, topic: ${rubric}).`, data.message?.body?.mid || "");
}

const post = await generatePost();
console.log(`Generated publication [${rubric}]:\n` + post);

await sendToMax(post);
