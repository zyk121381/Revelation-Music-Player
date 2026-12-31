import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rawPath = path.resolve(__dirname, '../songs.raw.json');

if (!fs.existsSync(rawPath)) {
  console.error('❌ 未找到 songs.raw.json 文件！请确保该文件存在于项目根目录下。');
  process.exit(1);
}

try {
  const songs = JSON.parse(fs.readFileSync(rawPath, 'utf8'));
  if (!Array.isArray(songs)) throw new Error('songs.raw.json 必须是一个歌曲数组 []！');
  const hidden = songs.filter(s => s.hide === 'true' || s.hide === true).length;
  console.log(`✅ 曲库校验通过：共 ${songs.length} 首歌曲（其中 ${hidden} 首隐藏）。`);
  console.log('ℹ️  曲库现由 server/index.js 在服务端读取，前端构建产物不再包含密文或直链。');
} catch (err) {
  console.error('❌ 校验失败，请检查 songs.raw.json 格式是否正确：', err.message);
  process.exit(1);
}
