/* Pustaka gambar kartu Byzan: dipakai pembuat kartu (index.html) dan dashboard (admin.html) */
window.CardLib = (() => {
  'use strict';

  const W = 600, H = 1050;                    // ukuran desain master
  const FRAME_TOP = 100, FRAME_BOTTOM = 657;  // area foto di kartu depan
  const FRAME_H = FRAME_BOTTOM - FRAME_TOP;
  const NAME_GREEN = '#085E2D';

  // Posisi kartu pada foto mockup (assets/mockup.jpg, 1254 x 1254)
  const SLOT_FRONT = { x: 186, y: 560, w: 360, h: 571 };
  const SLOT_BACK = { x: 710, y: 560, w: 360, h: 571 };

  let R = null;        // gambar yang sudah dimuat
  let readyPromise = null;

  const loadImg = (src, cors) => new Promise((res, rej) => {
    const i = new Image();
    if (cors) i.crossOrigin = 'anonymous';
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('Gagal memuat ' + src));
    i.src = src;
  });

  function ready() {
    if (!readyPromise) {
      readyPromise = (async () => {
        const [front, back, mock] = await Promise.all([
          loadImg('assets/front.png'),
          loadImg('assets/back.png'),
          loadImg('assets/mockup.jpg'),
        ]);
        try {
          await Promise.all([
            document.fonts.load('700 74px Montserrat'),
            document.fonts.load('400 22px Montserrat'),
          ]);
        } catch (e) { /* lanjut dengan font cadangan */ }
        R = { front, back, mock };
        return R;
      })();
    }
    return readyPromise;
  }

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // nomor ID = 00 + tanggal + bulan + tahun lahir
  function idNumber(birth) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(birth || '');
    return m ? '00' + m[3] + m[2] + m[1] : '';
  }

  // posisi foto = hasil auto-crop (base) + zoom + geser
  function composeTransform(base, zoom, dx, dy) {
    const b = base || { s: 1, tx: 0, ty: 0 };
    const z = zoom || 1;
    const px = W / 2, py = FRAME_TOP + FRAME_H / 2;
    return { s: b.s * z, tx: px - (px - b.tx) * z + (dx || 0), ty: py - (py - b.ty) * z + (dy || 0) };
  }

  // d = {nickname, role, birth, photo: {img, s, tx, ty} | null}
  function drawFront(ctx, d) {
    ctx.drawImage(R.front, 0, 0, W, H);

    const p = d.photo;
    if (p && p.img) {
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
      ctx.drawImage(p.img, p.tx, p.ty, p.img.width * p.s, p.img.height * p.s);
      ctx.restore();
    }

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    const nick = (d.nickname || '').trim();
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

    if (d.role) {
      ctx.fillStyle = '#111';
      ctx.font = '400 22px Montserrat, sans-serif';
      ctx.fillText('As ' + d.role, 55, 857);
    }

    const id = idNumber(d.birth);
    if (id) {
      ctx.fillStyle = '#111';
      ctx.font = '400 13.5px Montserrat, sans-serif';
      ctx.fillText('ID No', 441, 920);
      ctx.fillText(id, 441, 939);
    }
  }

  function drawBack(ctx, qrUrl) {
    ctx.drawImage(R.back, 0, 0, W, H);
    if (!qrUrl) return;

    const bx = 164, by = 466, bs = 272;
    ctx.fillStyle = '#fff';
    rr(ctx, bx, by, bs, bs, 14);
    ctx.fill();

    const qr = qrcode(0, 'M');
    qr.addData(qrUrl);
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

  function drawInSlot(ctx, art, s) {
    // 1) tutup kartu contoh di dalam sleeve plastik
    const fill = ctx.createLinearGradient(0, s.y, 0, s.y + s.h);
    fill.addColorStop(0, '#f7f7f6');
    fill.addColorStop(1, '#e8e8e7');
    ctx.fillStyle = fill;
    rr(ctx, s.x - 1, s.y - 1, s.w + 2, s.h + 2, 24);
    ctx.fill();

    // 2) kartu kita, tinggi penuh, rasio asli, di tengah slot
    const h = s.h, w = (h * W) / H;
    const x = s.x + (s.w - w) / 2, y = s.y;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.28)';
    ctx.shadowBlur = 7;
    ctx.shadowOffsetY = 1;
    ctx.fillStyle = '#fff';
    rr(ctx, x, y, w, h, 17);
    ctx.fill();
    ctx.restore();

    ctx.save();
    rr(ctx, x, y, w, h, 17);
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(art, x, y, w, h);
    ctx.restore();

    // 3) pantulan plastik tipis
    ctx.save();
    rr(ctx, s.x, s.y, s.w, s.h, 22);
    ctx.clip();
    const gl = ctx.createLinearGradient(s.x, s.y, s.x + s.w, s.y + s.h);
    gl.addColorStop(0, 'rgba(255,255,255,.20)');
    gl.addColorStop(0.35, 'rgba(255,255,255,0)');
    gl.addColorStop(0.7, 'rgba(255,255,255,0)');
    gl.addColorStop(1, 'rgba(255,255,255,.10)');
    ctx.fillStyle = gl;
    ctx.fillRect(s.x, s.y, s.w, s.h);
    ctx.restore();
  }

  // frontCv / backCv: canvas kartu (ukuran bebas, rasio 600:1050)
  function drawMockup(ctx, MW, MH, frontCv, backCv) {
    ctx.drawImage(R.mock, 0, 0, MW, MH);
    drawInSlot(ctx, frontCv, SLOT_FRONT);
    drawInSlot(ctx, backCv, SLOT_BACK);
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  function renderFront(d, scale) {
    const c = makeCanvas(Math.round(W * scale), Math.round(H * scale));
    const x = c.getContext('2d');
    x.scale(scale, scale);
    drawFront(x, d);
    return c;
  }
  function renderBack(qrUrl, scale) {
    const c = makeCanvas(Math.round(W * scale), Math.round(H * scale));
    const x = c.getContext('2d');
    x.scale(scale, scale);
    drawBack(x, qrUrl);
    return c;
  }
  function renderMockup(frontCv, backCv, size) {
    const c = makeCanvas(size || 1254, size || 1254);
    drawMockup(c.getContext('2d'), c.width, c.height, frontCv, backCv);
    return c;
  }

  return {
    W, H, FRAME_TOP, FRAME_BOTTOM, FRAME_H,
    ready, loadImg, idNumber, composeTransform,
    drawFront, drawBack, drawMockup, renderFront, renderBack, renderMockup,
  };
})();
