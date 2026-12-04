// 128×128 픽셀아트 배경: 산·건물·집·해·구름·새·언덕을 시드마다 다르게 배치하고 캐릭터를 언덕 위에 세운다.
// 캐릭터와 같은 화풍: 도형마다 1칸 검정 테두리 + 단색 채움.
(function () {
  const N = 128;
  const OUT = [20, 16, 24];
  const P = {
    sky: [176, 220, 240], skyLow: [206, 236, 246], sun: [255, 212, 84], cloud: [252, 252, 250],
    mtFar: [154, 182, 196], mtNear: [128, 168, 146],
    walls: [[236, 220, 190], [214, 152, 122], [172, 184, 200], [240, 202, 142], [196, 210, 170], [226, 226, 222]],
    roofs: [[184, 82, 70], [92, 104, 146], [120, 86, 64], [70, 120, 110]],
    win: [86, 116, 156], winLit: [255, 228, 146], door: [110, 76, 56],
    hill: [150, 202, 108], hillDark: [126, 182, 92],
  };

  function rng(seed) {                                   // mulberry32
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---- 래스터: 칸 중심이 도형 안이면 채움, 4방향 이웃 중 하나라도 밖이면 테두리 ----
  function makeBuf() { return new Uint8ClampedArray(N * N * 4); }
  function put(buf, x, y, c) { if (x < 0 || y < 0 || x >= N || y >= N) return; const k = (y * N + x) * 4; buf[k] = c[0]; buf[k + 1] = c[1]; buf[k + 2] = c[2]; buf[k + 3] = 255; }
  function shape(buf, hit, bb, fill, outline = OUT) {
    const x0 = Math.max(0, Math.floor(bb[0]) - 1), y0 = Math.max(0, Math.floor(bb[1]) - 1);
    const x1 = Math.min(N - 1, Math.ceil(bb[2]) + 1), y1 = Math.min(N - 1, Math.ceil(bb[3]) + 1);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, m = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = hit(x + x0 + .5, y + y0 + .5) ? 1 : 0;
    const at = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? (x + x0 < 0 || x + x0 >= N || y + y0 < 0 || y + y0 >= N ? 1 : 0) : m[y * w + x];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!m[y * w + x]) continue;
      const edge = outline && (!at(x + 1, y) || !at(x - 1, y) || !at(x, y + 1) || !at(x, y - 1));
      put(buf, x + x0, y + y0, edge ? outline : fill);
    }
  }
  const rect = (buf, x, y, w, h, fill, outline) => shape(buf, (px, py) => px >= x && px < x + w && py >= y && py < y + h, [x, y, x + w, y + h], fill, outline);
  const circle = (buf, cx, cy, r, fill, outline) => shape(buf, (px, py) => (px - cx) ** 2 + (py - cy) ** 2 <= r * r, [cx - r, cy - r, cx + r, cy + r], fill, outline);
  function poly(buf, pts, fill, outline) {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    shape(buf, (x, y) => {
      let r = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) r = !r;
      }
      return r;
    }, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], fill, outline);
  }

  // ---- 배경 한 장 ----
  const HILL_TOP = 100;                                   // 캐릭터 발 위치(언덕 꼭대기)
  const hillY = x => HILL_TOP + 2 + ((x - 64) / 64) ** 2 * 9;
  function background(seed) {
    const R = rng(seed), ri = (a, b) => a + Math.floor(R() * (b - a + 1)), pick = a => a[Math.floor(R() * a.length)];
    const buf = makeBuf();
    // 하늘 (위 진하게, 아래 옅게 두 띠)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) put(buf, x, y, y < 58 ? P.sky : P.skyLow);
    // 해
    const sunX = ri(14, 114), sunY = ri(10, 20);
    circle(buf, sunX, sunY, ri(5, 7), P.sun);
    // 구름
    for (let i = 0, n = ri(1, 2); i < n; i++) {
      let cx = ri(10, 118); if (Math.abs(cx - sunX) < 18) cx = (cx + 50) % 118 + 5;
      const cy = ri(12, 30), w = ri(9, 14);
      shape(buf, (x, y) => ((x - cx) / w) ** 2 + ((y - cy) / 3.2) ** 2 <= 1 || (x - cx + w * .3) ** 2 + (y - cy + 2) ** 2 <= 14 || (x - cx - w * .25) ** 2 + (y - cy + 3) ** 2 <= 18,
        [cx - w, cy - 8, cx + w, cy + 4], P.cloud);
    }
    // 새 (︵ 모양 선)
    for (let i = 0, n = ri(1, 3); i < n; i++) {
      const bx = ri(8, 116), by = ri(8, 34), s = ri(2, 3);
      for (let d = 1; d <= s; d++) { put(buf, bx - d, by + (d === s ? 1 : 0), OUT); put(buf, bx + d, by + (d === s ? 1 : 0), OUT); }
      put(buf, bx, by + 1, OUT);
    }
    // 산 (먼 산 → 가까운 산)
    for (const [col, lo, hi, base] of [[P.mtFar, 22, 44, 112], [P.mtNear, 40, 60, 116]]) {
      const pts = [[-2, base + 10]]; let x = -2;
      while (x < N + 2) { pts.push([x, ri(lo, hi)]); x += ri(14, 30); pts.push([x, ri(hi, hi + 18)]); x += ri(6, 14); }
      pts.push([N + 2, ri(lo, hi)], [N + 2, base + 10]);
      if (R() < .85) poly(buf, pts, col);
    }
    // 건물: 뒤줄(높은 빌딩) → 앞줄(낮은 빌딩·집)
    const rows = [{ n: ri(3, 5), base: 98, kind: 'tower' }, { n: ri(2, 4), base: 100, kind: 'mix' }];
    for (const row of rows) {
      const slots = [];
      for (let i = 0; i < row.n; i++) slots.push((i + .5 + (R() - .5) * .6) * N / row.n);
      for (const cx of slots) {
        const house = row.kind === 'mix' && R() < .6;
        const wall = pick(P.walls);
        if (house) {
          const w = ri(16, 24), h = ri(12, 18), x = Math.round(cx - w / 2), y = row.base - h, rh = ri(7, 11);
          rect(buf, x, y, w, h + 24, wall);
          poly(buf, [[x - 2, y + 1], [x + w / 2, y - rh], [x + w + 2, y + 1]], pick(P.roofs));
          rect(buf, x + Math.round(w / 2) - 2, row.base - 7, 4, 7, P.door, null);
          const ww = 3; rect(buf, x + 3, y + 4, ww, 3, R() < .5 ? P.winLit : P.win, null); rect(buf, x + w - 3 - ww, y + 4, ww, 3, R() < .5 ? P.winLit : P.win, null);
        } else {
          const tall = row.kind === 'tower';
          const w = ri(tall ? 16 : 14, tall ? 28 : 22), h = ri(tall ? 34 : 18, tall ? 72 : 34), x = Math.round(cx - w / 2), y = row.base - h;
          rect(buf, x, y, w, h + 24, wall);
          if (R() < .35) rect(buf, x + 2, y - 3, Math.max(4, Math.round(w / 3)), 4, wall);       // 옥상 구조물
          const gx = R() < .5 ? 4 : 5, gy = R() < .5 ? 5 : 6;
          for (let wy = y + 4; wy < row.base - 2; wy += gy) for (let wx = x + 3; wx + 2 < x + w - 2; wx += gx)
            rect(buf, wx, wy, 2, 3, R() < .25 ? P.winLit : P.win, null);
        }
      }
    }
    // 언덕 (캐릭터가 서는 곳) + 아래 땅
    shape(buf, (x, y) => y >= hillY(x), [0, HILL_TOP, N, N], P.hill);
    for (let x = 0; x < N; x++) for (let y = Math.ceil(hillY(x)) + 5; y < N; y++) if ((x * 7 + y * 3) % 23 === 0) put(buf, x, y, P.hillDark);
    return buf;
  }

  let bgSeed = null, bgBuf = null;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = N;
  const cctx = canvas.getContext('2d');
  // charCanvas(128, 투명 배경)의 불투명 영역 아래 중앙을 언덕 꼭대기에 맞춰 붙인다
  // selfie: 캐릭터가 이미 자리 잡힌 그림(위 맞춤, 아래 잘림)이라 옮기지 않고 그대로 얹는다
  function compose(charCanvas, seed, selfie = false) {
    if (seed !== bgSeed) { bgBuf = background(seed); bgSeed = seed; }
    cctx.putImageData(new ImageData(new Uint8ClampedArray(bgBuf), N, N), 0, 0);
    cctx.imageSmoothingEnabled = false;
    if (selfie) { cctx.drawImage(charCanvas, 0, 0); return canvas; }
    const d = charCanvas.getContext('2d').getImageData(0, 0, N, N).data;
    let x0 = N, x1 = -1, y1 = -1;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (d[(y * N + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    if (x1 < 0) return canvas;
    const dx = Math.round(N / 2 - (x0 + x1 + 1) / 2), dy = HILL_TOP + 3 - y1;
    cctx.imageSmoothingEnabled = false;
    cctx.drawImage(charCanvas, dx, dy);
    return canvas;
  }
  window.PixelScene = { compose, background, HILL_TOP };
})();
