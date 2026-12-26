'use strict';
/* ============================================================
   Pembuat Soal — aplikasi statis tanpa backend.
   Semua data tersimpan HANYA di localStorage perangkat pengguna.
   Tidak ada data contoh/seed: aplikasi mulai kosong.
   ============================================================ */

/* ---------------- Util umum ---------------- */
const uid = () =>
  'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const clone = (obj) => JSON.parse(JSON.stringify(obj));
const esc = (s) =>
  String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const letter = (i) => LETTERS[i] || String(i + 1);

/* RNG deterministik (mulberry32) agar pengacakan bisa diulang persis. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function shuffled(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
/* Acak tetapi jamin tidak sama persis dengan urutan asal (untuk kolom
   kanan menjodohkan, supaya jawaban tidak tampil berurutan). */
function shuffledNotIdentity(arr, rng) {
  if (arr.length < 2) return arr.slice();
  for (let attempt = 0; attempt < 12; attempt++) {
    const a = shuffled(arr, rng);
    if (a.some((v, i) => v !== arr[i])) return a;
  }
  const a = arr.slice();
  [a[0], a[1]] = [a[1], a[0]];
  return a;
}

/* ---------------- Model data ---------------- */
const TYPE_ORDER = ['pilgan', 'pilgan-kompleks', 'menjodohkan', 'isian-singkat', 'esai'];
const TYPE_LABEL = {
  pilgan: 'Pilihan Ganda',
  'pilgan-kompleks': 'Pilgan Kompleks',
  menjodohkan: 'Menjodohkan',
  'isian-singkat': 'Isian Singkat',
  esai: 'Esai / Uraian',
};
const TYPE_ICON = {
  pilgan: '☰',
  'pilgan-kompleks': '☑',
  menjodohkan: '🔗',
  'isian-singkat': '✎',
  esai: '📝',
};
const DEFAULT_SECTION_INSTRUCTION = {
  pilgan: 'Pilihlah satu jawaban yang paling tepat!',
  'pilgan-kompleks': 'Pilihlah jawaban yang benar (boleh lebih dari satu)!',
  menjodohkan: 'Jodohkan pernyataan di sebelah kiri dengan jawaban di sebelah kanan!',
  'isian-singkat': 'Isilah titik-titik berikut dengan jawaban yang tepat!',
  esai: 'Jawablah pertanyaan berikut dengan jelas dan benar!',
};

function blankKop() {
  return {
    id: uid(),
    templateName: 'Kop Sekolah',
    style: 'klasik',
    yayasan: '',
    sekolah: '',
    alamat: '',
    telepon: '',
    email: '',
    website: '',
    npsn: '',
    logoKiri: null,
    logoKanan: null,
  };
}
function blankOption() {
  return {id: uid(), text: '', image: null};
}
function blankQuestion(tipe) {
  const options = [blankOption(), blankOption(), blankOption(), blankOption()];
  return {
    id: uid(),
    tipe,
    text: '',
    image: null,
    imageCaption: '',
    imageSize: 'sedang',
    stimulusText: '',
    stimulusImage: null,
    score: 1,
    labels: {mapel: '', kelas: '', semester: '', topik: ''},
    options,
    correctId: options[0].id,
    correctIds: [],
    kompleksMode: 'multi', // 'multi' | 'benar-salah'
    statements: [
      {id: uid(), text: '', image: null, answer: true},
      {id: uid(), text: '', image: null, answer: false},
      {id: uid(), text: '', image: null, answer: true},
    ],
    pairs: [
      {id: uid(), left: '', leftImage: null, right: '', rightImage: null},
      {id: uid(), left: '', leftImage: null, right: '', rightImage: null},
      {id: uid(), left: '', leftImage: null, right: '', rightImage: null},
    ],
    answerKeyText: '',
    lines: 4,
  };
}
function blankExam() {
  return {
    judul: '',
    mapel: '',
    kelas: '',
    semester: '',
    tahunAjaran: '',
    hariTanggal: '',
    durasi: '',
    petunjuk: '',
    showIdentity: true,
    showScore: false,
    numbering: 'continuous', // 'continuous' | 'per-section'
    paper: 'A4', // 'A4' | 'F4'
    sectionInstructions: {},
    questions: [],
  };
}
function blankState() {
  const kop = blankKop();
  return {
    version: 1,
    kops: [kop],
    activeKopId: kop.id,
    exam: blankExam(),
    bank: [],
  };
}

/* ---------------- Penyimpanan lokal ---------------- */
const STORAGE_KEY = 'pembuat-soal-v1';
let state = blankState();
let storageWarningShown = false;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    const base = blankState();
    state = {
      version: 1,
      kops: Array.isArray(parsed.kops) && parsed.kops.length ? parsed.kops : base.kops,
      activeKopId: parsed.activeKopId || base.activeKopId,
      exam: Object.assign(blankExam(), parsed.exam || {}),
      bank: Array.isArray(parsed.bank) ? parsed.bank : [],
    };
    if (!state.kops.some((k) => k.id === state.activeKopId)) {
      state.activeKopId = state.kops[0].id;
    }
    if (!Array.isArray(state.exam.questions)) state.exam.questions = [];
  } catch (e) {
    /* data rusak -> mulai kosong, jangan sampai aplikasi tidak bisa dibuka */
    state = blankState();
  }
}
function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    const pill = document.getElementById('saved-pill');
    if (pill) pill.textContent = '● Tersimpan otomatis';
  } catch (e) {
    const pill = document.getElementById('saved-pill');
    if (pill) pill.textContent = '⚠ Penyimpanan penuh';
    if (!storageWarningShown) {
      storageWarningShown = true;
      toast(
        'Penyimpanan perangkat penuh. Hapus sebagian gambar/soal lama, atau ekspor bank soal sebagai cadangan.'
      );
    }
  }
}
function storageUsage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || '';
    return Math.round((raw.length * 2) / 1024); // perkiraan KB (UTF-16)
  } catch (e) {
    return 0;
  }
}
function activeKop() {
  return state.kops.find((k) => k.id === state.activeKopId) || state.kops[0];
}

/* ---------------- Pengelompokan, varian & kunci ----------------
   Kunci selalu mengacu ID pilihan/pernyataan/pasangan, bukan huruf
   tampilan, sehingga pengacakan tidak pernah merusak kunci. */
function groupQuestions(exam) {
  return TYPE_ORDER.map((tipe) => ({
    tipe,
    questions: exam.questions.filter((q) => q.tipe === tipe),
  })).filter((s) => s.questions.length > 0);
}

/* Membuat varian lembar soal.
   opts: {label, shuffleQuestions, shuffleOptions, seed}
   Untuk lembar biasa (tanpa acak), kolom kanan menjodohkan tetap
   diacak deterministik per soal agar tidak tampil sesuai urutan jawaban. */
function makeVariant(exam, opts) {
  const o = Object.assign(
    {label: '', shuffleQuestions: false, shuffleOptions: false, seed: 1},
    opts || {}
  );
  const rng = mulberry32(o.seed);
  let counter = 0;
  const sections = groupQuestions(exam).map((section, sIdx) => {
    let questions = section.questions.map((q) => clone(q));
    if (o.shuffleQuestions) questions = shuffled(questions, rng);
    questions = questions.map((q) => {
      if (o.shuffleOptions && (q.tipe === 'pilgan' || q.tipe === 'pilgan-kompleks')) {
        q.options = shuffled(q.options, rng);
        q.statements = shuffled(q.statements, rng);
      }
      if (q.tipe === 'menjodohkan') {
        const rightColumn = q.pairs.map((p) => ({
          pairId: p.id,
          text: p.right,
          image: p.rightImage,
        }));
        const matchRng = o.shuffleOptions ? rng : mulberry32(hashSeed(q.id));
        q.rightColumn = shuffledNotIdentity(rightColumn, matchRng);
      }
      counter += 1;
      q.displayNumber =
        exam.numbering === 'per-section'
          ? questions.indexOf(q) + 1
          : counter;
      return q;
    });
    /* penomoran per bagian dihitung ulang setelah urutan final */
    if (exam.numbering === 'per-section') {
      questions.forEach((q, i) => (q.displayNumber = i + 1));
    }
    return {
      tipe: section.tipe,
      title: 'Bagian ' + letter(sIdx) + '. ' + TYPE_LABEL[section.tipe],
      instruction:
        (exam.sectionInstructions && exam.sectionInstructions[section.tipe]) ||
        DEFAULT_SECTION_INSTRUCTION[section.tipe],
      questions,
    };
  });
  return {label: o.label, sections};
}

function questionKey(q) {
  switch (q.tipe) {
    case 'pilgan': {
      const idx = q.options.findIndex((op) => op.id === q.correctId);
      return idx >= 0 ? letter(idx) : '—';
    }
    case 'pilgan-kompleks': {
      if (q.kompleksMode === 'benar-salah') {
        return q.statements
          .map((s, i) => letter(i).toLowerCase() + '. ' + (s.answer ? 'B' : 'S'))
          .join(', ');
      }
      const letters = q.options
        .map((op, i) => (q.correctIds.includes(op.id) ? letter(i) : null))
        .filter(Boolean);
      return letters.length ? letters.join(', ') : '—';
    }
    case 'menjodohkan': {
      const right = q.rightColumn || q.pairs.map((p) => ({pairId: p.id}));
      return q.pairs
        .map((p, i) => {
          const idx = right.findIndex((r) => r.pairId === p.id);
          return i + 1 + ' → ' + (idx >= 0 ? letter(idx) : '—');
        })
        .join(', ');
    }
    case 'isian-singkat':
      return q.answerKeyText || '—';
    case 'esai':
      return q.answerKeyText || '(pedoman penskoran belum diisi)';
    default:
      return '—';
  }
}

function totalScore(exam) {
  return exam.questions.reduce((sum, q) => sum + (Number(q.score) || 0), 0);
}

/* Validasi sebelum ekspor/cetak kunci. Mengembalikan daftar masalah. */
function validateExam(exam) {
  const problems = [];
  if (!exam.questions.length) problems.push('Belum ada soal di ujian ini.');
  exam.questions.forEach((q, i) => {
    const n = 'Soal ' + (i + 1) + ' (' + TYPE_LABEL[q.tipe] + ')';
    if (!q.text.trim() && !q.image) problems.push(n + ': pertanyaan masih kosong.');
    if (q.tipe === 'pilgan') {
      const filled = q.options.filter((op) => op.text.trim() || op.image);
      if (filled.length < 2) problems.push(n + ': pilihan jawaban minimal dua.');
      if (!q.options.some((op) => op.id === q.correctId && (op.text.trim() || op.image)))
        problems.push(n + ': kunci jawaban belum ditandai pada pilihan yang terisi.');
    }
    if (q.tipe === 'pilgan-kompleks' && q.kompleksMode === 'multi') {
      if (!q.correctIds.length) problems.push(n + ': belum ada jawaban benar yang ditandai.');
    }
    if (q.tipe === 'menjodohkan') {
      if (q.pairs.some((p) => !p.left.trim() || !p.right.trim()))
        problems.push(n + ': ada pasangan menjodohkan yang belum lengkap.');
    }
    if (q.tipe === 'isian-singkat' && !q.answerKeyText.trim())
      problems.push(n + ': kunci jawaban belum diisi.');
  });
  return problems;
}

