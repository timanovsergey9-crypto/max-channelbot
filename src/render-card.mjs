#!/usr/bin/env node
// Карточки-шпаргалки 4:5 (1080×1350) для MAX-канала «ПРОСТО ПОЛЕЗНО | Каждый день».
// SVG → PNG через @resvg/resvg-js, ширина текста меряется через fontkit по реальным глифам.
// Без внешних API. Шрифты ищутся в ./fonts, затем в системных путях (DejaVu / Liberation / PT Sans).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import * as fontkit from "fontkit";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const W = 1080;
export const H = 1350;

// ---------- Шрифты ----------
const FONT_CANDIDATES = {
  regular: [
    "fonts/PTSans-Regular.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    "/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf",
    "fonts/DejaVuSans.ttf",
  ],
  bold: [
    "fonts/PTSans-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf",
    "fonts/DejaVuSans-Bold.ttf",
  ],
};

function resolveFont(weight) {
  const envKey = weight === "bold" ? process.env.CARD_FONT_BOLD : process.env.CARD_FONT_REGULAR;
  const list = [envKey, ...FONT_CANDIDATES[weight]].filter(Boolean);
  for (const p of list) {
    const abs = path.isAbsolute(p) ? p : path.join(HERE, p);
    if (fs.existsSync(abs)) return abs;
  }
  throw new Error(
    "Не найден шрифт с кириллицей (" + weight + "). Положите TTF в fonts/ или установите fonts-dejavu-core / fonts-liberation."
  );
}

let FONTS = null;
function fonts() {
  if (FONTS) return FONTS;
  const regular = resolveFont("regular");
  const bold = resolveFont("bold");
  const fr = fontkit.openSync(regular);
  const fb = fontkit.openSync(bold);
  FONTS = {
    regular, bold,
    familyRegular: fr.familyName,
    familyBold: fb.familyName,
    fk: { regular: fr, bold: fb },
  };
  return FONTS;
}

function textWidth(str, weight, size) {
  const f = fonts().fk[weight];
  return (f.layout(str).advanceWidth / f.unitsPerEm) * size;
}

// Проверка, что все символы текста есть в шрифте (иначе будут «квадратики»).
function missingGlyphs(str, weight) {
  const f = fonts().fk[weight];
  return [...new Set([...str])].filter((ch) => ch !== "\n" && !f.hasGlyphForCodePoint(ch.codePointAt(0)));
}

// ---------- Палитры рубрик ----------
export const PALETTES = {
  "Советы": {
    bgTop: "#0B4A4F", bgBottom: "#07363B", glow: "#1E7A78",
    accent: "#E7B96A", badgeBg: "#F6E7C8", badgeFg: "#0B3F43",
    headline: "#FBF6EA", deco: "#FFFFFF",
    panel: "#FFFDF8", panelText: "#17383A", numBg: "#0F5A5C", numFg: "#FBF6EA",
    divider: "#E6DCC6", footer: "#EAF2EE",
  },
  "Идеи": {
    bgTop: "#3A3578", bgBottom: "#272356", glow: "#5A53A8",
    accent: "#F2C46D", badgeBg: "#E9E3FA", badgeFg: "#2E2A63",
    headline: "#F8F5FF", deco: "#FFFFFF",
    panel: "#FDFCFF", panelText: "#2A2750", numBg: "#4A4490", numFg: "#F8F5FF",
    divider: "#E1DBF0", footer: "#ECE8FA",
  },
  "Экономия": {
    bgTop: "#0E4A39", bgBottom: "#083326", glow: "#1F7A5C",
    accent: "#DDB65E", badgeBg: "#DDB65E", badgeFg: "#0A3326",
    headline: "#FBF8EF", deco: "#FFFFFF",
    panel: "#FFFDF7", panelText: "#17332A", numBg: "#0F523E", numFg: "#F6E3B0",
    divider: "#E8DFC8", footer: "#EAF3EC",
  },
  "Здоровье": {
    bgTop: "#3F6B57", bgBottom: "#2E5343", glow: "#5E8F77",
    accent: "#F0D9A6", badgeBg: "#E4F1E6", badgeFg: "#2A4E3D",
    headline: "#F7FBF6", deco: "#FFFFFF",
    panel: "#FCFEFB", panelText: "#243F33", numBg: "#4C7C64", numFg: "#F7FBF6",
    divider: "#DCE9DD", footer: "#EEF6EF",
  },
  "Дача и дом": {
    bgTop: "#9A4E36", bgBottom: "#753826", glow: "#C0704F",
    accent: "#F3D3A1", badgeBg: "#F6E4C9", badgeFg: "#6E3322",
    headline: "#FFF7EC", deco: "#FFFFFF",
    panel: "#FFFCF6", panelText: "#3E2A22", numBg: "#A3563C", numFg: "#FFF7EC",
    divider: "#EEDFCB", footer: "#FBEFE3",
  },
};

