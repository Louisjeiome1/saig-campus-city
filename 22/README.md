# 江岸老街文创图案设计助手

SAIG 第 22 题交付。工具面向江岸老街的文创打样，提供 3 套原创几何矢量图案，并自动套用到明信片、帆布袋、冰箱贴三种载体，交付 9 个独立印刷 PDF、3 份 SVG 可编辑源稿、素材来源登记和 AI 标识检查。

## 启动

在 22/ 目录运行：

    python walk.py

浏览器打开 http://127.0.0.1:5222/。也可以直接打开 index.html，静态预览和源稿下载仍可使用。

## 交互内容

- 图案库提供「江面回声」「码头印记」「纸灯影」三套原创几何纹样。
- 主题编辑可以修改主标题、副标题和印刷底色，实时更新打样台与输出缩略图。
- 载体输出可以切换明信片、帆布袋和冰箱贴的比例与尺寸信息。
- 完整输出区固定展示 9 个 PDF，文件均包含 3mm 出血、TrimBox、BleedBox 和 AI 标识元数据。
- 当前 SVG 源稿可下载，源稿含 data-ai-assisted=true metadata，保留可编辑的几何图形和文字。
- 素材来源登记表位于 source/source-manifest.csv，同步提供 source/source-manifest.json。

## 设计边界

图案只使用本项目内置的圆、线、矩形、波形路径和文字。纹样表达水纹、码头节拍、纸灯光影等抽象感受，不描摹或虚构江岸老街的历史建筑细节。页面中保留显式标识「AI 辅助生成 · 矢量重绘」，SVG metadata 与 PDF 文档信息记录隐式标识。

## 交付文件

- index.html、style.css、app.js：桌面和手机自适应界面。
- source/*.svg：3 份可编辑原创源稿。
- source/source-manifest.csv、source/source-manifest.json：素材来源登记。
- exports/*.pdf：9 个独立印刷 PDF。
- screenshots/*.png：5 张界面验收截图。
- video_generation_note.md：视频生成说明。当前交付采用静态网页和文件验收路径，没有生成 3–5 分钟视频文件，说明中列出可复现的演示流程和结果。
- tests/test_delivery.py：交付完整性与 PDF 盒子检查。
- walk.py：本地静态服务器。

## 测试

    python tests/test_delivery.py

需要重新生成随附的 9 份 PDF 时，在本目录执行 `python build_pdfs.py`。

测试会检查 9 个 PDF、3 个 SVG、来源登记条目、页面关键交互文本、MediaBox / TrimBox / BleedBox，以及 3mm 出血设置。测试不会生成截图、视频或修改交付文件。
