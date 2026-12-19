"use strict";

// Логика «Сырного атласа»: сетка, фильтры, биография, избранное,
// рейтинг, похожие сыры, сырная тарелка, сравнение, викторина, тема.

// --- вспомогательные данные --------------------------------------------

const TYPE_LABELS = {
  fresh: "Свежий",
  soft: "Мягкий",
  "semi-hard": "Полутвёрдый",
  hard: "Твёрдый",
  blue: "Голубой",
  brined: "Рассольный"
};

// Редкие сыры, у которых тип не выводится из чипов.
const TYPE_OVERRIDES = {
  "brie-de-meaux": "soft",
  "mature-cheddar": "hard",
  "vacherin": "soft",
  "sainte-maure": "soft",
  "crottin-de-chavignol": "soft",
  "string-cheese": "fresh",
  "chechil": "brined",
  "lorshi": "brined"
};

const MILK_LABELS = {
  cow: "Коровье",
  sheep: "Овечье",
  goat: "Козье",
  buffalo: "Буйволиное",
  mix: "Смесь"
};

const COUNTRY_NAMES = [
  "Италия", "Франция", "Швейцария", "Англия", "Уэльс", "Ирландия",
  "Нидерланды", "Германия", "Испания", "Греция", "Дания", "Швеция",
  "Норвегия", "США", "Мексика", "Турция", "Болгария", "Кипр", "Чехия",
  "Словакия", "Польша", "Украина", "Румыния", "Россия", "Армения", "Грузия"
];

// --- состояние --------------------------------------------------------

const STORAGE_FAVS = "cheese-favs";
const STORAGE_THEME = "cheese-theme";
const STORAGE_MY_RATINGS = "cheese-my-ratings";
const STORAGE_VOTER = "cheese-voter-id";

// Анонимный идентификатор посетителя: по нему сервер запрещает голосовать
// дважды и менять чужую оценку. Никаких личных данных не собирается.
function getVoterId() {
  let id = null;
  try {
    id = localStorage.getItem(STORAGE_VOTER);
    if (!id) {
      id = (crypto.randomUUID && crypto.randomUUID()) ||
        "v-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
      localStorage.setItem(STORAGE_VOTER, id);
    }
  } catch (error) {
    id = id || "v-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  }
  return id;
}

const voterId = getVoterId();

// Работает ли сервер: на file:// или статическом хостинге API нет.
const API_AVAILABLE = /^https?:$/.test(location.protocol);

// Общие оценки с сервера: { id: { sum, count, average } }.
let serverRatings = {};
// Мои оценки (для подсветки звёзд): { id: stars }.
let myRatings = loadJson(STORAGE_MY_RATINGS, {});

const filters = { query: "", country: null, milk: null, type: null, favsOnly: false };
let favorites = new Set(loadJson(STORAGE_FAVS, []));
let activeId = null;
let quizCheese = null;
let quizAnswered = false;
let lastQuizId = null;
let toastTimer = null;

// --- элементы ---------------------------------------------------------

const board = document.getElementById("cheese-grid");
const searchInput = document.getElementById("search");
const emptyMessage = document.getElementById("empty-message");
const cheeseCount = document.getElementById("cheese-count");
const chipsCountry = document.getElementById("chips-country");
const chipsMilk = document.getElementById("chips-milk");
const chipsType = document.getElementById("chips-type");
const filtersReset = document.getElementById("filters-reset");
const favoritesToggle = document.getElementById("favorites-toggle");
const favCount = document.getElementById("fav-count");
const themeToggle = document.getElementById("theme-toggle");
const cheeseOfDay = document.getElementById("cheese-of-day");

const detailSection = document.getElementById("detail");
const detailArt = document.getElementById("detail-art");
const detailOrigin = document.getElementById("detail-origin");
const detailName = document.getElementById("detail-name");
const detailTaste = document.getElementById("detail-taste");
const detailChips = document.getElementById("detail-chips");
const detailStory = document.getElementById("detail-story");
const detailFacts = document.getElementById("detail-facts");
const detailPairs = document.getElementById("detail-pairs");
const detailRating = document.getElementById("detail-rating");
const detailSimilar = document.getElementById("detail-similar");
const detailFav = document.getElementById("detail-fav");
const detailShare = document.getElementById("detail-share");
const detailPrint = document.getElementById("detail-print");
const detailClose = document.getElementById("detail-close");

const plateResult = document.getElementById("plate-result");
const compareA = document.getElementById("compare-a");
const compareB = document.getElementById("compare-b");
const compareBtn = document.getElementById("compare-btn");
const compareResult = document.getElementById("compare-result");

const quizCard = document.getElementById("quiz-card");
const quizOptions = document.getElementById("quiz-options");
const quizFeedback = document.getElementById("quiz-feedback");
const quizNext = document.getElementById("quiz-next");

const toast = document.getElementById("toast");

// --- хранилище --------------------------------------------------------

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (error) {
    return fallback;
  }
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    // localStorage может быть недоступен (приватный режим) - просто продолжаем.
  }
}

// --- классификация ----------------------------------------------------

function cheeseType(cheese) {
  if (TYPE_OVERRIDES[cheese.id]) return TYPE_OVERRIDES[cheese.id];
  const chips = cheese.chips;
  if (chips.includes("Голубой")) return "blue";
  if (chips.includes("Рассольный")) return "brined";
  if (chips.includes("Свежий") || chips.includes("Свежий сыр")) return "fresh";
  if (chips.includes("Кристаллики")) return "hard";
  if (chips.some((chip) => chip.startsWith("Мягкий") || chip === "Полумягкий" || chip.startsWith("Полумягкий") || chip === "С мытой коркой")) return "soft";
  if (chips.some((chip) => chip.startsWith("Твёрдый") || chip === "Очень твёрдый")) return "hard";
  if (chips.includes("Полутвёрдый")) return "semi-hard";
  return "semi-hard";
}

function cheeseMilk(cheese) {
  const text = cheese.milk.toLowerCase();
  if (/буйвол/.test(text)) return "buffalo";
  const kinds = [];
  if (/коров/.test(text)) kinds.push("cow");
  if (/овец|овеч/.test(text)) kinds.push("sheep");
  if (/коз/.test(text)) kinds.push("goat");
  if (kinds.length > 1) return "mix";
  return kinds[0] || "cow";
}

