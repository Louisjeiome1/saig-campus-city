# 图片标识与版权自查

在本机检查 PNG、JPEG 和 WebP 的可见文字与隐式标识，记录作品来源，导出 CSV 台账。每次最多选择 20 张静态图片，每张上限 16 MB。

## 启动

按[仓库说明](../README.md)安装依赖。单独运行本题时，在本目录的 Python 虚拟环境中执行以下命令。

```powershell
python -m pip install -r requirements.txt
python -B -X utf8 run.py --open
```

默认地址为 [127.0.0.1:5025](http://127.0.0.1:5025/)。Windows 也可双击 `启动.cmd`。中文 OCR 依赖 Windows 的简体中文识别组件，缺少组件时页面提示人工复核。

## 试用

1. 选择本地绘制的样图，放大查看文字，并从“画面标识”区记录人工复核结果。
2. 点“登记素材来源”，填写作品名称、作者与出处、用途、授权情况和凭证。点击“保存本地登记”，在“来源台账”核对记录并导出 CSV。
3. 在隐式标识页查看图片元数据。仅在有权首次标注时选择生成属性，填写提供者、编号并确认。程序生成独立副本，逐像素回读后提供下载。已有标识或复杂凭证会触发写入保护。

## 数据和判断范围

服务在本机内存处理图片。登记记录按原始文件的 SHA-256 保存到当前浏览器的 `localStorage`，再次登记同一文件会更新记录。更改端口或浏览器会使用独立存储。清理站点数据前可导出 CSV。

识别结果仅提示画面文字和元数据线索。文字可能漏读，来源与授权需对照原始凭证人工判断。

## 测试

安装根目录的 `requirements-dev.txt` 后，在本目录执行以下命令。

```powershell
python -B test_metadata.py
python -B test_browser.py
python -B test_samples.py
```

`test_browser.py` 使用 Chrome、随机本机端口与独立浏览器环境，检查样图、保存、重开、更新、CSV 导出、图片切换和副本回读。`test_samples.py` 需要 Windows 中文字体与简体中文 OCR。
