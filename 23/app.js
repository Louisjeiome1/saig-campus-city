const state = { placeId: "bagong", language: "zh", answer: "" };
const $ = (selector) => document.querySelector(selector);
const place = () => placeMap[state.placeId];
const source = (id) => archive.sources[id];
const photo = () => photos[state.placeId];

const topicTerms = {
  date: ["什么时候", "哪年", "哪一年", "年份", "始建", "建成", "落成", "开工", "建的", "when", "built", "completed", "date"],
  start: ["始建", "开始", "开工", "when did it start", "started"],
  stop: ["停用", "关闭", "closed", "stopped"],
  founder: ["谁建", "建造者", "创办", "谁修", "founder", "built by", "who built"],
  architect: ["建筑师", "设计师", "architect", "architectural designer", "designed by"],
  where: ["哪里", "地址", "在哪", "位置", "where", "address", "located"],
  story: ["故事", "历史", "来历", "背景", "为什么", "谁建", "who", "story", "history"],
  style: ["风格", "外观", "建筑", "结构", "样子", "style", "architecture", "design"],
  status: ["文保", "保护", "级别", "名录", "公布", "protected", "heritage", "status", "listed"],
  repair: ["修缮", "修复", "改造", "活化", "restore", "repair", "renovation", "reuse"],
  use: ["做什么", "用途", "使用", "原来", "工厂", "银行", "住", "used", "factory", "bank", "residence", "originally"],
  people: ["人物", "谁", "哪些人", "什么人", "哪几位", "住过", "办公", "工作过", "people", "who lived", "worked"],
  residents: ["居住", "住过", "故居", "lived", "residence", "resident"],
  protect: ["文保", "保护", "级别", "名录", "公布", "protected", "heritage", "status", "listed"],
  clock: ["钟", "clock"],
  height: ["多高", "高度", "height"],
  archive: ["档案馆", "archives"],
  feature: ["特点", "细节", "看什么", "塔", "窗", "钟", "楼梯", "特色", "feature", "tower", "window", "clock"],
  layout: ["空间", "布局", "里分", "天井", "平面", "courtyard", "layout", "space"],
  museum: ["开放", "博物馆", "展馆", "参观", "museum", "open", "visit"],
  length: ["多长", "长度", "米", "length", "long"],
  buildings: ["几栋", "多少栋", "建筑数量", "buildings"],
  flood: ["洪水", "水位", "1931", "flood"],
  towers: ["几座塔", "佛塔", "塔", "pagoda", "towers"],
  windows: ["花窗", "窗户", "rose window", "windows"],
  event: ["会议", "哪次", "八七", "event", "conference", "meeting"],
  resident: ["居住", "住址", "故居", "resident", "lived", "residence"],
  opening: ["开馆", "开放", "opening", "opened"]
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
}

function normalize(value) {
  return String(value || "").toLowerCase().replace(/[，。！？、,.!?：:；;]/g, " ");
}

function queryTopics(query) {
  const normalized = normalize(query);
  const topics = Object.entries(topicTerms).filter((entry) => {
    return entry[1].some((term) => normalized.includes(term.toLowerCase()));
  }).map((entry) => entry[0]);
  if (/1931|洪水|水位/.test(normalized) && !topics.includes("flood")) topics.push("flood");
  if (/哪天|发生过什么/.test(normalized) && !topics.includes("event")) topics.push("event");
  if (/原来是什么|过去是什么/.test(normalized) && !topics.includes("use")) topics.push("use");
  return topics;
}

function relevantFacts(query) {
  const normalized = normalize(query);
  const topics = queryTopics(query);
  if (topics.includes("architect") && !place().facts.some((fact) => fact.topics.includes("architect"))) {
    return [];
  }
  const anchors = ["圆通宝殿", "江汉关钟楼", "东正教堂", "巴公房子", "平和打包厂", "大智门火车站", "黎黄陂路", "咸安坊"];
  const anchor = anchors.find((item) => normalized.includes(item.toLowerCase()));
  const matches = place().facts.map((fact, index) => {
    const topicScore = topics.reduce((score, topic) => score + (fact.topics.includes(topic) ? 5 : 0), 0);
    const anchorScore = anchor && (fact.zh.includes(anchor) || fact.locator.includes(anchor)) ? 12 : 0;
    return { fact, index, score: topicScore + anchorScore };
  }).filter((item) => item.score > 0);

  if (!query.trim()) {
    return place().facts.slice(0, 3).map((fact, index) => ({ fact, index, score: 1 }));
  }
  return matches.sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 3);
}

