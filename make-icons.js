// 만두 홀퍼즐 — 아이콘 생성기 (외부 라이브러리 없이 PNG 직접 인코딩)
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

const OUT = __dirname;

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const body = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function hex(h, a = 1) {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a];
}

// ---------- 도형 (0..1 정규좌표) ----------
function inPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function makeDraw(w, h, scale) {
  const buf = Buffer.alloc(w * h * 4);
  const S = 3; // 슈퍼샘플링
  function put(i, c, cov) {
    const o = i * 4;
    const a = Math.min(1, c[3] * cov);
    const da = buf[o + 3] / 255;
    const na = a + da * (1 - a);
    if (na <= 0) return;
    for (let k = 0; k < 3; k++) {
      buf[o + k] = Math.round((c[k] * a + buf[o + k] * da * (1 - a)) / na);
    }
    buf[o + 3] = Math.round(na * 255);
  }
  return {
    buf,
    poly(pts, color) {
      const P = pts.map(p => [p[0] * w, p[1] * h]);
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      for (const p of P) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
      minX = Math.max(0, Math.floor(minX)); maxX = Math.min(w - 1, Math.ceil(maxX));
      minY = Math.max(0, Math.floor(minY)); maxY = Math.min(h - 1, Math.ceil(maxY));
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          let hit = 0;
          for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
            if (inPoly(x + (sx + 0.5) / S, y + (sy + 0.5) / S, P)) hit++;
          }
          if (hit) put(y * w + x, color, hit / (S * S));
        }
      }
    }
  };
}

function brushIcon(size, file, scale) {
  const w = size, h = size;
  const d = makeDraw(w, h, scale);
  const bg = hex('#0a0d1c');

  // 배경 (둥근 사각형)
  const r = 0.22, s = 0.02;
  const rr = [];
  const corner = (cx, cy, a0) => {
    for (let i = 0; i <= 12; i++) {
      const a = a0 + (i / 12) * (Math.PI / 2);
      rr.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  corner(s + r, s + r, Math.PI);
  corner(1 - s - r, s + r, -Math.PI / 2);
  corner(1 - s - r, 1 - s - r, 0);
  corner(s + r, 1 - s - r, Math.PI / 2);
  d.poly(rr, bg);

  const k = 0.5 + (scale - 0.5); // maskable 대응: 전체 축소
  const T = (p) => [0.5 + (p[0] - 0.5) * scale, 0.5 + (p[1] - 0.5) * scale];

  const A = T([0.50, 0.30]), B = T([0.93, 0.55]), C = T([0.50, 0.80]), D = T([0.07, 0.55]);
  const drop = 0.10 * scale;

  // 슬래브 옆면
  d.poly([D, C, [C[0], C[1] + drop], [D[0], D[1] + drop]], hex('#1d2440'));
  d.poly([C, B, [B[0], B[1] + drop], [C[0], C[1] + drop]], hex('#242c4f'));
  // 슬래브 윗면
  d.poly([A, B, C, D], hex('#3b4475'));

  // 구멍
  const hc = T([0.50, 0.575]), hw = 0.155 * scale, hh = 0.088 * scale;
  const hole = [[hc[0], hc[1] - hh], [hc[0] + hw, hc[1]], [hc[0], hc[1] + hh], [hc[0] - hw, hc[1]]];
  d.poly(hole, hex('#05070f'));
  d.poly([[hole[3][0], hole[3][1]], [hole[2][0], hole[2][1]], [hole[2][0], hole[2][1] + 0.035], [hole[3][0], hole[3][1] + 0.035]], hex('#0b1122'));

  // 막대 (구멍에 꽂힌 3칸)
  const bw = 0.062 * scale, top = T([0.50, 0.16]);
  const bx0 = hc[0] - bw * 2.0, bx1 = hc[0] + bw * 2.0;
  const colL = hex('#f59e0b'), colR = hex('#fbbf24'), colT = hex('#fde68a');

  const baseY = hc[1] + hh * 0.55;
  // 왼쪽 면
  d.poly([[bx0, top[1] + 0.02], [hc[0], top[1] + 0.02], [hc[0], baseY], [bx0, baseY]], colL);
  // 오른쪽 면
  d.poly([[hc[0], top[1] + 0.02], [bx1, top[1] + 0.02], [bx1, baseY], [hc[0], baseY]], colR);
  // 윗면
  const tY = top[1] + 0.02, th = 0.045 * scale;
  d.poly([[hc[0], tY - th], [bx1, tY], [hc[0], tY + th], [bx0, tY]], colT);

  // 큐브 구분선
  for (let i = 1; i < 3; i++) {
    const y = tY + ((baseY - tY) * i) / 3;
    d.poly([[bx0, y - 0.006], [bx1, y - 0.006], [bx1, y + 0.006], [bx0, y + 0.006]], hex('#b45309', 0.55));
  }

  fs.writeFileSync(path.join(OUT, file), encodePNG(w, h, d.buf));
  console.log('wrote', file, w + 'x' + h);
}

brushIcon(192, 'icon-192.png', 1);
brushIcon(512, 'icon-512.png', 1);
brushIcon(512, 'icon-maskable-512.png', 0.78);
brushIcon(180, 'apple-touch-icon.png', 1);
brushIcon(32, 'favicon-32.png', 1);