function cheeseCountries(cheese) {
  const found = COUNTRY_NAMES.filter((country) => cheese.origin.includes(country));
  return found.length ? found : ["Другие"];
}

// --- рисунок сыра в разрезе -------------------------------------------

// Детерминированный псевдослучайный генератор: узор сыра всегда одинаковый,
// но уникальный для каждого сыра - одинаковых картинок не бывает.
function seededRandom(seedText) {
  let seed = 0;
  for (let i = 0; i < seedText.length; i += 1) {
    seed = (seed * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  return function random() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (v) => Math.round(amount >= 0 ? v + (255 - v) * amount : v * (1 + amount));
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return "#" + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

// Вид разреза: что видно на срезе сыра.
function cutStyle(cheese) {
  const type = cheeseType(cheese);
  const chips = cheese.chips;
  if (type === "blue") return "veins";
  if (type === "brined") return "brine";
  if (type === "fresh") return "fresh";
  if (chips.some((chip) => chip.includes("Копчёный"))) return "smoked";
  if (chips.some((chip) => chip.startsWith("Мягкий") || chip.includes("Мягкий") || chip === "С мытой коркой")) return "cream";
  if (chips.includes("С дырами")) return "eyes";
  if (chips.includes("С прослойкой")) return "layers";
  if (chips.some((chip) => chip.startsWith("Кристаллики") || chip.startsWith("Твёрдый") || chip === "Очень твёрдый")) return "hard";
  if (type === "semi-hard" && chips.some((chip) => chip.includes("Тянущийся") || chip.includes("Плавится"))) return "string";
  if (cheese.id === "mascarpone" || cheese.id === "ricotta") return "fresh";
  return type === "soft" ? "cream" : "plain";
}

let artSeq = 0;

function cheeseArt(cheese, size) {
  const uid = "a" + (++artSeq);
  const rand = seededRandom(cheese.id);
  const c = cheese.color;
  const r = cheese.rind;
  const rDark = shade(r, -0.3);
  const style = cutStyle(cheese);
  const accent = cheese.accent || (style === "veins" ? "#3e5f86" : rDark);

  // Основа разреза: внешний слой (корка) и внутренний слой (мякоть).
  const rindBand = 5;
  const defs =
    "<defs>" +
    '<radialGradient id="' + uid + '-flesh" cx="0.4" cy="0.32" r="0.9">' +
    '<stop offset="0" stop-color="' + shade(c, 0.5) + '"/>' +
    '<stop offset="0.6" stop-color="' + c + '"/>' +
    '<stop offset="1" stop-color="' + shade(c, -0.12) + '"/></radialGradient>' +
    '<linearGradient id="' + uid + '-rind" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="' + shade(r, 0.25) + '"/>' +
    '<stop offset="1" stop-color="' + rDark + '"/></linearGradient>' +
    "</defs>";

  // Узор внутри среза - зависит от вида разреза и от сыра.
  let pattern = "";
  const cx = 50;
  const cy = 52;
  const rx = 26;
  const ry = 16;
  const inCut = (x, y, k) => {
    const dx = (x - cx) / (rx * k);
    const dy = (y - cy) / (ry * k);
    return dx * dx + dy * dy < 1;
  };
  if (style === "eyes") {
    for (let i = 0; i < 5; i += 1) {
      const x = cx + (rand() - 0.5) * 2 * rx * 0.7;
      const y = cy + (rand() - 0.5) * 2 * ry * 0.7;
      if (!inCut(x, y, 0.8)) continue;
      const rad = 2 + rand() * 4;
      pattern += '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="' + rad.toFixed(1) +
        '" ry="' + (rad * 0.8).toFixed(1) + '" fill="' + shade(c, -0.18) + '" opacity="0.75"/>' +
        '<ellipse cx="' + (x + 0.6).toFixed(1) + '" cy="' + (y - 0.8).toFixed(1) + '" rx="' + (rad * 0.6).toFixed(1) +
        '" ry="' + (rad * 0.45).toFixed(1) + '" fill="#fff" opacity="0.4"/>';
    }
  } else if (style === "veins") {
    for (let i = 0; i < 4; i += 1) {
      let x = cx + (rand() - 0.5) * 2 * rx * 0.6;
      let y = cy + (rand() - 0.5) * 2 * ry * 0.6;
      let path = "M" + x.toFixed(1) + " " + y.toFixed(1);
      for (let j = 0; j < 3; j += 1) {
        x += (rand() - 0.5) * 14;
        y += (rand() - 0.5) * 10;
        path += " L" + x.toFixed(1) + " " + y.toFixed(1);
      }
      pattern += '<path d="' + path + '" fill="none" stroke="' + accent + '" stroke-width="1.6" stroke-linecap="round" opacity="0.85"/>';
    }
    for (let i = 0; i < 6; i += 1) {
      const x = cx + (rand() - 0.5) * 2 * rx * 0.7;
      const y = cy + (rand() - 0.5) * 2 * ry * 0.7;
      pattern += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (0.8 + rand()).toFixed(1) + '" fill="' + accent + '" opacity="0.7"/>';
    }
  } else if (style === "cream") {
    const coreX = 17 - rand() * 3;
    const coreY = 10 - rand() * 2;
    pattern += '<ellipse cx="50" cy="52" rx="' + coreX.toFixed(1) + '" ry="' + coreY.toFixed(1) + '" fill="' + shade(c, -0.12) + '" opacity="0.35"/>' +
      '<ellipse cx="50" cy="52" rx="' + (coreX * 0.7).toFixed(1) + '" ry="' + (coreY * 0.65).toFixed(1) + '" fill="' + shade(c, 0.3) + '" opacity="0.5"/>';
  } else if (style === "brine") {
    for (let i = 0; i < 7; i += 1) {
      const x = cx + (rand() - 0.5) * 2 * rx * 0.7;
      const y = cy + (rand() - 0.5) * 2 * ry * 0.7;
      pattern += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (1 + rand() * 1.6).toFixed(1) + '" fill="#fff" opacity="0.55"/>';
    }
  } else if (style === "fresh") {
    pattern += '<path d="M38 54 q6 -8 14 -3 q7 5 14 -2" fill="none" stroke="' + rDark + '" stroke-width="1.2" opacity="0.45" stroke-linecap="round"/>' +
      '<path d="M40 60 q8 5 16 0" fill="none" stroke="' + rDark + '" stroke-width="1" opacity="0.35" stroke-linecap="round"/>';
    for (let i = 0; i < 3; i += 1) {
      const x = cx + (rand() - 0.5) * 2 * rx * 0.55;
      const y = cy + (rand() - 0.5) * 2 * ry * 0.55;
      pattern += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (0.8 + rand() * 0.8).toFixed(1) + '" fill="#fff" opacity="0.6"/>';
    }
  } else if (style === "smoked") {
    pattern += '<path d="M30 58 q20 8 40 0 M30 48 q20 8 40 0" fill="none" stroke="' + rDark + '" stroke-width="1.3" opacity="0.5"/>';
  } else if (style === "layers") {
    pattern += '<path d="M27 52 q23 -6 46 0" fill="none" stroke="' + rDark + '" stroke-width="2.2" opacity="0.7"/>' +
      '<path d="M29 56 q21 -4 42 0" fill="none" stroke="' + rDark + '" stroke-width="1" opacity="0.4"/>';
  } else if (style === "wood") {
    pattern += '<path d="M32 58 q18 -10 36 0 M36 48 q14 -7 28 0" fill="none" stroke="' + rDark + '" stroke-width="1" opacity="0.45"/>';
  } else if (style === "hard") {
    for (let i = 0; i < 6; i += 1) {
      const x = cx + (rand() - 0.5) * 2 * rx * 0.7;
      const y = cy + (rand() - 0.5) * 2 * ry * 0.7;
      pattern += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="0.7" fill="#fff" opacity="0.7"/>';
    }
    pattern += '<path d="M34 56 q16 5 32 0" fill="none" stroke="' + rDark + '" stroke-width="0.8" opacity="0.3"/>';
  } else {
    for (let i = 0; i < 4; i += 1) {
      const x = cx + (rand() - 0.5) * 2 * rx * 0.6;
      const y = cy + (rand() - 0.5) * 2 * ry * 0.6;
      pattern += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (0.9 + rand()).toFixed(1) + '" fill="' + rDark + '" opacity="0.45"/>';
    }
  }

  // Форма среза зависит от исходной формы сыра.
  let cut;
  switch (cheese.shape) {
    case "block":
    case "stick":
      cut =
        '<rect x="20" y="30" width="60" height="50" rx="8" fill="url(#' + uid + '-rind)"/>' +
        '<rect x="' + (20 + rindBand) + '" y="' + (30 + rindBand) + '" width="' + (60 - rindBand * 2) + '" height="' + (50 - rindBand * 2) + '" rx="4" fill="url(#' + uid + '-flesh)"/>' +
        '<rect x="20" y="30" width="60" height="50" rx="8" fill="none" stroke="' + rDark + '" stroke-width="1.5"/>';
      pattern = '<g clip-path="url(#' + uid + '-clip)">' + pattern + "</g>";
      cut = '<clipPath id="' + uid + '-clip"><rect x="' + (20 + rindBand) + '" y="' + (30 + rindBand) + '" width="' + (60 - rindBand * 2) + '" height="' + (50 - rindBand * 2) + '" rx="4"/></clipPath>' + cut;
      break;
    case "ball":
      cut =
        '<circle cx="50" cy="50" r="28" fill="url(#' + uid + '-rind)"/>' +
        '<circle cx="50" cy="50" r="' + (28 - rindBand) + '" fill="url(#' + uid + '-flesh)"/>' +
        '<circle cx="50" cy="50" r="28" fill="none" stroke="' + rDark + '" stroke-width="1.5"/>';
      break;
    case "blue":
      cut =
        '<path d="M28 68 L50 26 L72 64 Z" fill="url(#' + uid + '-rind)"/>' +
        '<path d="M' + 28 + ' ' + 68 + ' L50 26 L72 64 Z" fill="none" stroke="' + rDark + '" stroke-width="1.5"/>' +
        '<path d="M34 61 L50 34 L66 58 Z" fill="url(#' + uid + '-flesh)"/>';
      break;
    case "round":
      cut =
        '<ellipse cx="50" cy="52" rx="28" ry="18" fill="url(#' + uid + '-rind)"/>' +
        '<ellipse cx="50" cy="52" rx="' + (28 - rindBand) + '" ry="' + (18 - rindBand) + '" fill="url(#' + uid + '-flesh)"/>' +
        '<ellipse cx="50" cy="52" rx="28" ry="18" fill="none" stroke="' + rDark + '" stroke-width="1.5"/>';
      break;
    case "cup":
      cut =
        '<path d="M24 40 L30 72 Q50 80 70 72 L76 40 Z" fill="url(#' + uid + '-rind)"/>' +
        '<path d="M30 43 L35 68 Q50 74 65 68 L70 43 Z" fill="url(#' + uid + '-flesh)"/>' +
        '<path d="M24 40 L30 72 Q50 80 70 72 L76 40" fill="none" stroke="' + rDark + '" stroke-width="1.5"/>';
      break;
    case "log":
      cut =
        '<rect x="22" y="36" width="56" height="40" rx="20" fill="url(#' + uid + '-rind)"/>' +
        '<rect x="' + (22 + rindBand) + '" y="' + (36 + rindBand) + '" width="' + (56 - rindBand * 2) + '" height="' + (40 - rindBand * 2) + '" rx="15" fill="url(#' + uid + '-flesh)"/>' +
        '<rect x="22" y="36" width="56" height="40" rx="20" fill="none" stroke="' + rDark + '" stroke-width="1.5"/>';
      break;
    case "spindle":
      cut =
        '<path d="M28 64 Q46 36 50 26 Q54 36 72 64 Q50 78 28 64 Z" fill="url(#' + uid + '-rind)"/>' +
        '<path d="M33 62 Q47 40 50 32 Q53 40 67 62 Q50 73 33 62 Z" fill="url(#' + uid + '-flesh)"/>' +
        '<path d="M28 64 Q46 36 50 26 Q54 36 72 64 Q50 78 28 64 Z" fill="none" stroke="' + rDark + '" stroke-width="1.5"/>';
      break;
    default:
      cut =
        '<ellipse cx="50" cy="52" rx="30" ry="18" fill="url(#' + uid + '-rind)"/>' +
        '<ellipse cx="50" cy="52" rx="' + (30 - rindBand) + '" ry="' + (18 - rindBand) + '" fill="url(#' + uid + '-flesh)"/>' +
        '<ellipse cx="50" cy="52" rx="30" ry="18" fill="none" stroke="' + rDark + '" stroke-width="1.5"/>';
  }

  // Обрезка узора по контуру мякоти для округлых форм.
  if (!["block", "stick"].includes(cheese.shape)) {
    let clipShape;
    switch (cheese.shape) {
      case "ball":
        clipShape = '<circle cx="50" cy="50" r="' + (28 - rindBand) + '"/>';
        break;
      case "blue":
        clipShape = '<path d="M34 61 L50 34 L66 58 Z"/>';
        break;
      case "round":
        clipShape = '<ellipse cx="50" cy="52" rx="' + (28 - rindBand) + '" ry="' + (18 - rindBand) + '"/>';
        break;
      case "cup":
        clipShape = '<path d="M30 43 L35 68 Q50 74 65 68 L70 43 Z"/>';
        break;
      case "log":
        clipShape = '<rect x="' + (22 + rindBand) + '" y="' + (36 + rindBand) + '" width="' + (56 - rindBand * 2) + '" height="' + (40 - rindBand * 2) + '" rx="15"/>';
        break;
      case "spindle":
        clipShape = '<path d="M33 62 Q47 40 50 32 Q53 40 67 62 Q50 73 33 62 Z"/>';
        break;
      default:
        clipShape = '<ellipse cx="50" cy="52" rx="' + (30 - rindBand) + '" ry="' + (18 - rindBand) + '"/>';
    }
    const clip =
      '<clipPath id="' + uid + '-clip">' + clipShape + "</clipPath>";
    pattern = "<g clip-path=\"url(#" + uid + "-clip)\">" + pattern + "</g>";
    cut = clip + cut;
  }

  const shadow = '<ellipse cx="50" cy="86" rx="30" ry="6" fill="#000" opacity="0.13"/>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="' + size + '" height="' + size + '" aria-hidden="true">' +
    defs + shadow + cut + pattern + "</svg>";
}

// --- сетка ------------------------------------------------------------

function findCheese(id) {
  return CHEESES.find((cheese) => cheese.id === id);
}

function milkFilterKey() {
  return Object.keys(MILK_LABELS).find((key) => MILK_LABELS[key] === filters.milk) || null;
}

function typeFilterKey() {
  return Object.keys(TYPE_LABELS).find((key) => TYPE_LABELS[key] === filters.type) || null;
}

function visibleCheeses() {
  const query = filters.query.trim().toLowerCase();
  const milkKey = milkFilterKey();
  const typeKey = typeFilterKey();
  return CHEESES.filter((cheese) => {
    if (filters.favsOnly && !favorites.has(cheese.id)) return false;
    if (filters.country && !cheeseCountries(cheese).includes(filters.country)) return false;
    if (milkKey && cheeseMilk(cheese) !== milkKey) return false;
    if (typeKey && cheeseType(cheese) !== typeKey) return false;
    if (!query) return true;
    const haystack = [cheese.name, cheese.aliases, cheese.origin, cheese.milk, cheese.chips.join(" ")]
      .join(" ").toLowerCase();
    return haystack.includes(query);
  });
}

function renderGrid() {
  const visible = visibleCheeses();
  board.innerHTML = "";
  visible.forEach((cheese) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "cheese-card" + (cheese.id === activeId ? " active" : "");
    card.setAttribute("data-id", cheese.id);
    card.setAttribute("aria-label", cheese.name + ", " + cheese.origin);
    card.innerHTML =
      '<span class="card-art">' + cheeseArt(cheese, 84) + "</span>" +
      '<span class="card-name">' + cheese.name + "</span>" +
      '<span class="card-origin">' + cheese.origin.split(",")[0] + "</span>" +
      '<span class="card-rating">' + ratingText(cheese.id) + "</span>" +
      (favorites.has(cheese.id) ? '<span class="fav-star on" aria-hidden="true">♥</span>' : "");
    card.addEventListener("click", () => showDetail(cheese.id));
    board.appendChild(card);
  });
  emptyMessage.hidden = visible.length > 0;
  emptyMessage.textContent = filters.favsOnly
    ? "В избранном пока пусто. Откройте сыр и нажмите «♡ В избранное» - он появится здесь."
    : "Ничего не найдено. Попробуйте другое название или сбросьте фильтры.";
  favCount.textContent = String(favorites.size);
  filtersReset.hidden = !(filters.country || filters.milk || filters.type || filters.query || filters.favsOnly);
}

function buildChips(container, values, counts, group) {
  container.innerHTML = "";
  values.forEach((value) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip-btn" + (filters[group] === value ? " active" : "");
    chip.textContent = value + " (" + counts[value] + ")";
    chip.addEventListener("click", () => {
      filters[group] = filters[group] === value ? null : value;
      buildFilters();
      renderGrid();
    });
    container.appendChild(chip);
  });
}

function buildFilters() {
  const countries = {};
  const milks = {};
  const types = {};
  CHEESES.forEach((cheese) => {
    cheeseCountries(cheese).forEach((country) => { countries[country] = (countries[country] || 0) + 1; });
    const milk = cheeseMilk(cheese);
    milks[milk] = (milks[milk] || 0) + 1;
    const type = cheeseType(cheese);
    types[type] = (types[type] || 0) + 1;
  });
  const countryValues = Object.keys(countries).sort((a, b) => countries[b] - countries[a]);
  const milkValues = Object.keys(MILK_LABELS).filter((key) => milks[key]).map((key) => MILK_LABELS[key]);
  const typeValues = Object.keys(TYPE_LABELS).filter((key) => types[key]).map((key) => TYPE_LABELS[key]);

  buildChips(chipsCountry, countryValues, countries, "country");
  const milkCounts = {};
  Object.keys(milks).forEach((key) => { milkCounts[MILK_LABELS[key]] = milks[key]; });
  buildChips(chipsMilk, milkValues, milkCounts, "milk");
  const typeCounts = {};
  Object.keys(types).forEach((key) => { typeCounts[TYPE_LABELS[key]] = types[key]; });
  buildChips(chipsType, typeValues, typeCounts, "type");
}

// --- биография --------------------------------------------------------

function showDetail(id) {
  const cheese = findCheese(id);
  if (!cheese) return;
  activeId = id;

  detailArt.innerHTML = cheeseArt(cheese, 120);
  detailOrigin.textContent = cheese.origin;
  detailName.textContent = cheese.name;
  detailTaste.textContent = cheese.taste;

  detailChips.innerHTML = "";
  [cheese.milk].concat(cheese.chips).forEach((text) => {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = text;
    detailChips.appendChild(chip);
  });

  detailStory.innerHTML = cheese.story.map((paragraph) => "<p>" + paragraph + "</p>").join("");
  detailFacts.innerHTML = cheese.facts.map((fact) => "<li>" + fact + "</li>").join("");
  detailPairs.textContent = cheese.pairs;

  renderFavButton();
  renderRating();
  renderSimilar(cheese);

  detailSection.hidden = false;
  detailSection.scrollIntoView({ behavior: "smooth", block: "start" });
  history.replaceState(null, "", "#" + cheese.id);
  updateActiveCards();
}

function hideDetail() {
  activeId = null;
  detailSection.hidden = true;
  updateActiveCards();
  if (filters.favsOnly) renderGrid();
  history.replaceState(null, "", "#");
}

function updateActiveCards() {
  document.querySelectorAll(".cheese-card").forEach((card) => {
    card.classList.toggle("active", card.getAttribute("data-id") === activeId);
  });
}

function renderFavButton() {
  const isFav = favorites.has(activeId);
  detailFav.textContent = isFav ? "♥ В избранном" : "♡ В избранное";
  detailFav.setAttribute("aria-pressed", String(isFav));
}

function toggleFavorite(id) {
  if (favorites.has(id)) {
    favorites.delete(id);
    showToast("Удалено из избранного");
  } else {
    favorites.add(id);
    showToast("Добавлено в избранное");
  }
  saveJson(STORAGE_FAVS, Array.from(favorites));
  renderFavButton();
  renderGrid();
}

// Средние оценки приходят с сервера: их видят все посетители.
function averageRating(id) {
  const entry = serverRatings[id];
  return entry && entry.average ? entry.average : 0;
}

function ratingCount(id) {
  const entry = serverRatings[id];
  return entry ? entry.count : 0;
}

// Загрузить общие оценки с сервера и перерисовать страницу.
async function refreshRatings() {
  if (!API_AVAILABLE) return;
  try {
    const response = await fetch("/api/ratings");
    if (!response.ok) return;
    serverRatings = await response.json();
    renderGrid();
    renderCheeseOfDay();
    const top = document.getElementById("top-rated");
    if (top) renderTopRated(top);
    if (activeId) renderRating();
  } catch (error) {
    // Сервер недоступен - просто оставляем то, что уже показано.
  }
}

// Отправить свою оценку на сервер.
async function submitRating(cheeseId, stars) {
  if (!API_AVAILABLE) {
    showToast("Оценки доступны только через сервер (npm start)");
    return;
  }
  try {
    const response = await fetch("/api/ratings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cheeseId, stars, voterId })
    });
    if (!response.ok) throw new Error("bad response");
    const entry = await response.json();
    serverRatings[cheeseId] = { sum: entry.sum, count: entry.count, average: entry.average };
    myRatings[cheeseId] = stars;
    saveJson(STORAGE_MY_RATINGS, myRatings);
    renderRating();
    renderGrid();
    renderCheeseOfDay();
    const top = document.getElementById("top-rated");
    if (top) renderTopRated(top);
    showToast("Оценка сохранена");
  } catch (error) {
    showToast("Не удалось сохранить оценку - сервер недоступен");
  }
}