export function paletteFor(rubric) {
  const key = Object.keys(PALETTES).find((k) => k.toLowerCase() === String(rubric).trim().toLowerCase());
  if (!key) throw new Error("Неизвестная рубрика: " + rubric + ". Доступны: " + Object.keys(PALETTES).join(", "));
  return { key, ...PALETTES[key] };
}

// ---------- Перенос строк ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Неразрывные пробелы после коротких предлогов/союзов и перед тире, чтобы строка не начиналась с «—» или «и».
function glue(text) {
  return String(text)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(^|\s)([А-Яа-яЁёA-Za-z]{1,2}|при|При|для|Для|без|Без|над|под|про|Про|или|что|как|Как|так)\s+/g, "$1$2\u00A0")
    .replace(/(^|\s)([А-Яа-яЁёA-Za-z]{1,2}|при|При|для|Для|без|Без|над|под|про|Про|или|что|как|Как|так)\s+/g, "$1$2\u00A0")
    .replace(/\s+([—–-])\s+/g, "\u00A0$1 ");
}

function splitLongWord(word, weight, size, maxW) {
  const parts = [];
  let cur = "";
  for (const ch of word) {
    if (cur && textWidth(cur + ch, weight, size) > maxW) { parts.push(cur); cur = ch; }
    else cur += ch;
  }
  if (cur) parts.push(cur);
  return parts;
}

function greedyWrap(words, weight, size, maxW) {
  const lines = [];
  let cur = "";
  for (const w of words) {
    const cand = cur ? cur + " " + w : w;
    if (textWidth(cand, weight, size) <= maxW) { cur = cand; continue; }
    if (cur) lines.push(cur);
    if (textWidth(w, weight, size) > maxW) {
      const parts = splitLongWord(w, weight, size, maxW);
      lines.push(...parts.slice(0, -1));
      cur = parts[parts.length - 1];
    } else cur = w;
  }
  if (cur) lines.push(cur);
  return lines;
}

// Балансировка: при том же числе строк ищем минимально возможную ширину строки (ровные строки без «хвостов»).
function balancedWrap(text, weight, size, maxW) {
  const words = glue(text).split(" ");
  const greedy = greedyWrap(words, weight, size, maxW);
  if (greedy.length <= 1) return greedy;
  let lo = 0, hi = maxW;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (greedyWrap(words, weight, size, mid).length <= greedy.length) hi = mid; else lo = mid;
  }
  const balanced = greedyWrap(words, weight, size, hi);
  return balanced.length === greedy.length ? balanced : greedy;
}

function fitText(text, weight, maxW, { maxLines, sizes }) {
  for (const size of sizes) {
    const lines = balancedWrap(text, weight, size, maxW);
    const widest = Math.max(...lines.map((l) => textWidth(l, weight, size)));
    if (lines.length <= maxLines && widest <= maxW) return { size, lines };
  }
  const size = sizes[sizes.length - 1];
  return { size, lines: balancedWrap(text, weight, size, maxW), overflow: true };
}

// ---------- SVG-хелперы ----------
function tspans(lines, x, firstBaseline, lineHeight) {
  return lines.map((l, i) => '<tspan x="' + x + '" y="' + (firstBaseline + i * lineHeight).toFixed(1) + '">' + esc(l.replace(/\u00A0/g, " ")) + "</tspan>").join("");
}

function bookmarkIcon(x, y, s, color) {
  // Закладка высотой s, левый верхний угол (x, y)
  const w = s * 0.72;
  return '<path d="M' + x + ' ' + y + ' h' + w + ' v' + s + ' l' + (-w / 2) + ' ' + (-s * 0.28) + ' l' + (-w / 2) + ' ' + (s * 0.28) + ' z" fill="' + color + '"/>';
}

function sparkle(cx, cy, r, color, opacity = 1) {
  const k = r * 0.22;
  return '<path d="M' + cx + ' ' + (cy - r) + ' Q' + (cx + k) + ' ' + (cy - k) + ' ' + (cx + r) + ' ' + cy +
    ' Q' + (cx + k) + ' ' + (cy + k) + ' ' + cx + ' ' + (cy + r) +
    ' Q' + (cx - k) + ' ' + (cy + k) + ' ' + (cx - r) + ' ' + cy +
    ' Q' + (cx - k) + ' ' + (cy - k) + ' ' + cx + ' ' + (cy - r) + ' Z" fill="' + color + '" opacity="' + opacity + '"/>';
}

