/**
 * ÔN TẬP KHTN 9 – Google Apps Script (backend ghi kết quả vào Google Sheet)
 * ----------------------------------------------------------------------
 * CÁCH CÀI (1 lần, ~3 phút):
 *  1. Tạo Google Sheet mới -> menu Tiện ích mở rộng (Extensions) -> Apps Script.
 *  2. Xóa code mẫu, dán toàn bộ file này vào, ĐỔI GIÁ TRỊ "PIN" bên dưới.
 *  3. Bấm Triển khai (Deploy) -> Triển khai mới -> loại "Ứng dụng web":
 *       - Thực thi dưới danh nghĩa: Tôi
 *       - Ai có quyền truy cập: Bất kỳ ai
 *     -> Triển khai -> cho phép quyền -> sao chép "URL ứng dụng web" (dạng .../exec).
 *  4. Mở file HTML bằng trình soạn thảo, dán URL vào dòng  API_URL: ""  (đầu phần <script>),
 *     hoặc vào tab "Giáo viên" -> "Kết nối Google Sheet" để dán (chỉ lưu trên máy đó).
 *  Sau khi SỬA code này, phải "Triển khai -> Quản lý bản triển khai -> Sửa -> Phiên bản mới".
 */
var PIN = 'giaovien2026';          // <-- ĐỔI mã PIN giáo viên
var SHEET_RESULT = 'KetQua';
var SHEET_EXAM = 'DeThi';
var SHEET_GUIDE = 'HuongDan';
var SHEET_STATS = 'ThongKeLoiSai';
var CHUNK = 40000;                 // giới hạn ô Google Sheet ~50.000 ký tự

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('KHTN 9')
    .addItem('Tạo / Cập nhật bảng giải thích (Sheet 1)', 'taoBangHuongDan')
    .addItem('Cập nhật thống kê lỗi sai', 'capNhatThongKeLoiSai')
    .addToUi();
}

function capNhatThongKeLoiSai() {
  var res = updateErrorStatsSheet_();
  try {
    ss_().toast('Đã cập nhật sheet "' + SHEET_STATS + '".', 'KHTN 9', 5);
  } catch (err) {}
  return res;
}

function taoBangHuongDan() {
  var res = ensureGuideSheet_(true);
  try {
    ss_().toast('Đã tạo / cập nhật bảng giải thích tại Sheet "' + SHEET_GUIDE + '".', 'KHTN 9', 5);
  } catch (err) {}
  return res;
}

