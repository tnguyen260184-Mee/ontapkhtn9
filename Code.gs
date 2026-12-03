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
var CHUNK = 40000;                 // giới hạn ô Google Sheet ~50.000 ký tự

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function doGet(e) {
  var a = (e && e.parameter && e.parameter.action) || 'ping';
  if (a === 'getExam') return out_(getExam_());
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
      correct: r[4], autoTotal: r[5], score: r[6], essayDone: r[7], essayTotal: r[8], minutes: r[9], exam: r[10]
    };
  });
  return { ok: true, rows: rows.slice(-500).reverse() };
}
