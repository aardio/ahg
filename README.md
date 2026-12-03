# 红果桌面客户端

本项目是使用 [aardio 编程语言](https://www.aardio.com/) 实现的红果非官方 Windows 短剧客户端，全部源代码由 [AA(aardio autos)](https://aau.cn/) 自主编写。支持首页、热播榜、搜索、分集播放和扫码登录；观看记录和续播进度留在本机，可关闭或清空，无跨设备同步。

## 从源码运行

[**» 点这里直接下载本项目 ZIP 压缩包**](https://github.com/aardio/ahg/archive/refs/heads/main.zip)

解压 ZIP 后，请使用 aardio 打开 [`default.aproj`](default.aproj)，按 <kbd>F5</kbd> 运行，按 <kbd>F7</kbd> 编译到 `dist/Hongguo.exe`。建议先更新 aardio 和 mpvPlayer 扩展库。发布后为独立 EXE ，不需要再安装其他依赖。


推荐用 Git 检出本项目，可随时更新。如果不会用 Git，可在 aardio 中运行下面的代码检出本项目：

```aardio 
import process.git;
var git = process.git("~/project/");

print("正在检出源码")
print(git("clone","https://github.com/aardio/ahg.git"));
raw.execute("~/project/ahg/default.aproj")
```

更新源码：

```aardio 
import process.git;
var git = process.git("~/project/ahg");
print("正在更新")
print(git("pull"));
```

## 运行截图

![](./screenshots/2.png)

## 许可证与版权

- **本项目任何与红果有关的源代码仅供技术研究，如有侵权，告知即删。** 任何涉及红果的功能请严格遵守红果官方要求。**利用、研究、运行本项目与红果有关的开源代码您必须自行承担全部风险与后果（本作者未有任何明示或暗示的保证，一切后果概与本作者无关，如不同意，请不要使用）**。本项目不是红果短剧官方产品，也未获其背书。代码许可不授予剧集、海报、商标等内容权利，也不授予平台访问权限；请仅使用有权访问的内容。
- **本项目原创 aardio 源码**：对项目作者有权授权、且不受第三方许可约束的部分，可任选 [The Unlicense](UNLICENSE)（公共领域奉献）或《aardio 开源代码许可证》（见 aardio 安装目录下的 `docs/README/LICENSE.MD`）。例如 [`mp4.aardio`](lib/hongguo/media/mp4.aardio) 可单独取用，不依赖红果服务或 libmpv 。
- **上游移植**：部分协议代码和测试向量移植自 [openhongguo](https://github.com/beilunyang/openhongguo)，保留原有署名、修改说明和 [Apache License 2.0](licenses/openhongguo-Apache-2.0.txt)，不适用上述双许可。上游 README 另有非商用声明；如拟商用这些移植部分，请先向上游确认。
- **libmpv**：项目源码不附带 libmpv 的源码或 DLL；按当前工程发布时，`mpvPlayer` 会把 GPLv3 版 `libmpv-2.dll` 嵌入程序，运行时释放并加载。扩展库自带 `LICENSE` 和 `NOTICE.txt`，分发时应保留，不要只依赖运行时解包。发行这种 EXE 时，GPLv3 所覆盖的组合程序按 GPLv3 分发，并提供与发行版本匹配的完整对应源码（包括所需构建脚本）。这不改变独立原创模块单独取用时的授权。

## 鸣谢

- [beilunyang/openhongguo](https://github.com/beilunyang/openhongguo)：部分协议实现与测试向量的来源。
- [aston314/hongguo-tv](https://github.com/aston314/hongguo-tv)：榜单、官网数据和账号流程的参考。
- [zfdang/hongguo-open-player](https://github.com/zfdang/hongguo-open-player) 和 [yangbin1322/hongguo-player](https://github.com/yangbin1322/hongguo-player)：播放兼容性问题的排查参考。
- 感谢 [mpv](https://github.com/mpv-player/mpv)、[FFmpeg](https://github.com/FFmpeg/FFmpeg) 和 [shinchiro 的 Windows 构建](https://github.com/shinchiro/mpv-winbuild-cmake) 的维护者。