function sourceCard(fact) {
  const item = source(fact.source);
  if (!item) return "";
  return "<article class=\"source-row\"><div class=\"source-code\">" + escapeHtml(fact.source) + "</div><div><strong>" +
    escapeHtml(item.title) + "</strong><p>" + escapeHtml(item.publisher) + " · " + escapeHtml(fact.locator) +
    "</p><a href=\"" + escapeHtml(item.url) + "\" target=\"_blank\" rel=\"noreferrer\">打开原文</a></div></article>";
}

function renderPhoto() {
  const currentPhoto = photo();
  const image = $("#place-photo");
  const caption = $("#photo-caption");
  if (!currentPhoto) {
    image.removeAttribute("src");
    image.alt = "";
    image.classList.add("is-empty");
    caption.textContent = "本条暂无本地实景图，事实仍以来源登记为准。";
    return;
  }
  image.src = "photos/" + state.placeId + ".webp";
  image.alt = place().zh + " 实景照片";
  image.classList.remove("is-empty");
  caption.innerHTML = escapeHtml(currentPhoto.author) +
    ' · <a href="' + escapeHtml(currentPhoto.terms) + '" target="_blank" rel="noreferrer">' +
    escapeHtml(currentPhoto.license) + '</a> · <a href="' + escapeHtml(currentPhoto.url) +
    '" target="_blank" rel="noreferrer">原图</a> · 已缩放转码';
}

const promptLabels = {
  date: ["它是哪一年建成的？", "When was it completed?"],
  story: ["它有什么历史故事？", "What is its history?"],
  style: ["它有什么建筑特点？", "What are its architectural features?"],
  repair: ["它后来如何修缮？", "How was it restored?"],
  use: ["它过去做什么用？", "What was it used for?"],
  status: ["它是什么文保级别？", "What is its heritage status?"],
  feature: ["现场可以看哪些细节？", "What details can I see?"],
  event: ["这里发生过什么会议？", "What happened here?"],
  museum: ["现在可以参观吗？", "Can I visit it now?"],
  towers: ["屋顶有几座塔？", "How many towers are there?"],
  where: ["它的地址在哪里？", "Where is it?"],
  length: ["这条街有多长？", "How long is this street?"],
  buildings: ["沿线有多少栋历史建筑？", "How many historic buildings are there?"],
  layout: ["这里的空间布局有什么特点？", "What is special about the layout?"],
  people: ["有哪些人物在这里活动？", "Who worked or lived here?"]
};

function renderPrompts() {
  const languageIndex = state.language === "en" ? 1 : 0;
  $("#prompt-list").innerHTML = place().prompts.slice(0, 4).map((prompt) => {
    const label = promptLabels[prompt] || promptLabels.story;
    return "<button class=\"prompt-chip\" type=\"button\" data-question=\"" + escapeHtml(label[languageIndex]) + "\">" +
      escapeHtml(label[languageIndex]) + "</button>";
  }).join("");
  document.querySelectorAll(".prompt-chip").forEach((button) => {
    button.addEventListener("click", () => {
      $("#question").value = button.dataset.question;
      answerQuestion();
    });
  });
}

function renderPlace() {
  const current = place();
  $("#place-title").textContent = state.language === "en" ? current.en : current.zh;
  $("#place-subtitle").textContent = state.language === "en" ? current.zh : current.en;
  $("#fact-count").textContent = current.facts.length + (state.language === "en" ? " verified facts" : " 条已核对事实");
  $("#place-select").value = current.id;
  renderPhoto();
  renderPrompts();
}

function renderAnswer(query, matches, message) {
  if (message) {
    $("#answer").innerHTML = "<div class=\"empty-state\"><strong>" + escapeHtml(message) + "</strong><p>" +
      (state.language === "en" ? "Try the date, location, use, style, heritage status or visible features." : "可以换问年代、地址、用途、风格、文保、修缮或现场细节。") +
      "</p></div>";
    $("#source-list").innerHTML = "";
    return;
  }
  const text = matches.map((item) => state.language === "en" ? item.fact.en : item.fact.zh).join("\n\n");
  state.answer = text;
  $("#answer-query").textContent = query || (state.language === "en" ? "Quick overview" : "快速了解");
  $("#answer").innerHTML = "<div class=\"answer-copy\">" + escapeHtml(text).replace(/\n/g, "<br><br>") + "</div>" +
    (matches.some((item) => item.fact.uncertain) ? "<div class=\"uncertain\"><span>!</span>" +
      (state.language === "en" ? "The source record contains an uncertainty or disagreement, which is stated here." : "这组资料存在来源差异或未确认细节，页面保留了不确定性说明。") +
      "</div>" : "");
  $("#source-list").innerHTML = matches.map((item) => sourceCard(item.fact)).join("");
}