// ---------- Основная сборка ----------
export function buildSvg({ rubric, headline, points }) {
  if (!Array.isArray(points) || points.length !== 3) throw new Error("Нужно ровно 3 пункта");
  const P = paletteFor(rubric);
  const F = fonts();
  const all = [rubric, headline, ...points, "ПРОСТО ПОЛЕЗНО", "Каждый день", "123"].join(" ");
  const miss = [...missingGlyphs(all, "regular"), ...missingGlyphs(all, "bold")];
  if (miss.length) throw new Error("В шрифте нет глифов: " + miss.join(" "));

  const M = 80;                // боковой отступ контента
  const contentW = W - 2 * M;  // 920

  // Бейдж рубрики
  const badgeText = P.key.toUpperCase();
  const badgeSize = 34;
  const badgeW = textWidth(badgeText, "bold", badgeSize) + 64;
  const badgeH = 68;
  const badgeY = 84;

  // Заголовок
  const headTop = badgeY + badgeH + 56;
  const head = fitText(headline, "bold", contentW, { maxLines: 4, sizes: [84, 80, 76, 72, 68, 64, 60] });
  const headLH = head.size * 1.16;
  const headFirst = headTop + head.size * 0.8;
  const headBottom = headFirst + (head.lines.length - 1) * headLH + head.size * 0.25;

  // Футер
  const footerBaseline = H - 78;

  // Панель с пунктами
  const panelX = 56;
  const panelW = W - 2 * panelX;
  let panelBottom = footerBaseline - 96;
  let panelPadTop = 50;
  let panelPadBottom = 50;
  const innerX = panelX + 48;
  const innerRight = panelX + panelW - 48;
  let numR = 34;
  let textX = innerX + numR * 2 + 30;
  let textW = innerRight - textX;

  // Панель всегда начинается ниже заголовка и акцентной чёрточки.
  const panelTop = headBottom + 76;

  // Подбираем кегль пунктов, отступы и низ панели так, чтобы 3 пункта с промежутками
  // гарантированно помещались внутрь панели (актуально при заголовке в 4 строки).
  const MIN_GAP = 30;
  let pts, ptLH, blockH, contentH, gap;
  const attempts = [
    { sizes: [42, 40, 38, 36, 34], pad: 50, bottom: footerBaseline - 96, numR: 34 },
    { sizes: [40, 38, 36, 34, 32], pad: 42, bottom: footerBaseline - 84, numR: 32 },
    { sizes: [38, 36, 34, 32, 30], pad: 36, bottom: footerBaseline - 76, numR: 31 },
    { sizes: [36, 34, 32, 30, 28], pad: 32, bottom: footerBaseline - 70, numR: 30 },
    { sizes: [32, 30, 28, 26], pad: 28, bottom: footerBaseline - 66, numR: 28 },
  ];
  let chosen = null;
  for (const a of attempts) {
    numR = a.numR;
    textX = innerX + numR * 2 + 30;
    textW = innerRight - textX;
    pts = points.map((p) => fitText(p, "regular", textW, { maxLines: 3, sizes: a.sizes }));
    ptLH = pts.map((p) => p.size * 1.32);
    blockH = pts.map((p, i) => Math.max(p.lines.length * ptLH[i], numR * 2));
    contentH = blockH.reduce((x, y) => x + y, 0);
    panelPadTop = a.pad;
    panelPadBottom = a.pad;
    panelBottom = a.bottom;
    const avail = panelBottom - panelTop - panelPadTop - panelPadBottom;
    gap = (avail - contentH) / 2;
    chosen = a;
    if (gap >= MIN_GAP && !pts.some((p) => p.overflow)) break;
  }
  gap = Math.max(MIN_GAP * 0.6, gap);
  const panelH = panelBottom - panelTop;
  const fits = panelPadTop + contentH + 2 * gap + panelPadBottom <= panelH + 0.5;

  // Равномерно распределяем пункты по высоте панели
  const rows = [];
  let y = panelTop + Math.max(panelPadTop, (panelH - contentH - 2 * gap) / 2);
  pts.forEach((p, i) => {
    rows.push({ p, top: y, h: blockH[i], i });
    y += blockH[i] + gap;
  });

  const parts = [];
  parts.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">');
  parts.push('<defs>' +
    '<linearGradient id="bg" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="' + P.bgTop + '"/><stop offset="1" stop-color="' + P.bgBottom + '"/></linearGradient>' +
    '<radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="' + P.glow + '" stop-opacity="0.55"/><stop offset="1" stop-color="' + P.glow + '" stop-opacity="0"/></radialGradient>' +
    '<filter id="shadow" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="18" stdDeviation="24" flood-color="#000000" flood-opacity="0.22"/></filter>' +
    '</defs>');
  parts.push('<rect width="' + W + '" height="' + H + '" fill="url(#bg)"/>');
  // Декор: мягкое свечение и концентрические дуги в правом верхнем углу
  parts.push('<circle cx="1010" cy="120" r="520" fill="url(#glow)"/>');
  parts.push('<circle cx="1080" cy="0" r="300" fill="none" stroke="' + P.deco + '" stroke-opacity="0.10" stroke-width="2"/>');
  parts.push('<circle cx="1080" cy="0" r="380" fill="none" stroke="' + P.deco + '" stroke-opacity="0.07" stroke-width="2"/>');
  parts.push('<circle cx="1080" cy="0" r="220" fill="none" stroke="' + P.accent + '" stroke-opacity="0.28" stroke-width="2"/>');
  parts.push(sparkle(940, 150, 16, P.accent, 0.9));
  parts.push(sparkle(985, 205, 9, P.accent, 0.6));

  // Бейдж
  parts.push('<rect x="' + M + '" y="' + badgeY + '" width="' + badgeW.toFixed(1) + '" height="' + badgeH + '" rx="' + badgeH / 2 + '" fill="' + P.badgeBg + '"/>');
  parts.push('<text x="' + (M + badgeW / 2).toFixed(1) + '" y="' + (badgeY + badgeH / 2 + badgeSize * 0.36).toFixed(1) + '" text-anchor="middle" font-family="' + esc(F.familyBold) + '" font-weight="700" font-size="' + badgeSize + '" letter-spacing="4" fill="' + P.badgeFg + '">' + esc(badgeText) + '</text>');
  // Акцентная линия справа от бейджа
  const lineX1 = M + badgeW + 28;
  const lineX2 = 880;
  if (lineX2 - lineX1 > 60) {
    parts.push('<line x1="' + lineX1.toFixed(1) + '" y1="' + (badgeY + badgeH / 2) + '" x2="' + lineX2 + '" y2="' + (badgeY + badgeH / 2) + '" stroke="' + P.accent + '" stroke-opacity="0.55" stroke-width="3" stroke-linecap="round"/>');
  }

  // Заголовок
  parts.push('<text font-family="' + esc(F.familyBold) + '" font-weight="700" font-size="' + head.size + '" fill="' + P.headline + '">' + tspans(head.lines, M, headFirst, headLH) + '</text>');
  // Акцентная чёрточка под заголовком
  parts.push('<rect x="' + M + '" y="' + (headBottom + 26).toFixed(1) + '" width="96" height="8" rx="4" fill="' + P.accent + '"/>');

  // Панель
  parts.push('<rect x="' + panelX + '" y="' + panelTop.toFixed(1) + '" width="' + panelW + '" height="' + panelH.toFixed(1) + '" rx="44" fill="' + P.panel + '" filter="url(#shadow)"/>');

  rows.forEach(({ p, top, h, i }) => {
    const cy = top + h / 2;
    parts.push('<circle cx="' + (innerX + numR) + '" cy="' + cy.toFixed(1) + '" r="' + numR + '" fill="' + P.numBg + '"/>');
    parts.push('<text x="' + (innerX + numR) + '" y="' + (cy + 15).toFixed(1) + '" text-anchor="middle" font-family="' + esc(F.familyBold) + '" font-weight="700" font-size="40" fill="' + P.numFg + '">' + (i + 1) + '</text>');
    const textBlockH = p.lines.length * ptLH[i];
    const firstBaseline = cy - textBlockH / 2 + p.size * 0.8 + (ptLH[i] - p.size) * 0.15;
    parts.push('<text font-family="' + esc(F.familyRegular) + '" font-weight="400" font-size="' + p.size + '" fill="' + P.panelText + '">' + tspans(p.lines, textX, firstBaseline, ptLH[i]) + '</text>');
    if (i < rows.length - 1) {
      const dy = top + h + gap / 2;
      parts.push('<line x1="' + textX + '" y1="' + dy.toFixed(1) + '" x2="' + innerRight + '" y2="' + dy.toFixed(1) + '" stroke="' + P.divider + '" stroke-width="2"/>');
    }
  });

  // Футер
  const fSize = 32;
  const a = "ПРОСТО ПОЛЕЗНО", b = "Каждый день";
  const wa = textWidth(a, "bold", fSize) + 2 * ([...a].length - 1), wb = textWidth(b, "regular", fSize);
  const dotGap = 24, dotR = 4.5, iconW = 26, iconGap = 18;
  const total = iconW + iconGap + wa + dotGap + dotR * 2 + dotGap + wb;
  const fx = (W - total) / 2;
  parts.push(bookmarkIcon(fx, footerBaseline - fSize * 0.78, fSize * 1.0, P.accent));
  let tx = fx + iconW + iconGap;
  parts.push('<text x="' + tx.toFixed(1) + '" y="' + footerBaseline + '" font-family="' + esc(F.familyBold) + '" font-weight="700" font-size="' + fSize + '" letter-spacing="2" fill="' + P.footer + '">' + a + '</text>');
  tx += wa + dotGap;
  parts.push('<circle cx="' + (tx + dotR).toFixed(1) + '" cy="' + (footerBaseline - fSize * 0.32).toFixed(1) + '" r="' + dotR + '" fill="' + P.accent + '"/>');
  tx += dotR * 2 + dotGap;
  parts.push('<text x="' + tx.toFixed(1) + '" y="' + footerBaseline + '" font-family="' + esc(F.familyRegular) + '" font-weight="400" font-size="' + fSize + '" fill="' + P.footer + '" opacity="0.9">' + b + '</text>');

  parts.push("</svg>");
  return {
    svg: parts.join("\n"),
    info: {
      rubric: P.key,
      headlineSize: head.size, headlineLines: head.lines,
      points: pts.map((p) => ({ size: p.size, lines: p.lines })),
      overflow: !!head.overflow || pts.some((p) => p.overflow) || !fits,
      panelTop, panelBottom,
    },
  };
}

