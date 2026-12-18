/* ID Card Byzan - web app pembuat ID card */
(() => {
  'use strict';

  const CFG = window.BYZAN_CFG;
  const W = 600, H = 1050;               // ukuran desain master
  const FRAME_TOP = 100, FRAME_BOTTOM = 657; // area foto di kartu depan
  const FRAME_H = FRAME_BOTTOM - FRAME_TOP;
  const NAME_GREEN = '#085E2D';
  const LS_KEY = 'byzan_idcard_v1';
  const $ = (s) => document.querySelector(s);

  // ------------------------------------------------------------------ state
  const state = {
    nickname: '', fullName: '', role: '', birth: '', email: '', wa: '', ig: '',
    photo: {
      raw: null,          // canvas hasil hapus background (RGBA)
      face: null,         // {headTop, faceH, cx} dalam koordinat canvas raw
      canvas: null,       // canvas final (smooth + BW)
      base: null,         // {s, tx, ty} hasil auto-crop
      zoom: 1, dx: 0, dy: 0,
      contrast: 1.15, smooth: 2, bw: true,
      version: 0,
    },
    qrUrl: null,
    saved: null,          // {slug, token, photoUrl, photoVersion}
  };

  let imgFront, imgBack;
  const cvFront = $('#cvFront'), cvBack = $('#cvBack'), cvMock = $('#cvMock');

  // ------------------------------------------------------------- utilities
  const loadImg = (src) => new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('Gagal memuat ' + src));
    i.src = src;
  });

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function idNumber() {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(state.birth || '');
    return m ? '00' + m[3] + m[2] + m[1] : '';
  }

  function setStatus(el, text, kind) {
    el.textContent = text || '';
    el.className = 'status' + (kind ? ' ' + kind : '');
  }

  // --------------------------------------------------------- foto: transform
  function photoTransform() {
    const p = state.photo;
    const b = p.base || { s: 1, tx: 0, ty: 0 };
    const px = W / 2, py = FRAME_TOP + FRAME_H / 2;
    const s = b.s * p.zoom;
    return {
      s,
      tx: px - (px - b.tx) * p.zoom + p.dx,
      ty: py - (py - b.ty) * p.zoom + p.dy,
    };
  }

  // ----------------------------------------------------------- gambar depan
  function drawFront(ctx) {
    ctx.drawImage(imgFront, 0, 0, W, H);

    const p = state.photo;
    if (p.canvas) {
      const t = photoTransform();
      ctx.save();
      // area foto: persegi dengan sudut kanan-bawah melengkung (sama dengan desain)
      ctx.beginPath();
      ctx.moveTo(0, FRAME_TOP);
      ctx.lineTo(W, FRAME_TOP);
      ctx.lineTo(W, 542);
      ctx.arc(485, 542, 115, 0, Math.PI / 2, false);
      ctx.lineTo(0, FRAME_BOTTOM);
      ctx.closePath();
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(p.canvas, t.tx, t.ty, p.canvas.width * t.s, p.canvas.height * t.s);
      ctx.restore();
    }

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    const nick = state.nickname.trim();
    if (nick) {
      let size = 74;
      ctx.font = `700 ${size}px Montserrat, sans-serif`;
      while (ctx.measureText(nick).width > 500 && size > 28) {
        size -= 2;
        ctx.font = `700 ${size}px Montserrat, sans-serif`;
      }
      ctx.fillStyle = NAME_GREEN;
      ctx.fillText(nick, 46, 786);
    }

    if (state.role) {
      ctx.fillStyle = '#111';
      ctx.font = '400 22px Montserrat, sans-serif';
      ctx.fillText('As ' + state.role, 55, 857);
    }

    const id = idNumber();
    if (id) {
      ctx.fillStyle = '#111';
      ctx.font = '400 13.5px Montserrat, sans-serif';
      ctx.fillText('ID No', 441, 920);
      ctx.fillText(id, 441, 939);
    }
  }

  // --------------------------------------------------------- gambar belakang
  function drawBack(ctx) {
    ctx.drawImage(imgBack, 0, 0, W, H);
    if (!state.qrUrl) return;

    const bx = 164, by = 466, bs = 272;
    ctx.fillStyle = '#fff';
    rr(ctx, bx, by, bs, bs, 14);
    ctx.fill();

    const qr = qrcode(0, 'M');
    qr.addData(state.qrUrl);
    qr.make();
    const n = qr.getModuleCount();
    const inner = 228;
    const x0 = bx + (bs - inner) / 2, y0 = by + (bs - inner) / 2;
    const m = inner / n;
    ctx.fillStyle = '#000';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!qr.isDark(r, c)) continue;
        const x = Math.floor(x0 + c * m), y = Math.floor(y0 + r * m);
        const w = Math.ceil(x0 + (c + 1) * m) - x, h = Math.ceil(y0 + (r + 1) * m) - y;
        ctx.fillRect(x, y, w, h);
      }
    }
  }

  // ------------------------------------------------------------------ mockup
  function drawHanging(ctx, art, cx, cy, angle, strapTo) {
    const cw = 400, ch = 700;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const toWorld = (lx, ly) => [cx + lx * cos - ly * sin, cy + lx * sin + ly * cos];
    const clipLocal = [0, -ch / 2 - 112];
    const [px, py] = toWorld(clipLocal[0], clipLocal[1]);

    // tali (lanyard)
    const dx = strapTo[0] - px, dy = strapTo[1] - py;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len, ny = dx / len;
    const half = 34;
    const g = ctx.createLinearGradient(px - nx * half, py - ny * half, px + nx * half, py + ny * half);
    g.addColorStop(0, '#0a5a30');
    g.addColorStop(0.5, '#118044');
    g.addColorStop(1, '#0a5a30');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(px - nx * half, py - ny * half);
    ctx.lineTo(strapTo[0] - nx * half, strapTo[1] - ny * half);
    ctx.lineTo(strapTo[0] + nx * half, strapTo[1] + ny * half);
    ctx.lineTo(px + nx * half, py + ny * half);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.18)';
    ctx.lineWidth = 2;
    for (const k of [-0.62, 0.62]) {
      ctx.beginPath();
      ctx.moveTo(px + nx * half * k, py + ny * half * k);
      ctx.lineTo(strapTo[0] + nx * half * k, strapTo[1] + ny * half * k);
      ctx.stroke();
    }

    // kartu
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    ctx.shadowColor = 'rgba(0,0,0,.30)';
    ctx.shadowBlur = 46;
    ctx.shadowOffsetY = 26;
    ctx.fillStyle = '#f7f7f5';
    rr(ctx, -cw / 2 - 9, -ch / 2 - 50, cw + 18, ch + 59, 36);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    ctx.save();
    rr(ctx, -cw / 2, -ch / 2, cw, ch, 28);
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(art, -cw / 2, -ch / 2, cw, ch);
    const gl = ctx.createLinearGradient(-cw / 2, -ch / 2, cw / 2, ch / 2);
    gl.addColorStop(0, 'rgba(255,255,255,.16)');
    gl.addColorStop(0.45, 'rgba(255,255,255,0)');
    gl.addColorStop(1, 'rgba(0,0,0,.07)');
    ctx.fillStyle = gl;
    ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
    ctx.restore();

    // lubang kartu
    ctx.fillStyle = '#d9d3c8';
    rr(ctx, -36, -ch / 2 - 34, 72, 16, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.25)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // kait logam
    const mg = ctx.createLinearGradient(-24, 0, 24, 0);
    mg.addColorStop(0, '#9c9c9c');
    mg.addColorStop(0.35, '#f3f3f3');
    mg.addColorStop(0.7, '#b8b8b8');
    mg.addColorStop(1, '#8d8d8d');
    ctx.fillStyle = mg;
    rr(ctx, -24, -ch / 2 - 114, 48, 66, 16);
    ctx.fill();
    ctx.fillStyle = '#e9e4da';
    rr(ctx, -12, -ch / 2 - 100, 24, 30, 10);
    ctx.fill();
    ctx.strokeStyle = '#7d7d7d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -ch / 2 - 50);
    ctx.lineTo(0, -ch / 2 - 22);
    ctx.stroke();
    ctx.restore();
  }

  function drawMock() {
    const ctx = cvMock.getContext('2d');
    const MW = cvMock.width, MH = cvMock.height;
    const bg = ctx.createLinearGradient(0, 0, 0, MH);
    bg.addColorStop(0, '#efebe4');
    bg.addColorStop(1, '#dcd6cb');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, MW, MH);
    const vg = ctx.createRadialGradient(MW / 2, MH / 2, 200, MW / 2, MH / 2, 900);
    vg.addColorStop(0, 'rgba(255,255,255,.35)');
    vg.addColorStop(1, 'rgba(0,0,0,.06)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, MW, MH);

    drawHanging(ctx, cvFront, 330, 700, -0.14, [470, -60]);
    drawHanging(ctx, cvBack, 870, 700, 0.14, [730, -60]);
  }

  // --------------------------------------------------------------- redraw
  let rafId = 0;
  function redraw() {
    if (!imgFront) return;
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      const fx = cvFront.getContext('2d');
      fx.clearRect(0, 0, W, H);
      drawFront(fx);
      const bx = cvBack.getContext('2d');
      bx.clearRect(0, 0, W, H);
      drawBack(bx);
      drawMock();
      updateButtons();
    });
  }

  function updateButtons() {
    const ready = !!(state.qrUrl && state.photo.canvas && state.nickname.trim());
    for (const id of ['#btnFront', '#btnBack', '#btnMock', '#btnShare']) $(id).disabled = !ready;
    const hint = $('#qrHint');
    if (state.qrUrl) {
      hint.textContent = 'QR sudah aktif. Kalau di-scan akan membuka halaman profil kamu.';
      hint.className = 'hint ok';
    } else {
      hint.textContent = 'QR di belakang masih contoh. QR asli muncul setelah kamu menekan tombol "Buat QR & simpan profil" di bawah.';
      hint.className = 'hint';
    }
    $('#btnSave').textContent = state.saved ? 'Perbarui profil' : 'Buat QR & simpan profil';
  }

  // ------------------------------------------------------------ foto: proses
  function boxBlur(a, w, h, r) {
    if (r < 1) return a;
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    const d = 2 * r + 1;
    for (let y = 0; y < h; y++) {
      let sum = 0;
      const row = y * w;
      for (let x = -r; x <= r; x++) sum += a[row + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum / d;
        sum += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let y = -r; y <= r; y++) sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        out[y * w + x] = sum / d;
        sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
    return out;
  }

  // raw cutout -> haluskan tepi -> hitam putih -> canvas final
  function rebuildPhoto() {
    const p = state.photo;
    if (!p.raw) { p.canvas = null; return; }
    const w = p.raw.width, h = p.raw.height;
    const src = p.raw.getContext('2d').getImageData(0, 0, w, h);
    const d = src.data;

    if (p.smooth > 0) {
      let a = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) a[i] = d[i * 4 + 3] / 255;
      a = boxBlur(boxBlur(a, w, h, p.smooth), w, h, Math.max(1, p.smooth - 1));
      for (let i = 0; i < w * h; i++) {
        let t = (a[i] - 0.22) / 0.56;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        d[i * 4 + 3] = Math.round(t * t * (3 - 2 * t) * 255);
      }
    }
    if (p.bw) {
      const c = p.contrast;
      for (let i = 0; i < w * h; i++) {
        const o = i * 4;
        let v = 0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2];
        v = (v - 118) * c + 122;
        v = v < 0 ? 0 : v > 255 ? 255 : v;
        d[o] = d[o + 1] = d[o + 2] = v;
      }
    }
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    out.getContext('2d').putImageData(src, 0, 0);
    p.canvas = out;
    p.version++;
  }

  // cari posisi kepala dari siluet (cadangan kalau deteksi wajah gagal)
  function analyzeSilhouette(cv) {
    const w = cv.width, h = cv.height;
    const d = cv.getContext('2d').getImageData(0, 0, w, h).data;
    const cnt = new Int32Array(h), sx = new Float64Array(h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] > 128) { cnt[y]++; sx[y] += x; }
      }
    }
    let top = 0;
    while (top < h - 1 && cnt[top] < 4) top++;
    let bottom = h - 1;
    while (bottom > top && cnt[bottom] < 4) bottom--;
    const ph = Math.max(1, bottom - top);

    const sm = (y) => { let s = 0, k = 0; for (let i = -3; i <= 3; i++) { const yy = y + i; if (yy >= 0 && yy < h) { s += cnt[yy]; k++; } } return s / k; };
    let headMax = 0, headY = top;
    for (let y = top; y <= top + 0.22 * ph; y++) { const v = sm(y); if (v > headMax) { headMax = v; headY = y; } }
    let neckY = -1, neckV = Infinity;
    for (let y = headY + 0.04 * ph; y <= top + 0.5 * ph; y++) { const v = sm(y); if (v < neckV) { neckV = v; neckY = y; } }
    let faceH = neckY > 0 && neckV < 0.85 * headMax ? (neckY - top) * 0.95 : 0.3 * ph;
    faceH = Math.max(0.08 * h, Math.min(faceH, 0.6 * ph));

    let ws = 0, wx = 0;
    for (let y = top; y < top + faceH; y++) { ws += cnt[y]; wx += sx[y]; }
    const cx = ws ? wx / ws : w / 2;
    return { headTop: top, faceH, cx };
  }

  let faceDetector = null;
  async function detectFace(cv) {
    const V = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
    const vision = await import(V + '/vision_bundle.mjs');
    if (!faceDetector) {
      const fileset = await vision.FilesetResolver.forVisionTasks(V + '/wasm');
      faceDetector = await vision.FaceDetector.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
        },
        runningMode: 'IMAGE',
        minDetectionConfidence: 0.4,
      });
    }
    const res = faceDetector.detect(cv);
    const list = (res.detections || []).filter((x) => x.boundingBox);
    if (!list.length) return null;
    list.sort((a, b) => b.boundingBox.width * b.boundingBox.height - a.boundingBox.width * a.boundingBox.height);
    const b = list[0].boundingBox;
    return { headTop: b.originY - 0.28 * b.height, faceH: b.height * 1.3, cx: b.originX + b.width / 2 };
  }

  function withTimeout(promise, ms) {
    return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  }

  // atur ukuran/posisi otomatis: wajah (rambut-dagu) sekitar 35% tinggi area foto
  function autoFrame() {
    const p = state.photo;
    if (!p.raw) return;
    const f = p.face || analyzeSilhouette(p.raw);
    const ch = p.raw.height;
    const topY = FRAME_TOP + 0.06 * FRAME_H;
    let s = (0.35 * FRAME_H) / f.faceH;
    let ty = topY - f.headTop * s;
    if (ty + ch * s < FRAME_BOTTOM) { // foto kependekan: perbesar sampai menutup sampai bawah
      s = (FRAME_BOTTOM - topY) / (ch - f.headTop);
      ty = topY - f.headTop * s;
    }
    p.base = { s, tx: W / 2 - f.cx * s, ty };
    p.zoom = 1; p.dx = 0; p.dy = 0;
    p.version++;
    syncSliders();
  }

  function syncSliders() {
    const p = state.photo;
    $('#sZoom').value = Math.round(p.zoom * 100); $('#oZoom').textContent = Math.round(p.zoom * 100) + '%';
    $('#sDx').value = p.dx; $('#oDx').textContent = p.dx;
    $('#sDy').value = p.dy; $('#oDy').textContent = p.dy;
    $('#sContrast').value = Math.round(p.contrast * 100); $('#oContrast').textContent = p.contrast.toFixed(2);
    $('#sSmooth').value = p.smooth; $('#oSmooth').textContent = p.smooth;
    $('#cBw').checked = p.bw;
  }

  // ------------------------------------------------------- foto: upload/hapus bg
  async function fileToCanvas(file) {
    let bmp;
    try {
      bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (e) {
      bmp = await new Promise((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = rej;
        i.src = URL.createObjectURL(file);
      });
    }
    const sw = bmp.width || bmp.naturalWidth, sh = bmp.height || bmp.naturalHeight;
    const k = Math.min(1, 1280 / Math.max(sw, sh));
    const cv = document.createElement('canvas');
    cv.width = Math.round(sw * k); cv.height = Math.round(sh * k);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    return cv;
  }

  let imglyPromise = null;
  async function removeBg(cv, onProgress) {
    imglyPromise = imglyPromise || import('https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm');
    const mod = await imglyPromise;
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    const out = await mod.removeBackground(blob, {
      model: $('#fQuality').value,
      output: { format: 'image/png' },
      progress: (key, cur, tot) => onProgress && onProgress(key, cur, tot),
    });
    const bmp = await createImageBitmap(out);
    const res = document.createElement('canvas');
    res.width = cv.width; res.height = cv.height;
    res.getContext('2d').drawImage(bmp, 0, 0, res.width, res.height);
    return res;
  }

  function showBar(pct) {
    const bar = $('#bar');
    bar.style.display = pct == null ? 'none' : 'block';
    if (pct != null) $('#barFill').style.width = Math.max(3, Math.min(100, pct)) + '%';
  }

  let busy = false;
  async function handlePhoto(file) {
    if (!file || busy) return;
    busy = true;
    const st = $('#photoStatus');
    try {
      setStatus(st, 'Membaca foto...');
      const base = await fileToCanvas(file);
      let cut = base;

      if (!$('#cTransparent').checked) {
        setStatus(st, 'Menghapus background... (pertama kali mengunduh model AI, mohon tunggu)');
        showBar(5);
        try {
          cut = await removeBg(base, (key, cur, tot) => {
            if (tot) showBar(5 + (cur / tot) * 90);
            if (String(key).startsWith('fetch')) setStatus(st, 'Mengunduh model AI... ' + Math.round((cur / tot) * 100) + '%');
            else setStatus(st, 'Menghapus background...');
          });
        } catch (e) {
          console.error(e);
          cut = base;
          setStatus(st, 'Background gagal dihapus otomatis (cek internet). Foto dipakai apa adanya. Coba lagi, atau centang "sudah tanpa background" kalau fotomu PNG transparan.', 'err');
          busy = false; showBar(null);
          applyPhoto(base, null);
          return;
        }
      }

      setStatus(st, 'Mencari posisi wajah...');
      showBar(97);
      let face = null;
      try { face = await withTimeout(detectFace(base), 25000); } catch (e) { console.warn('deteksi wajah gagal, pakai siluet', e); }
      applyPhoto(cut, face);
      setStatus(st, 'Selesai. Kalau posisinya kurang pas, buka "Atur foto manual".', 'ok');
    } catch (e) {
      console.error(e);
      setStatus(st, 'Gagal memproses foto: ' + (e.message || e), 'err');
    } finally {
      busy = false; showBar(null);
    }
  }

  function applyPhoto(cut, face) {
    const p = state.photo;
    p.raw = cut; p.face = face;
    rebuildPhoto();
    autoFrame();
    $('#photoLabel').textContent = 'Ganti foto';
    redraw();
  }

  // ----------------------------------------------------------- supabase / simpan
  const sb = (path, init) => fetch(CFG.SUPABASE_URL + path, Object.assign({}, init, {
    headers: Object.assign({
      apikey: CFG.SUPABASE_ANON_KEY,
      Authorization: 'Bearer ' + CFG.SUPABASE_ANON_KEY,
    }, init && init.headers),
  }));

  function slugify(s) {
    const t = (s || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20);
    return t || 'byzan';
  }
  function randStr(n) {
    const a = new Uint8Array(n); crypto.getRandomValues(a);
    return Array.from(a, (x) => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
  }
  function randHex(n) {
    const a = new Uint8Array(n); crypto.getRandomValues(a);
    return Array.from(a, (x) => x.toString(16).padStart(2, '0')).join('');
  }
  const profileUrl = (slug) => new URL('profile.html?u=' + slug, location.href).href;

  // foto untuk halaman profil: area foto kartu di atas hijau polos
  async function makeProfileJpg() {
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = FRAME_H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#0d6437';
    ctx.fillRect(0, 0, W, FRAME_H);
    const t = photoTransform();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(state.photo.canvas, t.tx, t.ty - FRAME_TOP, state.photo.canvas.width * t.s, state.photo.canvas.height * t.s);
    return new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.88));
  }

  async function uploadPhoto(slug) {
    const blob = await makeProfileJpg();
    const path = `${slug}/${Date.now()}.jpg`;
    const res = await sb(`/storage/v1/object/${CFG.BUCKET}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'false' },
      body: blob,
    });
    if (!res.ok) throw new Error('Upload foto gagal (' + res.status + ')');
    return `${CFG.SUPABASE_URL}/storage/v1/object/public/${CFG.BUCKET}/${path}`;
  }

  async function rpcSave(slug, token, data) {
    const res = await sb('/rest/v1/rpc/idcard_save_profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_slug: slug, p_token: token, p_data: data }),
    });
    if (!res.ok) {
      let msg = '';
      try { msg = (await res.json()).message || ''; } catch (e) { /* abaikan */ }
      throw new Error(msg || 'HTTP ' + res.status);
    }
    return res.json();
  }

  function validate() {
    if (!state.nickname.trim()) return 'Isi nama panggilan dulu.';
    if (!state.fullName.trim()) return 'Isi nama lengkap dulu.';
    if (!state.role) return 'Pilih jabatan dulu.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(state.birth)) return 'Isi tanggal lahir dulu.';
    if (!state.photo.canvas) return 'Pilih foto dulu.';
    return '';
  }

  function persistLocal() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        form: { nickname: state.nickname, fullName: state.fullName, role: state.role, birth: state.birth, email: state.email, wa: state.wa, ig: state.ig },
        saved: state.saved ? { slug: state.saved.slug, token: state.saved.token, photoUrl: state.saved.photoUrl } : null,
      }));
    } catch (e) { /* mode privat, abaikan */ }
  }

  async function saveProfile() {
    const st = $('#saveStatus');
    const err = validate();
    if (err) { setStatus(st, err, 'err'); return; }
    const btn = $('#btnSave');
    btn.disabled = true;
    try {
      setStatus(st, 'Menyimpan foto...');
      let slug = state.saved ? state.saved.slug : slugify(state.nickname) + '-' + randStr(5);
      const token = state.saved ? state.saved.token : randHex(24);
      let photoUrl = state.saved ? state.saved.photoUrl : null;
      const needPhoto = !state.saved || state.saved.photoVersion !== state.photo.version || !photoUrl;

      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          if (needPhoto) photoUrl = await uploadPhoto(slug);
          setStatus(st, 'Menyimpan profil...');
          await rpcSave(slug, token, {
            full_name: state.fullName.trim(), nickname: state.nickname.trim(), role: state.role,
            birth_date: state.birth, email: state.email.trim(), whatsapp: state.wa.trim(), instagram: state.ig.trim(),
            photo_url: photoUrl,
          });
          break;
        } catch (e) {
          if (/slug_taken/.test(e.message) && !state.saved && attempt < 3) {
            slug = slugify(state.nickname) + '-' + randStr(5);
            continue;
          }
          throw e;
        }
      }
      state.saved = { slug, token, photoUrl, photoVersion: state.photo.version };
      state.qrUrl = profileUrl(slug);
      persistLocal();
      redraw();
      setStatus(st, 'Beres! QR sudah dipasang di kartu belakang. Sekarang kamu bisa simpan JPG di bawah.', 'ok');
    } catch (e) {
      console.error(e);
      setStatus(st, 'Gagal menyimpan: ' + (e.message || e) + '. Cek internet lalu coba lagi.', 'err');
    } finally {
      btn.disabled = false;
    }
  }

  // ---------------------------------------------------------------- simpan JPG
  function renderExport(kind, scale) {
    const c = document.createElement('canvas');
    c.width = W * scale; c.height = H * scale;
    const x = c.getContext('2d');
    x.scale(scale, scale);
    x.imageSmoothingQuality = 'high';
    if (kind === 'front') drawFront(x); else drawBack(x);
    return c;
  }
  const toJpg = (cv, q) => new Promise((r) => cv.toBlob(r, 'image/jpeg', q || 0.95));
  const baseName = () => 'ID-Card-Byzan-' + slugify(state.nickname);

  async function getFiles() {
    const f = await toJpg(renderExport('front', 2));
    const b = await toJpg(renderExport('back', 2));
    const m = await toJpg(cvMock, 0.93);
    return {
      front: new File([f], baseName() + '-depan.jpg', { type: 'image/jpeg' }),
      back: new File([b], baseName() + '-belakang.jpg', { type: 'image/jpeg' }),
      mock: new File([m], baseName() + '-mockup.jpg', { type: 'image/jpeg' }),
    };
  }

  function download(file) {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url; a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function onDownload(which) {
    const files = await getFiles();
    download(files[which]);
  }

  async function onShare() {
    const files = await getFiles();
    const list = [files.front, files.back, files.mock];
    if (navigator.canShare && navigator.canShare({ files: list })) {
      try { await navigator.share({ files: list, title: 'ID Card Byzan' }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    list.forEach((f, i) => setTimeout(() => download(f), i * 600));
  }

  // -------------------------------------------------------------------- init UI
  function bindForm() {
    const roleSel = $('#fRole');
    CFG.ROLES.forEach((r) => { const o = document.createElement('option'); o.value = r; o.textContent = r; roleSel.appendChild(o); });

    const map = { '#fNick': 'nickname', '#fFull': 'fullName', '#fRole': 'role', '#fBirth': 'birth', '#fEmail': 'email', '#fWa': 'wa', '#fIg': 'ig' };
    for (const [sel, key] of Object.entries(map)) {
      const el = $(sel);
      const h = () => { state[key] = el.value; persistLocal(); redraw(); };
      el.addEventListener('input', h);
      el.addEventListener('change', h);
    }

    $('#fPhoto').addEventListener('change', (e) => { handlePhoto(e.target.files[0]); e.target.value = ''; });

    const num = (id, fn) => $(id).addEventListener('input', (e) => { fn(Number(e.target.value)); state.photo.version++; syncSliders(); redraw(); });
    num('#sZoom', (v) => { state.photo.zoom = v / 100; });
    num('#sDx', (v) => { state.photo.dx = v; });
    num('#sDy', (v) => { state.photo.dy = v; });
    let tmr = 0;
    const rebuildSoon = () => { clearTimeout(tmr); tmr = setTimeout(() => { rebuildPhoto(); redraw(); }, 120); };
    $('#sContrast').addEventListener('input', (e) => { state.photo.contrast = Number(e.target.value) / 100; $('#oContrast').textContent = state.photo.contrast.toFixed(2); rebuildSoon(); });
    $('#sSmooth').addEventListener('input', (e) => { state.photo.smooth = Number(e.target.value); $('#oSmooth').textContent = state.photo.smooth; rebuildSoon(); });
    $('#cBw').addEventListener('change', (e) => { state.photo.bw = e.target.checked; rebuildSoon(); });
    $('#btnAuto').addEventListener('click', () => { autoFrame(); redraw(); });

    $('#btnSave').addEventListener('click', saveProfile);
    $('#btnFront').addEventListener('click', () => onDownload('front'));
    $('#btnBack').addEventListener('click', () => onDownload('back'));
    $('#btnMock').addEventListener('click', () => onDownload('mock'));
    $('#btnShare').addEventListener('click', onShare);
    $('#btnNew').addEventListener('click', () => {
      if (confirm('Mulai kartu baru? Isian di layar dikosongkan (profil yang sudah tersimpan tetap ada).')) {
        try { localStorage.removeItem(LS_KEY); } catch (e) { /* abaikan */ }
        location.reload();
      }
    });
  }

  function restoreLocal() {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      if (!raw) return;
      const f = raw.form || {};
      const map = { '#fNick': 'nickname', '#fFull': 'fullName', '#fRole': 'role', '#fBirth': 'birth', '#fEmail': 'email', '#fWa': 'wa', '#fIg': 'ig' };
      for (const [sel, key] of Object.entries(map)) { if (f[key]) { state[key] = f[key]; $(sel).value = f[key]; } }
      if (raw.saved && raw.saved.slug) {
        state.saved = { slug: raw.saved.slug, token: raw.saved.token, photoUrl: raw.saved.photoUrl, photoVersion: -1 };
        state.qrUrl = profileUrl(raw.saved.slug);
        setStatus($('#saveStatus'), 'Profil kamu sebelumnya masih tersimpan. Pilih foto lagi, lalu tekan "Perbarui profil" kalau ada yang berubah.', '');
      }
    } catch (e) { /* abaikan */ }
  }

  async function init() {
    bindForm();
    restoreLocal();
    syncSliders();
    try {
      [imgFront, imgBack] = await Promise.all([
        loadImg('assets/front.png'),
        loadImg('assets/back.png'),
        document.fonts.load('700 74px Montserrat'),
        document.fonts.load('400 22px Montserrat'),
      ]);
    } catch (e) {
      console.error(e);
      setStatus($('#saveStatus'), 'Gagal memuat desain kartu. Muat ulang halaman.', 'err');
      return;
    }
    redraw();
    // hook untuk pengujian
    window.__idcard = { state, redraw, applyPhoto, renderExport, autoFrame, rebuildPhoto };
  }
  init();
})();
