# 纪念册编辑室

在网站输入 10201020 打开登录页。入口数字只负责选页面。管理密码由香港区的 FC HTTP 触发器校验，每次访问接口都需要认证。登录后按游戏编辑资料、笔记、相片和视频。彩蛋内的生日标题与头像留言全册共用。可以直接预览尚未保存的改动。完成迁移和部署后，点击「保存并更新」会更新 OSS 正式清单。访客刷新并重新进入 1020 即可看到新内容。仅上传文件或预览不会改变展示。

## 设置或更换管理密码

打开[中国香港函数列表](https://fcnext.console.aliyun.com/cn-hongkong/functions)，进入 album-video → 触发器 → album-api → 编辑 → Basic 认证 → 用户列表。保持用户名 `album-editor`，设定自己的密码并确认。密码长度 12 至 128 位，包含大写、小写、数字和至少一种 `!@#$%^&*()` 内的符号。详见[阿里云文档](https://help.aliyun.com/zh/functioncompute/configure-basic-authentication-for-an-http-trigger)。此前登录的编辑器需要重新登录。

改密码无需部署。不要改 JOURNAL_KEY，丢失此密钥会导致历史草稿无法解密。请在密码管理器内单独备份。不要把密码、授权头、签名链接或云密钥提交到仓库。

## 首次迁移与部署

以下命令在 `demo/` 下执行。迁移只处理已公开的文案和素材引用，不复制媒体，也不读取或发布旧草稿。

1. 运行 `npm run fc:album`，再运行 `node fc/album-video/migrate.mjs --dry-run`。默认演练只在内存中读写。部署包 `dist/album-video-fc.zip` 含服务、SDK 和原有游戏目录白名单。日常改内容无需重新打包。
2. 核对香港区 `uu-memories-1` 桶。保留防盗链，允许站点 `https://7uuuuuuu.cn` 跨域 GET 清单和媒体、PUT 上传文件，允许 Content-Type 并暴露 ETag。对照 [ram-policy.json](ram-policy.json) 给 `UUAlbumVideoFC` 增加清单目录的读写权限，保留已有媒体权限。无需删除或匿名列目录权限。
3. 在已授权环境中运行 `node fc/album-video/migrate.mjs --apply`。使用具备上述清单读写权限的临时凭证，由环境变量 `ALIBABA_CLOUD_ACCESS_KEY_ID`、`ALIBABA_CLOUD_ACCESS_KEY_SECRET`、`ALIBABA_CLOUD_SECURITY_TOKEN` 注入。脚本先比较线上静态清单与迁移源，允许补齐原来由组件提供的生日标题。只在没有正式版本时初始化。如果已有不同内容则退出。使用 `--verify` 仅回读校验，两种模式都检查网站来源的跨域读取和清单内容。首次核对完成后再开始编辑。
4. 将 ZIP 部署到原香港区 FC 3.0 Web 函数 `album-video`。保持 Node.js 24 公共层、启动命令 `/opt/nodejs24/bin/node index.js`、端口 9000、超时 60 秒。保留带 Basic 认证的 HTTPS 触发器 `album-api`，仅接受 POST。触发器校验密码、处理跨域预检，允许站点来源及 Authorization 和 Content-Type。函数另行校验用户名。勿绑定匿名触发器。
5. 发布前端。生产版使用原 FC 地址，可通过仓库变量 `ALBUM_VIDEO_API` 覆盖。开发服务器默认只读本地数据并试改。验证登录、编辑、保存、另一设备重新打开及恢复原值后再考虑撤掉随站备份。撤掉备份时还需处理构建检查、开发样本、目录白名单及访客读取失败时的重试。
6. 如果角色已按旧版策略授权，运行 `node fc/album-video/photo-policy.mjs` 生成仅含相片目录的增量策略，核对后绑定到 `UUAlbumVideoFC`。完整模板已含这些权限，无需重复添加。确认后在香港区 `album-video` 保留其他环境变量并设置 `PHOTO_UPLOAD=true`。重新登录编辑室后生效。原有照片排序和文案编辑不依赖此开关。

## 日常新增游戏

游戏下拉菜单支持搜索、方向键和回车，底部点击「新增游戏」。填写游戏名和平台，可选英文名、起止日期、时长和角色图。日期同时填写或同时留空。允许先上传相片和视频，预览核对后再点「保存并更新」。游戏按开始日期排序，未填写日期的排在最后。没有角色图时显示随站手柄图标，透明背景的图片更适合导航剪影。

新游戏有独立的 `game-<UUID v4>` 目录，修改游戏名不会改变路径。角色图使用相片目录的 `editor-logo-` 前缀，与相册内容分开。上传的文件在保存前已经写入 OSS，放弃编辑不会删除文件。部署后新增游戏无需再修改代码或 RAM 策略。

GitHub Pages 只发布前端。已有站点升级时无需重新迁移，单独更新原 `album-video` 函数的 ZIP 和上述权限即可。旧函数没有返回 `createGame` 时，前端隐藏新增游戏和更换角色图。部署后用独立草稿上传图片、角色图和 MP4，核对素材库、预览和网络响应。测试草稿无需发布。

## 存储与恢复

- 访客分别读取 `uu-album/content/v1/revisions.log` 和对应的 `snapshots/<SHA-256>.json`。每次保存先写入并校验快照，再按原日志字节位置追加一条 65 字节记录。并发冲突时重新登录核对。访客端读取失败时可回退到 `public/content.json`，编辑室只允许基于正式版本保存。
- 正式清单和历史版本沿用公开素材的读取策略。入口数字不保护隐私。删除条目不会清除旧快照或 OSS 媒体。需要恢复时，按历史快照核对并在编辑室重新保存目标内容，勿截断日志或覆盖历史对象。旧加密草稿 `uu-album/editor/videos-v1.ndjson` 和密钥单独保留。如需恢复旧草稿，先用旧版工具解密确认可公开的部分。
- 视频保留在 `uu-video/games/游戏ID/`，新文件名含 UUID。MP4 最大 1 GiB，每片 8 MiB，单片失败重试两次。相片位于 `uu-album/games/游戏ID/photos/`，新增支持最大 16 MiB 的 JPG、PNG、WebP。