// Русские формы слова: 1 оценка, 2 оценки, 5 оценок.
function plural(n, one, few, many) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function countText(n) {
  return n + " " + plural(n, "оценка", "оценки", "оценок");
}

function averageStars(id, average) {
  const avg = average === undefined ? averageRating(id) : average;
  if (!avg) return "☆☆☆☆☆";
  const full = Math.floor(avg + 0.25);
  return "★".repeat(full) + "☆".repeat(Math.max(0, 5 - full));
}

function ratingText(id, average) {
  const avg = average === undefined ? averageRating(id) : average;
  const count = ratingCount(id);
  if (!avg) return "нет оценок";
  return averageStars(id, avg) + " " + avg.toFixed(1) + " (" + countText(count) + ")";
}

// Все сыры по среднему баллу (лучшие сверху, без оценок - в конце).
function ratedCheeses() {
  return CHEESES
    .map((cheese) => ({ cheese, avg: averageRating(cheese.id) }))
    .sort((a, b) => b.avg - a.avg || a.cheese.name.localeCompare(b.cheese.name, "ru"));
}

// Топ-3 сыра по среднему баллу.
function topRated() {
  return ratedCheeses().slice(0, 3);
}

function renderTopRated(container) {
  container.innerHTML = "";
  topRated().forEach(({ cheese, avg }, index) => {
    const item = document.createElement("div");
    item.className = "rank-item";
    item.innerHTML =
      '<span class="rank-place">' + (index + 1) + "</span>" +
      '<button type="button" class="rank-name">' + cheese.name + "</button>" +
      '<span class="rank-stars" title="Средний балл">' + averageStars(cheese.id, avg) + " " + avg.toFixed(1) + "</span>";
    item.querySelector(".rank-name").addEventListener("click", () => {
      location.href = "index.html#" + cheese.id;
    });
    container.appendChild(item);
  });
}

