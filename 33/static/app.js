/* Mark 印时间胶囊 · 全部逻辑在浏览器内完成，正文不经过服务器。 */

const stage = document.getElementById("stage");
const toastEl = document.getElementById("toast");
const footNote = document.getElementById("footNote");
const footMicro = document.getElementById("footMicro");
const langBtn = document.getElementById("langBtn");

const state = {
  lang: "zh",
  step: 0,
  answers: ["", "", "", ""],
  art: 0,
  letter: "",
  edited: false,
  draftSource: "",
  saving: false,
  opened: false,
  year: new Date().getFullYear(),
  passphrase: "",
  envelope: null,
  cardUrl: "",
};

const I18N = {
  zh: {
    footNote: "确认前，草稿只在当前页面保留",
    footMicro: "确认后在浏览器加密，服务器仅保存密文与随机编号",
  },
  en: {
    footNote: "Drafts live only in this page's memory · nothing is saved until you confirm",
    footMicro: "The server stores only ciphertext and a random ID · never your words, never your passphrase",
  },
};

const QUESTIONS = [
  {
    zh: {
      title: "十年后，你想在哪里生活？",
      hint: "可以是城市、房间，或者只是一个模糊的方向。",
      placeholders: ["在一间有落地窗的屋子里", "还在武汉，但换了条街", "在一个我现在想不到的地方"],
    },
    en: {
      title: "Where do you imagine yourself in ten years?",
      hint: "A city, a room, or just a direction.",
      placeholders: ["In a room with tall windows", "Still in Wuhan, on a new street", "Somewhere I can’t imagine yet"],
    },
  },
  {
    zh: {
      title: "现在的你，最想留住的是什么？",
      hint: "一个人、一段日子、一种感觉，都可以。",
      placeholders: ["和朋友们挤在一张桌上吃饭", "每周去一次江边", "现在这种什么都敢试的劲"],
    },
    en: {
      title: "What do you most want to hold on to right now?",
      hint: "A person, a season, a feeling.",
      placeholders: ["Dinner with everyone around one table", "Walking by the river every week", "This willingness to try anything"],
    },
  },
  {
    zh: {
      title: "有什么想提醒未来的你？",
      hint: "可以是担心，也可以是希望。",
      placeholders: ["别因为忙就不回家", "记得继续写点东西", "希望你已经不害怕那件事了"],
    },
    en: {
      title: "Anything you want to remind your future self?",
      hint: "A worry, or a hope.",
      placeholders: ["Don’t skip going home because you’re busy", "Keep writing", "I hope you’re no longer afraid of it"],
    },
  },
  {
    zh: {
      title: "最后，想对那时的自己说一句什么？",
      hint: "一句话就好，像隔着十年喊一声。",
      placeholders: ["辛苦了，也谢谢你", "慢慢来，别急", "我们真的做到了"],
    },
    en: {
      title: "One last thing to say to that person?",
      hint: "One sentence, like calling out across ten years.",
      placeholders: ["Thank you for not giving up", "Take your time", "We actually did it"],
    },
  },
];

const ART = [
  { name: "暖窗", nameEn: "Warm Window", image: "window" },
  { name: "长街", nameEn: "Long Street", image: "street" },
  { name: "远山", nameEn: "Far Hills", image: "hills" },
  { name: "江面", nameEn: "River", image: "river" },
  { name: "信封", nameEn: "Envelope", image: "envelope" },
  { name: "星光", nameEn: "Stars", image: "stars" },
];

function t(zh, en) {
  return state.lang === "zh" ? zh : en;
}

function esc(value) {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}

function toast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => { toastEl.hidden = true; }, 2600);
}

function setLang(lang) {
  state.lang = lang;
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  langBtn.textContent = lang === "zh" ? "EN" : "中文";
  footNote.textContent = I18N[lang].footNote;
  footMicro.textContent = I18N[lang].footMicro;
  render();
}

function progress(total, current) {
  const parts = [];
  for (let i = 0; i < total; i += 1) {
    const cls = i < current - 1 ? "done" : i === current - 1 ? "now" : "";
    parts.push(`<span class="${cls}"></span>`);
  }
  return `<div class="progress">${parts.join("")}</div>`;
}