/* ---------------- Render kertas (pratinjau & cetak) ---------------- */
function imgTag(image, cls) {
  if (!image || !image.src) return '';
  return '<img class="' + (cls || '') + '" src="' + image.src + '" alt="">';
}
function kopHTML(kop) {
  const contact = [
    kop.telepon ? 'Telp. ' + kop.telepon : '',
    kop.email ? 'Email: ' + kop.email : '',
    kop.website ? 'Website: ' + kop.website : '',
    kop.npsn ? 'NPSN: ' + kop.npsn : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    '<div class="kop">' +
    '<div>' + imgTag(kop.logoKiri) + '</div>' +
    '<div>' +
    (kop.yayasan ? '<div class="yayasan">' + esc(kop.yayasan) + '</div>' : '') +
    '<div class="sekolah">' + esc(kop.sekolah || 'Nama Sekolah') + '</div>' +
    (kop.alamat ? '<div class="alamat">' + esc(kop.alamat) + '</div>' : '') +
    (contact ? '<div class="alamat">' + esc(contact) + '</div>' : '') +
    '</div>' +
    '<div>' + imgTag(kop.logoKanan) + '</div>' +
    '</div><div class="kop-line"></div>'
  );
}
function metaHTML(exam, variant) {
  const total = exam.questions.length;
  const cell = (label, value) =>
    '<tr><td style="width:34%">' + label + '</td><td>: ' + esc(value || '—') + '</td></tr>';
  return (
    '<table class="meta"><tr>' +
    '<td style="width:55%;padding:0;border:0"><table style="width:100%;border-collapse:collapse">' +
    cell('Mata Pelajaran', exam.mapel) +
    cell('Kelas / Semester', [exam.kelas, exam.semester].filter(Boolean).join(' / ')) +
    cell('Hari / Tanggal', exam.hariTanggal) +
    '</table></td>' +
    '<td style="padding:0;border:0"><table style="width:100%;border-collapse:collapse">' +
    cell('Waktu', exam.durasi) +
    cell('Jumlah Soal', total + ' butir') +
    cell('Paket', variant.label || '—') +
    '</table></td>' +
    '</tr></table>'
  );
}
function questionHTML(q, exam) {
  let html = '';
  if (q.stimulusText || q.stimulusImage) {
    html +=
      '<div class="stimulus">' +
      esc(q.stimulusText) +
      imgTag(q.stimulusImage, 'q-image ' + (q.imageSize || 'sedang')) +
      '</div>';
  }
  html +=
    '<div class="question"><div class="q-line"><div class="q-num-paper">' +
    q.displayNumber +
    '.</div><div><span class="q-text">' +
    esc(q.text) +
    '</span>' +
    (exam.showScore ? ' <span class="score-tag">(Skor: ' + (Number(q.score) || 0) + ')</span>' : '') +
    imgTag(q.image, 'q-image ' + (q.imageSize || 'sedang')) +
    (q.image && q.imageCaption
      ? '<div class="q-caption">' + esc(q.imageCaption) + '</div>'
      : '');

  if (q.tipe === 'pilgan' || (q.tipe === 'pilgan-kompleks' && q.kompleksMode === 'multi')) {
    const short =
      q.options.every((op) => !op.image && op.text.trim().length <= 30) &&
      q.options.length >= 4;
    html += '<div class="options' + (short ? ' two-col' : '') + '">';
    q.options.forEach((op, i) => {
      html +=
        '<div class="option"><div>' + letter(i) + '.</div><div>' +
        esc(op.text) + imgTag(op.image) + '</div></div>';
    });
    html += '</div>';
  } else if (q.tipe === 'pilgan-kompleks') {
    html += '<div class="statements">';
    q.statements.forEach((s, i) => {
      html +=
        '<div class="statement"><div>' + letter(i).toLowerCase() + '.</div><div>' +
        esc(s.text) + imgTag(s.image) + '</div><div>( B / S )</div></div>';
    });
    html += '</div>';
  } else if (q.tipe === 'menjodohkan') {
    const right = q.rightColumn || [];
    html += '<table class="matching">';
    q.pairs.forEach((p, i) => {
      const r = right[i] || {text: '', image: null};
      html +=
        '<tr><td class="left">(....) ' + (i + 1) + '. ' + esc(p.left) +
        imgTag(p.leftImage) +
        '</td><td>' + letter(i) + '. ' + esc(r.text) + imgTag(r.image) + '</td></tr>';
    });
    html += '</table>';
  } else if (q.tipe === 'isian-singkat') {
    html += '<div style="margin-top:.5em">Jawaban: <span class="fill-line"></span></div>';
  } else if (q.tipe === 'esai') {
    const lines = Math.max(1, Math.min(20, Number(q.lines) || 4));
    html += '<div class="answer-lines">' + '<div></div>'.repeat(lines) + '</div>';
  }
  html += '</div></div></div>';
  return html;
}

function paperHTML(exam, kop, variant, mode) {
  /* mode: 'student' | 'key' — kunci TIDAK pernah masuk mode student */
  const styleClass =
    kop.style === 'modern' ? ' kop-modern' : kop.style === 'minimal' ? ' kop-minimal' : '';
  let html =
    '<div class="paper' + (exam.paper === 'F4' ? ' f4' : '') + styleClass + '">' +
    kopHTML(kop);
  if (mode === 'key') {
    html +=
      '<div class="exam-title">Kunci Jawaban</div>' +
      '<div class="exam-subtitle">' +
      esc(exam.judul || 'Ujian') +
      (exam.mapel ? ' — ' + esc(exam.mapel) : '') +
      '</div>';
  } else {
    html +=
      '<div class="exam-title">' + esc(exam.judul || 'Penilaian / Ujian') + '</div>' +
      (exam.tahunAjaran
        ? '<div class="exam-subtitle">Tahun Pelajaran ' + esc(exam.tahunAjaran) + '</div>'
        : '<div class="exam-subtitle"></div>');
  }
  if (variant.label) {
    html += '<div class="package-label">PAKET ' + esc(variant.label) + '</div>';
  }
  html += metaHTML(exam, variant);
  if (mode === 'student') {
    if (exam.showIdentity) {
      html +=
        '<div class="identity"><div>Nama&nbsp;&nbsp;: ........................................................</div>' +
        '<div>No. Absen : ................</div>' +
        '<div>Kelas&nbsp;&nbsp;: ........................................................</div>' +
        '<div>Nilai&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;: ................</div></div>';
    }
    if (exam.petunjuk.trim()) {
      html += '<div class="instructions"><b>Petunjuk:</b> ' + esc(exam.petunjuk) + '</div>';
    }
    if (!exam.questions.length) {
      html +=
        '<div class="empty-paper">Belum ada soal.<br>Tambahkan soal lewat tombol tipe soal di editor.</div>';
    }
    variant.sections.forEach((section) => {
      html +=
        '<div class="section"><div class="section-title">' + esc(section.title) + '</div>' +
        '<div class="section-instruction">' + esc(section.instruction) + '</div>';
      section.questions.forEach((q) => (html += questionHTML(q, exam)));
      html += '</div>';
    });
  } else {
    variant.sections.forEach((section) => {
      html +=
        '<div class="section"><div class="section-title">' + esc(section.title) + '</div>' +
        '<table class="key-table"><tr><th style="width:12%">No.</th><th>Kunci Jawaban</th><th style="width:16%">Skor</th></tr>';
      section.questions.forEach((q) => {
        html +=
          '<tr><td>' + q.displayNumber + '</td><td>' + esc(questionKey(q)) +
          '</td><td>' + (Number(q.score) || 0) + '</td></tr>';
      });
      html += '</table></div>';
    });
    html += '<div class="total-score">Total Skor: ' + totalScore(exam) + '</div>';
  }
  html += '</div>';
  return html;
}

/* ---------------- ZIP (store) + DOCX ----------------
   Ditulis sendiri agar ekspor Word bekerja tanpa library/CDN
   dan tetap berfungsi offline. */
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();
function crc32(bytes) {
  let crc = -1;
  for (let i = 0; i < bytes.length; i++) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ bytes[i]) & 0xff];
  }
  return (crc ^ -1) >>> 0;
}
function zipStore(files) {
  /* files: [{name, data:Uint8Array}] -> Uint8Array arsip ZIP (tanpa kompresi) */
  const encoder = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  const push = (bytes) => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  files.forEach((file) => {
    const nameBytes = encoder.encode(file.name);
    const crc = crc32(file.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // flag UTF-8
    local.setUint16(8, 0, true); // metode store
    local.setUint32(14, crc, true);
    local.setUint32(18, file.data.length, true);
    local.setUint32(22, file.data.length, true);
    local.setUint16(26, nameBytes.length, true);
    const localOffset = offset;
    push(new Uint8Array(local.buffer));
    push(nameBytes);
    push(file.data);

    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, file.data.length, true);
    cen.setUint32(24, file.data.length, true);
    cen.setUint16(28, nameBytes.length, true);
    cen.setUint32(42, localOffset, true);
    central.push(new Uint8Array(cen.buffer), nameBytes);
  });
  const centralStart = offset;
  central.forEach(push);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, offset - centralStart, true);
  end.setUint32(16, centralStart, true);
  push(new Uint8Array(end.buffer));

  const out = new Uint8Array(offset);
  let pos = 0;
  chunks.forEach((c) => {
    out.set(c, pos);
    pos += c.length;
  });
  return out;
}

function dataUrlToBytes(dataUrl) {
  const match = /^data:image\/(\w+);base64,(.*)$/.exec(dataUrl || '');
  if (!match) return null;
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return {ext, bytes};
}

const xmlEsc = esc;
function docxRun(text, opts) {
  const o = opts || {};
  const props =
    (o.bold ? '<w:b/>' : '') +
    (o.italic ? '<w:i/>' : '') +
    (o.size ? '<w:sz w:val="' + o.size + '"/><w:szCs w:val="' + o.size + '"/>' : '') +
    (o.color ? '<w:color w:val="' + o.color + '"/>' : '');
  const parts = String(text == null ? '' : text).split('\n');
  const inner = parts
    .map((p, i) => (i ? '<w:br/>' : '') + '<w:t xml:space="preserve">' + xmlEsc(p) + '</w:t>')
    .join('');
  return '<w:r>' + (props ? '<w:rPr>' + props + '</w:rPr>' : '') + inner + '</w:r>';
}
function docxPara(runs, opts) {
  const o = opts || {};
  const pPr =
    (o.align ? '<w:jc w:val="' + o.align + '"/>' : '') +
    (o.spaceAfter != null ? '<w:spacing w:after="' + o.spaceAfter + '"/>' : '') +
    (o.indent ? '<w:ind w:left="' + o.indent + '"/>' : '') +
    (o.bottomBorder
      ? '<w:pBdr><w:bottom w:val="' + o.bottomBorder + '" w:sz="12" w:space="4" w:color="111111"/></w:pBdr>'
      : '');
  return '<w:p>' + (pPr ? '<w:pPr>' + pPr + '</w:pPr>' : '') + runs + '</w:p>';
}
function docxCell(content, opts) {
  const o = opts || {};
  const tcPr =
    (o.width ? '<w:tcW w:w="' + o.width + '" w:type="dxa"/>' : '') +
    (o.borders
      ? '<w:tcBorders>' +
        ['top', 'left', 'bottom', 'right']
          .map((s) => '<w:' + s + ' w:val="single" w:sz="6" w:color="666666"/>')
          .join('') +
        '</w:tcBorders>'
      : '');
  return '<w:tc>' + (tcPr ? '<w:tcPr>' + tcPr + '</w:tcPr>' : '') + content + '</w:tc>';
}
function docxTable(rows, widths) {
  const grid = widths
    ? '<w:tblGrid>' + widths.map((w) => '<w:gridCol w:w="' + w + '"/>').join('') + '</w:tblGrid>'
    : '';
  return (
    '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr>' + grid +
    rows.map((r) => '<w:tr>' + r.join('') + '</w:tr>').join('') +
    '</w:tbl>'
  );
}