function renderRating() {
  const current = myRatings[activeId] || 0;
  const avg = averageRating(activeId);
  detailRating.innerHTML = "";
  const label = document.createElement("span");
  label.className = "rating-text";
  label.textContent = "Средний балл: " + ratingText(activeId, avg) + ". " +
    (current ? "Ваша оценка: " + current + " из 5." : "Оцените сыр:");
  for (let star = 1; star <= 5; star += 1) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "star-btn" + (star <= current ? " on" : "");
    btn.textContent = "★";
    btn.setAttribute("aria-label", "Оценка " + star + " из 5");
    btn.addEventListener("click", () => submitRating(activeId, star));
    detailRating.appendChild(btn);
  }
  detailRating.appendChild(label);
}

function renderSimilar(cheese) {
  const type = cheeseType(cheese);
  const milk = cheeseMilk(cheese);
  const countries = cheeseCountries(cheese);
  const scored = CHEESES
    .filter((other) => other.id !== cheese.id)
    .map((other) => {
      let score = 0;
      if (cheeseType(other) === type) score += 2;
      if (cheeseMilk(other) === milk) score += 1;
      if (cheeseCountries(other).some((country) => countries.includes(country))) score += 1;
      return { cheese: other, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((entry) => entry.cheese);
  detailSimilar.innerHTML = "";
  scored.forEach((other) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "similar-btn";
    btn.textContent = other.name;
    btn.addEventListener("click", () => showDetail(other.id));
    detailSimilar.appendChild(btn);
  });
}

// --- сыр дня: ежедневное голосование --------------------------------

// Каждый день выставляются 5 кандидатов, голоса людей хранятся по дате.
// Сыр дня - кандидат, набравший больше всего голосов. В 00:00 - новые кандидаты.
const VOTE_CANDIDATES = 5;
// Голоса приходят с сервера: { "2026-12-19": { gouda: 3 } }.
let votes = {};
// Мой голос по дате (ответ сервера): { "2026-12-19": "gouda" }.
let myVotes = {};
let cheeseOfDayTimer = null;

function dateKey(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
}

function dayOfYear(date) {
  const start = new Date(date.getFullYear(), 0, 0);
  return Math.floor((date - start) / 86400000);
}

// Пять кандидатов на день: порядок списка меняется каждый день, сами сыры - из всего атласа.
function voteCandidates(date) {
  const offset = dayOfYear(date) * 7 % CHEESES.length;
  const list = [];
  for (let i = 0; i < VOTE_CANDIDATES; i += 1) {
    list.push(CHEESES[(offset + i * 19) % CHEESES.length]);
  }
  return list;
}

function todayVotes(date) {
  const key = dateKey(date);
  return votes[key] || {};
}

// Сыр дня - лидер голосования. Если сегодня ещё никто не голосовал,
// остаётся победитель прошлого дня (с прошлыми голосами).
function votesBefore(date) {
  const target = dateKey(date);
  const keys = Object.keys(votes).filter((key) => key < target).sort();
  return keys.length ? { key: keys[keys.length - 1], tallies: votes[keys[keys.length - 1]] } : null;
}

function cheeseOfDayFor(date) {
  const tallies = todayVotes(date);
  const total = Object.values(tallies).reduce((a, b) => a + b, 0);
  if (!total) {
    const previous = votesBefore(date);
    if (previous) {
      const entries = Object.entries(previous.tallies).sort((a, b) => b[1] - a[1]);
      const [id, count] = entries[0];
      const cheese = findCheese(id);
      if (cheese) {
        return { cheese, count, total: Object.values(previous.tallies).reduce((a, b) => a + b, 0), previous: previous.key };
      }
    }
    return { cheese: voteCandidates(date)[0], count: 0, total: 0 };
  }
  const candidates = voteCandidates(date);
  let best = candidates[0];
  let bestCount = -1;
  candidates.forEach((cheese) => {
    const count = tallies[cheese.id] || 0;
    if (count > bestCount) {
      best = cheese;
      bestCount = count;
    }
  });
  return { cheese: best, count: bestCount, total };
}

async function voteFor(id) {
  const date = new Date();
  const key = dateKey(date);
  if (myVotes[key]) {
    showToast("Вы уже голосовали сегодня за " + findCheese(myVotes[key]).name);
    return;
  }
  if (!API_AVAILABLE) {
    showToast("Голосование доступно только через сервер (npm start)");
    return;
  }
  try {
    const response = await fetch("/api/votes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: key, cheeseId: id, voterId })
    });
    const result = await response.json();
    if (!response.ok) {
      if (result.myVote) {
        myVotes[key] = result.myVote;
        votes[key] = result.votes || {};
        renderCheeseOfDay();
      }
      showToast(result.error || "Голос не принят");
      return;
    }
    votes[key] = result.votes;
    myVotes[key] = result.myVote;
    renderCheeseOfDay();
    showToast("Голос учтён: " + findCheese(id).name);
  } catch (error) {
    showToast("Не удалось проголосовать - сервер недоступен");
  }
}

// Загрузить общие голоса за сегодня с сервера.
async function refreshVotes() {
  if (!API_AVAILABLE) return;
  const key = dateKey(new Date());
  try {
    const response = await fetch("/api/votes/" + key);
    if (!response.ok) return;
    votes[key] = await response.json();
    renderCheeseOfDay();
  } catch (error) {
    // Сервер недоступен - оставляем то, что уже показано.
  }
}

// Кто сколько баллов поставил: средний балл и число оценивших по каждому сыру.
function renderRatingsBoard(container) {
  if (!container) return;
  const rated = CHEESES
    .map((cheese) => ({ cheese, avg: averageRating(cheese.id), count: ratingCount(cheese.id) }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.avg - a.avg || b.count - a.count);
  container.innerHTML = "";
  if (!rated.length) {
    container.innerHTML = '<p class="board-empty">Пока никто не поставил звёзды. Откройте сыр и оцените его - он появится здесь.</p>';
    return;
  }
  rated.forEach(({ cheese, avg, count }) => {
    const row = document.createElement("div");
    row.className = "board-row";
    row.innerHTML =
      '<a class="board-name" href="index.html#' + cheese.id + '">' + cheese.name + "</a>" +
      '<span class="board-stars">' + averageStars(cheese.id, avg) + " " + avg.toFixed(1) + "</span>" +
      '<span class="board-count">' + countText(count) + "</span>";
    container.appendChild(row);
  });
}

function renderCheeseOfDay() {
  if (!cheeseOfDay) return;
  clearTimeout(cheeseOfDayTimer);
  const now = new Date();
  const dateText = now.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
  const tallies = todayVotes(now);
  const candidates = voteCandidates(now);
  const leader = cheeseOfDayFor(now);
  const total = Object.values(tallies).reduce((a, b) => a + b, 0);
  const myVote = myVotes[dateKey(now)];
  const leaderText = leader.count > 0
    ? "<strong>" + leader.cheese.name + "</strong> - сыр дня (" + leader.count + " " + plural(leader.count, "голос", "голоса", "голосов") + " из " + leader.total + ")"
    : leader.previous
      ? "<strong>" + leader.cheese.name + "</strong> - сыр дня с прошлого дня, сегодня ещё нет голосов"
      : "пока ни у кого из кандидатов нет голосов - проголосуйте!";

  cheeseOfDay.innerHTML =
    '<div class="vote-head"><strong>Сыр дня · голосование</strong> <span class="vote-date">(' + dateText + ')</span></div>' +
    '<div class="vote-leader">Сейчас лидирует: ' + leaderText + "</div>" +
    '<div class="vote-grid"></div>' +
    '<div class="vote-note">' +
    (myVote ? "Ваш голос сегодня: " + findCheese(myVote).name + ". Второй раз голосовать нельзя." : "Можно проголосовать один раз в день.") +
    " Новые 5 кандидатов - в 00:00. Сегодняшних голосов: " + total + ".</div>";

  const grid = cheeseOfDay.querySelector(".vote-grid");
  candidates.forEach((cheese) => {
    const count = tallies[cheese.id] || 0;
    const share = total ? Math.round(count / total * 100) : 0;
    const item = document.createElement("button");
    item.type = "button";
    item.disabled = Boolean(myVote);
    item.className = "vote-item" +
      (cheese.id === leader.cheese.id && total ? " leading" : "") +
      (myVote === cheese.id ? " my-vote" : "");
    item.innerHTML = '<span class="vote-name">' + cheese.name + (myVote === cheese.id ? " ✓" : "") + "</span>" +
      '<span class="vote-bar" aria-hidden="true"><span style="width:' + share + '%"></span></span>' +
      '<span class="vote-count">' + count + " " + plural(count, "голос", "голоса", "голосов") + (total ? " · " + share + "%" : "") + "</span>";
    item.addEventListener("click", () => voteFor(cheese.id));
    grid.appendChild(item);
  });
  renderRatingsBoard(document.getElementById("ratings-board"));
  // Обновляем ровно в полночь: новые кандидаты и чистый счёт.
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  cheeseOfDayTimer = setTimeout(() => {
    myVotes = {};
    refreshVotes();
  }, nextMidnight - now + 1000);
}

// --- тема -------------------------------------------------------------

function applyTheme(theme) {
  const dark = theme === "dark";
  document.body.classList.toggle("dark", dark);
  themeToggle.textContent = dark ? "☀️ Светлая" : "🌙 Тёмная";
  themeToggle.setAttribute("aria-pressed", String(dark));
}

// --- тост -------------------------------------------------------------

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2500);
}

