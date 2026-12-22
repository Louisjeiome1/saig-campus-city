"use strict";

const posters = [
  {
    file: "poster-a2-01.pdf",
    preview: "assets/preview/poster-a2-01.png",
    title: "海报 A · 午市",
    subtitle: "鱼籽炸酱面 · 420 × 594 mm",
    source: "source/poster-a2-01.svg",
  },
  {
    file: "poster-a2-02.pdf",
    preview: "assets/preview/poster-a2-02.png",
    title: "海报 B · 晚市",
    subtitle: "下班来碗面 · 420 × 594 mm",
    source: "source/poster-a2-02.svg",
  },
];

const social = [
  ["xiaohongshu-01", "下班后来碗面", "一餐留给自己"],
  ["xiaohongshu-02", "先把这一碗拌匀", "让每根面条都裹上酱"],
  ["xiaohongshu-03", "今天吃点热的", "堂食和打包都可"],
  ["xiaohongshu-04", "口味自己选", "不辣 / 微辣 / 香辣"],
  ["xiaohongshu-05", "一碗面的时间", "也可以配一份小菜或一杯饮品"],
  ["xiaohongshu-06", "来店里坐坐", "具体价格以门店为准"],
];

const sources = [
  ["source/poster-a2-01.svg", "poster-a2-01.svg · 海报 A"],
  ["source/poster-a2-02.svg", "poster-a2-02.svg · 海报 B"],
  ["source/menu.svg", "menu.svg · 菜单图"],
  ["source/xiaohongshu-01.svg", "xiaohongshu-01.svg · 图文 1"],
  ["source/xiaohongshu-02.svg", "xiaohongshu-02.svg · 图文 2"],
  ["source/xiaohongshu-03.svg", "xiaohongshu-03.svg · 图文 3"],
  ["source/xiaohongshu-04.svg", "xiaohongshu-04.svg · 图文 4"],
  ["source/xiaohongshu-05.svg", "xiaohongshu-05.svg · 图文 5"],
  ["source/xiaohongshu-06.svg", "xiaohongshu-06.svg · 图文 6"],
];

function link(href, label, className = "btn alt") {
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = "";
  anchor.className = className;
  anchor.textContent = label;
  return anchor;
}

function posterCard(item) {
  const article = document.createElement("article");
  article.className = "poster-card";
  const preview = document.createElement("a");
  preview.className = "poster-frame";
  preview.href = item.preview;
  preview.setAttribute("aria-label", `放大查看${item.title}`);
  const image = document.createElement("img");
  image.src = item.preview;
  image.alt = `${item.title}预览`;
  preview.append(image);
  const body = document.createElement("div");
  body.className = "asset-body";
  const title = document.createElement("h3");
  title.textContent = item.title;
  const subtitle = document.createElement("p");
  subtitle.className = "muted";
  subtitle.textContent = item.subtitle;
  const actions = document.createElement("div");
  actions.className = "actions";
  actions.append(link(item.file, "下载 PDF"), link(item.source, "下载 SVG"));
  body.append(title, subtitle, actions);
  article.append(preview, body);
  return article;
}

function socialCard(item) {
  const article = document.createElement("article");
  article.className = "social-card";
  const image = document.createElement("img");
  image.src = `assets/preview/${item[0]}.png`;
  image.alt = `小红书图文预览：${item[1]}`;
  image.loading = "lazy";
  const body = document.createElement("div");
  body.className = "asset-body";
  const title = document.createElement("h3");
  title.textContent = item[1];
  const subtitle = document.createElement("p");
  subtitle.className = "muted";
  subtitle.textContent = item[2];
  const actions = document.createElement("div");
  actions.className = "actions";
  actions.append(
    link(`deliverables/${item[0]}.png`, "下载 PNG"),
    link(`deliverables/${item[0]}.pdf`, "PDF"),
    link(`source/${item[0]}.svg`, "SVG"),
  );
  body.append(title, subtitle, actions);
  article.append(image, body);
  return article;
}

document.querySelector("#poster-list").replaceChildren(...posters.map(posterCard));
document.querySelector("#social-list").replaceChildren(...social.map(socialCard));
document.querySelector("#source-list").replaceChildren(
  ...sources.map(([href, label]) => {
    const anchor = link(href, label, "source-link");
    return anchor;
  }),
);

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((item) => {
      item.classList.toggle("is-active", item === tab);
      item.setAttribute("aria-selected", item === tab ? "true" : "false");
    });
    document.querySelectorAll(".panel").forEach((panel) => {
      panel.classList.toggle("is-active", panel.id === tab.dataset.tab);
    });
  });
});

const dialog = document.createElement("dialog");
dialog.className = "lightbox";
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});
const dialogImage = document.createElement("img");
dialogImage.alt = "";
const dialogClose = document.createElement("button");
dialogClose.className = "lightbox-close";
dialogClose.textContent = "关闭";
dialogClose.addEventListener("click", () => dialog.close());
dialog.append(dialogImage, dialogClose);
document.body.append(dialog);
document.querySelectorAll(".poster-frame").forEach((frame) => {
  frame.addEventListener("click", (event) => {
    event.preventDefault();
    dialogImage.src = frame.href;
    dialogImage.alt = frame.querySelector("img").alt;
    dialog.showModal();
  });
});