/* Membangun .docx (bytes) dari varian lembar soal / kunci. */
function buildDocxBytes(exam, kop, variant, mode) {
  const media = [];
  const rels = [];
  let relCounter = 0;
  const EMU_PER_INCH = 914400;

  function imageRun(image, maxWidthInch) {
    if (!image || !image.src) return '';
    const parsed = dataUrlToBytes(image.src);
    if (!parsed) return '';
    relCounter += 1;
    const name = 'media/image' + relCounter + '.' + parsed.ext;
    media.push({name: 'word/' + name, data: parsed.bytes});
    const rid = 'rId' + relCounter;
    rels.push({rid, target: name});
    const w = image.w || 800;
    const h = image.h || 600;
    const widthInch = Math.min(maxWidthInch || 3.4, Math.max(0.7, w / 220));
    const cx = Math.round(widthInch * EMU_PER_INCH);
    const cy = Math.round(cx * (h / w));
    return (
      '<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">' +
      '<wp:extent cx="' + cx + '" cy="' + cy + '"/>' +
      '<wp:docPr id="' + relCounter + '" name="Gambar ' + relCounter + '"/>' +
      '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
      '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:nvPicPr><pic:cNvPr id="' + relCounter + '" name="image' + relCounter + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
      '<pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="' + rid + '"/>' +
      '<a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
      '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>' +
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
      '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
    );
  }

  const body = [];
  /* Kop dua logo */
  const contact = [
    kop.telepon ? 'Telp. ' + kop.telepon : '',
    kop.email ? 'Email: ' + kop.email : '',
    kop.website ? 'Website: ' + kop.website : '',
    kop.npsn ? 'NPSN: ' + kop.npsn : '',
  ].filter(Boolean).join(' · ');
  const kopCenter =
    (kop.yayasan ? docxPara(docxRun(kop.yayasan.toUpperCase(), {bold: true, size: 22}), {align: 'center', spaceAfter: 0}) : '') +
    docxPara(docxRun((kop.sekolah || 'Nama Sekolah').toUpperCase(), {bold: true, size: 34}), {align: 'center', spaceAfter: 0}) +
    (kop.alamat ? docxPara(docxRun(kop.alamat, {size: 20}), {align: 'center', spaceAfter: 0}) : '') +
    (contact ? docxPara(docxRun(contact, {size: 20}), {align: 'center', spaceAfter: 0}) : '');
  body.push(
    docxTable(
      [[
        docxCell(docxPara(imageRun(kop.logoKiri, 1.15), {align: 'center'}), {width: 1700}),
        docxCell(kopCenter, {width: 5600}),
        docxCell(docxPara(imageRun(kop.logoKanan, 1.15), {align: 'center'}), {width: 1700}),
      ]],
      [1700, 5600, 1700]
    )
  );
  body.push(docxPara('', {bottomBorder: kop.style === 'minimal' ? 'single' : 'double', spaceAfter: 160}));

  if (mode === 'key') {
    body.push(docxPara(docxRun('KUNCI JAWABAN', {bold: true, size: 30}), {align: 'center', spaceAfter: 20}));
    body.push(docxPara(docxRun((exam.judul || 'Ujian') + (exam.mapel ? ' — ' + exam.mapel : ''), {bold: true, size: 24}), {align: 'center', spaceAfter: 140}));
  } else {
    body.push(docxPara(docxRun((exam.judul || 'Penilaian / Ujian').toUpperCase(), {bold: true, size: 28}), {align: 'center', spaceAfter: 20}));
    if (exam.tahunAjaran) {
      body.push(docxPara(docxRun('TAHUN PELAJARAN ' + exam.tahunAjaran, {bold: true, size: 23}), {align: 'center', spaceAfter: 140}));
    }
  }
  if (variant.label) {
    body.push(docxPara(docxRun('PAKET ' + variant.label, {bold: true, size: 26}), {align: 'center', spaceAfter: 140}));
  }

  const metaRows = [
    ['Mata Pelajaran', exam.mapel, 'Waktu', exam.durasi],
    ['Kelas / Semester', [exam.kelas, exam.semester].filter(Boolean).join(' / '), 'Jumlah Soal', exam.questions.length + ' butir'],
    ['Hari / Tanggal', exam.hariTanggal, 'Paket', variant.label || '—'],
  ];
  body.push(
    docxTable(
      metaRows.map((r) => [
        docxCell(docxPara(docxRun(r[0], {size: 21})), {width: 2100, borders: true}),
        docxCell(docxPara(docxRun(': ' + (r[1] || '—'), {size: 21})), {width: 2600, borders: true}),
        docxCell(docxPara(docxRun(r[2], {size: 21})), {width: 1900, borders: true}),
        docxCell(docxPara(docxRun(': ' + (r[3] || '—'), {size: 21})), {width: 2400, borders: true}),
      ]),
      [2100, 2600, 1900, 2400]
    )
  );
  body.push(docxPara('', {spaceAfter: 80}));

  if (mode === 'student') {
    if (exam.showIdentity) {
      body.push(docxPara(docxRun('Nama : ............................................................    No. Absen : ................', {size: 22}), {spaceAfter: 40}));
      body.push(docxPara(docxRun('Kelas : ............................................................    Nilai : ................', {size: 22}), {spaceAfter: 140}));
    }
    if (exam.petunjuk.trim()) {
      body.push(docxPara(docxRun('Petunjuk: ', {bold: true, size: 22}) + docxRun(exam.petunjuk, {size: 22}), {spaceAfter: 180}));
    }
    variant.sections.forEach((section) => {
      body.push(docxPara(docxRun(section.title.toUpperCase(), {bold: true, size: 24}), {spaceAfter: 30}));
      body.push(docxPara(docxRun(section.instruction, {italic: true, size: 22}), {spaceAfter: 120}));
      section.questions.forEach((q) => {
        if (q.stimulusText || q.stimulusImage) {
          if (q.stimulusText) body.push(docxPara(docxRun(q.stimulusText, {size: 22}), {indent: 500, spaceAfter: 60}));
          if (q.stimulusImage) body.push(docxPara(imageRun(q.stimulusImage, 3.6), {align: 'center', spaceAfter: 80}));
        }
        body.push(
          docxPara(
            docxRun(q.displayNumber + '. ', {bold: true, size: 23}) +
              docxRun(q.text, {size: 23}) +
              (exam.showScore ? docxRun(' (Skor: ' + (Number(q.score) || 0) + ')', {size: 19, color: '444444'}) : ''),
            {spaceAfter: 50}
          )
        );
        if (q.image) {
          const maxW = q.imageSize === 'kecil' ? 2.1 : q.imageSize === 'besar' ? 4.8 : 3.4;
          body.push(docxPara(imageRun(q.image, maxW), {align: 'center', spaceAfter: 40}));
          if (q.imageCaption) body.push(docxPara(docxRun(q.imageCaption, {italic: true, size: 19}), {align: 'center', spaceAfter: 80}));
        }
        if (q.tipe === 'pilgan' || (q.tipe === 'pilgan-kompleks' && q.kompleksMode === 'multi')) {
          q.options.forEach((op, i) => {
            body.push(docxPara(docxRun(letter(i) + '. ', {size: 22}) + docxRun(op.text, {size: 22}), {indent: 700, spaceAfter: 30}));
            if (op.image) body.push(docxPara(imageRun(op.image, 2.2), {indent: 700, spaceAfter: 60}));
          });
        } else if (q.tipe === 'pilgan-kompleks') {
          q.statements.forEach((s, i) => {
            body.push(docxPara(docxRun(letter(i).toLowerCase() + '. ', {size: 22}) + docxRun(s.text, {size: 22}) + docxRun('   ( B / S )', {size: 22}), {indent: 700, spaceAfter: 30}));
            if (s.image) body.push(docxPara(imageRun(s.image, 2.2), {indent: 700, spaceAfter: 60}));
          });
        } else if (q.tipe === 'menjodohkan') {
          const right = q.rightColumn || [];
          body.push(
            docxTable(
              q.pairs.map((p, i) => {
                const r = right[i] || {text: '', image: null};
                return [
                  docxCell(
                    docxPara(docxRun('(....) ' + (i + 1) + '. ' + p.left, {size: 22})) +
                      (p.leftImage ? docxPara(imageRun(p.leftImage, 1.9)) : ''),
                    {width: 4600}
                  ),
                  docxCell(
                    docxPara(docxRun(letter(i) + '. ' + r.text, {size: 22})) +
                      (r.image ? docxPara(imageRun(r.image, 1.9)) : ''),
                    {width: 4400}
                  ),
                ];
              }),
              [4600, 4400]
            )
          );
        } else if (q.tipe === 'isian-singkat') {
          body.push(docxPara(docxRun('Jawaban: ................................................................', {size: 22}), {indent: 500, spaceAfter: 60}));
        } else if (q.tipe === 'esai') {
          const lines = Math.max(1, Math.min(20, Number(q.lines) || 4));
          for (let i = 0; i < lines; i++) {
            body.push(docxPara(docxRun('........................................................................................................................', {size: 22, color: '888888'}), {indent: 500, spaceAfter: 160}));
          }
        }
        body.push(docxPara('', {spaceAfter: 120}));
      });
    });
  } else {
    variant.sections.forEach((section) => {
      body.push(docxPara(docxRun(section.title.toUpperCase(), {bold: true, size: 24}), {spaceAfter: 80}));
      const rows = [
        [
          docxCell(docxPara(docxRun('No.', {bold: true, size: 22})), {width: 1100, borders: true}),
          docxCell(docxPara(docxRun('Kunci Jawaban', {bold: true, size: 22})), {width: 6400, borders: true}),
          docxCell(docxPara(docxRun('Skor', {bold: true, size: 22})), {width: 1500, borders: true}),
        ],
      ];
      section.questions.forEach((q) => {
        rows.push([
          docxCell(docxPara(docxRun(String(q.displayNumber), {size: 22})), {width: 1100, borders: true}),
          docxCell(docxPara(docxRun(questionKey(q), {size: 22})), {width: 6400, borders: true}),
          docxCell(docxPara(docxRun(String(Number(q.score) || 0), {size: 22})), {width: 1500, borders: true}),
        ]);
      });
      body.push(docxTable(rows, [1100, 6400, 1500]));
      body.push(docxPara('', {spaceAfter: 160}));
    });
    body.push(docxPara(docxRun('Total Skor: ' + totalScore(exam), {bold: true, size: 24}), {align: 'right'}));
  }

  const isF4 = exam.paper === 'F4';
  const pageW = isF4 ? 12189 : 11906; // twips: F4 215mm, A4 210mm
  const pageH = isF4 ? 18709 : 16838; // F4 330mm, A4 297mm
  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:body>' + body.join('') +
    '<w:sectPr><w:pgSz w:w="' + pageW + '" w:h="' + pageH + '"/>' +
    '<w:pgMar w:top="900" w:right="1000" w:bottom="900" w:left="1000"/></w:sectPr>' +
    '</w:body></w:document>';
  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr>' +
    '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>' +
    '<w:sz w:val="23"/><w:szCs w:val="23"/>' +
    '</w:rPr></w:rPrDefault></w:docDefaults></w:styles>';
  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Default Extension="png" ContentType="image/png"/>' +
    '<Default Extension="jpg" ContentType="image/jpeg"/>' +
    '<Default Extension="jpeg" ContentType="image/jpeg"/>' +
    '<Default Extension="webp" ContentType="image/webp"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '</Types>';
  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';
  const docRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    rels
      .map(
        (r) =>
          '<Relationship Id="' + r.rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="' + r.target + '"/>'
      )
      .join('') +
    '</Relationships>';

  const encoder = new TextEncoder();
  return zipStore([
    {name: '[Content_Types].xml', data: encoder.encode(contentTypes)},
    {name: '_rels/.rels', data: encoder.encode(rootRels)},
    {name: 'word/document.xml', data: encoder.encode(documentXml)},
    {name: 'word/styles.xml', data: encoder.encode(stylesXml)},
    {name: 'word/_rels/document.xml.rels', data: encoder.encode(docRels)},
    ...media,
  ]);
}