function picture(kind) {
  return `<img src="${window.POSTCARDS[kind]}" alt="" width="1200" height="540">`;
}

function renderCover() {
  stage.innerHTML = `
    <section class="card cover">
      <div class="cover-art">
        ${picture("river")}
        <span class="art-credit">${t("AI 插画 · 江面", "AI artwork · River")}</span>
      </div>
      <div class="cover-content">
        <p class="date-line">${state.year} <span></span> ${state.year + 10}</p>
        <h1>${t("写给十年后的自己", "A letter to your future self")}</h1>
        <p class="lede">${t("想留住哪一天，哪一句话？花三分钟写下来，选一幅画，把它封进一张只有你知道口令的卡片。", "What do you want to remember ten years from now? Take three minutes to write it down, choose a picture and seal it with a passphrase.")}</p>
        <div class="row">
          <button class="primary" id="startBtn">${t("开始写这封信", "Start writing")}</button>
          <button class="quiet" id="howBtn">${t("看看怎么用", "How it works")}</button>
        </div>
      </div>
    </section>
  `;
  document.getElementById("startBtn").onclick = () => { state.step = 1; render(); };
  document.getElementById("howBtn").onclick = renderHow;
}

function renderHow() {
  stage.innerHTML = `
    <section class="card">
      <p class="eyebrow">${t("使用说明", "HOW IT WORKS")}</p>
      <h2>${t("三分钟，写一封只给自己看的信", "Three minutes, a letter only you can open")}</h2>
      <ol class="steps">
        <li>${t("回答四个小问题，可以跳过，也可以回头改。", "Answer four short questions. Skip any, or come back.")}</li>
        <li>${t("用你的原话整理信件，可以修改每一个字。", "We shape your own words into a letter. Edit anything.")}</li>
        <li>${t("选一张配图，设一个只属于你的口令。", "Pick an artwork and set a passphrase only you know.")}</li>
        <li>${t("预览并确认后，保存密文。你可以下载离线卡片。", "Confirm the preview to save the encrypted letter and download your card.")}</li>
      </ol>
      <div class="row end">
        <button class="quiet" id="backBtn">${t("返回", "Back")}</button>
        <button class="primary" id="goBtn">${t("开始", "Start")}</button>
      </div>
    </section>
  `;
  document.getElementById("backBtn").onclick = () => { state.step = 0; render(); };
  document.getElementById("goBtn").onclick = () => { state.step = 1; render(); };
}

function renderQuestion() {
  const index = Math.min(state.step, QUESTIONS.length) - 1;
  const question = QUESTIONS[index][state.lang];
  const value = state.answers[index] || "";
  stage.innerHTML = `
    <section class="card">
      ${progress(QUESTIONS.length, state.step)}
      <p class="eyebrow">${t("第 " + (index + 1) + " 问，共 " + QUESTIONS.length + " 问", "Question " + (index + 1) + " of " + QUESTIONS.length)}</p>
      <h2>${esc(question.title)}</h2>
      <p class="lede">${esc(question.hint)}</p>
      <textarea id="answerBox" aria-label="${esc(question.title)}" autocomplete="off" spellcheck="false" maxlength="300" placeholder="${esc(question.placeholders[0])}">${esc(value)}</textarea>
      <div class="word-meter">
        <span>${t("也可以从下面选一句", "Or use a suggestion below")}</span>
        <span id="answerCount"></span>
      </div>
      <div class="chips">
        ${question.placeholders.slice(1).map((text) => `<button class="chip" data-fill="${esc(text)}">${esc(text)}</button>`).join("")}
      </div>
      <div class="row between">
        <div class="choice-nav">
          <button class="quiet" id="previousBtn">${t(index === 0 ? "回首页" : "上一题", index === 0 ? "Home" : "Previous")}</button>
          <button class="quiet" id="skipBtn">${t("跳过", "Skip")}</button>
        </div>
        <button class="primary" id="nextBtn">${t("继续", "Continue")}</button>
      </div>
      <p class="hint keyboard-hint">${t("Ctrl + 回车继续，回车换行。", "Ctrl + Enter to continue. Enter for a new line.")}</p>
    </section>
  `;

  const box = document.getElementById("answerBox");
  box.focus();
  function updateAnswer() {
    state.answers[index] = box.value;
    document.getElementById("answerCount").textContent = box.value.length + " / " + box.maxLength;
    document.getElementById("skipBtn").hidden = Boolean(box.value.trim());
  }
  box.oninput = updateAnswer;
  updateAnswer();
  box.onkeydown = event => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) {
      event.preventDefault();
      document.getElementById("nextBtn").click();
    }
  };

  document.querySelectorAll(".chip").forEach((chip) => {
    chip.onclick = () => {
      const suggestion = chip.dataset.fill;
      const combined = box.value.trim() ? box.value.trimEnd() + "\n" + suggestion : suggestion;
      if (combined.length > box.maxLength) {
        toast(t("加上这句会超过 300 字，请先精简回答。", "Shorten your answer before adding this line."));
        return;
      }
      box.value = combined;
      updateAnswer();
      box.focus();
    };
  });

  document.getElementById("previousBtn").onclick = () => {
    state.answers[index] = box.value;
    state.step -= 1;
    render();
  };

  document.getElementById("skipBtn").onclick = () => {
    state.answers[index] = "";
    advance();
  };

  document.getElementById("nextBtn").onclick = () => {
    state.answers[index] = box.value.trim();
    advance();
  };
}

