// 打包 Windows 发行版：dist 构建产物 + 一键启动脚本 + 使用说明 → release/Keepsake-vX.Y.Z-win.zip
// 用法：npm run build && node scripts/package-release.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const distDir = path.join(root, 'dist');
const packagingDir = path.join(root, 'packaging');
const releaseDir = path.join(root, 'release');
const name = `Keepsake-v${version}`;
const zipPath = path.join(releaseDir, `${name}-win.zip`);

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('未找到 dist/index.html，请先运行 npm run build');
  process.exit(1);
}

function readDist(dir, prefix, out) {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const e of entries) {
    const full = path.join(dir, e.name);
    const rel = `${prefix}/${e.name}`;
    if (e.isDirectory()) readDist(full, rel, out);
    else out.push({ rel, data: fs.readFileSync(full), mtime: fs.statSync(full).mtime });
  }
  return out;
}

function textEntry(file, rel, { crlf = true, bom = false, versionReplace = false } = {}) {
  let text = fs.readFileSync(path.join(packagingDir, file), 'utf8');
  if (crlf) text = text.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n');
  if (versionReplace) text = text.replace(/\{\{VERSION\}\}/g, version);
  let data = Buffer.from(text, 'utf8');
  if (bom) data = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), data]);
  return { rel: `${name}/${rel}`, data, mtime: new Date() };
}

// 1. 应用构建产物
const entries = readDist(distDir, name, []);
// 2. 一键启动脚本与说明
//    bat 保持纯 ASCII + CRLF（避免 cmd 在 chcp 65001 下解析中文批处理出错）；
//    serve.ps1 与 使用说明.txt 写 UTF-8 BOM（Windows PowerShell 5.1 / 记事本都能正确识别中文）。
entries.push(textEntry('打开 Keepsake.bat', '打开 Keepsake.bat'));
entries.push(textEntry('serve.ps1', 'serve.ps1', { bom: true }));
entries.push(textEntry('使用说明.txt', '使用说明.txt', { bom: true, versionReplace: true }));

// 3. 生成 zip（无第三方依赖的最小 ZIP 写入器，UTF-8 文件名，deflate 压缩）
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function dosTime(d) {
  const time = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((Math.floor(d.getSeconds() / 2)) & 0x1f);
  const date = (((d.getFullYear() - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0x0f) << 5) | (d.getDate() & 0x1f);
  return { time, date };
}

const chunks = [];
const central = [];
let offset = 0;
const FLAG_UTF8 = 0x0800;

for (const f of entries) {
  const data = f.data;
  const nameBuf = Buffer.from(f.rel, 'utf8');
  const crc = crc32(data);
  const deflated = zlib.deflateRawSync(data, { level: 9 });
  const useDeflate = deflated.length < data.length;
  const method = useDeflate ? 8 : 0;
  const body = useDeflate ? deflated : data;
  const { time, date } = dosTime(f.mtime);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(FLAG_UTF8, 6);
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(time, 10);
  local.writeUInt16LE(date, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28);
  chunks.push(local, nameBuf, body);

  const cd = Buffer.alloc(46);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE(20, 4);
  cd.writeUInt16LE(20, 6);
  cd.writeUInt16LE(FLAG_UTF8, 8);
  cd.writeUInt16LE(method, 10);
  cd.writeUInt16LE(time, 12);
  cd.writeUInt16LE(date, 14);
  cd.writeUInt32LE(crc, 16);
  cd.writeUInt32LE(body.length, 20);
  cd.writeUInt32LE(data.length, 24);
  cd.writeUInt16LE(nameBuf.length, 28);
  cd.writeUInt16LE(0, 30);
  cd.writeUInt16LE(0, 32);
  cd.writeUInt16LE(0, 34);
  cd.writeUInt16LE(0, 36);
  cd.writeUInt32LE(0, 38);
  cd.writeUInt32LE(offset, 42);
  central.push(cd, nameBuf);

  offset += local.length + nameBuf.length + body.length;
}

const cdBuf = Buffer.concat(central);
const eocd = Buffer.alloc(22);
eocd.writeUInt32LE(0x06054b50, 0);
eocd.writeUInt16LE(0, 4);
eocd.writeUInt16LE(0, 6);
eocd.writeUInt16LE(entries.length, 8);
eocd.writeUInt16LE(entries.length, 10);
eocd.writeUInt32LE(cdBuf.length, 12);
eocd.writeUInt32LE(offset, 16);
eocd.writeUInt16LE(0, 20);

fs.mkdirSync(releaseDir, { recursive: true });
fs.writeFileSync(zipPath, Buffer.concat([...chunks, cdBuf, eocd]));

const size = fs.statSync(zipPath).size;
console.log(`已生成：${path.relative(root, zipPath)}`);
console.log(`版本：v${version} · 文件数：${entries.length} · 大小：${(size / 1024).toFixed(1)} KB`);
for (const f of entries.filter((x) => !x.rel.includes('/assets/') && !x.rel.includes('/sample/')).slice(0, 18)) {
  console.log('  ' + f.rel);
}
console.log(`  ... 另有 assets/ 与 sample/ 下共 ${entries.filter((x) => x.rel.includes('/assets/') || x.rel.includes('/sample/')).length} 个文件`);
