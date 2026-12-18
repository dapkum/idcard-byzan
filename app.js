/* ID Card Byzan - web app pembuat ID card */
(() => {
  'use strict';

  const CFG = window.BYZAN_CFG;
  const W = 600, H = 1050;               // ukuran desain master
  const FRAME_TOP = 100, FRAME_BOTTOM = 657; // area foto di kartu depan
  const FRAME_H = FRAME_BOTTOM - FRAME_TOP;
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

  let libReady = false;
  const cvFront = $('#cvFront'), cvBack = $('#cvBack'), cvMock = $('#cvMock');

  // ------------------------------------------------------------- utilities
  const loadImgCors = (src) => CardLib.loadImg(src, true);

  function setStatus(el, text, kind) {
    el.textContent = text || '';
    el.className = 'status' + (kind ? ' ' + kind : '');
  }

  // --------------------------------------------------------- gambar kartu (lewat CardLib)
  const photoTransform = () => {
    const p = state.photo;
    return CardLib.composeTransform(p.base, p.zoom, p.dx, p.dy);
  };
  function frontData() {
    const p = state.photo;
    return {
      nickname: state.nickname, role: state.role, birth: state.birth,
      photo: p.canvas ? Object.assign({ img: p.canvas }, photoTransform()) : null,
    };
  }
  const drawFront = (ctx) => CardLib.drawFront(ctx, frontData());
  const drawBack = (ctx) => CardLib.drawBack(ctx, state.qrUrl);
  function drawMock() {
    CardLib.drawMockup(cvMock.getContext('2d'), cvMock.width, cvMock.height, cvFront, cvBack);
  }

  // --------------------------------------------------------------- redraw
  let rafId = 0;
  function redraw() {
    if (!libReady) return;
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
    p.bw = true; p.smooth = 2; p.contrast = 1.15;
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

  async function uploadBlob(slug, blob, ext, type) {
    const path = `${slug}/${Date.now()}-${randStr(4)}.${ext}`;
    const res = await sb(`/storage/v1/object/${CFG.BUCKET}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': type, 'x-upsert': 'false' },
      body: blob,
    });
    if (!res.ok) throw new Error('Upload foto gagal (' + res.status + ')');
    return `${CFG.SUPABASE_URL}/storage/v1/object/public/${CFG.BUCKET}/${path}`;
  }

  // foto tanpa background (hitam-putih) + posisi, supaya bisa diedit lagi nanti
  async function makeCutout() {
    const p = state.photo, cv = p.canvas;
    const k = Math.min(1, 900 / Math.max(cv.width, cv.height));
    const up = document.createElement('canvas');
    up.width = Math.round(cv.width * k); up.height = Math.round(cv.height * k);
    up.getContext('2d').drawImage(cv, 0, 0, up.width, up.height);
    const b = p.base || { s: 1, tx: 0, ty: 0 };
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const meta = { w: up.width, h: up.height, base: { s: r3(b.s / k), tx: r3(b.tx), ty: r3(b.ty) }, zoom: r3(p.zoom), dx: r3(p.dx), dy: r3(p.dy) };
    const blob = await new Promise((r) => up.toBlob(r, 'image/png'));
    return { blob, meta };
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
        saved: state.saved ? { slug: state.saved.slug, token: state.saved.token, photoUrl: state.saved.photoUrl, cutoutUrl: state.saved.cutoutUrl, photoMeta: state.saved.photoMeta } : null,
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
      let cutoutUrl = state.saved ? state.saved.cutoutUrl : null;
      let photoMeta = state.saved ? state.saved.photoMeta : null;
      const needPhoto = !state.saved || state.saved.photoVersion !== state.photo.version || !photoUrl;

      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          if (needPhoto) {
            photoUrl = await uploadBlob(slug, await makeProfileJpg(), 'jpg', 'image/jpeg');
            const c = await makeCutout();
            cutoutUrl = await uploadBlob(slug, c.blob, 'png', 'image/png');
            photoMeta = c.meta;
          }
          setStatus(st, 'Menyimpan profil...');
          await rpcSave(slug, token, {
            full_name: state.fullName.trim(), nickname: state.nickname.trim(), role: state.role,
            birth_date: state.birth, email: state.email.trim(), whatsapp: state.wa.trim(), instagram: state.ig.trim(),
            photo_url: photoUrl, cutout_url: cutoutUrl, photo_meta: photoMeta,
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
      state.saved = { slug, token, photoUrl, cutoutUrl, photoMeta, photoVersion: state.photo.version };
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
        const sv = raw.saved;
        state.saved = { slug: sv.slug, token: sv.token, photoUrl: sv.photoUrl, cutoutUrl: sv.cutoutUrl, photoMeta: sv.photoMeta, photoVersion: -1 };
        state.qrUrl = profileUrl(sv.slug);
        setStatus($('#saveStatus'), 'Profil ini sudah tersimpan. Ubah yang perlu, lalu tekan "Perbarui profil".', '');
      }
    } catch (e) { /* abaikan */ }
  }

  // mode edit: muat foto lama (hasil simpanan) supaya bisa diatur ulang tanpa upload lagi
  async function loadExisting() {
    const sv = state.saved;
    if (!sv || (!sv.cutoutUrl && !sv.photoUrl)) return;
    const st = $('#photoStatus');
    setStatus(st, 'Memuat foto lama...');
    try {
      const useCutout = !!(sv.cutoutUrl && sv.photoMeta);
      const img = await loadImgCors(useCutout ? sv.cutoutUrl : sv.photoUrl);
      const cv = document.createElement('canvas');
      cv.width = img.width; cv.height = img.height;
      cv.getContext('2d').drawImage(img, 0, 0);
      const p = state.photo;
      p.raw = cv; p.face = null; p.bw = false; p.smooth = 0; p.contrast = 1;
      rebuildPhoto();
      if (useCutout) {
        const m = sv.photoMeta;
        p.base = { s: m.base.s, tx: m.base.tx, ty: m.base.ty };
        p.zoom = m.zoom || 1; p.dx = m.dx || 0; p.dy = m.dy || 0;
      } else {
        p.base = { s: 1, tx: 0, ty: CardLib.FRAME_TOP }; // JPG lama = tepat area foto kartu
        p.zoom = 1; p.dx = 0; p.dy = 0;
      }
      sv.photoVersion = p.version;
      syncSliders();
      $('#photoLabel').textContent = 'Ganti foto';
      setStatus(st, useCutout ? 'Foto lama sudah dimuat. Atur lagi lewat "Atur foto manual", atau pilih foto baru.' : 'Foto lama dimuat apa adanya. Pilih foto baru kalau mau mengganti.', 'ok');
      redraw();
    } catch (e) {
      console.error(e);
      setStatus(st, 'Foto lama gagal dimuat. Pilih foto lagi.', 'err');
    }
  }

  async function init() {
    bindForm();
    restoreLocal();
    syncSliders();
    try {
      await CardLib.ready();
      libReady = true;
    } catch (e) {
      console.error(e);
      setStatus($('#saveStatus'), 'Gagal memuat desain kartu. Muat ulang halaman.', 'err');
      return;
    }
    if (/[?&]edit=/.test(location.search)) { const a = $('#backAdmin'); if (a) a.hidden = false; }
    redraw();
    window.__idcard = { state, redraw, applyPhoto, renderExport, autoFrame, rebuildPhoto, loadExisting };
    loadExisting();
  }
  init();
})();