function answerQuestion() {
  const query = $("#question").value.trim();
  if (!query) {
    renderAnswer("", [], state.language === "en" ? "Please enter a question." : "请输入问题。");
    $("#question").focus();
    return;
  }
  const unsupported = /建筑师|设计师|architect|architects|designer/i.test(query);
  const matches = unsupported ? [] : relevantFacts(query);
  if (!matches.length) {
    state.answer = "";
    renderAnswer(query, [], state.language === "en" ? "No exact public record found. No confirmed public record is available for this question." : "暂无确切资料，公开资料中暂未找到这个问题的确切答案。");
    return;
  }
  renderAnswer(query, matches);
}

function setLanguage(language) {
  state.language = language;
  document.documentElement.lang = language === "en" ? "en" : "zh-CN";
  document.querySelectorAll("[data-lang]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.lang === language);
  });
  renderPlace();
  if (state.answer) answerQuestion();
}

function speakAnswer() {
  if (!state.answer) {
    $("#status").textContent = state.language === "en" ? "Ask a question first." : "请先生成一条讲解。";
    return;
  }
  if (!("speechSynthesis" in window)) {
    $("#status").textContent = state.language === "en" ? "Read-aloud is unavailable. Read the answer on screen." : "当前浏览器不支持朗读，请阅读文字回答。";
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(state.answer);
  utterance.lang = state.language === "en" ? "en-US" : "zh-CN";
  utterance.rate = 0.92;
  window.speechSynthesis.speak(utterance);
  $("#status").textContent = state.language === "en" ? "Reading the answer aloud." : "正在朗读回答。";
}

function toggleVoiceInput() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    $("#status").textContent = state.language === "en" ? "Voice input is unavailable. Type your question instead." : "当前浏览器不支持语音输入，请直接输入问题。";
    return;
  }
  const recognition = new Recognition();
  recognition.lang = state.language === "en" ? "en-US" : "zh-CN";
  recognition.interimResults = false;
  recognition.onstart = () => {
    $("#voice").classList.add("is-listening");
    $("#status").textContent = state.language === "en" ? "Listening…" : "正在听，请说话。";
  };
  recognition.onresult = (event) => {
    $("#question").value = event.results[0][0].transcript;
    answerQuestion();
  };
  recognition.onerror = () => {
    $("#status").textContent = state.language === "en" ? "Voice input failed. You can type instead." : "语音输入失败，请直接输入问题。";
  };
  recognition.onend = () => $("#voice").classList.remove("is-listening");
  recognition.start();
}

function clearAnswer() {
  $("#question").value = "";
  state.answer = "";
  $("#source-list").innerHTML = "";
  $("#answer-query").textContent = "";
  $("#answer").innerHTML = "<div class=\"empty-state\"><strong>" +
    (state.language === "en" ? "Ask about this place." : "请问这处建筑。") +
    "</strong><p>" + (state.language === "en" ? "Every answer shows its source and locator." : "每条回答都会显示来源标题、网址和事实定位。") + "</p></div>";
  $("#status").textContent = "";
}

function populatePlaces() {
  $("#place-select").innerHTML = guidePlaces.map((item) => "<option value=\"" + item.id + "\">" +
    escapeHtml(item.zh) + " · " + escapeHtml(item.en) + "</option>").join("");
  $("#place-select").addEventListener("change", (event) => {
    state.placeId = event.target.value;
    clearAnswer();
    renderPlace();
  });
}

function boot() {
  populatePlaces();
  document.querySelectorAll("[data-lang]").forEach((button) => {
    button.addEventListener("click", () => setLanguage(button.dataset.lang));
  });
  $("#ask").addEventListener("click", answerQuestion);
  $("#question").addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") answerQuestion();
  });
  $("#speak").addEventListener("click", speakAnswer);
  $("#voice").addEventListener("click", toggleVoiceInput);
  $("#clear").addEventListener("click", clearAnswer);
  renderPlace();
}

window.addEventListener("DOMContentLoaded", boot);