function advance() {
  if (state.step >= QUESTIONS.length) {
    if (!state.edited) buildLetter();
    state.step = 5;
  } else {
    state.step += 1;
  }
  render();
}

function buildLetter() {
  const [place, keep, remind, say] = state.answers.map(text => text.trim());
  const sentence = text => /[。！？….!?。”」’"）)]$/.test(text) ? text : text + t("。", ".");
  const pieces = [];
  if (place) {
    const standalone = /^(?:我|你|希望|如果|想|也许|会|不知道|I\b|You\b)/i.test(place);
    pieces.push(sentence(standalone ? place : t("十年后，我想象中的你" + (/^(还|依然|住|在|已经|正|也)/.test(place) ? "" : "在") + place, "In ten years, I picture you " + place)));
  }
  if (keep) {
    const standalone = /^(?:我|你|希望|如果|记得|请|别|I\b|You\b)/i.test(keep);
    pieces.push(sentence(standalone ? keep : t("现在最想留住的是" + keep, "What I want to hold on to is " + keep)));
  }
  if (remind) pieces.push(sentence(remind));
  if (say) pieces.push(sentence(say));
  state.letter = pieces.join("\n\n");
  state.draftSource = JSON.stringify(state.answers);
  state.edited = false;
}

function letterPaper() {
  const art = ART[state.art] || ART[0];
  return `
    <div class="paper-art">${picture(art.image)}<span class="art-credit">${t("AI 插画 · ", "AI artwork · ") + esc(t(art.name, art.nameEn))}</span></div>
    <div class="paper">
      <p class="to">${t("给十年后的我", "To my future self")}${state.year ? " · " + (state.year + 10) : ""}</p>
      <div class="body">${esc(state.letter)}</div>
      <p class="sign">${t("写于 ", "Written in ")}${state.year || t("从前", "the past")}</p>
      <div class="seal">MARK</div>
    </div>
  `;
}

function renderEdit() {
  const changed = state.edited && state.draftSource !== JSON.stringify(state.answers);
  stage.innerHTML = `
    <section class="card draft-editor">
      <div class="draft-copy">
      <h2>${t("看看是不是你想说的话", "Read it once, make it yours")}</h2>
      <details class="originals">
        <summary>${t("对照我的原话", "Review my answers")}</summary>
        ${state.answers.map((answer, i) => `
          <p><b>${esc(QUESTIONS[i][state.lang].title)}</b>${esc(answer || t("已跳过", "Skipped"))}</p>
        `).join("")}
      </details>
      <textarea id="letterBox" aria-label="${t("信件正文","Letter")}" autocomplete="off" spellcheck="false" maxlength="2400">${esc(state.letter)}</textarea>
      <div class="word-meter">
        <span>${t("可直接修改正文", "Edit your letter here")}</span>
        <span id="letterCount"></span>
      </div>
      ${changed ? `<p class="hint">${t("已保留手改稿。可按最新回答重新整理。", "Your edits are here. You can rebuild from the new answers.")}</p>
        <button class="quiet" id="rebuildBtn">${t("用新回答替换手改稿", "Replace edits with new answers")}</button>` : ""}

      <h3>${t("选择 AI 插画", "Choose AI artwork")}</h3>
      <div class="art">
        ${ART.map((item, index) => `
          <button class="${index === state.art ? "on" : ""}" data-art="${index}" aria-pressed="${index === state.art}" aria-label="${esc(t(item.name, item.nameEn))}">
            ${picture(item.image)}<span>${esc(t(item.name, item.nameEn))}</span>
          </button>
        `).join("")}
      </div>

      </div>
      <details class="draft-preview" ${matchMedia("(min-width: 901px)").matches ? "open" : ""}>
        <summary>${t("卡片预览", "Card preview")}</summary>
        <div id="draftCard">${letterPaper()}</div>
      </details>
      <div class="row between">
        <button class="quiet" id="backBtn">${t("回上一题", "Back")}</button>
        <button class="primary" id="nextBtn">${t("继续设置口令", "Set a passphrase")}</button>
      </div>
    </section>
  `;

  const box = document.getElementById("letterBox");
  const preview = document.getElementById("draftCard");
  const count = document.getElementById("letterCount");
  count.textContent = box.value.length + " / " + box.maxLength;
  box.oninput = () => {
    state.letter = box.value;
    state.edited = true;
    count.textContent = box.value.length + " / " + box.maxLength;
    preview.querySelector(".body").textContent = box.value;
  };
  if (changed) document.getElementById("rebuildBtn").onclick = () => {
    if (!confirm(t("将用新回答替换当前手改稿，继续吗？", "Replace your edits with the latest answers?"))) return;
    buildLetter();
    renderEdit();
  };

  document.querySelectorAll("[data-art]").forEach((button) => {
    button.onclick = () => {
      state.art = Number(button.dataset.art);
      preview.innerHTML = letterPaper();
      for (const option of document.querySelectorAll("[data-art]")) {
        option.classList.toggle("on", option === button);
        option.setAttribute("aria-pressed", String(option === button));
      }
    };
  });

  document.getElementById("backBtn").onclick = () => { state.step = QUESTIONS.length; render(); };
  document.getElementById("nextBtn").onclick = () => {
    state.letter = box.value.trim();
    if (!state.letter) {
      toast(t("先写一句话再继续吧。", "Write a line before continuing."));
      return;
    }
    state.step = 6;
    render();
  };
}

function bindPassphrase(box, action) {
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "reveal-pass";
  toggle.textContent = t("显示口令", "Show");
  toggle.setAttribute("aria-controls", box.id);
  toggle.onclick = () => {
    const reveal = box.type === "password";
    box.type = reveal ? "text" : "password";
    toggle.textContent = reveal ? t("隐藏口令", "Hide") : t("显示口令", "Show");
  };
  box.after(toggle);
  box.onkeydown = event => {
    if (event.key === "Enter" && !event.isComposing) action.click();
  };
  box.focus();
}

function renderProtect() {
  stage.innerHTML = `
    <section class="card">
      <p class="eyebrow">${t("最后一步 · 加上只有你知道的口令", "ONE LAST STEP · A PASSPHRASE ONLY YOU KNOW")}</p>
      <h2>${t("给这封信上一把锁", "Lock this letter")}</h2>
      <p class="lede">${t(
        "口令不会被保存，也不会出现在卡片或链接里。忘了口令，就再也打不开这封信。",
        "Your passphrase is never stored, never printed on the card, and never placed in the link. Forget it and the letter cannot be opened."
      )}</p>
      <div class="field">
        <label for="passBox">${t("口令（至少 6 个字符）", "Passphrase (at least 6 characters)")}</label>
        <input id="passBox" type="password" autocomplete="off" placeholder="${t("比如一句只有你懂的话", "A phrase only you would know")}">
      </div>
      <div class="row between">
        <button class="quiet" id="backBtn">${t("回改", "Back")}</button>
        <button class="primary" id="lockBtn">${t("预览这封信", "Preview the letter")}</button>
      </div>
    </section>
  `;
  const box = document.getElementById("passBox");
  bindPassphrase(box, document.getElementById("lockBtn"));
  document.getElementById("backBtn").onclick = () => { state.step = 5; render(); };
  document.getElementById("lockBtn").onclick = () => {
    const value = box.value;
    if (value.trim().length < 6) {
      toast(t("口令至少 6 个字符。", "Passphrase needs at least 6 characters."));
      return;
    }
    toastEl.hidden = true;
    state.passphrase = value;
    state.step = 7;
    render();
  };
}

function renderPreview(sealed) {
  stage.innerHTML = `
    <section class="card">
      <p class="eyebrow">${t(sealed ? "这封信已被打开" : "预览 · 确认后才会保存", sealed ? "THIS LETTER IS OPEN" : "PREVIEW · NOTHING IS SAVED YET")}</p>
      ${letterPaper()}
      <p class="hint">${sealed ? t("信件已在内存中解密，离开本页即清除。", "Decrypted in memory only. Leaving this page clears it.") : t("确认前，这封信只存在于当前页面。", "Until you confirm, this letter lives only on this page.")}</p>
      <div class="row ${sealed ? "end" : "between"}">
        ${sealed ? "" : `<button class="quiet" id="backBtn">${t("回改", "Back")}</button>`}
        <button class="primary" id="${sealed ? "closeBtn" : "sealBtn"}">${t(sealed ? "看完了" : "确认并保存", sealed ? "Done reading" : "Confirm and save")}</button>
      </div>
    </section>
  `;
  if (sealed) {
    document.getElementById("closeBtn").onclick = () => {
      state.letter = "";
      state.opened = false;
      renderOpen();
    };
    return;
  }
  document.getElementById("backBtn").onclick = () => { state.passphrase = ""; state.step = 6; render(); };
  document.getElementById("sealBtn").onclick = saveLetter;
}

async function deriveKey(passphrase, salt) {
  const encoder = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", encoder.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 120000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function toBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function encryptLetter() {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(state.passphrase, salt);
  const payload = JSON.stringify({ letter: state.letter, art: state.art, year: state.year });
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(payload));
  return {
    v: 1,
    salt: toBase64(salt),
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(cipher)),
  };
}

