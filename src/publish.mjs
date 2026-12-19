const required = ["MAX_BOT_TOKEN", "MAX_CHAT_ID", "GROQ_API_KEY"];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing GitHub secret: ${key}`);
}

const today = new Date().toISOString().slice(0, 10);
const topics = [
  "простые способы экономить деньги без потери качества жизни",
  "полезные бытовые привычки, которые экономят время",
  "как поддерживать порядок дома без больших усилий",
  "цифровая безопасность и защита от мошенников",
  "практичные советы для повседневной жизни",
  "как разумно покупать продукты и не переплачивать",
  "неочевидные функции смартфона и полезные цифровые инструменты"
];
const dayNumber = Math.floor(Date.parse(today) / 86400000);
const topic = topics[dayNumber % topics.length];

async function generatePost() {
  const prompt = `Ты — редактор русскоязычного канала MAX «ПРОСТО ПОЛЕЗНО | Каждый день».
Подготовь одну оригинальную, проверяемую и действительно полезную публикацию на тему: ${topic}.
Дата: ${today}.
Требования:
- Пиши естественно, по-русски, без канцелярита и кликбейта.
- Дай конкретную пользу: 3–5 применимых советов или понятную инструкцию.
- Не выдумывай цифры, исследования, законы и медицинские факты.
- Не повторяй банальности; не давай опасных советов.
- Формат: короткий цепляющий заголовок, 2–3 коротких абзаца/список, финальная полезная мысль.
- До 1800 символов. 2–4 уместных эмодзи максимум.
- В конце добавь: «Сохрани, чтобы не потерять 👍»
Верни только готовый текст публикации, без пояснений и Markdown-заголовков.`;

  const model = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
  const body = {
    model,
    messages: [{ role: "user", content: prompt }],
    temperature: 0.8,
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

async function sendToMax(text) {
  const url = new URL("https://platform-api2.max.ru/messages");
  url.searchParams.set("chat_id", process.env.MAX_CHAT_ID);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": process.env.MAX_BOT_TOKEN,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ text, notify: true })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`MAX API ${response.status}: ${JSON.stringify(data).slice(0, 700)}`);
  }
  console.log("Publication successfully sent to MAX.", data.message?.body?.mid || "");
}

const post = await generatePost();
console.log("Generated publication:\n" + post);
await sendToMax(post);
