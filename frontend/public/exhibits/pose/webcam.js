// 웹캠 → MediaPipe Pose Landmarker → Retarget.retarget → 마네킹
const MP_VER = '1.2.3';
const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}`;
const MODEL = v => `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${v}/float16/latest/pose_landmarker_${v}.task`;
const HAND_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task';
const EDGES = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[27,31],[28,32],[7,0],[8,0]];

const $ = id => document.getElementById(id);
const btnStart = $('camstart'), btnCap = $('camcap'), selModel = $('cammodel'), wrap = $('camwrap'),
  video = $('camvid'), ov = $('camov'), stat = $('camstat'), ckMirror = $('cammirror'), ckCol = $('camcol'),
  smooth = $('camsmooth'), imgBtn = $('imgbtn'), imgFile = $('imgfile');
const ctx = ov.getContext('2d');
const btnFlip = $('camflip');
const usePostcard=$('usePostcardPose');
const isPostcard=window.parent!==window&&new URLSearchParams(location.search).get('postcard')==='1';
if(isPostcard){usePostcard.hidden=false;document.querySelector('.back').hidden=true;}
let postcardReady=false;
let facing = 'user';
// 휴대폰·태블릿은 가벼운 모델을 기본으로
if (matchMedia('(pointer: coarse)').matches) selModel.value = 'lite';

let vision = null, landmarker = null, loadedModel = null, stream = null, running = false, hands = null, handsTs = -1, lastPose = null;
const ckHands = $('camhands');
let lastTs = -1, smoothed = null, fpsT = performance.now(), fpsN = 0, uiT = 0;
const setStat = s => stat.textContent = s;

async function getLandmarker() {
  if (landmarker && loadedModel === selModel.value) return landmarker;
  setStat('MediaPipe 불러오는 중…');
  const mp = await import(`${MP_URL}/vision_bundle.mjs`);
  vision = vision || await mp.FilesetResolver.forVisionTasks(`${MP_URL}/wasm`);
  if (landmarker) landmarker.close();
  setStat(`모델(${selModel.value}) 불러오는 중…`);
  const make = delegate => mp.PoseLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL(selModel.value), delegate },
    runningMode: 'VIDEO', numPoses: 1,
    minPoseDetectionConfidence: .5, minPosePresenceConfidence: .5, minTrackingConfidence: .5,
  });
  try { landmarker = await make('GPU'); } catch (e) { console.warn('GPU 실패, CPU로 전환', e); landmarker = await make('CPU'); }
  loadedModel = selModel.value; lastTs = -1;
  return landmarker;
}

// ---- 손가락: Hand Landmarker(손당 21점) → 손가락별 접힘 → window.FingerAuto (캐릭터 L/R) ----
async function getHands() {
  if (hands || !ckHands.checked) return hands;
  setStat('손 인식 모델 불러오는 중…');
  const mp = await import(`${MP_URL}/vision_bundle.mjs`);
  vision = vision || await mp.FilesetResolver.forVisionTasks(`${MP_URL}/wasm`);
  const make = delegate => mp.HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: HAND_MODEL, delegate }, runningMode: 'VIDEO', numHands: 2,
    minHandDetectionConfidence: .5, minHandPresenceConfidence: .5, minTrackingConfidence: .5,
  });
  try { hands = await make('GPU'); } catch (e) { console.warn('손 GPU 실패, CPU로 전환', e); hands = await make('CPU'); }
  return hands;
}
const D3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
// 접힘: 손가락 끝이 둘째 마디보다 손목에 가까우면 접힘. 엄지는 끝이 첫 마디보다 새끼 뿌리에 가까우면 접힘
function folds(w) {
  const r = [D3(w[4], w[17]) < D3(w[3], w[17]) ? 1 : 0];
  for (const [pip, tip] of [[6, 8], [10, 12], [14, 16], [18, 20]]) r.push(D3(w[tip], w[0]) < D3(w[pip], w[0]) ? 1 : 0);
  return r;
}
const pend = { L: null, R: null };
function handleHands(res, mirror) {
  if (!res || !res.landmarks || !lastPose) return;
  res.landmarks.forEach((lm, h) => {
    const w = res.worldLandmarks[h]; if (!w) return;
    // 포즈의 손목(15 = 사람 왼쪽, 16 = 오른쪽) 중 가까운 쪽에 붙임
    const d = i => Math.hypot(lm[0].x - lastPose[i].x, lm[0].y - lastPose[i].y);
    let side = d(15) <= d(16) ? 'L' : 'R';
    if (mirror) side = side === 'L' ? 'R' : 'L';          // retarget 과 같은 좌우 바꿈
    const f = folds(w), key = f.join('');
    if (pend[side] === key) window.FingerAuto[side] = f;  // 2프레임 연속 같을 때만 바꿈 (깜빡임 방지)
    pend[side] = key;
  });
}
function runHands(src, ts, mirror) {
  if (!hands || !ckHands.checked) return;
  if (ts <= handsTs) ts = handsTs + 1; handsTs = ts;
  handleHands(hands.detectForVideo(src, ts), mirror);
}

function drawOverlay(src, lms) {
  const w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
  if (ov.width !== w || ov.height !== h) { ov.width = w; ov.height = h; }
  ctx.clearRect(0, 0, w, h);
  if (!(src instanceof HTMLVideoElement)) ctx.drawImage(src, 0, 0, w, h);
  if (!lms) return;
  ctx.lineWidth = Math.max(2, w / 200); ctx.strokeStyle = '#ff7b52'; ctx.fillStyle = '#fff';
  for (const [a, b] of EDGES) { ctx.beginPath(); ctx.moveTo(lms[a].x * w, lms[a].y * h); ctx.lineTo(lms[b].x * w, lms[b].y * h); ctx.stroke(); }
  for (const i of [0,7,8,11,12,13,14,15,16,23,24,25,26,27,28,31,32]) {
    ctx.globalAlpha = (lms[i].visibility ?? 1) < .5 ? .3 : 1;
    ctx.beginPath(); ctx.arc(lms[i].x * w, lms[i].y * h, ctx.lineWidth * 1.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// world landmark 지수평활 (a=0: 그대로, 0.95: 매우 부드럽게)
function smoothLm(world, a) {
  if (!smoothed || a <= 0) { smoothed = world.map(p => ({ x: p.x, y: p.y, z: p.z })); return smoothed; }
  for (let i = 0; i < world.length; i++) {
    const s = smoothed[i], p = world[i];
    s.x = a * s.x + (1 - a) * p.x; s.y = a * s.y + (1 - a) * p.y; s.z = a * s.z + (1 - a) * p.z;
  }
  return smoothed;
}

function handle(res, src, useSmooth) {
  const lms = res.landmarks && res.landmarks[0], world = res.worldLandmarks && res.worldLandmarks[0];
  lastPose = lms || null;
  drawOverlay(src, lms);
  if (!world) { if(isPostcard&&running){postcardReady=false;usePostcard.disabled=true;} setStat(running ? '사람 없음' : '사람을 찾지 못함'); return null; }
  const vis = lms.map(p => p.visibility);
  const w = useSmooth ? smoothLm(world, +smooth.value) : world;
  // 사진은 보이는 그대로(거울 아님), 웹캠만 거울 모드 적용
  const ok = Retarget.retarget(w, vis, { mirror: useSmooth && ckMirror.checked, collide: ckCol.checked, legs: $('camlegs').value });
  if(isPostcard&&ok===true){postcardReady=true;usePostcard.disabled=false;}
  if(isPostcard&&running&&ok!==true){postcardReady=false;usePostcard.disabled=true;}
  const now = performance.now();
  if (!running || now - uiT > 200) { syncUI(); uiT = now; }
  return ok;
}

function frame() {
  if (!running) return;
  if (video.readyState >= 2) {
    let ts = performance.now(); if (ts <= lastTs) ts = lastTs + 1; lastTs = ts;
    const ok = handle(landmarker.detectForVideo(video, ts), video, true);
    runHands(video, ts, ckMirror.checked);
    fpsN++;
    if (ts - fpsT > 1000) {
      const L = Retarget.last || {}, sit = L.legsSit && L.legsSit.length ? ' · 하체 앉기' : L.legsStand && L.legsStand.length ? ' · 하체 서기' : '', up = L.hipsGuessed ? ' · 상체만 보임' : '';
      setStat(`인식 중 · ${Math.round(fpsN * 1000 / (ts - fpsT))} fps${up}${sit}${ok === false ? ' · 충돌로 일부 프레임 무시' : ''}`); fpsT = ts; fpsN = 0;
    }
  }
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(frame); else requestAnimationFrame(frame);
}

async function start() {
  if (!window.isSecureContext) { setStat('카메라는 https 또는 localhost 에서만 동작함'); return; }
  btnStart.disabled = true;
  if(isPostcard){postcardReady=false;usePostcard.disabled=true;}
  try {
    await getLandmarker();
    await getHands().catch(e=>{console.warn('손 인식 없이 몸 자세만 사용',e);ckHands.checked=false;});
    setStat('카메라 권한 요청 중…');
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: facing }, audio: false });
    video.srcObject = stream; await video.play();
    wrap.style.display = 'block'; video.style.display = ''; wrap.classList.toggle('mirror', ckMirror.checked);
    running = true; smoothed = null; btnStart.textContent = '정지'; btnCap.disabled = false;
    setStat('인식 중…'); frame();
  } catch (e) {
    if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;}
    console.error(e); setStat('실패: ' + (e.name === 'NotAllowedError' ? '카메라 권한 거부됨' : e.name === 'NotFoundError' ? '카메라 없음' : e.message));
  } finally { btnStart.disabled = false; }
}
function stop(msg) {
  running = false;
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = null; video.srcObject = null;
  btnStart.textContent = '카메라 시작'; btnCap.disabled = true;
  syncUI(); setStat(msg || '꺼짐');
}

if(isPostcard) {
  usePostcard.onclick=()=>{
    if(!postcardReady)return;
    const sprite=window.renderPostcardCharacter?.();
    if(!sprite){setStat('캐릭터 그림이 아직 준비되지 않았어요. 잠시 뒤 다시 눌러 주세요.');return;}
    const png=sprite.toDataURL('image/png');
    stop('엽서로 포즈를 보냈어요.');
    window.parent.postMessage({type:'donggu:postcard-pose',png},location.origin);
  };
}
window.addEventListener('pagehide',()=>{if(stream)stream.getTracks().forEach(t=>t.stop())});
btnStart.onclick = () => running ? stop() : start();
btnCap.onclick = () => stop('캡처됨 · 마우스/슬라이더로 보정하세요');
ckMirror.onchange = () => wrap.classList.toggle('mirror', ckMirror.checked && running);
smooth.oninput = () => smooth.nextElementSibling.textContent = smooth.value;
selModel.onchange = () => { if (running) { stop(); start(); } };
// 전면 ↔ 후면: 후면(남을 찍을 때)은 거울 모드 끔
btnFlip.onclick = () => {
  facing = facing === 'user' ? 'environment' : 'user';
  ckMirror.checked = facing === 'user'; ckMirror.onchange();
  btnFlip.textContent = facing === 'user' ? '전환' : '전환(후면)';
  if (running) { stop(); start(); }
};

// 사진 한 장으로 인식 (카메라 없을 때 테스트용)
imgBtn.onclick = () => imgFile.click();
imgFile.onchange = async () => {
  const f = imgFile.files[0]; if (!f) return;
  if (running) stop();
  const img = new Image(); img.src = URL.createObjectURL(f); await img.decode();
  try {
    await getLandmarker();
    wrap.style.display = 'block'; video.style.display = 'none'; wrap.classList.remove('mirror');
    let ts = performance.now(); if (ts <= lastTs) ts = lastTs + 1; lastTs = ts;
    const ok = handle(landmarker.detectForVideo(img, ts), img, false);
    await getHands(); pend.L = pend.R = null;
    runHands(img, ts, false); runHands(img, ts + 1, false);   // 사진은 한 장이라 두 번 돌려 확정
    if (ok === true) setStat('사진에서 포즈 적용됨 · 보정 가능');
    else if (ok === false) setStat('몸통이 안 보이거나 충돌 방지로 거부됨 · 충돌 방지 해제 후 재시도');
  } catch (e) { console.error(e); setStat('실패: ' + e.message); }
  imgFile.value = '';
};

// 확인용 (콘솔): 손 모델 로드·접힘 판정·좌우 배정 시험
window.WebcamDebug = { getHands: () => { ckHands.checked = true; return getHands(); }, folds, handleHands, setPose: p => { lastPose = p; } };
