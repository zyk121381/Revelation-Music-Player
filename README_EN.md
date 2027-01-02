<div align="right">
  <a title="English" href="README_EN.md"><img src="https://img.shields.io/badge/-English-A31F34?style=for-the-badge" alt="English"></a>
  <a title="简体中文" href="README.md"><img src="https://img.shields.io/badge/-%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-545759?style=for-the-badge" alt="简体中文"></a>
</div>

<div align="center">

# 🎵 Revelation Music Player

**A responsive music player built with React and Tailwind CSS, with a hidden vault, server-side media proxy and an immersive listening UI.**

![WakaTime](https://wakatime.com/badge/user/a2c9dcda-13d4-4457-81cb-c15737459130/project/11cc0095-c6c5-4076-849f-3cd5a0607434.svg) ![Release](https://img.shields.io/github/v/release/zyk121381/Revelation-Music-Player?style=flat) ![License](https://img.shields.io/badge/license-MIT-green)

*Coding time tracked since Oct 19, 2026, 17:38 (UTC+8).*

</div>

## ✨ Features

### 🎧 Playback and UI

- **Lyrics Support:** Automatically synchronized lyrics display for an immersive listening experience;
- **Lyrics Translation:** Bilingual lyrics in the form of `original || translation`, with a toggle to show or hide translations;
- **Responsive Design:** Cross-platform adaptation providing a smooth experience on any device size;
- **Mobile Dual Views:** A vinyl turntable view and an immersive lyrics view, switchable by swiping left or right;
- **Immersive UI:** Modern, minimalist design focused on the music playback experience;
- **Audio Spectrum:** Real-time spectrum visualization on desktop (requires CORS headers on the audio; hidden automatically otherwise);
- **Cover-driven Adaptive Palette:** The dominant cover color builds the whole UI palette — lyrics, progress bar, spectrum, buttons and more follow it, with dedicated handling for very dark and monochrome covers;
- **Audio Quality Analysis:** Shows the real sample rate and bitrate of the current song (e.g. `44.1kHz` / `320kbps`);
- **Playlist Management:** Supports adding, deleting and sorting songs;
- **Playback Controls:** Play, pause, previous, next, playback speed and progress bar control;
- **Volume Control:** Supports volume adjustment (default initial volume is 70%);
- **URL Parameter Playback:** Play custom or built-in music via URL parameters;
- ~~**JSON API:** API for fetching real-time music data.~~ (removed in version 1.0.3)

### 🔐 Encrypted Vault and Administration

- **Hidden Songs:** Songs can be marked as hidden and only appear after unlocking with the administrator password;
- **Encrypted Vault:** All song links are stored salted and obfuscated, so no plaintext URLs are exposed in the source code;
- **Server-side Media Proxy:** In production, `server/index.js` serves expiring, session-bound opaque media URLs. Real MP3 / LRC / cover URLs and the vault salt never appear in the built bundle or in DevTools;
- **Vault Editor:** After a second-level password check, the plaintext song library can be edited online and saved back to the server.

## 🚀 Getting Started

### 1. Install and Build

Environment: Node.js

```bash
npm install
npm run build && npm start
```

1. Install dependencies: `npm install`;
2. In `vite.config.ts`, configure your deployed domain in `allowedHosts` and change the port as needed (the port opened on the server must match `vite.config.ts`);
3. Complete "Security Configuration" and "Song Operations" below as needed;
4. Build and serve with the Node server: `npm run build && npm start` (listens on port 5210 by default; override with `PORT`).

> `npm run dev` is for local development only: it injects the Vite HMR WebSocket, which forces a full page reload whenever the connection drops on mobile networks. Do not use it for public deployment.

### 2. Security Configuration

Fill in the following variables in the 1Panel environment variables or the project `.env` before deployment (the values in `.env.example` are examples only):

| Variable | Purpose |
| --- | --- |
| `VAULT_SALT` | Required; server-side vault salt / media token key. The server refuses to start without it |
| `SESSION_SECRET` | Recommended; session and media token signing key; if omitted, a random value is generated on each start and old links stop working |
| `SESSION_SECRET_PREVIOUS` | Optional; old secret(s) retained during a seamless rotation (comma-separated, multiple allowed). Signing uses only `SESSION_SECRET`; verification accepts both the current and previous keys — see "Session Renewal and Seamless SESSION_SECRET Rotation" below |
| `LEVEL_1_PASSWORD_HASH` | Level 1 password hash, used to reveal hidden songs in the playlist |
| `LEVEL_2_PASSWORD_HASH` | Level 2 password hash, used to enter the vault plaintext editor |
| `COOKIE_SECURE` | Keep `true` for HTTPS; set `false` for local HTTP testing so the session cookie is stored |
| `PORT` | Listening port, default `5210` |
| `PROXY_FIELDS` | Comma-separated fields whose real URLs are hidden behind the server proxy (`url` audio, `lrc` lyrics, `cover` artwork); defaults to all three. Set `url,lrc` to serve cover art directly from the CDN for faster first paint |
| `MEDIA_TTL_SECONDS` | Proxy URL lifetime in seconds, default `3600`; must exceed the longest song duration |

Password hashes live only in server environment variables; the frontend bundle contains no password hashes or salt, and all verification happens on the server.

### 3. Session Renewal and Seamless SESSION_SECRET Rotation

Both the session cookie and media tokens are HMAC-signed. The session itself is stored in a **self-contained signed cookie** (`rm_sid`), with no dependency on process memory, so rebuilding the container after an environment-variable change does not sign users out. It also supports **sliding renewal + expiry grace**:

- The cookie is re-signed and extended by 12 hours (capped at a 7-day absolute lifetime) only when less than 6 hours remain, it has already expired, or it was signed with an older key. The many audio Range requests during playback do not emit a `Set-Cookie` on every request;
- Within 24 hours after the cookie expires, the original cookie can still seamlessly renew it, preserving `sid` and unlock state. Media URLs already issued in the page do not break just because their `exp` is in the past, so switching to the next song after a long listening session does not fail;
- A session has a hard ceiling of 7 days from initial issuance (`SESSION_MAX_LIFETIME`), after which a fresh session is required.

Setting `SESSION_SECRET_PREVIOUS` lets open pages and playing audio links keep passing verification during a key rotation:

1. In 1Panel, put the old secret into `SESSION_SECRET_PREVIOUS` and a new random secret into `SESSION_SECRET`, then confirm and restart the container (secrets containing `$` still need `$$`);
2. Existing sessions and old media links remain valid and their cookies are re-signed with the new key on the next request; new visitors directly receive cookies and media links signed with the new key;
3. After 48 hours (12-hour session lifetime + 24-hour grace), clear `SESSION_SECRET_PREVIOUS` and restart. Tokens signed with the old key become permanently invalid and the rotation is complete.

> During the transition the old key is still accepted — that is the price of not kicking users out: **if you suspect the secret has leaked, skip `SESSION_SECRET_PREVIOUS` and rotate `SESSION_SECRET` directly to force invalidation**. `VAULT_SALT` also feeds the media-token HMAC; if you ever rotate it, it must be handled with the same keyring approach (or removed from the token formula).

Generate a random salt:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

#### Administrator Password Hashes

`scrypt` is recommended (built into Node, resistant to GPU offline cracking) in the canonical `$scrypt$<salt>$<hex>` format; legacy 64-character SHA-256 hashes remain accepted. Generate a canonical hash:

```bash
node -e 'const c=require("crypto"),p=process.argv[1],s=c.randomBytes(16).toString("hex");console.log("$scrypt$"+s+"$"+c.scryptSync(p,s,64).toString("hex"))' 'your-password'
```

**Canonical format:**

- `<salt>` is a literal string (32 hex characters in the example above). The server passes it **as a string** to `crypto.scryptSync`; it is **not** hex-decoded;
- `<hex>` is the hex encoding of a **64-byte** derived key (128 hex characters);
- A valid hash looks like `$scrypt$<32-char-salt>$<128-char-hex>` — total length **169**;
- Online scrypt tools that hex-decode the salt and output only 32 bytes (64 hex chars) use a different convention; the server also accepts them as described below, though the command above is still recommended.

**Escaping `$` in 1Panel / docker-compose.yml (the most common pitfall)**:

Docker Compose interpolates `$xxx` inside environment variable values. If you paste `$scrypt$<salt>$<hex>` directly into the **1Panel "Environment Variables"** field or into `docker-compose.yml`, Compose expands `$scrypt` to an empty string, so the container only receives `$<salt>$<hex>` (missing the `$scrypt$` prefix, length 161). The server then falls through to SHA-256 verification and **every password is rejected**.

Therefore, in **1Panel environment variables / docker-compose.yml, double every `$` as `$$`**:

```ini
# Correct in 1Panel env UI / docker-compose.yml (every $ doubled)
LEVEL_1_PASSWORD_HASH=$$scrypt$$<salt>$$<hex>
LEVEL_2_PASSWORD_HASH=$$scrypt$$<salt>$$<hex>
```

After saving, 1Panel rebuilds the container. Verify the value the container actually received:

```bash
docker exec Revelation-Music printenv LEVEL_1_PASSWORD_HASH
# Must start with a single $scrypt$ and be 169 characters long
# (not $$scrypt$$, and not the truncated 161-character form)
```

Two different config locations, two different rules:

- **Project `.env` file** (parsed by dotenv, no Compose interpolation): use **single** `$` — `$scrypt$<salt>$<hex>`, do **not** double it;
- **1Panel environment variables / docker-compose.yml** (processed by Compose interpolation): use **double** `$$` — `$$scrypt$$<salt>$$<hex>`. Any `$` appearing in `VAULT_SALT`, `SESSION_SECRET`, etc. must also be doubled.

If Windows PowerShell makes `node -e '...require("crypto")...'` fail with `ERR_INVALID_ARG_TYPE` (PowerShell strips the inner double quotes, so `require(crypto)` resolves to Node's global `crypto` object), run the command in Bash/WSL, or save it to a `.js` file and run `node gen_hash.js your-password`. Changing `VAULT_SALT` or password hashes rebuilds the container and requires refreshing the page and re-entering the administrator password; rotating only `SESSION_SECRET` can keep users online via the seamless rotation above.

**Online scrypt generators are also supported (multi-format compatible)**:

As long as the generator uses Node defaults `N=16384, r=8, p=1` (server caps: `N<=65536, r<=8, p<=2, key length<=128 bytes`), any of these formats can be put directly into the environment variable:

- `$scrypt$<hex-salt>$<hex-hash>`: the salt is tried **both as a literal string and as hex-decoded bytes**. So sites like box3.cn that output a hex salt plus a `dkLen=32` byte key work by joining their "salt" and "derived key" fields as `$scrypt$<salt>$<hash>` (length 105);
- PHC strings `$scrypt$N=16384,r=8,p=1$<base64-salt>$<base64-hash>` (also `ln=14` and base64url);
- passlib / Django strings `[$]scrypt$16384$8$1$<base64-salt>$<base64-hash>`;
- `<hex-salt>:<hex-hash>`;
- Legacy 64-character SHA-256 hashes remain accepted.

**No external website needed: generate canonical hashes locally / on the server**:

```bash
npm run hash:password -- your-password
# or avoid leaving the password in shell history:
echo your-password | npm run hash:password
```

Additionally, a session with **level 2** unlocked can call `POST /api/auth/hash` (body `{"password":"..."}`, returns `{"hash":"$scrypt$..."}`, rate limited). Prefer these two methods to avoid parameter/encoding differences from online tools.

### 3. Song Operations

The plaintext song library is maintained in `songs.raw.json` at the project root. The server reads it directly and serves opaque media URLs (`/api/media/<index>.<exp>.<token>/audio|lrc|cover`) via `/api/songs`, proxied by `/api/media`.

1. Add song objects in standard JSON format to `songs.raw.json`:

   - `"name"`: Song name (string)
   - `"artist"`: Artist (string)
   - `"url"`: URL of the audio file (string)
   - `"cover"`: URL of the cover image (string)
   - `"lrc"`: URL of the lyrics file (string)
   - `"hide"`: Whether the song is hidden (optional; `true` or `"true"` hides it from the list until an administrator unlocks it)

2. Run the optional validation command:

   ```bash
   npm run sync:songs
   ```

   (Equivalent to `node scripts/syncVault.js`; the server reloads `songs.raw.json` on startup or whenever the vault editor saves, so no frontend rebuild is needed)

3. ~Access `/list` to get the music details list.~ (removed in version 1.0.3)

### 4. Verify

```bash
npm run build && npm start
# Check that the page and library API respond:
curl -I http://127.0.0.1:5210/
curl http://127.0.0.1:5210/api/songs
```

After confirming environment variable changes in 1Panel, the container is rebuilt. If your password hashes were entered with `$$`, check that the container actually received a leading single `$scrypt$` via `docker exec Revelation-Music printenv LEVEL_1_PASSWORD_HASH`.

## 🎛️ Usage

### 🔑 Administrator Features

#### 1. Revealing Hidden Songs

1. Open the playlist and click "显示隐藏" / "Show Hidden" in the top-right corner;
2. Enter the **level 1 administrator password**. Verified hidden tracks appear in the list with a "隐藏" / "Hidden" badge and take part in sequential and shuffle playback;
3. The button then becomes "已解锁" / "Unlocked"; click it to lock again and hide the private songs;
4. The unlocked state is **never cached locally**, so refreshing the page restores the locked state.

#### 2. Vault Plaintext Editor

1. Unlock with the **level 1 password** first; a "曲库助手" / "Vault Editor" button then appears in the playlist header;
2. Click it and enter the **level 2 administrator password** (the editor exposes every direct link, so it must be verified on each open);
3. Edit the plaintext JSON directly. Available actions:

   - Format / align the JSON;
   - Copy the plaintext JSON (paste it into `songs.raw.json`);
   - Download it as `songs.raw.json` into the project root;
   - Save changes to the server library (writes back to `songs.raw.json` and immediately refreshes the player library and media tokens);
   - Lock and exit, restoring the level 2 protection.

4. To apply changes: edit the plaintext in the editor → click "保存修改到服务端曲库" (requires a level-2 server session). You can also edit `songs.raw.json` directly on the server.

### 📝 Lyrics and Translation Format

The lyrics file (`.lrc`) supports the following formats, which are parsed and sorted automatically:

- Without translation: `[00:12.50]lyric text`
- With translation: `[00:12.50]original text || translated text` (two vertical bars `||` separate the two parts)
- Multiple timestamps on one line: `[00:12.50][01:20.00]lyric text` (the line is duplicated at every timestamp)

The translation toggle only appears when the current song actually contains translations.

### 🌐 Cross-origin Resources and Graceful Degradation

Cover color extraction, the audio spectrum and audio quality analysis rely on the audio/image resources returning the `Access-Control-Allow-Origin` header. When a resource server does not send it, the player degrades automatically — **normal playback and display are never affected**:

| Feature | Requires | When unavailable |
| --- | --- | --- |
| Cover-driven palette | CORS header on the image | A fallback palette generated from the song name is used |
| Audio spectrum | CORS header on the audio | The spectrum is hidden automatically; playback is unaffected |
| Audio quality analysis | CORS header on the audio plus an allowed `Range` preflight | The fallback `44.1kHz` / `320kbps` is displayed |

Additional notes:

- If audio loading fails, it is retried without CORS so the song can always play;
- Once cover extraction fails for a domain, that domain is remembered and no further futile requests are made;
- Cover images are loaded the regular way, so they are never affected by CORS and always display correctly;
- To restore the full experience, serve audio and images from the same origin as the player (for example via a reverse proxy), or configure `CUSTOM_IMAGE_PROXY` in `components/colorExtractor.ts` to use your own image proxy;
- If you do not need cover color extraction at all, set `ENABLE_COVER_COLOR_EXTRACTION` in `components/colorExtractor.ts` to `false` — no extra requests will be made at all.

### 🔤 Toggling Lyrics Translation

- Desktop: the floating "译 OFF / 译 ON" button at the bottom-right of the lyrics area;
- Mobile: the "译 OFF / 译 ON" button in the toolbar at the bottom of the turntable view;
- Translations are **on** by default for every song and the current state is kept when the song changes;
- The choice is remembered locally, so the next visit reuses your last setting.

### 🔗 URL Parameter Playback

#### 1. Play Custom Music

Play custom music by adding parameters to the URL. The player will automatically add the song to the top of the playlist and enable single-loop mode by default.

**Supported Parameters:**

- `name`: Song name (required)
- `audio`: Direct URL of the audio file (required)
- `artist`: Artist name (optional, defaults to "Unknown Artist")
- `cover`: URL of the cover image (optional, defaults to random placeholder)
- `lrc`: URL of the lyrics file (optional)

**Example URL:**

```
https://your-project-address/?name=SongName&artist=ArtistName&audio=SongUrl&cover=CoverUrl&lrc=LrcUrl
```

#### 2. Play Specific Built-in Music

Play songs configured in the vault (`songs.raw.json`) directly using the `player` parameter.

**Usage:**

```
https://your-project-address/?player=SongName
```

The player will automatically:

- Find the song in the built-in music list;
- Move the song to the top of the playlist and set it as the current song;
- Set the playback mode to single-loop.

**Note:**

- If the provided `player` name does not exist in the list, the player will load the first song in the default order;
- Songs marked as hidden (`hide`) cannot be played through the `player` parameter while locked.

**Important:** Due to browser restrictions, neither parameter method will auto-play. A popup reminder will be displayed, requiring you to manually click the play button to start playback.

## 🖥️ Commands

| Command | Purpose |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Local development only (injects Vite HMR; not for public deployment) |
| `npm run build` | Build the static frontend into `dist/` |
| `npm run preview` | Preview `dist/` locally |
| `npm start` | Start the Node server serving `dist/` and `/api/*` |
| `npm run sync:songs` | Validate and sync the plaintext song library |
| `npm run hash:password -- your-password` | Generate a canonical `$scrypt$` password hash |

## 🔌 API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/songs` | Serve visible songs, hidden count and opaque media URLs for the current session |
| `POST` | `/api/auth` | Verify level 1 / level 2 administrator passwords and set the session cookie |
| `POST` | `/api/auth/hash` | Generate a canonical `$scrypt$` hash with level 2 permission (rate limited) |
| `GET` | `/api/vault` | Read the plaintext song library with level 2 permission |
| `POST` | `/api/vault` | Save the plaintext library to `songs.raw.json` with level 2 permission |
| `GET` / `HEAD` | `/api/media/<index>.<exp>.<token>/audio\|lrc\|cover` | Validate session and token, then proxy the real media resource |

## 🏗️ Tech Stack

- **Runtime**: Node.js
- **Frontend**: React 19, TypeScript, Tailwind CSS 3 (compiled static assets)
- **Build**: Vite 6, PostCSS, Autoprefixer
- **Server**: Node built-in `http` module (zero extra server dependencies), Node `crypto` scrypt / HMAC
- **Icons**: lucide-react

## 📂 Project Structure

```
Revelation-Music-Player/
├── index.html                       # HTML entry and favicon
├── index.tsx                        # React entry
├── App.tsx                          # Main player logic, library loading and unlock state
├── types.ts / utils.ts              # Types and helper functions
├── index.css                        # Tailwind stylesheet entry
├── tailwind.config.js               # Tailwind content globs
├── postcss.config.js                # PostCSS plugins
├── vite.config.ts                   # Allowed hosts and port
├── songs.raw.json                   # Plaintext song library
├── .env.example                     # Server environment variable template
├── package.json                     # Dependencies and scripts
├── server/
│   ├── index.js                     # Static serving, sessions, auth, media proxy
│   └── passwordHash.js              # Multi-format scrypt verification and hash generation
├── scripts/
│   ├── syncVault.js                 # Library sync / validation
│   └── genPasswordHash.js           # hash:password CLI entry
├── components/                      # Player UI and audio analysis components
├── public/assets/                   # Logo and favicon
├── dist/                            # Build output (generated by npm run build)
├── LICENSE
├── README.md                        # Chinese documentation
└── README_EN.md                     # English documentation
```

## ⚙️ Implementation Notes

1. Production does not use `npm run dev`: a dropped Vite HMR WebSocket forces a full page reload on mobile, so `server/index.js` serves the static build instead;
2. `index` in a media URL is the raw library index, `exp` matches the session lifetime, and the token is derived via HMAC from `SESSION_SECRET` and `VAULT_SALT` (verification tries a keyring), so unlocking or locking does not change the current song's media URL;
3. `/api/media` proxies only the fields enabled in `PROXY_FIELDS`; audio and lyrics are proxied by default while covers can come directly from the CDN. Media responses use `private, no-store` and direct address-bar opens are denied;
4. Covers and lyrics have a short-lived in-memory server cache; audio Range requests are never cached;
5. Audio quality analysis trusts MP3 / FLAC / WAV frame header bitrate first, avoiding wild swings from browser-estimated duration before full buffering;
6. Session and unlock state live in a self-contained signed cookie and survive container rebuilds; sliding renewal with an expiry grace keeps long listening sessions alive when switching songs. Logging out only clears unlock permissions while preserving the same session and media-token lifetime, so re-locking does not reload the currently playing audio. Because it is stateless, an old cookie remains valid during its grace period.

## 📄 License

Released under the [MIT License](LICENSE).

---

<div align="center">
<b>Listen to the songs you love, in peace. 🎵</b>
</div>