function ensureGuideSheet_(force) {
  var ss = ss_();
  var sh = ss.getSheetByName(SHEET_GUIDE);

  if (sh) {
    if (!force && sh.getLastRow() > 0) return { ok: true, skipped: true };
  } else {
    var sheets = ss.getSheets();
    var first = sheets && sheets.length ? sheets[0] : null;
    if (first && first.getName() !== SHEET_RESULT && first.getName() !== SHEET_EXAM) {
      if (first.getLastRow() === 0) {
        sh = first;
        sh.setName(SHEET_GUIDE);
      } else if (!force) {
        return { ok: true, skipped: true };
      } else {
        sh = ss.insertSheet(SHEET_GUIDE, 0);
      }
    } else {
      sh = ss.insertSheet(SHEET_GUIDE, 0);
    }
  }

  sh.clear();

  var rows = [
    ['HƯỚNG DẪN ĐỌC KẾT QUẢ & QUY TẮC CHẤM ĐIỂM — ÔN TẬP KHTN 9', '', ''],
    ['Tài liệu tra cứu nhanh cho giáo viên khi xem kết quả học sinh nộp về Google Sheet (tự động đồng bộ từ ứng dụng Ôn tập KHTN 9).', '', ''],
    ['', '', ''],
    ['1. QUY TẮC TÍNH ĐIỂM (THANG ĐIỂM 10)', '', ''],
    ['Hạng mục', 'Quy tắc áp dụng', 'Ghi chú / Ví dụ'],
    ['Phạm vi chấm tự động', 'Chấm tự động 3 dạng: Trắc nghiệm (mcq), Đúng / Sai (tf) và Trả lời ngắn (short). Câu Tự luận (essay) không chấm điểm tự động.', 'Nội dung bài Tự luận được lưu ở cột M (Bài tự luận của học sinh) để giáo viên chấm tay.'],
    ['Công thức tính điểm /10', 'Điểm = làm tròn 2 chữ số thập phân của: (Số câu đúng / Tổng số câu tự chấm) × 10.', 'Mọi câu tự chấm có trọng số bằng nhau (không chia điểm từng phần, không phân biệt mức độ).'],
    ['Đề chỉ có Tự luận', 'Khi Tổng câu tự chấm = 0, hệ thống đánh dấu là "Tự luận" / "Chưa chấm điểm".', 'Không tính vào điểm trung bình tự động.'],
    ['Câu bỏ trống', 'Trong chế độ Làm đề, câu tự chấm bị bỏ trống được tính là Sai.', 'Câu sai và câu bỏ trống đều tự động lưu vào Sổ câu sai của học sinh.'],
    ['Chuẩn hóa Trả lời ngắn', 'Bỏ khoảng trắng thừa, đổi dấu phẩy (,) thành dấu chấm (.). Nếu là số kèm đơn vị (vd: 10 cm, 1,50 A), chỉ so sánh giá trị số.', '1,5 và 1.50 cm được chấm tương đương nhau. Chuỗi chữ (không phải số) so khớp không phân biệt hoa/thường.'],
    ['Trộn đáp án Trắc nghiệm', 'Nếu học sinh bật trộn A–D khi làm bài, hệ thống luôn quy đổi lựa chọn về chữ cái đáp án gốc trước khi chấm và ghi vào Sheet.', 'Giáo viên tra cứu trực tiếp theo bảng đáp án gốc, không bị lệch do trộn phương án.'],
    ['', '', ''],
    ['2. CÁCH ĐỌC CỘT L (CHI TIẾT TRẮC NGHIỆM / ĐÚNG-SAI / TRẢ LỜI NGẮN)', '', ''],
    ['Cú pháp chung', 'C<Số câu gốc>: <Kết quả ✓/✗> [<HS chọn/nhập theo đề gốc> / <Đáp án chuẩn>]', 'Các câu cách nhau bởi dấu gạch đứng (|). Dấu ✓ là làm đúng, ✗ là làm sai.'],
    ['Ví dụ ký hiệu', 'Dạng câu', 'Giải thích chi tiết'],
    ['C1: ✓ [A/A]', 'Trắc nghiệm (mcq)', 'Học sinh làm đúng Câu 1. Kể cả khi đề có trộn đáp án (vd: A đảo sang vị trí B trên màn hình), hệ thống vẫn quy đổi về chữ cái gốc A/A.'],
    ['C25: ✗ [C/B]', 'Trắc nghiệm (mcq)', 'Học sinh làm sai Câu 25: đã chọn phương án gốc C, trong khi đáp án đúng của đề gốc là B.'],
    ['C10: ✓ [Đúng/Đúng]', 'Đúng / Sai (tf)', 'Học sinh làm đúng Câu 10: chọn "Đúng", trùng với đáp án chuẩn "Đúng".'],
    ['C11: ✓ [Sai/Sai]', 'Đúng / Sai (tf)', 'Học sinh làm đúng Câu 11: chọn "Sai", trùng với đáp án chuẩn "Sai" (ký hiệu ✓ giúp phân biệt rõ kết quả đúng với nội dung "Sai").'],
    ['C35: ✗ [Sai/Đúng]', 'Đúng / Sai (tf)', 'Học sinh làm sai Câu 35: chọn "Sai", nhưng đáp án chuẩn là "Đúng".'],
    ['C27: ✓ [24/24]', 'Trả lời ngắn (short)', 'Học sinh làm đúng Câu 27: nhập "24", khớp đáp án chuẩn "24".'],
    ['C38: ✗ [1.5/18,4]', 'Trả lời ngắn (short)', 'Học sinh làm sai Câu 38: nhập "1.5", trong khi đáp án chuẩn là "18,4".'],
    ['C4: ✗ [Bỏ trống/10]', 'Mọi dạng tự chấm', 'Học sinh bỏ trống Câu 4 (đáp án chuẩn là "10") nên bị tính là sai (✗).'],
    ['', '', ''],
    ['3. CẤU TRÚC CÁC TRANG TÍNH TRONG GOOGLE SHEET', '', ''],
    ['Tên trang tính', 'Mục đích', 'Ghi chú'],
    [SHEET_GUIDE, 'Trang hướng dẫn (Sheet 1)', 'Giải thích quy tắc chấm điểm và ký hiệu đọc kết quả cho giáo viên.'],
    [SHEET_RESULT, 'Lưu bài nộp của học sinh', 'Cột A–M: Thời gian nộp, Họ tên, Lớp, Phạm vi, Số câu đúng, Tổng câu tự chấm, Điểm /10, Tự luận đã làm, Tổng tự luận, Thời gian, Đề thi, Chi tiết (cột L), Bài tự luận (cột M).'],
    [SHEET_STATS, 'Thống kê lỗi sai & tổng hợp HS', 'Tự động tổng hợp Top câu sai nhiều nhất theo lượt gần nhất của mỗi HS & bảng gom gọn 1 HS = 1 dòng.'],
    [SHEET_EXAM, 'Lưu ngân hàng đề tùy chỉnh', 'Tự động tạo/cập nhật khi giáo viên bấm "Lưu lên Google Sheet" trong giao diện Giáo viên.']
  ];

  sh.getRange(1, 1, rows.length, 3).setValues(rows);

  // Định dạng chung toàn bảng
  var allRange = sh.getRange(1, 1, rows.length, 3);
  allRange.setWrap(true).setVerticalAlignment('middle').setFontSize(10).setFontColor('#1e293b');
  sh.setColumnWidth(1, 210);
  sh.setColumnWidth(2, 380);
  sh.setColumnWidth(3, 480);
  sh.setFrozenRows(1);

  // Merge banner & tiêu đề các mục
  sh.getRange(1, 1, 1, 3).merge().setBackground('#0f766e').setFontColor('#ffffff').setFontWeight('bold').setFontSize(12);
  sh.getRange(2, 1, 1, 3).merge().setBackground('#f0fdfa').setFontColor('#115e59').setFontStyle('italic');
  sh.setRowHeight(1, 34);
  sh.setRowHeight(2, 26);

  [4, 13, 25].forEach(function (r) {
    sh.getRange(r, 1, 1, 3).merge().setBackground('#f97316').setFontColor('#ffffff').setFontWeight('bold').setFontSize(11);
    sh.setRowHeight(r, 28);
  });

  // Dòng cú pháp chung ở mục 2
  sh.getRange(14, 1).setFontWeight('bold').setBackground('#fff7ed').setFontColor('#9a3412');
  sh.getRange(14, 2).setFontWeight('bold').setBackground('#fff7ed').setFontColor('#0f172a');
  sh.getRange(14, 3).setBackground('#fff7ed').setFontColor('#475569');

  // Header các bảng
  [5, 15, 26].forEach(function (r) {
    sh.getRange(r, 1, 1, 3).setBackground('#e2e8f0').setFontWeight('bold').setFontColor('#0f172a');
    sh.setRowHeight(r, 24);
  });

  // Cột 1 của các bảng dữ liệu in đậm nhẹ để dễ quét mắt
  sh.getRange(6, 1, 6, 1).setFontWeight('bold');
  sh.getRange(16, 1, 8, 1).setFontWeight('bold');
  sh.getRange(27, 1, 4, 1).setFontWeight('bold');

  // Kẻ khung cho 3 bảng
  sh.getRange(5, 1, 7, 3).setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange(14, 1, 10, 3).setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange(26, 1, 5, 3).setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);

  return { ok: true, sheet: SHEET_GUIDE };
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function doGet(e) {
  var a = (e && e.parameter && e.parameter.action) || 'ping';
  if (a === 'getExam') return out_(getExam_());
  try { ensureGuideSheet_(false); } catch (err) {}
  return out_({ ok: true, msg: 'KHTN9 API hoạt động', time: new Date().toISOString() });
}

