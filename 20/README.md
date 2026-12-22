# SAIG #20 · 陶仙居门店海报和图文

门店海报、菜单和小红书图文工作台。两张 A2 竖版海报、一张菜单图和六张图文都提供可编辑 SVG 源稿、
来源登记和 AI 生成标识。

## 启动

Windows 双击 `启动.cmd`，或在 #20 目录运行：

```powershell
python -B run.py --open
```

页面只监听 `127.0.0.1`，不需要联网。默认端口为 `5020`，被占用时用 `--port 5021`。

## 交付内容

| 类别 | 文件 | 规格 |
|---|---|---|
| 海报 A · 午市 | `deliverables/poster-a2-01.pdf` | A2 竖版 420 × 594 mm |
| 海报 B · 晚市 | `deliverables/poster-a2-02.pdf` | A2 竖版 420 × 594 mm |
| 菜单图 | `deliverables/menu.pdf` | A2 竖版 420 × 594 mm，八道演示菜 |
| 小红书图文 | `deliverables/xiaohongshu-01.png` 至 `xiaohongshu-06.png` | 1080 × 1440 px |
| 可编辑源稿 | `source/*.svg` | 9 份，含海报、菜单和六张图文 |
| 整包 | `deliverables/saig-20-visual-kit.zip` | PDF、PNG、SVG 和插画 |

## 重新生成

```powershell
python -B tools/draw_art.py
python -B tools/build_assets.py
```

重新生成时先安装仓库根目录的 `requirements-dev.txt`，并使用 Windows 的楷体、微软雅黑和微软雅黑粗体。运行展示页面只需要 Python 标准库。

`tools/draw_art.py` 沿用 #17 的菜品和 #19 的街景绘制逻辑。`tools/build_assets.py` 输出带内嵌插画的 SVG、印刷文件、演示图、自查记录和 ZIP。ZIP 保留仓库内的相对目录结构，解压后可按 `deliverables/source-manifest.csv` 找到对应的源稿。

## 测试

```powershell
python -B tests/test_assets.py
python -B tests/run_ui.py
```

第一条检查 PDF 物理尺寸、图文像素、AI 标识、风险词、文件差异和 ZIP 结构，共 8 项。
第二条启动本地服务，用 Chrome 无头浏览器验证海报下载、SVG 下载、放大预览、菜单下载和手机图文下载，
输出 5 张关键截图到 `evidence/`。

## 数据与边界

- 八道菜名称和价格沿用 #17 的虚构菜单，仅用于演示。
- 菜品和门店插画由本团队原创脚本绘制，未使用照片、明星或第三方肖像。
- 所有成品和 SVG 源稿均含“AI 生成示意 · 非门店实拍”标识。
- A2 PDF 为单页 RGB 文件，未做 CMYK 转换和印刷厂拼版，正式印刷前需要印厂复核。
- 门店地址、营业时间和联系方式均为虚构，发布前需要门店确认。
