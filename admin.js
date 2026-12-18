/* Dashboard admin ID Card Byzan */
(() => {
  'use strict';

  const CFG = window.BYZAN_CFG;
  const KEY_LS = 'byzan_admin_key';
  const LS_KEY = 'byzan_idcard_v1';   // sama dengan pembuat kartu (index.html)
  const $ = (s) => document.querySelector(s);

  let adminKey = '';
  let items = [];
  const photoCache = new Map();       // slug -> Promise<foto>

  const el = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    Object.assign(e, props || {});
    kids.forEach((k) => e.append(k));
    return e;
  };
  const profileUrl = (slug) => new URL('profile.html?u=' + slug, location.href).href;

  async function rpc(fn, body) {
    return fetch(CFG.SUPABASE_URL + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: CFG.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + CFG.SUPABASE_ANON_KEY },
      body: JSON.stringify(body),
    });
  }

  // ------------------------------------------------------------ foto + kartu
  function photoFor(it) {
    if (!photoCache.has(it.slug + '|' + it.updated_at)) {
      photoCache.set(it.slug + '|' + it.updated_at, (async () => {
        try {
          if (it.cutout_url && it.photo_meta) {
            const img = await CardLib.loadImg(it.cutout_url, true);
            const m = it.photo_meta;
            return Object.assign({ img }, CardLib.composeTransform(m.base, m.zoom, m.dx, m.dy));
          }
          if (it.photo_url) {
            const img = await CardLib.loadImg(it.photo_url, true);
            return { img, s: 1, tx: 0, ty: CardLib.FRAME_TOP };
          }
        } catch (e) { console.warn('foto gagal dimuat', it.slug, e); }
        return null;
      })());
    }
    return photoCache.get(it.slug + '|' + it.updated_at);
  }
  const frontData = (it, photo) => ({ nickname: it.nickname, role: it.role, birth: it.birth_date, photo });

  // ----------------------------------------------------------------- grid
  let io = null;
  function renderGrid() {
    const q = $('#q').value.trim().toLowerCase();
    const list = items.filter((it) => !q || [it.nickname, it.full_name, it.role, CardLib.idNumber(it.birth_date)].join(' ').toLowerCase().includes(q));
    $('#count').textContent = items.length + ' kartu tersimpan';
    $('#empty').hidden = list.length > 0;

    const grid = $('#grid');
    grid.replaceChildren();
    if (io) io.disconnect();
    io = new IntersectionObserver((entries) => {
      entries.forEach(async (en) => {
        if (!en.isIntersecting) return;
        io.unobserve(en.target);
        const cv = en.target, it = list[Number(cv.dataset.i)];
        try {
          await CardLib.ready();
          const photo = await photoFor(it);
          const ctx = cv.getContext('2d');
          ctx.scale(0.5, 0.5);
          CardLib.drawFront(ctx, frontData(it, photo));
        } catch (e) { console.error(e); }
      });
    }, { rootMargin: '300px' });

    list.forEach((it, i) => {
      const cv = el('canvas', { width: 300, height: 525 });
      cv.dataset.i = i;
      const thumb = el('button', { type: 'button', className: 'thumbBtn', ariaLabel: 'Lihat ' + it.nickname }, cv);
      thumb.addEventListener('click', () => openDetail(it));
      const see = el('button', { type: 'button', className: 'btn ghost', textContent: 'Lihat' });
      const edit = el('button', { type: 'button', className: 'btn', textContent: 'Edit' });
      see.addEventListener('click', () => openDetail(it));
      edit.addEventListener('click', () => editItem(it));
      grid.append(el('article', { className: 'tile' },
        thumb,
        el('div', { className: 'tmeta' }, el('b', { textContent: it.nickname }), el('span', { textContent: it.role })),
        el('div', { className: 'tbtns' }, see, edit)));
      io.observe(cv);
    });
  }

  // -------------------------------------------------------------- detail
  const X_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const fmtDate = (d) => (d ? d.split('-').reverse().join('/') : '-');
  const fmtTime = (t) => new Date(t).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) + ' WIB';

  function closeDetail() { $('#modal').hidden = true; $('#sheet').replaceChildren(); document.body.style.overflow = ''; }

  async function openDetail(it) {
    const sheet = $('#sheet');
    sheet.replaceChildren();
    $('#modal').hidden = false;
    document.body.style.overflow = 'hidden';

    const x = el('button', { type: 'button', className: 'x', ariaLabel: 'Tutup' });
    x.innerHTML = X_SVG;
    x.addEventListener('click', closeDetail);

    const url = profileUrl(it.slug);
    const cF = el('canvas', { width: 420, height: 735 }), cB = el('canvas', { width: 420, height: 735 });
    const mockWrap = el('div', { className: 'mockWrap' });

    const kv = el('dl', { className: 'kv' });
    const row = (k, v) => kv.append(el('dt', { textContent: k }), el('dd', { textContent: v || '-' }));
    row('Nama lengkap', it.full_name);
    row('Nama panggilan', it.nickname);
    row('Jabatan', it.role);
    row('Tanggal lahir', fmtDate(it.birth_date));
    row('Nomor ID', CardLib.idNumber(it.birth_date));
    row('Email', it.email);
    row('WhatsApp', it.whatsapp);
    row('Instagram', it.instagram);
    row('Dibuat', fmtTime(it.created_at));
    row('Terakhir diubah', fmtTime(it.updated_at));

    const linkBox = el('div', { className: 'linkbox', textContent: url });
    const copy = el('button', { type: 'button', className: 'btn ghost', textContent: 'Salin link' });
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(url); copy.textContent = 'Tersalin'; } catch (e) { prompt('Salin link ini:', url); }
      setTimeout(() => { copy.textContent = 'Salin link'; }, 1500);
    });
    const open = el('a', { className: 'btn ghost', href: url, target: '_blank', rel: 'noopener', textContent: 'Buka halaman profil', style: 'text-decoration:none;text-align:center' });

    const bEdit = el('button', { type: 'button', className: 'btn orange', textContent: 'Edit' });
    const bF = el('button', { type: 'button', className: 'btn', textContent: 'Unduh depan (JPG)' });
    const bB = el('button', { type: 'button', className: 'btn', textContent: 'Unduh belakang (JPG)' });
    const bM = el('button', { type: 'button', className: 'btn', textContent: 'Unduh mockup (JPG)' });
    const bD = el('button', { type: 'button', className: 'btn danger', textContent: 'Hapus' });

    sheet.append(
      x,
      el('h2', { textContent: it.nickname }),
      el('div', { className: 'cards2' }, cF, cB),
      kv,
      el('label', { textContent: 'Link profil (isi QR di kartu belakang)' }),
      linkBox,
      el('div', { className: 'btns' }, copy, open),
      el('div', { className: 'btns' }, bEdit, bF, bB, bM),
      mockWrap,
      el('div', { className: 'btns' }, bD),
    );

    await CardLib.ready();
    const photo = await photoFor(it);
    const front = CardLib.renderFront(frontData(it, photo), 0.7);
    const back = CardLib.renderBack(url, 0.7);
    cF.getContext('2d').drawImage(front, 0, 0, cF.width, cF.height);
    cB.getContext('2d').drawImage(back, 0, 0, cB.width, cB.height);
    const mock = CardLib.renderMockup(front, back, 1254);
    mockWrap.append(mock);

    const base = 'ID-Card-Byzan-' + (it.slug || 'kartu');
    const saveCanvas = (cv, name) => cv.toBlob((b) => {
      const a = el('a', { href: URL.createObjectURL(b), download: name });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, 'image/jpeg', 0.95);

    bF.addEventListener('click', () => saveCanvas(CardLib.renderFront(frontData(it, photo), 2), base + '-depan.jpg'));
    bB.addEventListener('click', () => saveCanvas(CardLib.renderBack(url, 2), base + '-belakang.jpg'));
    bM.addEventListener('click', () => saveCanvas(mock, base + '-mockup.jpg'));
    bEdit.addEventListener('click', () => editItem(it));
    bD.addEventListener('click', async () => {
      if (!confirm('Hapus kartu "' + it.nickname + '" dari database? Link QR-nya juga akan mati dan ini tidak bisa dibatalkan.')) return;
      bD.disabled = true;
      const res = await rpc('idcard_admin_delete', { p_key: adminKey, p_slug: it.slug });
      if (!res.ok) { alert('Gagal menghapus. Coba lagi.'); bD.disabled = false; return; }
      closeDetail();
      await load();
    });
  }

  // ---------------------------------------------------------------- edit
  function editItem(it) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        form: { nickname: it.nickname, fullName: it.full_name, role: it.role, birth: it.birth_date || '', email: it.email || '', wa: it.whatsapp || '', ig: it.instagram || '' },
        saved: { slug: it.slug, token: it.edit_token, photoUrl: it.photo_url, cutoutUrl: it.cutout_url, photoMeta: it.photo_meta },
      }));
    } catch (e) { alert('Browser memblokir penyimpanan lokal, edit tidak bisa dibuka.'); return; }
    location.href = 'index.html?edit=' + encodeURIComponent(it.slug);
  }

  // ---------------------------------------------------------- login + data
  function showLogin(msg, kind) {
    $('#board').hidden = true;
    $('#login').hidden = false;
    $('#btnLogout').hidden = true;
    const m = $('#loginMsg');
    m.textContent = msg || '';
    m.className = 'status' + (kind ? ' ' + kind : '');
  }

  async function load() {
    $('#count').textContent = 'Memuat...';
    let res;
    try { res = await rpc('idcard_admin_list', { p_key: adminKey }); }
    catch (e) { $('#count').textContent = 'Tidak ada koneksi'; return; }
    if (!res.ok) {
      let msg = '';
      try { msg = (await res.json()).message || ''; } catch (e) { /* abaikan */ }
      if (/unauthorized/.test(msg)) {
        try { localStorage.removeItem(KEY_LS); } catch (e) { /* abaikan */ }
        adminKey = '';
        showLogin('Kunci admin salah.', 'err');
      } else {
        $('#count').textContent = 'Gagal memuat data';
      }
      return;
    }
    items = await res.json();
    $('#login').hidden = true;
    $('#board').hidden = false;
    $('#btnLogout').hidden = false;
    renderGrid();
  }

  async function tryLogin() {
    const k = $('#fKey').value.trim();
    if (!k) return;
    adminKey = k;
    $('#btnLogin').disabled = true;
    $('#loginMsg').textContent = 'Memeriksa...';
    await load();
    $('#btnLogin').disabled = false;
    if (adminKey) {
      try { localStorage.setItem(KEY_LS, adminKey); } catch (e) { /* abaikan */ }
      $('#fKey').value = '';
    }
  }

  function init() {
    $('#btnLogin').addEventListener('click', tryLogin);
    $('#fKey').addEventListener('keydown', (e) => { if (e.key === 'Enter') tryLogin(); });
    $('#btnRefresh').addEventListener('click', load);
    $('#q').addEventListener('input', renderGrid);
    $('#btnLogout').addEventListener('click', () => {
      try { localStorage.removeItem(KEY_LS); } catch (e) { /* abaikan */ }
      adminKey = ''; items = [];
      showLogin('Sudah keluar.');
    });
    $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeDetail(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDetail(); });

    try { adminKey = localStorage.getItem(KEY_LS) || ''; } catch (e) { adminKey = ''; }
    if (adminKey) load(); else showLogin();
    window.__admin = { items: () => items, setItems: (a) => { items = a; $('#login').hidden = true; $('#board').hidden = false; renderGrid(); }, openDetail };
  }
  init();
})();
