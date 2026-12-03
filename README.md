# 看山陪读 · Reading Assistant

从知乎风格的推荐首页选一篇文章，点正文右下角的刘看山，就能从正在读的段落进入双页阅读，调整字号、查看重点，或逐句跟读。

**[下载离线包 · Reading-Assistant.zip](https://github.com/DumanHaoqian/Reading-Assistant/releases/latest/download/Reading-Assistant.zip)**　·　[查看版本记录](https://github.com/DumanHaoqian/Reading-Assistant/releases)

## 第一次使用

1. 将 ZIP 保存到电脑。Windows 右键选「全部解压」，macOS 双击解压，Linux 选「提取到此处」。
2. 打开解压出的 `Reading-Assistant` 文件夹，双击 **`index.html`**。只要有现代浏览器就能运行，无需安装 Node.js、Python，无需知乎账号或 API Key。
3. 在推荐页点「阅读全文」原地展开，或点标题进入正文页。v0.3.0 新增 100 篇，推荐列表累计收录 **200 篇**（158 篇回答、42 篇专栏）。列表中也保留了 D-OPSD 技术回答、苏洋《2022 岁末总结》、ATR 双语文章和鲁迅《我们现在怎样做父亲》四篇原有样本。正文页左上角的知乎标志可以带你回到推荐首页。
4. 在正文页点右下角的**陪读**进入书页。左页书眉显示文章名，右页显示作者。拖动页码旁的进度条可以跳页，也可以用 **← / →** 翻页、**− / +** 调字号。开启「跟读」后，用 **↑ / ↓** 逐句移动。「返回原文」会回到对应段落。
5. 在书页点**刘看山 → 设置刘看山**。在「换装」里选**围巾**或**马甲**即可试穿，选**原样**就能脱下。用 **− / +** 每次调整 25 个百分点（75%–300%），点**左右镜像**切换朝向。选好的穿搭会自动保存，回到原文、推荐首页或打开其他文章时都会沿用。要换一篇文章，回到原文页点「样本」，按标题或作者搜索。

共 **204 篇**可离线阅读。推荐流的 200 篇保留了正文中 842 处插图；配图、封面及桌宠动画都从本地加载。作者主页、原站搜索等外部链接需要联网。可用 `index.html?sample=d-opsd` 直接进入技术回答，或加上 `&reader=1` 直接打开双页陪读。

在推荐页、正文页和双页陪读中，行内公式、独立公式和表格中的公式都支持离线排版。可打开《如何评价基于流的生成模型？以及与GAN，VAE的差异？》，对照查看两种阅读布局里的分式和上下标。

## 在书页里选阅读样式

书页顶部可以直接切换样式。第一次进入使用浅色纸面的**彩字批注**，之后沿用当前浏览器里上次的选择。

| 样式 | 书页效果 |
| --- | --- |
| 原文 | 依照作者的排版阅读，关闭整页辅助标注。 |
| 词首色块 | 词首加粗和短语底色可分别开关。中英文词首比例可分别在 10%–80% 之间调整，也可把词首放大到 1.1 倍。 |
| 彩字批注 | 青色标概念，赭金色标观点或结果，玫瑰色标条件或限制。「样式设置」里可单独关闭字号变化和波浪线。 |

顶部的月亮按钮可手动切换深浅纸面，两种辅助样式分别记住配色。书页根据字号变化重新分页，并对准原来的阅读位置。整页标注在本地生成，使用中文分词、随书提供的关键词和句内规则。数学公式、表格和代码保留原排版。

## 用阅读尺记住读到哪一句

- 打开书页的 **阅读尺 → 四色**，点正在读的句子。当前这一页的文字分区会铺上粉、黄、橙、薄荷绿，页边把手指向所选句。拖动把手可换句，键盘聚焦把手后也可按 **↑ / ↓**。想减少颜色时，可以调淡、选单色或选**仅定位**。
- 在**四色**或**单色**模式里，**字底提亮**只作用于当前句。关键判断、数量等词组的底色更亮，条件词组稍亮。默认选**柔和**，可以换成**明显**或**关**。选项保存在当前浏览器，词组随离线包提供。
- 要回来读，打开同一篇文章，选 **阅读尺 → 接着读**。每篇文章各存一个句子位置，换字号或改用窄屏后仍可定位。书签保存在当前浏览器。
- 想回想这一节讲了什么，点 **刘看山 → 读后自查**。可以在心里作答，也可以直接点 **继续阅读** 回到原处。

## 安装到自己的电脑（可选）

如果要经常使用，可在**完整解压之后**按下面的方式安装。安装程序只写入当前用户目录，并用默认浏览器打开页面。装好后可以移走下载包。

| 系统 | 如何安装 | 下次从哪里打开 |
| --- | --- | --- |
| Windows 10 / 11 | 打开 `install` 文件夹，双击 `Install-Windows.cmd` | 开始菜单中搜索 **Reading Assistant** |
| macOS | 打开 `install` 文件夹，双击 `Install-macOS.command` | Finder 按 **⌘⇧G**，输入 `~/Applications`，打开 **Reading Assistant.app** |
| Linux 桌面 | 在包含 `index.html` 的目录打开终端，运行 `sh install/install-linux.sh` | 应用菜单中搜索**看山陪读** |

**更新**：下载并解压新版本，再运行同一系统的安装程序。只用便携版的队友可以直接打开新包里的 `index.html`。字号和阅读进度保存在当前浏览器中，切换浏览器、文件位置或服务地址可能会看到一套新的记录。

**卸载**：Windows 删除 `%LOCALAPPDATA%\ZhihuReadingAssistant` 和开始菜单目录（Win+R 输入 `shell:programs`）中的 `Reading Assistant.url`。macOS 把 `~/Applications/Reading Assistant.app` 移到废纸篓。Linux 在 `$XDG_DATA_HOME`（默认 `~/.local/share`）中删除 `zhihu-reading-assistant` 目录和 `applications/zhihu-reading-assistant.desktop`。便携版只需删除解压目录。

## 从源码运行或部署

负责改代码的队友可克隆仓库，也可以从 GitHub 下载源码 ZIP 并解压。[下载 main 源码](https://github.com/DumanHaoqian/Reading-Assistant/archive/refs/heads/main.zip)

```sh
git clone https://github.com/DumanHaoqian/Reading-Assistant.git
cd Reading-Assistant
```

直接打开仓库根目录的 `index.html` 就能预览修改。若需要固定的本地网址，在包含 `index.html` 的目录运行以下一条命令（需要 Python 3）。

| 系统 | 启动命令 |
| --- | --- |
| Windows | `py -3 -m http.server 8746 --bind 127.0.0.1`（若系统使用 `python` 命令，将 `py -3` 换成 `python`） |
| macOS / Linux | `python3 -m http.server 8746 --bind 127.0.0.1` |

在**运行命令的那台电脑**打开 [本地演示](http://127.0.0.1:8746/index.html)。演示期间保持终端开启，结束时按 **Ctrl+C**。如果端口被占用，把命令和网址里的 `8746` 同时换为 `8747`。

要部署到已有的静态网站，将离线包解压，把 `Reading-Assistant/` **里面的内容**按原目录结构放入站点目录即可。例如放在 `/demo/` 下，入口就是 `/demo/index.html`。

## 给队友打包或发布更新

| 方式 | 操作 | 结果 |
| --- | --- | --- |
| GitHub 一键打包 | 打开 [Package demo](https://github.com/DumanHaoqian/Reading-Assistant/actions/workflows/package.yml)，点 **Run workflow**，选分支并运行（需要仓库写权限） | 任务成功后，从本次运行的 **Artifacts** 下载 `Reading-Assistant.zip` |
| 本地打包 | 在**源码仓库根目录**运行 `python3 scripts/package-demo.py`。Windows 可用 `py -3 scripts/package-demo.py` 或 `python scripts/package-demo.py` | 得到 `dist/Reading-Assistant.zip`，可直接发给队友；只用 Python 3 标准库 |
| 发布给全队 | 先推送代码，再用 `git tag -a <新版本号> -m "发布离线包"` 和 `git push origin <新版本号>` 发布。把两处 `<新版本号>` 换成同一个以 `v` 开头、尚未使用的版本号 | GitHub 自动打包，在 Windows、macOS、Linux 检查安装，然后创建 Release；页首下载链接会指向新版本 |

## 常见问题

- **打开后只有文字、图片消失或点陪读没有反应**：先退出压缩包预览，完整解压后再打开 `index.html`。确认 `assets/`、`reader.js` 和 `index.html` 在同一层。若默认程序是编辑器，右键文件，选择用浏览器打开。
- **公司电脑限制安装脚本**：直接双击解压后的 `index.html` 即可使用全部阅读功能。若浏览器也限制本地文件，可用上面的本地服务方式。
- **macOS 解压后脚本没有执行权限**：在解压出的 `Reading-Assistant` 文件夹打开终端，运行 `sh install/Install-macOS.command`。Linux 的 `sh` 命令同样不依赖解压工具保留可执行位。