/* ---------------- Antarmuka ---------------- */
/* Ikon garis sederhana, gaya sama dengan versi Muse. */
const ICON_PATHS = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  bank: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  ujian: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  kop: '<path d="M3 21h18"/><path d="M5 21V8l7-5 7 5v13"/><path d="M9 21v-6h6v6"/><path d="M12 8h.01"/>',
  paket: '<path d="M16 3h5v5"/><path d="M4 20L21 3"/><path d="M21 16v5h-5"/><path d="M15 15l6 6"/><path d="M4 4l5 5"/>',
  pengaturan: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.01a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55h.01a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.01a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/>',
  printer: '<path d="M6 9V3h12v6"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="m9 15 2 2 4-4"/>',
};
function icon(name, size) {
  return (
    '<svg class="svg-ico" width="' + (size || 22) + '" height="' + (size || 22) +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    (ICON_PATHS[name] || '') + '</svg>'
  );
}

let currentView = 'dashboard';
let previewZoom = 100;
let expandedQid = null;
let packageCount = 4;
let packageSeed = Math.floor(Math.random() * 1e9);
let packages = []; // [{label, variant}] — hanya di memori, dibuat ulang dari seed
let bankSearch = '';
let bankFilter = {mapel: '', kelas: '', semester: '', tipe: ''};
let bankSelected = new Set();

const NAV = [
  {id: 'dashboard', label: 'Dashboard', short: 'Dashboard', icon: 'dashboard'},
  {id: 'bank', label: 'Bank Soal', short: 'Bank Soal', icon: 'bank'},
  {id: 'ujian', label: 'Buat Ujian', short: 'Buat Ujian', icon: 'ujian'},
  {id: 'kop', label: 'Kop Sekolah', short: 'Kop', icon: 'kop'},
  {id: 'paket', label: 'Paket Acak', short: 'Paket', icon: 'paket'},
  {id: 'pengaturan', label: 'Pengaturan', short: 'Lainnya', icon: 'pengaturan'},
];

function toast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => el.classList.remove('show'), 4200);
}

function render() {
  const app = document.getElementById('app');
  const exam = state.exam;
  const title =
    currentView === 'ujian'
      ? 'Buat Ujian' + (exam.mapel ? ' — ' + exam.mapel : '') + (exam.kelas ? ' ' + exam.kelas : '')
      : NAV.find((n) => n.id === currentView).label;
  app.innerHTML =
    '<div class="layout">' +
    '<aside class="sidebar">' +
    '<div class="brand"><div class="brand-logo">' + icon('doc', 27) + '</div><div>' +
    '<div class="brand-name">Pembuat <span>Soal</span></div>' +
    '<div class="brand-sub">Ujian Lebih Cepat</div></div></div>' +
    NAV.map(
      (n) =>
        '<button class="nav-btn' + (currentView === n.id ? ' active' : '') +
        '" data-action="nav" data-view="' + n.id + '"><span class="ico">' + icon(n.icon, 23) +
        '</span>' + n.label + '</button>'
    ).join('') +
    '<div class="sidebar-foot">' +
    '<div class="foot-title">' + icon('printer', 21) + ' Siap mencetak?</div>' +
    '<p>Lembar soal, kunci jawaban, dan paket acak siap dicetak kapan saja.</p>' +
    '<button class="btn foot-btn" data-action="nav" data-view="ujian">Buat Ujian &rarr;</button>' +
    '<p class="foot-note">Data tersimpan hanya di perangkat ini.</p></div>' +
    '</aside>' +
    '<div class="main">' +
    '<header class="topbar"><h1>' + esc(title) + '</h1>' +
    '<span class="saved-pill" id="saved-pill">● Tersimpan otomatis</span>' +
    '<div class="spacer"></div>' +
    (currentView === 'ujian'
      ? '<button class="btn" data-action="export-word">' + icon('doc', 19) + ' Ekspor Word</button>' +
        '<button class="btn primary" data-action="print-student">' + icon('printer', 19) + ' Cetak PDF</button>'
      : '') +
    '</header>' +
    '<main class="content">' + viewHTML() + '</main>' +
    '</div></div>' +
    '<nav class="bottom-nav">' +
    NAV.map(
      (n) =>
        '<button class="' + (currentView === n.id ? 'active' : '') +
        '" data-action="nav" data-view="' + n.id + '"><span class="ico">' + icon(n.icon, 22) +
        '</span>' + n.short + '</button>'
    ).join('') +
    '</nav>';
}

function viewHTML() {
  switch (currentView) {
    case 'dashboard': return dashboardViewHTML();
    case 'kop': return kopViewHTML();
    case 'bank': return bankViewHTML();
    case 'paket': return paketViewHTML();
    case 'pengaturan': return settingsViewHTML();
    default: return ujianViewHTML();
  }
}


/* ----- Tampilan: Dashboard ----- */
function examHasContent(exam) {
  return Boolean(
    exam.questions.length ||
      [exam.judul, exam.mapel, exam.kelas, exam.semester, exam.tahunAjaran]
        .some((v) => String(v || '').trim())
  );
}
function kopHasContent(kop) {
  return Boolean(
    kop.logoKiri || kop.logoKanan ||
      [kop.yayasan, kop.sekolah, kop.alamat, kop.telepon, kop.email, kop.website, kop.npsn]
        .some((v) => String(v || '').trim())
  );
}
function dashboardViewHTML() {
  const exam = state.exam;
  const hasExam = examHasContent(exam);
  const stats = [
    {icon: 'ujian', num: hasExam ? 1 : 0, label: 'Ujian', view: 'ujian'},
    {icon: 'bank', num: state.bank.length, label: 'Bank Soal', view: 'bank'},
    {
      icon: 'kop',
      num: state.kops.filter(kopHasContent).length,
      label: 'Kop Sekolah',
      view: 'kop',
    },
  ];
  let html = '<div class="stat-grid">' + stats.map((st) =>
    '<button class="stat-card" data-action="nav" data-view="' + st.view + '">' +
    '<span class="stat-ico">' + icon(st.icon, 26) + '</span>' +
    '<span class="stat-num">' + st.num + '</span>' +
    '<span class="stat-label">' + st.label + '</span></button>'
  ).join('') + '</div>';

  html +=
    '<section class="card dash-list"><div class="row" style="justify-content:space-between">' +
    '<div><h2>Ujian Saya</h2><p class="hint">Ujian yang sedang Anda susun di perangkat ini.</p></div>' +
    '<button class="btn primary" data-action="new-exam">＋ Buat Ujian Baru</button></div>' +
    '<div style="height:16px"></div>';

  if (!hasExam) {
    html +=
      '<div class="empty"><div class="big">📝</div><h3>Belum ada ujian</h3>' +
      '<p>Buat ujian pertama Anda: atur kop sekolah, tambah soal,<br>lalu cetak atau ekspor ke Word.</p>' +
      '<div style="height:16px"></div>' +
      '<button class="btn primary" data-action="new-exam">＋ Buat Ujian Baru</button></div>';
  } else {
    const meta = [exam.mapel, exam.kelas ? 'Kelas ' + exam.kelas : '', exam.semester]
      .filter(Boolean).join(' · ');
    html +=
      '<button class="exam-row" data-action="nav" data-view="ujian">' +
      '<span class="exam-ico">' + icon('ujian', 24) + '</span>' +
      '<span class="exam-main"><span class="exam-title">' +
      esc(exam.judul || 'Ujian tanpa judul') + '</span>' +
      '<span class="exam-meta">' + esc(meta || 'Belum ada keterangan') + '</span></span>' +
      '<span class="badge">' + exam.questions.length + ' soal</span>' +
      '<span class="badge gray">Skor ' + totalScore(exam) + '</span>' +
      '<span class="exam-arrow">&rsaquo;</span></button>';
  }
  html += '</section>';
  return html;
}

/* ----- Tampilan: Buat Ujian ----- */
function fieldHTML(label, bind, value, placeholder, type) {
  return (
    '<div class="field"><label>' + label + '</label>' +
    '<input type="' + (type || 'text') + '" data-bind="' + bind + '" value="' + esc(value) +
    '" placeholder="' + esc(placeholder || '') + '"></div>'
  );
}
function ujianViewHTML() {
  const exam = state.exam;
  const sections = groupQuestions(exam);
  let html = '<div class="ujian-grid"><div class="editor-col">';

  html +=
    '<section class="card"><h2>Data Ujian</h2>' +
    '<p class="hint">Kop yang dipakai: <b>' + esc(activeKop().sekolah || activeKop().templateName) +
    '</b> — ubah di menu Kop Sekolah.</p><div style="height:14px"></div>' +
    '<div class="grid2">' +
    fieldHTML('Judul ujian', 'exam.judul', exam.judul, 'mis. Penilaian Tengah Semester') +
    fieldHTML('Mata pelajaran', 'exam.mapel', exam.mapel, 'mis. Matematika') +
    fieldHTML('Kelas', 'exam.kelas', exam.kelas, 'mis. VII') +
    fieldHTML('Semester', 'exam.semester', exam.semester, 'mis. Ganjil') +
    fieldHTML('Tahun ajaran', 'exam.tahunAjaran', exam.tahunAjaran, 'mis. 2026/2027') +
    fieldHTML('Hari / tanggal', 'exam.hariTanggal', exam.hariTanggal, 'mis. Senin, 12 Januari 2027') +
    fieldHTML('Alokasi waktu', 'exam.durasi', exam.durasi, 'mis. 90 menit') +
    '<div class="field"><label>Ukuran kertas</label><select data-bind="exam.paper">' +
    '<option value="A4"' + (exam.paper === 'A4' ? ' selected' : '') + '>A4</option>' +
    '<option value="F4"' + (exam.paper === 'F4' ? ' selected' : '') + '>F4 / Folio</option>' +
    '</select></div>' +
    '</div><div style="height:14px"></div>' +
    '<div class="field"><label>Petunjuk pengerjaan (opsional)</label>' +
    '<textarea data-bind="exam.petunjuk" rows="2" placeholder="mis. Kerjakan soal yang mudah terlebih dahulu. Dilarang menggunakan kalkulator.">' +
    esc(exam.petunjuk) + '</textarea></div>' +
    '<div style="height:14px"></div><div class="row" style="gap:26px">' +
    '<label class="check"><input type="checkbox" data-bind="exam.showIdentity"' +
    (exam.showIdentity ? ' checked' : '') + '> Kolom identitas siswa</label>' +
    '<label class="check"><input type="checkbox" data-bind="exam.showScore"' +
    (exam.showScore ? ' checked' : '') + '> Tampilkan skor di lembar siswa</label>' +
    '<label class="check">Penomoran: <select data-bind="exam.numbering" style="border:1px solid #cbd5e1;border-radius:9px;padding:7px 9px">' +
    '<option value="continuous"' + (exam.numbering === 'continuous' ? ' selected' : '') + '>Menyambung</option>' +
    '<option value="per-section"' + (exam.numbering === 'per-section' ? ' selected' : '') + '>Per bagian</option>' +
    '</select></label></div>' +
    (sections.length
      ? '<div style="height:16px"></div>' + sections.map((s) =>
          '<div class="field" style="margin-bottom:10px"><label>Petunjuk bagian ' +
          TYPE_LABEL[s.tipe] + '</label><input type="text" data-bind="section.' + s.tipe +
          '" value="' + esc(exam.sectionInstructions[s.tipe] || '') +
          '" placeholder="' + esc(DEFAULT_SECTION_INSTRUCTION[s.tipe]) + '"></div>'
        ).join('')
      : '') +
    '</section>';

  html +=
    '<div class="type-bar"><div class="type-tabs">' +
    TYPE_ORDER.map(
      (t, i) =>
        '<button class="type-tab' + (i === 0 ? ' first' : '') +
        '" data-action="add-question" data-tipe="' + t + '" title="Tambah soal ' +
        TYPE_LABEL[t] + '">' + TYPE_ICON[t] + ' ' +
        TYPE_LABEL[t].replace('Pilihan Ganda', 'Pilgan').replace('Esai / Uraian', 'Esai') +
        '</button>'
    ).join('') +
    '</div><p class="type-hint">Ketuk tipe soal untuk menambah soal baru.</p></div>';

  if (!exam.questions.length) {
    html +=
      '<div class="empty"><div class="big">📝</div><h3>Belum ada soal</h3>' +
      '<p>Tambahkan soal pertama lewat tombol tipe soal di atas,<br>atau ambil dari Bank Soal.</p>' +
      '<div style="height:16px"></div><button class="btn" data-action="nav" data-view="bank">🗂️ Buka Bank Soal</button></div>';
  } else {
    const ordered = [];
    sections.forEach((s) => s.questions.forEach((q) => ordered.push(q)));
    ordered.forEach((q, i) => {
      html += questionCardHTML(q, i + 1);
    });
    html +=
      '<section class="card"><div class="row" style="justify-content:space-between">' +
      '<div><h2>Total: ' + exam.questions.length + ' soal · Skor ' + totalScore(exam) + '</h2>' +
      '<p class="hint">Kunci jawaban tidak ikut tercetak di lembar siswa.</p></div>' +
      '<div class="row"><button class="btn" data-action="export-word-key">📄 Word Kunci</button>' +
      '<button class="btn" data-action="print-key">🔑 Cetak Kunci</button>' +
      '<button class="btn primary" data-action="print-student">🖨️ Cetak / PDF</button></div>' +
      '</div></section>';
  }
  html += '</div>'; // editor-col

  html +=
    '<div class="preview-col"><div class="preview-head">' +
    '<span class="preview-eye">' + icon('eye', 24) + '</span>' +
    '<div><h2>Pratinjau ' + exam.paper + '</h2>' +
    '<div class="preview-sub">Tampilan cetak soal</div></div>' +
    '<div class="spacer" style="flex:1"></div>' +
    '<div class="zoom-pill"><button data-action="preview-zoom" data-dir="-10" title="Perkecil">&minus;</button>' +
    '<span>' + previewZoom + '%</span>' +
    '<button data-action="preview-zoom" data-dir="10" title="Perbesar">+</button></div>' +
    '<button class="btn small" data-action="print-key">Kunci</button></div>' +
    '<div class="preview-scroll" id="preview-scroll">' + previewHTML() + '</div></div>';

  html += '</div>'; // ujian-grid
  return html;
}
function previewHTML() {
  return (
    '<div class="preview-zoom" style="width:' + previewZoom + '%">' +
    paperHTML(state.exam, activeKop(), makeVariant(state.exam, {}), 'student') +
    '</div>'
  );
}
function refreshPreview() {
  const el = document.getElementById('preview-scroll');
  if (el) el.innerHTML = previewHTML();
}

