<div align="right">
  <a title="English" href="README_EN.md"><img src="https://img.shields.io/badge/-English-A31F34?style=for-the-badge" alt="English" /></a>
  <a title="简体中文" href="README.md"><img src="https://img.shields.io/badge/-%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-545759?style=for-the-badge" alt="简体中文"></a>
</div>

# ✔ [Revelation Music Player](https://github.com/zyk121381/Revelation-Music-Player)

<div align="center">

[![WakaTime](https://wakatime.com/badge/user/a2c9dcda-13d4-4457-81cb-c15737459130/project/11cc0095-c6c5-4076-849f-3cd5a0607434.svg)](https://wakatime.com/badge/user/a2c9dcda-13d4-4457-81cb-c15737459130/project/11cc0095-c6c5-4076-849f-3cd5a0607434) [![License](https://img.shields.io/github/license/zyk121381/Revelation-Music-Player)](https://github.com/zyk121381/Revelation-Music-Player/blob/main/LICENSE) [![Release](https://img.shields.io/github/v/release/zyk121381/Revelation-Music-Player)](https://github.com/zyk121381/Revelation-Music-Player/releases)

*Coding time tracked since Oct 19, 2026, 17:38 (UTC+8).*

</div>

A modern, responsive music player built with React and Tailwind CSS, featuring playlist management, lyrics support, and an immersive UI design.

## ⭐ Features

- **Lyrics Support:** Automatically synchronized lyrics display for an immersive listening experience.
- **Lyrics Translation:** Bilingual lyrics in the form of `original || translation`, with a toggle to show or hide translations.
- **Responsive Design:** Cross-platform adaptation providing a smooth user experience on any device size.
- **Mobile Dual Views:** A vinyl turntable view and an immersive lyrics view, switchable by swiping left or right.
- **Immersive UI:** Modern and minimalist design focused on the music playback experience.
- **Audio Spectrum:** Real-time audio spectrum visualization on the desktop version, enhancing visual effects (requires CORS headers on the audio file; hidden automatically otherwise).
- **Cover-driven Adaptive Palette:** The dominant color of the current cover is extracted in real time to build the whole UI palette — lyrics, progress bar, spectrum, buttons and more follow it, with dedicated handling for very dark and monochrome covers.
- **Audio Quality Analysis:** Shows the real sample rate and bitrate of the current song (e.g. `44.1kHz` / `320kbps`).
- **Playlist Management:** Supports adding, deleting, playback speed controllingand sorting songs.
- **Hidden Songs:** Songs can be marked as hidden and only appear after unlocking with the administrator password.
- **Encrypted Vault:** All song links are stored salted and obfuscated, so no plaintext URLs are exposed in the source code.
- **Vault Editor:** After a second-level password check, the plaintext song library can be edited online and re-encrypted in one click.
- **Playback Controls:** Includes play, pause, previous, next, and progress bar control.
- **Volume Control:** Supports volume adjustment (default initial volume is 70%).
- **URL Parameter Playback:** Supports playing custom music and built-in music via URL parameters.
- ~~**JSON API:** API interface for fetching real-time music data.~~ (removed in version 1.0.3)

## ⚡ Quick Start / 📄 Documentation

### Deployment

**Environment:** Node.js

1. Install dependencies: `npm install`
2. In the `vite.config.ts` file, configure the domain name of the deployed website within the `allowedHosts` field, and modify the port as needed (Note: the port opened when deploying the website on the server must match the port configured in `vite.config.ts`).
3. Complete the "Security Configuration" and "Song Operations" sections below as needed.
4. Build and serve with the Node server: `npm run build && npm start` (listens on port 5210 by default; override with `PORT`).

> `npm run dev` is for local development only: it injects the Vite HMR WebSocket, which forces a full page reload whenever the connection drops on mobile networks. Do not use it for public deployment.
> In production, `server/index.js` reads the library on the server and proxies audio/lyrics/covers. Real MP3 / LRC / cover URLs and the vault salt never appear in the built bundle or in DevTools.

### Song Operations

The plaintext song library is maintained in `songs.raw.json` at the project root. The server reads it directly and serves opaque media URLs (`/api/media/<token>/audio|lrc|cover`) via `/api/songs`, proxied by `/api/media`.

1. Add song objects in standard JSON format to `songs.raw.json`.

   - `"name"`: Song name (string)
   - `"artist"`: Artist (string)
   - `"url"`: URL of the audio file (string)
   - `"cover"`: URL of the cover image (string)
   - `"lrc"`: URL of the lyrics file (string)
   - `"hide"`: Whether the song is hidden (optional; `true` or `"true"` hides it from the list until an administrator unlocks it)
2. Run the optional validation command:

   ```
   npm run sync:songs
   ```

   (Equivalent to `node scripts/syncVault.js`; the server reloads `songs.raw.json` on startup or whenever the vault editor saves, so no frontend rebuild is needed)
3. ~Access `/list` to get the music details list.~ (removed in version 1.0.3)

### Lyrics and Translation Format

The lyrics file (`.lrc`) supports the following formats, which are parsed and sorted automatically:

- Without translation: `[00:12.50]lyric text`
- With translation: `[00:12.50]original text || translated text` (two vertical bars `||` separate the two parts)
- Multiple timestamps on one line: `[00:12.50][01:20.00]lyric text` (the line is duplicated at every timestamp)

The translation toggle only appears when the current song actually contains translations.

### Cross-origin Resources and Graceful Degradation

Cover color extraction, the audio spectrum and audio quality analysis rely on the audio/image resources returning the `Access-Control-Allow-Origin` header. When a resource server does not send it, the player degrades automatically — **normal playback and display are never affected**:

| Feature | Requires | When unavailable |
|---|---|---|
| Cover-driven palette | CORS header on the image | A fallback palette generated from the song name is used |
| Audio spectrum | CORS header on the audio | The spectrum is hidden automatically; playback is unaffected |
| Audio quality analysis | CORS header on the audio plus an allowed `Range` preflight | The fallback `44.1kHz` / `320kbps` is displayed |

Additional notes:

- If audio loading fails, it is retried without CORS so the song can always play;
- Once cover extraction fails for a domain, that domain is remembered and no further futile requests are made;
- Cover images are loaded the regular way, so they are never affected by CORS and always display correctly;
- To restore the full experience, serve audio and images from the same origin as the player (for example via a reverse proxy), or configure `CUSTOM_IMAGE_PROXY` in `components/colorExtractor.ts` to use your own image proxy;
- If you do not need cover color extraction at all, set `ENABLE_COVER_COLOR_EXTRACTION` in `components/colorExtractor.ts` to `false` — no extra requests will be made at all.

### Security Configuration (Required Before Deployment)

The values shipped in this repository are **placeholders**. Replace them with your own before going live, otherwise the encrypted vault and the admin features will not work.

1. **Server environment variables**

   Copy `.env.example` to `.env` (or configure the container's `.env`) with these values, and **never commit `.env`**:

   - `VAULT_SALT` (required): server-side library salt / media token key. The server refuses to start without it.
   - `SESSION_SECRET` (recommended): session and media token signing key; if omitted, a random value is generated on each start and old links stop working.
   - `LEVEL_1_PASSWORD_HASH`, `LEVEL_2_PASSWORD_HASH`: server-side password hashes (the frontend still keeps a copy for UI validation until the next migration).
   - `COOKIE_SECURE`: keep `true` for HTTPS; set `false` for local HTTP testing so the session cookie is stored.
   - `PORT`: listening port, default `5210`.
   - `PROXY_FIELDS`: comma-separated fields whose real URLs are hidden behind the server proxy (`url` audio, `lrc` lyrics, `cover` artwork); defaults to all three. Set `url,lrc` to serve cover art directly from the CDN for faster first paint.
   - `MEDIA_TTL_SECONDS`: proxy URL lifetime in seconds, default `3600`; must exceed the longest song duration.

   Generate a random salt:

   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

2. **Administrator password hashes**

   Configure the same two hashes in the server environment and in `security.ts` (only irreversible hashes are stored, never plaintext passwords):

   - `LEVEL_1_PASSWORD_HASH`: level 1 password, used to **reveal hidden songs** in the playlist
   - `LEVEL_2_PASSWORD_HASH`: level 2 password, used to enter the **vault plaintext editor**

   The server supports 64-character SHA-256 and `$scrypt$<salt>$<hex>` hashes. Generate a SHA-256 hash:

   ```
   node -e "console.log(require('crypto').createHash('sha256').update('your-password').digest('hex'))"
   ```

3. **Never commit the plaintext library**

   `songs.raw.json` contains every audio and lyrics direct link. Add it to `.gitignore` and commit only placeholder data, otherwise the vault encryption serves no purpose.

### Administrator Features

#### 1. Revealing Hidden Songs

1. Open the playlist and click "显示隐藏" / "Show Hidden" in the top-right corner
2. Enter the **level 1 administrator password**. Verified hidden tracks appear in the list with a "隐藏" / "Hidden" badge and take part in sequential and shuffle playback
3. The button then becomes "已解锁" / "Unlocked"; click it to lock again and hide the private songs
4. The unlocked state is **never cached locally**, so refreshing the page restores the locked state

#### 2. Vault Plaintext Editor

1. Unlock with the **level 1 password** first; a "曲库助手" / "Vault Editor" button then appears in the playlist header
2. Click it and enter the **level 2 administrator password** (the editor exposes every direct link, so it must be verified on each open)
3. Edit the plaintext JSON directly. Available actions:

   - Format / align the JSON
   - Copy the plaintext JSON (paste it into `songs.raw.json`)
   - Download it as `songs.raw.json` into the project root
   - Save changes to the server library (writes back to `songs.raw.json` and immediately refreshes the player library and media tokens)
   - Lock and exit, restoring the level 2 protection
4. To apply changes: edit the plaintext in the editor → click "保存修改到服务端曲库" (requires a level-2 server session). You can also edit `songs.raw.json` directly on the server.

### Toggling Lyrics Translation

- Desktop: the floating "译 OFF / 译 ON" button at the bottom-right of the lyrics area
- Mobile: the "译 OFF / 译 ON" button in the toolbar at the bottom of the turntable view
- Translations are **on** by default for every song and the current state is kept when the song changes
- The choice is remembered locally, so the next visit reuses your last setting

### URL Parameter Playback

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

Play songs configured in the vault (`songs.raw.json` / `constants.ts`) directly using the `player` parameter.

**Usage:**

```
https://your-project-address/?player=SongName
```

The player will automatically:

- Find the song in the built-in music list
- Move the song to the top of the playlist and set it as the current song
- Set the playback mode to single-loop

**Note:**

- If the provided `player` name does not exist in the list, the player will load the first song in the default order.
- Songs marked as hidden (`hide`) cannot be played through the `player` parameter while locked.

**Important:** Due to browser restrictions, neither parameter method will auto-play. A popup reminder will be displayed, requiring users to manually click the play button to start playback.