// --- сырная тарелка ---------------------------------------------------

const PLATES = {
  party: [
    ["Голубой", "stilton"],
    ["Твёрдый", "comte"],
    ["Мягкий", "camembert"],
    ["Свежий", "mozzarella"],
    ["Козий", "crottin-de-chavignol"],
    ["К вину", "gouda"]
  ],
  wine: [
    ["К красному", "manchego"],
    ["К белому", "brie"],
    ["К сладкому вину", "roquefort"],
    ["К шампанскому", "brillat-savarin"],
    ["К пиву", "cheddar"]
  ],
  morning: [
    ["На тост", "ricotta"],
    ["Свежий", "mozzarella"],
    ["К кофе", "mascarpone"],
    ["Мексиканский вариант", "queso-fresco"],
    ["С зеленью", "suluguni"]
  ]
};

function renderPlate(occasion) {
  plateResult.innerHTML = "";
  (PLATES[occasion] || []).forEach(([role, id]) => {
    const cheese = findCheese(id);
    if (!cheese) return;
    const item = document.createElement("a");
    item.className = "plate-item";
    item.href = "index.html#" + cheese.id;
    const roleEl = document.createElement("span");
    roleEl.className = "plate-role";
    roleEl.textContent = role;
    const name = document.createElement("span");
    name.className = "plate-cheese";
    name.textContent = cheese.name;
    const note = document.createElement("span");
    note.className = "note";
    note.textContent = cheese.taste;
    const stars = document.createElement("span");
    stars.className = "plate-stars";
    stars.textContent = ratingText(cheese.id);
    item.append(roleEl, name, note, stars);
    plateResult.appendChild(item);
  });
  plateResult.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// --- сравнение --------------------------------------------------------

const COMPARE_FIELDS = [
  ["Страна", (cheese) => cheese.origin],
  ["Молоко", (cheese) => cheese.milk],
  ["Тип", (cheese) => TYPE_LABELS[cheeseType(cheese)]],
  ["Вкус", (cheese) => cheese.taste],
  ["С чем подавать", (cheese) => cheese.pairs]
];

function populateCompare() {
  const sorted = CHEESES.slice().sort((a, b) => a.name.localeCompare(b.name, "ru"));
  [compareA, compareB].forEach((select) => {
    select.innerHTML = "";
    sorted.forEach((cheese) => {
      const option = document.createElement("option");
      option.value = cheese.id;
      option.textContent = cheese.name + " (" + cheese.origin.split(",")[0] + ")";
      select.appendChild(option);
    });
  });
  compareA.value = "gouda";
  compareB.value = "emmental";
}

function renderCompare() {
  const first = findCheese(compareA.value);
  const second = findCheese(compareB.value);
  if (!first || !second) return;
  compareResult.innerHTML = "";
  [first, second].forEach((cheese) => {
    const col = document.createElement("div");
    col.className = "compare-col";
    const title = document.createElement("h4");
    title.textContent = cheese.name;
    col.appendChild(title);
    const dl = document.createElement("dl");
    COMPARE_FIELDS.forEach(([label, getter]) => {
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.textContent = getter(cheese);
      if (getter(first) === getter(second)) {
        const badge = document.createElement("span");
        badge.className = "same-badge";
        badge.textContent = "совпадает";
        dd.appendChild(badge);
      }
      dl.append(dt, dd);
    });
    const dtRating = document.createElement("dt");
    dtRating.textContent = "Средний балл";
    const ddRating = document.createElement("dd");
    ddRating.textContent = ratingText(cheese.id);
    dl.append(dtRating, ddRating);
    col.appendChild(dl);
    compareResult.appendChild(col);
  });
}

// --- викторина --------------------------------------------------------

function nextQuiz() {
  let cheese;
  let attempts = 0;
  do {
    cheese = CHEESES[Math.floor(Math.random() * CHEESES.length)];
    attempts += 1;
  } while (attempts < 20 && (cheese.id === lastQuizId || myRatings[cheese.id]));
  lastQuizId = cheese.id;
  quizCheese = cheese;
  quizAnswered = false;
  quizNext.hidden = true;
  quizFeedback.textContent = "";
  quizCard.innerHTML = "<div class=\"quiz-question\">Какой сыр родом из <span class=\"quiz-origin\">" +
    cheese.origin + "</span>?</div>" +
    "<div class=\"quiz-hint\">Подсказка: " + cheese.taste + ".</div>";
  const options = [cheese];
  while (options.length < 4) {
    const candidate = CHEESES[Math.floor(Math.random() * CHEESES.length)];
    if (!options.some((option) => option.id === candidate.id)) options.push(candidate);
  }
  options.sort(() => Math.random() - 0.5);
  quizOptions.innerHTML = "";
  options.forEach((option) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "quiz-option";
    btn.textContent = option.name;
    btn.addEventListener("click", () => answerQuiz(option.id === cheese.id, btn, cheese));
    quizOptions.appendChild(btn);
  });
}