function doPost(e) {
  var d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: 'Dữ liệu không hợp lệ' }); }
  try {
    switch (d.action) {
      case 'submit': return out_(submit_(d));
      case 'auth': return out_(d.pin === PIN ? { ok: true } : { ok: false, error: 'Sai mã PIN' });
      case 'saveExam': if (d.pin !== PIN) return out_({ ok: false, error: 'Sai mã PIN' }); return out_(saveExam_(d.exam));
      case 'resetExam': if (d.pin !== PIN) return out_({ ok: false, error: 'Sai mã PIN' }); return out_(resetExam_());
      case 'results': if (d.pin !== PIN) return out_({ ok: false, error: 'Sai mã PIN' }); return out_(results_());
      default: return out_({ ok: false, error: 'Hành động không hợp lệ' });
    }
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  }
}

/* ---------- Ghi kết quả ngay khi học sinh nộp bài ---------- */
var HEAD = ['Thời gian nộp', 'Họ và tên', 'Lớp', 'Phạm vi', 'Số câu đúng (tự chấm)', 'Tổng câu tự chấm',
  'Điểm /10 (phần tự chấm)', 'Số câu tự luận đã làm', 'Tổng câu tự luận', 'Thời gian làm (phút)', 'Đề thi',
  'Chi tiết trắc nghiệm / đúng-sai / trả lời ngắn', 'Bài tự luận của học sinh'];

