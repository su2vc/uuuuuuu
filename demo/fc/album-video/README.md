# 纪念册编辑室

在网站输入 10201020 打开登录页。入口数字只负责选页面。管理密码由香港区的 FC HTTP 触发器校验，每次访问接口都需要认证。登录后按游戏编辑资料、笔记、相片和视频。彩蛋内的生日标题与头像留言全册共用。可以直接预览尚未保存的改动。保存草稿只写入云端编辑记录，访客入口 1020 仍显示「未营业」。

## 设置或更换管理密码

打开[中国香港函数列表](https://fcnext.console.aliyun.com/cn-hongkong/functions)，进入 album-video → 触发器 → album-api → 编辑 → Basic 认证 → 用户列表。保持用户名 `album-editor`，设定自己的密码并确认。密码长度 12 至 128 位，包含大写、小写、数字和至少一种 `!@#$%^&*()` 内的符号。详见[阿里云文档](https://help.aliyun.com/zh/functioncompute/configure-basic-authentication-for-an-http-trigger)。此前登录的编辑器需要重新登录。

改密码无需部署。不要改 JOURNAL_KEY，丢失此密钥会导致历史草稿无法解密。请在密码管理器内单独备份。不要把密码、授权头、签名链接或云密钥提交到仓库。

## 部署与权限

1. 在 demo/fc/album-video 下运行 `npm ci --ignore-scripts`，在 demo 下运行 `node fc/album-video/package.mjs`。将 demo/dist/album-video-fc.zip 仅部署到 FC。包内含 Node.js 服务、OSS SDK 和初始素材清单。新增游戏或更新初始素材后重新打包。
2. 香港区 FC 3.0 Web 函数 album-video 使用 Node.js 24 公共层，命令 `/opt/nodejs24/bin/node index.js`，端口 9000，超时 60 秒。使用专用 RAM 角色 UUAlbumVideoFC 和平台注入的临时凭证，基础权限见 ram-policy.json。函数环境变量 JOURNAL_KEY 为独立 32 字节随机密钥的 Base64 编码。
3. 仅绑定带 Basic 认证的 HTTPS 触发器 album-api。函数信任触发器校验密码，只额外检查用户名，切勿配置匿名调用。只允许 POST。触发器处理跨域预检，来源 https://7uuuuuuu.cn，允许 Authorization 和 Content-Type。更换站点时同步更新 EDITOR_ORIGIN 和 OSS 跨域规则。
4. uu-memories-1 保留防盗链，跨域 PUT 允许上述来源及 Content-Type，暴露 ETag。照片上传默认关闭。确需开启时，用 `node photo-policy.mjs` 生成附加权限供核对，仅允许列出现有游戏的 photos 目录、写入其中以 editor- 开头的新图片。绑定角色并确认权限后配置 PHOTO_UPLOAD=true。无需授予删除或匿名列目录权限。
5. 生产构建使用 FC HTTPS 地址，可通过仓库变量 ALBUM_VIDEO_API 覆盖。本机默认仅试改。访客端默认读静态 content.json。将来开放时需另外发布审核后的内容或绑定独立只读发布接口 VITE_ALBUM_PUBLISHED_API。不要向访客暴露草稿接口或管理密码。

## 存储与恢复

- 视频保留在 uu-video/games/游戏ID/，新文件名含 UUID。MP4 最大 1 GiB，每片 8 MiB，单片失败重试两次。相片位于 uu-album/games/游戏ID/photos/，新增支持最大 16 MiB 的 JPG、PNG、WebP。移除只影响清单，OSS 文件保留，可从素材库重新收录。媒体沿用桶的读取策略，草稿加密不等于原图或视频私密。
- public/content.json 是初始版本。uu-album/editor/videos-v1.ndjson 为加密追加日志，每行一个 AES-256-GCM 记录，绑定追加位置，兼容旧版片单。每次只保存有改动的分区，按字节位置防止并发覆盖。恢复历史版本时用原 JOURNAL_KEY 按顺序读取至目标位置，再按最新 revision 重新保存所需分区，勿截断或重排原文件。
