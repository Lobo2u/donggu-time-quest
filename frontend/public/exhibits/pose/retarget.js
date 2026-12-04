// MediaPipe 33개 world landmark → 마네킹 관절각(state.pose) 변환.
// index.html 의 전역(THREE, J, root, state, applyJoint, apply, syncUI, ORDER, D, pts, PRESETS)을 사용한다.
const V3 = THREE.Vector3, Q = THREE.Quaternion;

// MediaPipe Pose 랜드마크 번호 (사람 기준 L/R)
const IDX = { nose:0, earL:7, earR:8, shL:11, shR:12, elL:13, elR:14, wrL:15, wrR:16,
  piL:17, piR:18, inL:19, inR:20,
  hipL:23, hipR:24, knL:25, knR:26, anL:27, anR:28, ftL:31, ftR:32 };
const NECK_REST = 15;   // 정자세에서 귀→코 방향이 아래로 기운 각도(도)
const ANKLE_REST = 25;  // 정자세에서 발목→발끝(foot index) 방향이 아래로 기운 각도(도)
const VIS_MIN = 0.5;
const HIP_VIS_MIN = 0.2;   // 엉덩이는 가려져도 MediaPipe 추정값이 대체로 쓸 만함
// 엉덩이가 아예 안 보일 때(책상 앞 등) 어깨로 추정: 사람 평균 비율(어깨폭 대비)
const HIP_DROP = 1.4, HIP_HALF = 0.35;
const SIT = { hip: [-90, 0, 0], knee: [90, 0, 0], ankle: [0, 0, 0] };
const STAND = { hip: [0, 0, 0], knee: [0, 0, 0], ankle: [0, 0, 0] };
// 마네킹 치수에서 계산: 엉덩이 관절(y=-0.06) → 척추 관절(+0.06) 거리, 엉덩이 관절 → 어깨(+0.06+0.42) 거리
const SPINE_PIVOT = J.spine.position.y - J.hipL.position.y;
const TORSO_LEN = SPINE_PIVOT + J.shoulderL.position.y;

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// MediaPipe world 좌표(x 오른쪽, y 아래, z 카메라 쪽이 -) → Three 좌표(x 왼쪽=마네킹 L, y 위, z 앞)
// mirror: 사람의 오른쪽을 마네킹 왼쪽에(거울처럼) 매핑
function readLandmarks(world, vis, mirror) {
  const P = {}, ok = {}, vv = {};
  for (const name in IDX) {
    let src = name;
    if (mirror) src = name.replace(/L$/, '#').replace(/R$/, 'L').replace('#', 'R');
    const p = world[IDX[src]];
    if (!p) continue;
    P[name] = new V3(mirror ? -p.x : p.x, -p.y, -p.z);
    const v = vis ? vis[IDX[src]] : 1;
    vv[name] = v == null ? 1 : v;
    ok[name] = vv[name] >= VIS_MIN;
  }
  return { P, ok, vv };
}