function submit_(d) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    try { ensureGuideSheet_(false); } catch (err) {}
    var sh = ss_().getSheetByName(SHEET_RESULT);
    if (!sh) {
      sh = ss_().insertSheet(SHEET_RESULT);
      sh.appendRow(HEAD);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, HEAD.length).setFontWeight('bold').setBackground('#f97316').setFontColor('#ffffff');
      sh.setColumnWidth(12, 420); sh.setColumnWidth(13, 520);
    }
    var cut = function (s) { s = String(s == null ? '' : s); return s.length > 45000 ? s.slice(0, 45000) + '…' : s; };
    sh.appendRow([
      new Date(d.time || Date.now()), cut(d.name), cut(d.cls), cut(d.scope),
      Number(d.correct) || 0, Number(d.autoTotal) || 0, Number(d.score) || 0,
      Number(d.essayDone) || 0, Number(d.essayTotal) || 0, Number(d.minutes) || 0,
      cut(d.examLabel), cut(d.detail), cut(d.essays)
    ]);
    try { updateErrorStatsSheet_(); } catch (err) {}
    return { ok: true, row: sh.getLastRow() };
  } finally { lock.releaseLock(); }
}

/* ---------- Đề thi do giáo viên cập nhật ---------- */
function getExam_() {
  var sh = ss_().getSheetByName(SHEET_EXAM);
  if (!sh || sh.getLastRow() < 1) return { ok: true, custom: false };
  var vals = sh.getRange(1, 1, sh.getLastRow(), 2).getValues();
  var meta = vals[0][1];
  var s = '';
  for (var i = 1; i < vals.length; i++) s += vals[i][1];
  if (!s) return { ok: true, custom: false };
  return { ok: true, custom: true, updatedAt: meta, exam: JSON.parse(s) };
}

function saveExam_(exam) {
  var json = JSON.stringify(exam);
  var sh = ss_().getSheetByName(SHEET_EXAM) || ss_().insertSheet(SHEET_EXAM);
  sh.clear();
  var rows = [['meta', new Date().toISOString()]];
  for (var i = 0; i < json.length; i += CHUNK) rows.push([rows.length, json.slice(i, i + CHUNK)]);
  sh.getRange(1, 1, rows.length, 2).setNumberFormat('@').setValues(rows);
  return { ok: true, chunks: rows.length - 1 };
}

function resetExam_() {
  var sh = ss_().getSheetByName(SHEET_EXAM);
  if (sh) sh.clear();
  return { ok: true };
}