function imageToolsHTML(qid, field, image, label) {
  return (
    '<div class="img-tools">' +
    (image
      ? '<img class="thumb" src="' + image.src + '" alt="">' +
        '<button class="btn small" data-action="pick-image" data-qid="' + qid + '" data-field="' + field + '">Ganti gambar</button>' +
        '<button class="btn small danger" data-action="remove-image" data-qid="' + qid + '" data-field="' + field + '">Hapus</button>'
      : '<button class="btn small" data-action="pick-image" data-qid="' + qid + '" data-field="' + field + '">🖼️ ' + (label || 'Tambah gambar') + '</button>') +
    '</div>'
  );
}

function questionCardHTML(q, displayNum) {
  const expanded = expandedQid === q.id;
  const snippet = q.text.trim().slice(0, 80) || '(pertanyaan belum diisi)';
  let html =
    '<article class="q-card"><div class="q-head" data-action="toggle-question" data-qid="' + q.id + '">' +
    '<div class="q-num">' + displayNum + '</div>' +
    '<div style="flex:1;min-width:0"><span class="q-title">Soal ' + displayNum + '</span> ' +
    '<span class="badge">' + TYPE_LABEL[q.tipe] + '</span>' +
    '<div class="q-snippet">' + esc(snippet) + '</div></div>' +
    '<button class="icon-btn" title="Geser ke atas" data-action="move-question" data-dir="-1" data-qid="' + q.id + '">↑</button>' +
    '<button class="icon-btn" title="Geser ke bawah" data-action="move-question" data-dir="1" data-qid="' + q.id + '">↓</button>' +
    '<button class="icon-btn" title="Duplikat" data-action="duplicate-question" data-qid="' + q.id + '">⧉</button>' +
    '<button class="icon-btn danger" title="Hapus soal" data-action="delete-question" data-qid="' + q.id + '">🗑</button>' +
    '<span style="color:var(--muted)">' + (expanded ? '▾' : '▸') + '</span></div>';

  html += '<div class="q-body"' + (expanded ? '' : ' hidden') + '>';
  /* Stimulus bersama (opsional) */
  html +=
    '<div class="field"><label>Stimulus / bacaan pengantar (opsional, tampil di atas soal)</label>' +
    '<textarea data-qbind="stimulusText" data-qid="' + q.id + '" rows="2" placeholder="Teks bacaan atau keterangan gambar stimulus...">' +
    esc(q.stimulusText) + '</textarea></div>' +
    imageToolsHTML(q.id, 'stimulusImage', q.stimulusImage, 'Gambar stimulus');

  html +=
    '<div class="field"><label>Pertanyaan</label>' +
    '<textarea data-qbind="text" data-qid="' + q.id + '" rows="3" placeholder="Tulis pertanyaan di sini...">' +
    esc(q.text) + '</textarea></div>' +
    imageToolsHTML(q.id, 'image', q.image, 'Gambar soal');
  if (q.image) {
    html +=
      '<div class="grid2">' +
      '<div class="field"><label>Keterangan gambar</label><input type="text" data-qbind="imageCaption" data-qid="' + q.id + '" value="' + esc(q.imageCaption) + '" placeholder="mis. Gambar segitiga ABC"></div>' +
      '<div class="field"><label>Ukuran gambar</label><select data-qbind="imageSize" data-qid="' + q.id + '">' +
      ['kecil', 'sedang', 'besar'].map((s) =>
        '<option value="' + s + '"' + (q.imageSize === s ? ' selected' : '') + '>' +
        s[0].toUpperCase() + s.slice(1) + '</option>').join('') +
      '</select></div></div>';
  }

  if (q.tipe === 'pilgan' || q.tipe === 'pilgan-kompleks') {
    if (q.tipe === 'pilgan-kompleks') {
      html +=
        '<div class="field"><label>Mode pilgan kompleks</label>' +
        '<select data-qbind="kompleksMode" data-qid="' + q.id + '">' +
        '<option value="multi"' + (q.kompleksMode === 'multi' ? ' selected' : '') + '>Beberapa jawaban benar</option>' +
        '<option value="benar-salah"' + (q.kompleksMode === 'benar-salah' ? ' selected' : '') + '>Benar / Salah per pernyataan</option>' +
        '</select></div>';
    }
    if (q.tipe === 'pilgan' || q.kompleksMode === 'multi') {
      html += '<div><b>' + (q.tipe === 'pilgan' ? 'Pilihan jawaban — tandai satu kunci' : 'Pilihan jawaban — tandai semua yang benar') + '</b></div>';
      q.options.forEach((op, i) => {
        const isKey =
          q.tipe === 'pilgan' ? q.correctId === op.id : q.correctIds.includes(op.id);
        html +=
          '<div class="opt-row' + (isKey ? ' is-key' : '') + '">' +
          '<div class="opt-letter">' + letter(i) + '</div>' +
          '<div class="opt-main"><input type="text" data-obind="text" data-qid="' + q.id +
          '" data-oid="' + op.id + '" value="' + esc(op.text) + '" placeholder="Pilihan ' + letter(i) + '">' +
          imageToolsHTML(q.id, 'option:' + op.id, op.image, 'Gambar pilihan') +
          '</div>' +
          '<button class="key-toggle' + (isKey ? ' on' : '') + '" data-action="toggle-key" data-qid="' + q.id + '" data-oid="' + op.id + '">' +
          (isKey ? '✓ Kunci' : 'Jadikan kunci') + '</button>' +
          '<button class="icon-btn danger" title="Hapus pilihan" data-action="delete-option" data-qid="' + q.id + '" data-oid="' + op.id + '">✕</button>' +
          '</div>';
      });
      html += '<div><button class="btn small" data-action="add-option" data-qid="' + q.id + '">＋ Tambah pilihan</button></div>';
    } else {
      html += '<div><b>Pernyataan — tentukan Benar atau Salah</b></div>';
      q.statements.forEach((s, i) => {
        html +=
          '<div class="opt-row"><div class="opt-letter">' + letter(i).toLowerCase() + '</div>' +
          '<div class="opt-main"><input type="text" data-sbind="text" data-qid="' + q.id +
          '" data-sid="' + s.id + '" value="' + esc(s.text) + '" placeholder="Pernyataan ' + (i + 1) + '">' +
          imageToolsHTML(q.id, 'statement:' + s.id, s.image, 'Gambar pernyataan') +
          '</div>' +
          '<div class="bs-toggle">' +
          '<button class="' + (s.answer ? 'on' : '') + '" data-action="set-bs" data-qid="' + q.id + '" data-sid="' + s.id + '" data-val="true">B</button>' +
          '<button class="' + (!s.answer ? 'on' : '') + '" data-action="set-bs" data-qid="' + q.id + '" data-sid="' + s.id + '" data-val="false">S</button>' +
          '</div>' +
          '<button class="icon-btn danger" title="Hapus pernyataan" data-action="delete-statement" data-qid="' + q.id + '" data-sid="' + s.id + '">✕</button>' +
          '</div>';
      });
      html += '<div><button class="btn small" data-action="add-statement" data-qid="' + q.id + '">＋ Tambah pernyataan</button></div>';
    }
  } else if (q.tipe === 'menjodohkan') {
    html += '<div><b>Pasangan jawaban</b> <span class="hint">(kolom kanan akan diacak saat dicetak)</span></div>';
    q.pairs.forEach((p, i) => {
      html +=
        '<div class="pair-row">' +
        '<div class="opt-main"><input type="text" data-pbind="left" data-qid="' + q.id + '" data-pid="' + p.id +
        '" value="' + esc(p.left) + '" placeholder="Kiri ' + (i + 1) + '">' +
        imageToolsHTML(q.id, 'pairLeft:' + p.id, p.leftImage, 'Gambar kiri') + '</div>' +
        '<div class="pair-arrow">→</div>' +
        '<div class="opt-main"><input type="text" data-pbind="right" data-qid="' + q.id + '" data-pid="' + p.id +
        '" value="' + esc(p.right) + '" placeholder="Pasangan yang benar">' +
        imageToolsHTML(q.id, 'pairRight:' + p.id, p.rightImage, 'Gambar kanan') + '</div>' +
        '<button class="icon-btn danger" title="Hapus pasangan" data-action="delete-pair" data-qid="' + q.id + '" data-pid="' + p.id + '">✕</button>' +
        '</div>';
    });
    html += '<div><button class="btn small" data-action="add-pair" data-qid="' + q.id + '">＋ Tambah pasangan</button></div>';
  } else if (q.tipe === 'isian-singkat') {
    html +=
      '<div class="field"><label>Kunci jawaban (pisahkan varian dengan tanda | )</label>' +
      '<input type="text" data-qbind="answerKeyText" data-qid="' + q.id + '" value="' + esc(q.answerKeyText) +
      '" placeholder="mis. fotosintesis | proses fotosintesis"></div>';
  } else if (q.tipe === 'esai') {
    html +=
      '<div class="field"><label>Pedoman penskoran / kunci (tampil hanya di kunci jawaban)</label>' +
      '<textarea data-qbind="answerKeyText" data-qid="' + q.id + '" rows="3" placeholder="mis. Skor penuh bila menyebut tiga unsur...">' +
      esc(q.answerKeyText) + '</textarea></div>' +
      '<div class="field" style="max-width:220px"><label>Baris jawaban di kertas</label>' +
      '<input type="number" min="1" max="20" data-qbind="lines" data-qid="' + q.id + '" value="' + (Number(q.lines) || 4) + '"></div>';
  }

  html +=
    '<div class="grid4">' +
    '<div class="field"><label>Skor soal</label><input type="number" min="0" step="0.5" data-qbind="score" data-qid="' + q.id + '" value="' + (Number(q.score) || 0) + '"></div>' +
    ['mapel', 'kelas', 'semester', 'topik'].slice(0, 3).map((k) =>
      '<div class="field"><label>Label ' + k + '</label><input type="text" data-lbind="' + k +
      '" data-qid="' + q.id + '" value="' + esc(q.labels[k]) + '" placeholder="' + k + '"></div>'
    ).join('') +
    '</div>' +
    '<div class="field"><label>Label topik / bab</label><input type="text" data-lbind="topik" data-qid="' + q.id +
    '" value="' + esc(q.labels.topik) + '" placeholder="mis. Bab 3 — Geometri"></div>' +
    '<div class="row"><button class="btn small" data-action="save-to-bank" data-qid="' + q.id + '">🗂️ Simpan ke Bank Soal</button></div>';

  html += '</div></article>';
  return html;
}

