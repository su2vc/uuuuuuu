# 旅行手帐云端存储

## 存储决策

本站使用中国香港的旅行专用私有桶 `uu-travel-journal-1` 和同地域的函数 `travel-journal`。日记、照片、视频和封面在桶内按用途分目录。实际体验受运营商、上行速度和站点响应速度影响。

纪念册提交 9782ed3、cf05e36 已有阿里云函数、直传和草稿能力。其 [catalog.mjs](../album-video/catalog.mjs) 记录了香港桶允许匿名读取的历史配置，媒体使用可直接访问的地址。仅增加目录无法消除既有访问策略的影响，修改整个桶的权限又可能影响纪念册。旅行资料独立设置权限、域名、跨域、费用和保留周期。复用 Node 运行环境、SDK 版本和 Basic 登录方式，管理密码与角色独立。

- `travel-journal/v1/media/<sha256>` 保存照片、MP4、MOV 或视频封面。相同字节只上传一次，改标题不会重传视频。
- `travel-journal/v1/snapshots/<sha256>.json` 为一份不可变的完整日记清单，包含稳定旅程 ID、区域、日期、时间节点、文字、媒体摘要与大小。
- `travel-journal/v1/revisions.log` 每次成功保存追加一行清单摘要，以最后一行标识当前版本。登录后先读版本，再校验和打开清单。地图、日记、相册按需请求私有影像的短期地址。云端打开不会先下载全册视频。
- 保存时先写新增附件，再上传清单。FC 校验清单摘要、旧旅程 ID 及新增文件大小，最终以 [AppendObject](https://help.aliyun.com/zh/oss/developer-reference/appendobject) 的字节位置检查并发写入。清单上传成功但追加失败时，旧版本仍可读取。发生冲突时，编辑器保留当前输入，允许取回最新版本后另存副本。关闭未保存的编辑器会丢弃这次输入。
- 历史清单和未被引用的附件不会自动删除。恢复历史时应检查历史摘要、清单和附件，基于最新版本追加恢复内容，保留现有旅程 ID。不要覆盖或截断版本日志。
- OSS 是唯一的正式数据源。云端模式不读取旧浏览器数据库，断网时保留当前编辑器内容，等待重试。已导出的备份仍可手动导入。
- 数据未做客户端加密。私有读取依赖云端权限。请妥善保管导出的备份。视频保留原始字节，可能包含定位信息。临时签名 URL 在有效期内可被持有者使用，避免记录或转发链接。

## 部署

1. 创建独立的标准存储私有桶，开启[桶级阻止公共访问](https://help.aliyun.com/zh/oss/user-guide/block-public-access/)，建议启用服务端加密。不要调整全局开关或纪念册桶。此实现用内容摘要和禁止覆盖请求头，建议使用未开启版本控制的新桶。在中国内地优先绑定[已备案的自定义域名](https://help.aliyun.com/zh/icp-filing/basic-icp-service/product-overview/use-oss)，如 travel-media.example.com，配置 HTTPS 证书。确认[默认公网域名使用限制](https://help.aliyun.com/zh/oss/publicendpointforbidden-error-when-upload-object)。若备案尚未就绪，可以先在香港用独立私有桶验证，仍需评估内地访问速度。
2. OSS CORS 仅允许实际站点 Origin，方法 GET、PUT，允许请求头 Content-Type、x-oss-forbid-overwrite。禁止匿名读和公共缓存。给新 FC 角色绑定 [权限模板](ram-policy.json)，先将其中三处 REPLACE_TRAVEL_BUCKET 替换为实际桶名。不要复用纪念册角色。
3. 在 demo 下执行 `npm run fc:travel`。仅向新的 FC Web 函数部署 `dist/travel-journal-fc.zip`。选 Node.js 24 公共层，启动命令 `/opt/nodejs24/bin/node index.mjs`，端口 9000，保留角色[临时凭证环境变量](https://help.aliyun.com/zh/functioncompute/environment-variables)。ZIP 只包括函数入口和 SDK 依赖，静态网站只部署 dist/client。
4. 只通过开启 [HTTPS Basic 认证](https://help.aliyun.com/zh/functioncompute/configure-basic-authentication-for-an-http-trigger)的 `travel-api` 触发器对外提供服务。账号保持 `travel-owner`，使用独立强密码。允许 POST，触发器处理 OPTIONS 预检，CORS 限制实际站点来源及 Authorization、Content-Type 请求头。触发器负责验证密码，函数检查来源和账号，禁止添加匿名入口。改密只需在「触发器 → travel-api → 编辑 → 用户列表」更新密码并重新登录手帐，无需部署。请勿把口令或云密钥写入前端。
5. 函数配置以下变量。

   | 变量 | 值 |
   | --- | --- |
   | TRAVEL_BUCKET | 新私有桶名称 |
   | TRAVEL_REGION | 如 oss-cn-shanghai |
   | TRAVEL_MEDIA_HOST | 可选。绑定到该桶的 HTTPS 主机名，不含协议、端口、路径。没有配置时使用所在地域的 OSS 默认域名，需确认域名允许数据访问 |
   | TRAVEL_ORIGIN | 实际前端来源，含协议，无路径和末尾斜线 |

6. 生产构建默认连接本站的香港函数，GitHub Actions 可通过仓库变量 TRAVEL_API 覆盖 HTTPS 地址。开发服务器默认使用临时预览，刷新或退出后清空记录，可在 demo/.env.local 用 VITE_TRAVEL_API 指向隔离的测试环境。不要把本机测试地址加到生产跨域白名单。
7. 上线前检查匿名 GET 被拒绝、错误口令不能读版本或签名、预检通过、真机照片与视频保存后可在另一台设备打开，以及到期链接不可用。先用无隐私测试内容，再用另一浏览器取回，核对文件数量和时间线。国内网速需在实际网络验证。

### 本站首次部署

`bootstrap.py` 适用于已配置好跨域的香港旅行桶。在自己的阿里云 Cloud Shell 中使用 npm 9 或更高版本运行。脚本按 Git 提交号获取这四个文件，分别为函数代码、依赖声明、锁文件和角色权限模板。依赖安装关闭 npm 生命周期脚本。

```sh
python3 bootstrap.py <40位Git提交号>
```

运行时设置并再次输入独立的旅行管理密码。终端隐藏输入。脚本使用香港官方 Node.js 24 层和独立的 Basic 登录配置，新建 UUTravelJournalFC 角色、UUTravelJournalObjects 策略、travel-journal 函数和 travel-api 触发器。不会写入纪念册资源，不复用账号、密码和权限。RAM 创建中断时需先核对同名角色和策略，脚本不会覆盖已有权限。

验证会检查匿名拒绝、站点预检、版本查询，以及在旅行桶中写入并读回一个测试像素和一份日记清单。测试对象保留在桶内，不向 revisions.log 提交版本，因此不会出现在手帐中。若函数地址变更，更新 TRAVEL_API 并重新发布 Pages。手机和电脑的实际保存仍需单独联调。

### 可选：内地访问香港媒体的全球传输加速

已开通的香港旅行桶 `uu-travel-journal-1` 默认使用全球加速，其他桶默认关闭；显式设置 `TRAVEL_OSS_ACCELERATION=true/false` 可覆盖。不要用 `TRAVEL_MEDIA_HOST` 替代这个开关。SDK 按桶的实际地域签名，媒体 GET / PUT（包括批量授权）使用 `uu-travel-journal-1.oss-accelerate.aliyuncs.com`。函数内部请求和日记清单使用原线路。无需修改桶 ACL、鉴权、CORS 或前端。

全球加速线路可能产生额外费用。用同一部手机及网络，对比两条线路下未缓存图片的签名耗时、GET 首字节和下载耗时；用同一视频对比首个 Range 请求与实际首帧显示。上传对比避免重复文件触发去重。不要公开复制签名 URL。回滚时先将函数变量设为 `false`，等已发出的签名有效期（最长 10 分钟）结束，再关闭桶加速。