/* ---------- Giáo viên xem kết quả ---------- */
function results_() {
  var sh = ss_().getSheetByName(SHEET_RESULT);
  if (!sh || sh.getLastRow() < 2) return { ok: true, rows: [] };
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, HEAD.length).getValues();
  var rows = vals.map(function (r) {
    return {
      time: r[0] instanceof Date ? r[0].toISOString() : r[0], name: r[1], cls: r[2], scope: r[3],
      correct: r[4], autoTotal: r[5], score: r[6], essayDone: r[7], essayTotal: r[8], minutes: r[9], exam: r[10],
      detail: r[11] || ''
    };
  });
  return { ok: true, rows: rows.slice(-500).reverse() };
}

/* ---------- Thống kê lỗi sai & tổng hợp học sinh trên Sheet ---------- */
function normCls_(c) {
  return String(c == null ? '' : c).trim().replace(/\s+/g, '').toUpperCase();
}

function normStudentKey_(name, cls) {
  return String(name == null ? '' : name).trim().replace(/\s+/g, ' ').toLowerCase() + '||' + normCls_(cls);
}

function parseDetailEntries_(detailStr) {
  if (!detailStr) return [];
  var parts = String(detailStr).split('|');
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var seg = parts[i].trim();
    if (!seg) continue;
    var m = seg.match(/^C(\d+):\s*(✓|✗|Đúng|Sai)\s*\[(.*?)\/(.*)\]$/);
    if (!m) continue;
    var flag = m[2];
    out.push({
      n: Number(m[1]),
      correct: flag === '✓' || flag === 'Đúng',
      ans: String(m[3] || '').trim(),
      key: String(m[4] || '').trim()
    });
  }
  return out;
}