/* ----- Tampilan: Kop Sekolah ----- */
function kopViewHTML() {
  const kop = activeKop();
  const logoBox = (field, image, label) =>
    '<div class="logo-box"><b style="color:var(--ink)">' + label + '</b><div style="height:10px"></div>' +
    (image
      ? '<img src="' + image.src + '" alt="">' +
        '<div class="row" style="justify-content:center">' +
        '<button class="btn small" data-action="pick-kop-logo" data-field="' + field + '">Ganti</button>' +
        '<button class="btn small danger" data-action="remove-kop-logo" data-field="' + field + '">Hapus</button></div>'
      : '<div style="font-size:40px">🏫</div><p class="hint">Belum ada logo</p>' +
        '<button class="btn small" data-action="pick-kop-logo" data-field="' + field + '">🖼️ Upload logo</button>') +
    '</div>';

  let html = '<div class="kop-layout"><div>';
  html +=
    '<section class="card"><h2>Template Kop</h2>' +
    '<p class="hint">Simpan kop beberapa sekolah, pilih yang aktif untuk ujian.</p>' +
    '<div style="height:14px"></div>';
  state.kops.forEach((k) => {
    html +=
      '<div class="template-item' + (k.id === state.activeKopId ? ' active' : '') +
      '" data-action="select-kop" data-kid="' + k.id + '">' +
      '<div class="t-name">' + esc(k.sekolah || k.templateName) + '</div>' +
      '<div class="hint">' + esc(k.templateName) +
      (k.id === state.activeKopId ? ' · <b style="color:var(--teal-dark)">Aktif</b>' : '') +
      '</div></div>';
  });
  html +=
    '<div class="row"><button class="btn small" data-action="add-kop">＋ Template baru</button>' +
    '<button class="btn small" data-action="duplicate-kop">⧉ Duplikat</button>' +
    (state.kops.length > 1
      ? '<button class="btn small danger" data-action="delete-kop">🗑 Hapus</button>'
      : '') +
    '</div></section></div>';

  html +=
    '<div class="editor-col"><section class="card"><h2>Isi Kop Sekolah</h2>' +
    '<p class="hint">Dua logo tampil di kiri dan kanan, teks sekolah di tengah — sama seperti kop surat resmi.</p>' +
    '<div style="height:16px"></div><div class="grid2">' +
    logoBox('logoKiri', kop.logoKiri, 'Logo Kiri') +
    logoBox('logoKanan', kop.logoKanan, 'Logo Kanan') +
    '</div><div style="height:16px"></div><div class="grid2">' +
    fieldHTML('Nama template', 'kop.templateName', kop.templateName, 'mis. Kop SMP Negeri 1') +
    '<div class="field"><label>Gaya kop</label><select data-bind="kop.style">' +
    '<option value="klasik"' + (kop.style === 'klasik' ? ' selected' : '') + '>Klasik (serif, garis ganda)</option>' +
    '<option value="modern"' + (kop.style === 'modern' ? ' selected' : '') + '>Modern (sans, garis teal)</option>' +
    '<option value="minimal"' + (kop.style === 'minimal' ? ' selected' : '') + '>Minimal (garis tipis)</option>' +
    '</select></div>' +
    fieldHTML('Nama yayasan / pemerintah (opsional)', 'kop.yayasan', kop.yayasan, 'mis. Pemerintah Kota ... / Yayasan ...') +
    fieldHTML('Nama sekolah', 'kop.sekolah', kop.sekolah, 'mis. SMP Negeri 1 ...') +
    '</div><div style="height:14px"></div>' +
    fieldHTML('Alamat', 'kop.alamat', kop.alamat, 'Jalan, kelurahan, kecamatan, kota, kode pos') +
    '<div style="height:14px"></div><div class="grid2">' +
    fieldHTML('Telepon', 'kop.telepon', kop.telepon, 'mis. (021) 123-4567') +
    fieldHTML('Email', 'kop.email', kop.email, 'mis. sekolah@sch.id') +
    fieldHTML('Website', 'kop.website', kop.website, 'mis. www.sekolah.sch.id') +
    fieldHTML('NPSN (opsional)', 'kop.npsn', kop.npsn, 'mis. 20104567') +
    '</div></section>' +
    '<section class="card"><h2>Pratinjau Kop</h2><div style="height:12px"></div>' +
    '<div class="preview-scroll" id="kop-preview" style="max-height:none"><div class="paper' +
    (kop.style === 'modern' ? ' kop-modern' : kop.style === 'minimal' ? ' kop-minimal' : '') +
    '">' + kopHTML(kop) +
    '<div class="exam-title">' + esc(state.exam.judul || 'Judul Ujian') + '</div></div></div></section>' +
    '</div></div>';
  return html;
}

/* ----- Tampilan: Bank Soal ----- */
function bankViewHTML() {
  const distinct = (key) =>
    [...new Set(state.bank.map((q) => (q.labels[key] || '').trim()).filter(Boolean))].sort();
  const filterSelect = (key, label) =>
    '<div class="field"><label>' + label + '</label><select data-bank-filter="' + key + '">' +
    '<option value="">Semua</option>' +
    distinct(key).map((v) =>
      '<option value="' + esc(v) + '"' + (bankFilter[key] === v ? ' selected' : '') + '>' + esc(v) + '</option>'
    ).join('') + '</select></div>';

  const filtered = state.bank.filter((q) => {
    if (bankFilter.mapel && q.labels.mapel !== bankFilter.mapel) return false;
    if (bankFilter.kelas && q.labels.kelas !== bankFilter.kelas) return false;
    if (bankFilter.semester && q.labels.semester !== bankFilter.semester) return false;
    if (bankFilter.tipe && q.tipe !== bankFilter.tipe) return false;
    if (bankSearch && !q.text.toLowerCase().includes(bankSearch.toLowerCase())) return false;
    return true;
  });

  let html =
    '<div class="editor-col"><section class="card"><h2>Bank Soal (' + state.bank.length + ' soal)</h2>' +
    '<p class="hint">Soal yang disimpan dari editor ujian. Pilih soal lalu masukkan ke ujian, atau ekspor/impor sebagai file JSON (gambar ikut terbawa).</p>' +
    '<div style="height:16px"></div><div class="grid4">' +
    '<div class="field"><label>Cari pertanyaan</label><input type="search" id="bank-search" value="' +
    esc(bankSearch) + '" placeholder="Kata kunci..."></div>' +
    filterSelect('mapel', 'Mata pelajaran') +
    filterSelect('kelas', 'Kelas') +
    '<div class="field"><label>Tipe soal</label><select data-bank-filter="tipe">' +
    '<option value="">Semua</option>' +
    TYPE_ORDER.map((t) =>
      '<option value="' + t + '"' + (bankFilter.tipe === t ? ' selected' : '') + '>' + TYPE_LABEL[t] + '</option>'
    ).join('') + '</select></div>' +
    '</div><div style="height:16px"></div><div class="row">' +
    '<button class="btn primary" data-action="bank-add-selected">＋ Masukkan terpilih ke ujian (' +
    bankSelected.size + ')</button>' +
    '<button class="btn" data-action="bank-export">⬇️ Ekspor JSON</button>' +
    '<button class="btn" data-action="bank-import">⬆️ Impor JSON</button>' +
    '</div></section>';

  if (!state.bank.length) {
    html +=
      '<div class="empty"><div class="big">🗂️</div><h3>Bank soal masih kosong</h3>' +
      '<p>Buat soal di menu Buat Ujian, lalu tekan “Simpan ke Bank Soal”<br>agar bisa dipakai lagi di ujian berikutnya.</p></div>';
  } else if (!filtered.length) {
    html += '<div class="empty"><div class="big">🔍</div><h3>Tidak ada soal yang cocok</h3><p>Coba ubah kata kunci atau filter.</p></div>';
  } else {
    filtered.forEach((q) => {
      html +=
        '<section class="card bank-item">' +
        '<input type="checkbox" data-bank-check="' + q.id + '"' + (bankSelected.has(q.id) ? ' checked' : '') + '>' +
        '<div style="flex:1;min-width:0">' +
        '<div class="bank-text">' + esc(q.text || '(pertanyaan bergambar)') + '</div>' +
        (q.image ? '<img class="thumb" style="margin-top:10px" src="' + q.image.src + '" alt="">' : '') +
        '<div class="bank-meta"><span class="badge">' + TYPE_LABEL[q.tipe] + '</span>' +
        [q.labels.mapel, q.labels.kelas, q.labels.semester, q.labels.topik]
          .filter(Boolean)
          .map((v) => '<span class="badge gray">' + esc(v) + '</span>')
          .join('') +
        '<span class="badge amber">Skor ' + (Number(q.score) || 0) + '</span></div></div>' +
        '<div class="row" style="flex-direction:column;align-items:stretch">' +
        '<button class="btn small" data-action="bank-add-one" data-qid="' + q.id + '">＋ Ke ujian</button>' +
        '<button class="btn small danger" data-action="bank-delete" data-qid="' + q.id + '">🗑 Hapus</button>' +
        '</div></section>';
    });
  }
  html += '</div>';
  return html;
}

/* ----- Tampilan: Paket Acak ----- */
function generatePackages() {
  packages = [];
  for (let i = 0; i < packageCount; i++) {
    packages.push({
      label: letter(i),
      variant: makeVariant(state.exam, {
        label: letter(i),
        shuffleQuestions: true,
        shuffleOptions: true,
        seed: packageSeed + i * 7919,
      }),
    });
  }
}
function paketViewHTML() {
  if (!packages.length && state.exam.questions.length) generatePackages();
  let html =
    '<div class="editor-col"><section class="card"><h2>Paket Acak A–D</h2>' +
    '<p class="hint">Urutan soal diacak di dalam bagiannya, urutan pilihan jawaban dan kolom kanan menjodohkan ikut diacak. ' +
    'Kunci tiap paket dihasilkan otomatis dari ID jawaban, jadi selalu sinkron.</p>' +
    '<div style="height:16px"></div><div class="row">' +
    '<label class="check">Jumlah paket: <select id="package-count" style="border:1px solid #cbd5e1;border-radius:9px;padding:8px 10px">' +
    [2, 3, 4].map((n) =>
      '<option value="' + n + '"' + (packageCount === n ? ' selected' : '') + '>' + n + ' paket (A–' + letter(n - 1) + ')</option>'
    ).join('') + '</select></label>' +
    '<button class="btn" data-action="packages-reshuffle">🔀 Acak ulang</button>' +
    '<button class="btn primary" data-action="packages-print-all">🖨️ Cetak semua paket</button>' +
    '<button class="btn" data-action="packages-print-keys">🔑 Cetak semua kunci</button>' +
    '</div></section>';

  if (!state.exam.questions.length) {
    html +=
      '<div class="empty"><div class="big">🔀</div><h3>Belum ada soal untuk diacak</h3>' +
      '<p>Buat dulu soalnya di menu Buat Ujian.</p></div>';
  } else {
    html += '<div class="package-grid">';
    packages.forEach((pkg) => {
      const order = pkg.variant.sections
        .map((s) => s.questions.map((q) => q.displayNumber).join(', '))
        .join(' · ');
      html +=
        '<section class="card"><div class="row" style="align-items:flex-end">' +
        '<div class="package-letter">' + pkg.label + '</div>' +
        '<div><h2>Paket ' + pkg.label + '</h2><p class="hint">' +
        state.exam.questions.length + ' soal · Skor total ' + totalScore(state.exam) + '</p></div></div>' +
        '<p class="hint" style="margin-top:10px">Nomor tampil per bagian: ' + esc(order) + '</p>' +
        '<div style="height:14px"></div><div class="row">' +
        '<button class="btn small primary" data-action="package-print" data-label="' + pkg.label + '">🖨️ Cetak</button>' +
        '<button class="btn small" data-action="package-print-key" data-label="' + pkg.label + '">🔑 Kunci</button>' +
        '<button class="btn small" data-action="package-word" data-label="' + pkg.label + '">📄 Word</button>' +
        '<button class="btn small" data-action="package-word-key" data-label="' + pkg.label + '">📄 Word Kunci</button>' +
        '</div></section>';
    });
    html += '</div>';
  }
  html += '</div>';
  return html;
}

