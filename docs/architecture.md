# 架构与页面扩展

采用一个 Git 仓库、一个前端应用、多个页面模块。密码负责选择页面，页面自行拥有内容、布局和内部交互。新增页面放进当前仓库的 `demo/src/pages/`，不需要另建仓库或在子目录初始化 Git。

## 目录职责

```text
demo/
  src/
    main.jsx                   # React 启动与公共样式
    app/
      App.jsx                  # 入口、页面装载、浏览器导航
      pageRegistry.js          # 页面 id、名称、密码、开放开关、加载函数
      pageAccess.js            # 当前解锁状态是否匹配目标页面
      global.css               # 站点基础样式和加载状态
    themes/                    # 全站主题、节日时间、共享色板与公开配置
    entry/
      EntryGate.jsx            # 共用密码页
      entryRules.js            # 密码匹配，不包含页面业务
      EntryBlocked.jsx         # 共用「未营业」状态
      *.css
    pages/
      game-album/
        index.jsx              # 游戏纪念册入口
        editor/                # 独立懒加载的纪念册编辑室
        assets.js              # 纪念册独有的 OSS 图片映射
        videoCatalog.js        # 纪念册的 FC 与视频清单客户端
        AlbumExperience.jsx    # 生日、盒子、相册流程
        birthdayRules.js       # 纪念册专属生日规则
        ...                    # 纪念册组件、内容解析、动效及样式
      travel-journal/
        index.jsx              # 旅行会话和页面入口
        JournalGate.jsx        # 私人手帐身份验证
        JournalWorkspace.jsx   # 登录后加载的选区、阅读、编辑工作区
        JournalMenu.jsx        # 备份、当前影像用量
        useJournalStorage.js   # 云端与临时预览的保存、导入导出和状态
        cloud.js               # 云端清单、媒体与冲突处理
        storage.js             # 备份格式兼容与导入校验
        map/                   # 首屏轮廓与异步交互地图
      <后续页面 id>/
        index.jsx
        ...
    shared/
      navigation.js            # 构造和解析页面 URL
      assets.js                # 本地素材地址和构建优化
      cloud.js                 # HTTPS、Basic 编码及 FC 请求选项
      audio/                   # 共用音频上下文与音效
      components/              # 错误边界等共用组件
      hooks/                   # 可复用的交互 hooks
  fc/
    package-function.mjs       # 按文件白名单隔离打包
    album-video/               # 现有纪念册服务
    travel-journal/            # 独立角色、依赖、存储与部署包
  public/
    content.json               # 纪念册首次迁移源与过渡期备份
    assets/                    # 现有素材，保留兼容路径
  tests/
  scripts/
  worker/
docs/
  architecture.md
```

保留 `demo/` 工程目录和现有静态资源路径，GitHub Pages 与当前打包流程继续使用原位置。新页面新增本地素材时，使用 `public/assets/<页面 id>/`；新增 JSON 等数据使用 `public/pages/<页面 id>/`，避免与纪念册内容重名。各页面内部可以按复杂度继续拆分，不提前创建空目录。

## 密码与路由

入口 `1020` 对应 `game-album`，`10201020` 对应 `album-editor`，`1225` 对应 `travel-journal`。纪念册解锁后进入开屏流程。旅行手帐正式站点使用云端登录，开发服务器默认使用临时预览。

URL 使用 hash 路由，适配 GitHub Pages 的仓库子路径和静态托管，无需新增路由依赖或配置服务端重写：

```text
#/                         共用密码入口
#/game-album               纪念册入口
#/game-album/peak          纪念册内部的 PEAK 内容
#/<页面 id>/<内部路径>      后续页面自己的内部导航
```

密码匹配决定进入哪个页面，当前 URL 不会改变密码对应的目标。页面 id 必须唯一，密码也必须唯一；目前沿用输入框的 1–8 位数字限制，前导零保留。重复 id、重复密码或无效配置会直接报错。

数字入口只在当前标签页的 sessionStorage 中保存已解锁的页面 ID，不存储输入的密码。刷新时恢复匹配的页面，浏览器返回入口或切换其他页面时清除当前解锁状态。没有匹配记录时仍显示入口。纪念册打开礼盒后将当前游戏 ID 写入内部路由，刷新时直接恢复该游戏。手帐和编辑室的管理登录仍使用独立的服务端校验与限时凭据缓存（手帐七天，编辑室 30 分钟）。

## 新增页面

设计与动效开发先阅读 [UI 与动效设计参考](./ui-motion-reference.md)，确定页面主题、构图、材质与核心交互，再按以下方式接入。

下面的 `new-idea` 和 `123456` 仅为接入示例，未注册为实际页面。