function updateErrorStatsSheet_() {
  var ss = ss_();
  var resSh = ss.getSheetByName(SHEET_RESULT);
  var stSh = ss.getSheetByName(SHEET_STATS) || ss.insertSheet(SHEET_STATS);
  stSh.clear();

  var rawRows = [];
  if (resSh && resSh.getLastRow() >= 2) {
    rawRows = resSh.getRange(2, 1, resSh.getLastRow() - 1, 12).getValues();
  }

  rawRows.sort(function (a, b) {
    var ta = a[0] instanceof Date ? a[0].getTime() : (new Date(a[0]).getTime() || 0);
    var tb = b[0] instanceof Date ? b[0].getTime() : (new Date(b[0]).getTime() || 0);
    return ta - tb;
  });

  var latestPerStuQ = {}; // key: stuKey + '##' + qNum
  var studentMap = {};    // key: stuKey

  for (var i = 0; i < rawRows.length; i++) {
    var r = rawRows[i];
    var timeVal = r[0];
    var nameStr = String(r[1] == null ? '' : r[1]).trim() || 'Học sinh';
    var clsNorm = normCls_(r[2]) || '—';
    var stuKey = normStudentKey_(nameStr, clsNorm);
    var autoTotal = Number(r[5]) || 0;
    var scoreVal = Number(r[6]) || 0;

    if (!studentMap[stuKey]) {
      studentMap[stuKey] = {
        name: nameStr,
        cls: clsNorm,
        count: 0,
        firstScore: null,
        lastScore: null,
        maxScore: null,
        lastTime: timeVal
      };
    }
    var st = studentMap[stuKey];
    st.name = nameStr;
    st.cls = clsNorm;
    st.count++;
    st.lastTime = timeVal;
    if (autoTotal > 0) {
      if (st.firstScore === null) st.firstScore = scoreVal;
      st.lastScore = scoreVal;
      st.maxScore = st.maxScore === null ? scoreVal : Math.max(st.maxScore, scoreVal);
    }

    var entries = parseDetailEntries_(r[11]);
    for (var j = 0; j < entries.length; j++) {
      var ent = entries[j];
      latestPerStuQ[stuKey + '##' + ent.n] = {
        n: ent.n,
        correct: ent.correct,
        ans: ent.ans,
        key: ent.key,
        cls: clsNorm
      };
    }
  }

  // Gom thống kê theo câu hỏi từ lượt gần nhất của mỗi học sinh
  var qMap = {};
  var sqKeys = Object.keys(latestPerStuQ);
  for (var k = 0; k < sqKeys.length; k++) {
    var item = latestPerStuQ[sqKeys[k]];
    if (!qMap[item.n]) {
      qMap[item.n] = { n: item.n, total: 0, wrong: 0, key: item.key, wrongAnsMap: {}, wrongClsMap: {} };
    }
    var qStat = qMap[item.n];
    qStat.total++;
    if (!qStat.key && item.key) qStat.key = item.key;
    if (!item.correct) {
      qStat.wrong++;
      var ansLabel = item.ans || 'Bỏ trống';
      qStat.wrongAnsMap[ansLabel] = (qStat.wrongAnsMap[ansLabel] || 0) + 1;
      if (item.cls && item.cls !== '—') {
        qStat.wrongClsMap[item.cls] = (qStat.wrongClsMap[item.cls] || 0) + 1;
      }
    }
  }

  var qStats = Object.keys(qMap).map(function (k) {
    var q = qMap[k];
    q.pct = q.total > 0 ? Math.round((q.wrong / q.total) * 1000) / 10 : 0;
    return q;
  }).filter(function (q) {
    return q.wrong > 0;
  }).sort(function (a, b) {
    if (b.pct !== a.pct) return b.pct - a.pct;
    if (b.wrong !== a.wrong) return b.wrong - a.wrong;
    return a.n - b.n;
  });

  var stuStats = Object.keys(studentMap).map(function (k) {
    return studentMap[k];
  }).sort(function (a, b) {
    if (a.cls !== b.cls) return a.cls < b.cls ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  var tz = ss.getSpreadsheetTimeZone() || 'Asia/Ho_Chi_Minh';
  var updatedStr = Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm');

  var rows = [
    ['THỐNG KÊ LỖI SAI PHỔ BIẾN & TỔNG HỢP THEO HỌC SINH — KHTN 9', '', '', '', '', '', ''],
    ['Cập nhật tự động lúc: ' + updatedStr + ' (Tính theo lượt làm gần nhất của mỗi học sinh cho từng câu hỏi).', '', '', '', '', '', ''],
    ['', '', '', '', '', '', ''],
    ['1. TOP CÂU HỎI CẢ LỚP HAY SAI NHẤT (THEO LƯỢT GẦN NHẤT CỦA MỖI HỌC SINH)', '', '', '', '', '', ''],
    ['Câu #', 'Số HS làm', 'Số HS sai', 'Tỉ lệ sai (%)', 'Đáp án chuẩn', 'Đáp án chọn nhầm phổ biến', 'Lớp có HS sai']
  ];

  var qStartRow = rows.length + 1;
  if (qStats.length === 0) {
    rows.push(['Chưa có câu hỏi nào làm sai hoặc chưa có dữ liệu nộp bài.', '', '', '', '', '', '']);
  } else {
    for (var qi = 0; qi < qStats.length; qi++) {
      var qs = qStats[qi];
      var wrongAnsTop = Object.keys(qs.wrongAnsMap).sort(function (a, b) {
        return qs.wrongAnsMap[b] - qs.wrongAnsMap[a];
      }).slice(0, 3).map(function (a) {
        return a + ' (' + qs.wrongAnsMap[a] + ')';
      }).join(', ');
      var clsList = Object.keys(qs.wrongClsMap).sort().map(function (c) {
        return c + ' (' + qs.wrongClsMap[c] + ')';
      }).join(', ') || '—';

      rows.push([
        'Câu ' + qs.n,
        qs.total,
        qs.wrong,
        qs.pct + '%',
        qs.key || '—',
        wrongAnsTop || '—',
        clsList
      ]);
    }
  }
  var qEndRow = rows.length;

  rows.push(['', '', '', '', '', '', '']);
  var sec2Row = rows.length + 1;
  rows.push(['2. TỔNG HỢP GỌN THEO TỪNG HỌC SINH (1 HỌC SINH = 1 DÒNG)', '', '', '', '', '', '']);
  var tbl2HeaderRow = rows.length + 1;
  rows.push(['Họ và tên', 'Lớp', 'Số lượt nộp', 'Điểm lần đầu', 'Điểm gần nhất', 'Điểm cao nhất', 'Lần nộp gần nhất']);

  if (stuStats.length === 0) {
    rows.push(['Chưa có dữ liệu học sinh nộp bài.', '', '', '', '', '', '']);
  } else {
    for (var si = 0; si < stuStats.length; si++) {
      var s = stuStats[si];
      var lastTimeStr = s.lastTime instanceof Date
        ? Utilities.formatDate(s.lastTime, tz, 'dd/MM/yyyy HH:mm')
        : String(s.lastTime || '—');
      rows.push([
        s.name,
        s.cls,
        s.count,
        s.firstScore !== null ? s.firstScore : 'Tự luận',
        s.lastScore !== null ? s.lastScore : 'Tự luận',
        s.maxScore !== null ? s.maxScore : 'Tự luận',
        lastTimeStr
      ]);
    }
  }
  var tbl2EndRow = rows.length;

  stSh.getRange(1, 1, rows.length, 7).setValues(rows);

  var allRange = stSh.getRange(1, 1, rows.length, 7);
  allRange.setWrap(true).setVerticalAlignment('middle').setFontSize(10).setFontColor('#1e293b');
  stSh.setColumnWidth(1, 150);
  stSh.setColumnWidth(2, 100);
  stSh.setColumnWidth(3, 105);
  stSh.setColumnWidth(4, 115);
  stSh.setColumnWidth(5, 130);
  stSh.setColumnWidth(6, 250);
  stSh.setColumnWidth(7, 200);
  stSh.setFrozenRows(1);

  stSh.getRange(1, 1, 1, 7).merge().setBackground('#0f766e').setFontColor('#ffffff').setFontWeight('bold').setFontSize(12);
  stSh.getRange(2, 1, 1, 7).merge().setBackground('#f0fdfa').setFontColor('#115e59').setFontStyle('italic');
  stSh.setRowHeight(1, 34);
  stSh.setRowHeight(2, 24);

  [4, sec2Row].forEach(function (r) {
    stSh.getRange(r, 1, 1, 7).merge().setBackground('#f97316').setFontColor('#ffffff').setFontWeight('bold').setFontSize(11);
    stSh.setRowHeight(r, 28);
  });

  [5, tbl2HeaderRow].forEach(function (r) {
    stSh.getRange(r, 1, 1, 7).setBackground('#e2e8f0').setFontWeight('bold').setFontColor('#0f172a').setHorizontalAlignment('center');
    stSh.setRowHeight(r, 24);
  });

  if (qStats.length === 0) {
    stSh.getRange(qStartRow, 1, 1, 7).merge().setHorizontalAlignment('center').setFontStyle('italic').setFontColor('#64748b');
  } else {
    stSh.getRange(qStartRow, 1, qStats.length, 1).setFontWeight('bold');
    stSh.getRange(qStartRow, 2, qStats.length, 4).setHorizontalAlignment('center');
    for (var qi2 = 0; qi2 < qStats.length; qi2++) {
      var pctCell = stSh.getRange(qStartRow + qi2, 4);
      var pctVal = qStats[qi2].pct;
      if (pctVal >= 50) {
        pctCell.setBackground('#ffe4e6').setFontColor('#be123c').setFontWeight('bold');
      } else if (pctVal >= 25) {
        pctCell.setBackground('#fef3c7').setFontColor('#b45309').setFontWeight('bold');
      } else {
        pctCell.setBackground('#ecfdf5').setFontColor('#047857').setFontWeight('bold');
      }
    }
  }

  if (stuStats.length === 0) {
    stSh.getRange(tbl2HeaderRow + 1, 1, 1, 7).merge().setHorizontalAlignment('center').setFontStyle('italic').setFontColor('#64748b');
  } else {
    stSh.getRange(tbl2HeaderRow + 1, 1, stuStats.length, 1).setFontWeight('bold');
    stSh.getRange(tbl2HeaderRow + 1, 2, stuStats.length, 6).setHorizontalAlignment('center');
  }

  stSh.getRange(5, 1, qEndRow - 4, 7).setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
  stSh.getRange(tbl2HeaderRow, 1, tbl2EndRow - tbl2HeaderRow + 1, 7).setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);

  return { ok: true, sheet: SHEET_STATS, questions: qStats.length, students: stuStats.length };
}
