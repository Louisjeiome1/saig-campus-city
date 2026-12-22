# 江岸印务台 · 设计稿批量印前检查

根据尺寸表和图片生成带裁切线、出血和物料标签的印刷 PDF。内置 10 份演示稿，按尺寸表分别使用 2、3 或 5 毫米出血。

## 启动

按[仓库说明](../README.md)安装运行依赖，也可在本目录的虚拟环境中执行 `python -m pip install -r requirements.txt`。启动 `python -B -X utf8 run.py --open`，打开[本机工作台](http://127.0.0.1:5029/)。

生成标签需要含中文字符的 TrueType 字体。若系统没有可用的默认字体，可在启动前将 `PRINT_FONT` 环境变量设为本机字体文件的完整路径。

## 试用与验证

- 先下载样稿，按 [sizes.csv](source/sizes.csv) 的表头填写编号、文件名、成品尺寸、出血和材质。使用 UTF-8 CSV，文件名应与 PNG 或 JPEG 匹配。
- 导入尺寸表和图片，检查裁切区域与有效分辨率，导出单张 PDF 或带印前清单的整批 ZIP。正式印刷前请按承印方要求核对尺寸、颜色与纸张。
- [exports](exports/) 包含 10 份示例 PDF。安装[测试依赖](../requirements-dev.txt)后在本目录执行 `python -B tests/test_press.py`，检查成品框、出血框、裁切线、标签、分辨率及渲染结果。