function answerQuiz(correct, clicked, cheese) {
  if (quizAnswered) return;
  quizAnswered = true;
  quizOptions.querySelectorAll("button").forEach((btn) => {
    btn.disabled = true;
    if (btn.textContent === cheese.name) btn.classList.add("correct");
  });
  if (!correct) clicked.classList.add("wrong");
  const avg = averageRating(cheese.id);
  quizFeedback.innerHTML = (correct
    ? "Верно! " + cheese.name + " - " + cheese.taste
    : "Не угадали. Правильный ответ: " + cheese.name) +
    " Средний балл: " + ratingText(cheese.id, avg) + ".";
  quizNext.hidden = false;
  quizNext.focus();
}

// --- ссылка и печать --------------------------------------------------

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text);
  }
  return new Promise((resolve, reject) => {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    if (ok) resolve(); else reject(new Error("copy failed"));
  });
}

function shareCheese() {
  const url = location.href.split("#")[0] + "#" + activeId;
  copyText(url)
    .then(() => showToast("Ссылка скопирована"))
    .catch(() => showToast("Ссылка: " + url));
}

// --- клавиатура -------------------------------------------------------

function handleGridKeys(event) {
  const cards = Array.from(board.querySelectorAll(".cheese-card"));
  const index = cards.indexOf(document.activeElement);
  if (index < 0) return;
  const columns = Math.max(1, Math.round(board.clientWidth / (cards[0].offsetWidth + 14)));
  let next = -1;
  if (event.key === "ArrowRight") next = index + 1;
  if (event.key === "ArrowLeft") next = index - 1;
  if (event.key === "ArrowDown") next = index + columns;
  if (event.key === "ArrowUp") next = index - columns;
  if (next >= 0 && next < cards.length) {
    event.preventDefault();
    cards[next].focus();
  }
}