async function decryptLetter(envelope, passphrase) {
  const salt = fromBase64(envelope.salt);
  const iv = fromBase64(envelope.iv);
  const key = await deriveKey(passphrase, salt);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    fromBase64(envelope.data)
  );
  return JSON.parse(new TextDecoder().decode(plain));
}

function parseHash(hash) {
  const raw = hash.replace(/^#/, "");
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return null;
  const pad = (value) => value + "=".repeat((4 - (value.length % 4)) % 4);
  return { v: 1, salt: pad(parts[1]), iv: pad(parts[2]), data: pad(parts[3]) };
}

function clearPrivateText() {
  state.letter = "";
  state.passphrase = "";
  state.answers.fill("");
  state.draftSource = "";
  state.edited = false;
  state.opened = false;
}

async function saveLetter() {
  if (state.saving || state.step !== 7 || state.opened) return;
  if (!window.crypto?.subtle) {
    toast(t("请从本机入口或 HTTPS 网站打开，再试一次。", "Please open the local site or use HTTPS."));
    return;
  }
  state.saving = true;
  langBtn.disabled = true;
  stage.inert = true;
  const button = document.getElementById("sealBtn");
  button.textContent = t("正在加密…", "Sealing…");
  try {
    const envelope = await encryptLetter();
    const reply = await fetch("/api/seal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ envelope }),
      signal: AbortSignal.timeout(15000),
    });
    const result = await reply.json();
    if (!reply.ok || !result.ok || !result.id) throw new Error("Save failed");
    state.envelope = envelope;
    state.cardUrl = new URL("/c/" + result.id, location.origin).href;
    state.step = 8;
    clearPrivateText();
    render();
  } catch {
    button.textContent = t("确认并保存", "Confirm and save");
    toast(t("保存失败，草稿仍在。请检查本机服务后重试。", "Your draft is still here. Check the service and try again."));
  } finally {
    state.saving = false;
    langBtn.disabled = false;
    stage.inert = false;
  }
}

