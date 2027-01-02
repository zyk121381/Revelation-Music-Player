<div align="right">
  <a title="English" href="README_EN.md"><img src="https://img.shields.io/badge/-English-545759?style=for-the-badge" alt="English"></a>
  <a title="简体中文" href="README.md"><img src="https://img.shields.io/badge/-%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-A31F34?style=for-the-badge" alt="简体中文"></a>
</div>

<div align="center">

# 🎵 Revelation Music Player

**基于 React 与 Tailwind CSS 的响应式音乐播放器，提供隐藏曲库、服务端媒体代理与沉浸式播放体验。**

![WakaTime](https://wakatime.com/badge/user/a2c9dcda-13d4-4457-81cb-c15737459130/project/11cc0095-c6c5-4076-849f-3cd5a0607434.svg) ![Release](https://img.shields.io/github/v/release/zyk121381/Revelation-Music-Player?style=flat) ![License](https://img.shields.io/badge/license-MIT-green)

*编码时长统计自 2026-10-19 17:38（UTC+8）起。*

</div>

## ✨ 功能特性

### 🎧 播放与界面

- **歌词支持：** 自动同步歌词显示，提供沉浸式的听歌体验；
- **歌词翻译：** 支持「原文 || 译文」双语歌词，可随时开关译文显示；
- **响应式设计：** 跨平台适配，无论设备大小都能提供流畅的使用体验；
- **移动端双页视图：** 黑胶唱机页与沉浸式歌词页，支持左右滑动切换；
- **沉浸式 UI：** 现代简约的设计，专注于音乐播放体验；
- **音乐频谱：** 桌面端实时显示音频频谱，增强视觉效果（需音频资源允许跨域，否则自动隐藏）；
- **封面自适应配色：** 实时提取封面主色调并生成全站配色，歌词、进度条、频谱、按钮等随之联动；对极暗与黑白封面有专门优化；
- **音质实时解析：** 显示当前歌曲的真实采样率与比特率（如 `44.1kHz` / `320kbps`）；
- **播放列表管理：** 支持歌曲的添加、删除和排序；
- **播放控制：** 包括播放、暂停、上一曲、下一曲、播放速度和进度条控制；
- **音量控制：** 支持音量调整（默认初始音量为 70%）；
- **URL 参数播放：** 支持通过 URL 参数播放自定义音乐和内置音乐；
- ~~**JSON API：** 用于获取实时音乐数据的 API 接口。~~（已于 1.0.3 版本移除）

### 🔐 曲库加密与管理

- **隐藏歌曲：** 歌曲可标记为隐藏，需管理员密码解锁后才会显示并参与播放；
- **曲库加密：** 全部歌曲直链经加盐混淆加密后存放，源码中不暴露任何明文链接；
- **服务端媒体代理：** 生产环境由 `server/index.js` 下发有时效、与会话绑定的不透明媒体地址，真实 MP3 / LRC / 封面直链与曲库盐值不出现在前端构建产物和开发者面板中；
- **曲库明文助手：** 二级密码验证后可在线编辑曲库明文 JSON，并一键保存回服务端。

## 🚀 部署与运行

### 1. 安装与构建

环境：Node.js

```bash
npm install
npm run build && npm start
```

1. 安装依赖项：`npm install`；
2. 在 `vite.config.ts` 的 `allowedHosts` 中配置部署网站的域名，并按需修改端口（服务器开放的端口必须与 `vite.config.ts` 中配置的端口一致）；
3. 按需完成下方的「安全配置」与「歌曲操作」；
4. 构建并由服务端托管：`npm run build && npm start`（默认监听 5210 端口，可通过 `PORT` 环境变量修改）。

> `npm run dev` 仅用于本地开发：它会注入 Vite HMR WebSocket，移动端网络波动或长连接被断开时会自动触发整页刷新，请勿直接用于公开部署。

### 2. 安全配置

部署前在 1Panel 环境变量或项目 `.env` 中填入以下变量（`.env.example` 中的值仅为示例）：

| 变量 | 说明 |
| --- | --- |
| `VAULT_SALT` | 必需，服务端曲库盐值 / 媒体令牌派生密钥；未配置时服务拒绝启动 |
| `SESSION_SECRET` | 建议配置，会话与媒体令牌签名密钥；不配置时每次启动随机生成，会导致旧链接失效 |
| `SESSION_SECRET_PREVIOUS` | 可选，无感轮换过渡期保留的旧密钥（逗号分隔可填多个）；签发只用 `SESSION_SECRET`，验签兼容当前与旧密钥，详见下方「会话续期与无感轮换」 |
| `LEVEL_1_PASSWORD_HASH` | 一级密码哈希，用于在播放列表中显示隐藏歌曲 |
| `LEVEL_2_PASSWORD_HASH` | 二级密码哈希，用于进入曲库明文维护助手 |
| `COOKIE_SECURE` | HTTPS 部署保持 `true`；本地 HTTP 测试设为 `false`，否则浏览器不会保存会话 Cookie |
| `PORT` | 监听端口，默认 `5210` |
| `PROXY_FIELDS` | 需要通过服务端代理隐藏真实直链的字段，逗号分隔，可选 `url`（音频）、`lrc`（歌词）、`cover`（封面），默认全部代理；若希望封面直连 CDN 加快首屏，可设为 `url,lrc` |
| `MEDIA_TTL_SECONDS` | 代理地址有效期（秒），默认 `3600`，须大于单首歌曲最长播放时长 |

密码哈希只保存在服务端环境变量中，前端构建产物不包含任何密码哈希或盐值，验证全部由服务端完成。

### 3. 会话续期与无感轮换 `SESSION_SECRET`

会话 Cookie 与媒体令牌均通过 HMAC 签名，会话本身以**自包含签名 Cookie**（`rm_sid`）保存，不依赖进程内存，因此改环境变量触发容器重建不会踢下线；并支持**滑动续期 + 过期宽限**：

- 仅在 Cookie 剩余有效期不足 6 小时、已过期或由旧密钥签发时才重签并顺延 12 小时（最长不超过 7 天绝对上限）；播放期间大量音频 Range 请求不会每次都下发 `Set-Cookie`；
- Cookie 过期后 24 小时内仍可凭原 Cookie 无缝续期，保留 `sid` 与解锁状态；页面里先前下发的歌曲媒体地址不会因 `exp` 早于当前时间而失效，因此长时间听歌后切换下一首不会断流；
- 自首次签发起最长 7 天（`SESSION_MAX_LIFETIME`），到达上限后需重新获取会话。

配合 `SESSION_SECRET_PREVIOUS` 可让旧页面与正在播放的音频链接在密钥轮换期间继续通过验签：

1. 在 1Panel 将旧密钥填入 `SESSION_SECRET_PREVIOUS`，将新随机密钥填入 `SESSION_SECRET`，确认并重启容器（含 `$` 的密钥仍需写 `$$`）；
2. 此时旧会话与旧媒体链接仍有效，并在下一次请求时自动用新密钥重签 Cookie；新访问的用户直接拿到新密钥签发的 Cookie 与媒体链接；
3. 等待 48 小时（12 小时会话有效期 + 24 小时宽限期）后清空 `SESSION_SECRET_PREVIOUS` 并重启，旧密钥签发的令牌彻底失效，轮换完成。

> 过渡期内旧密钥仍可被接受，这是「不踢人」的代价：**如果怀疑密钥已泄露，请跳过 `SESSION_SECRET_PREVIOUS` 直接更换 `SESSION_SECRET` 强制刷新**。若日后还要轮换 `VAULT_SALT`，它同样参与媒体令牌 HMAC，需要一并按密钥环处理（或将其从令牌公式中移除）。

生成一个随机盐值：

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

#### 管理员密码哈希

推荐使用 `scrypt`（Node 内置，抗 GPU 离线爆破），服务端校验规范格式 `$scrypt$<salt>$<hex>`，同时兼容旧版 64 位 SHA-256。规范哈希生成命令：

```bash
node -e 'const c=require("crypto"),p=process.argv[1],s=c.randomBytes(16).toString("hex");console.log("$scrypt$"+s+"$"+c.scryptSync(p,s,64).toString("hex"))' '你的密码'
```

**格式约定（规范口径）**：

- `<salt>` 是普通字符串（上例为 32 位十六进制字符串），服务端把它**直接当字符串**传给 `crypto.scryptSync`，**不做 hex 解码**；
- `<hex>` 是 64 字节输出的十六进制（128 个十六进制字符）；
- 完整哈希形如 `$scrypt$<32位salt>$<128位hex>`，总长度 **169**；
- 网上一些 scrypt 工具会把盐当 hex 解码并只输出 32 字节（64 位 hex），与本例口径不同；服务端已兼容这类格式，但更推荐直接用上面的命令生成。

**在 1Panel / docker-compose.yml 配置时的 `$` 转义（最常见的坑）**：

Docker Compose 会把环境变量值里的 `$xxx` 当成变量插值。如果直接把 `$scrypt$<salt>$<hex>` 填进 **1Panel「环境变量」** 或写进 `docker-compose.yml`，`$scrypt` 会被插值成空字符串，容器实际拿到的只有 `$<salt>$<hex>`（缺少 `$scrypt$` 前缀、长度 161），服务端会退回 SHA-256 比对，于是**任何密码都提示「密码错误」**。

因此，在 **1Panel 环境变量面板 / docker-compose.yml 中，每个 `$` 都必须写成 `$$`**：

```ini
# 1Panel 环境变量值 / docker-compose.yml 中的正确写法（每个 $ 都写两遍）
LEVEL_1_PASSWORD_HASH=$$scrypt$$<salt>$$<hex>
LEVEL_2_PASSWORD_HASH=$$scrypt$$<salt>$$<hex>
```

保存后 1Panel 会重建容器，可在宿主机核对容器内**实际收到的值**：

```bash
docker exec Revelation-Music printenv LEVEL_1_PASSWORD_HASH
# 必须以单个 $scrypt$ 开头，总长度 169（不是 $$scrypt$$，也不是缺少前缀的 161）
```

注意区分两种配置位置：

- **直接写项目 `.env` 文件**（dotenv 解析，不经过 Compose 插值）：用**单个** `$`，即 `$scrypt$<salt>$<hex>`，**不要** doubling；
- **1Panel 环境变量 / docker-compose.yml**（经过 Compose 插值）：用**双** `$$`，即 `$$scrypt$$<salt>$$<hex>`；如果 `VAULT_SALT`、`SESSION_SECRET` 等值里含有 `$`，同样需要把每个 `$` 写成 `$$`。

另外，如果 Windows PowerShell 执行上面 `node -e '...require("crypto")...'` 报错 `ERR_INVALID_ARG_TYPE`（PowerShell 会吞掉内层双引号，使 `require(crypto)` 变成 Node 的全局 `crypto` 对象），请改用 Bash / WSL 执行，或把命令保存成 `.js` 文件后运行 `node gen_hash.js 你的密码`。修改 `VAULT_SALT` 或密码哈希后容器会重建，需要刷新页面并重新输入管理员密码；仅轮换 `SESSION_SECRET` 可按上方「无感轮换」保持在线。

**从在线 scrypt 网站生成也可以（服务端已做多格式兼容）**：

只要采用 Node 默认的 `N=16384, r=8, p=1`（服务端允许上限 `N<=65536、r<=8、p<=2、输出<=128 字节`），以下任一格式都能直接填入环境变量：

- `$scrypt$<hex盐>$<hex哈希>`：盐按**字符串**或**hex 字节解码**两种口径都会被尝试。因此像 box3.cn 这类「盐值（十六进制）＋ `dkLen=32` 字节」的网站，把输出的「盐值」和「派生密钥」拼成 `$scrypt$<盐值>$<派生密钥>`（总长 105）即可使用；
- PHC 格式 `$scrypt$N=16384,r=8,p=1$<base64盐>$<base64哈希>`（也支持 `ln=14` 与 base64url）；
- passlib / Django 格式 `[$]scrypt$16384$8$1$<base64盐>$<base64哈希>`；
- `<hex盐>:<hex哈希>`；
- 旧版 64 位 SHA-256 哈希仍然兼容。

**无需外部网站：本地 / 服务端直接生成规范哈希**：

```bash
npm run hash:password -- 你的密码
# 或不把密码留在命令行历史里：
echo 你的密码 | npm run hash:password
```

也可在已通过**二级密码**解锁的会话中调用 `POST /api/auth/hash`（body `{"password":"..."}`，返回 `{"hash":"$scrypt$..."}`，有频率限制）。推荐优先使用这两种方式生成，避免在线工具的参数 / 编码差异。

### 3. 歌曲操作

歌曲明文统一维护在项目根目录的 `songs.raw.json`，由服务端直接读取并通过 `/api/songs` 下发不透明媒体地址（`/api/media/<index>.<exp>.<token>/audio|lrc|cover`），由 `/api/media` 代理转发真实资源。

1. 在 `songs.raw.json` 中按标准 JSON 格式添加歌曲对象：

   - `"name"`：歌曲名称（字符串）
   - `"artist"`：歌手（字符串）
   - `"url"`：音频文件的 URL（字符串）
   - `"cover"`：封面图片的 URL（字符串）
   - `"lrc"`：歌词文件的 URL（字符串）
   - `"hide"`：是否为隐藏歌曲（选填，填入 `true` 或 `"true"` 时，该歌曲默认不在列表中显示，需管理员解锁）

2. 运行校验命令（可选，检查 JSON 格式与歌曲数量）：

   ```bash
   npm run sync:songs
   ```

   （等价于 `node scripts/syncVault.js`；服务端每次启动或曲库保存时会自动重新加载 `songs.raw.json`，无需重新构建前端）

3. ~访问 `/list` 可获取音乐详情列表~（已于 1.0.3 版本移除）

### 4. 验证

```bash
npm run build && npm start
# 确认页面与曲库接口正常：
curl -I http://127.0.0.1:5210/
curl http://127.0.0.1:5210/api/songs
```

在 1Panel 中修改环境变量并确认后，容器会重建；若密码哈希配置了 `$$`，再用 `docker exec Revelation-Music printenv LEVEL_1_PASSWORD_HASH` 确认容器内是单个 `$scrypt$` 开头。

## 🎛️ 使用说明

### 🔑 管理员功能

#### 1. 显示隐藏歌曲

1. 打开播放列表，点击右上角「显示隐藏」；
2. 输入**一级管理员密码**，验证通过后隐藏曲目会显示在列表中，并带「隐藏」标签，同时参与顺序播放与随机播放；
3. 此时按钮变为「已解锁」，点击即可重新锁定并隐藏私密歌曲；
4. 解锁状态**不会写入本地缓存**，刷新页面后自动恢复锁定。

#### 2. 曲库明文维护助手

1. 先完成**一级解锁**，播放列表头部会出现「曲库助手」按钮；
2. 点击后输入**二级管理员密码**进入（该助手包含全部直链信息，每次打开都需重新验证）；
3. 在编辑区可直接修改曲库明文 JSON，并提供以下操作：

   - 「格式化对齐」：自动排版 JSON；
   - 「复制明文 JSON」：复制到剪贴板，可粘贴进 `songs.raw.json`；
   - 「下载 raw.json」：下载为 `songs.raw.json` 保存到项目根目录；
   - 「保存修改到服务端曲库」：直接写回服务器 `songs.raw.json`，并立即刷新前端曲库与媒体令牌；
   - 「锁定退出」：重新锁定二级保护。

4. 改动生效方式：在助手中改好明文 → 点击「保存修改到服务端曲库」（服务端会话达到二级权限时才允许写入）；也可以直接编辑服务器上的 `songs.raw.json`。

### 📝 歌词与翻译格式

歌词文件（`.lrc`）支持以下写法，播放器会自动解析并排序：

- 无译文：`[00:12.50]歌词内容`
- 含译文：`[00:12.50]歌词原文 || 歌词译文`（使用两个竖线 `||` 分隔原文与译文）
- 一行多个时间戳：`[00:12.50][01:20.00]歌词内容`（同一句歌词会被复制到每个时间戳）

只有当前歌曲确实包含译文时，歌词区才会出现翻译开关按钮。

### 🌐 跨域资源与自动降级

封面取色、音频频谱与音质解析三项功能依赖音频 / 图片资源返回跨域响应头（`Access-Control-Allow-Origin`）。若资源站未返回该响应头，播放器会自动降级，**不会影响歌曲的正常播放与显示**：

| 功能 | 依赖 | 不可用时 |
| --- | --- | --- |
| 封面自适应配色 | 图片返回跨域头 | 使用按歌曲名生成的保底配色 |
| 音频频谱 | 音频返回跨域头 | 自动隐藏频谱，播放不受影响 |
| 音质解析 | 音频返回跨域头且允许 `Range` 预检 | 显示兜底的 `44.1kHz` / `320kbps` |

补充说明：

- 音频加载失败时会自动去掉 CORS 重新加载，保证歌曲可以正常播放；
- 封面取色失败后会记住该域名，不再对同一站点重复发起无效请求；
- 封面图片按常规方式加载，不受跨域影响，始终正常显示；
- 如需恢复完整效果，可将音频与图片部署到与播放器同源的地址（例如通过反向代理），或在 `components/colorExtractor.ts` 中配置 `CUSTOM_IMAGE_PROXY` 使用自建图片代理；
- 若完全不需要封面取色，可将 `components/colorExtractor.ts` 中的 `ENABLE_COVER_COLOR_EXTRACTION` 设为 `false`，此时不再发起任何额外请求。

### 🔤 歌词翻译的开关

- 桌面端：歌词区右下角的悬浮「译 OFF / 译 ON」按钮；
- 移动端：黑胶唱机页底部工具条中的「译 OFF / 译 ON」按钮；
- 每首歌曲默认**开启**译文显示，切换歌曲时保持当前状态不变；
- 开关选择会被记住（保存在本地），下次访问时沿用上次的设置。

### 🔗 URL 参数播放

#### 1. 播放自定义音乐

通过在 URL 中添加参数来播放自定义音乐，播放器会自动将歌曲添加到播放列表顶部并默认开启单曲循环模式。

**支持的参数：**

- `name`：歌曲名称（必填）
- `audio`：音频文件的直链 URL（必填）
- `artist`：歌手名称（选填，默认为 "Unknown Artist"）
- `cover`：封面图片的 URL（选填，默认使用随机占位图）
- `lrc`：歌词文件的 URL（选填）

**示例 URL：**

```
https://项目地址/?name=SongName&artist=ArtistName&audio=SongUrl&cover=CoverUrl&lrc=LrcUrl
```

#### 2. 播放特定的内置音乐

通过 `player` 参数直接播放曲库（`songs.raw.json`）中已配置的歌曲。

**使用方法：**

```
https://项目地址/?player=歌曲名称
```

播放器会自动：

- 在内置的音乐列表中找到这首歌；
- 将这首歌移动到播放列表的顶部并作为当前歌曲；
- 将播放模式设置为单曲循环。

**注意：**

- 如果传入的 `player` 名称在列表中不存在，播放器将按照默认顺序加载第一首歌曲；
- 被标记为隐藏（`hide`）且未解锁的歌曲，无法通过 `player` 参数播放。

**重要提示：** 由于浏览器限制，以上两种参数方式都不会自动播放，会显示弹窗提醒，需要手动点击播放按钮开始播放。

## 🖥️ 命令

| 命令 | 作用 |
| --- | --- |
| `npm install` | 安装依赖 |
| `npm run dev` | 本地开发（含 Vite HMR，勿用于公开部署） |
| `npm run build` | 构建前端静态产物到 `dist/` |
| `npm run preview` | 本地预览 `dist/` |
| `npm start` | 启动 Node 服务端，托管 `dist/` 与 `/api/*` |
| `npm run sync:songs` | 校验并同步歌曲明文曲库 |
| `npm run hash:password -- 你的密码` | 生成规范 `$scrypt$` 密码哈希 |

## 🔌 接口清单

| 方法 | 接口 | 用途 |
| --- | --- | --- |
| `GET` | `/api/songs` | 按当前会话权限下发可见歌曲、隐藏数量与不透明媒体地址 |
| `POST` | `/api/auth` | 校验一级 / 二级管理员密码并设置会话 Cookie |
| `POST` | `/api/auth/hash` | 二级权限下生成规范 `$scrypt$` 哈希（有限流） |
| `GET` | `/api/vault` | 二级权限下读取曲库明文 |
| `POST` | `/api/vault` | 二级权限下保存曲库明文到 `songs.raw.json` |
| `GET` / `HEAD` | `/api/media/<index>.<exp>.<token>/audio|lrc|cover` | 校验会话与令牌后代理转发真实媒体资源 |

## 🏗️ 技术栈

- **运行时**：Node.js
- **前端**：React 19、TypeScript、Tailwind CSS 3（编译后静态产物）
- **构建**：Vite 6、PostCSS、Autoprefixer
- **服务端**：内置 `http` 模块（零额外服务端依赖）、Node `crypto` scrypt / HMAC
- **图标**：lucide-react

## 📂 项目结构

```
Revelation-Music-Player/
├── index.html                       # HTML 入口与 favicon
├── index.tsx                        # React 入口
├── App.tsx                          # 播放器主逻辑、曲库加载与解锁状态
├── types.ts / utils.ts              # 类型定义与工具函数
├── index.css                        # Tailwind 入口样式
├── tailwind.config.js               # Tailwind 扫描路径
├── postcss.config.js                # PostCSS 插件配置
├── vite.config.ts                   # 域名白名单与端口
├── songs.raw.json                   # 歌曲明文曲库
├── .env.example                     # 服务端环境变量示例
├── package.json                     # 依赖与启动脚本
├── server/
│   ├── index.js                     # 静态托管、会话、鉴权、媒体代理
│   └── passwordHash.js              # scrypt 多格式校验与规范哈希生成
├── scripts/
│   ├── syncVault.js                 # 曲库同步校验
│   └── genPasswordHash.js           # hash:password 命令行入口
├── components/                      # 播放器界面与音频分析组件
├── public/assets/                   # logo 与 favicon
├── dist/                            # 构建产物（由 npm run build 生成）
├── LICENSE
├── README.md                        # 中文文档
└── README_EN.md                     # 英文文档
```

## ⚙️ 实现说明

1. 生产环境不使用 `npm run dev`：Vite HMR WebSocket 在移动端断开会触发整页刷新，改由 `server/index.js` 托管静态产物；
2. 媒体地址中的 `index` 是曲库原始下标，`exp` 与会话有效期一致，令牌由 `SESSION_SECRET` 与 `VAULT_SALT` 经 HMAC 派生（验签走密钥环），解锁 / 锁定不会改变当前歌曲的媒体地址；
3. `/api/media` 按 `PROXY_FIELDS` 决定代理哪些字段，音频与歌词默认代理，封面可设为 CDN 直连；媒体响应统一 `private, no-store`，直接地址栏打开会被拒绝；
4. 封面与歌词在服务端有短期内存缓存，音频 Range 请求不缓存；
5. 音质解析优先采用 MP3 / FLAC / WAV 帧头码率，避免未缓冲完成时浏览器估算时长导致码率剧烈波动；
6. 会话状态与解锁状态保存在自包含的签名 Cookie 中，重建容器后不会清空；支持滑动续期与过期宽限，长时间听歌切换下一首不会因会话过期失败；登出仅清除解锁权限并保留同一会话与媒体令牌有效期，以保证重新锁定时正在播放的音频不被重载；由于无状态，旧 Cookie 在其宽限期内仍有效。

## 📄 开源许可证

本项目基于 [MIT License](LICENSE) 协议发布。

---

<div align="center">
<b>把喜欢的歌，安静地听完。🎵</b>
</div>