// x축 근사 + y축(정확) → 월드 회전
function basisQ(x, y) {
  y = y.clone().normalize();
  x = x.clone().addScaledVector(y, -x.dot(y)).normalize();
  const z = new V3().crossVectors(x, y);
  return new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
function parentWorldQ(n) { root.updateMatrixWorld(true); return J[n].parent.getWorldQuaternion(new Q()); }
function setLocalQ(n, ql) {
  const e = new THREE.Euler().setFromQuaternion(ql, 'XYZ');
  state.pose[n] = [e.x / D, e.y / D, e.z / D];
  applyJoint(n);
  root.updateMatrixWorld(true);
}
function setWorldQ(n, qw) { setLocalQ(n, parentWorldQ(n).invert().multiply(qw)); }
// 부모 좌표계에서 본 방향
function toParentLocal(n, dir) { return dir.clone().applyQuaternion(parentWorldQ(n).invert()); }

// 팔/다리: 위쪽 뼈 방향 + 굽힘 평면으로 어깨·고관절 회전, 아래쪽 관절은 한 축 굽힘
function solveLimb(top, mid, A, B, C, bendSign) {
  const u = B.clone().sub(A).normalize(), f = C.clone().sub(B).normalize();
  const bend = Math.acos(Math.min(1, Math.max(-1, u.dot(f))));
  // (1) 비틀림 기본값: 뼈 방향만 맞춤
  const qSwing = new Q().setFromUnitVectors(new V3(0, -1, 0), toParentLocal(top, u).normalize());
  // (2) 굽힘이 충분하면 굽힘 평면까지 맞춤 (팔꿈치는 +Z, 무릎은 -Z 쪽으로 접힘)
  let q = qSwing;
  const t = sstep(10 * D, 25 * D, bend);
  if (t > 0) {
    const perp = f.clone().addScaledVector(u, -f.dot(u)).normalize().multiplyScalar(bendSign);
    const y = u.clone().negate(), x = new V3().crossVectors(y, perp);
    const qw = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, perp));
    const qPlane = parentWorldQ(top).invert().multiply(qw);
    q = qSwing.clone().slerp(qPlane, t);
  }
  setLocalQ(top, q);
  // 아래 관절: 실제 적용된(제한 후) 위 관절 기준으로 아래 뼈 방향을 X축 굽힘각으로
  const fl = toParentLocal(mid, f);
  setLocalQ(mid, new Q().setFromEuler(new THREE.Euler(Math.atan2(-fl.z, -fl.y), 0, 0, 'XYZ')));
}

// 손: 손목→(검지+새끼) 중점 = 손 방향(-Y), 새끼→검지 = 손 앞쪽(+Z).
// 전완 축 비틀림은 팔꿈치 Y(±60°)가 맡고, 남은 꺾임만 손목으로.
function solveHand(k, W, I, Pk) {
  const h = I.clone().add(Pk).multiplyScalar(.5).sub(W);
  if (h.lengthSq() < 1e-6) return;
  const y = h.normalize().negate();
  const z = I.clone().sub(Pk); z.addScaledVector(y, -z.dot(y));
  if (z.lengthSq() < 1e-8) return;
  z.normalize();
  const x = new V3().crossVectors(y, z);
  const qHand = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  const el = 'elbow' + k, wr = 'wrist' + k;
  // 손목 로컬에서의 비틀림(Y축 성분) → 팔꿈치 Y에 더함
  const ql = parentWorldQ(wr).invert().multiply(qHand);
  const s = ql.w < 0 ? -1 : 1;                       // q와 -q는 같은 회전: w≥0으로 맞춰 ±180° 안으로
  const tw = new Q(0, s * ql.y, 0, s * ql.w).normalize();
  const twist = 2 * Math.atan2(tw.y, tw.w) / D;
  const e = state.pose[el];
  state.pose[el] = [e[0], e[1] + twist, e[2]];
  applyJoint(el); root.updateMatrixWorld(true);
  setWorldQ(wr, qHand);
}

