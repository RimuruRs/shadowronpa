"use strict";
const {records, sections, sources, glossary} = window.SHADOWRONPA_CATALOG;
const images = window.SHADOWRONPA_IMAGES || {};
const labels = {all:"Все", characters:"Персонажи", thh:"Trigger Happy Havoc", dr2:"Goodbye Despair", v3:"Killing Harmony", udg:"Ultra Despair Girls", dr3:"Danganronpa 3", tragedy:"Трагедия", novels:"Новеллы", other:"Другие карты", hundred:"The Hundred Line", items:"Предметы"};
const aliases = {
  "v3-miu-iruma":"миу",
  "dr2-chiaki-nanami":"чиаки",
  "v3-kokichi-oma":"кокити оума ouma",
  "v3-k1-b0":"кибо keebo kiibo",
  "thh-celestia-ludenberg":"селеста celeste",
};
const query = document.querySelector("#query");
const uploaded = new Map();
let canEdit = false;
const pageSize = 8;
const blocks = ["characters", "items"].map(kind => {
  const section = document.querySelector(`#${kind}-block`);
  return {kind, section, grid:section.querySelector(".grid"),
          count:section.querySelector(".block-count"), more:section.querySelector(".more"), limit:pageSize};
});
const detail = document.querySelector("#detail");
const status = document.querySelector("#status");
const filters = document.querySelector("#filters");
let active = "all";
let results = [];
let previousFocus;