function phoneLink(url) {
  const target = new URL(url);
  return target.protocol === "https:" &&
    !/^(?:localhost|127\.|\[::1\]|0\.0\.0\.0)/i.test(target.hostname);
}

function renderCard(url) {
  const art = ART[state.art];
  const local = !phoneLink(url);
  stage.innerHTML = `
    <section class="card sealed">
      <p class="eyebrow">${t("信件已加密", "SEALED")}</p>
      <h2>${t("收好你的时间胶囊", "Keep your time capsule safe")}</h2>
      <div class="paper-art">
        ${picture(art.image)}
        <span class="art-credit">${t("AI 插画 · ", "AI artwork · ") + esc(t(art.name,art.nameEn))}</span>
      </div>
      <div class="field">
        <label for="linkBox">${local ? t("本机演示链接", "Link for this computer") : t("卡片链接", "Card link")}</label>
        <input id="linkBox" type="text" readonly value="${esc(url)}">
      </div>
      <p class="hint">${local
        ? t("启动本机服务时可用此链接。把离线卡片下载到自己的设备，关掉服务后也能凭口令打开。", "This link works on this computer while the service is running. Download a card to open it offline with your passphrase.")
        : t("请先在手机上试开链接，再把网址写入 NFC 标签。保存好你的口令。", "Test the link on your phone before writing it to an NFC tag. Keep your passphrase safe.")}</p>
      <div class="row">
        <button class="primary" id="backupBtn">${t("下载离线卡片", "Download offline card")}</button>
        <button class="quiet" id="copyBtn">${t("复制链接", "Copy link")}</button>
        <button class="quiet" id="qrBtn">${t("写入 NFC", "Write to NFC")}</button>
      </div>
      <div class="row between extra-actions">
        <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${t("用口令试开 ↗", "Try opening it ↗")}</a>
        <button id="newBtn">${t("再写一封", "Write another")}</button>
      </div>
    </section>
  `;
  document.getElementById("copyBtn").onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast(t("链接已复制。", "Link copied."));
    } catch {
      document.getElementById("linkBox").select();
      toast(t("请手动复制上面的链接。", "Please copy the link above."));
    }
  };
  document.getElementById("qrBtn").onclick = renderNfcHelp;
  document.getElementById("backupBtn").onclick = downloadOfflineCard;
  document.getElementById("newBtn").onclick = resetToStart;
}