function retarget(world, vis, opts = {}) {
  const { P, ok, vv } = readLandmarks(world, vis, !!opts.mirror);
  const all = (...ns) => ns.every(n => P[n] && ok[n]);
  const legsMode = opts.legs || 'auto';   // auto: 보이면 추적, 안 보이면 앉기 / stand: 보이면 추적, 안 보이면 서기(셀카) / sit: 항상 앉기 / track: 추적만(안 보이면 유지)
  if (!all('shL', 'shR')) return false;
  const info = { hipsGuessed: false, legsSit: [], legsStand: [] };
  if (!(P.hipL && P.hipR && vv.hipL >= HIP_VIS_MIN && vv.hipR >= HIP_VIS_MIN)) {
    // 엉덩이 안 보임 → 상체는 곧게 서 있다고 보고 어깨 아래에 엉덩이를 둔다
    const sx = P.shL.clone().sub(P.shR); sx.y = 0;
    const w = sx.length(); if (w < 1e-3) return false;
    sx.normalize();
    const m = P.shL.clone().add(P.shR).multiplyScalar(.5).add(new V3(0, -HIP_DROP * w, 0));
    P.hipL = m.clone().addScaledVector(sx, HIP_HALF * w); P.hipR = m.clone().addScaledVector(sx, -HIP_HALF * w);
    info.hipsGuessed = true;
  }

  const hipMid = P.hipL.clone().add(P.hipR).multiplyScalar(.5);
  const shMid = P.shL.clone().add(P.shR).multiplyScalar(.5);
  const up = shMid.clone().sub(hipMid);

  // 골반: 엉덩이 선(정확) + 월드 위쪽 → yaw는 전체 회전, roll은 골반.
  // 앞뒤 숙임(pitch)은 엉덩이 두 점으로 알 수 없으므로 전부 척추가 맡는다.
  const hx = P.hipL.clone().sub(P.hipR).normalize();
  const hy = new V3(0, 1, 0).addScaledVector(hx, -hx.y).normalize();
  const qHip = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(hx, hy, new V3().crossVectors(hx, hy)));
  const fwd = new V3(0, 0, 1).applyQuaternion(qHip);
  state.rootRot = Math.round(Math.atan2(fwd.x, fwd.z) / D * 10) / 10;
  root.rotation.y = state.rootRot * D;
  setWorldQ('pelvis', qHip);
  // 척추 회전 중심은 엉덩이 관절 중점보다 위에 있다(마네킹: 0.12 / 엉덩이~어깨 0.54). 사람 크기에 비례해 보정.
  const pivot = hipMid.clone().addScaledVector(hy, up.length() * (SPINE_PIVOT / TORSO_LEN));
  setWorldQ('spine', basisQ(P.shL.clone().sub(P.shR), shMid.clone().sub(pivot)));

  if (all('earL', 'earR', 'nose')) {
    const earMid = P.earL.clone().add(P.earR).multiplyScalar(.5);
    const x = P.earL.clone().sub(P.earR), f = P.nose.clone().sub(earMid);
    const qHead = basisQ(x, new V3().crossVectors(f, x));
    const ql = parentWorldQ('neck').invert().multiply(qHead)
      .multiply(new Q().setFromAxisAngle(new V3(1, 0, 0), -NECK_REST * D));
    setLocalQ('neck', ql);
  }

  for (const k of ['L', 'R']) {
    if (all('sh' + k, 'el' + k, 'wr' + k)) solveLimb('shoulder' + k, 'elbow' + k, P['sh' + k], P['el' + k], P['wr' + k], 1);
    if (all('wr' + k, 'pi' + k, 'in' + k) && all('el' + k)) solveHand(k, P['wr' + k], P['in' + k], P['pi' + k]);
    else { state.pose['wrist' + k] = [0, 0, 0]; applyJoint('wrist' + k); }
    const legSeen = !info.hipsGuessed && all('hip' + k, 'kn' + k, 'an' + k);
    if (legsMode === 'sit' || (legsMode === 'auto' && !legSeen)) {
      state.pose['hip' + k] = [...SIT.hip]; state.pose['knee' + k] = [...SIT.knee]; state.pose['ankle' + k] = [...SIT.ankle];
      for (const j of ['hip', 'knee', 'ankle']) applyJoint(j + k);
      root.updateMatrixWorld(true); info.legsSit.push(k); continue;
    }
    if (legsMode === 'stand' && !legSeen) {
      state.pose['hip' + k] = [...STAND.hip]; state.pose['knee' + k] = [...STAND.knee]; state.pose['ankle' + k] = [...STAND.ankle];
      for (const j of ['hip', 'knee', 'ankle']) applyJoint(j + k);
      root.updateMatrixWorld(true); info.legsStand.push(k); continue;
    }
    if (legSeen) solveLimb('hip' + k, 'knee' + k, P['hip' + k], P['kn' + k], P['an' + k], -1);
    if (legSeen && all('an' + k, 'ft' + k)) {
      const g = toParentLocal('ankle' + k, P['ft' + k].clone().sub(P['an' + k]).normalize());
      state.pose['ankle' + k] = [Math.atan2(-g.y, g.z) / D - ANKLE_REST, 0, 0];
      applyJoint('ankle' + k); root.updateMatrixWorld(true);
    }
  }
  for (const n of ORDER) state.pose[n] = state.pose[n].map(a => Math.round(a * 10) / 10);
  Retarget.last = info;
  // 다리를 추정(앉기/서기)으로 넣었으면 그 다리 때문에 팔이 막히지 않도록 팔-다리 충돌은 무시
  return apply(!!opts.collide, info.legsSit.length + info.legsStand.length > 0);
}