function normalize(value) {
  return value.toLowerCase().replaceAll("ё", "е").replace(/[^\p{L}\p{N}]+/gu," ").trim();
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function imageFor(entry) {
  const version = uploaded.get(entry.id);
  const src = version ? `/api/images/${entry.id}?v=${encodeURIComponent(version)}` : images[entry.id]?.src;
  if (!src) return null;
  const node = element("img");
  node.referrerPolicy = "no-referrer";
  node.src = src;
  node.alt = "";
  node.loading = "lazy";
  node.addEventListener("error", () => node.remove());
  return node;
}

function card(entry) {
  const button = element("button","card");
  button.type = "button";
  button.dataset.group = entry.group;
  button.dataset.entry = entry.id;
  const art = element("span","card-art");
  const sigil = element("span","sigil",entry.group === "items" ? "◇" : "✦");
  art.setAttribute("aria-hidden","true");
  art.append(sigil);
  const img = imageFor(entry);
  if (img) art.append(img);
  const copy = element("span","card-copy");
  copy.append(element("span","category",labels[entry.group]),
              element("span","name",entry.name),element("span","english",entry.english));
  button.append(art, copy);
  button.addEventListener("click", () => {
    previousFocus = button;
    window.location.hash = entry.id;
  });
  return button;
}

const indexed = records.map(entry => ({
  entry,
  title: normalize([entry.name, entry.english, aliases[entry.id] || "", ...(entry.group === "items" ? [] : entry.blocks.slice(0,1).map(block => block.text))].join(" ")),
  abilities: normalize(entry.blocks.filter(block => !block.list && /^(Основная|Первичная|Вторичная|Дополнительная|Пассивная|Активная)/iu.test(block.text)).map(block => block.text).join(" ")),
}));

function draw(reset=true) {
  const needle = normalize(query.value);
  const words = needle ? needle.split(" ") : [];
  const match = (haystack) => words.every(word => haystack.includes(word));
  results = indexed.filter(({entry,title,abilities}) =>
    (active === "all" || (active === "characters" ? entry.group !== "items" : active === entry.group)) &&
    (match(title) || match(abilities))
  ).map(({entry,title}) => ({
    entry, score: needle && normalize(entry.name) === needle ? 0 : needle && normalize(entry.english) === needle ? 0 : match(title) ? 1 : 2
  })).sort((a,b) => a.score - b.score);
  for (const block of blocks) {
    if (reset) block.limit = pageSize;
    const entries = results.filter(({entry}) => (entry.group === "items") === (block.kind === "items"));
    block.section.hidden = !entries.length;
    block.grid.replaceChildren(...entries.slice(0,block.limit).map(({entry}) => card(entry)));
    block.more.hidden = entries.length <= block.limit;
    block.count.textContent = String(entries.length);
  }
  status.textContent = `Найдено: ${results.length}`;
  document.querySelector("#empty").hidden = results.length !== 0;
  document.querySelector("#clear").hidden = !query.value;
  filters.querySelectorAll("button").forEach(button => button.setAttribute("aria-pressed",String(button.dataset.filter === active)));
}

function uploadForm(entry) {
  const form = element("form","upload-form");
  const label = element("label","",images[entry.id] || uploaded.has(entry.id) ? "Заменить изображение" : "Загрузить изображение");
  label.htmlFor = "card-upload";
  const input = element("input");
  input.type = "file";
  input.id = "card-upload";
  input.required = true;
  input.accept = "image/png,image/jpeg,image/webp";
  const button = element("button","","Сохранить");
  button.type = "submit";
  const message = element("p","","PNG, JPEG или WebP, до 5 МБ.");
  message.setAttribute("role","status");
  form.append(label,input,button,message);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const file = input.files[0];
    if (!file) return;
    if (!input.accept.split(",").includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
      message.textContent = "Выбери PNG, JPEG или WebP размером до 5 МБ.";
      return;
    }
    button.disabled = true;
    input.disabled = true;
    message.textContent = "Загружаем изображение…";
    try {
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      const response = await fetch(`/api/images/${entry.id}`, {
        method:"PUT", headers:{"Content-Type":file.type}, body:file,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Загрузка не удалась.");
      uploaded.set(entry.id,data.version);
      const focusedEntry = previousFocus?.dataset.entry;
      draw(false);
      previousFocus = focusedEntry && document.querySelector(`.card[data-entry="${focusedEntry}"]`);
      if (form.isConnected) {
        form.closest(".record").querySelector(":scope > img")?.remove();
        const image = imageFor(entry);
        image.alt = `Игровая карта: ${entry.name}`;
        form.before(image);
        label.textContent = "Заменить изображение";
        input.value = "";
      }
      message.textContent = "Изображение сохранено и доступно всем посетителям.";
    } catch (error) {
      message.textContent = error instanceof DOMException ? "Не удалось прочитать изображение." : error.message || "Загрузка не удалась.";
    } finally {
      button.disabled = false;
      input.disabled = false;
    }
  });
  return form;
}

function renderDetail() {
  const entry = records.find(candidate => `#${candidate.id}` === window.location.hash || `#${encodeURIComponent(candidate.id)}` === window.location.hash);
  if (!entry) {
    if (detail.open) detail.close();
    return;
  }
  const article = element("article","record");
  article.dataset.group = entry.group;
  const header = element("header","record-header");
  const title = element("h2","",entry.name);
  title.id = "detail-title";
  header.append(element("span","category",sections[entry.group]), title, element("span","english",entry.english));
  article.append(header);
  const img = imageFor(entry);
  if (img) {
    img.alt = `Игровая карта: ${entry.name}`;
    article.append(img);
  }
  if (canEdit) article.append(uploadForm(entry));
  if (entry.note) article.append(element("p","english",entry.note));
  if (!entry.blocks.length) {
    article.append(element("p","translation-status","Русского описания способностей или эффектов пока нет. Оригинал доступен по ссылке ниже."));
  }
  let list = null;
  for (const block of entry.blocks) {
    if (block.list) {
      if (!list) {
        list = element("ul");
        article.append(list);
      }
      list.append(element("li","",block.text));
    } else {
      list = null;
      const heading = /^(Основная|Первичная|Вторичная|Дополнительная|Пассивная|Активная|Примечания|Заметки|Уточнения).*:/iu.test(block.text);
      article.append(element(heading ? "h3" : "p","",block.text));
    }
  }
  const source = element("a","","Описание на Wiki");
  source.href = entry.source || images[entry.id]?.source || `https://danganronpanext.wiki.gg/wiki/Special:Search?search=${encodeURIComponent(entry.english || entry.name)}`;
  const foot = element("p","source");
  foot.append(source);
  if (images[entry.id]?.wikiFile) {
    const imageSource = element("a","","Изображение на Wiki");
    imageSource.href = images[entry.id].wikiFile;
    foot.append(imageSource);
  }
  if (sources?.[entry.group]) {
    const catalogSource = element("a","","Список карт раздела");
    catalogSource.href = sources[entry.group];
    foot.append(catalogSource);
  }
  article.append(foot);
  document.querySelector("#detail-content").replaceChildren(article);
  if (!detail.open) detail.showModal();
  detail.scrollTop = 0;
}

for (const [key,label] of Object.entries(labels)) {
  const button = element("button","",label);
  button.type = "button";
  button.dataset.filter = key;
  button.addEventListener("click", () => {active = key; draw();});
  filters.append(button);
}
query.addEventListener("input", () => draw());
query.addEventListener("keydown", event => {
  if (event.key === "Enter" && results.length === 1) document.querySelector(".grid .card")?.click();
});
document.querySelector("#clear").addEventListener("click", () => {query.value = ""; draw(); query.focus();});
document.querySelector("#reset").addEventListener("click", () => {query.value = ""; active = "all"; draw(); query.focus();});
document.querySelectorAll(".quick button").forEach(button => button.addEventListener("click", () => {
  query.value = button.textContent;
  active = "all";
  draw();
  document.querySelector("#catalog").scrollIntoView();
}));
for (const block of blocks) {
  block.more.addEventListener("click", () => {
    const firstNew = block.limit;
    block.limit += pageSize;
    draw(false);
    block.grid.children[firstNew]?.focus();
  });
}
detail.querySelector(".close").addEventListener("click", () => detail.close());
detail.addEventListener("click", event => {if (event.target === detail) detail.close();});
detail.addEventListener("close", () => {
  history.replaceState(null,"",window.location.pathname + window.location.search);
  previousFocus?.focus();
});
window.addEventListener("hashchange",renderDetail);
document.querySelector("#glossary p").textContent = glossary;
draw();
renderDetail();

if (location.protocol !== "file:") {
  Promise.allSettled([
    fetch("/api/editor").then(response => response.ok ? response.json() : null),
    fetch("/api/images").then(response => response.ok ? response.json() : null),
  ]).then(([identity, media]) => {
    if (identity.status === "fulfilled" && identity.value) {
      canEdit = identity.value.canEdit === true;
      document.querySelector("#editor-entry").hidden = canEdit;
    }
    if (media.status === "fulfilled" && media.value) {
      for (const [id,version] of Object.entries(media.value)) uploaded.set(id,version);
    }
    if (uploaded.size) {
      const focusedEntry = previousFocus?.dataset.entry;
      draw(false);
      previousFocus = focusedEntry && document.querySelector(`.card[data-entry="${focusedEntry}"]`);
    }
    if (detail.open && (canEdit || uploaded.size)) renderDetail();
  });
}