// --- запуск: каждая страница включает только свои блоки ---------------

searchInput?.addEventListener("input", () => {
  filters.query = searchInput.value;
  renderGrid();
});

filtersReset?.addEventListener("click", () => {
  filters.country = null;
  filters.milk = null;
  filters.type = null;
  filters.query = "";
  filters.favsOnly = false;
  searchInput.value = "";
  favoritesToggle.setAttribute("aria-pressed", "false");
  buildFilters();
  renderGrid();
});

favoritesToggle?.addEventListener("click", () => {
  filters.favsOnly = !filters.favsOnly;
  favoritesToggle.setAttribute("aria-pressed", String(filters.favsOnly));
  renderGrid();
});

themeToggle?.addEventListener("click", () => {
  const next = document.body.classList.contains("dark") ? "light" : "dark";
  saveJson(STORAGE_THEME, next);
  applyTheme(next);
});

detailFav?.addEventListener("click", () => toggleFavorite(activeId));
detailShare?.addEventListener("click", shareCheese);
detailPrint?.addEventListener("click", () => window.print());
detailClose?.addEventListener("click", hideDetail);

board?.addEventListener("keydown", handleGridKeys);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && detailSection && !detailSection.hidden) hideDetail();
});

document.querySelectorAll(".plate-btn").forEach((btn) => {
  btn.addEventListener("click", () => renderPlate(btn.getAttribute("data-occasion")));
});
compareBtn?.addEventListener("click", renderCompare);
quizNext?.addEventListener("click", nextQuiz);

if (board && location.hash.length > 1) {
  const id = decodeURIComponent(location.hash.slice(1));
  if (findCheese(id)) setTimeout(() => showDetail(id), 0);
}

if (cheeseCount) cheeseCount.textContent = String(CHEESES.length);
applyTheme(loadJson(STORAGE_THEME, "light"));
if (chipsCountry) buildFilters();
if (board) renderGrid();
if (cheeseOfDay) renderCheeseOfDay();
// Общие данные с сервера (если сайт открыт через npm start).
refreshVotes();
refreshRatings();
if (compareA) populateCompare();
if (document.getElementById("top-rated")) renderTopRated(document.getElementById("top-rated"));
if (quizCard) nextQuiz();
