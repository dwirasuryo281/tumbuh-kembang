/* =====================================================================
   Growth.html  -  Mesin perhitungan pertumbuhan (jalan di HP, offline)
   - Usia kronologis & usia koreksi (prematur < 37 mgg, s.d. 2 tahun)
   - Z-score metode LMS (Cole 1990) + penyesuaian WHO untuk |z| > 3
     pada BB/U, BB/PB-TB, IMT/U (sama persis dengan WHO Anthro)
   - WHO 2006 untuk 0-5 tahun, CDC 2000 untuk > 5 tahun (rekomendasi IDAI)
   - Klasifikasi status gizi: PMK No. 2 Tahun 2020 (0-60 bln) & IDAI (> 5 th)
   - Kenaikan BB vs WHO Weight Velocity Standards (increment 1 bulan)
   ===================================================================== */
var Growth = (function () {
  var DAY = 86400000, MPD = 30.4375;

  /* ---------- WHO 1-month weight increments (gram), 0-12 bulan --------
     Sumber: WHO Child Growth Standards: Growth velocity based on weight,
     length and head circumference (2009). Tabel lms_weight_{boys,girls}_1mon_p.
     Model: (kenaikan + delta) ~ LMS, delta = 400 g.                       */
  var WINC = {
    1: [[1.3828,1423.0783,.22048],[.7241,1596.3470,.19296],[.6590,1215.3989,.19591],[.7003,1017.0488,.20965],
        [.7419,921.6249,.22790],[.7668,822.1842,.24854],[.7688,756.5306,.26783],[.7624,715.6257,.28677],
        [.7620,684.7459,.30439],[.7659,658.5809,.32154],[.7713,643.4374,.33882],[.7761,639.4743,.35502]],
    2: [[.7781,1279.4834,.21479],[.7781,1411.1075,.19384],[.7781,1118.0098,.19766],[.7781,984.8825,.20995],
        [.7781,888.9803,.22671],[.7781,801.3910,.24596],[.7781,744.3023,.26515],[.7781,710.6923,.28409],
        [.7781,672.6072,.30106],[.7781,644.6032,.31676],[.7781,633.2166,.33208],[.7781,631.7383,.34627]]
  };
  var WINC_LABEL = ['0-4 mgg','4 mgg-2 bln','2-3 bln','3-4 bln','4-5 bln','5-6 bln','6-7 bln','7-8 bln','8-9 bln','9-10 bln','10-11 bln','11-12 bln'];

  /* ---------- tanggal ---------- */
  function d(s) { var p = s.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function days(a, b) { return Math.round((d(b) - d(a)) / DAY); }
  function addDays(s, n) { var x = new Date(d(s) + n * DAY); return x.toISOString().slice(0, 10); }
  function today() {
    var t = new Date(); return t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) + '-' + ('0' + t.getDate()).slice(-2);
  }
  /** usia tahun-bulan-hari kalender */
  function ymd(birth, date) {
    var b = birth.split('-').map(Number), t = date.split('-').map(Number);
    var y = t[0] - b[0], m = t[1] - b[1], dd = t[2] - b[2];
    if (dd < 0) { m--; dd += new Date(Date.UTC(t[0], t[1] - 1, 0)).getUTCDate(); }
    if (m < 0) { y--; m += 12; }
    return { y: y, m: m, d: dd };
  }
  function ymdFromDays(n) { // untuk usia koreksi
    var y = Math.floor(n / 365.25); n -= Math.round(y * 365.25);
    var m = Math.floor(n / MPD); var dd = Math.round(n - m * MPD);
    if (dd >= 30) { m++; dd = 0; } if (m >= 12) { y++; m -= 12; }
    return { y: y, m: m, d: dd };
  }

  /* ---------- statistik ---------- */
  function zLMS(y, L, M, S) { return Math.abs(L) < 1e-7 ? Math.log(y / M) / S : (Math.pow(y / M, L) - 1) / (L * S); }
  function xLMS(z, L, M, S) { return Math.abs(L) < 1e-7 ? M * Math.exp(S * z) : M * Math.pow(1 + L * S * z, 1 / L); }
  function zAdj(y, L, M, S) { // WHO: restricted application of LMS di luar +-3 SD
    var z = zLMS(y, L, M, S);
    if (z > 3) { var p3 = xLMS(3, L, M, S), p2 = xLMS(2, L, M, S); z = 3 + (y - p3) / (p3 - p2); }
    else if (z < -3) { var n3 = xLMS(-3, L, M, S), n2 = xLMS(-2, L, M, S); z = -3 + (y - n3) / (n2 - n3); }
    return z;
  }
  function pct(z) { // CDF normal baku (Abramowitz-Stegun 26.2.17)
    var t = 1 / (1 + .2316419 * Math.abs(z)), dd = .3989423 * Math.exp(-z * z / 2);
    var p = dd * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return (z > 0 ? 1 - p : p) * 100;
  }

  /* ---------- lookup tabel ---------- */
  function who(ind, sex, key) { // key: hari (int) atau cm
    var t = WHO_LMS[ind] && WHO_LMS[ind][sex === 'P' ? 2 : 1]; if (!t) return null;
    var step = (ind === 'wfl' || ind === 'wfh') ? 0.1 : 1;
    if (key < t.a - 1e-9 || key > t.b + 1e-9) return null;
    var f = (key - t.a) / step, i = Math.floor(f + 1e-9), r = f - i;
    function at(k) { return [Array.isArray(t.L) ? t.L[k] : t.L, t.M[k], t.S[k]]; }
    if (r < 1e-6 || i >= t.M.length - 1) return at(Math.min(i, t.M.length - 1));
    var a = at(i), b = at(i + 1);
    return [a[0] + r * (b[0] - a[0]), a[1] + r * (b[1] - a[1]), a[2] + r * (b[2] - a[2])];
  }
  function cdc(ind, sex, months) {
    var t = CDC_LMS[ind][sex === 'P' ? 2 : 1], A = t.age;
    if (months < A[0] || months > A[A.length - 1]) return null;
    var i = 0; while (i < A.length - 2 && A[i + 1] < months) i++;
    var r = (months - A[i]) / (A[i + 1] - A[i]);
    return [t.L[i] + r * (t.L[i + 1] - t.L[i]), t.M[i] + r * (t.M[i + 1] - t.M[i]), t.S[i] + r * (t.S[i + 1] - t.S[i])];
  }
  var WHO_MAX_DAY = 1826; // 5 tahun 0 bulan

  /* ---------- klasifikasi ---------- */
  var C = { ok: 'ok', warn: 'warn', alert: 'alert', bad: 'bad', info: 'info' };
  function L(label, tone) { return { label: label, tone: tone }; }
  var classify = {
    // PMK 2/2020 - anak 0-60 bulan (z-score WHO)
    wfa: function (z) { return z < -3 ? L('BB sangat kurang', C.bad) : z < -2 ? L('BB kurang', C.alert) : z <= 1 ? L('BB normal', C.ok) : L('Risiko BB lebih', C.warn); },
    lfa: function (z) { return z < -3 ? L('Sangat pendek', C.bad) : z < -2 ? L('Pendek', C.alert) : z <= 3 ? L('Normal', C.ok) : L('Tinggi', C.warn); },
    wfl: function (z) {
      return z < -3 ? L('Gizi buruk', C.bad) : z < -2 ? L('Gizi kurang', C.alert) : z <= 1 ? L('Gizi baik', C.ok)
        : z <= 2 ? L('Berisiko gizi lebih', C.warn) : z <= 3 ? L('Gizi lebih', C.alert) : L('Obesitas', C.bad);
    },
    hcfa: function (z) { return z < -2 ? L('Mikrosefali', C.alert) : z > 2 ? L('Makrosefali', C.alert) : L('Normal', C.ok); },
    // IDAI - anak > 5 tahun (CDC 2000, persentil)
    cdcWfa: function () { return L('Informasi', C.info); },
    cdcHfa: function (z) { return z < -3 ? L('Sangat pendek', C.bad) : z < -2 ? L('Perawakan pendek', C.alert) : z > 2 ? L('Perawakan tinggi', C.warn) : L('Normal', C.ok); },
    cdcBmi: function (z, p) { return p < 5 ? L('Gizi kurang', C.alert) : p < 85 ? L('Gizi baik', C.ok) : p < 95 ? L('Berisiko gizi lebih', C.warn) : L('Obesitas', C.bad); },
    waterlow: function (v) { return v < 70 ? L('Gizi buruk', C.bad) : v < 90 ? L('Gizi kurang', C.alert) : v <= 110 ? L('Gizi baik', C.ok) : v <= 120 ? L('Gizi lebih (overweight)', C.warn) : L('Obesitas', C.bad); }
  };

  /* ---------- usia ---------- */
  function ageInfo(child, date) {
    var ad = days(child.lahir, date);
    var g = Number(child.gestasi) || 40, prem = g < 37;
    var corr = prem && ad < 731 ? ad - Math.round((40 - g) * 7) : null;
    return { days: ad, months: ad / MPD, ymd: ymd(child.lahir, date), corrDays: corr,
      corrYmd: corr !== null && corr >= 0 ? ymdFromDays(corr) : null, useDays: corr !== null ? corr : ad, premature: prem };
  }

  /* ---------- penilaian satu pengukuran ---------- */
  function assess(child, m) {
    var a = ageInfo(child, m.tgl), sex = child.jk, out = { age: a, ind: {} };
    if (a.days < 0) { out.error = 'Tanggal ukur sebelum tanggal lahir'; return out; }
    if (a.useDays < 0) { out.ref = 'WHO'; out.note = 'Belum mencapai usia cukup bulan (usia koreksi < 0). Kurva WHO berlaku mulai 40 minggu; untuk masa ini dokter biasanya memakai kurva Fenton.'; return out; }
    var day = a.useDays, isWHO = day <= WHO_MAX_DAY; out.ref = isWHO ? 'WHO' : 'CDC';
    var bb = m.bb, tb = m.tb, lk = m.lk;
    if (bb && tb) out.bmi = bb / Math.pow(tb / 100, 2);
    function put(key, val, lms, adj, cls, extra) {
      if (!lms || !val) return;
      var z = adj ? zAdj(val, lms[0], lms[1], lms[2]) : zLMS(val, lms[0], lms[1], lms[2]);
      var p = pct(z); out.ind[key] = Object.assign({ z: z, p: p, value: val }, cls(z, p), extra || {});
    }
    if (isWHO) {
      put('wfa', bb, who('wfa', sex, day), true, classify.wfa);
      put('lfa', tb, who('lfa', sex, day), false, classify.lfa);
      put('hcfa', lk, who('hcfa', sex, day), false, classify.hcfa);
      put('bfa', out.bmi, who('bfa', sex, day), true, classify.wfl);
      if (bb && tb) {
        var tab = day < 731 ? 'wfl' : 'wfh', key = Math.trunc(tb * 10 + 1e-6) / 10;
        var lo = who(tab, sex, key), hi = who(tab, sex, Math.min(key + 0.1, tab === 'wfl' ? 110 : 120)), r = (tb - key) / 0.1, lms = null;
        if (lo && hi) lms = [lo[0] + r * (hi[0] - lo[0]), lo[1] + r * (hi[1] - lo[1]), lo[2] + r * (hi[2] - lo[2])];
        put('wfl', bb, lms, true, classify.wfl, { by: tab });
      }
    } else {
      var mo = day / MPD;
      put('wfa', bb, cdc('wfa', sex, mo), false, classify.cdcWfa);
      put('lfa', tb, cdc('hfa', sex, mo), false, classify.cdcHfa);
      put('bfa', out.bmi, cdc('bfa', sex, mo), false, classify.cdcBmi);
      if (bb && tb) { // % BB ideal (Waterlow) memakai height-age CDC, sesuai pedoman IDAI
        var t = CDC_LMS.hfa[sex === 'P' ? 2 : 1], A = t.age, ha = null;
        for (var i = 0; i < A.length - 1; i++) if (tb >= t.M[i] && tb <= t.M[i + 1]) { ha = A[i] + (tb - t.M[i]) / (t.M[i + 1] - t.M[i]) * (A[i + 1] - A[i]); break; }
        if (ha !== null) {
          var bbi = cdc('wfa', sex, ha)[1], pv = bb / bbi * 100;
          out.ind.wfl = Object.assign({ value: bb, pctIdeal: pv, bbi: bbi, by: 'waterlow' }, classify.waterlow(pv));
        }
      }
    }
    return out;
  }

  /* ---------- kenaikan berat badan (0-12 bulan) ---------- */
  function weightGain(child, list, idx) {
    var cur = list[idx]; if (!cur || !cur.bb) return null;
    var best = null;
    for (var i = idx - 1; i >= 0; i--) {
      if (!list[i].bb) continue;
      var gap = days(list[i].tgl, cur.tgl);
      if (gap < 21) continue; if (gap > 45) break;
      if (!best || Math.abs(gap - 30.4) < Math.abs(best.gap - 30.4)) best = { m: list[i], gap: gap };
    }
    if (!best) return null;
    var a0 = ageInfo(child, best.m.tgl).useDays, a1 = ageInfo(child, cur.tgl).useDays;
    var mid = (a0 + a1) / 2 / MPD; if (mid >= 12) return null;
    var k = Math.min(11, Math.floor(mid)), lms = WINC[child.jk === 'P' ? 2 : 1][k];
    var g = (cur.bb - best.m.bb) * 1000, g30 = g * (MPD / best.gap); // disetarakan ke 1 bulan
    var z = zLMS(g30 + 400, lms[0], lms[1], lms[2]);
    var p5 = xLMS(-1.6449, lms[0], lms[1], lms[2]) - 400, p50 = lms[1] - 400;
    return { gram: g, gram30: g30, gap: best.gap, z: z, p: pct(z), p5: p5, p50: p50, interval: WINC_LABEL[k], low: z < -1.6449 };
  }

  /* ---------- turun memotong garis (BB/U) ---------- */
  function crossing(child, list, idx) {
    var cur = list[idx]; if (!cur || !cur.bb) return null;
    var zc = (assess(child, cur).ind.wfa || {}).z; if (zc === undefined) return null;
    var worst = null; // ambil penurunan terbesar dalam jendela 4-17 minggu terakhir
    for (var i = idx - 1; i >= 0; i--) {
      if (!list[i].bb) continue;
      var gap = days(list[i].tgl, cur.tgl); if (gap < 28) continue; if (gap > 120) break;
      var zp = (assess(child, list[i]).ind.wfa || {}).z; if (zp === undefined) continue;
      if (!worst || zp - zc > worst.drop) worst = { drop: zp - zc, zp: zp, from: list[i], gap: gap };
    }
    if (!worst) return null;
    worst.lines = [-3, -2, -1, 0, 1, 2, 3].filter(function (l) { return worst.zp >= l && zc < l; });
    // 1 "ruang persentil" ~ 0,67 SD (acuan RCPCH/NICE faltering growth)
    worst.flag = worst.drop >= 1.34 ? 'strong' : (worst.drop >= 0.67 || worst.lines.length >= 2) ? 'mild' : null;
    return worst;
  }

  /* ---------- jadwal ukur (IDAI) ---------- */
  function nextDue(child, lastDate) {
    var mo = days(child.lahir, lastDate) / MPD;
    var add = mo < 12 ? 30 : mo < 36 ? 91 : mo < 72 ? 182 : 365;
    var due = addDays(lastDate, add);
    return { date: due, inDays: days(today(), due), rule: mo < 12 ? 'tiap bulan (0-12 bln)' : mo < 36 ? 'tiap 3 bulan (1-3 th)' : mo < 72 ? 'tiap 6 bulan (3-6 th)' : 'tiap tahun (> 6 th)' };
  }

  /* ---------- kurva acuan untuk grafik ---------- */
  var ZL = [-3, -2, 0, 2, 3], PL = [3, 5, 15, 50, 85, 95, 97];
  function zFromP(p) { // invers CDF (Acklam), cukup untuk menggambar garis
    var q = p / 100, a = [-39.6968, 220.9461, -275.9285, 138.3578, -30.6648, 2.5066], b = [-54.4761, 161.5858, -155.6990, 66.8013, -13.2806],
      c = [-.007784894, -.3223965, -2.400758, -2.549732, 4.374664, 2.938164], dd = [.007784696, .3224671, 2.445134, 3.754409];
    if (q < .02425) { var t = Math.sqrt(-2 * Math.log(q)); return (((((c[0] * t + c[1]) * t + c[2]) * t + c[3]) * t + c[4]) * t + c[5]) / ((((dd[0] * t + dd[1]) * t + dd[2]) * t + dd[3]) * t + 1); }
    if (q > .97575) { var u = Math.sqrt(-2 * Math.log(1 - q)); return -(((((c[0] * u + c[1]) * u + c[2]) * u + c[3]) * u + c[4]) * u + c[5]) / ((((dd[0] * u + dd[1]) * u + dd[2]) * u + dd[3]) * u + 1); }
    var r = q - .5, s = r * r; return (((((a[0] * s + a[1]) * s + a[2]) * s + a[3]) * s + a[4]) * s + a[5]) * r / (((((b[0] * s + b[1]) * s + b[2]) * s + b[3]) * s + b[4]) * s + 1);
  }
  /** ind: wfa|lfa|wfl|bfa|hcfa ; ref: WHO|CDC ; opts.wfl: 'wfl'|'wfh' */
  function curves(ind, sex, ref, opts) {
    opts = opts || {};
    var lines = ref === 'WHO' ? ZL.map(function (z) { return { z: z, name: (z > 0 ? '+' : '') + z + ' SD' }; })
      : PL.map(function (p) { return { z: zFromP(p), name: 'P' + p }; });
    var xs = [], get;
    if (ref === 'WHO') {
      if (ind === 'wfl') {
        var tab = opts.wfl || 'wfl', a = tab === 'wfl' ? 45 : 65, b = tab === 'wfl' ? 110 : 120;
        for (var x = a; x <= b + 1e-9; x += 0.5) xs.push(+x.toFixed(1));
        get = function (x) { return who(tab, sex, x); };
      } else {
        var t = { wfa: 'wfa', lfa: 'lfa', hcfa: 'hcfa', bfa: 'bfa' }[ind];
        for (var dd = 0; dd <= WHO_MAX_DAY; dd += (dd < 92 ? 3 : 7)) xs.push(dd);
        if (xs[xs.length - 1] !== WHO_MAX_DAY) xs.push(WHO_MAX_DAY);
        get = function (dd) { return who(t, sex, dd); };
      }
    } else {
      var tc = { wfa: 'wfa', lfa: 'hfa', bfa: 'bfa' }[ind]; if (!tc) return [];
      for (var mo = 60; mo <= 240; mo += 1) xs.push(mo);
      get = function (mo) { return cdc(tc, sex, mo); };
    }
    return lines.map(function (ln) {
      return { name: ln.name, z: ln.z, pts: xs.map(function (x) {
        var l = get(x); if (!l) return null;
        var X = ref === 'WHO' ? (ind === 'wfl' ? x : x / MPD) : x / 12;
        return { x: X, y: xLMS(ln.z, l[0], l[1], l[2]) };
      }).filter(Boolean) };
    });
  }

  return { assess: assess, ageInfo: ageInfo, weightGain: weightGain, crossing: crossing, nextDue: nextDue,
    curves: curves, days: days, addDays: addDays, today: today, ymd: ymd, zLMS: zLMS, zAdj: zAdj, xLMS: xLMS,
    who: who, cdc: cdc, pct: pct, MPD: MPD, WHO_MAX_DAY: WHO_MAX_DAY };
})();