async function downloadOfflineCard() {
  // 备份方案：把密文、样式和脚本全部内嵌进一个 HTML，服务停机后仍可双击打开。
  const envelope = state.envelope;
  if (!envelope) {
    toast(t("没有可备份的密文。", "Nothing to back up yet."));
    return;
  }
  const capsule = { v: 1, envelope };
  const styleNode = document.querySelector('link[rel="stylesheet"]');
  const cssSource = styleNode && styleNode.sheet
    ? Array.from(styleNode.sheet.cssRules).map((rule) => rule.cssText).join("\n")
    : "";
  let scriptSource = "";
  try {
    const reply = await fetch("/app.js", { cache: "no-store" });
    if (!reply.ok) throw new Error("app.js unavailable");
    scriptSource = (await reply.text()).replace(/<\/script/gi, "<\\/script");
  } catch (error) {
    toast(t("打包离线卡片失败，请确认服务正在运行。", "Could not build the offline card. Make sure the service is running."));
    return;
  }
  const safeCapsule = JSON.stringify(capsule).replace(/</g, "\\u003c");
  const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>Mark 印时间胶囊 · 离线卡片</title>
<style>${cssSource}</style>
</head><body>
<div id="app">
  <header class="top"><div class="brand"><span class="mark">M</span><span>Mark 印</span></div>
  <button id="langBtn" class="ghost" type="button">EN</button></header>
  <main id="stage"></main>
  <footer class="foot"><p id="footNote">信件只保存在这张卡片里</p>
  <p class="micro" id="footMicro">需要输入当年的口令才能打开</p></footer>
</div>
<div id="toast" class="toast" role="status" aria-live="polite" hidden></div>
<script>window.POSTCARDS = ${JSON.stringify(window.POSTCARDS)}; window.__CAPSULE__ = ${safeCapsule};</script>
<script>${scriptSource}</script>
</body></html>`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "mark-capsule-offline.html";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  toast(t("离线卡片已下载，双击即可打开。", "Offline card downloaded. Double-click to open it."));
}
function renderNfcHelp() {
  const hosted = phoneLink(state.cardUrl);
  const canWrite = hosted && "NDEFReader" in window;
  const byteCount = new TextEncoder().encode(state.cardUrl).length;
  stage.innerHTML = `
    <section class="card">
      <p class="eyebrow">${t("NFC 卡片", "NFC CARD")}</p>
      <h2>${t("把链接写进一张卡", "Put the link on a card")}</h2>
      <p class="lede">${hosted
        ? t("卡片只保存网址。打开信件仍要输入口令。", "The card stores a URL. You’ll still need the passphrase to open your letter.")
        : t("当前网址只供本机演示。手机写卡需要在可访问的 HTTPS 站点上封存信件，再使用该站点的链接。", "This link only works locally. For a phone, seal the letter on an HTTPS site your phone can reach and use that link.")}</p>
      <div class="nfcbox"><p>${t("网址记录 · ", "URL record · ")}${byteCount} ${t("字节", "bytes")}<br>
        <strong>${esc(state.cardUrl)}</strong></p>
      </div>
      <ol class="steps">
        <li>${t("用手机打开链接，确认能看到口令输入框。", "Check that the passphrase screen opens on your phone.")}</li>
        <li>${t("准备一张空白 NFC 标签。在支持写入的浏览器里点击写卡，或用手机写卡工具添加网址记录。", "Use a blank NFC tag. Tap Write here in a supported browser, or add a URL record in an NFC app.")}</li>
        <li>${t("将手机靠近标签。完成后移开，再碰一次，试着用口令打开。", "Hold your phone near the tag. Once written, tap it again and unlock your letter.")}</li>
      </ol>
      <p role="status" id="writeStatus"></p>
      <div class="row between">
        <button class="quiet" id="doneBtn">${t("返回卡片", "Back to card")}</button>
        ${canWrite ? `<button class="primary" id="writeBtn">${t("写入空白标签", "Write blank tag")}</button>` : ""}
      </div>
    </section>
  `;
  const controller = new AbortController();
  document.getElementById("doneBtn").onclick = () => {
    controller.abort();
    langBtn.disabled = false;
    render();
  };
  if (!canWrite) return;
  const write = document.getElementById("writeBtn");
  const status = document.getElementById("writeStatus");
  write.onclick = async () => {
    write.disabled = true;
    langBtn.disabled = true;
    status.textContent = t("请将手机靠近空白 NFC 标签。返回卡片可取消。", "Hold the phone near a blank tag. Go back to cancel.");
    try {
      await new NDEFReader().write(
        { records: [{ recordType: "url", data: state.cardUrl }] },
        { overwrite: false, signal: controller.signal }
      );
      status.textContent = t("链接已写入。请重新触碰卡片，核对打开的网址。", "Link written. Tap again to check the address.");
    } catch {
      status.textContent = t("写入未完成。请检查权限、标签容量和空白状态。", "Check permissions, available space and whether the tag is blank.");
      write.disabled = false;
    } finally {
      langBtn.disabled = false;
    }
  };
}

function renderOpen() {
  stage.innerHTML = `
    <section class="card">
      <p class="eyebrow">${t("一封等待被打开的信", "A LETTER WAITING TO BE OPENED")}</p>
      <h2>${t("输入当年设下的口令", "Enter the passphrase you set")}</h2>
      <p class="lede">${t(
        "口令正确才会解密。口令不会发送到任何地方，只在这台设备上使用。",
        "The letter opens only with the right passphrase. It is used on this device and never sent anywhere."
      )}</p>
      <div class="field">
        <label for="openPass">${t("口令", "Passphrase")}</label>
        <input id="openPass" type="password" autocomplete="off">
      </div>
      <div class="row end">
        <button class="primary" id="openBtn">${t("打开这封信", "Open the letter")}</button>
      </div>
      <p class="hint">${t("请妥善保管口令，遗失后无法找回信件。", "Without the passphrase the letter cannot be recovered.")}</p>
      <div class="row end">
        <button class="quiet" id="newBtn">${t("写一封新的信", "Write a new letter")}</button>
      </div>
    </section>
  `;
  const box = document.getElementById("openPass");
  const open = document.getElementById("openBtn");
  bindPassphrase(box, open);
  open.onclick = async () => {
    if (!box.value) return toast(t("请输入口令。", "Enter your passphrase."));
    open.disabled = true;
    const envelope = await loadEnvelope();
    if (!envelope) {
      open.disabled = false;
      toast(t("这封信暂时取不到，请确认链接完整，或服务是否已启动。", "This letter cannot be loaded. Check the link, or whether the service is running."));
      return;
    }
    try {
      const result = await decryptLetter(envelope, box.value);
      state.letter = result.letter;
      state.art = Number.isInteger(result.art) && ART[result.art] ? result.art : 0;
      state.year = Number.isInteger(result.year) ? result.year : null;
      state.opened = true;
      box.value = "";
      toastEl.hidden = true;
      state.step = 7;
      renderPreview(true);
    } catch (error) {
      open.disabled = false;
      toast(t("无法打开，请核对口令和卡片。", "Please check the passphrase and the card."));
    }
  };
  const writeNew = document.getElementById("newBtn");
  if (window.__CAPSULE__) writeNew.parentElement.remove();
  else writeNew.onclick = resetToStart;
}

async function loadEnvelope() {
  if (window.__CAPSULE__ && window.__CAPSULE__.envelope) {
    return window.__CAPSULE__.envelope;
  }
  const match = location.pathname.match(/\/c\/([A-Za-z0-9]+)\/?$/);
  if (!match) {
    return parseHash(location.hash);
  }
  try {
    const reply = await fetch("/api/open/" + encodeURIComponent(match[1]), { cache: "no-store" });
    if (!reply.ok) return null;
    const payload = await reply.json();
    return payload.ok ? payload.envelope : null;
  } catch (error) {
    return null;
  }
}

function resetToStart() {
  clearPrivateText();
  state.envelope = null;
  state.cardUrl = "";
  state.year = new Date().getFullYear();
  state.art = 0;
  state.step = 0;
  if (location.pathname.includes("/c/") || parseHash(location.hash)) location.href = "/";
  else render();
}

function render() {
  toastEl.hidden = true;
  window.scrollTo(0,0);
  if (window.__CAPSULE__) {
    footNote.textContent = t("离线加密卡片", "Encrypted offline card");
    footMicro.textContent = t("在这台设备上用口令打开", "Use your passphrase on this device");
  } else if (state.opened || state.step === 8 || location.pathname.includes("/c/")) {
    footNote.textContent = t("请单独保管口令", "Keep the passphrase separate");
    footMicro.textContent = t("链接中只包含随机编号", "The link contains only a random ID");
  } else {
    footNote.textContent = I18N[state.lang].footNote;
    footMicro.textContent = I18N[state.lang].footMicro;
  }
  if (state.opened) return renderPreview(true);
  if (location.pathname.includes("/c/") || window.__CAPSULE__ || parseHash(location.hash)) {
    renderOpen();
    return;
  }
  if (state.step === 0) return renderCover();
  if (state.step >= 1 && state.step <= QUESTIONS.length) return renderQuestion();
  if (state.step === 5) return renderEdit();
  if (state.step === 6) return renderProtect();
  if (state.step === 7) return renderPreview(false);
  if (state.step === 8) return renderCard(state.cardUrl);
  return renderCover();
}

langBtn.onclick = () => setLang(state.lang === "zh" ? "en" : "zh");

window.addEventListener("hashchange", () => {
  if (state.opened) clearPrivateText();
  render();
});
window.addEventListener("pagehide", () => {
  if (state.opened) {
    clearPrivateText();
    renderOpen();
  }
});

footNote.textContent = I18N[state.lang].footNote;
footMicro.textContent = I18N[state.lang].footMicro;
render();
