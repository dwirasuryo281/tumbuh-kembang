/* =====================================================================
   App.html  -  Logika antarmuka: beranda, grafik, riwayat, profil,
   form catat, validasi, cache lokal & antrean offline
   ===================================================================== */
(function () {
  'use strict';
  var BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var BLN_FULL = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var TEMPAT = ['Rumah', 'Posyandu', 'Dokter'];
  var S = { children: [], ms: [], pumps: [], active: null, view: 'home', ind: 'wfa', refSel: null,
    filter: { preset: 'all', from: '', to: '' }, syncing: false, chart: null, lastSync: null, loaded: false };

  /* ---------- util ---------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var LS = {
    get: function (k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n, dec) { if (n == null || isNaN(n)) return '-'; return Number(n).toLocaleString('id-ID', { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  function fmtZ(z) { return (z > 0 ? '+' : '') + fmt(z, 2); }
  function fmtP(p) { return p < 0.1 ? '<0,1' : p > 99.9 ? '>99,9' : fmt(p, p < 1 || p > 99 ? 1 : 0); }
  function fmtDate(s, long) { if (!s) return '-'; var p = s.split('-'); return (+p[2]) + ' ' + (long ? BLN_FULL : BLN)[+p[1] - 1] + ' ' + p[0]; }
  function ageStr(a) {
    if (!a) return '-'; var o = [];
    if (a.y) o.push(a.y + ' th'); if (a.m || a.y) o.push(a.m + ' bln'); o.push(a.d + ' hr');
    return o.join(' ');
  }
  function parseNum(v) {
    v = String(v == null ? '' : v).trim().replace(/\s/g, ''); if (!v) return null;
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(v)) v = v.replace(/\./g, ''); // 7.450 -> 7450
    v = v.replace(',', '.'); var n = Number(v); return isNaN(n) ? NaN : n;
  }
  function numStr(n) { return n == null ? '' : String(n).replace('.', ','); }
  function uid() { return 'M' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function child() { return S.children.filter(function (c) { return c.id === S.active; })[0] || S.children[0] || null; }
  function msOf(id) {
    return S.ms.filter(function (m) { return m.anak === id; }).sort(function (a, b) { return a.tgl < b.tgl ? -1 : a.tgl > b.tgl ? 1 : (a.ts || 0) - (b.ts || 0); });
  }
  function lenLabel(c, date) { return Growth.days(c.lahir, date || Growth.today()) < 731 ? 'PB' : 'TB'; }

  /* ---------- toast & dialog ---------- */
  var toastT;
  function toast(msg, kind) {
    var t = $('#toast'); t.className = 'toast on ' + (kind || ''); t.textContent = msg;
    clearTimeout(toastT); toastT = setTimeout(function () { t.className = 'toast ' + (kind || ''); }, 2600);
  }
  function confirmBox(title, text, okLabel, danger) {
    return new Promise(function (res) {
      var d = $('#dialog'); d.querySelector('.dialog-card').innerHTML =
        '<h4>' + esc(title) + '</h4><p>' + esc(text) + '</p><div class="acts"><button class="btn" data-a="0">Batal</button>' +
        '<button class="btn ' + (danger ? 'danger' : 'pri') + '" data-a="1">' + esc(okLabel || 'Ya') + '</button></div>';
      d.classList.add('on');
      d.onclick = function (e) { var a = e.target.getAttribute('data-a'); if (a === null && e.target !== d) return; d.classList.remove('on'); res(a === '1'); };
    });
  }

  /* ---------- koneksi ke Apps Script (versi PWA) ---------- */
  function apiCfg() { return LS.get('tk_api', null); }
  function call(fn, arg) {
    var cfg = apiCfg();
    if (!cfg || !cfg.url || !cfg.key) return Promise.reject(new Error('BELUM_TERHUBUNG'));
    return fetch(cfg.url, {
      method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ fn: fn, arg: arg === undefined ? null : arg, key: cfg.key })
    }).catch(function () { throw new Error('NetworkError: tidak ada koneksi'); })
      .then(function (r) {
        if (!r.ok) throw new Error('NetworkError: HTTP ' + r.status);
        return r.text();
      })
      .then(function (t) {
        var j; try { j = JSON.parse(t); } catch (e) { throw new Error('URL_BUKAN_API'); }
        if (!j.ok) {
          if (j.error === 'KUNCI_SALAH') showConnect('Kunci salah atau sudah diganti. Masukkan kunci yang baru.');
          throw new Error(j.error);
        }
        return j.data;
      });
  }
  function isNet(e) { return !navigator.onLine || /network|HTTP \d|connection|timeout|failed to fetch|tidak ada koneksi|KUNCI_SALAH|BELUM_TERHUBUNG|URL_BUKAN_API/i.test(String(e && e.message || e)); }

  function showConnect(msg) {
    var cfg = apiCfg() || {}, el = $('#connect');
    el.innerHTML = '<div class="connect-card"><div class="logo big"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 19c4 0 6-3 8-7s4-7 10-8"/><circle cx="21" cy="4" r="1.2" fill="#fff"/></svg></div>' +
      '<h2>Hubungkan ke spreadsheet</h2><p>Cukup sekali. Isi URL aplikasi web Apps Script (berakhiran <b>/exec</b>) dan kunci dari fungsi <b>buatKunci</b>.</p>' +
      (msg ? '<div class="errbox">' + esc(msg) + '</div>' : '') +
      '<div class="field"><label>URL Apps Script</label><input class="input" id="cUrl" placeholder="https://script.google.com/macros/s/…/exec" value="' + esc(cfg.url || '') + '" autocomplete="off" autocapitalize="off" spellcheck="false"></div>' +
      '<div class="field"><label>Kunci</label><input class="input" id="cKey" placeholder="16 karakter" value="' + esc(cfg.key || '') + '" autocomplete="off" autocapitalize="off" spellcheck="false"></div>' +
      '<button class="btn pri block" id="cGo">Hubungkan</button>' + (apiCfg() && S.loaded ? '<button class="btn block" style="margin-top:8px" id="cCancel">Batal</button>' : '') + '</div>';
    el.classList.add('on');
    if ($('#cCancel')) $('#cCancel').onclick = function () { el.classList.remove('on'); };
    $('#cGo').onclick = async function () {
      var url = $('#cUrl').value.trim(), key = $('#cKey').value.trim(), b = this;
      if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) return showConnect('URL harus diawali https://script.google.com/ dan berakhiran /exec');
      if (!key) return showConnect('Kunci wajib diisi.');
      var old = apiCfg(); LS.set('tk_api', { url: url, key: key });
      b.disabled = true; b.textContent = 'Menghubungkan…';
      try {
        await call('apiGetAll');
        el.classList.remove('on'); toast('Terhubung ✓', 'ok'); await load(true); flush();
      } catch (e) {
        var m = String(e.message || e);
        if (m !== 'KUNCI_SALAH') { if (old) LS.set('tk_api', old); }
        showConnect(m === 'KUNCI_SALAH' ? 'Kunci salah. Cek lagi hasil buatKunci di Execution log.'
          : m === 'URL_BUKAN_API' ? 'URL bisa dibuka tapi bukan API. Pastikan deployment diset "Siapa saja (Anyone)" dan kodenya versi terbaru.'
          : 'Gagal terhubung. Cek internet dan URL-nya.');
      }
    };
  }

  /* ---------- antrean offline ---------- */
  function Q() { return LS.get('tk_q', []); }
  function setQ(q) { LS.set('tk_q', q); badge(); }
  // kind: 'ms' (pengukuran) atau 'pumps' (pompa ASI)
  function enqueue(op, data, kind) {
    kind = kind || 'ms'; var q = Q(), same = function (x) { return (x.kind || 'ms') === kind; };
    if (op === 'update') { // edit data yang belum terkirim -> gabung ke antrean "add"
      var a = q.filter(function (x) { return same(x) && x.op === 'add' && x.data.clientId === data.id; })[0];
      if (a) { Object.assign(a.data, data, { clientId: a.data.clientId }); delete a.data.id; setQ(q); return; }
    }
    if (op === 'delete') { // data yang belum pernah terkirim cukup dibuang dari antrean
      var hadAdd = q.some(function (x) { return same(x) && x.op === 'add' && x.data.clientId === data.id; });
      q = q.filter(function (x) { return !(same(x) && ((x.op === 'add' && x.data.clientId === data.id) || (x.op === 'update' && x.data.id === data.id))); });
      if (hadAdd) { setQ(q); return; }
    }
    q.push({ op: op, kind: kind, data: data, at: Date.now() }); setQ(q);
  }
  function pendingIds() {
    var o = {}; Q().forEach(function (x) { o[x.data.clientId || x.data.id] = 1; }); return o;
  }
  function applyQueue() {
    Q().forEach(function (x) {
      var d = x.data, k = x.kind || 'ms';
      if (x.op === 'add') { if (!S[k].some(function (m) { return m.id === d.clientId; })) S[k].push(Object.assign({}, d, { id: d.clientId })); }
      if (x.op === 'update') S[k] = S[k].map(function (m) { return m.id === d.id ? Object.assign({}, m, d) : m; });
      if (x.op === 'delete') S[k] = S[k].filter(function (m) { return m.id !== d.id; });
    });
  }
  var flushing = null;
  function flush() {
    if (flushing) return flushing;
    flushing = (async function () {
      var res = { sent: 0, errors: [], offline: false };
      setBusy(true);
      while (Q().length) {
        if (!navigator.onLine) { res.offline = true; break; }
        var item = Q()[0], fn = (item.kind === 'pumps'
          ? { add: 'apiAddPump', update: 'apiUpdatePump', delete: 'apiDeletePump' }
          : { add: 'apiAddMeasurement', update: 'apiUpdateMeasurement', delete: 'apiDeleteMeasurement' })[item.op];
        try {
          await call(fn, item.op === 'delete' ? item.data.id : item.data);
          var q = Q(); q.shift(); setQ(q); res.sent++;
        } catch (e) {
          if (isNet(e)) { res.offline = true; break; }
          var q2 = Q(); q2.shift(); setQ(q2); res.errors.push(String(e.message || e));
        }
      }
      setBusy(false);
      if (res.sent || res.errors.length) await load(true);
      return res;
    })().finally(function () { flushing = null; });
    return flushing;
  }

  /* ---------- muat data ---------- */
  async function load(silent) {
    setBusy(true);
    try {
      var d = await call('apiGetAll');
      S.children = d.children; S.ms = d.measurements.map(function (m) { m.synced = true; return m; });
      S.pumps = (d.pumps || []).map(function (m) { m.synced = true; return m; });
      applyQueue(); S.lastSync = new Date().toISOString(); S.loaded = true;
      LS.set('tk_cache', { children: S.children, ms: d.measurements, pumps: d.pumps || [], at: S.lastSync });
      if (!child() && S.children[0]) S.active = S.children[0].id;
      renderAll();
    } catch (e) {
      if (!silent) toast(isNet(e) ? 'Offline: menampilkan data tersimpan di HP' : 'Gagal memuat: ' + (e.message || e), 'err');
    } finally { setBusy(false); }
  }

  function setBusy(b) { S.syncing = b; badge(); }
  function badge() {
    var el = $('#syncBadge'); if (!el) return;
    var n = Q().length, on = navigator.onLine;
    el.className = 'sync' + (S.syncing ? ' busy' : !on ? ' off' : '');
    el.innerHTML = '<span class="dot"></span>' + (S.syncing ? 'Sinkron…' : !on ? 'Offline' + (n ? ' · ' + n + ' antre' : '') : n ? n + ' belum terkirim' : 'Tersimpan');
  }

  /* ---------- navigasi ---------- */
  function go(v) {
    S.view = v;
    $$('.view').forEach(function (x) { x.classList.toggle('active', x.id === 'view-' + v); });
    $$('.tabbar button').forEach(function (b) { b.classList.toggle('active', b.dataset.view === v); });
    $('#fab').innerHTML = '<span>＋</span> ' + (v === 'pump' ? 'Catat ASI' : 'Catat');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    renderView();
  }
  function renderAll() { renderChips(); renderView(); badge(); }
  function renderView() {
    ({ home: renderHome, chart: renderChart, pump: renderPump, history: renderHistory, profile: renderProfile })[S.view]();
  }

  function renderChips() {
    var c = child(), h = S.children.map(function (k) {
      return '<button class="chip' + (c && k.id === c.id ? ' on' : '') + '" data-child="' + esc(k.id) + '">' + (k.jk === 'P' ? '♀ ' : '♂ ') + esc(k.nama.split(' ')[0]) + '</button>';
    }).join('');
    $('#childChips').innerHTML = h + '<button class="chip add" data-addchild>＋ Anak</button>';
  }

  /* ---------- penilaian per anak ---------- */
  function analysed(c) {
    return msOf(c.id).map(function (m) { return { m: m, a: Growth.assess(c, m) }; });
  }
  function latestInd(rows, key) {
    for (var i = rows.length - 1; i >= 0; i--) if (rows[i].a.ind[key]) return { ind: rows[i].a.ind[key], m: rows[i].m, a: rows[i].a };
    return null;
  }
  function lastVal(list, k, before) { // nilai terakhir field k (sebelum item "before" bila diberikan)
    var end = before ? list.indexOf(before) : list.length;
    for (var i = end - 1; i >= 0; i--) if (list[i][k] != null) return list[i];
    return null;
  }

  /* ---------- BERANDA ---------- */
  function renderHome() {
    var el = $('#view-home'), c = child();
    if (!S.loaded && !S.children.length) { el.innerHTML = '<div class="sk" style="height:170px"></div><div class="sk" style="height:120px;margin-top:12px"></div><div class="sk" style="height:90px;margin-top:12px"></div>'; return; }
    if (!c) {
      el.innerHTML = '<div class="empty"><div class="art">☺</div><h3>Tambahkan profil anak</h3><p>Mulai dengan nama, jenis kelamin, dan tanggal lahir. Setelah itu setiap timbangan tinggal dicatat dalam hitungan detik.</p><button class="btn pri" data-addchild>Tambah profil anak</button></div>';
      return;
    }
    var today = Growth.today(), age = Growth.ageInfo(c, today), list = msOf(c.id), rows = analysed(c);
    var h = '<div class="card hero"><div class="name">' + esc(c.nama) + '</div><div class="age">' + (c.jk === 'P' ? 'Perempuan' : 'Laki-laki') + ' · ' + ageStr(age.ymd) + '</div>' +
      (age.corrDays !== null ? '<span class="corr">' + (age.corrYmd ? 'Usia koreksi ' + ageStr(age.corrYmd) : 'Belum cukup bulan (usia koreksi ' + age.corrDays + ' hr)') + ' · lahir ' + fmt(c.gestasi, 0) + ' mgg</span>' : '');
    if (!list.length) {
      el.innerHTML = h + '</div><div class="empty"><div class="art">⚖</div><h3>Belum ada pengukuran</h3><p>Catat timbangan pertama ' + esc(c.nama.split(' ')[0]) + ', grafik dan status gizinya langsung muncul.</p><button class="btn pri" data-new>＋ Catat pengukuran pertama</button></div>' + disclaimer();
      return;
    }
    var last = list[list.length - 1];
    function metric(k, label, unit, dec) {
      var cur = lastVal(list, k); if (!cur) return '<div class="metric"><div class="k">' + label + '</div><div class="v" style="color:var(--faint)">-</div></div>';
      var prev = lastVal(list, k, cur), dl = '';
      if (prev) { var df = cur[k] - prev[k]; dl = '<div class="dl ' + (df > 0.0001 ? 'up' : df < -0.0001 ? 'down' : 'flat') + '">' + (df > 0 ? '+' : '') + fmt(df, dec) + ' ' + unit + '</div>'; }
      return '<div class="metric"><div class="k">' + label + '</div><div class="v">' + fmt(cur[k], dec) + ' <small>' + unit + '</small></div>' + dl + '</div>';
    }
    var la = Growth.ageInfo(c, last.tgl);
    h += '<div class="metrics">' + metric('bb', 'Berat', 'kg', 2) + metric('tb', lenLabel(c, last.tgl) === 'PB' ? 'Panjang' : 'Tinggi', 'cm', 1) + metric('lk', 'Lingkar kepala', 'cm', 1) + '</div>' +
      '<div class="meta">Terakhir diukur ' + fmtDate(last.tgl) + ' · usia ' + ageStr(la.ymd) + (last.tempat ? ' · ' + esc(last.tempat) : '') + '</div></div>';

    // status gizi
    var ref = (rows[rows.length - 1].a.ref) || 'WHO';
    var keys = ref === 'WHO'
      ? [['wfl', last && Growth.days(c.lahir, last.tgl) < 731 ? 'BB/PB' : 'BB/TB'], ['wfa', 'BB/U'], ['lfa', lenLabel(c, last.tgl) + '/U'], ['hcfa', 'LK/U'], ['bfa', 'IMT/U']]
      : [['bfa', 'IMT/U'], ['wfl', '% BB ideal'], ['lfa', 'TB/U'], ['wfa', 'BB/U']];
    h += '<h2 class="sec">Status terkini <span style="text-transform:none;letter-spacing:0;font-weight:600">· acuan ' + (ref === 'WHO' ? 'WHO 2006' : 'CDC 2000') + '</span></h2><div class="status-grid">';
    var concern = [];
    keys.forEach(function (k, i) {
      var li = latestInd(rows, k[0]);
      if (!li) { h += '<div class="st tone-none"' + (i === 0 ? ' style="grid-column:1/-1"' : '') + '><div class="k">' + k[1] + '</div><div class="l">Belum ada data</div><div class="z">' + (k[0] === 'wfl' || k[0] === 'bfa' ? 'Butuh BB dan ' + lenLabel(c) + ' di hari yang sama' : 'Isi saat mencatat') + '</div></div>'; return; }
      var I = li.ind; if (I.tone === 'alert' || I.tone === 'bad') concern.push(k[1] + ': ' + I.label);
      var zt = I.pctIdeal != null ? fmt(I.pctIdeal, 0) + '% dari BB ideal ' + fmt(I.bbi, 1) + ' kg' : 'z ' + fmtZ(I.z) + ' · P' + fmtP(I.p);
      h += '<div class="st tone-' + I.tone + '"' + (i === 0 ? ' style="grid-column:1/-1"' : '') + '><div class="k">' + k[1] + (li.m !== last ? ' · ' + fmtDate(li.m.tgl) : '') + '</div><div class="l">' + esc(I.label) + '</div><div class="z">' + zt + '</div></div>';
    });
    h += '</div>';

    // kenaikan BB & persilangan garis
    var idxBB = -1; for (var i = list.length - 1; i >= 0; i--) if (list[i].bb) { idxBB = i; break; }
    var alerts = '';
    if (idxBB >= 0) {
      var g = Growth.weightGain(c, list, idxBB), x = Growth.crossing(c, list, idxBB);
      if (g) {
        alerts += '<div class="alert ' + (g.low ? 'tone-alert' : 'tone-ok') + '"><span class="ic">' + (g.low ? '⚠' : '✓') + '</span><div><b>' + (g.low ? 'Kenaikan BB kurang' : 'Kenaikan BB sesuai') + '</b>' +
          'Naik ' + fmt(g.gram, 0) + ' g dalam ' + g.gap + ' hari (setara ' + fmt(g.gram30, 0) + ' g/bulan). Standar WHO interval ' + g.interval + ': median ' + fmt(g.p50, 0) + ' g, batas bawah (P5) ' + fmt(g.p5, 0) + ' g.' +
          (g.low ? ' Ini bisa jadi tanda <i>weight faltering</i>.' : '') + '</div></div>';
      }
      if (x && x.flag) {
        alerts += '<div class="alert tone-' + (x.flag === 'strong' ? 'bad' : 'alert') + '"><span class="ic">↘</span><div><b>Grafik BB/U turun memotong garis</b>z-score turun ' + fmt(x.drop, 2) + ' dalam ' + x.gap + ' hari (sejak ' + fmtDate(x.from.tgl) + ')' +
          (x.lines.length ? ', melewati garis ' + x.lines.map(function (l) { return (l > 0 ? '+' : '') + l + ' SD'; }).join(', ') : '') + '.</div></div>';
      }
      if (g && g.low || x && x.flag) concern.push('pola kenaikan berat badan');
    }
    if (concern.length) alerts += '<div class="alert tone-info"><span class="ic">ℹ</span><div><b>Saran</b>Ada hasil di luar batas normal (' + esc(concern.join('; ')) + '). Ukur ulang dengan teliti, lalu konsultasikan ke dokter anak atau tenaga kesehatan.</div></div>';
    if (alerts) h += '<h2 class="sec">Pantauan</h2>' + alerts;

    // pengingat
    var nd = Growth.nextDue(c, last.tgl), tone = nd.inDays < 0 ? 'tone-alert' : nd.inDays <= 3 ? 'tone-warn' : 'tone-ok';
    h += '<h2 class="sec">Jadwal ukur berikutnya</h2><div class="card reminder"><div><div class="big">' + fmtDate(nd.date, true) + '</div><div class="meta" style="margin-top:4px">Anjuran ' + nd.rule + '</div></div>' +
      '<span class="pill ' + tone + '">' + (nd.inDays < 0 ? 'Lewat ' + (-nd.inDays) + ' hari' : nd.inDays === 0 ? 'Hari ini' : nd.inDays + ' hari lagi') + '</span></div>';
    el.innerHTML = h + disclaimer();
  }
  function disclaimer() {
    return '<div class="disclaimer"><b>Catatan:</b> aplikasi ini alat bantu pencatatan, bukan pengganti pemeriksaan dokter anak. Bila status keluar dari batas normal atau kamu ragu, konsultasikan ke dokter anak.</div>';
  }

  /* ---------- GRAFIK ---------- */
  var IND = { wfa: 'BB/U', lfa: 'PB/U', wfl: 'BB/PB', bfa: 'IMT/U', hcfa: 'LK/U' };
  function renderChart() {
    var el = $('#view-chart'), c = child();
    if (S.chart) { S.chart.destroy(); S.chart = null; }
    if (!c) { el.innerHTML = '<div class="empty"><div class="art">∿</div><h3>Belum ada profil</h3><p>Tambahkan profil anak dulu.</p><button class="btn pri" data-addchild>Tambah profil</button></div>'; return; }
    var nowAge = Growth.ageInfo(c, Growth.today()), older = nowAge.useDays > Growth.WHO_MAX_DAY;
    var ref = S.refSel || (older ? 'CDC' : 'WHO');
    var avail = ref === 'WHO' ? ['wfa', 'lfa', 'wfl', 'bfa', 'hcfa'] : ['wfa', 'lfa', 'bfa'];
    if (avail.indexOf(S.ind) < 0) S.ind = avail[0];
    var lab = function (k) { return k === 'lfa' ? (ref === 'CDC' ? 'TB/U' : 'PB-TB/U') : k === 'wfl' ? 'BB/PB-TB' : IND[k]; };
    var h = (older ? '<div class="seg" style="margin-bottom:10px"><button data-ref="WHO" class="' + (ref === 'WHO' ? 'on' : '') + '">0-5 th (WHO)</button><button data-ref="CDC" class="' + (ref === 'CDC' ? 'on' : '') + '">&gt; 5 th (CDC)</button></div>' : '') +
      '<div class="ind-tabs">' + avail.map(function (k) { return '<button data-ind="' + k + '" class="' + (k === S.ind ? 'on' : '') + '">' + lab(k) + '</button>'; }).join('') + '</div>';
    if (!window.Chart) { el.innerHTML = h + '<div class="card"><b>Grafik belum bisa dimuat.</b><p class="meta">Library grafik butuh internet saat aplikasi dibuka. Data tetap aman, coba buka ulang saat sinyal bagus.</p></div>'; return; }
    h += '<div class="card" style="padding:12px 10px 10px"><div class="chart-box"><canvas id="cv"></canvas></div><div class="chart-tools"><span>Cubit untuk zoom · geser dengan jari · tap titik</span><button class="link" id="zreset">Reset</button></div></div>';
    h += '<div class="legend" id="legend"></div><p class="src" style="margin-top:12px">' + (ref === 'WHO'
      ? 'Kurva WHO Child Growth Standards 2006 (0-5 tahun), garis z-score. PB dipakai sampai 24 bulan, setelahnya TB.'
      : 'Kurva CDC 2000 (2-20 tahun), garis persentil. IDAI memakai CDC untuk anak di atas 5 tahun.') + (nowAge.corrDays !== null ? ' Titik diplot memakai usia koreksi.' : '') + '</p>';
    el.innerHTML = h;
    drawChart(c, ref);
  }

  function drawChart(c, ref) {
    var ind = S.ind, rows = analysed(c), wflTab = 'wfl';
    if (ind === 'wfl') { var lastAge = rows.length ? rows[rows.length - 1].a.age.useDays : Growth.ageInfo(c, Growth.today()).useDays; wflTab = lastAge < 731 ? 'wfl' : 'wfh'; }
    var curves = Growth.curves(ind, c.jk, ref, { wfl: wflTab });
    var colors = ref === 'WHO' ? { '-3 SD': '#E35D5D', '-2 SD': '#F29A4A', '0 SD': '#2FA36B', '+2 SD': '#F29A4A', '+3 SD': '#E35D5D' }
      : { P3: '#E35D5D', P5: '#F29A4A', P15: '#C9C26A', P50: '#2FA36B', P85: '#C9C26A', P95: '#F29A4A', P97: '#E35D5D' };
    var dsets = curves.map(function (cv, i) {
      var band = ref === 'WHO' ? (cv.name === '-2 SD' ? 3 : false) : (cv.name === 'P5' ? 5 : false);
      return { label: cv.name, data: cv.pts, borderColor: colors[cv.name], borderWidth: cv.z === 0 || cv.name === 'P50' ? 2 : 1.4,
        borderDash: Math.abs(cv.z) >= 2.9 || cv.name === 'P3' || cv.name === 'P97' ? [5, 4] : [], pointRadius: 0, tension: .25,
        fill: band === false ? false : band, backgroundColor: 'rgba(47,163,107,.06)', order: 2 };
    });
    // titik anak
    var pts = [];
    rows.forEach(function (r) {
      var I = r.a.ind[ind]; if (!I || r.a.ref !== ref) return;
      if (ind === 'wfl' && I.by !== wflTab) return;
      var x = ind === 'wfl' ? r.m.tb : ref === 'WHO' ? r.a.age.useDays / Growth.MPD : r.a.age.useDays / Growth.MPD / 12;
      pts.push({ x: x, y: I.value, m: r.m, a: r.a, I: I });
    });
    dsets.push({ label: c.nama, data: pts, borderColor: '#4B55C9', backgroundColor: '#fff', borderWidth: 2.2, pointRadius: 5, pointHoverRadius: 8,
      pointBorderWidth: 2, pointBackgroundColor: pts.map(function (p) { return { ok: '#2FA36B', warn: '#E0B000', alert: '#F2793A', bad: '#E04444', info: '#6B7590' }[p.I.tone] || '#4B55C9'; }),
      pointBorderColor: '#4B55C9', showLine: true, tension: 0, order: 1 });
    var childIdx = dsets.length - 1;

    // jendela awal
    var xMinAll, xMaxAll, x0, x1;
    if (ind === 'wfl') { xMinAll = wflTab === 'wfl' ? 45 : 65; xMaxAll = wflTab === 'wfl' ? 110 : 120; }
    else if (ref === 'WHO') { xMinAll = 0; xMaxAll = 60; } else { xMinAll = 5; xMaxAll = 20; }
    if (pts.length) {
      var xs = pts.map(function (p) { return p.x; }), lo = Math.min.apply(null, xs), hi = Math.max.apply(null, xs);
      var pad = ind === 'wfl' ? 6 : ref === 'WHO' ? Math.max(2, (hi - lo) * .25) : 1;
      x0 = Math.max(xMinAll, ind === 'wfl' ? lo - pad : (ref === 'WHO' ? 0 : lo - pad)); x1 = Math.min(xMaxAll, hi + pad);
      if (ref === 'WHO' && ind !== 'wfl') x1 = Math.min(60, Math.max(x1, 6));
    } else {
      var na = Growth.ageInfo(c, Growth.today()).useDays / Growth.MPD;
      x0 = xMinAll; x1 = ind === 'wfl' ? xMinAll + 25 : ref === 'WHO' ? Math.min(60, Math.max(6, na + 3)) : Math.min(20, na / 12 + 2);
    }
    function yRange(a, b) {
      var ys = []; dsets.forEach(function (d) { d.data.forEach(function (p) { if (p.x >= a && p.x <= b) ys.push(p.y); }); });
      if (!ys.length) return {}; var mn = Math.min.apply(null, ys), mx = Math.max.apply(null, ys), pd = (mx - mn) * .06;
      var st = mx - mn > 12 ? 5 : mx - mn > 4 ? 1 : 0.5;
      return { min: Math.max(0, Math.floor((mn - pd) / st) * st), max: Math.ceil((mx + pd) / st) * st };
    }
    x0 = Math.floor(x0); x1 = Math.ceil(x1);
    var yr = yRange(x0, x1);
    var xTitle = ind === 'wfl' ? (wflTab === 'wfl' ? 'Panjang badan (cm)' : 'Tinggi badan (cm)') : ref === 'WHO' ? 'Usia (bulan)' : 'Usia (tahun)';
    var yTitle = { wfa: 'Berat badan (kg)', wfl: 'Berat badan (kg)', lfa: (ref === 'WHO' ? 'Panjang/tinggi' : 'Tinggi') + ' badan (cm)', bfa: 'IMT (kg/m²)', hcfa: 'Lingkar kepala (cm)' }[ind];
    if (window.ChartZoom) { try { Chart.register(window.ChartZoom); } catch (e) { } }
    Chart.defaults.font.family = "'Plus Jakarta Sans', system-ui, sans-serif";
    S.chart = new Chart($('#cv'), {
      type: 'line', data: { datasets: dsets },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 450 }, parsing: false,
        interaction: { mode: 'nearest', intersect: true },
        layout: { padding: { right: 6 } },
        scales: {
          x: { type: 'linear', min: x0, max: x1, title: { display: true, text: xTitle, color: '#6B7590', font: { size: 11, weight: '600' } },
            grid: { color: '#EEF1F6' }, ticks: { color: '#8A93AB', font: { size: 11 }, callback: function (v) { return fmt(v, v % 1 ? 1 : 0); } } },
          y: { min: yr.min, max: yr.max, title: { display: true, text: yTitle, color: '#6B7590', font: { size: 11, weight: '600' } },
            grid: { color: '#EEF1F6' }, ticks: { color: '#8A93AB', font: { size: 11 }, callback: function (v) { return fmt(v, v % 1 ? 1 : 0); } } }
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            filter: function (it) { return it.datasetIndex === childIdx; },
            backgroundColor: '#1E2640', padding: 12, cornerRadius: 12, titleFont: { weight: '700' }, bodySpacing: 4, displayColors: false,
            callbacks: {
              title: function (it) { var p = it[0] && it[0].raw; return p && p.m ? fmtDate(p.m.tgl, true) : ''; },
              label: function (it) {
                var p = it.raw; if (!p || !p.m) return '';
                var unit = ind === 'bfa' ? ' kg/m²' : ind === 'lfa' || ind === 'hcfa' ? ' cm' : ' kg';
                var out = ['Usia ' + ageStr(p.a.age.corrYmd || p.a.age.ymd) + (p.a.age.corrYmd ? ' (koreksi)' : ''),
                  IND[ind] + ': ' + fmt(p.y, ind === 'wfa' || ind === 'wfl' ? 2 : 1) + unit];
                if (ind === 'wfl') out.push((wflTab === 'wfl' ? 'PB ' : 'TB ') + fmt(p.m.tb, 1) + ' cm');
                if (p.I.z != null) out.push('z-score ' + fmtZ(p.I.z) + ' · P' + fmtP(p.I.p));
                out.push('Status: ' + p.I.label);
                return out;
              }
            }
          },
          zoom: {
            limits: { x: { min: xMinAll, max: xMaxAll, minRange: ind === 'wfl' ? 4 : ref === 'WHO' ? 2 : 1 }, y: { min: 0 } },
            pan: { enabled: true, mode: 'xy', threshold: 4 },
            zoom: { pinch: { enabled: true }, wheel: { enabled: true, speed: .08 }, mode: 'xy' }
          }
        }
      }
    });
    S.chart._init = { x0: x0, x1: x1, y: yr };
    $('#legend').innerHTML = curves.map(function (cv) { return '<span><i style="background:' + colors[cv.name] + '"></i>' + cv.name + '</span>'; }).join('') +
      '<span><i style="background:#4B55C9;height:8px;width:8px;border-radius:50%"></i>' + esc(c.nama.split(' ')[0]) + '</span>' +
      (pts.length ? '' : '<span style="width:100%">Belum ada titik untuk indikator ini.</span>');
  }
  function resetZoom() {
    var ch = S.chart; if (!ch) return; var i = ch._init;
    ch.options.scales.x.min = i.x0; ch.options.scales.x.max = i.x1; ch.options.scales.y.min = i.y.min; ch.options.scales.y.max = i.y.max;
    if (ch.resetZoom) ch.resetZoom('none'); ch.update();
  }

  /* ---------- RIWAYAT ---------- */
  function renderHistory() {
    var el = $('#view-history'), c = child();
    if (!c) { el.innerHTML = '<div class="empty"><div class="art">☰</div><h3>Belum ada profil</h3><p>Tambahkan profil anak dulu.</p><button class="btn pri" data-addchild>Tambah profil</button></div>'; return; }
    var f = S.filter, t = Growth.today(), from = '', to = '';
    if (f.preset === '1m') from = Growth.addDays(t, -31); else if (f.preset === '3m') from = Growth.addDays(t, -92); else if (f.preset === '6m') from = Growth.addDays(t, -183);
    else if (f.preset === 'range') { from = f.from; to = f.to; }
    var rows = analysed(c).filter(function (r) { return (!from || r.m.tgl >= from) && (!to || r.m.tgl <= to); }).reverse();
    var pend = pendingIds();
    var h = '<div class="filters">' + [['1m', '1 bulan'], ['3m', '3 bulan'], ['6m', '6 bulan'], ['all', 'Semua'], ['range', 'Rentang…']].map(function (p) {
      return '<button class="chip' + (f.preset === p[0] ? ' on' : '') + '" data-preset="' + p[0] + '">' + p[1] + '</button>';
    }).join('') + '</div>';
    if (f.preset === 'range') h += '<div class="range"><input class="input" type="date" id="fFrom" value="' + esc(f.from) + '" aria-label="Dari tanggal"><input class="input" type="date" id="fTo" value="' + esc(f.to) + '" aria-label="Sampai tanggal"></div>';
    if (!rows.length) {
      h += '<div class="empty"><div class="art">☰</div><h3>' + (msOf(c.id).length ? 'Tidak ada data di rentang ini' : 'Riwayat masih kosong') + '</h3><p>' + (msOf(c.id).length ? 'Coba pilih rentang lain.' : 'Setiap pengukuran yang dicatat akan muncul di sini.') + '</p>' + (msOf(c.id).length ? '' : '<button class="btn pri" data-new>＋ Catat pengukuran</button>') + '</div>';
      el.innerHTML = h; return;
    }
    h += '<div class="card list-card">' + rows.map(function (r) {
      var m = r.m, p = m.tgl.split('-'), main = r.a.ind.wfl || r.a.ind.wfa || r.a.ind.lfa || r.a.ind.hcfa;
      var vals = [m.bb != null ? fmt(m.bb, 2) + ' kg' : null, m.tb != null ? fmt(m.tb, 1) + ' cm' : null, m.lk != null ? 'LK ' + fmt(m.lk, 1) + ' cm' : null].filter(Boolean).join(' · ');
      var toneC = main ? { ok: '#2FA36B', warn: '#E0B000', alert: '#F2793A', bad: '#E04444', info: '#94A3B8' }[main.tone] : '#CBD2E0';
      return '<div class="item" data-m="' + esc(m.id) + '"><div class="date"><b>' + (+p[2]) + '</b><span>' + BLN[+p[1] - 1] + ' ' + p[0].slice(2) + '</span></div><div class="body"><div class="vals">' + vals +
        (pend[m.id] ? '<span class="pending">antre</span>' : '') + '</div><div class="sub">' + (main ? '<span class="dot" style="background:' + toneC + '"></span>' + esc(main.label) + ' · ' : '') + ageStr(r.a.age.ymd) + (m.tempat ? ' · ' + esc(m.tempat) : '') + '</div>' +
        (m.catatan ? '<div class="sub">“' + esc(m.catatan) + '”</div>' : '') + '</div><span class="more">›</span></div>';
    }).join('') + '</div><p class="meta" style="text-align:center">' + rows.length + ' pengukuran</p>';
    el.innerHTML = h;
  }

  function openDetail(id) {
    var c = child(), m = S.ms.filter(function (x) { return x.id === id; })[0]; if (!m) return;
    var a = Growth.assess(c, m), list = msOf(c.id), idx = list.indexOf(m), g = m.bb ? Growth.weightGain(c, list, idx) : null;
    var lines = [['wfa', 'BB/U'], ['lfa', lenLabel(c, m.tgl) + '/U'], ['wfl', a.ref === 'CDC' ? '% BB ideal' : 'BB/' + lenLabel(c, m.tgl)], ['bfa', 'IMT/U'], ['hcfa', 'LK/U']].map(function (k) {
      var I = a.ind[k[0]]; if (!I) return '';
      return '<div class="kv"><span>' + k[1] + '</span><b class="pill tone-' + I.tone + '">' + esc(I.label) + ' · ' + (I.pctIdeal != null ? fmt(I.pctIdeal, 0) + '%' : 'z ' + fmtZ(I.z)) + '</b></div>';
    }).join('');
    var h = '<div class="grab"></div><h3>' + fmtDate(m.tgl, true) + '</h3><div class="card list-card" style="box-shadow:none">' +
      '<div class="kv"><span>Usia</span><b>' + ageStr(a.age.ymd) + (a.age.corrYmd ? ' <small>(koreksi ' + ageStr(a.age.corrYmd) + ')</small>' : '') + '</b></div>' +
      (m.bb != null ? '<div class="kv"><span>Berat badan</span><b>' + fmt(m.bb, 2) + ' kg</b></div>' : '') +
      (m.tb != null ? '<div class="kv"><span>' + (lenLabel(c, m.tgl) === 'PB' ? 'Panjang' : 'Tinggi') + ' badan</span><b>' + fmt(m.tb, 1) + ' cm</b></div>' : '') +
      (m.lk != null ? '<div class="kv"><span>Lingkar kepala</span><b>' + fmt(m.lk, 1) + ' cm</b></div>' : '') +
      (a.bmi ? '<div class="kv"><span>IMT</span><b>' + fmt(a.bmi, 1) + ' kg/m²</b></div>' : '') +
      (g ? '<div class="kv"><span>Kenaikan BB</span><b class="pill tone-' + (g.low ? 'alert' : 'ok') + '">' + fmt(g.gram30, 0) + ' g/bln · P' + fmtP(g.p) + '</b></div>' : '') +
      lines + '<div class="kv"><span>Tempat</span><b>' + esc(m.tempat || '-') + '</b></div>' + (m.catatan ? '<div class="kv"><span>Catatan</span><b style="text-align:right;max-width:60%">' + esc(m.catatan) + '</b></div>' : '') +
      (a.note ? '<div class="kv"><span>Catatan</span><b style="text-align:right;max-width:65%;font-weight:600">' + esc(a.note) + '</b></div>' : '') +
      '</div><p class="src">Acuan ' + (a.ref === 'WHO' ? 'WHO 2006' : 'CDC 2000') + '.</p><div class="row3" style="grid-template-columns:1fr 2fr;margin-top:6px"><button class="btn danger" id="delBtn">Hapus</button><button class="btn pri" id="editBtn">Edit</button></div>';
    openSheet(h);
    $('#editBtn').onclick = function () { openForm(m); };
    $('#delBtn').onclick = async function () {
      var ok = await confirmBox('Hapus pengukuran?', 'Data ' + fmtDate(m.tgl) + ' akan disembunyikan dari aplikasi. Di spreadsheet barisnya tetap ada dan ditandai kolom "Dihapus Pada".', 'Hapus', true);
      if (!ok) return;
      closeSheet(); enqueue('delete', { id: m.id, synced: !!m.synced }); S.ms = S.ms.filter(function (x) { return x.id !== m.id; }); renderAll();
      var r = await flush(); report(r, 'Pengukuran dihapus');
    };
  }

  function report(r, okMsg) {
    if (r.errors.length) toast('Gagal: ' + r.errors[0], 'err');
    else if (r.offline) toast('Tersimpan di HP. Akan dikirim otomatis saat online', '');
    else toast(okMsg + ' ✓', 'ok');
  }

  /* ---------- POMPA ASI ---------- */
  var HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  function pad2(n) { return ('0' + n).slice(-2); }
  function nowHM() { var d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function dayName(s) { var p = s.split('-'); return HARI[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()]; }
  function pTotal(p) { return (p.kiri != null || p.kanan != null) ? (p.kiri || 0) + (p.kanan || 0) : (p.total || 0); }
  function pumpsOf(id) {
    return S.pumps.filter(function (p) { return p.anak === id; }).sort(function (a, b) {
      var x = a.tgl + (a.jam || ''), y = b.tgl + (b.jam || ''); return x < y ? 1 : x > y ? -1 : (b.ts || 0) - (a.ts || 0);
    });
  }
  function pumpDays(list) {
    var o = {};
    list.forEach(function (p) {
      var d = o[p.tgl] || (o[p.tgl] = { total: 0, n: 0, ki: 0, ka: 0, only: 0 });
      d.total += pTotal(p); d.n++;
      if (p.kiri != null || p.kanan != null) { d.ki += p.kiri || 0; d.ka += p.kanan || 0; } else d.only += p.total || 0;
    });
    return o;
  }
  function agoStr(p) {
    if (!p.jam) return fmtDate(p.tgl);
    var a = p.tgl.split('-'), h = p.jam.split(':');
    var mins = Math.round((Date.now() - new Date(+a[0], +a[1] - 1, +a[2], +h[0], +h[1]).getTime()) / 60000);
    if (mins < 1) return 'baru saja';
    if (mins < 60) return mins + ' menit lalu';
    if (mins < 60 * 24) return Math.floor(mins / 60) + ' jam ' + (mins % 60 ? (mins % 60) + ' mnt ' : '') + 'lalu';
    return fmtDate(p.tgl) + ' ' + p.jam;
  }

  function renderPump() {
    var el = $('#view-pump'), c = child();
    if (S.pchart) { S.pchart.destroy(); S.pchart = null; }
    if (!c) { el.innerHTML = '<div class="empty"><div class="art">◒</div><h3>Belum ada profil</h3><p>Tambahkan profil anak dulu.</p><button class="btn pri" data-addchild>Tambah profil</button></div>'; return; }
    var list = pumpsOf(c.id);
    if (!list.length) {
      el.innerHTML = '<div class="empty"><div class="art">◒</div><h3>Belum ada catatan pompa</h3><p>Catat hasil pompa tiap sesi. Total harian dan tren 2 minggu langsung kelihatan di sini.</p><button class="btn pri" data-newpump>＋ Catat pompa pertama</button></div>';
      return;
    }
    var t = Growth.today(), days = pumpDays(list), T = days[t] || { total: 0, n: 0, ki: 0, ka: 0, only: 0 };
    var prev = []; for (var i = 1; i <= 7; i++) { var dd = days[Growth.addDays(t, -i)]; if (dd) prev.push(dd.total); }
    var avg = prev.length ? prev.reduce(function (a, b) { return a + b; }, 0) / prev.length : null;
    var last = list[0];
    var h = '<div class="card hero"><div class="meta" style="margin:0;color:#3a4566">Hari ini · ' + dayName(t) + ', ' + fmtDate(t) + '</div>' +
      '<div style="display:flex;align-items:baseline;gap:8px;margin-top:4px"><div class="name" style="font-size:34px">' + fmt(T.total, 0) + '</div><b style="color:#3a4566">ml</b>' +
      '<span class="pill" style="margin-left:auto;background:rgba(255,255,255,.75)">' + T.n + ' sesi</span></div>' +
      '<div class="metrics">' +
      '<div class="metric"><div class="k">Kiri</div><div class="v">' + fmt(T.ki, 0) + ' <small>ml</small></div></div>' +
      '<div class="metric"><div class="k">Kanan</div><div class="v">' + fmt(T.ka, 0) + ' <small>ml</small></div></div>' +
      '<div class="metric"><div class="k">Rata-rata 7 hr</div><div class="v">' + (avg == null ? '-' : fmt(avg, 0) + ' <small>ml</small>') + '</div>' +
      (avg && T.total ? '<div class="dl ' + (T.total >= avg ? 'up' : 'flat') + '">' + (T.total >= avg ? '▲ ' : '') + fmt(T.total / avg * 100, 0) + '% dari rata-rata</div>' : '') + '</div></div>' +
      (T.only ? '<div class="meta">' + fmt(T.only, 0) + ' ml dicatat sebagai total (tanpa pembagian kiri/kanan).</div>' : '') +
      '<div class="meta">Pompa terakhir ' + (last.jam ? last.jam + ', ' : '') + agoStr(last) + ' · ' + fmt(pTotal(last), 0) + ' ml</div></div>';

    // grafik 14 hari
    h += '<h2 class="sec">14 hari terakhir</h2>';
    h += window.Chart ? '<div class="card" style="padding:12px 10px 8px"><div style="position:relative;height:230px"><canvas id="pcv"></canvas></div></div>'
      : '<div class="card meta">Grafik butuh internet saat aplikasi dibuka.</div>';

    // riwayat per hari
    var nDays = S.pumpDays || 7, keys = Object.keys(days).sort().reverse(), shown = keys.slice(0, nDays), pend = pendingIds();
    h += '<h2 class="sec">Riwayat sesi</h2>';
    shown.forEach(function (k) {
      var D = days[k];
      h += '<div class="meta" style="display:flex;justify-content:space-between;margin:14px 4px 6px;font-weight:700;color:var(--ink)"><span>' + dayName(k) + ', ' + fmtDate(k) + '</span><span>' + fmt(D.total, 0) + ' ml · ' + D.n + ' sesi</span></div>';
      h += '<div class="card list-card">' + list.filter(function (p) { return p.tgl === k; }).map(function (p) {
        var side = (p.kiri != null || p.kanan != null) ? 'Ki ' + fmt(p.kiri || 0, 0) + ' · Ka ' + fmt(p.kanan || 0, 0) : 'total saja';
        return '<div class="item" data-p="' + esc(p.id) + '"><div class="date"><b style="font-size:16px">' + esc(p.jam || '--:--') + '</b></div><div class="body"><div class="vals">' + fmt(pTotal(p), 0) + ' ml' +
          (pend[p.id] ? '<span class="pending">antre</span>' : '') + '</div><div class="sub">' + side + (p.durasi != null ? ' · ' + fmt(p.durasi, 0) + ' mnt' : '') + '</div>' +
          (p.catatan ? '<div class="sub">“' + esc(p.catatan) + '”</div>' : '') + '</div><span class="more">›</span></div>';
      }).join('') + '</div>';
    });
    if (keys.length > nDays) h += '<button class="btn block" style="margin-top:12px" id="pMore">Tampilkan lebih banyak</button>';
    el.innerHTML = h;
    if (window.Chart) drawPumpChart(days, t);
  }

  function drawPumpChart(days, t) {
    var labels = [], ki = [], ka = [], only = [], keys = [];
    for (var i = 13; i >= 0; i--) {
      var k = Growth.addDays(t, -i), p = k.split('-'), D = days[k] || { ki: 0, ka: 0, only: 0 };
      keys.push(k); labels.push(+p[2] + '/' + +p[1]); ki.push(D.ki); ka.push(D.ka); only.push(D.only);
    }
    var hasOnly = only.some(function (x) { return x > 0; });
    var ds = [{ label: 'Kiri', data: ki, backgroundColor: '#8FD3FA', borderRadius: 4, stack: 's' },
              { label: 'Kanan', data: ka, backgroundColor: '#C6B3F6', borderRadius: 4, stack: 's' }];
    if (hasOnly) ds.push({ label: 'Total saja', data: only, backgroundColor: '#CBD2E0', borderRadius: 4, stack: 's' });
    S.pchart = new Chart($('#pcv'), {
      type: 'bar', data: { labels: labels, datasets: ds },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 400 },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { color: '#8A93AB', font: { size: 10 }, maxRotation: 0, autoSkip: true } },
          y: { stacked: true, beginAtZero: true, grid: { color: '#EEF1F6' }, ticks: { color: '#8A93AB', font: { size: 11 }, callback: function (v) { return fmt(v, 0); } }, title: { display: true, text: 'ml / hari', color: '#6B7590', font: { size: 11 } } }
        },
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, font: { size: 11 }, color: '#6B7590' } },
          tooltip: {
            backgroundColor: '#1E2640', padding: 10, cornerRadius: 10,
            callbacks: {
              title: function (it) { var k = keys[it[0].dataIndex]; return dayName(k) + ', ' + fmtDate(k); },
              label: function (it) { return it.dataset.label + ': ' + fmt(it.raw, 0) + ' ml'; },
              footer: function (it) { var k = keys[it[0].dataIndex], D = days[k]; return D ? 'Total ' + fmt(D.total, 0) + ' ml · ' + D.n + ' sesi' : 'Tidak ada catatan'; }
            }
          }
        }
      }
    });
  }

  function openPumpDetail(id) {
    var p = S.pumps.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    var h = '<div class="grab"></div><h3>' + dayName(p.tgl) + ', ' + fmtDate(p.tgl, true) + (p.jam ? ' · ' + esc(p.jam) : '') + '</h3><div class="card list-card" style="box-shadow:none">' +
      '<div class="kv"><span>Total</span><b>' + fmt(pTotal(p), 0) + ' ml</b></div>' +
      (p.kiri != null || p.kanan != null ? '<div class="kv"><span>Kiri</span><b>' + fmt(p.kiri || 0, 0) + ' ml</b></div><div class="kv"><span>Kanan</span><b>' + fmt(p.kanan || 0, 0) + ' ml</b></div>' : '') +
      (p.durasi != null ? '<div class="kv"><span>Durasi</span><b>' + fmt(p.durasi, 0) + ' menit</b></div>' : '') +
      (p.catatan ? '<div class="kv"><span>Catatan</span><b style="text-align:right;max-width:60%">' + esc(p.catatan) + '</b></div>' : '') +
      '</div><div class="row3" style="grid-template-columns:1fr 2fr;margin-top:12px"><button class="btn danger" id="pDel">Hapus</button><button class="btn pri" id="pEdit">Edit</button></div>';
    openSheet(h);
    $('#pEdit').onclick = function () { openPumpForm(p); };
    $('#pDel').onclick = async function () {
      var ok = await confirmBox('Hapus catatan pompa?', 'Sesi ' + fmtDate(p.tgl) + (p.jam ? ' jam ' + p.jam : '') + ' akan disembunyikan. Di spreadsheet barisnya tetap ada dan ditandai kolom "Dihapus Pada".', 'Hapus', true);
      if (!ok) return;
      closeSheet(); enqueue('delete', { id: p.id }, 'pumps'); S.pumps = S.pumps.filter(function (x) { return x.id !== p.id; }); renderAll();
      report(await flush(), 'Catatan dihapus');
    };
  }

  function openPumpForm(edit) {
    var c = child(); if (!c) { openChildForm(); return; }
    var mode = edit && edit.kiri == null && edit.kanan == null ? 'total' : LS.get('tk_pmode', 'sisi'), confirmed = false, note = !!(edit && edit.catatan);
    var html = '<div class="grab"></div><h3>' + (edit ? 'Edit catatan pompa' : 'Catat pompa ASI') + '</h3>' +
      '<div class="row2"><div class="field"><label>Tanggal</label><input class="input" type="date" id="pTgl" max="' + Growth.today() + '" value="' + (edit ? edit.tgl : Growth.today()) + '"></div>' +
      '<div class="field"><label>Jam mulai</label><input class="input" type="time" id="pJam" value="' + esc(edit ? (edit.jam || '') : nowHM()) + '"></div></div>' +
      '<div class="field"><div class="seg" id="pMode"><button data-v="sisi" class="' + (mode === 'sisi' ? 'on' : '') + '">Kiri &amp; kanan</button><button data-v="total" class="' + (mode === 'total' ? 'on' : '') + '">Total saja</button></div></div>' +
      '<div class="row2" id="pSisi"><div class="field"><label>Kiri</label><div class="unit"><input class="input" id="pKi" inputmode="numeric" placeholder="0" value="' + (edit && edit.kiri != null ? edit.kiri : '') + '"><em>ml</em></div></div>' +
      '<div class="field"><label>Kanan</label><div class="unit"><input class="input" id="pKa" inputmode="numeric" placeholder="0" value="' + (edit && edit.kanan != null ? edit.kanan : '') + '"><em>ml</em></div></div></div>' +
      '<div class="field" id="pTotWrap"><label>Total</label><div class="unit"><input class="input" id="pTot" inputmode="numeric" placeholder="0" value="' + (edit && edit.kiri == null && edit.kanan == null && edit.total != null ? edit.total : '') + '"><em>ml</em></div></div>' +
      '<div class="field"><label>Durasi (opsional)</label><div class="unit"><input class="input" id="pDur" inputmode="numeric" placeholder="mis. 15" value="' + (edit && edit.durasi != null ? edit.durasi : '') + '" style="font-size:16px;font-weight:600"><em>menit</em></div></div>' +
      '<div class="preview" id="pPrev"></div>' +
      '<div class="field" id="pNoteWrap" style="' + (note ? '' : 'display:none') + '"><label>Catatan</label><textarea class="input" id="pCat" placeholder="mis. pompa elektrik, setelah menyusui">' + esc(edit && edit.catatan || '') + '</textarea></div>' +
      (note ? '' : '<button class="link" id="pNoteBtn" style="margin:-2px 0 12px 2px">＋ Tambah catatan</button>') +
      '<div id="pMsg"></div><button class="btn pri block" id="pSave">' + (edit ? 'Simpan perubahan' : 'Simpan') + '</button>';
    openSheet(html);
    function applyMode() { $('#pSisi').style.display = mode === 'sisi' ? '' : 'none'; $('#pTotWrap').style.display = mode === 'total' ? '' : 'none'; }
    function read() {
      return { tgl: $('#pTgl').value, jam: $('#pJam').value, kiri: mode === 'sisi' ? parseNum($('#pKi').value) : null, kanan: mode === 'sisi' ? parseNum($('#pKa').value) : null,
        total: mode === 'total' ? parseNum($('#pTot').value) : null, durasi: parseNum($('#pDur').value) };
    }
    function prev() {
      confirmed = false; $('#pSave').textContent = edit ? 'Simpan perubahan' : 'Simpan'; $('#pMsg').innerHTML = '';
      var v = read(), tot = mode === 'sisi' ? (v.kiri > 0 ? v.kiri : 0) + (v.kanan > 0 ? v.kanan : 0) : (v.total > 0 ? v.total : 0);
      var D = pumpDays(pumpsOf(c.id).filter(function (p) { return !edit || p.id !== edit.id; }))[v.tgl];
      $('#pPrev').innerHTML = tot ? 'Sesi ini <b>' + fmt(tot, 0) + ' ml</b> · total ' + (v.tgl === Growth.today() ? 'hari ini' : fmtDate(v.tgl)) + ' jadi <b>' + fmt((D ? D.total : 0) + tot, 0) + ' ml</b>' : '';
    }
    applyMode(); prev();
    if (!edit) setTimeout(function () { try { (mode === 'sisi' ? $('#pKi') : $('#pTot')).focus(); } catch (e) { } }, 350);
    $$('#sheet input').forEach(function (i) { i.addEventListener('input', prev); });
    $('#pMode').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return; mode = b.dataset.v; LS.set('tk_pmode', mode);
      $$('#pMode button').forEach(function (x) { x.classList.toggle('on', x === b); }); applyMode(); prev();
    };
    if ($('#pNoteBtn')) $('#pNoteBtn').onclick = function () { $('#pNoteWrap').style.display = ''; this.remove(); $('#pCat').focus(); };
    $('#pSave').onclick = async function () {
      var v = read(), errs = [], warns = [];
      if (!v.tgl) errs.push('Tanggal wajib diisi.');
      else if (v.tgl > Growth.today()) errs.push('Tanggal tidak boleh di masa depan.');
      else if (v.tgl === Growth.today() && v.jam && v.jam > nowHM() && !edit) errs.push('Jam tidak boleh lebih dari sekarang.');
      var vols = mode === 'sisi' ? [v.kiri, v.kanan] : [v.total];
      if (vols.every(function (x) { return x == null; })) errs.push('Isi jumlah ASI (ml).');
      vols.concat([v.durasi]).forEach(function (x) { if (x != null && (isNaN(x) || x < 0)) errs.push('Angka harus 0 atau lebih.'); });
      if (errs.length) { $('#pMsg').innerHTML = '<div class="errbox">' + errs.filter(function (x, i, a) { return a.indexOf(x) === i; }).map(esc).join('<br>') + '</div>'; return; }
      if (mode === 'sisi') [['kiri', 'Kiri'], ['kanan', 'Kanan']].forEach(function (f) { if (v[f[0]] > 300) warns.push(f[1] + ' ' + fmt(v[f[0]], 0) + ' ml untuk satu sesi termasuk sangat banyak.'); });
      if (mode === 'total' && v.total > 500) warns.push('Total ' + fmt(v.total, 0) + ' ml untuk satu sesi termasuk sangat banyak.');
      if (v.durasi > 90) warns.push('Durasi ' + fmt(v.durasi, 0) + ' menit cukup lama untuk satu sesi.');
      if (warns.length && !confirmed) {
        $('#pMsg').innerHTML = '<div class="warnbox"><b>Cek lagi sebelum disimpan:</b><ul>' + warns.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></div>';
        confirmed = true; $('#pSave').textContent = 'Tetap simpan'; return;
      }
      var d = { anak: edit ? edit.anak : c.id, tgl: v.tgl, jam: v.jam, kiri: v.kiri, kanan: v.kanan,
        total: mode === 'sisi' ? (v.kiri || 0) + (v.kanan || 0) : v.total, durasi: v.durasi, catatan: $('#pCat') ? $('#pCat').value.trim() : '' };
      if (edit) {
        d.id = edit.id; enqueue('update', d, 'pumps');
        S.pumps = S.pumps.map(function (p) { return p.id === edit.id ? Object.assign({}, p, d) : p; });
      } else {
        d.clientId = 'P' + uid().slice(1); enqueue('add', d, 'pumps');
        S.pumps.push(Object.assign({}, d, { id: d.clientId, ts: Date.now() }));
      }
      closeSheet(); if (S.view !== 'pump') go('pump'); else renderAll(); toast('Menyimpan…');
      report(await flush(), edit ? 'Perubahan tersimpan' : 'Tersimpan ke spreadsheet');
    };
  }

  /* ---------- PROFIL ---------- */
  function renderProfile() {
    var el = $('#view-profile'), n = Q().length;
    var h = '<h2 class="sec" style="margin-top:4px">Anak</h2>';
    h += S.children.length ? '<div class="card list-card">' + S.children.map(function (c) {
      var a = Growth.ageInfo(c, Growth.today());
      return '<div class="item" data-editchild="' + esc(c.id) + '"><div class="date"><b style="font-size:24px">' + (c.jk === 'P' ? '♀' : '♂') + '</b></div><div class="body"><div class="vals">' + esc(c.nama) + '</div><div class="sub">Lahir ' + fmtDate(c.lahir) + ' · ' + ageStr(a.ymd) +
        (c.gestasi ? ' · ' + fmt(c.gestasi, 0) + ' mgg' + (c.gestasi < 37 ? ' (prematur)' : '') : '') + '</div></div><span class="more">✎</span></div>';
    }).join('') + '</div>' : '<p class="meta">Belum ada profil.</p>';
    h += '<button class="btn block" style="margin-top:12px" data-addchild>＋ Tambah anak</button>';
    h += '<h2 class="sec">Sinkronisasi</h2><div class="card list-card"><div class="kv"><span>Status</span><b>' + (navigator.onLine ? 'Online' : 'Offline') + '</b></div>' +
      '<div class="kv"><span>Belum terkirim</span><b>' + n + ' data</b></div><div class="kv"><span>Terakhir sinkron</span><b>' + (S.lastSync ? new Date(S.lastSync).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '-') + '</b></div></div>' +
      '<button class="btn block" style="margin-top:10px" id="syncNow">Sinkron sekarang</button>' +
      '<button class="btn block" style="margin-top:8px" id="connEdit">Ubah koneksi spreadsheet</button>';
    h += '<h2 class="sec">Sumber & metode</h2><div class="card src">' +
      '<p style="margin-top:0"><b>Kurva:</b> sesuai rekomendasi IDAI, WHO Child Growth Standards 2006 untuk 0-5 tahun dan CDC 2000 Growth Charts untuk di atas 5 tahun. Tabel LMS resmi tertanam di aplikasi, jadi perhitungan jalan di HP tanpa internet.</p>' +
      '<p><b>Z-score:</b> metode LMS, dengan penyesuaian WHO untuk nilai di luar ±3 SD (sama dengan WHO Anthro).</p>' +
      '<p><b>Status gizi:</b> Permenkes No. 2 Tahun 2020 tentang Standar Antropometri Anak (0-60 bulan); di atas 5 tahun memakai persentil IMT CDC dan % BB ideal (Waterlow) sesuai panduan IDAI. LK: mikrosefali &lt; -2 SD, makrosefali &gt; +2 SD.</p>' +
      '<p><b>Kenaikan BB:</b> WHO Growth Velocity Standards (increment 1 bulan, 0-12 bulan); di bawah P5 ditandai kurang.</p>' +
      '<p style="margin-bottom:0"><b>Usia koreksi:</b> untuk lahir &lt; 37 minggu, dipakai sampai usia 2 tahun.</p></div>' + disclaimer();
    el.innerHTML = h;
  }

  /* ---------- lembar bawah ---------- */
  function openSheet(html) {
    $('#sheet').innerHTML = html; $('#sheet').scrollTop = 0;
    $('#sheet').classList.add('on'); $('#sheetBackdrop').classList.add('on');
  }
  function closeSheet() { $('#sheet').classList.remove('on'); $('#sheetBackdrop').classList.remove('on'); }

  /* ---------- FORM PROFIL ---------- */
  function openChildForm(c) {
    c = c || {}; var jk = c.jk || 'P';
    openSheet('<div class="grab"></div><h3>' + (c.id ? 'Edit profil' : 'Profil anak baru') + '</h3>' +
      '<div class="field"><label>Nama</label><input class="input" id="cNama" value="' + esc(c.nama || '') + '" autocomplete="off"></div>' +
      '<div class="field"><label>Jenis kelamin</label><div class="seg" id="cJk"><button data-v="P" class="' + (jk === 'P' ? 'on' : '') + '">Perempuan</button><button data-v="L" class="' + (jk === 'L' ? 'on' : '') + '">Laki-laki</button></div></div>' +
      '<div class="field"><label>Tanggal lahir</label><input class="input" type="date" id="cLahir" max="' + Growth.today() + '" value="' + esc(c.lahir || '') + '"></div>' +
      '<div class="field"><label>Usia kandungan saat lahir (minggu)</label><input class="input" id="cGest" inputmode="numeric" placeholder="mis. 38" value="' + esc(c.gestasi || '') + '"></div>' +
      '<p class="preview">Di bawah 37 minggu dianggap prematur, aplikasi otomatis memakai usia koreksi sampai 2 tahun.</p>' +
      '<div class="field"><label>Catatan (opsional)</label><input class="input" id="cCat" value="' + esc(c.catatan || '') + '"></div>' +
      '<div id="cErr"></div><button class="btn pri block" id="cSave">Simpan profil</button>');
    $('#cJk').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; jk = b.dataset.v; $$('#cJk button').forEach(function (x) { x.classList.toggle('on', x === b); }); };
    $('#cSave').onclick = async function () {
      var d = { id: c.id, nama: $('#cNama').value.trim(), jk: jk, lahir: $('#cLahir').value, gestasi: parseNum($('#cGest').value), catatan: $('#cCat').value.trim() };
      var err = !d.nama ? 'Nama wajib diisi.' : !d.lahir ? 'Tanggal lahir wajib diisi.' : d.lahir > Growth.today() ? 'Tanggal lahir tidak boleh di masa depan.'
        : d.gestasi != null && (isNaN(d.gestasi) || d.gestasi < 22 || d.gestasi > 44) ? 'Usia kandungan antara 22 dan 44 minggu.' : '';
      if (err) { $('#cErr').innerHTML = '<div class="errbox">' + err + '</div>'; return; }
      var b = $('#cSave'); b.disabled = true; b.textContent = 'Menyimpan…';
      try {
        var r = await call('apiSaveChild', d); S.active = r.id; LS.set('tk_active', r.id);
        closeSheet(); toast('Profil tersimpan ✓', 'ok'); await load(true);
      } catch (e) {
        b.disabled = false; b.textContent = 'Simpan profil';
        $('#cErr').innerHTML = '<div class="errbox">' + (isNet(e) ? 'Butuh internet untuk menyimpan profil. Coba lagi saat online.' : esc(e.message || e)) + '</div>';
      }
    };
  }

  /* ---------- FORM PENGUKURAN ---------- */
  function openForm(edit) {
    var c = child(); if (!c) { openChildForm(); return; }
    var st = { anak: edit ? edit.anak : c.id, tempat: edit ? (edit.tempat || 'Rumah') : LS.get('tk_tempat', 'Rumah'), confirm: false, note: !!(edit && edit.catatan) };
    function C() { return S.children.filter(function (k) { return k.id === st.anak; })[0] || c; }
    var html = '<div class="grab"></div><h3>' + (edit ? 'Edit pengukuran' : 'Catat pengukuran') + '</h3>' +
      (S.children.length > 1 && !edit ? '<div class="chips" id="fAnak" style="margin:0 0 12px">' + S.children.map(function (k) { return '<button class="chip' + (k.id === st.anak ? ' on' : '') + '" data-v="' + esc(k.id) + '">' + esc(k.nama.split(' ')[0]) + '</button>'; }).join('') + '</div>' : '') +
      '<div class="field"><label>Tanggal ukur</label><input class="input" type="date" id="fTgl" max="' + Growth.today() + '" value="' + (edit ? edit.tgl : Growth.today()) + '"></div>' +
      '<div class="row3"><div class="field"><label>Berat</label><div class="unit"><input class="input" id="fBb" inputmode="decimal" placeholder="0,00" value="' + numStr(edit && edit.bb) + '"><em>kg</em></div></div>' +
      '<div class="field"><label id="fTbL">Panjang</label><div class="unit"><input class="input" id="fTb" inputmode="decimal" placeholder="0,0" value="' + numStr(edit && edit.tb) + '"><em>cm</em></div></div>' +
      '<div class="field"><label>Ling. kepala</label><div class="unit"><input class="input" id="fLk" inputmode="decimal" placeholder="0,0" value="' + numStr(edit && edit.lk) + '"><em>cm</em></div></div></div>' +
      '<div class="preview" id="fPrev"></div>' +
      '<div class="field"><label>Tempat ukur</label><div class="seg" id="fTempat">' + TEMPAT.map(function (t) { return '<button data-v="' + t + '" class="' + (st.tempat === t ? 'on' : '') + '">' + t + '</button>'; }).join('') + '</div></div>' +
      '<div class="field" id="fNoteWrap" style="' + (st.note ? '' : 'display:none') + '"><label>Catatan</label><textarea class="input" id="fCat" placeholder="mis. habis imunisasi, sedang batuk">' + esc(edit && edit.catatan || '') + '</textarea></div>' +
      (st.note ? '' : '<button class="link" id="fNoteBtn" style="margin:-2px 0 12px 2px">＋ Tambah catatan</button>') +
      '<div id="fMsg"></div><button class="btn pri block" id="fSave">' + (edit ? 'Simpan perubahan' : 'Simpan') + '</button>';
    openSheet(html);
    var bb = $('#fBb');
    if (!edit) setTimeout(function () { try { bb.focus(); } catch (e) { } }, 350);

    function read() { return { tgl: $('#fTgl').value, bb: parseNum($('#fBb').value), tb: parseNum($('#fTb').value), lk: parseNum($('#fLk').value) }; }
    function relabel() { var v = read(); $('#fTbL').textContent = v.tgl && Growth.days(C().lahir, v.tgl) >= 731 ? 'Tinggi' : 'Panjang'; }
    function check() {
      var v = read(), k = C(), errs = [], warns = [];
      if (!v.tgl) errs.push('Tanggal ukur wajib diisi.');
      else if (v.tgl > Growth.today()) errs.push('Tanggal ukur tidak boleh di masa depan.');
      else if (v.tgl < k.lahir) errs.push('Tanggal ukur sebelum tanggal lahir ' + k.nama.split(' ')[0] + '.');
      if (v.bb == null && v.tb == null && v.lk == null) errs.push('Isi minimal satu ukuran (berat, panjang/tinggi, atau lingkar kepala).');
      [['bb', 'Berat'], ['tb', 'Panjang/tinggi'], ['lk', 'Lingkar kepala']].forEach(function (f) {
        if (v[f[0]] !== null && (isNaN(v[f[0]]) || v[f[0]] <= 0)) errs.push(f[1] + ' harus angka lebih dari 0.');
      });
      var fix = null;
      if (!errs.length) {
        if (v.bb > 200) { warns.push('Berat ' + fmt(v.bb, 0) + ' kg sepertinya masih dalam gram.'); fix = v.bb / 1000; }
        if (v.tb != null && (v.tb < 35 || v.tb > 200)) warns.push('Panjang/tinggi ' + fmt(v.tb, 1) + ' cm tidak lazim. Cek lagi angkanya (cm, bukan mm/m).');
        if (v.lk != null && (v.lk < 25 || v.lk > 65)) warns.push('Lingkar kepala ' + fmt(v.lk, 1) + ' cm tidak lazim.');
        if (!fix) {
          var a = Growth.assess(k, Object.assign({}, v));
          ['wfa', 'lfa', 'hcfa', 'wfl'].forEach(function (key) {
            var I = a.ind[key]; if (I && I.z != null && Math.abs(I.z) > 5) warns.push(IND[key] + ' z-score ' + fmtZ(I.z) + ', sangat jauh dari kurva. Pastikan angka dan satuannya benar.');
          });
          var prev = msOf(k.id).filter(function (m) { return m.tgl <= v.tgl && (!edit || m.id !== edit.id); });
          function pv(f) { for (var i = prev.length - 1; i >= 0; i--) if (prev[i][f] != null) return prev[i]; return null; }
          var pb = pv('bb'), pt = pv('tb'), pl = pv('lk');
          if (pb && v.bb != null && v.bb < pb.bb * 0.9) warns.push('Berat turun ' + fmt((1 - v.bb / pb.bb) * 100, 0) + '% dari ' + fmt(pb.bb, 2) + ' kg (' + fmtDate(pb.tgl) + ').');
          if (pt && v.tb != null && v.tb < pt.tb - 1.5) warns.push('Panjang/tinggi lebih pendek ' + fmt(pt.tb - v.tb, 1) + ' cm dari pengukuran ' + fmtDate(pt.tgl) + '.');
          if (pl && v.lk != null && v.lk < pl.lk - 1) warns.push('Lingkar kepala mengecil ' + fmt(pl.lk - v.lk, 1) + ' cm dari ' + fmtDate(pl.tgl) + '.');
        }
      }
      return { v: v, errs: errs, warns: warns, fix: fix };
    }
    function preview() {
      relabel(); st.confirm = false; $('#fSave').textContent = edit ? 'Simpan perubahan' : 'Simpan'; $('#fMsg').innerHTML = '';
      var v = read(), k = C(); if (!v.tgl || v.tgl < k.lahir) { $('#fPrev').textContent = ''; return; }
      var age = Growth.ageInfo(k, v.tgl), parts = ['Usia ' + ageStr(age.ymd) + (age.corrYmd ? ' (koreksi ' + ageStr(age.corrYmd) + ')' : '')];
      if ([v.bb, v.tb, v.lk].some(function (x) { return x > 0; }) && !(v.bb > 200)) {
        var a = Growth.assess(k, { tgl: v.tgl, bb: v.bb > 0 ? v.bb : null, tb: v.tb > 0 ? v.tb : null, lk: v.lk > 0 ? v.lk : null });
        ['wfa', 'lfa', 'wfl', 'hcfa'].forEach(function (key) { var I = a.ind[key]; if (I) parts.push(IND[key] + ' <b>' + (I.z != null ? fmtZ(I.z) : fmt(I.pctIdeal, 0) + '%') + '</b> ' + esc(I.label)); });
      }
      $('#fPrev').innerHTML = parts.join(' · ');
    }
    $$('#sheet input').forEach(function (i) { i.addEventListener('input', preview); });
    $('#fTgl').addEventListener('change', preview);
    preview();
    if ($('#fAnak')) $('#fAnak').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; st.anak = b.dataset.v; $$('#fAnak .chip').forEach(function (x) { x.classList.toggle('on', x === b); }); preview(); };
    $('#fTempat').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; st.tempat = b.dataset.v; $$('#fTempat button').forEach(function (x) { x.classList.toggle('on', x === b); }); };
    if ($('#fNoteBtn')) $('#fNoteBtn').onclick = function () { $('#fNoteWrap').style.display = ''; this.remove(); $('#fCat').focus(); };

    $('#fSave').onclick = async function () {
      var r = check();
      if (r.errs.length) { $('#fMsg').innerHTML = '<div class="errbox">' + r.errs.map(esc).join('<br>') + '</div>'; return; }
      if (r.warns.length && !st.confirm) {
        $('#fMsg').innerHTML = '<div class="warnbox"><b>Cek lagi sebelum disimpan:</b><ul>' + r.warns.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>' +
          (r.fix ? '<button class="mini" id="fFix">Ubah jadi ' + fmt(r.fix, 2) + ' kg</button>' : '') + '</div>';
        if ($('#fFix')) $('#fFix').onclick = function () { $('#fBb').value = numStr(Math.round(r.fix * 100) / 100); preview(); };
        st.confirm = true; $('#fSave').textContent = 'Tetap simpan'; return;
      }
      var d = { anak: st.anak, tgl: r.v.tgl, bb: r.v.bb, tb: r.v.tb, lk: r.v.lk, tempat: st.tempat, catatan: ($('#fCat') ? $('#fCat').value.trim() : '') };
      LS.set('tk_tempat', st.tempat);
      if (edit) {
        d.id = edit.id; enqueue('update', d);
        S.ms = S.ms.map(function (m) { return m.id === edit.id ? Object.assign({}, m, d) : m; });
      } else {
        d.clientId = uid(); enqueue('add', d);
        S.ms.push(Object.assign({}, d, { id: d.clientId, ts: Date.now() }));
        if (S.active !== d.anak) { S.active = d.anak; LS.set('tk_active', d.anak); }
      }
      closeSheet(); renderAll(); toast('Menyimpan…');
      var res = await flush(); report(res, edit ? 'Perubahan tersimpan' : 'Tersimpan ke spreadsheet');
    };
  }

  /* ---------- event global ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button, .item, [data-new], [data-newpump], [data-addchild]'); if (!t) return;
    if (t.dataset.view) return go(t.dataset.view);
    if (t.hasAttribute('data-child')) { S.active = t.dataset.child; LS.set('tk_active', S.active); S.refSel = null; renderAll(); return; }
    if (t.hasAttribute('data-addchild')) return openChildForm();
    if (t.hasAttribute('data-editchild')) return openChildForm(S.children.filter(function (c) { return c.id === t.dataset.editchild; })[0]);
    if (t.hasAttribute('data-new')) return openForm();
    if (t.dataset.ind) { S.ind = t.dataset.ind; return renderChart(); }
    if (t.dataset.ref) { S.refSel = t.dataset.ref; return renderChart(); }
    if (t.dataset.preset) { S.filter.preset = t.dataset.preset; return renderHistory(); }
    if (t.hasAttribute('data-m')) return openDetail(t.dataset.m);
    if (t.hasAttribute('data-p')) return openPumpDetail(t.dataset.p);
    if (t.hasAttribute('data-newpump')) return openPumpForm();
    if (t.id === 'pMore') { S.pumpDays = (S.pumpDays || 7) + 14; return renderPump(); }
    if (t.id === 'zreset') return resetZoom();
    if (t.id === 'connEdit') return showConnect();
    if (t.id === 'syncNow') { flush().then(function (r) { if (!r.sent && !r.errors.length && !r.offline) load(); report(r, 'Sinkron selesai'); renderProfile(); }); }
  });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'fFrom' || e.target.id === 'fTo') { S.filter[e.target.id === 'fFrom' ? 'from' : 'to'] = e.target.value; renderHistory(); }
  });
  $('#fab').onclick = function () { S.view === 'pump' ? openPumpForm() : openForm(); };
  $('#sheetBackdrop').onclick = closeSheet;
  window.addEventListener('online', function () { badge(); flush(); });
  window.addEventListener('offline', badge);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && navigator.onLine) { flush().then(function (r) { if (!r.sent) load(true); }); } });

  /* ---------- mulai ---------- */
  (function init() {
    var cache = LS.get('tk_cache', null);
    S.active = LS.get('tk_active', null);
    if (cache) {
      S.children = cache.children || []; S.ms = (cache.ms || []).map(function (m) { m.synced = true; return m; });
      S.pumps = (cache.pumps || []).map(function (m) { m.synced = true; return m; });
      S.lastSync = cache.at; applyQueue(); S.loaded = true;
    }
    if (!child() && S.children[0]) S.active = S.children[0].id;
    renderAll();
    if (!apiCfg()) { showConnect(); return; }
    load(!!cache).then(function () { if (Q().length) flush(); });
  })();
})();