1. 创建 `demo/src/pages/new-idea/index.jsx`，导出默认页面组件：

   ```jsx
   import styles from './page.module.css';

   export default function NewIdeaPage({ entry }) {
     return <main className={styles.page}>
       <h1>我的新页面</h1>
     </main>;
   }
   ```

   同目录创建 `page.module.css`：

   ```css
   .page {
     min-height: 100svh;
     padding: 24px;
   }
   ```

2. 在 `demo/src/app/pageRegistry.js` 的数组中增加：

   ```js
   {
     id: 'new-idea',
     title: '我的新页面',
     password: '123456',
     blocked: false,
     load: () => import('../pages/new-idea/index.jsx'),
   },
   ```

3. 运行 `npm run build` 和 `npm test`，本地输入新密码检查页面及浏览器返回行为。

无需修改密码组件、应用外壳或纪念册。页面收到的 `entry` 包含 `pageId` 与 `enteredAt`，不包含原始密码；纪念册通过进入时间判断是否播放生日庆祝。

## 模块约束

- 页面按需加载：公共入口不提前加载纪念册、Three.js 或其他页面内容。进入未开放页面也不加载其页面包。
- 页面样式随页面加载。纪念册现有样式限制在 `.game-album-page` 下；新页面优先使用 CSS Modules，避免样式留在页面切换后的 CSS 中时影响其他页面。
- 页面不互相导入私有组件。出现实际复用后，再把能力移到 `shared/`；生日规则等业务留在所属页面。
- 页面自行清理定时器、动画、视频与音频。纪念册退出时停止其交互音效。背景音乐由应用层统一管理，礼盒、纪念册和手帐工作区按需启用。密码页和编辑室保持静音，主题预览遵循对应页面的规则。
- 新页面的内部导航使用 `shared/navigation.js` 的 `pageHash(id, segments)` 与 `parsePageHash(hash)`，不要覆盖外层页面 id。

## 云端扩展

共用请求层仅处理 HTTPS、凭证编码、禁止跟随重定向等传输规则。签名直传不携带管理密码。页面自行定义接口、会话、重试、冲突处理和文件校验。纪念册与旅行手帐分别在各自的 OSS 桶保存清单快照并追加版本记录。纪念册访客直接读取正式版本，编辑室通过已认证的函数保存，详见[首次迁移说明](../demo/fc/album-video/README.md)。

新函数放在 `demo/fc/<服务名>/`，保留独立的依赖锁、角色策略和发布包。各服务的 `package.mjs` 显式声明入口和附加文件，用 `packageFunction` 生成独立 ZIP。前端不引用服务端 SDK。新增功能先核对访问范围和费用，详见 [OSS 接入与费用核对](./oss-costs.md)。

## 访问边界

入口密码用于静态页面分流，前端代码和静态素材可被查看。纪念册编辑室和旅行手帐的云端接口分别由独立的服务端身份校验保护。正式站点的旅行手帐在登录后直接读写私有 OSS，本地开发服务器默认提供临时预览。接入方式见[部署与数据边界](../demo/fc/travel-journal/README.md)。

编辑室和手帐分别按接口地址和账号缓存管理凭据。首次云端验证成功后，在当前浏览器的 IndexedDB 中存入密文和不可导出的 Web Crypto 密钥，在相应期限内再次进入时重新请求云端。缓存命中不续期，过期后再次进入需输入管理密码。编辑室主动退出时清除自己的缓存。存储不可用时仍能手动登录。同源脚本也能使用密钥，缓存只适合个人设备。手帐正文、媒体和编辑草稿不写入该缓存。

## 全站主题

公开主题配置与纪念册正式内容在浏览器缓存 1 小时。纪念册优先展示已缓存的正式版本，首次访问并行读取随站备份和公开版本。缓存过期后的检查在后台进行，版本不变时复用已验证的内容，仅在版本改变时下载快照。编辑室保存成功时更新当前浏览器缓存。跨设备发布最多需要等待缓存到期并再次进入页面，网络失败时保留最后可用内容。私有手帐的读写和编辑室认证请求仍实时与服务端交互。

App 为入口和全部访客页面提供同一个 Theme，编辑室保持中性外观，预览窗口单独使用草稿。新页面直接使用 CSS 变量 `--fest-ink`、`--fest-box`、`--fest-gold` 等，或从 `useTheme()` 读取当前主题与配色。在页面自己的 CSS 中适配场景，保留默认样式。日期变化无需重新加载页面或重置表单。旅行手帐预览仅挂载临时工作区，不连接私有手帐。

主题管理沿用游戏编辑室的身份认证和独立 OSS 配置。新增节日时在 `themes/rules.js` 登记默认时间，在 `palettes.js` 注册配色，按需添加封面明信片及装饰。前后端共用规则，升级函数后再发布新主题。新配置的节日时间变更直接通过编辑室生效。
