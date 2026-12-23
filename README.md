# ValoPlant 战术板

无畏契约（VALORANT）的网页战术板。摆特工、画烟、画箭头，分回合播放；按一下 `S`，平面地图会立成一座能转、能放大的沙盘。

**[打开就能用](https://qiuqiunb666.github.io/valoplant-tactic-board/)**，不用登录，手机也能开。

![18 张地图的立体沙盘](docs/sandtable.jpg)

## 能做什么

- **排战术**：18 张地图、30 个特工，技能、武器、箭头、文字都能往图上放
- **立体沙盘**：棋子、烟、箭头跟着地图一起立起来，播放时人沿着箭头走。墙和箱子的高低是照俯视图估的，不是游戏实测
- **带走**：存高清图、录视频、用链接分享整套战术
- **查点位**：按地图看公共 Lineup
- **AI 教练**：填你自己的接口密钥才能用

## 本地跑

纯静态网页，没有构建步骤：

```bash
python3 -m http.server 8000
```

然后打开 `http://localhost:8000`。根目录是主页，战术板在 `board/`。

## 版权

代码用 MIT 许可。这个项目最早是照着 [valoplant.gg](https://valoplant.gg) 复刻的，代码是重新写的，和他们没有关联。

地图、特工、技能等素材属于 Riot Games。

> ValoPlant 战术板 was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.
