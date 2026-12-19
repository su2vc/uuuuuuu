# uu · 个人页面集合

[访问站点](https://7uuuuuuu.cn/)

一个仓库、一个密码入口、多个独立设计的页面。不同密码进入对应页面，游戏纪念册是其中一个页面模块。

前端工程位于 [`demo/`](./demo/)，沿用现有目录以兼容部署。页面配置集中在 [`pageRegistry.js`](./demo/src/app/pageRegistry.js)，新增页面步骤见 [架构与扩展说明](./docs/architecture.md)。

[OSS 接入与费用核对](./docs/oss-costs.md)列出了两个页面各自的存储位置、读写次数、打包命令与查账方法。

项目以有辨识度的前端设计与交互体验为核心，视觉与动效方向见 [UI 与动效设计参考](./docs/ui-motion-reference.md)。

旅行手帐入口密码为 `1225`，支持地图选区和多天图文视频日记。正式站点用独立管理密码登录后读写私有 OSS，本地开发服务器默认提供临时预览，刷新或退出后清空，具体能力与数据边界见 [旅行手帐说明](./demo/src/pages/travel-journal/README.md)。

```sh
cd demo
npm ci
npm run dev
```

校验：`npm run build`，再运行 `npm test`。