// ---- 검증용: 현재 마네킹 자세로 MediaPipe 형식 랜드마크를 만들어 되돌려 본다 ----
function synthLandmarks() {
  const P = pts(), L = (n, x, y, z) => J[n].localToWorld(new V3(x, y, z));
  const m = {
    nose: L('neck', 0, .165, .13), earL: L('neck', .12, .2, 0), earR: L('neck', -.12, .2, 0),
    shL: P.shL, shR: P.shR, elL: P.elL, elR: P.elR, wrL: P.wrL, wrR: P.wrR,
    hipL: P.hipL, hipR: P.hipR, knL: P.knL, knR: P.knR, anL: P.anL, anR: P.anR,
    ftL: L('ankleL', 0, -.07, .15), ftR: L('ankleR', 0, -.07, .15),
    inL: L('wristL', 0, -.08, .03), piL: L('wristL', 0, -.08, -.03),
    inR: L('wristR', 0, -.08, .03), piR: L('wristR', 0, -.08, -.03),
  };
  const c = m.hipL.clone().add(m.hipR).multiplyScalar(.5), out = [];
  for (let i = 0; i < 33; i++) out.push({ x: 0, y: 0, z: 0, visibility: 0 });
  for (const n in IDX) { const p = m[n].clone().sub(c); out[IDX[n]] = { x: p.x, y: -p.y, z: -p.z, visibility: 1 }; }
  return out;
}
function handPts() { const r = {}; for (const k of ['L', 'R']) { r['in' + k] = J['wrist' + k].localToWorld(new V3(0, -.08, .03)); r['pi' + k] = J['wrist' + k].localToWorld(new V3(0, -.08, -.03)); } return r; }
function jointErr(A, B) { let s = 0, mx = 0, n = 0; for (const k in A) { const d = A[k].distanceTo(B[k]); s += d; mx = Math.max(mx, d); n++; } return { mean: s / n, max: mx }; }
function selfTest() {
  const res = {};
  const CASES = Object.assign({}, PRESETS, {
    '손목 꺾기': () => { const p = PRESETS['기본(A포즈)'](); p.wristL = [40, 20, 15]; p.wristR = [-30, -10, 10]; p.elbowL = [-60, 35, 0]; p.elbowR = [-45, -40, 0]; return p; },
    '손목+팔 앞': () => { const p = PRESETS['가리키기'](); p.wristR = [-50, 0, -20]; p.elbowR = [-30, -50, 0]; return p; },
  });
  for (const name in CASES) {
    state.pose = CASES[name](); state.rootRot = 30; apply();
    const ref = Object.assign(pts(), handPts()), lm = synthLandmarks();
    state.pose = PRESETS['T포즈'](); state.rootRot = 0; apply();
    retarget(lm, lm.map(p => p.visibility), { mirror: false });
    const e = jointErr(ref, Object.assign(pts(), handPts()));
    res[name] = { meanCm: +(e.mean * 100).toFixed(2), maxCm: +(e.max * 100).toFixed(2) };
  }
  syncUI();
  return res;
}

window.Retarget = { retarget, synthLandmarks, selfTest, IDX };
