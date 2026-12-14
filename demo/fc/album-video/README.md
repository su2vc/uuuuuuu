# 游戏纪念册视频编辑

网页输入 10201020 只会打开管理登录页。管理员输入独立口令后，选择游戏，上传 MP4 或从该游戏的 OSS 目录选取，修改标题、描述和排序，最后保存片单。退出后再次进入需重新验证。访客 1020 仍显示「未营业」。

## 一次性部署

1. 在 demo/fc/album-video 下运行 `npm ci --ignore-scripts`，在 demo 下运行 `npm run build` 和 `node fc/album-video/package.mjs`。生成的 `demo/dist/album-video-fc.zip` 在静态站目录之外，包含 Node.js 服务、OSS SDK 及当前游戏的初始视频记录。不要将压缩包放进 public。
2. 在香港创建名为 album-video 的 FC 3.0 Web 函数，使用当前受支持的 Node.js 24 公共层，启动命令 `/opt/nodejs24/bin/node index.js`，端口 9000，超时 60 秒。函数绑定专用 RAM 角色，信任函数计算，权限见同目录 ram-policy.json。Web 函数使用平台注入的 x-fc-access-key-id、x-fc-access-key-secret、x-fc-security-token 临时凭证。另提供内置事件运行时入口 `index.handler`，从 context.credentials 获取角色凭证。不要在前端配置云密钥。
3. 为 album-api HTTP 触发器开启 JWT 认证，使用 RS256 公钥 JWKS 和 `header:Authorization:Bearer `（保留尾部空格），只允许 POST。由触发器统一处理跨域预检，来源 https://7uuuuuuu.cn，允许 Authorization 和 Content-Type。使用有效期 365 天的签名 JWT 作为管理口令，函数环境变量 EDITOR_TOKEN 保存相同值用于二次校验。到期前生成新密钥对和令牌，更新触发器公钥和 EDITOR_TOKEN。JOURNAL_KEY 使用独立的 32 字节随机密钥（Base64 编码），安全备份到个人密码管理器。更换口令时保持 JOURNAL_KEY 不变，否则无法解密历史片单。不要记录请求头、请求体或把令牌写进代码。
4. 对 uu-memories-1 保留原防盗链、读权限和已有跨域规则，给 https://7uuuuuuu.cn 添加 PUT，允许 Content-Type，暴露 ETag。按原先视频目录的读策略验证新文件可播放。无需公开列目录或公开写。现有 Bucket Policy 对整个桶允许匿名读，防盗链限制来源。即使能取得片单文件也只能看到密文。
5. 正式构建默认连接当前 FC 内置 HTTPS 地址，长期使用建议绑定自定义 HTTPS 域名，再由 GitHub Actions 仓库变量 ALBUM_VIDEO_API 覆盖。本机开发默认只提供本地试改。
6. 验收时先测试错误口令拒绝、空清单初次读取、已知游戏目录和 ETag。只有点击保存才会更新片单。访客页仍关闭。将来开放时需另配只读发布地址 VITE_ALBUM_PUBLISHED_API，返回公开片单，未配置则仍读静态内容。不要把管理员 JWT 放进访客页。

## 数据

- 媒体沿用 uu-video/games/<游戏 ID>/，新文件名包含原名和随机 UUID。限制每次一个 MP4，最大 1 GiB，每片 8 MiB。网络失败会自动重试该片两次，整页刷新后需重选文件。可对该前缀配置过期未完成分片清理。
- 内容以 public/content.json 为初始版本。保存过的游戏由 OSS 的 uu-album/editor/videos-v1.ndjson 覆盖视频列表，其他字段保持静态配置。每行一条经 AES-256-GCM 认证加密的游戏片单快照，按字节位置追加以阻止覆盖并发编辑。恢复时用原 JOURNAL_KEY 及该行的字节位置解密，取出 videos，用最新 revision 再保存，不截断文件。首次保存前原版在 Git 中。新增游戏后需重新打包函数。
- 移除只影响列表。上传完成未保存或被移除的视频，可用「从 OSS 选取」重新收录。视频按原片保存，无重新编码。