export function renderCard({ rubric, headline, points, outPath }) {
  const F = fonts();
  const { svg, info } = buildSvg({ rubric, headline, points });
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: W },
    font: {
      loadSystemFonts: false,
      fontFiles: [F.regular, F.bold],
      defaultFontFamily: F.familyRegular,
      sansSerifFamily: F.familyRegular,
    },
  });
  const png = resvg.render().asPng();
  if (outPath) {
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(outPath, png);
  }
  return { png, svg, info, fonts: { regular: F.regular, bold: F.bold, family: F.familyRegular } };
}

// CLI: node render-card.mjs input.json out.png   (input: { rubric, headline, points: [..] })
//      node render-card.mjs --samples           (две зимние карточки для предпросмотра)
const SAMPLES = [
  {
    out: "sample-ekonomiya.png", rubric: "Экономия",
    headline: "Тихие «пожиратели» света зимой: где утекает до 20% счёта",
    points: [
      "Обогреватель и тёплый пол «на минимуме» весь день жгут больше, чем прогрев по таймеру.",
      "Бойлер на 70 °C тратит лишний ток на подогрев — оптимально держать 55–60 °C.",
      "Выключайте сетевой фильтр у ТВ и приставок на ночь: режим ожидания копит сотни рублей за зиму.",
    ],
  },
  {
    out: "sample-sovety.png", rubric: "Советы",
    headline: "Окна «плачут» при −10°: три быстрые проверки за 5 минут",
    points: [
      "Проверьте прижим створки листом бумаги: если лист легко вытягивается, переведите цапфы в зимний режим.",
      "Плотные шторы до пола перекрывают тёплый воздух от батареи — стекло сразу остывает и потеет.",
      "Короткое сквозное проветривание на 5 минут убирает влагу лучше, чем приоткрытая на час форточка.",
    ],
  },
];

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  if (args[0] === "--samples") {
    for (const s of SAMPLES) {
      const r = renderCard({ ...s, outPath: path.join(HERE, s.out) });
      console.log(s.out, JSON.stringify({ fonts: r.fonts, ...r.info }));
    }
  } else if (args.length === 2) {
    const data = JSON.parse(fs.readFileSync(args[0], "utf8"));
    const r = renderCard({ ...data, outPath: args[1] });
    console.log(args[1], JSON.stringify(r.info));
  } else {
    console.error("Использование: node render-card.mjs <input.json> <out.png> | node render-card.mjs --samples");
    process.exit(2);
  }
}