/* ----- Tampilan: Pengaturan ----- */
function settingsViewHTML() {
  return (
    '<div class="editor-col" style="max-width:860px">' +
    '<section class="card"><h2>Data di Perangkat Ini</h2>' +
    '<p class="hint">Semua kop, ujian, dan bank soal tersimpan hanya di browser perangkat ini (localStorage), ' +
    'sekitar <b>' + storageUsage() + ' KB</b>. Setiap pengunjung membuka aplikasi dalam keadaan kosong dan ' +
    'menyimpan datanya sendiri. Menghapus data browser akan menghapus data aplikasi ini — ekspor cadangan secara berkala.</p>' +
    '<div style="height:16px"></div><div class="row">' +
    '<button class="btn" data-action="backup-export">⬇️ Ekspor cadangan (JSON)</button>' +
    '<button class="btn" data-action="backup-import">⬆️ Impor cadangan</button>' +
    '</div></section>' +
    '<section class="card"><h2>Cara Cetak / Simpan PDF</h2>' +
    '<p class="hint">Tekan tombol <b>Cetak / PDF</b>, lalu pada dialog cetak pilih printer atau “Simpan sebagai PDF”. ' +
    'Ukuran kertas A4/F4 mengikuti pengaturan di Data Ujian. Matikan header/footer browser agar hasil bersih.</p></section>' +
    '<section class="card" style="border-color:#fecaca"><h2 style="color:var(--danger)">Hapus Semua Data</h2>' +
    '<p class="hint">Menghapus kop, ujian, dan bank soal dari perangkat ini. Tindakan ini tidak bisa dibatalkan.</p>' +
    '<div style="height:14px"></div>' +
    '<button class="btn danger" data-action="reset-all">🗑 Hapus semua data perangkat</button></section>' +
    '</div>'
  );
}

/* ---------------- Unduh, cetak, ekspor ---------------- */
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function safeFilename(parts) {
  return (
    parts
      .filter(Boolean)
      .join('-')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'pembuat-soal'
  );
}
function checkBeforeExport(kind) {
  const problems = validateExam(state.exam);
  if (!problems.length) return true;
  const list = problems.slice(0, 8).join('\n• ');
  if (kind === 'key' || kind === 'package') {
    alert('Belum bisa melanjutkan, perbaiki dulu:\n\n• ' + list);
    return false;
  }
  return confirm(
    'Ada soal yang belum lengkap:\n\n• ' + list + '\n\nTetap lanjutkan?'
  );
}
function printDocs(docs) {
  /* docs: [{variant, mode}] */
  const area = document.getElementById('print-area');
  area.innerHTML = docs
    .map(
      (d) =>
        '<div class="print-page">' +
        paperHTML(state.exam, activeKop(), d.variant, d.mode) +
        '</div>'
    )
    .join('');
  let style = document.getElementById('page-style');
  if (!style) {
    style = document.createElement('style');
    style.id = 'page-style';
    document.head.appendChild(style);
  }
  style.textContent =
    '@page { size: ' +
    (state.exam.paper === 'F4' ? '215mm 330mm' : 'A4') +
    '; margin: 14mm 15mm; }';
  const oldTitle = document.title;
  document.title = safeFilename([
    'soal',
    state.exam.mapel,
    state.exam.kelas,
    docs[0] && docs[0].variant.label ? 'paket-' + docs[0].variant.label : '',
    docs[0] && docs[0].mode === 'key' ? 'kunci' : '',
  ]);
  window.print();
  setTimeout(() => {
    document.title = oldTitle;
  }, 600);
}
function exportWord(variant, mode) {
  const bytes = buildDocxBytes(state.exam, activeKop(), variant, mode);
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  downloadBlob(
    blob,
    safeFilename([
      mode === 'key' ? 'kunci' : 'soal',
      state.exam.mapel,
      state.exam.kelas,
      variant.label ? 'paket-' + variant.label : '',
    ]) + '.docx'
  );
  toast('File Word diunduh.');
}

/* ---------------- Gambar: kompres sebelum simpan ---------------- */
let pendingImageTarget = null; // {kind:'question'|'kop', qid, field}
function pickImage(target) {
  pendingImageTarget = target;
  document.getElementById('file-picker').click();
}
function compressImage(file, maxDim) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      const isPng = file.type === 'image/png';
      if (!isPng) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve({
        src: isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.82),
        w,
        h,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gambar tidak bisa dibaca.'));
    };
    img.src = url;
  });
}
function setQuestionImage(q, field, image) {
  if (field === 'image' || field === 'stimulusImage') {
    q[field] = image;
  } else if (field.startsWith('option:')) {
    const op = q.options.find((o) => o.id === field.slice(7));
    if (op) op.image = image;
  } else if (field.startsWith('statement:')) {
    const s = q.statements.find((x) => x.id === field.slice(10));
    if (s) s.image = image;
  } else if (field.startsWith('pairLeft:')) {
    const p = q.pairs.find((x) => x.id === field.slice(9));
    if (p) p.leftImage = image;
  } else if (field.startsWith('pairRight:')) {
    const p = q.pairs.find((x) => x.id === field.slice(10));
    if (p) p.rightImage = image;
  }
}

/* ---------------- Impor / ekspor JSON ---------------- */
function exportJSON(data, filename) {
  downloadBlob(
    new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'}),
    filename
  );
}
let pendingImportKind = null; // 'bank' | 'backup'
function pickJSON(kind) {
  pendingImportKind = kind;
  document.getElementById('json-picker').click();
}
function normalizeQuestion(raw) {
  const base = blankQuestion(TYPE_ORDER.includes(raw.tipe) ? raw.tipe : 'pilgan');
  const q = Object.assign(base, raw);
  q.id = uid();
  q.labels = Object.assign({mapel: '', kelas: '', semester: '', topik: ''}, raw.labels || {});
  if (!Array.isArray(q.options) || !q.options.length) q.options = base.options;
  if (!Array.isArray(q.statements)) q.statements = base.statements;
  if (!Array.isArray(q.pairs)) q.pairs = base.pairs;
  if (!Array.isArray(q.correctIds)) q.correctIds = [];
  return q;
}

/* ---------------- Aksi & binding ---------------- */
function findQuestion(qid) {
  return state.exam.questions.find((q) => q.id === qid);
}
function afterStructuralChange() {
  packages = [];
  saveState();
  render();
}

