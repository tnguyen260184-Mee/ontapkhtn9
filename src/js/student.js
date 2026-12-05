/* ==========================================================================
   KHTN 9 — Giao diện Học sinh (Ôn tập tự do, Làm đề & Nộp bài, Thống kê)
   Quy ước: window.KHTN9.student = { render(container), startWrongBookExam() }
   ========================================================================== */
(function () {
  'use strict';

  window.KHTN9 = window.KHTN9 || {};

  var PARTS = ['Vật lí', 'Hóa học', 'Sinh học'];
  var LETTERS = ['A', 'B', 'C', 'D'];
  var LEVELS = ['Biết', 'Hiểu', 'Vận dụng'];
  var TYPES = ['mcq', 'tf', 'short', 'essay'];

  /* ---------- Trạng thái cục bộ của giao diện Học sinh ---------- */
  var practiceState = {
    part: 'Tất cả',
    chapter: 'Tất cả',
    type: 'Tất cả',
    level: 'Tất cả',
    search: '',
    onlyWrong: false,
    page: 1,
    pageSize: 10,
    answers: {},   // { [q.n]: string }
    checked: {}    // { [q.n]: { graded, correct, empty } }
  };

  var examState = {
    phase: 'setup', // 'setup' | 'taking' | 'result'
    config: {
      mode: 'quick20', // 'all' | 'part' | 'quick20' | 'wrong' | 'matrix'
      part: 'Vật lí',
      matrix: {
        level: 'Tất cả',
        mcq: 5,
        tf: 4,
        short: 3,
        essay: 2
      },
      shuffleQuestions: true,
      shuffleOptions: true,
      timeMinutes: 45
    },
    session: null
  };

  var progressState = {
    chartMode: 'radar', // 'radar' | 'bar'
    radarChart: null,
    lineChart: null
  };

  var _rootContainer = null;

  /* ---------- Helpers chung ---------- */
  function getQuestions() {
    var data = KHTN9.state && KHTN9.state.examData;
    return (data && Array.isArray(data.questions)) ? data.questions : [];
  }

  function getWrongSet() {
    var arr = (KHTN9.state && Array.isArray(KHTN9.state.wrongIds)) ? KHTN9.state.wrongIds : [];
    var set = {};
    for (var i = 0; i < arr.length; i++) set[String(arr[i])] = true;
    return set;
  }

  function addWrongId(n) {
    if (!Array.isArray(KHTN9.state.wrongIds)) KHTN9.state.wrongIds = [];
    if (KHTN9.state.wrongIds.indexOf(n) === -1) {
      KHTN9.state.wrongIds.push(n);
      KHTN9.storage.saveWrongIds();
      if (KHTN9.ui && typeof KHTN9.ui.renderHeader === 'function') KHTN9.ui.renderHeader();
    }
  }

  function removeWrongId(n) {
    if (!Array.isArray(KHTN9.state.wrongIds)) return;
    var idx = KHTN9.state.wrongIds.indexOf(n);
    if (idx !== -1) {
      KHTN9.state.wrongIds.splice(idx, 1);
      KHTN9.storage.saveWrongIds();
      if (KHTN9.ui && typeof KHTN9.ui.renderHeader === 'function') KHTN9.ui.renderHeader();
    }
  }

  function stripHtml(html) {
    if (!html) return '';
    var div = document.createElement('div');
    div.innerHTML = String(html);
    return (div.textContent || div.innerText || '').trim();
  }

  function getChaptersForPart(part) {
    var qs = getQuestions();
    var seen = {};
    var chapters = [];
    for (var i = 0; i < qs.length; i++) {
      var q = qs[i];
      if (part !== 'Tất cả' && q.part !== part) continue;
      if (q.chapter && !seen[q.chapter]) {
        seen[q.chapter] = true;
        chapters.push(q.chapter);
      }
    }
    return chapters;
  }

  function getFilteredPracticeQuestions() {
    var qs = getQuestions();
    var wrongSet = getWrongSet();
    var kw = (practiceState.search || '').trim().toLowerCase();

    return qs.filter(function (q) {
      if (practiceState.part !== 'Tất cả' && q.part !== practiceState.part) return false;
      if (practiceState.chapter !== 'Tất cả' && q.chapter !== practiceState.chapter) return false;
      if (practiceState.type !== 'Tất cả' && q.type !== practiceState.type) return false;
      if (practiceState.level !== 'Tất cả' && q.level !== practiceState.level) return false;
      if (practiceState.onlyWrong && !wrongSet[String(q.n)]) return false;

      if (kw) {
        var hay = [
          'câu ' + q.n,
          String(q.n),
          q.part || '',
          q.chapter || '',
          q.lesson || '',
          stripHtml(q.stem),
          stripHtml(q.ans)
        ].join(' ').toLowerCase();
        if (hay.indexOf(kw) === -1) return false;
      }
      return true;
    });
  }

  function destroyProgressCharts() {
    if (progressState.radarChart) {
      try { progressState.radarChart.destroy(); } catch (e) {}
      progressState.radarChart = null;
    }
    if (progressState.lineChart) {
      try { progressState.lineChart.destroy(); } catch (e) {}
      progressState.lineChart = null;
    }
  }

  function clearExamTimer() {
    if (examState.session && examState.session.timerId) {
      clearInterval(examState.session.timerId);
      examState.session.timerId = null;
    }
  }

  function retypeset(el) {
    if (KHTN9.ui && typeof KHTN9.ui.typeset === 'function') {
      KHTN9.ui.typeset(el || _rootContainer);
    }
  }

  /* ==========================================================================
     TAB 1: ÔN TẬP TỰ DO (PRACTICE)
     ========================================================================== */
  function renderPracticeTab(container) {
    var esc = KHTN9.utils.escapeHtml;
    var allQs = getQuestions();
    var wrongSet = getWrongSet();
    var chapters = getChaptersForPart(practiceState.part);

    if (practiceState.chapter !== 'Tất cả' && chapters.indexOf(practiceState.chapter) === -1) {
      practiceState.chapter = 'Tất cả';
    }

    var filtered = getFilteredPracticeQuestions();
    var totalMatched = filtered.length;

    var isAll = practiceState.pageSize === 'all';
    var pageSize = isAll ? Math.max(1, totalMatched) : Number(practiceState.pageSize) || 10;
    var totalPages = isAll ? 1 : Math.max(1, Math.ceil(totalMatched / pageSize));
    if (practiceState.page > totalPages) practiceState.page = totalPages;
    if (practiceState.page < 1) practiceState.page = 1;

    var startIdx = isAll ? 0 : (practiceState.page - 1) * pageSize;
    var endIdx = isAll ? totalMatched : Math.min(totalMatched, startIdx + pageSize);
    var pageItems = filtered.slice(startIdx, endIdx);

    var partCounts = { 'Tất cả': allQs.length, 'Vật lí': 0, 'Hóa học': 0, 'Sinh học': 0 };
    for (var i = 0; i < allQs.length; i++) {
      if (partCounts[allQs[i].part] !== undefined) partCounts[allQs[i].part]++;
    }

    var wrongCount = (KHTN9.state.wrongIds || []).length;
    var hasActiveFilter = (
      practiceState.part !== 'Tất cả' ||
      practiceState.chapter !== 'Tất cả' ||
      practiceState.type !== 'Tất cả' ||
      practiceState.level !== 'Tất cả' ||
      practiceState.search.trim() !== '' ||
      practiceState.onlyWrong
    );

    var html = '';

    // Bộ lọc
    html += '<section class="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 mb-5 no-print">';
    html += '  <div class="flex flex-wrap items-center justify-between gap-3 mb-4">';
    html += '    <div>';
    html += '      <h2 class="text-lg font-bold text-slate-900 flex items-center gap-2">';
    html += '        <i data-lucide="book-open-check" class="w-5 h-5 text-teal-600"></i>';
    html += '        <span>Ôn tập tự do theo ngân hàng câu hỏi</span>';
    html += '      </h2>';
    html += '      <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Chọn đáp án và bấm <strong>Kiểm tra &amp; Xem lời giải</strong> để tự chấm ngay lập tức.</p>';
    html += '    </div>';
    html += '    <div class="flex items-center gap-2">';
    html += '      <button type="button" id="btn-toggle-only-wrong" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold border transition cursor-pointer ' +
      (practiceState.onlyWrong
        ? 'bg-rose-500 text-white border-rose-500 shadow-sm'
        : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100') + '">';
    html += '        <i data-lucide="bookmark-x" class="w-4 h-4"></i>';
    html += '        <span>Chỉ câu trong Sổ sai (' + wrongCount + ')</span>';
    html += '      </button>';
    if (hasActiveFilter) {
      html += '      <button type="button" id="btn-reset-practice-filter" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 transition cursor-pointer">';
      html += '        <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i> Xóa lọc';
      html += '      </button>';
    }
    html += '    </div>';
    html += '  </div>';

    // Pills phân môn
    html += '  <div class="flex flex-wrap gap-2 mb-4">';
    ['Tất cả'].concat(PARTS).forEach(function (p) {
      var active = practiceState.part === p;
      html += '<button type="button" data-filter-part="' + esc(p) + '" class="px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold border transition cursor-pointer ' +
        (active
          ? 'bg-teal-600 text-white border-teal-600 shadow-sm'
          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-teal-300 hover:bg-teal-50') + '">';
      html += esc(p) + ' <span class="opacity-80 font-normal">(' + (partCounts[p] || 0) + ')</span>';
      html += '</button>';
    });
    html += '  </div>';

    // Selectors + Search
    html += '  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">';
    // Chương
    html += '    <div>';
    html += '      <label class="block text-xs font-semibold text-slate-600 mb-1">Chương</label>';
    html += '      <select id="filter-chapter" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500">';
    html += '        <option value="Tất cả"' + (practiceState.chapter === 'Tất cả' ? ' selected' : '') + '>Tất cả chương (' + chapters.length + ')</option>';
    chapters.forEach(function (ch) {
      html += '        <option value="' + esc(ch) + '"' + (practiceState.chapter === ch ? ' selected' : '') + '>' + esc(ch) + '</option>';
    });
    html += '      </select>';
    html += '    </div>';

    // Dạng câu
    html += '    <div>';
    html += '      <label class="block text-xs font-semibold text-slate-600 mb-1">Dạng câu hỏi</label>';
    html += '      <select id="filter-type" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500">';
    html += '        <option value="Tất cả"' + (practiceState.type === 'Tất cả' ? ' selected' : '') + '>Tất cả dạng</option>';
    TYPES.forEach(function (t) {
      html += '        <option value="' + t + '"' + (practiceState.type === t ? ' selected' : '') + '>' + esc(KHTN9.utils.typeLabel(t)) + '</option>';
    });
    html += '      </select>';
    html += '    </div>';

    // Mức độ
    html += '    <div>';
    html += '      <label class="block text-xs font-semibold text-slate-600 mb-1">Mức độ nhận thức</label>';
    html += '      <select id="filter-level" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500">';
    html += '        <option value="Tất cả"' + (practiceState.level === 'Tất cả' ? ' selected' : '') + '>Tất cả mức độ</option>';
    LEVELS.forEach(function (lv) {
      html += '        <option value="' + lv + '"' + (practiceState.level === lv ? ' selected' : '') + '>' + esc(lv) + '</option>';
    });
    html += '      </select>';
    html += '    </div>';

    // Tìm kiếm
    html += '    <div>';
    html += '      <label class="block text-xs font-semibold text-slate-600 mb-1">Tìm kiếm từ khóa / số câu</label>';
    html += '      <div class="relative">';
    html += '        <input id="filter-search" type="text" value="' + esc(practiceState.search) + '" placeholder="Ví dụ: thấu kính, C2H4, Câu 9..." class="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />';
    html += '        <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none"></i>';
    html += '      </div>';
    html += '    </div>';
    html += '  </div>';
    html += '</section>';

    // Thanh thống kê & phân trang trên
    html += '<div class="flex flex-wrap items-center justify-between gap-3 mb-4 px-1 no-print">';
    html += '  <div class="text-sm text-slate-600">';
    if (totalMatched === 0) {
      html += 'Không có câu hỏi nào khớp bộ lọc.';
    } else {
      html += 'Hiển thị <strong class="text-slate-900">' + (startIdx + 1) + '–' + endIdx + '</strong> / <strong class="text-teal-700">' + totalMatched + '</strong> câu khớp lọc <span class="text-slate-400">(Ngân hàng: ' + allQs.length + ' câu)</span>';
    }
    html += '  </div>';
    html += '  <div class="flex items-center gap-2">';
    html += '    <span class="text-xs text-slate-500">Hiển thị:</span>';
    [10, 20, 'all'].forEach(function (sz) {
      var active = String(practiceState.pageSize) === String(sz);
      html += '<button type="button" data-pagesize="' + sz + '" class="px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ' +
        (active ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50') + '">' +
        (sz === 'all' ? 'Xem tất cả' : sz + ' câu') + '</button>';
    });
    html += '  </div>';
    html += '</div>';

    // Danh sách câu hỏi
    if (totalMatched === 0) {
      html += '<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center">';
      html += '  <i data-lucide="search-x" class="w-12 h-12 text-slate-300 mx-auto mb-3"></i>';
      html += '  <p class="text-base font-semibold text-slate-700">Không tìm thấy câu hỏi phù hợp</p>';
      html += '  <p class="text-sm text-slate-500 mt-1">Thử bỏ bớt điều kiện lọc hoặc tắt chế độ "Chỉ câu trong Sổ sai".</p>';
      html += '</div>';
    } else {
      html += '<div class="space-y-4">';
      for (var idx = 0; idx < pageItems.length; idx++) {
        html += renderPracticeCard(pageItems[idx], wrongSet);
      }
      html += '</div>';

      // Phân trang dưới
      if (!isAll && totalPages > 1) {
        html += renderPagination(practiceState.page, totalPages);
      }
    }

    container.innerHTML = html;
    bindPracticeEvents(container);
    retypeset(container);
  }

  function renderPracticeCard(q, wrongSet) {
    var esc = KHTN9.utils.escapeHtml;
    var n = q.n;
    var userVal = practiceState.answers[n] !== undefined ? practiceState.answers[n] : '';
    var checkRes = practiceState.checked[n] || null;
    var inWrong = !!wrongSet[String(n)];

    var cardBorder = 'border-slate-200';
    if (checkRes && checkRes.graded) {
      cardBorder = checkRes.correct ? 'border-emerald-300 ring-1 ring-emerald-200' : 'border-rose-300 ring-1 ring-rose-200';
    }

    var html = '<article id="practice-card-' + n + '" data-practice-q="' + n + '" class="bg-white rounded-2xl border ' + cardBorder + ' shadow-sm p-4 sm:p-6 transition">';

    // Header badges
    html += '  <div class="flex flex-wrap items-center justify-between gap-2 mb-3">';
    html += '    <div class="flex flex-wrap items-center gap-1.5">';
    html += '      <span class="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-bold bg-slate-800 text-white">Câu ' + n + '</span>';
    html += '      <span class="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-semibold ' + KHTN9.utils.partBadgeClass(q.part) + '">' + esc(q.part) + '</span>';
    html += '      <span class="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-semibold ' + KHTN9.utils.levelBadgeClass(q.level) + '">' + esc(q.level) + '</span>';
    html += '      <span class="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700">' + esc(KHTN9.utils.typeLabel(q.type)) + '</span>';
    if (inWrong) {
      html += '      <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-rose-100 text-rose-700">';
      html += '        <i data-lucide="bookmark-x" class="w-3 h-3"></i> Sổ sai';
      html += '      </span>';
    }
    html += '    </div>';
    if (q.lesson) {
      html += '    <span class="text-xs text-slate-500 font-medium">' + esc(q.lesson) + '</span>';
    }
    html += '  </div>';

    // Nội dung stem
    html += '  <div class="question-stem text-slate-800 text-sm sm:text-base leading-relaxed space-y-2 mb-4">' + (q.stem || '') + '</div>';

    // Vùng tương tác theo từng dạng
    html += '  <div class="practice-input-area mb-4">';
    if (q.type === 'mcq') {
      var opts = (q.opts || []).slice(0, 4);
      html += '    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">';
      for (var i = 0; i < opts.length; i++) {
        var letter = LETTERS[i];
        var isSelected = userVal === letter;
        var isKey = String(q.key).trim().toUpperCase() === letter;
        var btnCls = 'border-slate-200 bg-slate-50/70 hover:border-teal-400 hover:bg-teal-50/60 text-slate-800';
        var badgeCls = 'bg-white border border-slate-300 text-slate-700';

        if (checkRes) {
          if (isKey) {
            btnCls = 'border-emerald-500 bg-emerald-50 text-emerald-900 font-medium';
            badgeCls = 'bg-emerald-600 border-emerald-600 text-white';
          } else if (isSelected && !isKey) {
            btnCls = 'border-rose-500 bg-rose-50 text-rose-900';
            badgeCls = 'bg-rose-600 border-rose-600 text-white';
          } else {
            btnCls = 'border-slate-200 bg-slate-50/40 text-slate-500';
          }
        } else if (isSelected) {
          btnCls = 'border-teal-600 bg-teal-50 text-teal-950 ring-1 ring-teal-500';
          badgeCls = 'bg-teal-600 border-teal-600 text-white';
        }

        html += '      <button type="button" data-practice-mcq="' + n + '" data-val="' + letter + '" class="flex items-start gap-2.5 p-3 rounded-xl border text-left text-sm transition cursor-pointer ' + btnCls + '">';
        html += '        <span class="w-6 h-6 shrink-0 rounded-lg flex items-center justify-center text-xs font-bold ' + badgeCls + '">' + letter + '</span>';
        html += '        <span class="leading-snug flex-1">' + opts[i] + '</span>';
        html += '      </button>';
      }
      html += '    </div>';
    } else if (q.type === 'tf') {
      html += '    <div class="flex flex-wrap gap-3">';
      ['Đúng', 'Sai'].forEach(function (choice) {
        var isSelected = userVal === choice;
        var isKey = KHTN9.utils.gradeQuestion(q, choice).correct;
        var cls = 'border-slate-200 bg-slate-50 hover:border-teal-400 text-slate-700';
        if (checkRes) {
          if (isKey) {
            cls = 'border-emerald-500 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-400';
          } else if (isSelected && !isKey) {
            cls = 'border-rose-500 bg-rose-50 text-rose-800';
          }
        } else if (isSelected) {
          cls = 'border-teal-600 bg-teal-600 text-white shadow-sm';
        }
        html += '      <button type="button" data-practice-tf="' + n + '" data-val="' + choice + '" class="px-5 py-2 rounded-xl border text-sm font-semibold transition cursor-pointer ' + cls + '">' + choice + '</button>';
      });
      html += '    </div>';
    } else if (q.type === 'short') {
      html += '    <div class="flex flex-col sm:flex-row sm:items-center gap-2">';
      html += '      <input type="text" data-practice-short="' + n + '" value="' + esc(userVal) + '" placeholder="Nhập đáp án số (vd: 1,5 hoặc 10)..." class="w-full sm:max-w-xs px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />';
      if (checkRes && !checkRes.empty) {
        html += '      <span class="text-xs font-semibold ' + (checkRes.correct ? 'text-emerald-600' : 'text-rose-600') + '">' +
          (checkRes.correct ? 'Chính xác!' : 'Đáp án đúng: ' + esc(q.key)) + '</span>';
      }
      html += '    </div>';
    } else {
      html += '    <div>';
      html += '      <textarea rows="3" data-practice-essay="' + n + '" placeholder="Ghi nháp các bước giải hoặc ý chính của em tại đây..." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500">' + esc(userVal) + '</textarea>';
      html += '    </div>';
    }
    html += '  </div>';

    // Nút hành động
    html += '  <div class="flex flex-wrap items-center gap-2.5">';
    html += '    <button type="button" data-practice-check="' + n + '" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-teal-600 hover:bg-teal-700 text-white shadow-sm transition cursor-pointer">';
    html += '      <i data-lucide="check-circle-2" class="w-4 h-4"></i>';
    html += '      <span>Kiểm tra &amp; Xem lời giải</span>';
    html += '    </button>';
    if (checkRes) {
      html += '    <button type="button" data-practice-reset="' + n + '" class="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer">';
      html += '      <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i> Làm lại';
      html += '    </button>';
    }
    html += '  </div>';

    // Khối kết quả & lời giải
    if (checkRes) {
      var bannerCls = 'bg-sky-50 border-sky-200 text-sky-900';
      var statusTitle = 'Đáp án tham khảo &amp; Lời giải chi tiết';
      if (checkRes.graded && !checkRes.empty) {
        if (checkRes.correct) {
          bannerCls = 'bg-emerald-50 border-emerald-200 text-emerald-900';
          statusTitle = 'Chính xác! Làm tốt lắm.';
        } else {
          bannerCls = 'bg-rose-50 border-rose-200 text-rose-900';
          statusTitle = 'Chưa đúng — câu này đã được lưu vào Sổ câu sai.';
        }
      } else if (checkRes.empty && q.type !== 'essay') {
        bannerCls = 'bg-amber-50 border-amber-200 text-amber-900';
        statusTitle = 'Em chưa chọn/nhập đáp án — xem đáp án chuẩn bên dưới:';
      }

      html += '  <div class="mt-4 p-4 rounded-xl border ' + bannerCls + ' text-sm space-y-2">';
      html += '    <div class="flex flex-wrap items-center justify-between gap-2">';
      html += '      <div class="font-bold flex items-center gap-1.5">';
      html += '        <i data-lucide="' + (checkRes.correct ? 'sparkles' : (checkRes.graded && !checkRes.empty ? 'alert-circle' : 'lightbulb')) + '" class="w-4 h-4"></i>';
      html += '        <span>' + statusTitle + '</span>';
      html += '      </div>';
      if (checkRes.correct && inWrong) {
        html += '      <button type="button" data-remove-wrong="' + n + '" class="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer">';
        html += '        <i data-lucide="check" class="w-3.5 h-3.5"></i> Đã thuộc — Xóa khỏi Sổ sai';
        html += '      </button>';
      }
      html += '    </div>';
      if (q.ans) {
        html += '    <div class="pt-1 border-t border-black/10"><span class="font-semibold">Đáp án chuẩn:</span> ' + q.ans + '</div>';
      } else if (q.key) {
        html += '    <div class="pt-1 border-t border-black/10"><span class="font-semibold">Đáp án chuẩn:</span> ' + esc(q.key) + '</div>';
      }
      if (q.sol) {
        html += '    <div class="pt-1 space-y-1"><div class="font-semibold">Lời giải chi tiết:</div><div class="leading-relaxed">' + q.sol + '</div></div>';
      }
      html += '  </div>';
    }

    html += '</article>';
    return html;
  }

  function renderPagination(currentPage, totalPages) {
    var html = '<div class="flex flex-wrap items-center justify-center gap-1.5 mt-6 no-print">';
    html += '<button type="button" data-page="' + Math.max(1, currentPage - 1) + '" ' + (currentPage <= 1 ? 'disabled' : '') + ' class="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer">Trước</button>';
    for (var p = 1; p <= totalPages; p++) {
      var active = p === currentPage;
      html += '<button type="button" data-page="' + p + '" class="w-9 h-9 rounded-xl border text-xs sm:text-sm font-semibold transition cursor-pointer ' +
        (active ? 'bg-teal-600 text-white border-teal-600 shadow-sm' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50') + '">' + p + '</button>';
    }
    html += '<button type="button" data-page="' + Math.min(totalPages, currentPage + 1) + '" ' + (currentPage >= totalPages ? 'disabled' : '') + ' class="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer">Sau</button>';
    html += '</div>';
    return html;
  }

  function bindPracticeEvents(container) {
    // Filter buttons & inputs
    container.querySelectorAll('[data-filter-part]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        practiceState.part = btn.getAttribute('data-filter-part');
        practiceState.chapter = 'Tất cả';
        practiceState.page = 1;
        renderPracticeTab(container);
      });
    });

    var chSel = container.querySelector('#filter-chapter');
    if (chSel) {
      chSel.addEventListener('change', function () {
        practiceState.chapter = chSel.value;
        practiceState.page = 1;
        renderPracticeTab(container);
      });
    }

    var typeSel = container.querySelector('#filter-type');
    if (typeSel) {
      typeSel.addEventListener('change', function () {
        practiceState.type = typeSel.value;
        practiceState.page = 1;
        renderPracticeTab(container);
      });
    }

    var lvSel = container.querySelector('#filter-level');
    if (lvSel) {
      lvSel.addEventListener('change', function () {
        practiceState.level = lvSel.value;
        practiceState.page = 1;
        renderPracticeTab(container);
      });
    }

    var searchInp = container.querySelector('#filter-search');
    if (searchInp) {
      searchInp.addEventListener('input', function () {
        var pos = searchInp.selectionStart;
        practiceState.search = searchInp.value;
        practiceState.page = 1;
        renderPracticeTab(container);
        var nextInp = container.querySelector('#filter-search');
        if (nextInp) {
          nextInp.focus();
          try { nextInp.setSelectionRange(pos, pos); } catch (e) {}
        }
      });
    }

    var toggleWrongBtn = container.querySelector('#btn-toggle-only-wrong');
    if (toggleWrongBtn) {
      toggleWrongBtn.addEventListener('click', function () {
        practiceState.onlyWrong = !practiceState.onlyWrong;
        practiceState.page = 1;
        renderPracticeTab(container);
      });
    }

    var resetBtn = container.querySelector('#btn-reset-practice-filter');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        practiceState.part = 'Tất cả';
        practiceState.chapter = 'Tất cả';
        practiceState.type = 'Tất cả';
        practiceState.level = 'Tất cả';
        practiceState.search = '';
        practiceState.onlyWrong = false;
        practiceState.page = 1;
        renderPracticeTab(container);
      });
    }

    container.querySelectorAll('[data-pagesize]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var val = btn.getAttribute('data-pagesize');
        practiceState.pageSize = val === 'all' ? 'all' : Number(val);
        practiceState.page = 1;
        renderPracticeTab(container);
      });
    });

    container.querySelectorAll('[data-page]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        practiceState.page = Number(btn.getAttribute('data-page')) || 1;
        renderPracticeTab(container);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    // Interactions inside cards (re-render only that single card to keep scroll & performance super smooth!)
    function refreshSinglePracticeCard(n) {
      var qs = getQuestions();
      var q = null;
      for (var i = 0; i < qs.length; i++) {
        if (qs[i].n === n) { q = qs[i]; break; }
      }
      if (!q) return;
      var oldCard = container.querySelector('#practice-card-' + n);
      if (!oldCard) return;
      var wrapper = document.createElement('div');
      wrapper.innerHTML = renderPracticeCard(q, getWrongSet());
      var newCard = wrapper.firstElementChild;
      oldCard.parentNode.replaceChild(newCard, oldCard);
      bindSinglePracticeCardEvents(newCard);
      retypeset(newCard);
    }

    function bindSinglePracticeCardEvents(scopeEl) {
      scopeEl.querySelectorAll('[data-practice-mcq]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var n = Number(btn.getAttribute('data-practice-mcq'));
          practiceState.answers[n] = btn.getAttribute('data-val');
          refreshSinglePracticeCard(n);
        });
      });

      scopeEl.querySelectorAll('[data-practice-tf]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var n = Number(btn.getAttribute('data-practice-tf'));
          practiceState.answers[n] = btn.getAttribute('data-val');
          refreshSinglePracticeCard(n);
        });
      });

      scopeEl.querySelectorAll('[data-practice-short]').forEach(function (inp) {
        inp.addEventListener('input', function () {
          var n = Number(inp.getAttribute('data-practice-short'));
          practiceState.answers[n] = inp.value;
        });
        inp.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            var n = Number(inp.getAttribute('data-practice-short'));
            checkPracticeQuestion(n);
          }
        });
      });

      scopeEl.querySelectorAll('[data-practice-essay]').forEach(function (ta) {
        ta.addEventListener('input', function () {
          var n = Number(ta.getAttribute('data-practice-essay'));
          practiceState.answers[n] = ta.value;
        });
      });

      scopeEl.querySelectorAll('[data-practice-check]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var n = Number(btn.getAttribute('data-practice-check'));
          checkPracticeQuestion(n);
        });
      });

      scopeEl.querySelectorAll('[data-practice-reset]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var n = Number(btn.getAttribute('data-practice-reset'));
          delete practiceState.answers[n];
          delete practiceState.checked[n];
          refreshSinglePracticeCard(n);
        });
      });

      scopeEl.querySelectorAll('[data-remove-wrong]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var n = Number(btn.getAttribute('data-remove-wrong'));
          removeWrongId(n);
          KHTN9.ui.toast('Đã xóa Câu ' + n + ' khỏi Sổ câu sai!', 'success');
          if (practiceState.onlyWrong) {
            renderPracticeTab(container);
          } else {
            refreshSinglePracticeCard(n);
            var badgeBtn = container.querySelector('#btn-toggle-only-wrong span');
            if (badgeBtn) badgeBtn.textContent = 'Chỉ câu trong Sổ sai (' + KHTN9.state.wrongIds.length + ')';
          }
        });
      });
    }

    function checkPracticeQuestion(n) {
      var qs = getQuestions();
      var q = null;
      for (var i = 0; i < qs.length; i++) {
        if (qs[i].n === n) { q = qs[i]; break; }
      }
      if (!q) return;

      var val = practiceState.answers[n] !== undefined ? String(practiceState.answers[n]).trim() : '';
      if (q.type === 'essay') {
        practiceState.checked[n] = { graded: false, correct: false, empty: !val };
        refreshSinglePracticeCard(n);
        return;
      }

      if (!val) {
        practiceState.checked[n] = { graded: false, correct: false, empty: true };
        KHTN9.ui.toast('Chưa chọn/nhập đáp án — hiển thị đáp án tham khảo.', 'info');
        refreshSinglePracticeCard(n);
        return;
      }

      var res = KHTN9.utils.gradeQuestion(q, val);
      practiceState.checked[n] = { graded: res.graded, correct: res.correct, empty: false };
      if (res.graded && !res.correct) {
        addWrongId(n);
        var badgeBtn = container.querySelector('#btn-toggle-only-wrong span');
        if (badgeBtn) badgeBtn.textContent = 'Chỉ câu trong Sổ sai (' + KHTN9.state.wrongIds.length + ')';
      }
      refreshSinglePracticeCard(n);
    }

    bindSinglePracticeCardEvents(container);
  }

  /* ==========================================================================
     TAB 2: LÀM ĐỀ & NỘP BÀI (EXAM)
     ========================================================================== */
  function renderExamTab(container) {
    if (examState.phase === 'taking' && examState.session) {
      renderExamTaking(container);
    } else if (examState.phase === 'result' && examState.session && examState.session.result) {
      renderExamResult(container);
    } else {
      examState.phase = 'setup';
      renderExamSetup(container);
    }
  }

  function getMatrixPoolCounts(level) {
    var qs = getQuestions();
    var counts = { mcq: 0, tf: 0, short: 0, essay: 0 };
    for (var i = 0; i < qs.length; i++) {
      var q = qs[i];
      if (level !== 'Tất cả' && q.level !== level) continue;
      if (counts[q.type] !== undefined) counts[q.type]++;
    }
    return counts;
  }

  function renderExamSetup(container) {
    var esc = KHTN9.utils.escapeHtml;
    var qs = getQuestions();
    var info = KHTN9.state.studentInfo || { name: '', cls: '' };
    var cfg = examState.config;
    var wrongCount = (KHTN9.state.wrongIds || []).length;

    var partCounts = { 'Vật lí': 0, 'Hóa học': 0, 'Sinh học': 0 };
    for (var i = 0; i < qs.length; i++) {
      if (partCounts[qs[i].part] !== undefined) partCounts[qs[i].part]++;
    }

    var pool = getMatrixPoolCounts(cfg.matrix.level);
    // Clamp matrix values cleanly
    TYPES.forEach(function (t) {
      if (cfg.matrix[t] > pool[t]) cfg.matrix[t] = pool[t];
      if (cfg.matrix[t] < 0) cfg.matrix[t] = 0;
    });
    var matrixTotal = cfg.matrix.mcq + cfg.matrix.tf + cfg.matrix.short + cfg.matrix.essay;

    var modes = [
      {
        id: 'all',
        icon: 'layers',
        title: 'Toàn bộ đề cương',
        desc: 'Làm trọn bộ ' + qs.length + ' câu hỏi tổng hợp 3 phân môn.'
      },
      {
        id: 'part',
        icon: 'atom',
        title: 'Theo phân môn',
        desc: 'Tập trung ôn sâu Vật lí (' + partCounts['Vật lí'] + '), Hóa học (' + partCounts['Hóa học'] + ') hoặc Sinh học (' + partCounts['Sinh học'] + ').'
      },
      {
        id: 'quick20',
        icon: 'zap',
        title: 'Đề kiểm tra nhanh 20 câu',
        desc: 'Tỉ lệ cân đối Vật lí – Hóa học – Sinh học, phù hợp luyện tập 30–45 phút.'
      },
      {
        id: 'wrong',
        icon: 'bookmark-x',
        title: 'Ôn lại Sổ câu sai',
        desc: wrongCount > 0 ? ('Luyện lại ' + wrongCount + ' câu đã từng làm sai.') : 'Chưa có câu nào trong Sổ câu sai.'
      },
      {
        id: 'matrix',
        icon: 'sliders-horizontal',
        title: 'Ma trận tự chọn',
        desc: 'Tùy chỉnh số câu từng dạng (Trắc nghiệm, Đúng/Sai, Trả lời ngắn, Tự luận) & mức độ.'
      }
    ];

    var html = '<div class="max-w-4xl mx-auto space-y-5">';

    // Thẻ thông tin học sinh
    html += '<section class="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6">';
    html += '  <h2 class="text-lg font-bold text-slate-900 flex items-center gap-2 mb-4">';
    html += '    <i data-lucide="user-check" class="w-5 h-5 text-teal-600"></i>';
    html += '    <span>1. Thông tin học sinh</span>';
    html += '  </h2>';
    html += '  <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">';
    html += '    <div>';
    html += '      <label for="exam-student-name" class="block text-xs font-semibold text-slate-700 mb-1.5">Họ và tên <span class="text-rose-500">*</span></label>';
    html += '      <input id="exam-student-name" type="text" value="' + esc(info.name) + '" placeholder="Ví dụ: Nguyễn Minh Anh" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />';
    html += '    </div>';
    html += '    <div>';
    html += '      <label for="exam-student-cls" class="block text-xs font-semibold text-slate-700 mb-1.5">Lớp <span class="text-rose-500">*</span></label>';
    html += '      <input id="exam-student-cls" type="text" value="' + esc(info.cls) + '" placeholder="Ví dụ: 9A1" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />';
    html += '    </div>';
    html += '  </div>';
    html += '</section>';

    // Thẻ chọn chế độ tạo đề
    html += '<section class="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6">';
    html += '  <h2 class="text-lg font-bold text-slate-900 flex items-center gap-2 mb-4">';
    html += '    <i data-lucide="file-spreadsheet" class="w-5 h-5 text-teal-600"></i>';
    html += '    <span>2. Chọn chế độ tạo đề</span>';
    html += '  </h2>';

    html += '  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-4">';
    modes.forEach(function (m) {
      var active = cfg.mode === m.id;
      var disabled = m.id === 'wrong' && wrongCount === 0;
      html += '    <button type="button" data-exam-mode="' + m.id + '" ' + (disabled ? 'disabled' : '') + ' class="text-left p-4 rounded-xl border transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ' +
        (active
          ? 'border-teal-600 bg-teal-50/80 ring-2 ring-teal-500/30'
          : 'border-slate-200 bg-slate-50/50 hover:border-teal-300 hover:bg-teal-50/30') + '">';
      html += '      <div class="flex items-center gap-2 mb-1.5">';
      html += '        <i data-lucide="' + m.icon + '" class="w-4 h-4 ' + (active ? 'text-teal-700' : 'text-slate-500') + '"></i>';
      html += '        <span class="font-bold text-sm ' + (active ? 'text-teal-900' : 'text-slate-800') + '">' + esc(m.title) + '</span>';
      html += '      </div>';
      html += '      <p class="text-xs text-slate-600 leading-relaxed">' + esc(m.desc) + '</p>';
      html += '    </button>';
    });
    html += '  </div>';

    // Cấu hình bổ sung theo chế độ
    if (cfg.mode === 'part') {
      html += '  <div class="p-4 rounded-xl bg-teal-50/60 border border-teal-200 mb-4">';
      html += '    <div class="text-xs font-bold text-teal-900 mb-2">Chọn phân môn muốn luyện tập:</div>';
      html += '    <div class="flex flex-wrap gap-2">';
      PARTS.forEach(function (p) {
        var active = cfg.part === p;
        html += '      <button type="button" data-exam-part="' + esc(p) + '" class="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition cursor-pointer ' +
          (active ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-slate-700 border-slate-200 hover:border-teal-400') + '">' +
          esc(p) + ' (' + (partCounts[p] || 0) + ' câu)</button>';
      });
      html += '    </div>';
      html += '  </div>';
    } else if (cfg.mode === 'matrix') {
      html += '  <div class="p-4 rounded-xl bg-teal-50/60 border border-teal-200 mb-4 space-y-3">';
      html += '    <div class="flex flex-wrap items-center justify-between gap-2">';
      html += '      <span class="text-xs font-bold text-teal-900">Tùy chỉnh số câu theo ma trận (Tổng: <span id="matrix-total-badge" class="text-teal-700">' + matrixTotal + ' câu</span>)</span>';
      html += '      <div class="flex items-center gap-2">';
      html += '        <label class="text-xs font-semibold text-slate-700">Mức độ:</label>';
      html += '        <select id="exam-matrix-level" class="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-medium">';
      ['Tất cả'].concat(LEVELS).forEach(function (lv) {
        html += '          <option value="' + lv + '"' + (cfg.matrix.level === lv ? ' selected' : '') + '>' + esc(lv) + '</option>';
      });
      html += '        </select>';
      html += '      </div>';
      html += '    </div>';
      html += '    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">';
      TYPES.forEach(function (t) {
        html += '      <div class="bg-white p-3 rounded-xl border border-slate-200">';
        html += '        <label class="block text-xs font-semibold text-slate-700 mb-1">' + esc(KHTN9.utils.typeLabel(t)) + '</label>';
        html += '        <input type="number" min="0" max="' + pool[t] + '" data-matrix-type="' + t + '" value="' + cfg.matrix[t] + '" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm font-bold text-slate-900" />';
        html += '        <div class="text-[11px] text-slate-400 mt-1">Tối đa: ' + pool[t] + ' câu</div>';
        html += '      </div>';
      });
      html += '    </div>';
      html += '  </div>';
    }

    // Tùy chọn trộn & thời gian
    html += '  <div class="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4 items-center">';
    html += '    <div class="flex flex-col gap-2.5">';
    html += '      <label class="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">';
    html += '        <input id="opt-shuffle-q" type="checkbox" ' + (cfg.shuffleQuestions ? 'checked' : '') + ' class="w-4 h-4 accent-teal-600 rounded" />';
    html += '        <span>Trộn thứ tự câu hỏi</span>';
    html += '      </label>';
    html += '      <label class="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">';
    html += '        <input id="opt-shuffle-opts" type="checkbox" ' + (cfg.shuffleOptions ? 'checked' : '') + ' class="w-4 h-4 accent-teal-600 rounded" />';
    html += '        <span>Trộn thứ tự đáp án A–D (trắc nghiệm)</span>';
    html += '      </label>';
    html += '    </div>';

    html += '    <div>';
    html += '      <label for="opt-time-minutes" class="block text-xs font-semibold text-slate-600 mb-1.5">Thời gian làm bài</label>';
    html += '      <select id="opt-time-minutes" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500">';
    [15, 30, 45, 60, 90, 0].forEach(function (mins) {
      html += '        <option value="' + mins + '"' + (Number(cfg.timeMinutes) === mins ? ' selected' : '') + '>' + (mins === 0 ? 'Không giới hạn thời gian' : mins + ' phút') + '</option>';
    });
    html += '      </select>';
    html += '    </div>';
    html += '  </div>';
    html += '</section>';

    // Nút Bắt đầu
    html += '<div class="flex justify-end">';
    html += '  <button type="button" id="btn-start-exam" class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-2xl text-base font-bold bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white shadow-lg shadow-teal-600/20 transition cursor-pointer">';
    html += '    <i data-lucide="play" class="w-5 h-5"></i>';
    html += '    <span>Bắt đầu làm bài</span>';
    html += '  </button>';
    html += '</div>';

    html += '</div>';
    container.innerHTML = html;
    bindExamSetupEvents(container);
    retypeset(container);
  }

  function bindExamSetupEvents(container) {
    var nameInp = container.querySelector('#exam-student-name');
    var clsInp = container.querySelector('#exam-student-cls');

    if (nameInp) {
      nameInp.addEventListener('input', function () {
        KHTN9.state.studentInfo.name = nameInp.value;
      });
    }
    if (clsInp) {
      clsInp.addEventListener('input', function () {
        KHTN9.state.studentInfo.cls = clsInp.value;
      });
    }

    container.querySelectorAll('[data-exam-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        examState.config.mode = btn.getAttribute('data-exam-mode');
        renderExamSetup(container);
      });
    });

    container.querySelectorAll('[data-exam-part]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        examState.config.part = btn.getAttribute('data-exam-part');
        renderExamSetup(container);
      });
    });

    var lvSel = container.querySelector('#exam-matrix-level');
    if (lvSel) {
      lvSel.addEventListener('change', function () {
        examState.config.matrix.level = lvSel.value;
        renderExamSetup(container);
      });
    }

    container.querySelectorAll('[data-matrix-type]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var t = inp.getAttribute('data-matrix-type');
        var max = Number(inp.getAttribute('max')) || 0;
        var val = Math.max(0, Math.min(max, parseInt(inp.value, 10) || 0));
        examState.config.matrix[t] = val;
        var total = examState.config.matrix.mcq + examState.config.matrix.tf + examState.config.matrix.short + examState.config.matrix.essay;
        var badge = container.querySelector('#matrix-total-badge');
        if (badge) badge.textContent = total + ' câu';
      });
    });

    var shufQ = container.querySelector('#opt-shuffle-q');
    if (shufQ) shufQ.addEventListener('change', function () { examState.config.shuffleQuestions = shufQ.checked; });

    var shufO = container.querySelector('#opt-shuffle-opts');
    if (shufO) shufO.addEventListener('change', function () { examState.config.shuffleOptions = shufO.checked; });

    var timeSel = container.querySelector('#opt-time-minutes');
    if (timeSel) timeSel.addEventListener('change', function () { examState.config.timeMinutes = Number(timeSel.value); });

    var startBtn = container.querySelector('#btn-start-exam');
    if (startBtn) {
      startBtn.addEventListener('click', function () {
        var name = (nameInp ? nameInp.value : '').trim();
        var cls = (clsInp ? clsInp.value : '').trim();
        if (!name) {
          if (nameInp) { KHTN9.ui.shake(nameInp); nameInp.focus(); }
          KHTN9.ui.toast('Vui lòng nhập Họ và tên trước khi bắt đầu!', 'error');
          return;
        }
        if (!cls) {
          if (clsInp) { KHTN9.ui.shake(clsInp); clsInp.focus(); }
          KHTN9.ui.toast('Vui lòng nhập Lớp trước khi bắt đầu!', 'error');
          return;
        }
        KHTN9.state.studentInfo = { name: name, cls: cls };
        KHTN9.storage.saveStudentInfo();
        startExamSession(container);
      });
    }
  }

  function buildExamQuestions() {
    var qs = getQuestions();
    var cfg = examState.config;
    var selected = [];
    var label = '';
    var scope = '';

    if (cfg.mode === 'all') {
      selected = qs.slice();
      label = 'Toàn bộ đề cương (' + selected.length + ' câu)';
      scope = 'Toàn bộ đề cương';
    } else if (cfg.mode === 'part') {
      selected = qs.filter(function (q) { return q.part === cfg.part; });
      label = 'Ôn phân môn ' + cfg.part + ' (' + selected.length + ' câu)';
      scope = cfg.part;
    } else if (cfg.mode === 'quick20') {
      // Cân đối 3 phân môn: mục tiêu ~7 Lý, ~7 Hóa, ~6 Sinh (tổng tối đa 20)
      var targets = { 'Vật lí': 7, 'Hóa học': 7, 'Sinh học': 6 };
      var chosenIds = {};
      PARTS.forEach(function (p) {
        var partPool = KHTN9.utils.shuffle(qs.filter(function (q) { return q.part === p; }));
        var take = partPool.slice(0, targets[p]);
        for (var i = 0; i < take.length; i++) {
          selected.push(take[i]);
          chosenIds[take[i].n] = true;
        }
      });
      if (selected.length < 20) {
        var rest = KHTN9.utils.shuffle(qs.filter(function (q) { return !chosenIds[q.n]; }));
        selected = selected.concat(rest.slice(0, 20 - selected.length));
      }
      label = 'Đề kiểm tra nhanh ' + selected.length + ' câu';
      scope = 'Kiểm tra nhanh 20 câu';
    } else if (cfg.mode === 'wrong') {
      var wrongSet = getWrongSet();
      selected = qs.filter(function (q) { return !!wrongSet[String(q.n)]; });
      label = 'Ôn lại Sổ câu sai (' + selected.length + ' câu)';
      scope = 'Sổ câu sai';
    } else if (cfg.mode === 'matrix') {
      var lv = cfg.matrix.level;
      TYPES.forEach(function (t) {
        var want = Number(cfg.matrix[t]) || 0;
        if (want <= 0) return;
        var pool = qs.filter(function (q) {
          return q.type === t && (lv === 'Tất cả' || q.level === lv);
        });
        pool = KHTN9.utils.shuffle(pool);
        selected = selected.concat(pool.slice(0, want));
      });
      label = 'Đề theo ma trận tự chọn (' + selected.length + ' câu)';
      scope = 'Ma trận tự chọn (' + lv + ')';
    }

    if (cfg.shuffleQuestions) {
      selected = KHTN9.utils.shuffle(selected);
    } else {
      selected.sort(function (a, b) { return a.n - b.n; });
    }

    var items = selected.map(function (q, idx) {
      var displayOpts = [];
      var correctDisplayLetter = q.key || '';

      if (q.type === 'mcq') {
        var rawOpts = (q.opts || []).slice(0, 4).map(function (html, oIdx) {
          return { origLetter: LETTERS[oIdx], html: html };
        });
        if (cfg.shuffleOptions) {
          rawOpts = KHTN9.utils.shuffle(rawOpts);
        }
        var origKey = String(q.key || '').trim().toUpperCase();
        for (var i = 0; i < rawOpts.length; i++) {
          var dispLetter = LETTERS[i];
          displayOpts.push({
            displayLetter: dispLetter,
            origLetter: rawOpts[i].origLetter,
            html: rawOpts[i].html
          });
          if (rawOpts[i].origLetter === origKey) {
            correctDisplayLetter = dispLetter;
          }
        }
      }

      return {
        index: idx,
        q: q,
        displayOpts: displayOpts,
        correctDisplayLetter: correctDisplayLetter
      };
    });

    return { items: items, label: label, scope: scope };
  }

  function startExamSession(container) {
    var built = buildExamQuestions();
    if (!built.items.length) {
      KHTN9.ui.toast('Không có câu hỏi nào phù hợp với cấu hình đã chọn!', 'error');
      return;
    }

    clearExamTimer();
    var durationSec = (Number(examState.config.timeMinutes) || 0) * 60;

    examState.session = {
      id: Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      mode: examState.config.mode,
      label: built.label,
      scope: built.scope,
      items: built.items,
      answers: {},
      flagged: {},
      startTime: Date.now(),
      durationSec: durationSec,
      remainingSec: durationSec,
      elapsedSec: 0,
      timerId: null,
      submitting: false,
      result: null
    };

    examState.phase = 'taking';
    startExamTimer();
    renderExamTaking(container);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function startExamTimer() {
    clearExamTimer();
    var session = examState.session;
    if (!session) return;

    session.timerId = setInterval(function () {
      if (!examState.session || examState.phase !== 'taking') {
        clearExamTimer();
        return;
      }
      session.elapsedSec = Math.floor((Date.now() - session.startTime) / 1000);
      var timerEl = document.getElementById('exam-timer-text');

      if (session.durationSec > 0) {
        session.remainingSec = Math.max(0, session.durationSec - session.elapsedSec);
        if (timerEl) {
          timerEl.textContent = KHTN9.utils.formatDuration(session.remainingSec);
          if (session.remainingSec <= 300) {
            timerEl.classList.add('text-rose-600');
          }
        }
        if (session.remainingSec <= 0) {
          clearExamTimer();
          KHTN9.ui.toast('Đã hết giờ làm bài — hệ thống tự động nộp bài!', 'warning');
          if (KHTN9.state.studentTab !== 'exam') {
            KHTN9.ui.setStudentTab('exam');
          }
          finishExamSession();
        }
      } else {
        if (timerEl) {
          timerEl.textContent = KHTN9.utils.formatDuration(session.elapsedSec);
        }
      }
    }, 1000);
  }

  function isItemAnswered(session, idx) {
    var val = session.answers[idx];
    return val !== undefined && String(val).trim() !== '';
  }

  function countAnswered(session) {
    var c = 0;
    for (var i = 0; i < session.items.length; i++) {
      if (isItemAnswered(session, i)) c++;
    }
    return c;
  }

  function renderExamTaking(container) {
    var esc = KHTN9.utils.escapeHtml;
    var session = examState.session;
    var total = session.items.length;
    var answeredCount = countAnswered(session);
    var info = KHTN9.state.studentInfo || {};
    var timeText = session.durationSec > 0
      ? KHTN9.utils.formatDuration(session.remainingSec)
      : KHTN9.utils.formatDuration(session.elapsedSec);

    var html = '';

    // Sticky top bar
    html += '<div id="exam-sticky-bar" class="sticky top-16 z-30 bg-white/95 backdrop-blur border border-slate-200 rounded-2xl shadow-sm px-4 py-3 mb-5">';
    html += '  <div class="flex flex-wrap items-center justify-between gap-3">';
    html += '    <div class="min-w-0">';
    html += '      <div class="text-sm sm:text-base font-bold text-slate-900 truncate">' + esc(session.label) + '</div>';
    html += '      <div class="text-xs text-slate-500">' + esc(info.name) + ' · Lớp ' + esc(info.cls) + '</div>';
    html += '    </div>';
    html += '    <div class="flex flex-wrap items-center gap-2 sm:gap-3">';
    html += '      <div class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs sm:text-sm font-bold">';
    html += '        <i data-lucide="clock" class="w-4 h-4 text-teal-600"></i>';
    html += '        <span>' + (session.durationSec > 0 ? 'Còn: ' : 'Đã làm: ') + '<span id="exam-timer-text" class="tabular-nums">' + timeText + '</span></span>';
    html += '      </div>';
    html += '      <div class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 text-teal-800 border border-teal-200 text-xs sm:text-sm font-bold">';
    html += '        <span id="exam-progress-text">' + answeredCount + '/' + total + '</span> câu';
    html += '      </div>';
    html += '      <button type="button" id="btn-exam-exit" class="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer">';
    html += '        Thoát';
    html += '      </button>';
    html += '    </div>';
    html += '  </div>';
    html += '</div>';

    // Grid layout: Questions (left) + Navigator sidebar (right on desktop, top compact on mobile)
    html += '<div class="grid grid-cols-1 lg:grid-cols-[1fr_270px] gap-5 items-start">';

    // Navigator (mobile first via order-1 lg:order-2)
    html += '  <aside id="exam-nav-aside" class="order-1 lg:order-2 lg:sticky lg:top-36 bg-white rounded-2xl border border-slate-200 shadow-sm p-4">';
    html += '    <div class="flex items-center justify-between mb-3">';
    html += '      <h3 class="text-sm font-bold text-slate-900">Bảng câu hỏi</h3>';
    html += '      <span class="text-xs text-slate-500" id="exam-nav-summary">' + answeredCount + '/' + total + '</span>';
    html += '    </div>';
    html += '    <div class="grid grid-cols-8 sm:grid-cols-10 lg:grid-cols-5 gap-1.5 max-h-60 lg:max-h-[60vh] overflow-y-auto pr-1">';
    for (var i = 0; i < total; i++) {
      html += '      <button type="button" data-nav-idx="' + i + '" class="' + getNavBtnClass(session, i) + '">' + (i + 1) + '</button>';
    }
    html += '    </div>';
    html += '    <div class="mt-3 pt-3 border-t border-slate-100 flex flex-wrap gap-3 text-[11px] text-slate-500">';
    html += '      <span class="inline-flex items-center gap-1"><span class="w-3 h-3 rounded bg-teal-600 inline-block"></span> Đã làm</span>';
    html += '      <span class="inline-flex items-center gap-1"><span class="w-3 h-3 rounded border border-slate-300 bg-white inline-block"></span> Chưa làm</span>';
    html += '      <span class="inline-flex items-center gap-1"><span class="w-3 h-3 rounded ring-2 ring-amber-400 bg-amber-50 inline-block"></span> Gắn cờ</span>';
    html += '    </div>';
    html += '  </aside>';

    // Danh sách câu hỏi
    html += '  <div class="order-2 lg:order-1 space-y-4">';
    for (var idx = 0; idx < total; idx++) {
      html += renderExamQuestionCard(session, idx);
    }
    html += '    <div class="pt-2 flex justify-end">';
    html += '      <button type="button" id="btn-exam-submit-bottom" class="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-orange-500 hover:bg-orange-600 text-white shadow-md transition cursor-pointer">';
    html += '        <i data-lucide="send" class="w-4 h-4"></i> Hoàn tất &amp; Nộp bài';
    html += '      </button>';
    html += '    </div>';
    html += '  </div>';

    html += '</div>';

    container.innerHTML = html;
    syncExamStickyOffsets(container);
    bindExamTakingEvents(container);
    retypeset(container);
  }

  function syncExamStickyOffsets(container) {
    var header = document.getElementById('app-header');
    var bar = container.querySelector('#exam-sticky-bar');
    var aside = container.querySelector('#exam-nav-aside');
    var headerH = header ? Math.ceil(header.getBoundingClientRect().height) : 64;
    if (bar) bar.style.top = (headerH + 4) + 'px';
    if (aside) {
      var barH = bar ? Math.ceil(bar.getBoundingClientRect().height) : 64;
      aside.style.top = (headerH + barH + 12) + 'px';
    }
  }

  function getNavBtnClass(session, idx) {
    var answered = isItemAnswered(session, idx);
    var flagged = !!session.flagged[idx];
    var base = 'h-8 rounded-lg text-xs font-bold border transition cursor-pointer flex items-center justify-center ';
    if (answered) {
      base += 'bg-teal-600 text-white border-teal-600 ';
    } else {
      base += 'bg-white text-slate-700 border-slate-200 hover:border-teal-400 ';
    }
    if (flagged) {
      base += 'ring-2 ring-amber-400 ring-offset-1 ';
    }
    return base;
  }

  function renderExamQuestionCard(session, idx) {
    var esc = KHTN9.utils.escapeHtml;
    var item = session.items[idx];
    var q = item.q;
    var val = session.answers[idx] !== undefined ? session.answers[idx] : '';
    var flagged = !!session.flagged[idx];

    var html = '<article id="exam-q-' + idx + '" class="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6 scroll-mt-36">';
    html += '  <div class="flex flex-wrap items-center justify-between gap-2 mb-3">';
    html += '    <div class="flex flex-wrap items-center gap-1.5">';
    html += '      <span class="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-bold bg-slate-800 text-white">Câu ' + (idx + 1) + '</span>';
    html += '      <span class="inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-medium bg-slate-100 text-slate-500">Gốc #' + q.n + '</span>';
    html += '      <span class="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-semibold ' + KHTN9.utils.partBadgeClass(q.part) + '">' + esc(q.part) + '</span>';
    html += '      <span class="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-semibold ' + KHTN9.utils.levelBadgeClass(q.level) + '">' + esc(q.level) + '</span>';
    html += '      <span class="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700">' + esc(KHTN9.utils.typeLabel(q.type)) + '</span>';
    html += '    </div>';
    html += '    <button type="button" data-exam-flag="' + idx + '" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ' +
      (flagged ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-amber-50') + '">';
    html += '      <i data-lucide="flag" class="w-3.5 h-3.5"></i>';
    html += '      <span>' + (flagged ? 'Đã gắn cờ' : 'Xem lại') + '</span>';
    html += '    </button>';
    html += '  </div>';

    html += '  <div class="question-stem text-slate-800 text-sm sm:text-base leading-relaxed space-y-2 mb-4">' + (q.stem || '') + '</div>';

    if (q.type === 'mcq') {
      html += '  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5" data-exam-mcq-group="' + idx + '">';
      for (var i = 0; i < item.displayOpts.length; i++) {
        var opt = item.displayOpts[i];
        var selected = val === opt.displayLetter;
        html += '    <button type="button" data-exam-mcq="' + idx + '" data-val="' + opt.displayLetter + '" class="flex items-start gap-2.5 p-3 rounded-xl border text-left text-sm transition cursor-pointer ' +
          (selected
            ? 'border-teal-600 bg-teal-50 text-teal-950 ring-1 ring-teal-500'
            : 'border-slate-200 bg-slate-50/70 hover:border-teal-400 hover:bg-teal-50/50 text-slate-800') + '">';
        html += '      <span class="exam-opt-badge w-6 h-6 shrink-0 rounded-lg flex items-center justify-center text-xs font-bold ' +
          (selected ? 'bg-teal-600 text-white border border-teal-600' : 'bg-white text-slate-700 border border-slate-300') + '">' + opt.displayLetter + '</span>';
        html += '      <span class="leading-snug flex-1">' + opt.html + '</span>';
        html += '    </button>';
      }
      html += '  </div>';
    } else if (q.type === 'tf') {
      html += '  <div class="flex flex-wrap gap-3" data-exam-tf-group="' + idx + '">';
      ['Đúng', 'Sai'].forEach(function (choice) {
        var selected = val === choice;
        html += '    <button type="button" data-exam-tf="' + idx + '" data-val="' + choice + '" class="px-5 py-2 rounded-xl border text-sm font-semibold transition cursor-pointer ' +
          (selected ? 'border-teal-600 bg-teal-600 text-white shadow-sm' : 'border-slate-200 bg-slate-50 hover:border-teal-400 text-slate-700') + '">' + choice + '</button>';
      });
      html += '  </div>';
    } else if (q.type === 'short') {
      html += '  <input type="text" data-exam-short="' + idx + '" value="' + esc(val) + '" placeholder="Nhập đáp án số (vd: 1,5 hoặc 10)..." class="w-full sm:max-w-xs px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />';
    } else {
      html += '  <textarea rows="4" data-exam-essay="' + idx + '" placeholder="Nhập câu trả lời tự luận của em tại đây..." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500">' + esc(val) + '</textarea>';
    }

    html += '</article>';
    return html;
  }

  function bindExamTakingEvents(container) {
    var session = examState.session;
    if (!session) return;

    function syncProgressAndNav(idx) {
      var answered = countAnswered(session);
      var total = session.items.length;
      var progEl = container.querySelector('#exam-progress-text');
      if (progEl) progEl.textContent = answered + '/' + total;
      var navSumEl = container.querySelector('#exam-nav-summary');
      if (navSumEl) navSumEl.textContent = answered + '/' + total;
      var navBtn = container.querySelector('[data-nav-idx="' + idx + '"]');
      if (navBtn) navBtn.className = getNavBtnClass(session, idx);
    }

    // Navigator scroll
    container.querySelectorAll('[data-nav-idx]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-nav-idx'));
        var target = container.querySelector('#exam-q-' + idx);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    // Flag toggle (in-place update)
    container.querySelectorAll('[data-exam-flag]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-exam-flag'));
        session.flagged[idx] = !session.flagged[idx];
        var flagged = !!session.flagged[idx];
        btn.className = 'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ' +
          (flagged ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-amber-50');
        var span = btn.querySelector('span');
        if (span) span.textContent = flagged ? 'Đã gắn cờ' : 'Xem lại';
        syncProgressAndNav(idx);
      });
    });

    // MCQ click (in-place class update — no MathJax re-render needed!)
    container.querySelectorAll('[data-exam-mcq]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-exam-mcq'));
        var val = btn.getAttribute('data-val');
        session.answers[idx] = val;
        var group = container.querySelector('[data-exam-mcq-group="' + idx + '"]');
        if (group) {
          group.querySelectorAll('[data-exam-mcq]').forEach(function (optBtn) {
            var sel = optBtn.getAttribute('data-val') === val;
            optBtn.className = 'flex items-start gap-2.5 p-3 rounded-xl border text-left text-sm transition cursor-pointer ' +
              (sel
                ? 'border-teal-600 bg-teal-50 text-teal-950 ring-1 ring-teal-500'
                : 'border-slate-200 bg-slate-50/70 hover:border-teal-400 hover:bg-teal-50/50 text-slate-800');
            var badge = optBtn.querySelector('.exam-opt-badge');
            if (badge) {
              badge.className = 'exam-opt-badge w-6 h-6 shrink-0 rounded-lg flex items-center justify-center text-xs font-bold ' +
                (sel ? 'bg-teal-600 text-white border border-teal-600' : 'bg-white text-slate-700 border border-slate-300');
            }
          });
        }
        syncProgressAndNav(idx);
      });
    });

    // TF click (in-place update)
    container.querySelectorAll('[data-exam-tf]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-exam-tf'));
        var val = btn.getAttribute('data-val');
        session.answers[idx] = val;
        var group = container.querySelector('[data-exam-tf-group="' + idx + '"]');
        if (group) {
          group.querySelectorAll('[data-exam-tf]').forEach(function (tfBtn) {
            var sel = tfBtn.getAttribute('data-val') === val;
            tfBtn.className = 'px-5 py-2 rounded-xl border text-sm font-semibold transition cursor-pointer ' +
              (sel ? 'border-teal-600 bg-teal-600 text-white shadow-sm' : 'border-slate-200 bg-slate-50 hover:border-teal-400 text-slate-700');
          });
        }
        syncProgressAndNav(idx);
      });
    });

    // Short & Essay inputs (in-place update, never loses focus!)
    container.querySelectorAll('[data-exam-short]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var idx = Number(inp.getAttribute('data-exam-short'));
        session.answers[idx] = inp.value;
        syncProgressAndNav(idx);
      });
    });

    container.querySelectorAll('[data-exam-essay]').forEach(function (ta) {
      ta.addEventListener('input', function () {
        var idx = Number(ta.getAttribute('data-exam-essay'));
        session.answers[idx] = ta.value;
        syncProgressAndNav(idx);
      });
    });

    // Submit & Exit
    function handleSubmitRequest() {
      var total = session.items.length;
      var answered = countAnswered(session);
      if (answered < total) {
        var unans = total - answered;
        KHTN9.ui.openModal({
          title: 'Xác nhận nộp bài',
          bodyHtml: '<p class="text-sm text-slate-700">Em còn <strong class="text-rose-600">' + unans + ' câu chưa trả lời</strong> trên tổng số ' + total + ' câu. Em có chắc chắn muốn nộp bài ngay bây giờ không?</p>',
          footerHtml:
            '<button type="button" id="modal-cancel-submit" class="px-4 py-2 rounded-xl text-sm font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer">Tiếp tục làm bài</button>' +
            '<button type="button" id="modal-confirm-submit" class="px-4 py-2 rounded-xl text-sm font-bold bg-orange-500 hover:bg-orange-600 text-white cursor-pointer">Nộp bài ngay</button>'
        });
        var cBtn = document.getElementById('modal-cancel-submit');
        var okBtn = document.getElementById('modal-confirm-submit');
        if (cBtn) cBtn.addEventListener('click', KHTN9.ui.closeModal);
        if (okBtn) okBtn.addEventListener('click', function () {
          KHTN9.ui.closeModal();
          finishExamSession();
        });
      } else {
        finishExamSession();
      }
    }

    var subBot = container.querySelector('#btn-exam-submit-bottom');
    if (subBot) subBot.addEventListener('click', handleSubmitRequest);

    var exitBtn = container.querySelector('#btn-exam-exit');
    if (exitBtn) {
      exitBtn.addEventListener('click', function () {
        KHTN9.ui.openModal({
          title: 'Thoát khỏi bài làm?',
          bodyHtml: '<p class="text-sm text-slate-700">Nếu thoát bây giờ, tiến độ bài làm hiện tại sẽ bị hủy và không được tính điểm.</p>',
          footerHtml:
            '<button type="button" id="modal-stay-exam" class="px-4 py-2 rounded-xl text-sm font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer">Ở lại làm tiếp</button>' +
            '<button type="button" id="modal-leave-exam" class="px-4 py-2 rounded-xl text-sm font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer">Thoát bài thi</button>'
        });
        var stay = document.getElementById('modal-stay-exam');
        var leave = document.getElementById('modal-leave-exam');
        if (stay) stay.addEventListener('click', KHTN9.ui.closeModal);
        if (leave) leave.addEventListener('click', function () {
          KHTN9.ui.closeModal();
          clearExamTimer();
          examState.session = null;
          examState.phase = 'setup';
          renderExamSetup(container);
        });
      });
    }
  }

  async function finishExamSession() {
    var session = examState.session;
    if (!session || session.submitting) return;
    session.submitting = true;
    clearExamTimer();

    var subBotEl = document.getElementById('btn-exam-submit-bottom');
    if (subBotEl) subBotEl.disabled = true;

    var isConnected = Boolean(KHTN9.api && KHTN9.api.isConnected());
    if (KHTN9.ui && typeof KHTN9.ui.showSubmitOverlay === 'function') {
      KHTN9.ui.showSubmitOverlay({
        status: 'loading',
        title: 'Đang nộp bài...',
        subtitle: isConnected
          ? 'Hệ thống đang chấm điểm và gửi bài về Google Sheet của giáo viên. Vui lòng chờ trong giây lát...'
          : 'Hệ thống đang chấm điểm và lưu kết quả bài làm...'
      });
    }

    if (!session.frozenElapsedSec) {
      session.frozenElapsedSec = Math.max(1, Math.floor((Date.now() - session.startTime) / 1000));
    }
    var elapsedSec = session.frozenElapsedSec;
    var minutes = Number((elapsedSec / 60).toFixed(1));
    var autoTotal = 0;
    var correct = 0;
    var essayTotal = 0;
    var essayDone = 0;

    var partStats = {
      'Vật lí': { correct: 0, total: 0 },
      'Hóa học': { correct: 0, total: 0 },
      'Sinh học': { correct: 0, total: 0 }
    };

    var detailParts = [];
    var essayParts = [];
    var reviewItems = [];
    var wrongToAdd = [];
    var wrongToRemove = [];

    for (var i = 0; i < session.items.length; i++) {
      var item = session.items[i];
      var q = item.q;
      var rawVal = session.answers[i] !== undefined ? String(session.answers[i]).trim() : '';

      if (q.type === 'essay') {
        essayTotal++;
        if (rawVal.length > 0) essayDone++;
        essayParts.push('Câu ' + q.n + ': ' + (rawVal ? rawVal : '(Bỏ trống)'));
        reviewItems.push({
          n: q.n,
          part: q.part,
          type: q.type,
          level: q.level,
          lesson: q.lesson,
          userDisplay: rawVal,
          userOrig: rawVal,
          correctDisplay: '',
          key: q.key || '',
          graded: false,
          correct: false,
          displayOpts: []
        });
      } else {
        autoTotal++;
        var origVal = rawVal;
        if (q.type === 'mcq' && rawVal) {
          for (var j = 0; j < item.displayOpts.length; j++) {
            if (item.displayOpts[j].displayLetter === rawVal) {
              origVal = item.displayOpts[j].origLetter;
              break;
            }
          }
        }

        var grade = rawVal ? KHTN9.utils.gradeQuestion(q, origVal) : { graded: true, correct: false };
        var isRight = !!grade.correct;
        if (isRight) correct++;

        if (partStats[q.part]) {
          partStats[q.part].total++;
          if (isRight) partStats[q.part].correct++;
        }

        if (isRight) {
          if (session.mode === 'wrong') {
            wrongToRemove.push(q.n);
          }
        } else {
          wrongToAdd.push(q.n);
        }

        var logAns = (q.type === 'mcq' ? origVal : rawVal) || 'Bỏ trống';
        var corrDisp = q.type === 'mcq' ? item.correctDisplayLetter : q.key;
        detailParts.push('C' + q.n + ': ' + (isRight ? '✓' : '✗') + ' [' + logAns + '/' + (q.key || '') + ']');

        reviewItems.push({
          n: q.n,
          part: q.part,
          type: q.type,
          level: q.level,
          lesson: q.lesson,
          userDisplay: rawVal,
          userOrig: origVal,
          correctDisplay: corrDisp,
          key: q.key || '',
          graded: true,
          correct: isRight,
          displayOpts: item.displayOpts
        });
      }
    }

    var score = autoTotal > 0 ? Math.round((correct / autoTotal) * 10 * 100) / 100 : null;
    var nowIso = new Date().toISOString();
    var info = KHTN9.state.studentInfo || { name: 'Học sinh', cls: '' };

    var historyEntry = {
      id: session.id,
      time: nowIso,
      name: info.name,
      cls: info.cls,
      scope: session.scope,
      correct: correct,
      autoTotal: autoTotal,
      score: score !== null ? score : 0,
      essayOnly: autoTotal === 0,
      essayDone: essayDone,
      essayTotal: essayTotal,
      minutes: minutes,
      durationSec: elapsedSec,
      exam: session.label,
      examLabel: session.label,
      sheetSynced: false,
      partStats: partStats,
      reviewItems: reviewItems
    };

    var syncState = 'local'; // 'synced' | 'local' | 'error'
    var syncErrorMsg = '';

    if (isConnected) {
      var payload = {
        action: 'submit',
        time: nowIso,
        name: info.name,
        cls: info.cls,
        scope: session.scope,
        correct: correct,
        autoTotal: autoTotal,
        score: score !== null ? score : 0,
        essayDone: essayDone,
        essayTotal: essayTotal,
        minutes: minutes,
        examLabel: session.label,
        detail: detailParts.join(' | '),
        essays: essayParts.join('\n---\n')
      };

      for (var attempt = 1; attempt <= 2; attempt++) {
        if (attempt === 2) {
          if (KHTN9.ui && typeof KHTN9.ui.showSubmitOverlay === 'function') {
            KHTN9.ui.showSubmitOverlay({
              status: 'loading',
              title: 'Đang nộp bài...',
              subtitle: 'Máy chủ Google đang bận, hệ thống đang tự động thử gửi lại (lần 2)...'
            });
          }
          await new Promise(function (resolve) { setTimeout(resolve, 1500); });
        }

        try {
          var resp = await KHTN9.api.submit(payload);
          if (resp && resp.ok) {
            syncState = 'synced';
            historyEntry.sheetSynced = true;
            syncErrorMsg = '';
            break;
          } else {
            syncState = 'error';
            syncErrorMsg = (resp && resp.error) ? resp.error : 'Không rõ lỗi từ Google Sheet';
          }
        } catch (err) {
          syncState = 'error';
          syncErrorMsg = String(err && err.message ? err.message : err);
        }
      }

      if (syncState === 'error') {
        session.submitting = false;
        if (subBotEl) subBotEl.disabled = false;
        if (KHTN9.ui && typeof KHTN9.ui.showSubmitOverlay === 'function') {
          KHTN9.ui.showSubmitOverlay({
            status: 'error',
            title: 'Chưa nộp được bài về giáo viên',
            subtitle: 'Lỗi kết nối Google Sheet (' + syncErrorMsg + '). Toàn bộ câu trả lời của em vẫn được giữ nguyên — hãy bấm "Nộp lại ngay" hoặc quay lại bài làm để nộp lại sau vài giây.',
            retryText: 'Nộp lại ngay',
            buttonText: 'Quay lại bài làm',
            onRetry: function () { finishExamSession(); }
          });
        }
        return;
      }
    }

    var wrongAdded = 0;
    var wrongCleared = 0;
    for (var wi = 0; wi < wrongToAdd.length; wi++) {
      if (!Array.isArray(KHTN9.state.wrongIds) || KHTN9.state.wrongIds.indexOf(wrongToAdd[wi]) === -1) {
        wrongAdded++;
      }
      addWrongId(wrongToAdd[wi]);
    }
    for (var wr = 0; wr < wrongToRemove.length; wr++) {
      if (Array.isArray(KHTN9.state.wrongIds) && KHTN9.state.wrongIds.indexOf(wrongToRemove[wr]) !== -1) {
        removeWrongId(wrongToRemove[wr]);
        wrongCleared++;
      }
    }

    if (!Array.isArray(KHTN9.state.history)) KHTN9.state.history = [];
    KHTN9.state.history.unshift(historyEntry);
    KHTN9.storage.saveHistory();

    session.result = {
      entry: historyEntry,
      syncState: syncState,
      syncErrorMsg: syncErrorMsg,
      wrongAdded: wrongAdded,
      wrongCleared: wrongCleared,
      reviewFilter: 'all'
    };
    session.submitting = false;
    examState.phase = 'result';

    if (_rootContainer && KHTN9.state.studentTab === 'exam') {
      renderExamResult(_rootContainer);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    if (score !== null && score >= 8.0 && KHTN9.ui && typeof KHTN9.ui.confetti === 'function') {
      KHTN9.ui.confetti();
    }

    var summaryText = historyEntry.essayOnly
      ? ('Đã hoàn thành ' + essayDone + '/' + essayTotal + ' câu tự luận')
      : ('Điểm phần tự chấm: ' + historyEntry.score.toFixed(2) + '/10 (Đúng ' + correct + '/' + autoTotal + ' câu' + (essayTotal > 0 ? ' · Tự luận ' + essayDone + '/' + essayTotal : '') + ')');

    if (KHTN9.ui && typeof KHTN9.ui.showSubmitOverlay === 'function') {
      if (syncState === 'synced') {
        KHTN9.ui.showSubmitOverlay({
          status: 'synced',
          title: 'Đã nộp bài về giáo viên!',
          subtitle: 'Bài làm của em đã được chấm và đồng bộ thành công lên Google Sheet.',
          summary: summaryText,
          buttonText: 'Xem chi tiết kết quả'
        });
      } else {
        KHTN9.ui.showSubmitOverlay({
          status: 'local',
          title: 'Đã nộp bài thành công!',
          subtitle: 'Kết quả đã được chấm và lưu trên thiết bị này (chưa kết nối Google Sheet).',
          summary: summaryText,
          buttonText: 'Xem chi tiết kết quả'
        });
      }
    }
  }

  function renderExamResult(container) {
    var esc = KHTN9.utils.escapeHtml;
    var session = examState.session;
    var res = session.result;
    var entry = res.entry;
    var filter = res.reviewFilter || 'all';

    var html = '<div class="max-w-4xl mx-auto space-y-5">';

    // Hero tổng kết điểm
    html += '<section class="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-7 pop-anim">';
    html += '  <div class="flex flex-col md:flex-row md:items-center justify-between gap-5">';
    html += '    <div>';
    html += '      <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold mb-2 ' +
      (res.syncState === 'synced'
        ? 'bg-emerald-100 text-emerald-800'
        : res.syncState === 'error'
          ? 'bg-amber-100 text-amber-800'
          : 'bg-slate-100 text-slate-700') + '">';
    html += '        <i data-lucide="' + (res.syncState === 'synced' ? 'cloud-check' : (res.syncState === 'error' ? 'cloud-off' : 'hard-drive')) + '" class="w-3.5 h-3.5"></i>';
    html += '        <span>' + (res.syncState === 'synced'
      ? 'Đã gửi kết quả lên Google Sheet'
      : res.syncState === 'error'
        ? 'Lưu cục bộ (Lỗi Google Sheet: ' + esc(res.syncErrorMsg) + ')'
        : 'Đã lưu cục bộ (Chưa kết nối Google Sheet)') + '</span>';
    html += '      </div>';
    html += '      <h2 class="text-xl sm:text-2xl font-extrabold text-slate-900">' + esc(entry.exam) + '</h2>';
    html += '      <p class="text-sm text-slate-600 mt-1">Học sinh: <strong>' + esc(entry.name) + '</strong> · Lớp <strong>' + esc(entry.cls) + '</strong> · Thời gian làm: <strong>' + KHTN9.utils.formatDuration(entry.durationSec) + '</strong></p>';
    if (res.wrongAdded > 0 || res.wrongCleared > 0) {
      html += '      <p class="text-xs text-slate-500 mt-1.5">';
      if (res.wrongAdded > 0) html += '<span class="text-rose-600 font-semibold">+' + res.wrongAdded + ' câu</span> thêm vào Sổ sai. ';
      if (res.wrongCleared > 0) html += '<span class="text-emerald-600 font-semibold">-' + res.wrongCleared + ' câu</span> đã thuộc khỏi Sổ sai.';
      html += '      </p>';
    }
    html += '    </div>';

    // Score card
    html += '    <div class="shrink-0 px-6 py-4 rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-600 text-white text-center min-w-[170px] shadow-md">';
    if (entry.essayOnly) {
      html += '      <div class="text-xs uppercase tracking-wider opacity-85 font-semibold">Đề chỉ có Tự luận</div>';
      html += '      <div class="text-2xl font-extrabold mt-1">Chưa chấm điểm</div>';
      html += '      <div class="text-xs opacity-90 mt-1">Đã viết ' + entry.essayDone + '/' + entry.essayTotal + ' câu</div>';
    } else {
      html += '      <div class="text-xs uppercase tracking-wider opacity-85 font-semibold">Điểm phần tự chấm</div>';
      html += '      <div class="text-4xl font-black mt-0.5 tabular-nums">' + entry.score.toFixed(2) + '<span class="text-lg font-bold opacity-80">/10</span></div>';
      html += '      <div class="text-xs opacity-90 mt-1">Đúng ' + entry.correct + '/' + entry.autoTotal + ' câu · Tự luận ' + entry.essayDone + '/' + entry.essayTotal + '</div>';
    }
    html += '    </div>';
    html += '  </div>';

    // Action buttons
    html += '  <div class="mt-5 pt-4 border-t border-slate-100 flex flex-wrap gap-2.5 no-print">';
    html += '    <button type="button" id="btn-exam-new" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold bg-teal-600 hover:bg-teal-700 text-white transition cursor-pointer">';
    html += '      <i data-lucide="rotate-ccw" class="w-4 h-4"></i> Làm đề mới';
    html += '    </button>';
    html += '    <button type="button" id="btn-exam-goto-progress" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 transition cursor-pointer">';
    html += '      <i data-lucide="bar-chart-3" class="w-4 h-4"></i> Xem Thống kê &amp; Sổ sai';
    html += '    </button>';
    html += '    <button type="button" id="btn-exam-print" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 transition cursor-pointer">';
    html += '      <i data-lucide="printer" class="w-4 h-4"></i> In kết quả';
    html += '    </button>';
    html += '  </div>';
    html += '</section>';

    // Filter xem lại chi tiết
    html += '<div class="flex flex-wrap items-center justify-between gap-2 no-print">';
    html += '  <h3 class="text-base font-bold text-slate-900">Chi tiết bài làm &amp; lời giải</h3>';
    html += '  <div class="flex flex-wrap gap-1.5">';
    [
      { id: 'all', label: 'Tất cả (' + entry.reviewItems.length + ')' },
      { id: 'wrong', label: 'Làm sai' },
      { id: 'right', label: 'Làm đúng' },
      { id: 'essay', label: 'Tự luận' }
    ].forEach(function (f) {
      var active = filter === f.id;
      html += '    <button type="button" data-review-filter="' + f.id + '" class="px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ' +
        (active ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50') + '">' + f.label + '</button>';
    });
    html += '  </div>';
    html += '</div>';

    // Danh sách chi tiết câu hỏi
    var filteredReviews = entry.reviewItems.map(function (ri, idx) {
      return { ri: ri, idx: idx };
    }).filter(function (pair) {
      if (filter === 'wrong') return pair.ri.graded && !pair.ri.correct;
      if (filter === 'right') return pair.ri.graded && pair.ri.correct;
      if (filter === 'essay') return !pair.ri.graded;
      return true;
    });

    if (filteredReviews.length === 0) {
      html += '<div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">Không có câu hỏi nào trong mục lọc này.</div>';
    } else {
      html += '<div class="space-y-4">';
      for (var k = 0; k < filteredReviews.length; k++) {
        html += renderReviewItemCard(filteredReviews[k].ri, filteredReviews[k].idx, true);
      }
      html += '</div>';
    }

    html += '</div>';
    container.innerHTML = html;

    var newBtn = container.querySelector('#btn-exam-new');
    if (newBtn) newBtn.addEventListener('click', function () {
      examState.session = null;
      examState.phase = 'setup';
      renderExamSetup(container);
    });

    var progBtn = container.querySelector('#btn-exam-goto-progress');
    if (progBtn) progBtn.addEventListener('click', function () {
      KHTN9.ui.setStudentTab('progress');
    });

    var printBtn = container.querySelector('#btn-exam-print');
    if (printBtn) printBtn.addEventListener('click', function () {
      window.print();
    });

    container.querySelectorAll('[data-review-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        session.result.reviewFilter = btn.getAttribute('data-review-filter');
        renderExamResult(container);
      });
    });

    bindRemoveWrongButtons(container, function () { renderExamResult(container); });
    retypeset(container);
  }

  function renderReviewItemCard(ri, idx, allowWrongToggle) {
    var esc = KHTN9.utils.escapeHtml;
    var qs = getQuestions();
    var q = null;
    for (var i = 0; i < qs.length; i++) {
      if (qs[i].n === ri.n) { q = qs[i]; break; }
    }
    var wrongSet = getWrongSet();
    var inWrong = !!wrongSet[String(ri.n)];

    var statusBadge = '';
    var borderCls = 'border-slate-200';
    if (ri.graded) {
      if (ri.correct) {
        statusBadge = '<span class="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-emerald-100 text-emerald-800">Đúng</span>';
        borderCls = 'border-emerald-200';
      } else {
        statusBadge = '<span class="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-rose-100 text-rose-800">' + (ri.userDisplay ? 'Sai' : 'Chưa làm') + '</span>';
        borderCls = 'border-rose-200';
      }
    } else {
      statusBadge = '<span class="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-sky-100 text-sky-800">Tự luận</span>';
    }

    var html = '<article class="print-avoid-break bg-white rounded-2xl border ' + borderCls + ' shadow-sm p-4 sm:p-5 space-y-3">';
    html += '  <div class="flex flex-wrap items-center justify-between gap-2">';
    html += '    <div class="flex flex-wrap items-center gap-1.5">';
    html += '      <span class="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-slate-800 text-white">Câu ' + (idx + 1) + ' (Gốc #' + ri.n + ')</span>';
    html += '      ' + statusBadge;
    html += '      <span class="px-2.5 py-0.5 rounded-lg text-xs font-semibold ' + KHTN9.utils.partBadgeClass(ri.part) + '">' + esc(ri.part) + '</span>';
    html += '      <span class="px-2.5 py-0.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-600">' + esc(KHTN9.utils.typeLabel(ri.type)) + '</span>';
    html += '    </div>';
    if (allowWrongToggle && inWrong) {
      html += '    <button type="button" data-review-remove-wrong="' + ri.n + '" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-50 hover:bg-emerald-600 hover:text-white text-rose-700 border border-rose-200 transition cursor-pointer">Xóa khỏi Sổ sai</button>';
    }
    html += '  </div>';

    if (q && q.stem) {
      html += '  <div class="question-stem text-sm text-slate-800 leading-relaxed space-y-2">' + q.stem + '</div>';
    }

    if (ri.type === 'mcq' && ri.displayOpts && ri.displayOpts.length) {
      html += '  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">';
      for (var j = 0; j < ri.displayOpts.length; j++) {
        var opt = ri.displayOpts[j];
        var isCorr = opt.displayLetter === ri.correctDisplay;
        var isUser = opt.displayLetter === ri.userDisplay;
        var cls = 'border-slate-200 bg-slate-50/60 text-slate-700';
        if (isCorr) cls = 'border-emerald-500 bg-emerald-50 text-emerald-900 font-medium';
        else if (isUser && !isCorr) cls = 'border-rose-500 bg-rose-50 text-rose-900';

        html += '    <div class="flex items-start gap-2 p-2.5 rounded-xl border text-xs sm:text-sm ' + cls + '">';
        html += '      <span class="font-bold">' + opt.displayLetter + '.</span>';
        html += '      <div class="flex-1">' + opt.html + '</div>';
        if (isUser) html += '<span class="text-[11px] font-bold shrink-0">(Em chọn)</span>';
        html += '    </div>';
      }
      html += '  </div>';
    } else if (ri.type === 'tf' || ri.type === 'short') {
      html += '  <div class="flex flex-wrap gap-4 text-xs sm:text-sm p-3 rounded-xl bg-slate-50 border border-slate-200">';
      html += '    <div><span class="text-slate-500">Em trả lời:</span> <strong class="' + (ri.correct ? 'text-emerald-700' : 'text-rose-700') + '">' + (ri.userDisplay ? esc(ri.userDisplay) : 'Bỏ trống') + '</strong></div>';
      html += '    <div><span class="text-slate-500">Đáp án đúng:</span> <strong class="text-emerald-700">' + esc(ri.key) + '</strong></div>';
      html += '  </div>';
    } else if (ri.type === 'essay') {
      html += '  <div class="p-3 rounded-xl bg-sky-50/70 border border-sky-200 text-xs sm:text-sm">';
      html += '    <div class="font-semibold text-sky-900 mb-1">Bài tự luận của em:</div>';
      html += '    <div class="whitespace-pre-wrap text-slate-800">' + (ri.userDisplay ? esc(ri.userDisplay) : '<em class="text-slate-400">(Không nhập nội dung)</em>') + '</div>';
      html += '  </div>';
    }

    if (q && (q.ans || q.sol)) {
      html += '  <div class="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200 text-xs sm:text-sm space-y-1.5">';
      if (q.ans) html += '    <div><span class="font-bold text-emerald-900">Đáp án:</span> ' + q.ans + '</div>';
      if (q.sol) html += '    <div><span class="font-bold text-emerald-900">Lời giải:</span><div class="mt-1 leading-relaxed">' + q.sol + '</div></div>';
      html += '  </div>';
    }

    html += '</article>';
    return html;
  }

  function bindRemoveWrongButtons(container, onDone) {
    container.querySelectorAll('[data-review-remove-wrong]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var n = Number(btn.getAttribute('data-review-remove-wrong'));
        removeWrongId(n);
        KHTN9.ui.toast('Đã xóa Câu ' + n + ' khỏi Sổ câu sai!', 'success');
        if (typeof onDone === 'function') onDone();
      });
    });
  }

  /* ==========================================================================
     TAB 3: THỐNG KÊ & SỔ CÂU SAI (PROGRESS)
     ========================================================================== */
  function renderProgressTab(container) {
    var esc = KHTN9.utils.escapeHtml;
    var history = (KHTN9.state && Array.isArray(KHTN9.state.history)) ? KHTN9.state.history : [];
    var wrongIds = (KHTN9.state && Array.isArray(KHTN9.state.wrongIds)) ? KHTN9.state.wrongIds : [];
    var info = KHTN9.state.studentInfo || {};

    destroyProgressCharts();

    // Tính KPI
    var scoredEntries = history.filter(function (h) { return !h.essayOnly && h.autoTotal > 0; });
    var avgScore = null;
    var maxScore = null;
    if (scoredEntries.length > 0) {
      var sum = 0;
      maxScore = 0;
      for (var i = 0; i < scoredEntries.length; i++) {
        var sc = Number(scoredEntries[i].score) || 0;
        sum += sc;
        if (sc > maxScore) maxScore = sc;
      }
      avgScore = sum / scoredEntries.length;
    }

    var html = '<div class="space-y-6">';

    // Header in báo cáo A4
    html += '<div class="flex flex-wrap items-center justify-between gap-3">';
    html += '  <div>';
    html += '    <h2 class="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">';
    html += '      <i data-lucide="trending-up" class="w-5 h-5 text-teal-600"></i>';
    html += '      <span>Tiến độ học tập &amp; Sổ câu sai</span>';
    html += '    </h2>';
    if (info.name || info.cls) {
      html += '    <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Học sinh: <strong>' + esc(info.name || 'Chưa nhập tên') + '</strong>' + (info.cls ? ' · Lớp <strong>' + esc(info.cls) + '</strong>' : '') + '</p>';
    }
    html += '  </div>';
    html += '  <button type="button" id="btn-print-report" class="no-print inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 shadow-sm transition cursor-pointer">';
    html += '    <i data-lucide="printer" class="w-4 h-4 text-teal-600"></i>';
    html += '    <span>In báo cáo A4</span>';
    html += '  </button>';
    html += '</div>';

    // 4 KPI Cards
    html += '<section class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">';
    html += renderKpiCard('Số đề đã làm', String(history.length), 'clipboard-check', 'text-teal-600 bg-teal-50');
    html += renderKpiCard('Điểm trung bình', avgScore !== null ? avgScore.toFixed(2) : '—', 'award', 'text-emerald-600 bg-emerald-50');
    html += renderKpiCard('Điểm cao nhất', maxScore !== null ? maxScore.toFixed(2) : '—', 'trophy', 'text-amber-600 bg-amber-50');
    html += renderKpiCard('Câu trong Sổ sai', String(wrongIds.length), 'bookmark-x', 'text-rose-600 bg-rose-50');
    html += '</section>';

    // 2 Biểu đồ Chart.js
    html += '<section class="grid grid-cols-1 lg:grid-cols-2 gap-5">';
    // Chart (a): Radar / Bar theo 3 phân môn
    html += '  <div class="print-avoid-break bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5">';
    html += '    <div class="flex items-center justify-between gap-2 mb-3">';
    html += '      <div>';
    html += '        <h3 class="text-sm sm:text-base font-bold text-slate-900">Năng lực theo 3 phân môn</h3>';
    html += '        <p class="text-xs text-slate-500">Tỉ lệ % trả lời đúng các câu tự chấm</p>';
    html += '      </div>';
    html += '      <div class="no-print inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">';
    html += '        <button type="button" data-chart-mode="radar" class="px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ' + (progressState.chartMode === 'radar' ? 'bg-teal-600 text-white' : 'text-slate-600') + '">Radar</button>';
    html += '        <button type="button" data-chart-mode="bar" class="px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ' + (progressState.chartMode === 'bar' ? 'bg-teal-600 text-white' : 'text-slate-600') + '">Cột</button>';
    html += '      </div>';
    html += '    </div>';
    html += '    <div class="relative h-64 w-full"><canvas id="chart-student-parts"></canvas></div>';
    html += '  </div>';

    // Chart (b): Line xu hướng điểm
    html += '  <div class="print-avoid-break bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5">';
    html += '    <div class="mb-3">';
    html += '      <h3 class="text-sm sm:text-base font-bold text-slate-900">Xu hướng điểm qua các lần làm bài</h3>';
    html += '      <p class="text-xs text-slate-500">Theo dõi sự tiến bộ qua từng đề thi (thang điểm 10)</p>';
    html += '    </div>';
    html += '    <div class="relative h-64 w-full"><canvas id="chart-student-trend"></canvas></div>';
    html += '  </div>';
    html += '</section>';

    // Lịch sử làm bài
    html += '<section class="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6">';
    html += '  <div class="flex flex-wrap items-center justify-between gap-2 mb-4">';
    html += '    <h3 class="text-base font-bold text-slate-900 flex items-center gap-2">';
    html += '      <i data-lucide="history" class="w-4 h-4 text-teal-600"></i>';
    html += '      <span>Lịch sử làm bài (' + history.length + ')</span>';
    html += '    </h3>';
    if (history.length > 0) {
      html += '    <button type="button" id="btn-clear-history" class="no-print inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition cursor-pointer">';
      html += '      <i data-lucide="trash-2" class="w-3.5 h-3.5"></i> Xóa lịch sử';
      html += '    </button>';
    }
    html += '  </div>';

    if (history.length === 0) {
      html += '  <p class="text-sm text-slate-500 py-4 text-center">Chưa có lượt làm đề nào. Hãy sang tab <strong>Làm đề &amp; Nộp bài</strong> để thử sức!</p>';
    } else {
      var distinctIdentities = {};
      for (var idIdx = 0; idIdx < history.length; idIdx++) {
        var idKey = (String(history[idIdx].name || '').trim().toLowerCase()) + '||' + (String(history[idIdx].cls || '').trim().toUpperCase());
        distinctIdentities[idKey] = true;
      }
      var showStudentCol = Object.keys(distinctIdentities).length > 1;

      html += '  <div class="overflow-x-auto">';
      html += '    <table class="w-full text-left text-xs sm:text-sm border-collapse">';
      html += '      <thead><tr class="border-b border-slate-200 text-slate-500 font-semibold">';
      html += '        <th class="py-2.5 pr-3">Thời gian</th>';
      if (showStudentCol) {
        html += '        <th class="py-2.5 pr-3">Học sinh</th>';
      }
      html += '        <th class="py-2.5 pr-3">Đề thi</th>';
      html += '        <th class="py-2.5 pr-3">Đúng / Tự chấm</th>';
      html += '        <th class="py-2.5 pr-3">Điểm</th>';
      html += '        <th class="py-2.5 pr-3">Thời lượng</th>';
      html += '        <th class="py-2.5 text-right no-print">Thao tác</th>';
      html += '      </tr></thead>';
      html += '      <tbody class="divide-y divide-slate-100">';
      for (var hIdx = 0; hIdx < history.length; hIdx++) {
        var h = history[hIdx];
        html += '      <tr class="hover:bg-slate-50/70">';
        html += '        <td class="py-2.5 pr-3 whitespace-nowrap text-slate-600">' + esc(KHTN9.utils.formatDate(h.time)) + '</td>';
        if (showStudentCol) {
          html += '        <td class="py-2.5 pr-3 whitespace-nowrap font-semibold text-slate-800">' + esc(h.name || '—') + (h.cls ? ' <span class="text-slate-500 font-normal">· ' + esc(h.cls) + '</span>' : '') + '</td>';
        }
        html += '        <td class="py-2.5 pr-3 font-medium text-slate-900">' + esc(h.exam || h.examLabel || h.scope) + '</td>';
        html += '        <td class="py-2.5 pr-3">' + (h.autoTotal > 0 ? (h.correct + '/' + h.autoTotal) : ('Tự luận ' + h.essayDone + '/' + h.essayTotal)) + '</td>';
        html += '        <td class="py-2.5 pr-3 font-bold ' + (h.essayOnly ? 'text-sky-600' : (h.score >= 8 ? 'text-emerald-600' : 'text-slate-900')) + '">' + (h.essayOnly ? 'Tự luận' : Number(h.score).toFixed(2)) + '</td>';
        html += '        <td class="py-2.5 pr-3 text-slate-600">' + (h.durationSec ? KHTN9.utils.formatDuration(h.durationSec) : (h.minutes + ' phút')) + '</td>';
        html += '        <td class="py-2.5 text-right whitespace-nowrap no-print">';
        html += '          <button type="button" data-view-history="' + esc(h.id) + '" class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-teal-50 text-teal-700 hover:bg-teal-100 mr-1 cursor-pointer">Xem</button>';
        html += '          <button type="button" data-del-history="' + esc(h.id) + '" class="px-2 py-1 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer">Xóa</button>';
        html += '        </td>';
        html += '      </tr>';
      }
      html += '      </tbody>';
      html += '    </table>';
      html += '  </div>';
    }
    html += '</section>';

    // Sổ câu sai
    var qs = getQuestions();
    var wrongQuestions = [];
    var wrongMap = getWrongSet();
    for (var qi = 0; qi < qs.length; qi++) {
      if (wrongMap[String(qs[qi].n)]) wrongQuestions.push(qs[qi]);
    }

    html += '<section class="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6">';
    html += '  <div class="flex flex-wrap items-center justify-between gap-3 mb-4">';
    html += '    <div>';
    html += '      <h3 class="text-base font-bold text-slate-900 flex items-center gap-2">';
    html += '        <i data-lucide="bookmark-x" class="w-4 h-4 text-rose-600"></i>';
    html += '        <span>Sổ câu sai (' + wrongQuestions.length + ' câu)</span>';
    html += '      </h3>';
    html += '      <p class="text-xs text-slate-500 mt-0.5">Tổng hợp các câu em làm sai khi ôn tập hoặc làm đề để ôn lại cho chắc kiến thức.</p>';
    html += '    </div>';
    if (wrongQuestions.length > 0) {
      html += '    <div class="flex flex-wrap gap-2 no-print">';
      html += '      <button type="button" id="btn-practice-wrong-book" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-orange-500 hover:bg-orange-600 text-white shadow-sm transition cursor-pointer">';
      html += '        <i data-lucide="zap" class="w-4 h-4"></i> Làm đề ôn Sổ sai';
      html += '      </button>';
      html += '      <button type="button" id="btn-clear-wrong-book" class="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer">';
      html += '        Xóa tất cả';
      html += '      </button>';
      html += '    </div>';
    }
    html += '  </div>';

    if (wrongQuestions.length === 0) {
      html += '  <div class="py-6 text-center text-sm text-slate-500">Tuyệt vời! Hiện không có câu nào trong Sổ câu sai.</div>';
    } else {
      html += '  <div class="space-y-3">';
      for (var wi = 0; wi < wrongQuestions.length; wi++) {
        var wq = wrongQuestions[wi];
        html += '    <div class="print-avoid-break p-4 rounded-xl border border-rose-200 bg-rose-50/30 space-y-2">';
        html += '      <div class="flex flex-wrap items-center justify-between gap-2">';
        html += '        <div class="flex flex-wrap items-center gap-1.5">';
        html += '          <span class="px-2 py-0.5 rounded-md text-xs font-bold bg-slate-800 text-white">Câu ' + wq.n + '</span>';
        html += '          <span class="px-2 py-0.5 rounded-md text-xs font-semibold ' + KHTN9.utils.partBadgeClass(wq.part) + '">' + esc(wq.part) + '</span>';
        html += '          <span class="px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-600">' + esc(wq.lesson || '') + '</span>';
        html += '        </div>';
        html += '        <button type="button" data-mastered-wrong="' + wq.n + '" class="no-print inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer">';
        html += '          <i data-lucide="check" class="w-3.5 h-3.5"></i> Đánh dấu đã thuộc';
        html += '        </button>';
        html += '      </div>';
        html += '      <div class="question-stem text-sm text-slate-800 leading-relaxed">' + (wq.stem || '') + '</div>';
        html += '      <details class="text-xs sm:text-sm">';
        html += '        <summary class="cursor-pointer font-semibold text-teal-700 hover:text-teal-800 select-none">Xem đáp án &amp; lời giải</summary>';
        html += '        <div class="mt-2 p-3 rounded-lg bg-white border border-slate-200 space-y-1.5">';
        html += '          <div><strong>Đáp án chuẩn:</strong> ' + (wq.ans || esc(wq.key)) + '</div>';
        if (wq.sol) html += '          <div><strong>Lời giải:</strong><div>' + wq.sol + '</div></div>';
        html += '        </div>';
        html += '      </details>';
        html += '    </div>';
      }
      html += '  </div>';
    }
    html += '</section>';

    html += '</div>';
    container.innerHTML = html;

    bindProgressEvents(container, history);
    renderProgressCharts(container, history);
    retypeset(container);
  }

  function renderKpiCard(label, value, icon, iconCls) {
    return (
      '<div class="print-avoid-break bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex items-center gap-3.5">' +
      '  <div class="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ' + iconCls + '">' +
      '    <i data-lucide="' + icon + '" class="w-5 h-5"></i>' +
      '  </div>' +
      '  <div>' +
      '    <div class="text-xs font-medium text-slate-500">' + label + '</div>' +
      '    <div class="text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">' + value + '</div>' +
      '  </div>' +
      '</div>'
    );
  }

  function renderProgressCharts(container, history) {
    if (typeof Chart === 'undefined') return;
    var isDark = !!(KHTN9.state && KHTN9.state.darkMode);
    var textColor = isDark ? '#cbd5e1' : '#475569';
    var gridColor = isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(148, 163, 184, 0.25)';

    // Tổng hợp % đúng theo 3 phân môn
    var agg = {
      'Vật lí': { correct: 0, total: 0 },
      'Hóa học': { correct: 0, total: 0 },
      'Sinh học': { correct: 0, total: 0 }
    };
    for (var i = 0; i < history.length; i++) {
      var ps = history[i].partStats;
      if (!ps) continue;
      PARTS.forEach(function (p) {
        if (ps[p]) {
          agg[p].correct += Number(ps[p].correct) || 0;
          agg[p].total += Number(ps[p].total) || 0;
        }
      });
    }
    var partPct = PARTS.map(function (p) {
      return agg[p].total > 0 ? Math.round((agg[p].correct / agg[p].total) * 100) : 0;
    });

    var partCanvas = container.querySelector('#chart-student-parts');
    if (partCanvas) {
      var isRadar = progressState.chartMode === 'radar';
      progressState.radarChart = new Chart(partCanvas.getContext('2d'), {
        type: isRadar ? 'radar' : 'bar',
        data: {
          labels: PARTS,
          datasets: [{
            label: 'Tỉ lệ đúng (%)',
            data: partPct,
            backgroundColor: isRadar ? 'rgba(13, 148, 136, 0.24)' : ['rgba(14, 165, 233, 0.75)', 'rgba(13, 148, 136, 0.75)', 'rgba(16, 185, 129, 0.75)'],
            borderColor: isRadar ? '#0d9488' : ['#0284c7', '#0d9488', '#059669'],
            borderWidth: 2,
            pointBackgroundColor: '#f97316',
            borderRadius: isRadar ? 0 : 8
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: function (ctx) {
                  var p = PARTS[ctx.dataIndex];
                  return p + ': ' + ctx.raw + '% (' + agg[p].correct + '/' + agg[p].total + ' câu)';
                }
              }
            }
          },
          scales: isRadar
            ? {
              r: {
                min: 0,
                max: 100,
                ticks: { stepSize: 25, color: textColor, backdropColor: 'transparent' },
                grid: { color: gridColor },
                angleLines: { color: gridColor },
                pointLabels: { color: textColor, font: { size: 12, weight: '600' } }
              }
            }
            : {
              y: { min: 0, max: 100, ticks: { color: textColor }, grid: { color: gridColor } },
              x: { ticks: { color: textColor }, grid: { display: false } }
            }
        }
      });
    }

    // Line xu hướng điểm (theo thứ tự thời gian cũ -> mới)
    var trendCanvas = container.querySelector('#chart-student-trend');
    if (trendCanvas) {
      var chrono = history.filter(function (h) { return !h.essayOnly && h.autoTotal > 0; }).slice().reverse();
      var labels = chrono.map(function (h, idx) { return 'Lần ' + (idx + 1); });
      var scores = chrono.map(function (h) { return Number(h.score) || 0; });

      progressState.lineChart = new Chart(trendCanvas.getContext('2d'), {
        type: 'line',
        data: {
          labels: labels.length ? labels : ['Chưa có dữ liệu'],
          datasets: [{
            label: 'Điểm (/10)',
            data: scores.length ? scores : [0],
            borderColor: '#f97316',
            backgroundColor: 'rgba(249, 115, 22, 0.14)',
            fill: true,
            tension: 0.3,
            pointRadius: scores.length ? 4 : 0,
            pointBackgroundColor: '#0d9488'
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            y: { min: 0, max: 10, ticks: { color: textColor, stepSize: 2 }, grid: { color: gridColor } },
            x: { ticks: { color: textColor }, grid: { color: gridColor } }
          }
        }
      });
    }
  }

  function bindProgressEvents(container, history) {
    var printBtn = container.querySelector('#btn-print-report');
    if (printBtn) {
      printBtn.addEventListener('click', function () {
        window.print();
      });
    }

    container.querySelectorAll('[data-chart-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        progressState.chartMode = btn.getAttribute('data-chart-mode');
        renderProgressTab(container);
      });
    });

    container.querySelectorAll('[data-mastered-wrong]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var n = Number(btn.getAttribute('data-mastered-wrong'));
        removeWrongId(n);
        KHTN9.ui.toast('Đã đánh dấu thuộc Câu ' + n + '!', 'success');
        renderProgressTab(container);
      });
    });

    var wrongExamBtn = container.querySelector('#btn-practice-wrong-book');
    if (wrongExamBtn) {
      wrongExamBtn.addEventListener('click', function () {
        startWrongBookExam();
      });
    }

    var clearWrongBtn = container.querySelector('#btn-clear-wrong-book');
    if (clearWrongBtn) {
      clearWrongBtn.addEventListener('click', function () {
        KHTN9.ui.openModal({
          title: 'Xóa toàn bộ Sổ câu sai?',
          bodyHtml: '<p class="text-sm text-slate-700">Thao tác này sẽ làm trống danh sách các câu đang lưu trong Sổ câu sai.</p>',
          footerHtml:
            '<button type="button" id="modal-cancel-cw" class="px-4 py-2 rounded-xl text-sm font-semibold bg-slate-100 text-slate-700 cursor-pointer">Hủy</button>' +
            '<button type="button" id="modal-ok-cw" class="px-4 py-2 rounded-xl text-sm font-bold bg-rose-600 text-white cursor-pointer">Xóa tất cả</button>'
        });
        document.getElementById('modal-cancel-cw').addEventListener('click', KHTN9.ui.closeModal);
        document.getElementById('modal-ok-cw').addEventListener('click', function () {
          KHTN9.state.wrongIds = [];
          KHTN9.storage.saveWrongIds();
          if (KHTN9.ui && typeof KHTN9.ui.renderHeader === 'function') KHTN9.ui.renderHeader();
          KHTN9.ui.closeModal();
          KHTN9.ui.toast('Đã làm trống Sổ câu sai.', 'info');
          renderProgressTab(container);
        });
      });
    }

    var clearHistBtn = container.querySelector('#btn-clear-history');
    if (clearHistBtn) {
      clearHistBtn.addEventListener('click', function () {
        KHTN9.ui.openModal({
          title: 'Xóa toàn bộ lịch sử làm bài?',
          bodyHtml: '<p class="text-sm text-slate-700">Dữ liệu lịch sử làm bài lưu trên trình duyệt này sẽ bị xóa (không ảnh hưởng Google Sheet nếu đã nộp).</p>',
          footerHtml:
            '<button type="button" id="modal-cancel-ch" class="px-4 py-2 rounded-xl text-sm font-semibold bg-slate-100 text-slate-700 cursor-pointer">Hủy</button>' +
            '<button type="button" id="modal-ok-ch" class="px-4 py-2 rounded-xl text-sm font-bold bg-rose-600 text-white cursor-pointer">Xóa lịch sử</button>'
        });
        document.getElementById('modal-cancel-ch').addEventListener('click', KHTN9.ui.closeModal);
        document.getElementById('modal-ok-ch').addEventListener('click', function () {
          KHTN9.state.history = [];
          KHTN9.storage.saveHistory();
          KHTN9.ui.closeModal();
          KHTN9.ui.toast('Đã xóa toàn bộ lịch sử làm bài.', 'info');
          renderProgressTab(container);
        });
      });
    }

    container.querySelectorAll('[data-del-history]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-del-history');
        KHTN9.state.history = history.filter(function (h) { return String(h.id) !== String(id); });
        KHTN9.storage.saveHistory();
        KHTN9.ui.toast('Đã xóa lượt làm bài.', 'info');
        renderProgressTab(container);
      });
    });

    container.querySelectorAll('[data-view-history]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-view-history');
        var found = null;
        for (var i = 0; i < history.length; i++) {
          if (String(history[i].id) === String(id)) { found = history[i]; break; }
        }
        if (!found) return;
        openHistoryDetailModal(found);
      });
    });
  }

  function openHistoryDetailModal(entry) {
    var esc = KHTN9.utils.escapeHtml;
    var items = Array.isArray(entry.reviewItems) ? entry.reviewItems : [];
    var body = '<div class="space-y-4">';
    body += '  <div class="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-xs sm:text-sm flex flex-wrap gap-4">';
    body += '    <div><span class="text-slate-600">Thời gian:</span> <strong>' + esc(KHTN9.utils.formatDate(entry.time)) + '</strong></div>';
    body += '    <div><span class="text-slate-600">Điểm:</span> <strong>' + (entry.essayOnly ? 'Tự luận' : Number(entry.score).toFixed(2) + '/10') + '</strong></div>';
    body += '    <div><span class="text-slate-600">Tự chấm:</span> <strong>' + entry.correct + '/' + entry.autoTotal + '</strong></div>';
    body += '  </div>';

    if (items.length === 0) {
      body += '  <p class="text-sm text-slate-500">Không có dữ liệu chi tiết câu hỏi cho lượt làm bài này.</p>';
    } else {
      body += '  <div class="space-y-3">';
      for (var i = 0; i < items.length; i++) {
        body += renderReviewItemCard(items[i], i, false);
      }
      body += '  </div>';
    }
    body += '</div>';

    KHTN9.ui.openModal({
      title: 'Chi tiết: ' + esc(entry.exam || entry.scope || 'Bài làm'),
      bodyHtml: body,
      footerHtml: '<button type="button" id="modal-close-hist-detail" class="px-4 py-2 rounded-xl text-sm font-semibold bg-teal-600 text-white cursor-pointer">Đóng</button>',
      maxWidth: 'max-w-3xl'
    });

    var closeBtn = document.getElementById('modal-close-hist-detail');
    if (closeBtn) closeBtn.addEventListener('click', KHTN9.ui.closeModal);
    var modalBody = document.getElementById('modal-body');
    if (modalBody) retypeset(modalBody);
  }

  function startWrongBookExam() {
    var wrongIds = (KHTN9.state && Array.isArray(KHTN9.state.wrongIds)) ? KHTN9.state.wrongIds : [];
    if (wrongIds.length === 0) {
      KHTN9.ui.toast('Sổ câu sai đang trống!', 'info');
      return;
    }
    clearExamTimer();
    examState.phase = 'setup';
    examState.config.mode = 'wrong';
    KHTN9.ui.setStudentTab('exam');
    KHTN9.ui.toast('Đã chọn chế độ Ôn lại Sổ câu sai — kiểm tra thông tin và bấm Bắt đầu!', 'info');
  }

  /* ---------- Entry point ---------- */
  function render(container) {
    if (!container) return;
    _rootContainer = container;
    var tab = (KHTN9.state && KHTN9.state.studentTab) || 'practice';
    if (tab !== 'progress') destroyProgressCharts();

    if (tab === 'exam') {
      renderExamTab(container);
    } else if (tab === 'progress') {
      renderProgressTab(container);
    } else {
      renderPracticeTab(container);
    }
  }

  window.addEventListener('khtn9:themechange', function () {
    if (_rootContainer && KHTN9.state && KHTN9.state.role === 'student' && KHTN9.state.studentTab === 'progress') {
      destroyProgressCharts();
      renderProgressCharts(_rootContainer, Array.isArray(KHTN9.state.history) ? KHTN9.state.history : []);
    }
  });

  window.KHTN9.student = {
    render: render,
    startWrongBookExam: startWrongBookExam
  };
})();
