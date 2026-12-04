// 포즈(마네킹 관절) → 캐릭터 128×128 컬러 픽셀아트
// - 마네킹에서는 뼈 "방향"만 가져오고, 길이는 설정화(design.webp) 비율로 다시 잰다.
// - 머리·몸통·소매·손·반바지·다리·신발을 전부 설정화에서 조각으로 잘라, 뼈 방향에 맞춰 돌리고 늘려 붙인다.
// - 설정화의 선으로 닫힌 영역마다 색(머리카락/피부/상의/바지/신발/흰색)을 정해 칠한다.
// - 128칸으로 줄일 때 칸 안의 선 비율 30% 이상 → 선, 채움 50% 이상 → 색. 바깥 테두리는 검정, 안쪽 선은 바탕색을 어둡게.
// index.html 전역(THREE, J, pts)을 사용한다.
(function () {
  const V3 = THREE.Vector3;
  const N = 128, S0 = 120 / 887;
  // 설정화 1px × S = 출력 1px. 기본 키 887px → 120px, render(view, {height})로 작게 찍기 가능
  let S, IS, C, SUB, LINE_T, curH = 0;
  function setScale(h) {
    curH = h; S = h / 887; IS = 1 / S;
    const px = v => v * S;
    C = {
      torsoLen: px(230), shHalf: px(81), hipHalf: px(65), neckUp: px(43),
      upper: px(100), fore: px(105), hand: [px(68), px(60)],
      thigh: px(147), shin: px(120), toe: px(110),
    };
    SUB = Math.max(6, Math.ceil(IS / 1.4));          // 샘플 간격 ≤ 설정화 1.4px (선 두께 6px 놓치지 않게)
    LINE_T = Math.max(.14, .30 * S / S0);            // 작게 찍으면 선이 칸보다 가늘어지므로 문턱을 낮춤
  }
  setScale(120);
  // ---- 색 ----
  const PAL = {
    hair: [74, 46, 31],      // 진갈색
    skin: [255, 214, 184],   // 밝은 살구색
    navy: [34, 45, 92],      // 곤색
    gray: [138, 141, 148],   // 회색
    shoe: [33, 33, 38],      // 검정 운동화
    white: [248, 246, 240],  // 눈 흰자·양말
    print: [255, 205, 40],   // 상의 그림(노란색)
  };
  const CN = Object.keys(PAL), CI = Object.fromEntries(CN.map((k, i) => [k, i]));
  const OUTLINE = [20, 16, 24];
  const lineCol = ci => {                               // 안쪽 선 = 바탕색을 어둡게 (검정 신발은 밝게)
    const k = CN[ci];
    if (k === 'shoe') return [96, 96, 106];
    if (k === 'white') return OUTLINE;
    return PAL[k].map((v, i) => Math.round(v * .42 + OUTLINE[i] * .58 - 8));
  };

  // ---- 설정화 영역 분류 ----
  // 각 그림의 세로 기준선 (설정화 y, 아래로 +)
  const FIG = {
    F: { shorts: 535, legs: 677, sock: 742, shoe: 815, hairY: 175, print: [150, 340, 300, 520], eye: [120, 160, 270, 240],
         hand: (x, y) => y > 548 && y < 620 && (x < 112 || x > 318) },
    S: { shorts: 537, legs: 677, sock: 748, shoe: 815, hairY: 175, print: [490, 340, 602, 520], eye: [500, 160, 560, 240],
         hand: (x, y) => y > 570 && y < 625 && x > 585 },
    B: { shorts: 538, legs: 677, sock: 746, shoe: 815, hairY: 205, print: [860, 350, 1000, 515], eye: [0, 0, 0, 0],
         hand: (x, y) => y > 548 && y < 620 && (x < 846 || x > 1008) },
  };
  FIG.F.hairLine = () => 170;
  FIG.S.hairLine = x => x < 595 ? 170 : 200;
  const SPLIT = 99;
  const inBox =(b, x0, y0, x1, y1) => x0 >= b[0] && y0 >= b[1] && x1 <= b[2] && y1 <= b[3];
  function classify(c) {
    const cx = c.sx / c.n, cy = c.sy / c.n;
    if (cx > 1130) return -1;                              // 오른쪽 표정 머리들은 안 씀
    const f = FIG[cx < 420 ? 'F' : cx < 760 ? 'S' : 'B'];
    if (cy < 290) {                                        // 머리
      if (c.n < 4000 && inBox(f.eye, c.x0, c.y0, c.x1, c.y1)) return CI.white;
      // 설정화에 앞머리 선이 있으면 머리카락/얼굴이 따로 닫힌 영역. 선이 끊겨 한 영역이면 높이로 나눔(예비)
      if (f.hairLine && c.y0 < 130 && c.y1 > 240) return SPLIT;
      return cy < f.hairY ? CI.hair : CI.skin;
    }
    if (f.hand(cx, cy)) return CI.skin;
    if (cy < f.shorts) return inBox(f.print, c.x0, c.y0, c.x1, c.y1) ? CI.print : CI.navy;
    if (cy < f.legs) return CI.gray;
    if (cy < f.sock) return CI.skin;
    if (cy < f.shoe) return CI.white;
    return CI.shoe;
  }

  let sheet = null, ready = false;
  const img = new Image();
  img.src = 'design.webp';
  img.onload = () => {
    const W = img.width, H = img.height, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, W, H).data;
    const dark = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) dark[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) < 384;
    // 선이 아닌 칸을 4방향으로 이어 영역 번호 매기기
    const lab = new Int32Array(W * H).fill(-1), comps = [], st = new Int32Array(W * H);
    for (let s = 0; s < W * H; s++) {
      if (dark[s] || lab[s] >= 0) continue;
      const id = comps.length, c = { n: 0, sx: 0, sy: 0, x0: 1e9, y0: 1e9, x1: -1, y1: -1, edge: false };
      let sp = 0; st[sp++] = s; lab[s] = id;
      while (sp) {
        const i = st[--sp], x = i % W, y = (i / W) | 0;
        c.n++; c.sx += x; c.sy += y;
        if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1) c.edge = true;
        if (x > 0 && !dark[i - 1] && lab[i - 1] < 0) { lab[i - 1] = id; st[sp++] = i - 1; }
        if (x < W - 1 && !dark[i + 1] && lab[i + 1] < 0) { lab[i + 1] = id; st[sp++] = i + 1; }
        if (y > 0 && !dark[i - W] && lab[i - W] < 0) { lab[i - W] = id; st[sp++] = i - W; }
        if (y < H - 1 && !dark[i + W] && lab[i + W] < 0) { lab[i + W] = id; st[sp++] = i + W; }
      }
      comps.push(c);
    }
    // 칸 코드: 0 바깥, 1 선, 2+색번호 채움
    const code = new Uint8Array(W * H), ccode = comps.map(c => { if (c.edge || c.n < 12) return 0; const k = classify(c); return k < 0 ? 0 : k + 2; });
    for (let i = 0; i < W * H; i++) {
      if (dark[i]) { code[i] = 1; continue; }
      let v = ccode[lab[i]];
      if (v === SPLIT + 2) { const x = i % W, y = (i / W) | 0; v = 2 + (y < FIG[x < 420 ? 'F' : 'S'].hairLine(x) ? CI.hair : CI.skin); }
      code[i] = v;
    }
    sheet = { W, H, code };
    for (const k in SPECS) SPECS[k].buf = cutPart(SPECS[k]);
    ready = true;
  };

  // ---- 조각 정의 (설정화 좌표, y 아래로 +) ----
  // a,b: 조각의 기준 뼈 (설정화). poly: 자를 영역. allow: 허용 색. inner: 안쪽(몸 쪽) 방향 (반전 판단용)
  const quad = (a, b, wa, wb, t0, t1) => {               // 뼈 a→b 따라 t0..t1, 폭 [왼, 오른]
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], p = [-u[1], u[0]];
    const pr = p[0] < 0 ? [-p[0], -p[1]] : p;              // 화면 오른쪽을 향하는 수직
    const at = (t, w) => [a[0] + u[0] * t + pr[0] * w, a[1] + u[1] * t + pr[1] * w];
    return [at(t0, -wa[0]), at(t0, wa[1]), at(L + t1, wb[1]), at(L + t1, -wb[0])];
  };
  const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const NAVY = ['navy'], SKIN = ['skin'];
  const headPoly = (x0, y0, x1, n0, n1) => [[x0, y0], [x1, y0], [x1, 278], [n1 + 4, 278], [n1 + 4, 293], [n0 - 4, 293], [n0 - 4, 278], [x0, 278]];
  const SPECS = {
    headF: { poly: headPoly(45, 31, 342, 128, 277), a: [202, 293], b: [202, 193], allow: ['hair', 'skin', 'white'] },
    headS: { poly: headPoly(440, 31, 714, 507, 620), a: [563, 293], b: [563, 193], allow: ['hair', 'skin', 'white'], inner: [-1, 0] },
    headB: { poly: headPoly(784, 41, 1070, 869, 988), a: [928, 293], b: [928, 193], allow: ['hair', 'skin'] },
    torsoF: { poly: [[110, 284], [308, 284], [300, 342], [288, 348], [288, 392], [305, 541], [119, 541], [137, 388], [132, 350], [112, 342]],
      a: [213, 573], b: [213, 343], allow: ['navy', 'print'] },
    torsoP: { poly: [[110, 284], [308, 284], [300, 342], [288, 348], [288, 392], [305, 541], [119, 541], [137, 388], [132, 350], [112, 342]],
      a: [213, 573], b: [213, 343], allow: ['navy', 'print'], plain: [150, 345, 284, 518] },   // 옆모습용: 그림 없는 앞판
    torsoB: { poly: [[846, 284], [1006, 284], [1000, 342], [990, 348], [990, 388], [1008, 541], [846, 541], [864, 388], [856, 348], [850, 342]],
      a: [927, 573], b: [927, 343], allow: ['navy', 'print'] },
    waistF: { poly: box(103, 526, 327, 598), a: [213, 573], b: [213, 343], allow: ['gray'] },
    waistB: { poly: box(823, 526, 1037, 598), a: [927, 573], b: [927, 343], allow: ['gray'] },
    shortF: { poly: [[98, 560], [219, 560], [203, 690], [96, 690]], a: [148, 573], b: [148, 720], allow: ['gray'], inner: [1, 0] },
    shortB: { poly: [[818, 560], [936, 560], [916, 690], [816, 690]], a: [862, 573], b: [862, 720], allow: ['gray'], inner: [1, 0] },
    upper: { poly: quad([126, 348], [107, 445], [15, 11], [27, 27], -10, 6), a: [126, 348], b: [107, 445], allow: NAVY, inner: [1, 0] },
    lower: { poly: quad([107, 445], [88, 552], [27, 27], [40, 40], -4, 5), a: [107, 445], b: [88, 552], allow: NAVY, inner: [1, 0] },
    hand: { poly: quad([88, 552], [82, 606], [36, 36], [36, 36], -6, 6), a: [88, 552], b: [82, 606], allow: SKIN, inner: [1, 0] },
    thigh: { poly: quad([149, 573], [148, 720], [33, 34], [33, 34], 60, 6), a: [149, 573], b: [148, 720], allow: ['skin', 'white'], inner: [1, 0] },
    shin: { poly: quad([148, 720], [146, 840], [29, 29], [27, 27], -6, -8), a: [148, 720], b: [146, 840], allow: ['skin', 'white'], inner: [1, 0] },
    shoeF: { poly: box(44, 812, 194, 928), a: [148, 840], b: [148, 740], allow: ['shoe', 'white'], inner: [1, 0] },
    shoeB: { poly: box(780, 812, 902, 928), a: [862, 840], b: [862, 740], allow: ['shoe', 'white'], inner: [1, 0] },
    shoeS: { poly: box(478, 812, 650, 928), a: [597, 840], b: [497, 887], allow: ['shoe', 'white'], inner: [0, 1] },  // inner = 밑창 쪽(아래)
  };
  // 조각을 설정화에서 잘라 코드 배열로 (y 위쪽 + 좌표로 저장)
  function pip(poly, x, y) {
    let r = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) r = !r;
    }
    return r;
  }
  function cutPart(sp) {
    const xs = sp.poly.map(p => p[0]), ys = sp.poly.map(p => p[1]);
    const x0 = Math.max(0, Math.floor(Math.min(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys)));
    const x1 = Math.min(sheet.W - 1, Math.ceil(Math.max(...xs))), y1 = Math.min(sheet.H - 1, Math.ceil(Math.max(...ys)));
    const w = x1 - x0 + 1, h = y1 - y0 + 1, buf = new Uint8Array(w * h), ok = new Set(sp.allow.map(k => CI[k] + 2));
    const other = new Uint8Array(w * h);                   // 이 조각에 안 쓰는 색(옆 부위) 칸
    const pb = sp.plain;                                   // 이 상자 안의 그림(선·흰색)은 상의 색으로 지움
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = x + x0, sy = y + y0;
      let c = sheet.code[sy * sheet.W + sx];
      if (!c || !pip(sp.poly, sx + .5, sy + .5)) continue;
      if (pb && sx >= pb[0] && sx <= pb[2] && sy >= pb[1] && sy <= pb[3] && (c === 1 || c === CI.print + 2)) c = CI.navy + 2;
      if (c === 1 || ok.has(c)) buf[y * w + x] = c; else other[y * w + x] = 1;
    }
    // 옆 부위의 선만 버림: 안 쓰는 색에는 7px 안으로 가깝고, 쓰는 색에서는 7px 넘게 떨어진 선.
    // (눈꺼풀·눈동자처럼 꽉 칠한 검정 덩어리는 주변에 색이 없어도 남김)
    const R = 7, W1 = w + 1;
    const sat = m => { const t = new Int32Array(W1 * (h + 1));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t[(y + 1) * W1 + x + 1] = m(y * w + x) + t[y * W1 + x + 1] + t[(y + 1) * W1 + x] - t[y * W1 + x];
      return t; };
    const sOk = sat(i => buf[i] > 1 ? 1 : 0), sOt = sat(i => other[i]);
    const box = (t, x, y) => { const ax = Math.max(0, x - R), ay = Math.max(0, y - R), bx = Math.min(w, x + R + 1), by = Math.min(h, y + R + 1);
      return t[by * W1 + bx] - t[ay * W1 + bx] - t[by * W1 + ax] + t[ay * W1 + ax]; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
      if (buf[y * w + x] === 1 && box(sOt, x, y) && !box(sOk, x, y)) buf[y * w + x] = 0;
    return { x0, y0, w, h, buf };
  }

  // ---- 2D 벡터 ----
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b) => [a[0] + b[0], a[1] + b[1]],
    mul = (a, k) => [a[0] * k, a[1] * k], len = a => Math.hypot(a[0], a[1]), nrm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; },
    dot = (a, b) => a[0] * b[0] + a[1] * b[1], perp = a => [-a[1], a[0]];

  // ---- 포즈 → 캐릭터 2D 관절 (y 위쪽 +, 단위 출력 px) ----
  function build(view) {
    const P = pts(), { r, u, b } = view;
    const p2 = v => [v.dot(r), v.dot(u)], dep = v => v.dot(b);
    // 마네킹 뼈의 화면 방향(원근 축소 포함) × 캐릭터 뼈 길이
    const dir = (a, c) => { const d = P[c].clone().sub(P[a]), l = d.length() || 1; return mul(p2(d), 1 / l); };
    const hm = P.hipL.clone().add(P.hipR).multiplyScalar(.5);
    const Q = {}, Z = {};
    Q.hip = [0, 0];
    const unit = (a, c) => { const d = c.clone().sub(a), l = d.length() || 1; return mul(p2(d), 1 / l); };
    const hd = unit(P.hipR, P.hipL);
    Q.hipL = add(Q.hip, mul(hd, C.hipHalf)); Q.hipR = add(Q.hip, mul(hd, -C.hipHalf));
    const sd = unit(hm, P.M);
    Q.M = add(Q.hip, mul(sd, C.torsoLen));
    const shd = unit(P.shR, P.shL);
    Q.shL = add(Q.M, mul(shd, C.shHalf)); Q.shR = add(Q.M, mul(shd, -C.shHalf));
    for (const k of ['L', 'R']) {
      Q['el' + k] = add(Q['sh' + k], mul(dir('sh' + k, 'el' + k), C.upper));
      Q['wr' + k] = add(Q['el' + k], mul(dir('el' + k, 'wr' + k), C.fore));
      Q['hand' + k] = add(Q['wr' + k], mul(dir('wr' + k, 'hand' + k), C.hand[1] * .85));
      Q['kn' + k] = add(Q['hip' + k], mul(dir('hip' + k, 'kn' + k), C.thigh));
      Q['an' + k] = add(Q['kn' + k], mul(dir('kn' + k, 'an' + k), C.shin));
      Q['toe' + k] = add(Q['an' + k], mul(dir('an' + k, 'toe' + k), C.toe));
      for (const n of ['sh', 'el', 'wr', 'hand', 'hip', 'kn', 'an', 'toe']) Z[n + k] = dep(P[n + k]);
    }
    const nd = unit(P.headB, P.head);
    Q.chin = add(Q.M, mul(nd, C.neckUp));
    Z.hip = dep(hm); Z.M = dep(P.M); Z.head = dep(P.head);
    // 몸이 보는 방향 (정면 0, 옆 ±90, 뒤 180)
    const fw = q => new V3(0, 0, 1).applyQuaternion(J[q].getWorldQuaternion(new THREE.Quaternion()));
    const tf = fw('spine'), hf = fw('neck');
    const torsoAng = Math.atan2(tf.dot(r), tf.dot(b)), headAng = Math.atan2(hf.dot(r), hf.dot(b));
    // 손: 손가락 방향 f(손목 로컬 -y), 엄지 쪽 t(로컬 +z), 손바닥 법선 = (왼손 +1/오른손 -1)·(f×t)
    const H = {};
    for (const k of ['L', 'R']) {
      const q = J['wrist' + k].getWorldQuaternion(new THREE.Quaternion());
      const f = new V3(0, -1, 0).applyQuaternion(q), t = new V3(0, 0, 1).applyQuaternion(q);
      const pn = new V3().crossVectors(f, t).multiplyScalar(k === 'L' ? 1 : -1);
      H[k] = { ts: p2(t), back: pn.dot(b) < 0 };
    }
    return { Q, Z, torsoAng, headAng, sd, nd, H };
  }


  // ---- 손: 사용자 손 그림(hands/make_hands.py, hands.svg 왼쪽 손과 같은 좌표) ----
  // 기본 그림: 손바닥이 보이는 손, 엄지(뾰족한 손가락)가 왼쪽, 손가락이 위. 손등이면 손톱을 그린다.
  // 손가락 순서: 엄지, 검지, 중지, 약지, 새끼. 접으면 마디(hands_joints.json) 선에서 자른다.
  const HAND_OUT = [[127,276],[126,238],[103,192],[64,145],[93,99],[121,146],[114,44],[156,38],[158,125],[199,27],[240,48],
    [195,134],[263,100],[283,136],[210,163],[274,180],[271,210],[197,201],[180,240],[178,276]];
  const FING = [
    { s: 3, e: 5, fold: [[117.3,155.2],[88.7,154.8]], thumb: true },
    { s: 5, e: 8, fold: [[161.2,91.0],[118.8,93.0]] },
    { s: 8, e: 11, fold: [[218.1,89.9],[179.9,72.1]] },
    { s: 11, e: 14, fold: [[240.3,151.9],[225.7,118.1]] },
    { s: 14, e: 17, fold: [[226.7,204.3],[233.3,169.7]] },
  ];
  const HAND_ANCHOR = [152.5, 245];      // 이 점을 손목(소매 끝)에 맞춤. 아래 손목 토막은 소매 속
  const HAND_K = .48;                    // 손 그림 1px → 설정화 0.48px (펼친 손 폭 ≈ 105, 손가락 하나 ≈ 20)
  const PALM_C = [180, 185];
  // 선분 p-q 와 직선 a-b 의 교점
  function cross2(p, q, a, b) {
    const r = sub(q, p), sv = sub(b, a), den = r[0] * sv[1] - r[1] * sv[0];
    if (Math.abs(den) < 1e-9) return null;
    const t = ((a[0] - p[0]) * sv[1] - (a[1] - p[1]) * sv[0]) / den;
    return t >= 0 && t <= 1 ? add(p, mul(r, t)) : null;
  }
  for (const f of FING) {
    const sp = HAND_OUT.slice(f.s, f.e + 1), base = mul(add(sp[0], sp[sp.length - 1]), .5);
    let i1 = -1, j1 = -1, X1, X2;
    for (let i = 0; i < sp.length - 1 && i1 < 0; i++) { const x = cross2(sp[i], sp[i + 1], ...f.fold); if (x) { i1 = i; X1 = x; } }
    for (let j = sp.length - 2; j > i1 && j1 < 0; j--) { const x = cross2(sp[j], sp[j + 1], ...f.fold); if (x) { j1 = j; X2 = x; } }
    if (i1 < 0 || j1 < 0) { X1 = sp[0]; X2 = sp[sp.length - 1]; f.cut = [sp[0], sp[sp.length - 1]]; }   // 엄지: 뿌리에서 접힘
    else f.cut = [...sp.slice(0, i1 + 1), X1, X2, ...sp.slice(j1 + 1)];
    f.full = sp;
    // 손바닥 쪽에서 본 접힌 손끝: 접는 선에서 손바닥 쪽으로 붙은 둥근 네모
    const M = mul(add(X1, X2), .5), w = len(sub(X2, X1));
    if (f.thumb) {
      // 엄지는 손바닥을 가로질러 눕힘: 뿌리 가운데에서 손바닥 중심 쪽으로, 두께는 뿌리 폭의 45%
      const d = nrm(sub(PALM_C, M)), q = perp(d), th = w * .45, L = w * .95, S0 = sub(M, mul(d, w * .1));
      f.tip = [add(S0, mul(q, th / 2)), sub(S0, mul(q, th / 2)), add(sub(S0, mul(q, th / 2)), mul(d, L)), add(add(S0, mul(q, th / 2)), mul(d, L))];
    } else {
      const d = nrm(sub(base, M)), k = .85, L = w * .7;
      const P1 = add(M, mul(sub(X1, M), k)), P2 = add(M, mul(sub(X2, M), k));
      f.tip = [P1, P2, add(P2, mul(d, L)), add(P1, mul(d, L))];
    }
    // 손등 쪽 손톱 (hands.svg 와 같은 곡선)
    const cub = (a, c1, c2, b) => Array.from({ length: 9 }, (_, i) => { const t = i / 8, u = 1 - t;
      return [u*u*u*a[0] + 3*u*u*t*c1[0] + 3*u*t*t*c2[0] + t*t*t*b[0], u*u*u*a[1] + 3*u*u*t*c1[1] + 3*u*t*t*c2[1] + t*t*t*b[1]]; });
    if (f.thumb) {
      const a = sp[1], b = sp[0], dx = b[0] - a[0], dy = b[1] - a[1];
      f.nail = cub([a[0], a[1] + 3], [a[0], a[1] + .8 * dy], [a[0] + .15 * dx, b[1] + .05 * dy], [b[0] + 2, b[1]]);
    } else {
      const a = sp[1], b = sp[2], el = len(sub(b, a)); let n = nrm(perp(sub(b, a)));
      if (dot(n, sub(base, mul(add(a, b), .5))) < 0) n = mul(n, -1);
      const a2 = add(a, mul(sub(b, a), .06)), b2 = add(a, mul(sub(b, a), .94)), dd = el * .55;
      f.nail = cub(a2, add(a2, mul(n, dd)), add(b2, mul(n, dd)), b2);
    }
  }
  const segDist2 = (p, a, b) => { const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1e-9))); return len(sub(p, add(a, mul(ab, t)))); };
  function pipPts(poly, x, y) {
    let r = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) r = !r;
    }
    return r;
  }
  // ---- 주먹: 사용자 주먹 그림(hands/fist_src.png → hands/make_fist.py). 엄지가 손가락 앞을 가로지름, 엄지는 그림 오른쪽 ----
  const FIST = { x0: 15, y0: 7, w: 80, rows: [".27#3.50",".25#9.46",".25#12.43",".24#16.40",".23#21.36",".22#25.33",".21#7o5#17.30",".20#7o8#18.27",".19#8o8#21.24",".18#8o8#6o3#17.20",".17#8o8#6o7#16.18",".17#7o9#5o10#16.16",".16#7o10#5o10#18.14",".15#7o10#6o9#6o3#12.12",".14#7o11#5o10#5o6#12.10",".13#8o11#5o9#6o8#13.7",".12#8o11#6o8#6o8#16.5",".12#7o11#6o9#6o7#19.3",".11#7o12#6o8#6o8#6o3#11.2",".10#7o12#6o9#5o8#7o5#9.2",".9#7o13#5o9#6o7#7o9#6.2",".8#7o13#6o9#5o8#7o10#5.2",".7#7o14#5o9#6o7#7o11#5.2",".6#8o13#6o9#6o6#8o11#5.2",".5#8o14#6o8#6o7#7o12#6.",".4#9o14#5o9#6o6#8o12#6.",".2#10o15#5o9#5o7#7o13#6.",".#10o17#3o10#5o6#7o14#6.",".#10o30#5o6#7o14#6.",".#9o32#2o7#7o15#6.",".#9o40#7o16#6.",".#8o41#6o17#6.",".#7o42#6o13#10.",".#7o42#5o12#12.",".#6o44#2o8#18.",".#6o53#12o#6.",".#6o52#13o2#5.",".#6o52#12o3#5.",".#6o51#12o4#5.",".#6o51#12o4#6",".#6o50#11o6#6",".#6o50#10o8#5",".#6o50#9o9#5",".#6o49#9o10#5",".#6o49#9o10#5",".#6o48#9o11#5",".#6o48#8o12#5",".#6o48#7o13#5",".#6o48#5o15#5",".#6o48#5o15#5",".#7o49#o17#5",".#7o67#5",".#7o66#6",".#7o66#6",".#8o64#7",".#8o63#8",".#8o62#9",".#8o61#10",".2#8o59#11",".2#8o58#12",".2#8o57#13",".2#7o57#14",".#7o56#15.",".#6o57#14.2",".#5o56#14.4","#6o55#14.5"] };
  const FIST_A = [56, 58];               // 손목(소매 끝)에 맞추는 점 (주먹 그림 좌표)
  const FIST_K = .9;                     // 주먹 그림 1px → 설정화 0.9px (주먹 폭 80px ≈ 손바닥 폭 72)
  const FIST_H = FIST.rows.length, FIST_G = new Uint8Array(FIST.w * FIST_H);
  FIST.rows.forEach((r, y) => { let x = 0; for (const m of r.matchAll(/([.#o])(\d*)/g)) { const n = +(m[2] || 1), c = '.#o'.indexOf(m[1]); FIST_G.fill(c, y * FIST.w + x, y * FIST.w + x + n); x += n; } });
  function fistPart(A, fdir, tdir, lsc, wsc, z, g) {
    const ks = FIST_K * lsc, kw = FIST_K * wsc;
    const T = q => add(A, add(mul(fdir, (FIST_A[1] - q[1]) * ks), mul(tdir, (q[0] - FIST_A[0]) * kw)));
    const x0 = FIST.x0, y0 = FIST.y0, x1 = x0 + FIST.w, y1 = y0 + FIST_H;
    let bb = [1e9, 1e9, -1e9, -1e9];
    for (const p of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(T)) bb = [Math.min(bb[0], p[0]), Math.min(bb[1], p[1]), Math.max(bb[2], p[0]), Math.max(bb[3], p[1])];
    return { hand: true, fist: true, A, fdir, tdir, ks, kw, bb, z, g, key: 'hand' };
  }
  // 손 조각: A 손목(설정화 단위), fdir 손가락 방향, tdir 엄지 쪽 방향(화면), lsc/wsc 길이·폭 배율, back 손등 여부, folds[5]
  function handPart(A, fdir, tdir, lsc, wsc, back, folds, z, g) {
    if (folds.every(Boolean)) return fistPart(A, fdir, tdir, lsc, wsc, z, g);   // 다 접으면 주먹 그림
    const T = q => add(A, add(mul(fdir, (HAND_ANCHOR[1] - q[1]) * HAND_K * lsc), mul(tdir, (HAND_ANCHOR[0] - q[0]) * HAND_K * wsc)));
    const out = HAND_OUT.slice(0, 3);
    FING.forEach((f, i) => { const path = folds[i] ? f.cut : f.full; out.push(...(i ? path.slice(1) : path)); });   // 첫 손가락은 시작점(2번 다음 꼭짓점)까지 포함
    out.push(HAND_OUT[18], HAND_OUT[19]);
    const poly = out.map(T), tips = [], lines = [];
    FING.forEach((f, i) => {
      if (folds[i] && !back) { const tp = f.tip.map(T); tips.push(tp); for (let j = 0; j < 4; j++) lines.push([tp[j], tp[(j + 1) % 4]]); }
      if (!folds[i] && back) { const nl = f.nail.map(T); for (let j = 0; j < nl.length - 1; j++) lines.push([nl[j], nl[j + 1]]); }
    });
    let bb = [1e9, 1e9, -1e9, -1e9];
    for (const p of poly.concat(...tips)) bb = [Math.min(bb[0], p[0]), Math.min(bb[1], p[1]), Math.max(bb[2], p[0]), Math.max(bb[3], p[1])];
    return { hand: true, poly, tips, lines, bb, z, g, key: 'hand' };
  }

  // ---- 조각 배치: 설정화 뼈(a→b) → 목표 뼈(A→B) ----
  // along: 'scale'(뼈 길이 비율만큼 늘림/줄임, 최소 mn) | 'fixed'(크기 그대로, 회전만)
  // inTgt: 목표에서 몸 안쪽 방향. 조각의 inner와 반대편이면 좌우 반전. w: 폭 배율, remap: 색 바꿔치기
  function place(key, A, B, o = {}) {
    const sp = SPECS[key], a0 = [sp.a[0], -sp.a[1]], b0 = [sp.b[0], -sp.b[1]];
    const L0 = len(sub(b0, a0)), u0 = nrm(sub(b0, a0)), v0 = perp(u0);
    let d = sub(B, A), L1 = len(d);
    const u1 = L1 > L0 * .08 ? nrm(d) : (o.fb || u0);
    const sa = o.along === 'fixed' ? 1 : Math.max(o.mn ?? .35, Math.min(1.15, L1 / L0));
    const v1 = perp(u1);
    let sg = 1;
    if (sp.inner && o.inTgt) {
      const si = [sp.inner[0], -sp.inner[1]];
      sg = Math.sign(dot(v0, si) || 1) * Math.sign(dot(v1, o.inTgt) || 1);
    }
    const sw = (o.w || 1) * sg;
    // 목표 영역 bbox (조각 다각형 모서리 정방향 변환)
    let bb = [1e9, 1e9, -1e9, -1e9];
    for (const q of sp.poly) {
      const s = sub([q[0], -q[1]], a0), t = dot(s, u0), n = dot(s, v0);
      const p = add(A, add(mul(u1, t * sa), mul(v1, n * sw)));
      bb = [Math.min(bb[0], p[0]), Math.min(bb[1], p[1]), Math.max(bb[2], p[0]), Math.max(bb[3], p[1])];
    }
    return { key, buf: sp.buf, A, a0, u0, v0, u1, v1, sa, sw, bb, z: o.z || 0, g: o.g || key, remap: o.remap };
  }
  function disc(c, r, col, z, g) {
    return { disc: true, c, r2: r * r, code: CI[col] + 2, bb: [c[0] - r, c[1] - r, c[0] + r, c[1] + r], z, g };
  }
  // 목표 점 P(설정화 단위, y 위쪽 +) → 조각 코드
  function sample(p, P) {
    if (p.hand) {
      if (p.fist) {
        const d = sub(P, p.A), qx = Math.floor(FIST_A[0] + dot(d, p.tdir) / p.kw) - FIST.x0, qy = Math.floor(FIST_A[1] - dot(d, p.fdir) / p.ks) - FIST.y0;
        if (qx < 0 || qy < 0 || qx >= FIST.w || qy >= FIST_H) return 0;
        const c = FIST_G[qy * FIST.w + qx];
        return c === 1 ? 1 : c === 2 ? CI.skin + 2 : 0;
      }
      const inside = pipPts(p.poly, P[0], P[1]) || p.tips.some(t => pipPts(t, P[0], P[1]));
      if (!inside) return 0;
      const lw = .5 * IS;                                   // 안쪽 선 두께 ≈ 1칸
      for (const [a, b] of p.lines) if (segDist2(P, a, b) < lw) return 1;
      return CI.skin + 2;
    }
    if (p.disc) { const dx = P[0] - p.c[0], dy = P[1] - p.c[1]; return dx * dx + dy * dy <= p.r2 ? p.code : 0; }
    const d = sub(P, p.A), t = dot(d, p.u1) / p.sa, n = dot(d, p.v1) / p.sw;
    const sx = p.a0[0] + p.u0[0] * t + p.v0[0] * n, sy = -(p.a0[1] + p.u0[1] * t + p.v0[1] * n);
    const b = p.buf, x = Math.floor(sx) - b.x0, y = Math.floor(sy) - b.y0;
    if (x < 0 || y < 0 || x >= b.w || y >= b.h) return 0;
    const c = b.buf[y * b.w + x];
    return c && p.remap ? (p.remap[c] ?? c) : c;
  }

  const DEG = 180 / Math.PI;
  function layout(B) {
    const T = {}; for (const k in B.Q) T[k] = mul(B.Q[k], IS);       // 설정화 단위
    const { Z, torsoAng, headAng } = B, L = [];
    const up = len(B.sd) > .25 ? nrm(B.sd) : [0, 1];
    const ta = Math.abs(torsoAng) * DEG, facing = ta < 50 ? 'F' : ta > 130 ? 'B' : 'S';
    const mid = mul(add(T.hip, T.M), .5);
    const toBody = A => sub(mid, A), toHip = A => sub(T.hip, A);
    const BZ = 1e-4;
    // 몸통 + 칼라
    const tz = Z.M + .02;
    if (facing === 'B') L.push(place('torsoB', T.hip, T.M, { mn: .5, z: tz, g: 'torso' }));
    else L.push(place(facing === 'S' ? 'torsoP' : 'torsoF', T.hip, T.M, { mn: .5, z: tz, g: 'torso', w: facing === 'S' ? .76 : 1 }));
    // 머리 (칼라 밑으로)
    const ha = Math.abs(headAng) * DEG, hk = ha < 50 ? 'headF' : ha > 130 ? 'headB' : 'headS';
    L.push(place(hk, T.chin, add(T.chin, mul(len(B.nd) > .3 ? nrm(B.nd) : up, 100)), { along: 'fixed', z: tz - BZ, g: 'head',
      inTgt: hk === 'headS' ? [headAng > 0 ? 1 : -1, 0] : null }));
    // 반바지
    const sz = Math.max(Z.hipL, Z.hipR) + .015, wb = facing === 'B' ? 'B' : 'F';
    L.push(place('waist' + wb, T.hip, T.M, { along: 'fixed', z: sz + BZ, g: 'shorts', w: facing === 'S' ? .6 : 1 }));
    for (const k of ['L', 'R']) {
      L.push(place('short' + wb, T['hip' + k], T['kn' + k], { mn: .5, z: sz, g: 'shorts', inTgt: toHip(T['hip' + k]) }));
      // 다리
      const lz = (Z['hip' + k] + Z['an' + k]) / 2, lg = 'leg' + k;
      L.push(disc(T['kn' + k], 27, 'skin', lz - BZ, lg));
      L.push(place('thigh', T['hip' + k], T['kn' + k], { z: lz, g: lg, inTgt: toHip(T['hip' + k]) }));
      L.push(place('shin', T['kn' + k], T['an' + k], { z: lz + BZ, g: lg, inTgt: toHip(T['kn' + k]) }));
      // 신발: 발끝이 화면에서 길게 보이면 옆모습, 아니면 앞/뒤 모습
      const td = sub(T['toe' + k], T['an' + k]), tl = len(td) * S / C.toe, shz = Z['toe' + k] + .03;
      if (tl > .6) L.push(place('shoeS', T['an' + k], add(T['an' + k], mul(nrm(td), 110)), { along: 'fixed', z: shz, g: 'shoe' + k, inTgt: mul(up, -1) }));
      else {
        const sk = Z['toe' + k] < Z['an' + k] - .01 ? 'shoeB' : 'shoeF';
        L.push(place(sk, T['an' + k], add(T['an' + k], mul(up, 100)), { along: 'fixed', z: shz, g: 'shoe' + k, inTgt: toHip(T['an' + k]) }));
      }
      // 팔: 어깨·팔꿈치 원 → 손 → 윗소매 → 아랫소매(소매 끝이 손을 덮음)
      const az = (Z['sh' + k] + Z['wr' + k]) / 2 + .02, ag = 'arm' + k;
      L.push(disc(T['sh' + k], 16, 'navy', az - 3 * BZ, ag));
      L.push(disc(T['el' + k], 26, 'navy', az - 2 * BZ, ag));
      // 손이 카메라 쪽으로 뻗으면(셀카 팔) 소매 끝보다 앞에
      const handFront = Z['hand' + k] > Z['wr' + k] + .02;
      {
        const hv = sub(T['hand' + k], T['wr' + k]), hl = len(hv) * S / (C.hand[1] * .85);   // 1 = 화면과 나란함
        const fdir = hl > .08 ? nrm(hv) : nrm(sub(T['wr' + k], T['el' + k]));
        const H = B.H[k], pv = perp(fdir), tp = dot(H.ts, pv);                            // 엄지 쪽이 손가락 방향의 어느 옆인지
        const tdir = mul(pv, tp >= 0 ? 1 : -1);
        const folds = (window.FingerState && FingerState[k]) || [0, 0, 0, 0, 0];
        L.push(handPart(T['wr' + k], fdir, tdir, Math.max(.45, Math.min(1, hl)), Math.max(.6, Math.min(1, Math.abs(tp) + .15)),
          H.back, folds, handFront ? az + 2 * BZ : az - BZ, ag));
      }
      L.push(place('upper', T['sh' + k], T['el' + k], { z: az, g: ag, inTgt: toBody(T['sh' + k]) }));
      L.push(place('lower', T['el' + k], T['wr' + k], { z: az + BZ, g: ag, inTgt: toBody(T['el' + k]) }));
    }
    L.sort((a, b) => b.z - a.z);                         // 앞 → 뒤 (첫 번째로 맞는 조각이 보임)
    const gid = {}; L.forEach(p => { p.gi = gid[p.g] ??= Object.keys(gid).length; });
    return L;
  }

  const canvas = document.createElement('canvas'); canvas.width = canvas.height = N;
  let lastKey = '';
 function render(view, opt = {}) {
    if (!ready) return canvas;
    const h = opt.height || 120;
    if (h !== curH) { setScale(h); lastKey = ''; }
    const B = build(view);
    const key = h + ':' + (opt.top ?? '') + ':' + JSON.stringify(window.FingerState || 0) + (B.H.L.back ? 1 : 0) + (B.H.R.back ? 1 : 0) + B.H.L.ts.map(v => Math.round(v * 10)) + B.H.R.ts.map(v => Math.round(v * 10)) + ':' + JSON.stringify(B.Q, (k, v) => typeof v === 'number' ? Math.round(v * 20) : v) + Math.round(B.torsoAng * 20) + ',' + Math.round(B.headAng * 20)
      + Object.values(B.Z).map(v => Math.round(v * 200)).join(',');
    if (key === lastKey) return canvas;
    lastKey = key;
    const L = layout(B);
    // 화면 맞춤: 고정 배율, 전체를 가운데로 (출력 px = 설정화 × S)
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of L) { x0 = Math.min(x0, p.bb[0]); y0 = Math.min(y0, p.bb[1]); x1 = Math.max(x1, p.bb[2]); y1 = Math.max(y1, p.bb[3]); }
    // 기본: 전체를 가운데로. opt.top: 셀카처럼 크게 찍을 때 머리 위를 top 칸에 맞추고 몸통(목 아래) 기준 가로 가운데
    const ox = opt.top != null ? N / 2 - Math.round(B.Q.M[0]) : N / 2 - Math.round((x0 + x1) / 2 * S);
    const hp = L.find(p => p.key && p.key.startsWith('head')), yTop = hp ? hp.bb[3] : y1;   // 손을 들어도 머리 기준
    const oy = opt.top != null ? opt.top + Math.round(yTop * S) : N / 2 + Math.round((y0 + y1) / 2 * S);
    const NP = L.length, gcnt = new Int32Array(NP), ccnt = new Int32Array(CN.length), tot = SUB * SUB;
    const out = new Int16Array(N * N).fill(-1), grp = new Int16Array(N * N).fill(-1), ord = new Int16Array(N * N);
    const X0 = Math.max(0, Math.floor(ox + x0 * S) - 1), X1 = Math.min(N - 1, Math.ceil(ox + x1 * S) + 1);
    const Y0 = Math.max(0, Math.floor(oy - y1 * S) - 1), Y1 = Math.min(N - 1, Math.ceil(oy - y0 * S) + 1);
    for (let Y = Y0; Y <= Y1; Y++) for (let X = X0; X <= X1; X++) {
      gcnt.fill(0); ccnt.fill(0); let lines = 0, cov = 0;
      for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) {
        const P = [(X + (i + .5) / SUB - ox) * IS, (oy - Y - (j + .5) / SUB) * IS];
        for (let q = 0; q < NP; q++) {
          const p = L[q], bb = p.bb;
          if (P[0] < bb[0] || P[0] > bb[2] || P[1] < bb[1] || P[1] > bb[3]) continue;
          const c = sample(p, P);
          if (!c) continue;
          cov++; gcnt[q]++;
          if (c === 1) lines++; else ccnt[c - 2]++;
          break;
        }
      }
      if (!cov) continue;
      const k = Y * N + X;
      let bq = 0; for (let q = 1; q < NP; q++) if (gcnt[q] > gcnt[bq]) bq = q;
      let bc = 0; for (let c = 1; c < CN.length; c++) if (ccnt[c] > ccnt[bc]) bc = c;
      if (lines / tot > LINE_T) out[k] = 100 + bc * (ccnt[bc] > 0 ? 1 : 0) - (ccnt[bc] > 0 ? 0 : 1);   // 선 (100+바탕색, 99 = 바탕 모름)
      else if (cov / tot > .5) out[k] = bc;
      else continue;
      grp[k] = L[bq].gi; ord[k] = bq;
    }
    // 테두리: 채움 칸이 투명 칸이나 "뒤에 있는 다른 부위" 칸과 맞닿으면 선으로
    const fin = new Int16Array(out);
    for (let Y = 0; Y < N; Y++) for (let X = 0; X < N; X++) {
      const k = Y * N + X, v = out[k]; if (v < 0 || v >= 99) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = X + dx, y = Y + dy, o = x < 0 || y < 0 || x >= N || y >= N ? -1 : y * N + x;
        if (o < 0 || out[o] < 0) { fin[k] = 200; break; }                       // 바깥 테두리
        if (out[o] < 99 && grp[o] !== grp[k] && ord[o] > ord[k]) { fin[k] = 100 + v; break; }
      }
    }
    // 선 색: 투명과 닿으면 검정 테두리, 아니면 바탕색을 어둡게
    const g = canvas.getContext('2d'), im = g.createImageData(N, N);
    for (let Y = 0; Y < N; Y++) for (let X = 0; X < N; X++) {
      const k = Y * N + X, v = fin[k]; if (v < 0) continue;
      let rgb;
      if (v < 99) rgb = PAL[CN[v]];
      else {
        let edge = v === 200;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = X + dx, y = Y + dy;
          if (x < 0 || y < 0 || x >= N || y >= N || out[y * N + x] < 0) { edge = true; break; }
        }
        rgb = edge || v === 99 ? OUTLINE : lineCol(v - 100);
      }
      im.data.set([rgb[0], rgb[1], rgb[2], 255], k * 4);
    }
    g.putImageData(im, 0, 0);
    return canvas;
  }

  // 분류 확인용: 설정화 전체를 색 코드로 칠한 캔버스
  function debugSheet() {
    const c = document.createElement('canvas'); c.width = sheet.W; c.height = sheet.H;
    const g = c.getContext('2d'), im = g.createImageData(sheet.W, sheet.H);
    for (let i = 0; i < sheet.W * sheet.H; i++) {
      const v = sheet.code[i], rgb = v === 0 ? [255, 120, 200] : v === 1 ? [0, 0, 0] : PAL[CN[v - 2]];
      im.data.set([rgb[0], rgb[1], rgb[2], 255], i * 4);
    }
    g.putImageData(im, 0, 0); return c;
  }

  // 확인용: 손 하나만 그림 (px = 손 폭 대략 칸 수). 렌더와 같은 판정(선 30% / 채움 50%, 투명과 닿으면 테두리)
  function debugHand(folds, back, thumbLeft = true, px = 40, n = 64) {
    const sc = px / (219 * HAND_K), isc = 1 / sc;          // 설정화 단위 → 칸
    const part = handPart([0, 0], [0, 1], thumbLeft ? [-1, 0] : [1, 0], 1, 1, back, folds, 0, 'h');
    const c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d'), im = g.createImageData(n, n), out = new Int8Array(n * n).fill(-1), SB = 6;
    const saveIS = IS; IS = isc;                            // 선 두께(0.5칸) 계산을 이 배율에 맞춤
    for (let Y = 0; Y < n; Y++) for (let X = 0; X < n; X++) {
      let ln = 0, cov = 0;
      for (let j = 0; j < SB; j++) for (let i = 0; i < SB; i++) {
        const c2 = sample(part, [(X + (i + .5) / SB - n / 2) * isc, (n * .85 - Y - (j + .5) / SB) * isc]);
        if (c2) { cov++; if (c2 === 1) ln++; }
      }
      out[Y * n + X] = ln / (SB * SB) > .3 ? 1 : cov / (SB * SB) > .5 ? 0 : -1;
    }
    IS = saveIS;
    for (let Y = 0; Y < n; Y++) for (let X = 0; X < n; X++) {
      const k = Y * n + X, v = out[k]; if (v < 0) continue;
      let edge = false; for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const x = X + dx, y = Y + dy; if (x < 0 || y < 0 || x >= n || y >= n || out[y * n + x] < 0) edge = true; }
      const rgb = v === 1 || edge ? OUTLINE : PAL.skin; im.data.set([rgb[0], rgb[1], rgb[2], 255], k * 4);
    }
    g.putImageData(im, 0, 0); return c;
  }

  window.PixelChar = { debugHand, get ready() { return ready; }, render, get C() { return C; }, PAL, SPECS, debugSheet, reset() { lastKey = ''; } };
})();