const ACTIONS = {
  nav: (el) => {
    currentView = el.dataset.view;
    render();
    window.scrollTo({top: 0});
  },
  'new-exam': () => {
    if (
      examHasContent(state.exam) &&
      !confirm(
        'Buat ujian baru? Ujian yang sedang disusun akan diganti. ' +
          'Ekspor dulu ke Word/PDF bila masih diperlukan.'
      )
    ) {
      return;
    }
    state.exam = blankExam();
    expandedQid = null;
    packages = [];
    currentView = 'ujian';
    saveState();
    render();
    window.scrollTo({top: 0});
  },
  'preview-zoom': (el) => {
    previewZoom = Math.min(140, Math.max(60, previewZoom + Number(el.dataset.dir)));
    render();
  },
  'add-question': (el) => {
    const q = blankQuestion(el.dataset.tipe);
    q.labels.mapel = state.exam.mapel || '';
    q.labels.kelas = state.exam.kelas || '';
    q.labels.semester = state.exam.semester || '';
    state.exam.questions.push(q);
    expandedQid = q.id;
    afterStructuralChange();
    const card = document.querySelector('[data-action="toggle-question"][data-qid="' + q.id + '"]');
    if (card) card.scrollIntoView({behavior: 'smooth', block: 'start'});
  },
  'toggle-question': (el, ev) => {
    if (ev.target.closest('button') && ev.target.closest('button') !== el) return;
    expandedQid = expandedQid === el.dataset.qid ? null : el.dataset.qid;
    render();
  },
  'move-question': (el) => {
    const exam = state.exam;
    const q = findQuestion(el.dataset.qid);
    if (!q) return;
    const sameType = exam.questions.filter((x) => x.tipe === q.tipe);
    const idx = sameType.indexOf(q);
    const target = sameType[idx + Number(el.dataset.dir)];
    if (!target) return;
    const a = exam.questions.indexOf(q);
    const b = exam.questions.indexOf(target);
    [exam.questions[a], exam.questions[b]] = [exam.questions[b], exam.questions[a]];
    afterStructuralChange();
  },
  'duplicate-question': (el) => {
    const q = findQuestion(el.dataset.qid);
    if (!q) return;
    const copy = clone(q);
    copy.id = uid();
    const idx = state.exam.questions.indexOf(q);
    state.exam.questions.splice(idx + 1, 0, copy);
    expandedQid = copy.id;
    afterStructuralChange();
  },
  'delete-question': (el) => {
    const q = findQuestion(el.dataset.qid);
    if (!q || !confirm('Hapus soal ini dari ujian?')) return;
    state.exam.questions = state.exam.questions.filter((x) => x.id !== q.id);
    afterStructuralChange();
  },
  'toggle-key': (el) => {
    const q = findQuestion(el.dataset.qid);
    if (!q) return;
    if (q.tipe === 'pilgan') {
      q.correctId = el.dataset.oid;
    } else {
      const i = q.correctIds.indexOf(el.dataset.oid);
      if (i >= 0) q.correctIds.splice(i, 1);
      else q.correctIds.push(el.dataset.oid);
    }
    afterStructuralChange();
  },
  'add-option': (el) => {
    const q = findQuestion(el.dataset.qid);
    if (q && q.options.length < 8) q.options.push(blankOption());
    afterStructuralChange();
  },
  'delete-option': (el) => {
    const q = findQuestion(el.dataset.qid);
    if (!q || q.options.length <= 2) return toast('Pilihan jawaban minimal dua.');
    q.options = q.options.filter((o) => o.id !== el.dataset.oid);
    q.correctIds = q.correctIds.filter((id) => id !== el.dataset.oid);
    if (q.correctId === el.dataset.oid) q.correctId = q.options[0].id;
    afterStructuralChange();
  },
  'add-statement': (el) => {
    const q = findQuestion(el.dataset.qid);
    if (q) q.statements.push({id: uid(), text: '', image: null, answer: true});
    afterStructuralChange();
  },
  'delete-statement': (el) => {
    const q = findQuestion(el.dataset.qid);
    if (!q || q.statements.length <= 1) return;
    q.statements = q.statements.filter((s) => s.id !== el.dataset.sid);
    afterStructuralChange();
  },
  'set-bs': (el) => {
    const q = findQuestion(el.dataset.qid);
    const s = q && q.statements.find((x) => x.id === el.dataset.sid);
    if (s) s.answer = el.dataset.val === 'true';
    afterStructuralChange();
  },
  'add-pair': (el) => {
    const q = findQuestion(el.dataset.qid);
    if (q) q.pairs.push({id: uid(), left: '', leftImage: null, right: '', rightImage: null});
    afterStructuralChange();
  },
  'delete-pair': (el) => {
    const q = findQuestion(el.dataset.qid);
    if (!q || q.pairs.length <= 2) return toast('Pasangan menjodohkan minimal dua.');
    q.pairs = q.pairs.filter((p) => p.id !== el.dataset.pid);
    afterStructuralChange();
  },
  'pick-image': (el) =>
    pickImage({kind: 'question', qid: el.dataset.qid, field: el.dataset.field}),
  'remove-image': (el) => {
    const q = findQuestion(el.dataset.qid);
    if (q) setQuestionImage(q, el.dataset.field, null);
    afterStructuralChange();
  },
  'save-to-bank': (el) => {
    const q = findQuestion(el.dataset.qid);
    if (!q) return;
    const copy = clone(q);
    copy.id = uid();
    state.bank.push(copy);
    saveState();
    toast('Soal disimpan ke Bank Soal.');
  },
  /* Kop */
  'select-kop': (el) => {
    state.activeKopId = el.dataset.kid;
    saveState();
    render();
  },
  'add-kop': () => {
    const kop = blankKop();
    kop.templateName = 'Kop Baru';
    state.kops.push(kop);
    state.activeKopId = kop.id;
    saveState();
    render();
  },
  'duplicate-kop': () => {
    const copy = clone(activeKop());
    copy.id = uid();
    copy.templateName += ' (salinan)';
    state.kops.push(copy);
    state.activeKopId = copy.id;
    saveState();
    render();
  },
  'delete-kop': () => {
    if (state.kops.length <= 1) return;
    if (!confirm('Hapus template kop ini?')) return;
    state.kops = state.kops.filter((k) => k.id !== state.activeKopId);
    state.activeKopId = state.kops[0].id;
    saveState();
    render();
  },
  'pick-kop-logo': (el) => pickImage({kind: 'kop', field: el.dataset.field}),
  'remove-kop-logo': (el) => {
    activeKop()[el.dataset.field] = null;
    saveState();
    render();
  },
  /* Bank soal */
  'bank-add-one': (el) => {
    const q = state.bank.find((x) => x.id === el.dataset.qid);
    if (!q) return;
    const copy = clone(q);
    copy.id = uid();
    state.exam.questions.push(copy);
    packages = [];
    saveState();
    toast('Soal dimasukkan ke ujian.');
  },
  'bank-add-selected': () => {
    if (!bankSelected.size) return toast('Pilih dulu soal yang mau dimasukkan.');
    bankSelected.forEach((id) => {
      const q = state.bank.find((x) => x.id === id);
      if (q) {
        const copy = clone(q);
        copy.id = uid();
        state.exam.questions.push(copy);
      }
    });
    const n = bankSelected.size;
    bankSelected.clear();
    packages = [];
    saveState();
    render();
    toast(n + ' soal dimasukkan ke ujian.');
  },
  'bank-delete': (el) => {
    if (!confirm('Hapus soal ini dari bank soal? Soal yang sudah masuk ujian tidak ikut terhapus.')) return;
    state.bank = state.bank.filter((q) => q.id !== el.dataset.qid);
    bankSelected.delete(el.dataset.qid);
    saveState();
    render();
  },
  'bank-export': () =>
    exportJSON(
      {app: 'pembuat-soal', kind: 'bank-soal', version: 1, questions: state.bank},
      'bank-soal.json'
    ),
  'bank-import': () => pickJSON('bank'),
  /* Paket acak */
  'packages-reshuffle': () => {
    packageSeed = Math.floor(Math.random() * 1e9);
    packages = [];
    render();
    toast('Paket diacak ulang.');
  },
  'packages-print-all': () => {
    if (!checkBeforeExport('package')) return;
    if (!packages.length) generatePackages();
    printDocs(packages.map((p) => ({variant: p.variant, mode: 'student'})));
  },
  'packages-print-keys': () => {
    if (!checkBeforeExport('key')) return;
    if (!packages.length) generatePackages();
    printDocs(packages.map((p) => ({variant: p.variant, mode: 'key'})));
  },
  'package-print': (el) => {
    if (!checkBeforeExport('package')) return;
    const pkg = packages.find((p) => p.label === el.dataset.label);
    if (pkg) printDocs([{variant: pkg.variant, mode: 'student'}]);
  },
  'package-print-key': (el) => {
    if (!checkBeforeExport('key')) return;
    const pkg = packages.find((p) => p.label === el.dataset.label);
    if (pkg) printDocs([{variant: pkg.variant, mode: 'key'}]);
  },
  'package-word': (el) => {
    if (!checkBeforeExport('package')) return;
    const pkg = packages.find((p) => p.label === el.dataset.label);
    if (pkg) exportWord(pkg.variant, 'student');
  },
  'package-word-key': (el) => {
    if (!checkBeforeExport('key')) return;
    const pkg = packages.find((p) => p.label === el.dataset.label);
    if (pkg) exportWord(pkg.variant, 'key');
  },
  /* Cetak & Word lembar utama */
  'print-student': () => {
    if (!checkBeforeExport('student')) return;
    printDocs([{variant: makeVariant(state.exam, {}), mode: 'student'}]);
  },
  'print-key': () => {
    if (!checkBeforeExport('key')) return;
    printDocs([{variant: makeVariant(state.exam, {}), mode: 'key'}]);
  },
  'export-word': () => {
    if (!checkBeforeExport('student')) return;
    exportWord(makeVariant(state.exam, {}), 'student');
  },
  'export-word-key': () => {
    if (!checkBeforeExport('key')) return;
    exportWord(makeVariant(state.exam, {}), 'key');
  },
  /* Pengaturan */
  'backup-export': () =>
    exportJSON(
      {app: 'pembuat-soal', kind: 'cadangan', version: 1, state},
      'cadangan-pembuat-soal.json'
    ),
  'backup-import': () => pickJSON('backup'),
  'reset-all': () => {
    if (!confirm('Hapus SEMUA data (kop, ujian, bank soal) dari perangkat ini?')) return;
    if (!confirm('Yakin? Tindakan ini tidak bisa dibatalkan.')) return;
    localStorage.removeItem(STORAGE_KEY);
    state = blankState();
    packages = [];
    bankSelected.clear();
    expandedQid = null;
    currentView = 'dashboard';
    saveState();
    render();
    toast('Semua data dihapus. Aplikasi kembali kosong.');
  },
};

function handleBind(el) {
  const bind = el.dataset.bind;
  if (!bind) return false;
  const value = el.type === 'checkbox' ? el.checked : el.value;
  if (bind.startsWith('exam.')) {
    state.exam[bind.slice(5)] = value;
    if (bind === 'exam.paper' || bind === 'exam.numbering') {
      packages = [];
      saveState();
      render();
      return true;
    }
  } else if (bind.startsWith('kop.')) {
    activeKop()[bind.slice(4)] = value;
    if (bind === 'kop.style') {
      saveState();
      render();
      return true;
    }
  } else if (bind.startsWith('section.')) {
    state.exam.sectionInstructions[bind.slice(8)] = value;
  }
  saveState();
  refreshPreview();
  if (currentView === 'kop') {
    const el2 = document.getElementById('kop-preview');
    const kop = activeKop();
    if (el2) {
      el2.innerHTML =
        '<div class="paper' +
        (kop.style === 'modern' ? ' kop-modern' : kop.style === 'minimal' ? ' kop-minimal' : '') +
        '">' + kopHTML(kop) +
        '<div class="exam-title">' + esc(state.exam.judul || 'Judul Ujian') + '</div></div>';
    }
  }
  return true;
}

function init() {
  loadState();
  render();

  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-action]');
    if (!el) return;
    const action = ACTIONS[el.dataset.action];
    if (action) action(el, ev);
  });

  document.addEventListener('input', (ev) => {
    const el = ev.target;
    if (el.id === 'bank-search') {
      bankSearch = el.value;
      const pos = el.selectionStart;
      render();
      const again = document.getElementById('bank-search');
      if (again) {
        again.focus();
        again.setSelectionRange(pos, pos);
      }
      return;
    }
    if (handleBind(el)) return;
    const qid = el.dataset.qid;
    if (!qid) return;
    const q = findQuestion(qid);
    if (!q) return;
    if (el.dataset.qbind) {
      const field = el.dataset.qbind;
      q[field] =
        field === 'score' || field === 'lines' ? Number(el.value) || 0 : el.value;
      if (field === 'kompleksMode') {
        saveState();
        render();
        return;
      }
    } else if (el.dataset.obind) {
      const op = q.options.find((o) => o.id === el.dataset.oid);
      if (op) op[el.dataset.obind] = el.value;
    } else if (el.dataset.sbind) {
      const s = q.statements.find((x) => x.id === el.dataset.sid);
      if (s) s[el.dataset.sbind] = el.value;
    } else if (el.dataset.pbind) {
      const p = q.pairs.find((x) => x.id === el.dataset.pid);
      if (p) p[el.dataset.pbind] = el.value;
    } else if (el.dataset.lbind) {
      q.labels[el.dataset.lbind] = el.value;
    } else {
      return;
    }
    packages = [];
    saveState();
    refreshPreview();
  });

  document.addEventListener('change', (ev) => {
    const el = ev.target;
    if (el.dataset.bankFilter) {
      bankFilter[el.dataset.bankFilter] = el.value;
      render();
      return;
    }
    if (el.dataset.bankCheck) {
      if (el.checked) bankSelected.add(el.dataset.bankCheck);
      else bankSelected.delete(el.dataset.bankCheck);
      render();
      return;
    }
    if (el.id === 'package-count') {
      packageCount = Number(el.value) || 4;
      packages = [];
      render();
      return;
    }
    handleBind(el);
  });

  document.getElementById('file-picker').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file || !pendingImageTarget) return;
    try {
      const isLogo = pendingImageTarget.kind === 'kop';
      const image = await compressImage(file, isLogo ? 600 : 1200);
      if (isLogo) {
        activeKop()[pendingImageTarget.field] = image;
      } else {
        const q = findQuestion(pendingImageTarget.qid);
        if (q) setQuestionImage(q, pendingImageTarget.field, image);
      }
      packages = [];
      saveState();
      render();
      toast('Gambar terpasang.');
    } catch (e) {
      toast('Gambar gagal dibaca. Coba file gambar lain.');
    }
    pendingImageTarget = null;
  });

  document.getElementById('json-picker').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file || !pendingImportKind) return;
    try {
      const data = JSON.parse(await file.text());
      if (pendingImportKind === 'bank') {
        const list = Array.isArray(data) ? data : data.questions;
        if (!Array.isArray(list)) throw new Error('format');
        if (
          state.bank.length &&
          !confirm(
            'Impor ' + list.length + ' soal ke bank soal? Soal lama tidak dihapus, soal impor ditambahkan.'
          )
        ) return;
        list.forEach((raw) => state.bank.push(normalizeQuestion(raw)));
        saveState();
        render();
        toast(list.length + ' soal diimpor ke bank soal.');
      } else {
        const incoming = data.state || data;
        if (!incoming || !incoming.exam) throw new Error('format');
        if (!confirm('Impor cadangan akan MENGGANTI semua data di perangkat ini. Lanjutkan?')) return;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(incoming));
        loadState();
        packages = [];
        bankSelected.clear();
        saveState();
        render();
        toast('Cadangan berhasil diimpor.');
      }
    } catch (e) {
      toast('File tidak bisa dibaca. Pastikan file JSON hasil ekspor Pembuat Soal.');
    }
    pendingImportKind = null;
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}

/* Ekspor untuk pengujian otomatis (Node) — tidak dipakai di browser. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    blankState,
    blankQuestion,
    blankExam,
    blankKop,
    makeVariant,
    questionKey,
    validateExam,
    buildDocxBytes,
    paperHTML,
    zipStore,
    crc32,
    totalScore,
  };
}
