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
var CHUNK = 40000;                 // giới hạn ô Google Sheet ~50.000 ký tự

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('KHTN 9')
    .addItem('Tạo / Cập nhật bảng giải thích (Sheet 1)', 'taoBangHuongDan')
    .addToUi();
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
  sh.getRange(27, 1, 3, 1).setFontWeight('bold');

  // Kẻ khung cho 3 bảng
  sh.getRange(5, 1, 7, 3).setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange(14, 1, 10, 3).setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange(26, 1, 4, 3).setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);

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
