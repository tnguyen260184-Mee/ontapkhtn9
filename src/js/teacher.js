/**
 * KHTN 9 Master — Giao diện Giáo viên (Quản trị ngân hàng câu hỏi, Kết quả học sinh, Kết nối Google Sheet)
 * Phụ thuộc giao ước window.KHTN9 (do core.js cung cấp).
 */
(function () {
  'use strict';

  var PARTS = ['Vật lí', 'Hóa học', 'Sinh học'];
  var LEVELS = ['Biết', 'Hiểu', 'Vận dụng'];
  var TYPES = [
    { value: 'mcq', label: 'Trắc nghiệm (A-D)' },
    { value: 'tf', label: 'Đúng / Sai' },
    { value: 'short', label: 'Trả lời ngắn' },
    { value: 'essay', label: 'Tự luận' }
  ];

  var localState = {
    bankFilter: {
      search: '',
      part: 'all',
      type: 'all',
      level: 'all'
    },
    bankPage: 1,
    bankPageSize: 20, // 0 = hiển thị tất cả
    unsavedSheetChanges: false,
    savingExam: false,

    results: {
      loading: false,
      loadedForUrl: null,
      error: '',
      rows: [],
      analysisMode: 'latest', // 'latest' | 'first' | 'all'
      tableMode: 'student',   // 'student' | 'attempts'
      showAllWrongQs: false,
      filter: {
        search: '',
        cls: 'all',
        scope: 'all'
      }
    },
    scoreChart: null,

    settings: {
      testing: false,
      lastPing: null // { ok, msg, time }
    }
  };

  /* -------------------------------------------------------------------------
     Hàm tiện ích cục bộ
  ------------------------------------------------------------------------- */
  function escapeHtml(s) {
    if (window.KHTN9 && KHTN9.utils && typeof KHTN9.utils.escapeHtml === 'function') {
      return KHTN9.utils.escapeHtml(s);
    }
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function stripHtml(html) {
    var tmp = document.createElement('div');
    tmp.innerHTML = String(html || '');
    return (tmp.textContent || tmp.innerText || '').trim();
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function getExamData() {
    var data = KHTN9.state.examData;
    if (!data || !Array.isArray(data.questions)) {
      data = deepClone(typeof KHTN9_DEFAULT_DATA !== 'undefined' ? KHTN9_DEFAULT_DATA : { meta: {}, questions: [] });
      KHTN9.state.examData = data;
    }
    return data;
  }

  function getQuestions() {
    return getExamData().questions;
  }

  function sourceBadgeInfo() {
    var src = KHTN9.state.examSource || 'default';
    if (src === 'sheet') {
      return {
        label: 'Google Sheet',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        icon: 'cloud-check'
      };
    }
    if (src === 'local') {
      return {
        label: 'Lưu cục bộ (Local)',
        cls: 'bg-amber-50 text-amber-800 border-amber-200',
        icon: 'hard-drive'
      };
    }
    return {
      label: 'Đề gốc mặc định',
      cls: 'bg-slate-100 text-slate-700 border-slate-200',
      icon: 'database'
    };
  }

  function typesetSafe(el) {
    if (KHTN9.ui && typeof KHTN9.ui.typeset === 'function') {
      KHTN9.ui.typeset(el);
    }
  }

  function destroyScoreChart() {
    if (localState.scoreChart) {
      try {
        localState.scoreChart.destroy();
      } catch (e) {
        // Bỏ qua nếu canvas đã bị gỡ
      }
      localState.scoreChart = null;
    }
  }

  function formatScore(val) {
    var num = Number(val);
    if (!isFinite(num)) return '—';
    return num.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
  }

  function scoreBadgeClass(score, autoTotal) {
    if (!autoTotal || Number(autoTotal) <= 0) {
      return 'bg-slate-100 text-slate-700 border-slate-200';
    }
    var n = Number(score);
    if (n >= 8) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (n >= 5) return 'bg-amber-50 text-amber-800 border-amber-200';
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }

  /* -------------------------------------------------------------------------
     1. ĐĂNG NHẬP & ĐĂNG XUẤT GIÁO VIÊN
  ------------------------------------------------------------------------- */
  function openLoginModal() {
    var connected = KHTN9.api.isConnected();
    var defaultPin = (typeof KHTN9_CONFIG !== 'undefined' && KHTN9_CONFIG.DEFAULT_LOCAL_PIN) || 'giaovien2026';

    var noticeHtml = connected
      ? '<div class="flex items-start gap-2.5 p-3 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 text-xs leading-relaxed">' +
          '<i data-lucide="cloud" class="w-4 h-4 shrink-0 mt-0.5"></i>' +
          '<div><strong>Đã kết nối Google Sheet.</strong> Mã PIN sẽ được xác thực trực tiếp với Apps Script (<code>Code.gs</code>) của bạn.</div>' +
        '</div>'
      : '<div class="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs leading-relaxed">' +
          '<i data-lucide="info" class="w-4 h-4 shrink-0 mt-0.5"></i>' +
          '<div>Chưa kết nối Google Sheet — đang dùng mã PIN cục bộ mặc định (<code>' + escapeHtml(defaultPin) + '</code>) để trải nghiệm.</div>' +
        '</div>';

    var bodyHtml =
      '<div class="space-y-4">' +
        noticeHtml +
        '<div>' +
          '<label for="teacher-pin-input" class="block text-sm font-semibold text-slate-700 mb-1.5">Nhập mã PIN giáo viên</label>' +
          '<div class="relative">' +
            '<input id="teacher-pin-input" type="password" autocomplete="current-password" ' +
              'placeholder="Nhập mã PIN..." ' +
              'class="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />' +
            '<button id="teacher-pin-toggle" type="button" title="Hiện/ẩn mã PIN" ' +
              'class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-700">' +
              '<i data-lucide="eye" class="w-4 h-4"></i>' +
            '</button>' +
          '</div>' +
          '<p id="teacher-pin-error" class="hidden mt-1.5 text-xs font-medium text-rose-600"></p>' +
        '</div>' +
      '</div>';

    var footerHtml =
      '<div class="flex items-center justify-end gap-2 w-full">' +
        '<button id="teacher-login-cancel" type="button" class="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-100 transition">Hủy</button>' +
        '<button id="teacher-login-submit" type="button" class="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold shadow-sm inline-flex items-center gap-1.5 transition">' +
          '<i data-lucide="shield-check" class="w-4 h-4"></i><span>Đăng nhập</span>' +
        '</button>' +
      '</div>';

    KHTN9.ui.openModal({
      title: 'Đăng nhập Giáo viên',
      bodyHtml: bodyHtml,
      footerHtml: footerHtml,
      maxWidth: 'max-w-md'
    });

    var modalEl = document.getElementById('app-modal');
    typesetSafe(modalEl);

    var pinInput = document.getElementById('teacher-pin-input');
    var toggleBtn = document.getElementById('teacher-pin-toggle');
    var errEl = document.getElementById('teacher-pin-error');
    var cancelBtn = document.getElementById('teacher-login-cancel');
    var submitBtn = document.getElementById('teacher-login-submit');

    if (toggleBtn && pinInput) {
      toggleBtn.addEventListener('click', function () {
        var isPass = pinInput.type === 'password';
        pinInput.type = isPass ? 'text' : 'password';
        toggleBtn.innerHTML = '<i data-lucide="' + (isPass ? 'eye-off' : 'eye') + '" class="w-4 h-4"></i>';
        typesetSafe(toggleBtn);
      });
    }

    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () {
        KHTN9.ui.closeModal();
      });
    }

    var submitting = false;
    async function handleLogin() {
      if (submitting || !pinInput) return;
      var pin = pinInput.value.trim();
      if (!pin) {
        if (errEl) {
          errEl.textContent = 'Vui lòng nhập mã PIN.';
          errEl.classList.remove('hidden');
        }
        KHTN9.ui.shake(pinInput);
        KHTN9.ui.toast('Vui lòng nhập mã PIN giáo viên', 'error');
        pinInput.focus();
        return;
      }

      if (errEl) errEl.classList.add('hidden');

      if (KHTN9.api.isConnected()) {
        submitting = true;
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerHTML = '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Đang kiểm tra...</span>';
          typesetSafe(submitBtn);
        }
        try {
          var res = await KHTN9.api.auth(pin);
          if (!res || !res.ok) {
            var msg = (res && res.error) || 'Sai mã PIN giáo viên';
            if (errEl) {
              errEl.textContent = msg;
              errEl.classList.remove('hidden');
            }
            KHTN9.ui.shake(pinInput);
            KHTN9.ui.toast(msg, 'error');
            return;
          }
        } catch (err) {
          var netMsg = 'Không thể kết nối tới Google Sheet để xác thực PIN.';
          if (errEl) {
            errEl.textContent = netMsg;
            errEl.classList.remove('hidden');
          }
          KHTN9.ui.shake(pinInput);
          KHTN9.ui.toast(netMsg, 'error');
          return;
        } finally {
          submitting = false;
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i data-lucide="shield-check" class="w-4 h-4"></i><span>Đăng nhập</span>';
            typesetSafe(submitBtn);
          }
        }
      } else {
        if (pin !== defaultPin) {
          var localMsg = 'Sai mã PIN cục bộ (mặc định: ' + defaultPin + ')';
          if (errEl) {
            errEl.textContent = localMsg;
            errEl.classList.remove('hidden');
          }
          KHTN9.ui.shake(pinInput);
          KHTN9.ui.toast('Sai mã PIN giáo viên!', 'error');
          pinInput.select();
          return;
        }
      }

      KHTN9.state.teacherAuthed = true;
      KHTN9.state.teacherPin = pin;
      KHTN9.ui.closeModal();
      KHTN9.ui.toast('Đăng nhập giao diện Giáo viên thành công!', 'success');
      KHTN9.ui.setRole('teacher');
    }

    if (submitBtn) submitBtn.addEventListener('click', handleLogin);
    if (pinInput) {
      pinInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleLogin();
        }
      });
      setTimeout(function () { pinInput.focus(); }, 60);
    }
  }

  function logout() {
    destroyScoreChart();
    KHTN9.state.teacherAuthed = false;
    KHTN9.state.teacherPin = '';
    localState.results.rows = [];
    localState.results.loadedForUrl = null;
    localState.results.error = '';
    KHTN9.ui.toast('Đã đăng xuất chế độ Giáo viên', 'info');
    KHTN9.ui.setRole('student');
  }

  /* -------------------------------------------------------------------------
     2. KHUNG CHÍNH & THANH ĐIỀU HƯỚNG TAB GIÁO VIÊN
  ------------------------------------------------------------------------- */
  function render(container) {
    if (!container) return;

    if (!KHTN9.state.teacherAuthed) {
      destroyScoreChart();
      container.innerHTML =
        '<div class="max-w-lg mx-auto my-8 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm text-center space-y-4">' +
          '<div class="w-14 h-14 mx-auto rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center">' +
            '<i data-lucide="lock" class="w-7 h-7"></i>' +
          '</div>' +
          '<h2 class="text-xl font-bold text-slate-900">Khu vực dành cho Giáo viên</h2>' +
          '<p class="text-sm text-slate-600">Vui lòng xác thực bằng mã PIN giáo viên để quản trị ngân hàng câu hỏi, xem kết quả học sinh và cấu hình Google Sheet.</p>' +
          '<div class="flex flex-wrap items-center justify-center gap-2.5 pt-2">' +
            '<button id="t-lock-login" type="button" class="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-sm transition">' +
              '<i data-lucide="key-round" class="w-4 h-4"></i><span>Nhập mã PIN</span>' +
            '</button>' +
            '<button id="t-lock-student" type="button" class="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-sm font-semibold transition">' +
              'Quay lại Học sinh' +
            '</button>' +
          '</div>' +
        '</div>';
      var loginBtn = document.getElementById('t-lock-login');
      var stuBtn = document.getElementById('t-lock-student');
      if (loginBtn) loginBtn.addEventListener('click', openLoginModal);
      if (stuBtn) stuBtn.addEventListener('click', function () { KHTN9.ui.setRole('student'); });
      typesetSafe(container);
      return;
    }

    var activeTab = KHTN9.state.teacherTab || 'bank';
    var qCount = getQuestions().length;

    if (activeTab !== 'results') {
      destroyScoreChart();
    }

    var navTabs = [
      { id: 'bank', label: 'Ngân hàng câu hỏi', icon: 'database', badge: String(qCount) },
      { id: 'results', label: 'Kết quả học sinh', icon: 'bar-chart-3', badge: null },
      { id: 'settings', label: 'Kết nối Google Sheet', icon: 'settings', badge: null }
    ];

    var navHtml =
      '<div class="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 mb-5 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">' +
        '<div class="flex flex-wrap items-center gap-2">' +
          navTabs.map(function (t) {
            var isActive = activeTab === t.id;
            var btnCls = isActive
              ? 'bg-teal-600 text-white shadow-sm'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200';
            var badgeHtml = t.badge !== null
              ? '<span class="ml-1 px-1.5 py-0.5 text-[11px] font-bold rounded-full ' +
                  (isActive ? 'bg-white/20 text-white' : 'bg-white text-teal-700') + '">' +
                  escapeHtml(t.badge) + '</span>'
              : '';
            return '<button type="button" data-teacher-tab="' + t.id + '" ' +
              'class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition ' + btnCls + '">' +
              '<i data-lucide="' + t.icon + '" class="w-4 h-4"></i>' +
              '<span>' + escapeHtml(t.label) + '</span>' +
              badgeHtml +
            '</button>';
          }).join('') +
        '</div>' +
        '<div class="flex items-center justify-between sm:justify-end gap-2">' +
          '<span class="text-xs font-medium text-slate-500 inline-flex items-center gap-1">' +
            '<i data-lucide="shield-check" class="w-3.5 h-3.5 text-teal-600"></i>' +
            '<span>Chế độ Giáo viên</span>' +
          '</span>' +
          '<button id="teacher-logout-btn" type="button" ' +
            'class="px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 transition">' +
            '<i data-lucide="log-out" class="w-3.5 h-3.5"></i><span>Đăng xuất</span>' +
          '</button>' +
        '</div>' +
      '</div>' +
      '<div id="teacher-tab-content"></div>';

    container.innerHTML = navHtml;

    container.querySelectorAll('[data-teacher-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tab = btn.getAttribute('data-teacher-tab');
        if (tab && tab !== activeTab) {
          KHTN9.ui.setTeacherTab(tab);
        }
      });
    });

    var logoutBtn = document.getElementById('teacher-logout-btn');
    if (logoutBtn) logoutBtn.addEventListener('click', logout);

    var tabContainer = document.getElementById('teacher-tab-content');
    if (activeTab === 'bank') {
      renderBankTab(tabContainer);
    } else if (activeTab === 'results') {
      renderResultsTab(tabContainer);
    } else {
      renderSettingsTab(tabContainer);
    }

    typesetSafe(container);
  }

  /* -------------------------------------------------------------------------
     3. TAB NGÂN HÀNG CÂU HỎI (BANK)
  ------------------------------------------------------------------------- */
  function getFilteredQuestions() {
    var qs = getQuestions();
    var f = localState.bankFilter;
    var qText = (f.search || '').trim().toLowerCase();

    return qs.map(function (q, idx) {
      return { q: q, idx: idx };
    }).filter(function (item) {
      var q = item.q;
      if (f.part !== 'all' && q.part !== f.part) return false;
      if (f.type !== 'all' && q.type !== f.type) return false;
      if (f.level !== 'all' && q.level !== f.level) return false;
      if (qText) {
        var haystack = [
          'câu ' + q.n,
          String(q.n || ''),
          q.part || '',
          q.chapter || '',
          q.lesson || '',
          stripHtml(q.stem),
          (q.opts || []).map(stripHtml).join(' '),
          stripHtml(q.ans),
          stripHtml(q.sol)
        ].join(' ').toLowerCase();
        if (haystack.indexOf(qText) === -1) return false;
      }
      return true;
    });
  }

  function renderBankTab(container) {
    if (!container) return;
    var exam = getExamData();
    var qs = exam.questions;
    var connected = KHTN9.api.isConnected();
    var srcInfo = sourceBadgeInfo();

    var counts = { mcq: 0, tf: 0, short: 0, essay: 0 };
    qs.forEach(function (q) {
      if (counts[q.type] !== undefined) counts[q.type]++;
    });

    var filtered = getFilteredQuestions();
    var pageSize = localState.bankPageSize;
    var totalPages = pageSize > 0 ? Math.max(1, Math.ceil(filtered.length / pageSize)) : 1;
    if (localState.bankPage > totalPages) localState.bankPage = totalPages;
    if (localState.bankPage < 1) localState.bankPage = 1;

    var visible = pageSize > 0
      ? filtered.slice((localState.bankPage - 1) * pageSize, localState.bankPage * pageSize)
      : filtered;

    var distinctParts = Array.from(new Set(PARTS.concat(qs.map(function (q) { return q.part; }).filter(Boolean))));
    var hasActiveFilter = localState.bankFilter.search ||
      localState.bankFilter.part !== 'all' ||
      localState.bankFilter.type !== 'all' ||
      localState.bankFilter.level !== 'all';

    var updatedStr = KHTN9.state.examUpdatedAt
      ? ' · Cập nhật: ' + KHTN9.utils.formatDate(KHTN9.state.examUpdatedAt)
      : '';

    var saveBtnLabel = connected ? 'Lưu lên Google Sheet' : 'Lưu thay đổi cục bộ';
    var saveBtnClass = localState.unsavedSheetChanges
      ? 'bg-orange-500 hover:bg-orange-600 text-white shadow-sm'
      : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm';

    var html =
      '<div class="space-y-4">' +
        // Thanh trạng thái nguồn & nút hành động
        '<div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">' +
          '<div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">' +
            '<div class="space-y-1">' +
              '<div class="flex flex-wrap items-center gap-2">' +
                '<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold ' + srcInfo.cls + '">' +
                  '<i data-lucide="' + srcInfo.icon + '" class="w-3.5 h-3.5"></i>' +
                  '<span>Nguồn: ' + escapeHtml(srcInfo.label) + '</span>' +
                '</span>' +
                (localState.unsavedSheetChanges && connected
                  ? '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-50 border border-orange-200 text-orange-700 text-xs font-semibold">' +
                      '<i data-lucide="alert-circle" class="w-3.5 h-3.5"></i>Chưa đồng bộ lên Sheet' +
                    '</span>'
                  : '') +
                '<span class="text-xs text-slate-500">' + escapeHtml(updatedStr.replace(/^ · /, '')) + '</span>' +
              '</div>' +
              '<p class="text-xs text-slate-600">' +
                'Tổng <strong>' + qs.length + '</strong> câu: ' +
                'Trắc nghiệm <strong>' + counts.mcq + '</strong> · ' +
                'Đúng/Sai <strong>' + counts.tf + '</strong> · ' +
                'Trả lời ngắn <strong>' + counts.short + '</strong> · ' +
                'Tự luận <strong>' + counts.essay + '</strong>' +
              '</p>' +
            '</div>' +

            '<div class="flex flex-wrap items-center gap-2">' +
              '<button id="bank-add-btn" type="button" class="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-sm transition">' +
                '<i data-lucide="plus" class="w-4 h-4"></i><span>+ Thêm câu hỏi</span>' +
              '</button>' +
              '<button id="bank-save-btn" type="button" class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition ' + saveBtnClass + '">' +
                '<i data-lucide="' + (connected ? 'cloud-upload' : 'save') + '" class="w-4 h-4"></i><span>' + escapeHtml(saveBtnLabel) + '</span>' +
              '</button>' +
              '<button id="bank-reset-btn" type="button" class="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition">' +
                '<i data-lucide="rotate-ccw" class="w-4 h-4"></i><span>Khôi phục đề gốc</span>' +
              '</button>' +
              '<button id="bank-export-btn" type="button" class="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition">' +
                '<i data-lucide="download" class="w-4 h-4"></i><span>Xuất JSON</span>' +
              '</button>' +
              '<button id="bank-import-btn" type="button" class="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition">' +
                '<i data-lucide="upload" class="w-4 h-4"></i><span>Nhập JSON</span>' +
              '</button>' +
              '<input id="bank-import-file" type="file" accept=".json,application/json" class="hidden" />' +
            '</div>' +
          '</div>' +

          // Bộ lọc tìm kiếm
          '<div class="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">' +
            '<div class="sm:col-span-2 relative">' +
              '<i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>' +
              '<input id="bank-search-input" type="text" value="' + escapeHtml(localState.bankFilter.search) + '" ' +
                'placeholder="Tìm theo nội dung, số câu, chương, bài..." ' +
                'class="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />' +
            '</div>' +
            '<select id="bank-part-select" class="px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500">' +
              '<option value="all">Tất cả phân môn</option>' +
              distinctParts.map(function (p) {
                return '<option value="' + escapeHtml(p) + '"' + (localState.bankFilter.part === p ? ' selected' : '') + '>' + escapeHtml(p) + '</option>';
              }).join('') +
            '</select>' +
            '<select id="bank-type-select" class="px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500">' +
              '<option value="all">Tất cả dạng câu</option>' +
              TYPES.map(function (t) {
                return '<option value="' + t.value + '"' + (localState.bankFilter.type === t.value ? ' selected' : '') + '>' + escapeHtml(t.label) + '</option>';
              }).join('') +
            '</select>' +
            '<select id="bank-level-select" class="px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500">' +
              '<option value="all">Tất cả mức độ</option>' +
              LEVELS.map(function (lv) {
                return '<option value="' + lv + '"' + (localState.bankFilter.level === lv ? ' selected' : '') + '>' + escapeHtml(lv) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +

          '<div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">' +
            '<div class="flex items-center gap-2">' +
              '<span>Đang hiển thị <strong>' + visible.length + '</strong> / <strong>' + filtered.length + '</strong> câu khớp lọc (Tổng ' + qs.length + ')</span>' +
              (hasActiveFilter
                ? '<button id="bank-clear-filter" type="button" class="text-teal-600 hover:underline font-semibold">Xóa bộ lọc</button>'
                : '') +
            '</div>' +
            renderPaginationControls(totalPages) +
          '</div>' +
        '</div>' +

        // Danh sách câu hỏi
        (visible.length === 0
          ? '<div class="bg-white border border-slate-200 rounded-2xl p-8 text-center text-slate-500 text-sm">' +
              'Không tìm thấy câu hỏi nào khớp điều kiện lọc.' +
            '</div>'
          : '<div class="space-y-3">' + visible.map(renderBankQuestionCard).join('') + '</div>') +

        (visible.length > 0 && totalPages > 1
          ? '<div class="flex justify-end pt-1">' + renderPaginationControls(totalPages) + '</div>'
          : '') +
      '</div>';

    container.innerHTML = html;

    // Bind sự kiện công cụ
    var addBtn = document.getElementById('bank-add-btn');
    var saveBtn = document.getElementById('bank-save-btn');
    var resetBtn = document.getElementById('bank-reset-btn');
    var exportBtn = document.getElementById('bank-export-btn');
    var importBtn = document.getElementById('bank-import-btn');
    var importFile = document.getElementById('bank-import-file');

    if (addBtn) addBtn.addEventListener('click', function () { openQuestionModal(null); });
    if (saveBtn) saveBtn.addEventListener('click', saveBankChanges);
    if (resetBtn) resetBtn.addEventListener('click', confirmResetDefault);
    if (exportBtn) exportBtn.addEventListener('click', exportJson);
    if (importBtn && importFile) {
      importBtn.addEventListener('click', function () { importFile.click(); });
      importFile.addEventListener('change', function (e) {
        if (e.target.files && e.target.files[0]) {
          importJsonFile(e.target.files[0]);
          e.target.value = '';
        }
      });
    }

    var searchInput = document.getElementById('bank-search-input');
    var partSelect = document.getElementById('bank-part-select');
    var typeSelect = document.getElementById('bank-type-select');
    var levelSelect = document.getElementById('bank-level-select');
    var clearFilterBtn = document.getElementById('bank-clear-filter');

    if (searchInput) {
      searchInput.addEventListener('input', function () {
        var pos = searchInput.selectionStart;
        localState.bankFilter.search = searchInput.value;
        localState.bankPage = 1;
        renderBankTab(container);
        typesetSafe(container);
        var nextInput = document.getElementById('bank-search-input');
        if (nextInput) {
          nextInput.focus();
          try { nextInput.setSelectionRange(pos, pos); } catch (e) {}
        }
      });
    }
    if (partSelect) {
      partSelect.addEventListener('change', function () {
        localState.bankFilter.part = partSelect.value;
        localState.bankPage = 1;
        renderBankTab(container);
        typesetSafe(container);
      });
    }
    if (typeSelect) {
      typeSelect.addEventListener('change', function () {
        localState.bankFilter.type = typeSelect.value;
        localState.bankPage = 1;
        renderBankTab(container);
        typesetSafe(container);
      });
    }
    if (levelSelect) {
      levelSelect.addEventListener('change', function () {
        localState.bankFilter.level = levelSelect.value;
        localState.bankPage = 1;
        renderBankTab(container);
        typesetSafe(container);
      });
    }
    if (clearFilterBtn) {
      clearFilterBtn.addEventListener('click', function () {
        localState.bankFilter = { search: '', part: 'all', type: 'all', level: 'all' };
        localState.bankPage = 1;
        renderBankTab(container);
        typesetSafe(container);
      });
    }

    container.querySelectorAll('[data-bank-page]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var p = btn.getAttribute('data-bank-page');
        if (p === 'all') {
          localState.bankPageSize = 0;
          localState.bankPage = 1;
        } else if (p === 'paged') {
          localState.bankPageSize = 20;
          localState.bankPage = 1;
        } else {
          localState.bankPage = Number(p) || 1;
        }
        renderBankTab(container);
        typesetSafe(container);
      });
    });

    container.querySelectorAll('[data-edit-idx]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openQuestionModal(Number(btn.getAttribute('data-edit-idx')));
      });
    });

    container.querySelectorAll('[data-del-idx]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        confirmDeleteQuestion(Number(btn.getAttribute('data-del-idx')));
      });
    });
  }

  function renderPaginationControls(totalPages) {
    if (localState.bankPageSize === 0) {
      return '<button type="button" data-bank-page="paged" class="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700">Thu gọn (20/trang)</button>';
    }
    var btns = [];
    for (var i = 1; i <= totalPages; i++) {
      var active = i === localState.bankPage;
      btns.push(
        '<button type="button" data-bank-page="' + i + '" class="px-2.5 py-1 rounded-lg text-xs font-semibold border transition ' +
          (active ? 'bg-teal-600 text-white border-teal-600' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100') + '">' +
          i +
        '</button>'
      );
    }
    btns.push(
      '<button type="button" data-bank-page="all" class="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700">Xem tất cả</button>'
    );
    return '<div class="flex flex-wrap items-center gap-1">' + btns.join('') + '</div>';
  }

  function renderBankQuestionCard(item) {
    var q = item.q;
    var idx = item.idx;
    var partCls = KHTN9.utils.partBadgeClass(q.part);
    var levelCls = KHTN9.utils.levelBadgeClass(q.level);
    var typeStr = KHTN9.utils.typeLabel(q.type);

    var answerHtml = '';
    if (q.type === 'mcq' && Array.isArray(q.opts)) {
      var letters = ['A', 'B', 'C', 'D'];
      answerHtml =
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">' +
          q.opts.map(function (opt, oi) {
            var letter = letters[oi] || String(oi + 1);
            var isKey = String(q.key || '').trim().toUpperCase() === letter;
            return '<div class="px-3 py-2 rounded-xl border text-xs sm:text-sm flex items-start gap-2 ' +
              (isKey ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold' : 'bg-slate-50 border-slate-200 text-slate-700') + '">' +
              '<span class="font-bold shrink-0">' + letter + '.</span>' +
              '<div class="min-w-0 flex-1">' + (opt || '') + '</div>' +
            '</div>';
          }).join('') +
        '</div>';
    } else if (q.type === 'tf') {
      var isTrue = String(q.key || '').trim().toLowerCase() === 'đúng';
      answerHtml =
        '<div class="mt-2.5 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold ' +
          (isTrue ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-rose-50 border-rose-200 text-rose-700') + '">' +
          '<span>Đáp án chuẩn: ' + escapeHtml(q.key || q.ans || '') + '</span>' +
        '</div>';
    } else if (q.type === 'short') {
      answerHtml =
        '<div class="mt-2.5 flex flex-wrap items-center gap-2 text-xs">' +
          '<span class="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">' +
            'Đáp án chấm tự động: ' + escapeHtml(q.key || '') +
          '</span>' +
          (q.ans && q.ans !== q.key
            ? '<span class="text-slate-600">Hiển thị: ' + q.ans + '</span>'
            : '') +
        '</div>';
    } else {
      answerHtml =
        '<div class="mt-2.5 p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200 text-xs sm:text-sm text-emerald-900">' +
          '<strong class="font-semibold">Đáp án tóm tắt:</strong> ' + (q.ans || '<span class="text-slate-400 italic">Chưa có</span>') +
        '</div>';
    }

    var solHtml = q.sol
      ? '<details class="mt-2.5 text-xs sm:text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">' +
          '<summary class="cursor-pointer font-semibold text-teal-700 select-none">Xem lời giải chi tiết</summary>' +
          '<div class="mt-2 pt-2 border-t border-slate-200 space-y-1">' + q.sol + '</div>' +
        '</details>'
      : '';

    return (
      '<div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm hover:border-teal-300 transition">' +
        '<div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-3">' +
          '<div class="flex flex-wrap items-center gap-1.5">' +
            '<span class="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-bold">Câu ' + escapeHtml(q.n) + '</span>' +
            '<span class="px-2.5 py-1 rounded-lg text-xs font-semibold ' + partCls + '">' + escapeHtml(q.part) + '</span>' +
            '<span class="px-2.5 py-1 rounded-lg text-xs font-semibold ' + levelCls + '">' + escapeHtml(q.level) + '</span>' +
            '<span class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">' + escapeHtml(typeStr) + '</span>' +
            '<span class="text-xs text-slate-500 ml-1">' +
              escapeHtml(q.chapter || '') + (q.lesson ? ' · ' + escapeHtml(q.lesson) : '') +
            '</span>' +
          '</div>' +
          '<div class="flex items-center gap-2 shrink-0">' +
            '<button type="button" data-edit-idx="' + idx + '" class="px-3 py-1.5 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold inline-flex items-center gap-1 transition">' +
              '<i data-lucide="pencil" class="w-3.5 h-3.5"></i><span>Sửa</span>' +
            '</button>' +
            '<button type="button" data-del-idx="' + idx + '" class="px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 transition">' +
              '<i data-lucide="trash-2" class="w-3.5 h-3.5"></i><span>Xóa</span>' +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="text-sm sm:text-[15px] text-slate-800 leading-relaxed space-y-2">' +
          (q.stem || '') +
        '</div>' +
        answerHtml +
        solHtml +
      '</div>'
    );
  }

  /* -------------------------------------------------------------------------
     Modal Thêm / Sửa câu hỏi + Hỗ trợ ảnh (chọn file / kéo thả / Ctrl+V)
  ------------------------------------------------------------------------- */
  function extractStemImages(stemHtml) {
    var wrapper = document.createElement('div');
    wrapper.innerHTML = String(stemHtml || '');
    var imgs = Array.from(wrapper.querySelectorAll('img'));
    return imgs.map(function (img, index) {
      return {
        index: index,
        src: img.getAttribute('src') || '',
        alt: img.getAttribute('alt') || 'Hình minh họa'
      };
    });
  }

  function removeStemImageByIndex(stemHtml, targetIndex) {
    var wrapper = document.createElement('div');
    wrapper.innerHTML = String(stemHtml || '');
    var imgs = wrapper.querySelectorAll('img');
    var target = imgs[targetIndex];
    if (target) {
      var parent = target.parentElement;
      target.remove();
      if (parent && parent.tagName === 'P' && !parent.textContent.trim() && !parent.querySelector('img')) {
        parent.remove();
      }
    }
    return wrapper.innerHTML.trim();
  }

  function compressImageToDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('Không đọc được tệp ảnh')); };
      reader.onload = function (ev) {
        var rawDataUrl = ev.target.result;
        // Giữ nguyên nếu ảnh nhỏ (< 280 KB)
        if (file.size <= 280 * 1024) {
          resolve(rawDataUrl);
          return;
        }
        var img = new Image();
        img.onerror = function () { resolve(rawDataUrl); };
        img.onload = function () {
          var maxDim = 1200;
          var w = img.width;
          var h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          var outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
          var compressed = canvas.toDataURL(outType, 0.84);
          if (outType === 'image/png' && compressed.length > 350000) {
            compressed = canvas.toDataURL('image/jpeg', 0.82);
          }
          resolve(compressed);
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function openQuestionModal(editIdx) {
    var qs = getQuestions();
    var isEdit = editIdx !== null && editIdx >= 0 && editIdx < qs.length;
    var existing = isEdit ? qs[editIdx] : null;

    var maxN = qs.reduce(function (m, item) { return Math.max(m, Number(item.n) || 0); }, 0);
    var draft = existing
      ? deepClone(existing)
      : {
          n: maxN + 1,
          part: localState.bankFilter.part !== 'all' ? localState.bankFilter.part : 'Vật lí',
          chapter: '',
          lesson: '',
          type: localState.bankFilter.type !== 'all' ? localState.bankFilter.type : 'mcq',
          level: localState.bankFilter.level !== 'all' ? localState.bankFilter.level : 'Biết',
          stem: '',
          opts: ['', '', '', ''],
          key: 'A',
          ans: 'A',
          sol: ''
        };

    var allChapters = Array.from(new Set(qs.map(function (q) { return q.chapter; }).filter(Boolean)));
    var allLessons = Array.from(new Set(qs.map(function (q) { return q.lesson; }).filter(Boolean)));

    var bodyHtml =
      '<div id="qm-modal-root" class="space-y-4">' +
        '<div class="grid grid-cols-1 sm:grid-cols-4 gap-3">' +
          '<div>' +
            '<label for="qm-n" class="block text-xs font-semibold text-slate-700 mb-1">Số câu</label>' +
            '<input id="qm-n" type="number" min="1" value="' + escapeHtml(draft.n) + '" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />' +
          '</div>' +
          '<div>' +
            '<label for="qm-part" class="block text-xs font-semibold text-slate-700 mb-1">Phân môn</label>' +
            '<select id="qm-part" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">' +
              PARTS.map(function (p) {
                return '<option value="' + escapeHtml(p) + '"' + (draft.part === p ? ' selected' : '') + '>' + escapeHtml(p) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div>' +
            '<label for="qm-type" class="block text-xs font-semibold text-slate-700 mb-1">Dạng câu hỏi</label>' +
            '<select id="qm-type" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">' +
              TYPES.map(function (t) {
                return '<option value="' + t.value + '"' + (draft.type === t.value ? ' selected' : '') + '>' + escapeHtml(t.label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div>' +
            '<label for="qm-level" class="block text-xs font-semibold text-slate-700 mb-1">Mức độ</label>' +
            '<select id="qm-level" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">' +
              LEVELS.map(function (lv) {
                return '<option value="' + lv + '"' + (draft.level === lv ? ' selected' : '') + '>' + escapeHtml(lv) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
        '</div>' +

        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
          '<div>' +
            '<label for="qm-chapter" class="block text-xs font-semibold text-slate-700 mb-1">Chương</label>' +
            '<input id="qm-chapter" list="qm-chapter-list" type="text" value="' + escapeHtml(draft.chapter || '') + '" placeholder="VD: Chương II. Ánh sáng" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />' +
            '<datalist id="qm-chapter-list">' +
              allChapters.map(function (c) { return '<option value="' + escapeHtml(c) + '"></option>'; }).join('') +
            '</datalist>' +
          '</div>' +
          '<div>' +
            '<label for="qm-lesson" class="block text-xs font-semibold text-slate-700 mb-1">Bài học</label>' +
            '<input id="qm-lesson" list="qm-lesson-list" type="text" value="' + escapeHtml(draft.lesson || '') + '" placeholder="VD: Bài 8. Thấu kính" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />' +
            '<datalist id="qm-lesson-list">' +
              allLessons.map(function (l) { return '<option value="' + escapeHtml(l) + '"></option>'; }).join('') +
            '</datalist>' +
          '</div>' +
        '</div>' +

        // Đề bài + Xem trước MathJax + Tải ảnh
        '<div>' +
          '<div class="flex flex-wrap items-center justify-between gap-2 mb-1.5">' +
            '<label for="qm-stem" class="text-xs font-semibold text-slate-700">Nội dung đề bài (hỗ trợ HTML &amp; MathJax <code>\\(...\\)</code> / <code>$...$</code>)</label>' +
            '<button id="qm-preview-btn" type="button" class="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-semibold inline-flex items-center gap-1 transition">' +
              '<i data-lucide="eye" class="w-3.5 h-3.5"></i><span>Xem trước MathJax</span>' +
            '</button>' +
          '</div>' +
          '<textarea id="qm-stem" rows="5" placeholder="Nhập đề bài... (có thể dán trực tiếp ảnh bằng Ctrl+V)" ' +
            'class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-teal-500">' +
            escapeHtml(draft.stem || '') +
          '</textarea>' +
          '<div id="qm-stem-preview" class="hidden mt-2 p-3 rounded-xl border border-teal-200 bg-teal-50/60 text-sm text-slate-800 space-y-2"></div>' +
        '</div>' +

        // Vùng tải / kéo thả / dán ảnh
        '<div id="qm-dropzone" class="border-2 border-dashed border-slate-300 rounded-xl p-3 bg-slate-50/70 transition">' +
          '<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">' +
            '<div class="flex items-center gap-2 text-xs text-slate-600">' +
              '<i data-lucide="image-plus" class="w-4 h-4 text-teal-600 shrink-0"></i>' +
              '<span>Kéo thả ảnh vào đây, chọn tệp từ máy, hoặc nhấn <kbd class="px-1.5 py-0.5 bg-white border border-slate-300 rounded text-[11px]">Ctrl+V</kbd> để chèn ảnh vào đề bài.</span>' +
            '</div>' +
            '<button id="qm-pick-img" type="button" class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 shrink-0">Chọn ảnh</button>' +
            '<input id="qm-img-file" type="file" accept="image/*" class="hidden" />' +
          '</div>' +
          '<div id="qm-img-list" class="mt-2.5 flex flex-wrap gap-2"></div>' +
        '</div>' +

        // Vùng nhập đáp án động theo dạng câu hỏi
        '<div id="qm-answer-section" class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"></div>' +

        // Lời giải chi tiết
        '<div>' +
          '<label for="qm-sol" class="block text-xs font-semibold text-slate-700 mb-1">Lời giải chi tiết (HTML / MathJax)</label>' +
          '<textarea id="qm-sol" rows="4" placeholder="Nhập lời giải chi tiết..." ' +
            'class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-teal-500">' +
            escapeHtml(draft.sol || '') +
          '</textarea>' +
        '</div>' +
      '</div>';

    var footerHtml =
      '<div class="flex items-center justify-end gap-2 w-full">' +
        '<button id="qm-cancel" type="button" class="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-100 transition">Hủy</button>' +
        '<button id="qm-save" type="button" class="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 shadow-sm transition">' +
          '<i data-lucide="check" class="w-4 h-4"></i><span>' + (isEdit ? 'Cập nhật câu hỏi' : 'Thêm câu hỏi') + '</span>' +
        '</button>' +
      '</div>';

    KHTN9.ui.openModal({
      title: isEdit ? 'Chỉnh sửa Câu ' + existing.n : 'Thêm câu hỏi mới',
      bodyHtml: bodyHtml,
      footerHtml: footerHtml,
      maxWidth: 'max-w-3xl'
    });

    var modalEl = document.getElementById('app-modal');
    var typeSelect = document.getElementById('qm-type');
    var stemEl = document.getElementById('qm-stem');
    var previewBtn = document.getElementById('qm-preview-btn');
    var previewBox = document.getElementById('qm-stem-preview');
    var dropzone = document.getElementById('qm-dropzone');
    var pickImgBtn = document.getElementById('qm-pick-img');
    var imgFileInput = document.getElementById('qm-img-file');
    var imgListEl = document.getElementById('qm-img-list');
    var ansSection = document.getElementById('qm-answer-section');

    function renderAnswerInputs() {
      var t = typeSelect.value;
      if (t === 'mcq') {
        var opts = Array.isArray(draft.opts) && draft.opts.length === 4 ? draft.opts : ['', '', '', ''];
        var currentKey = ['A', 'B', 'C', 'D'].indexOf(String(draft.key || '').toUpperCase()) !== -1
          ? String(draft.key).toUpperCase()
          : 'A';
        var letters = ['A', 'B', 'C', 'D'];
        ansSection.innerHTML =
          '<div class="text-xs font-semibold text-slate-700">Các phương án trắc nghiệm &amp; Đáp án đúng</div>' +
          '<div class="space-y-2">' +
            letters.map(function (lt, i) {
              return '<div class="flex items-center gap-2">' +
                '<label class="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-300 bg-white cursor-pointer shrink-0">' +
                  '<input type="radio" name="qm-mcq-key" value="' + lt + '"' + (currentKey === lt ? ' checked' : '') + ' class="accent-teal-600" />' +
                  '<span class="text-xs font-bold text-slate-800">' + lt + '</span>' +
                '</label>' +
                '<input id="qm-opt-' + i + '" type="text" value="' + escapeHtml(opts[i] || '') + '" placeholder="Nội dung đáp án ' + lt + '..." ' +
                  'class="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />' +
              '</div>';
            }).join('') +
          '</div>';
      } else if (t === 'tf') {
        var tfKey = String(draft.key || '').trim() === 'Sai' ? 'Sai' : 'Đúng';
        ansSection.innerHTML =
          '<div class="text-xs font-semibold text-slate-700 mb-1.5">Chọn đáp án Đúng hoặc Sai</div>' +
          '<div class="flex items-center gap-3">' +
            ['Đúng', 'Sai'].map(function (v) {
              return '<label class="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer text-sm font-semibold">' +
                '<input type="radio" name="qm-tf-key" value="' + v + '"' + (tfKey === v ? ' checked' : '') + ' class="accent-teal-600" />' +
                '<span>' + v + '</span>' +
              '</label>';
            }).join('') +
          '</div>';
      } else if (t === 'short') {
        ansSection.innerHTML =
          '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
            '<div>' +
              '<label for="qm-short-key" class="block text-xs font-semibold text-slate-700 mb-1">Giá trị chuẩn (để tự chấm, VD: <code>1,5</code>)</label>' +
              '<input id="qm-short-key" type="text" value="' + escapeHtml(draft.key || '') + '" placeholder="VD: 10 hoặc 41,8" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />' +
            '</div>' +
            '<div>' +
              '<label for="qm-short-ans" class="block text-xs font-semibold text-slate-700 mb-1">Hiển thị đáp án (tùy chọn)</label>' +
              '<input id="qm-short-ans" type="text" value="' + escapeHtml(draft.ans || '') + '" placeholder="VD: 10 (hoặc 10,0)" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />' +
            '</div>' +
          '</div>';
      } else {
        ansSection.innerHTML =
          '<div>' +
            '<label for="qm-essay-ans" class="block text-xs font-semibold text-slate-700 mb-1">Đáp án ngắn gọn / Khung ý chính</label>' +
            '<textarea id="qm-essay-ans" rows="2" placeholder="Nhập đáp án tóm tắt..." class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">' +
              escapeHtml(draft.ans || '') +
            '</textarea>' +
          '</div>';
      }
    }

    function syncDraftAnswerBeforeTypeSwitch() {
      var prevOpts = [];
      for (var i = 0; i < 4; i++) {
        var o = document.getElementById('qm-opt-' + i);
        if (o) prevOpts.push(o.value);
      }
      if (prevOpts.length === 4) draft.opts = prevOpts;
      var mcqRadio = ansSection.querySelector('input[name="qm-mcq-key"]:checked');
      if (mcqRadio) draft.key = mcqRadio.value;
      var tfRadio = ansSection.querySelector('input[name="qm-tf-key"]:checked');
      if (tfRadio) draft.key = tfRadio.value;
      var shortKey = document.getElementById('qm-short-key');
      if (shortKey) draft.key = shortKey.value;
      var shortAns = document.getElementById('qm-short-ans');
      if (shortAns) draft.ans = shortAns.value;
      var essayAns = document.getElementById('qm-essay-ans');
      if (essayAns) draft.ans = essayAns.value;
    }

    function refreshImageList() {
      var imgs = extractStemImages(stemEl.value);
      if (imgs.length === 0) {
        imgListEl.innerHTML = '<span class="text-xs text-slate-400">Chưa có ảnh minh họa nào trong đề bài.</span>';
        return;
      }
      imgListEl.innerHTML = imgs.map(function (im) {
        return '<div class="relative inline-flex flex-col items-center gap-1 p-1.5 rounded-xl border border-slate-200 bg-white">' +
          '<img src="' + escapeHtml(im.src) + '" alt="' + escapeHtml(im.alt) + '" class="h-20 w-auto max-w-[140px] object-contain rounded-lg" />' +
          '<button type="button" data-remove-img="' + im.index + '" class="px-2 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1">' +
            '<i data-lucide="x" class="w-3 h-3"></i><span>Xóa ảnh</span>' +
          '</button>' +
        '</div>';
      }).join('');

      imgListEl.querySelectorAll('[data-remove-img]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idxToRemove = Number(btn.getAttribute('data-remove-img'));
          stemEl.value = removeStemImageByIndex(stemEl.value, idxToRemove);
          refreshImageList();
          if (!previewBox.classList.contains('hidden')) {
            renderPreview();
          }
          KHTN9.ui.toast('Đã xóa ảnh khỏi đề bài', 'info');
        });
      });
      typesetSafe(imgListEl);
    }

    function renderPreview() {
      var solVal = (document.getElementById('qm-sol') || {}).value || '';
      previewBox.classList.remove('hidden');
      previewBox.innerHTML =
        '<div class="text-xs font-bold uppercase tracking-wide text-teal-700">Xem trước đề bài</div>' +
        '<div>' + (stemEl.value || '<em class="text-slate-400">Chưa có nội dung</em>') + '</div>' +
        (solVal.trim()
          ? '<div class="pt-2 border-t border-teal-200"><div class="text-xs font-bold uppercase tracking-wide text-teal-700 mb-1">Xem trước lời giải</div>' + solVal + '</div>'
          : '');
      typesetSafe(previewBox);
    }

    async function handleImageFile(file) {
      if (!file || !file.type || file.type.indexOf('image/') !== 0) {
        KHTN9.ui.toast('Vui lòng chọn tệp hình ảnh hợp lệ', 'error');
        return;
      }
      try {
        var dataUrl = await compressImageToDataUrl(file);
        var imgTag = '<p><img class="qimg" alt="Hình minh họa" src="' + dataUrl + '"></p>';
        var cur = stemEl.value;
        stemEl.value = cur ? (cur.replace(/\s+$/, '') + '\n' + imgTag) : imgTag;
        refreshImageList();
        if (!previewBox.classList.contains('hidden')) {
          renderPreview();
        }
        KHTN9.ui.toast('Đã chèn ảnh vào đề bài!', 'success');
      } catch (err) {
        KHTN9.ui.toast('Lỗi đọc ảnh: ' + err.message, 'error');
      }
    }

    renderAnswerInputs();
    refreshImageList();
    typesetSafe(modalEl);

    typeSelect.addEventListener('change', function () {
      syncDraftAnswerBeforeTypeSwitch();
      renderAnswerInputs();
    });

    previewBtn.addEventListener('click', function () {
      if (previewBox.classList.contains('hidden')) {
        renderPreview();
      } else {
        previewBox.classList.add('hidden');
      }
    });

    stemEl.addEventListener('input', refreshImageList);

    // Kéo thả ảnh
    dropzone.addEventListener('dragover', function (e) {
      e.preventDefault();
      dropzone.classList.add('drop-zone-active');
    });
    dropzone.addEventListener('dragleave', function () {
      dropzone.classList.remove('drop-zone-active');
    });
    dropzone.addEventListener('drop', function (e) {
      e.preventDefault();
      dropzone.classList.remove('drop-zone-active');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleImageFile(e.dataTransfer.files[0]);
      }
    });

    pickImgBtn.addEventListener('click', function () { imgFileInput.click(); });
    imgFileInput.addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) {
        handleImageFile(e.target.files[0]);
        e.target.value = '';
      }
    });

    // Dán ảnh Ctrl+V trong vùng nội dung modal (tránh tích lũy listener trên #app-modal)
    var qmRoot = document.getElementById('qm-modal-root');
    if (qmRoot) {
      qmRoot.addEventListener('paste', function (e) {
        var items = (e.clipboardData && e.clipboardData.items) || [];
        for (var i = 0; i < items.length; i++) {
          if (items[i].type && items[i].type.indexOf('image/') === 0) {
            var blob = items[i].getAsFile();
            if (blob) {
              e.preventDefault();
              handleImageFile(blob);
              break;
            }
          }
        }
      });
    }

    document.getElementById('qm-cancel').addEventListener('click', KHTN9.ui.closeModal);

    document.getElementById('qm-save').addEventListener('click', function () {
      var stemVal = stemEl.value.trim();
      if (!stemVal) {
        KHTN9.ui.shake(stemEl);
        KHTN9.ui.toast('Vui lòng nhập nội dung đề bài', 'error');
        stemEl.focus();
        return;
      }

      var qType = typeSelect.value;
      var qN = Number(document.getElementById('qm-n').value) || (maxN + 1);
      var qPart = document.getElementById('qm-part').value;
      var qLevel = document.getElementById('qm-level').value;
      var qChapter = document.getElementById('qm-chapter').value.trim();
      var qLesson = document.getElementById('qm-lesson').value.trim();
      var qSol = document.getElementById('qm-sol').value.trim();

      var qOpts = [];
      var qKey = '';
      var qAns = '';

      if (qType === 'mcq') {
        for (var i = 0; i < 4; i++) {
          var optInput = document.getElementById('qm-opt-' + i);
          var optVal = optInput ? optInput.value.trim() : '';
          if (!optVal) {
            KHTN9.ui.shake(optInput);
            KHTN9.ui.toast('Vui lòng nhập đủ 4 phương án A, B, C, D', 'error');
            if (optInput) optInput.focus();
            return;
          }
          qOpts.push(optVal);
        }
        var checkedMcq = ansSection.querySelector('input[name="qm-mcq-key"]:checked');
        qKey = checkedMcq ? checkedMcq.value : 'A';
        qAns = qKey;
      } else if (qType === 'tf') {
        var checkedTf = ansSection.querySelector('input[name="qm-tf-key"]:checked');
        qKey = checkedTf ? checkedTf.value : 'Đúng';
        qAns = qKey;
      } else if (qType === 'short') {
        var shortKeyEl = document.getElementById('qm-short-key');
        var shortAnsEl = document.getElementById('qm-short-ans');
        qKey = shortKeyEl ? shortKeyEl.value.trim() : '';
        if (!qKey) {
          KHTN9.ui.shake(shortKeyEl);
          KHTN9.ui.toast('Vui lòng nhập đáp án chuẩn cho câu trả lời ngắn', 'error');
          if (shortKeyEl) shortKeyEl.focus();
          return;
        }
        qAns = (shortAnsEl && shortAnsEl.value.trim()) || qKey;
      } else {
        var essayAnsEl = document.getElementById('qm-essay-ans');
        qKey = '';
        qAns = essayAnsEl ? essayAnsEl.value.trim() : '';
      }

      var updated = {
        n: qN,
        part: qPart,
        chapter: qChapter,
        lesson: qLesson,
        type: qType,
        level: qLevel,
        stem: stemVal,
        opts: qOpts,
        key: qKey,
        ans: qAns,
        sol: qSol
      };

      var exam = getExamData();
      if (isEdit) {
        exam.questions[editIdx] = updated;
      } else {
        exam.questions.push(updated);
      }

      KHTN9.storage.saveLocalExam(exam);
      KHTN9.state.examSource = 'local';
      KHTN9.state.examUpdatedAt = new Date().toISOString();
      localState.unsavedSheetChanges = true;

      KHTN9.ui.closeModal();
      KHTN9.ui.toast(isEdit ? 'Đã cập nhật câu ' + qN : 'Đã thêm câu ' + qN + ' vào ngân hàng', 'success');
      KHTN9.ui.renderHeader();
      KHTN9.ui.renderApp();
    });
  }

  function confirmDeleteQuestion(idx) {
    var qs = getQuestions();
    var q = qs[idx];
    if (!q) return;

    KHTN9.ui.openModal({
      title: 'Xác nhận xóa câu hỏi',
      bodyHtml:
        '<p class="text-sm text-slate-700">Bạn có chắc muốn xóa <strong>Câu ' + escapeHtml(q.n) + '</strong> (' + escapeHtml(q.part) + ' · ' + escapeHtml(KHTN9.utils.typeLabel(q.type)) + ') khỏi ngân hàng câu hỏi?</p>',
      footerHtml:
        '<div class="flex items-center justify-end gap-2 w-full">' +
          '<button id="del-q-cancel" type="button" class="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-100">Hủy</button>' +
          '<button id="del-q-confirm" type="button" class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold">Xóa câu hỏi</button>' +
        '</div>',
      maxWidth: 'max-w-md'
    });

    document.getElementById('del-q-cancel').addEventListener('click', KHTN9.ui.closeModal);
    document.getElementById('del-q-confirm').addEventListener('click', function () {
      var exam = getExamData();
      exam.questions.splice(idx, 1);
      KHTN9.storage.saveLocalExam(exam);
      KHTN9.state.examSource = 'local';
      KHTN9.state.examUpdatedAt = new Date().toISOString();
      localState.unsavedSheetChanges = true;
      KHTN9.ui.closeModal();
      KHTN9.ui.toast('Đã xóa Câu ' + q.n, 'info');
      KHTN9.ui.renderHeader();
      KHTN9.ui.renderApp();
    });
  }

  async function saveBankChanges() {
    if (localState.savingExam) return;
    var exam = getExamData();

    if (!KHTN9.api.isConnected()) {
      KHTN9.storage.saveLocalExam(exam);
      KHTN9.state.examSource = 'local';
      KHTN9.state.examUpdatedAt = new Date().toISOString();
      localState.unsavedSheetChanges = false;
      KHTN9.ui.toast('Đã lưu ' + exam.questions.length + ' câu hỏi vào bộ nhớ cục bộ', 'success');
      KHTN9.ui.renderHeader();
      KHTN9.ui.renderApp();
      return;
    }

    localState.savingExam = true;
    var saveBtn = document.getElementById('bank-save-btn');
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.innerHTML = '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Đang lưu lên Sheet...</span>';
      typesetSafe(saveBtn);
    }

    try {
      var res = await KHTN9.api.saveExam(KHTN9.state.teacherPin, exam);
      if (res && res.ok) {
        KHTN9.storage.clearLocalExam();
        KHTN9.state.examSource = 'sheet';
        KHTN9.state.examUpdatedAt = new Date().toISOString();
        localState.unsavedSheetChanges = false;
        KHTN9.ui.toast('Đã đồng bộ ' + exam.questions.length + ' câu hỏi lên Google Sheet!', 'success');
        KHTN9.ui.renderHeader();
        KHTN9.ui.renderApp();
      } else {
        KHTN9.ui.toast((res && res.error) || 'Không thể lưu đề lên Google Sheet', 'error');
      }
    } catch (err) {
      KHTN9.ui.toast('Lỗi mạng khi lưu đề lên Google Sheet', 'error');
    } finally {
      localState.savingExam = false;
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  function confirmResetDefault() {
    var connected = KHTN9.api.isConnected();
    KHTN9.ui.openModal({
      title: 'Khôi phục đề gốc mặc định',
      bodyHtml:
        '<p class="text-sm text-slate-700 leading-relaxed">' +
          'Thao tác này sẽ xóa toàn bộ chỉnh sửa cục bộ' +
          (connected ? ' và xóa đề tùy chỉnh trên Google Sheet' : '') +
          ', đồng thời nạp lại bộ đề gốc mặc định (60 câu).' +
        '</p>',
      footerHtml:
        '<div class="flex items-center justify-end gap-2 w-full">' +
          '<button id="reset-ex-cancel" type="button" class="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-100">Hủy</button>' +
          '<button id="reset-ex-confirm" type="button" class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold">Khôi phục đề gốc</button>' +
        '</div>',
      maxWidth: 'max-w-md'
    });

    document.getElementById('reset-ex-cancel').addEventListener('click', KHTN9.ui.closeModal);
    document.getElementById('reset-ex-confirm').addEventListener('click', async function () {
      var btn = document.getElementById('reset-ex-confirm');
      if (btn) btn.disabled = true;
      if (connected) {
        try {
          var res = await KHTN9.api.resetExam(KHTN9.state.teacherPin);
          if (!res || !res.ok) {
            KHTN9.ui.toast((res && res.error) || 'Không thể reset đề trên Google Sheet', 'error');
            if (btn) btn.disabled = false;
            return;
          }
        } catch (err) {
          KHTN9.ui.toast('Lỗi kết nối Google Sheet khi khôi phục đề gốc', 'error');
          if (btn) btn.disabled = false;
          return;
        }
      }

      KHTN9.storage.clearLocalExam();
      KHTN9.state.examData = deepClone(KHTN9_DEFAULT_DATA);
      KHTN9.state.examSource = 'default';
      KHTN9.state.examUpdatedAt = '';
      localState.unsavedSheetChanges = false;
      localState.bankPage = 1;

      KHTN9.ui.closeModal();
      KHTN9.ui.toast('Đã khôi phục đề gốc mặc định!', 'success');
      KHTN9.ui.renderHeader();
      KHTN9.ui.renderApp();
    });
  }

  function exportJson() {
    var exam = getExamData();
    var blob = new Blob([JSON.stringify(exam, null, 2)], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'khtn9-ngan-hang-cau-hoi.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    KHTN9.ui.toast('Đã xuất tệp JSON (' + exam.questions.length + ' câu)', 'success');
  }

  function importJsonFile(file) {
    var reader = new FileReader();
    reader.onerror = function () {
      KHTN9.ui.toast('Không thể đọc tệp JSON', 'error');
    };
    reader.onload = function (ev) {
      try {
        var parsed = JSON.parse(ev.target.result);
        if (!parsed || typeof parsed !== 'object' || !parsed.meta || typeof parsed.meta !== 'object' || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
          KHTN9.ui.toast('Tệp JSON không đúng cấu trúc { meta, questions } hợp lệ', 'error');
          return;
        }
        var validTypes = { mcq: true, tf: true, short: true, essay: true };
        var sanitized = parsed.questions.map(function (q, i) {
          if (!q || typeof q !== 'object' || !q.stem || !validTypes[q.type]) {
            throw new Error('Câu thứ ' + (i + 1) + ' thiếu stem hoặc type không hợp lệ');
          }
          return {
            n: Number(q.n) || (i + 1),
            part: q.part || 'Vật lí',
            chapter: q.chapter || '',
            lesson: q.lesson || '',
            type: q.type,
            level: LEVELS.indexOf(q.level) !== -1 ? q.level : 'Biết',
            stem: String(q.stem),
            opts: Array.isArray(q.opts) ? q.opts : [],
            key: q.key != null ? String(q.key) : '',
            ans: q.ans != null ? String(q.ans) : '',
            sol: q.sol != null ? String(q.sol) : ''
          };
        });

        var nextExam = { meta: parsed.meta, questions: sanitized };
        KHTN9.state.examData = nextExam;
        KHTN9.storage.saveLocalExam(nextExam);
        KHTN9.state.examSource = 'local';
        KHTN9.state.examUpdatedAt = new Date().toISOString();
        localState.unsavedSheetChanges = true;
        localState.bankPage = 1;

        KHTN9.ui.toast('Đã nhập thành công ' + sanitized.length + ' câu hỏi từ JSON!', 'success');
        KHTN9.ui.renderHeader();
        KHTN9.ui.renderApp();
      } catch (err) {
        KHTN9.ui.toast('Lỗi nhập JSON: ' + err.message, 'error');
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  /* -------------------------------------------------------------------------
     4. TAB KẾT QUẢ HỌC SINH (RESULTS)
  ------------------------------------------------------------------------- */
  function normalizeClass(c) {
    return String(c == null ? '' : c).trim().replace(/\s+/g, '').toUpperCase();
  }

  function normalizeStudentKey(name, cls) {
    return String(name == null ? '' : name).trim().replace(/\s+/g, ' ').toLowerCase() + '||' + normalizeClass(cls);
  }

  function parseDetailString(detailStr) {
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

  function buildLocalDetailString(reviewItems) {
    if (!Array.isArray(reviewItems)) return '';
    var parts = [];
    for (var i = 0; i < reviewItems.length; i++) {
      var ri = reviewItems[i];
      if (!ri || !ri.graded) continue;
      var ans = (ri.type === 'mcq' ? (ri.userOrig || ri.userDisplay) : ri.userDisplay) || 'Bỏ trống';
      parts.push('C' + ri.n + ': ' + (ri.correct ? '✓' : '✗') + ' [' + ans + '/' + (ri.key || '') + ']');
    }
    return parts.join(' | ');
  }

  function getNormalizedResults() {
    if (KHTN9.api.isConnected()) {
      return (localState.results.rows || []).map(function (r) {
        return Object.assign({}, r, { detail: r.detail || '' });
      });
    }
    var history = Array.isArray(KHTN9.state.history) ? KHTN9.state.history : [];
    var stuInfo = KHTN9.state.studentInfo || {};
    return history.map(function (h) {
      return {
        time: h.time || h.date || h.createdAt || '',
        name: h.name || stuInfo.name || 'Học sinh (cục bộ)',
        cls: h.cls || stuInfo.cls || '—',
        scope: h.scope || 'Tự luyện',
        correct: Number(h.correct) || 0,
        autoTotal: Number(h.autoTotal) || 0,
        score: Number(h.score) || 0,
        essayDone: Number(h.essayDone) || 0,
        essayTotal: Number(h.essayTotal) || 0,
        minutes: h.minutes != null ? Number(h.minutes) : Math.round((Number(h.durationSec) || 0) / 60),
        exam: h.exam || h.examLabel || '',
        detail: buildLocalDetailString(h.reviewItems)
      };
    });
  }

  function buildErrorAnalysis(rows, mode) {
    var qs = getQuestions();
    var qLookup = {};
    for (var qi = 0; qi < qs.length; qi++) {
      qLookup[String(qs[qi].n)] = qs[qi];
    }

    var sortedRows = rows.slice().sort(function (a, b) {
      var ta = new Date(a.time).getTime() || 0;
      var tb = new Date(b.time).getTime() || 0;
      return ta - tb;
    });

    var observationList = [];
    var perStuQ = {};

    for (var i = 0; i < sortedRows.length; i++) {
      var r = sortedRows[i];
      var entries = parseDetailString(r.detail);
      if (!entries.length) continue;

      var stuName = String(r.name || '').trim() || 'Học sinh';
      var stuCls = normalizeClass(r.cls) || '—';
      var stuKey = normalizeStudentKey(stuName, stuCls);

      for (var j = 0; j < entries.length; j++) {
        var ent = entries[j];
        var obs = {
          n: ent.n,
          correct: ent.correct,
          ans: ent.ans,
          key: ent.key,
          name: stuName,
          cls: stuCls,
          stuKey: stuKey
        };
        if (mode === 'all') {
          observationList.push(obs);
        } else {
          var sqKey = stuKey + '##' + ent.n;
          if (mode === 'first') {
            if (!perStuQ[sqKey]) perStuQ[sqKey] = obs;
          } else {
            perStuQ[sqKey] = obs;
          }
        }
      }
    }

    if (mode !== 'all') {
      observationList = Object.keys(perStuQ).map(function (k) { return perStuQ[k]; });
    }

    var partMap = {
      'Vật lí': { part: 'Vật lí', total: 0, wrong: 0 },
      'Hóa học': { part: 'Hóa học', total: 0, wrong: 0 },
      'Sinh học': { part: 'Sinh học', total: 0, wrong: 0 }
    };
    var lessonMap = {};
    var qMap = {};

    for (var k = 0; k < observationList.length; k++) {
      var item = observationList[k];
      var meta = qLookup[String(item.n)] || null;
      var part = (meta && meta.part) || 'Khác';
      var chapter = (meta && meta.chapter) || '';
      var lesson = (meta && meta.lesson) || 'Chưa phân bài';
      var level = (meta && meta.level) || '';
      var type = (meta && meta.type) || '';

      if (partMap[part]) {
        partMap[part].total++;
        if (!item.correct) partMap[part].wrong++;
      }

      var lessonKey = part + '||' + chapter + '||' + lesson;
      if (!lessonMap[lessonKey]) {
        lessonMap[lessonKey] = {
          part: part,
          chapter: chapter,
          lesson: lesson,
          total: 0,
          wrong: 0,
          wrongQSet: {}
        };
      }
      lessonMap[lessonKey].total++;
      if (!item.correct) {
        lessonMap[lessonKey].wrong++;
        lessonMap[lessonKey].wrongQSet[item.n] = true;
      }

      if (!qMap[item.n]) {
        qMap[item.n] = {
          n: item.n,
          part: part,
          chapter: chapter,
          lesson: lesson,
          level: level,
          type: type,
          key: (meta && meta.key) || item.key || '',
          total: 0,
          wrong: 0,
          wrongAnsCounts: {},
          wrongStudents: []
        };
      }
      var qsObj = qMap[item.n];
      qsObj.total++;
      if (!item.correct) {
        qsObj.wrong++;
        var ansTxt = item.ans || 'Bỏ trống';
        qsObj.wrongAnsCounts[ansTxt] = (qsObj.wrongAnsCounts[ansTxt] || 0) + 1;
        qsObj.wrongStudents.push({ name: item.name, cls: item.cls, ans: ansTxt });
      }
    }

    var byPart = PARTS.map(function (p) {
      var obj = partMap[p];
      return {
        part: p,
        total: obj.total,
        wrong: obj.wrong,
        wrongPct: obj.total > 0 ? Math.round((obj.wrong / obj.total) * 1000) / 10 : 0
      };
    });

    var byLesson = Object.keys(lessonMap).map(function (lk) {
      var l = lessonMap[lk];
      return {
        part: l.part,
        chapter: l.chapter,
        lesson: l.lesson,
        total: l.total,
        wrong: l.wrong,
        wrongPct: l.total > 0 ? Math.round((l.wrong / l.total) * 1000) / 10 : 0,
        questionNums: Object.keys(l.wrongQSet).map(Number).sort(function (a, b) { return a - b; })
      };
    }).filter(function (l) {
      return l.wrong > 0;
    }).sort(function (a, b) {
      if (b.wrongPct !== a.wrongPct) return b.wrongPct - a.wrongPct;
      return b.wrong - a.wrong;
    });

    var byQuestion = Object.keys(qMap).map(function (qk) {
      var q = qMap[qk];
      var wrongPct = q.total > 0 ? Math.round((q.wrong / q.total) * 1000) / 10 : 0;
      var topWrongAnswers = Object.keys(q.wrongAnsCounts).sort(function (a, b) {
        return q.wrongAnsCounts[b] - q.wrongAnsCounts[a];
      }).map(function (ans) {
        var c = q.wrongAnsCounts[ans];
        return {
          ans: ans,
          count: c,
          pct: q.wrong > 0 ? Math.round((c / q.wrong) * 100) : 0
        };
      });
      return {
        n: q.n,
        part: q.part,
        chapter: q.chapter,
        lesson: q.lesson,
        level: q.level,
        type: q.type,
        key: q.key,
        total: q.total,
        wrong: q.wrong,
        wrongPct: wrongPct,
        topWrongAnswers: topWrongAnswers,
        wrongStudents: q.wrongStudents
      };
    }).filter(function (q) {
      return q.wrong > 0;
    }).sort(function (a, b) {
      if (b.wrongPct !== a.wrongPct) return b.wrongPct - a.wrongPct;
      if (b.wrong !== a.wrong) return b.wrong - a.wrong;
      return a.n - b.n;
    });

    return {
      totalParsedEntries: observationList.length,
      byPart: byPart,
      byLesson: byLesson,
      byQuestion: byQuestion
    };
  }

  function groupRowsByStudent(rows) {
    var sorted = rows.slice().sort(function (a, b) {
      var ta = new Date(a.time).getTime() || 0;
      var tb = new Date(b.time).getTime() || 0;
      return ta - tb;
    });

    var map = {};
    for (var i = 0; i < sorted.length; i++) {
      var r = sorted[i];
      var nameStr = String(r.name || '').trim() || 'Học sinh';
      var clsNorm = normalizeClass(r.cls) || '—';
      var key = normalizeStudentKey(nameStr, clsNorm);
      if (!map[key]) {
        map[key] = {
          key: key,
          name: nameStr,
          cls: clsNorm,
          attemptsCount: 0,
          firstScore: null,
          lastScore: null,
          maxScore: null,
          lastTime: r.time || '',
          rows: []
        };
      }
      var g = map[key];
      g.name = nameStr;
      g.cls = clsNorm;
      g.attemptsCount++;
      g.lastTime = r.time || g.lastTime;
      g.rows.unshift(r); // mới nhất ở đầu

      if (Number(r.autoTotal) > 0) {
        var sc = Number(r.score) || 0;
        if (g.firstScore === null) g.firstScore = sc;
        g.lastScore = sc;
        g.maxScore = g.maxScore === null ? sc : Math.max(g.maxScore, sc);
      }
    }

    return Object.keys(map).map(function (k) {
      return map[k];
    }).sort(function (a, b) {
      var ta = new Date(a.lastTime).getTime() || 0;
      var tb = new Date(b.lastTime).getTime() || 0;
      return tb - ta;
    });
  }

  function openQuestionPreviewModal(qNum, stat) {
    var qs = getQuestions();
    var q = null;
    for (var i = 0; i < qs.length; i++) {
      if (Number(qs[i].n) === Number(qNum)) { q = qs[i]; break; }
    }

    var statHtml = '';
    if (stat) {
      var wrongSummary = (stat.topWrongAnswers || []).slice(0, 3).map(function (w) {
        return '<span class="px-2 py-0.5 rounded-lg bg-white border border-rose-200 text-rose-800 font-semibold">' +
          escapeHtml(w.ans) + ': ' + w.count + ' lượt (' + w.pct + '%)</span>';
      }).join(' ');

      var stuListHtml = '';
      if (stat.wrongStudents && stat.wrongStudents.length > 0) {
        stuListHtml =
          '<details class="mt-2 text-xs">' +
            '<summary class="cursor-pointer font-semibold text-rose-800 select-none">Xem danh sách ' + stat.wrongStudents.length + ' lượt làm sai</summary>' +
            '<div class="mt-2 flex flex-wrap gap-1.5">' +
              stat.wrongStudents.map(function (st) {
                return '<span class="px-2 py-0.5 rounded-md bg-white border border-rose-200 text-slate-700">' +
                  escapeHtml(st.name) + ' (' + escapeHtml(st.cls) + ') → <strong>' + escapeHtml(st.ans) + '</strong></span>';
              }).join('') +
            '</div>' +
          '</details>';
      }

      statHtml =
        '<div class="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm space-y-2">' +
          '<div class="flex flex-wrap items-center justify-between gap-2">' +
            '<span class="font-bold text-rose-900">Tỉ lệ làm sai của lớp: ' + stat.wrong + '/' + stat.total + ' (' + stat.wrongPct + '%)</span>' +
            (stat.key ? '<span class="px-2.5 py-0.5 rounded-lg bg-emerald-600 text-white text-xs font-bold">Đáp án chuẩn: ' + escapeHtml(stat.key) + '</span>' : '') +
          '</div>' +
          (wrongSummary ? '<div class="flex flex-wrap items-center gap-1.5 text-xs"><span class="text-rose-800 font-semibold">Hay chọn nhầm:</span> ' + wrongSummary + '</div>' : '') +
          stuListHtml +
        '</div>';
    }

    var qHtml = '';
    if (!q) {
      qHtml = '<div class="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-600">Không tìm thấy nội dung Câu ' + escapeHtml(qNum) + ' trong ngân hàng câu hỏi hiện tại.</div>';
    } else {
      var optsHtml = '';
      if (q.type === 'mcq' && Array.isArray(q.opts)) {
        var letters = ['A', 'B', 'C', 'D'];
        optsHtml =
          '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">' +
            q.opts.map(function (opt, idx) {
              var letter = letters[idx] || String(idx + 1);
              var isKey = String(q.key || '').trim().toUpperCase() === letter;
              return '<div class="px-3 py-2 rounded-xl border text-xs sm:text-sm flex items-start gap-2 ' +
                (isKey ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold' : 'bg-slate-50 border-slate-200 text-slate-700') + '">' +
                '<span class="font-bold shrink-0">' + letter + '.</span>' +
                '<div class="flex-1 min-w-0">' + (opt || '') + '</div>' +
              '</div>';
            }).join('') +
          '</div>';
      }

      qHtml =
        '<div class="space-y-3">' +
          '<div class="flex flex-wrap items-center gap-1.5">' +
            '<span class="px-2.5 py-0.5 rounded-lg text-xs font-semibold ' + KHTN9.utils.partBadgeClass(q.part) + '">' + escapeHtml(q.part) + '</span>' +
            '<span class="px-2.5 py-0.5 rounded-lg text-xs font-semibold ' + KHTN9.utils.levelBadgeClass(q.level) + '">' + escapeHtml(q.level) + '</span>' +
            '<span class="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">' + escapeHtml(KHTN9.utils.typeLabel(q.type)) + '</span>' +
            (q.lesson ? '<span class="text-xs text-slate-500">' + escapeHtml(q.chapter ? q.chapter + ' · ' + q.lesson : q.lesson) + '</span>' : '') +
          '</div>' +
          '<div class="text-sm sm:text-base text-slate-900 leading-relaxed space-y-2">' + (q.stem || '') + '</div>' +
          optsHtml +
          '<div class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm space-y-1.5">' +
            '<div><strong class="text-emerald-900">Đáp án chuẩn:</strong> ' + (q.ans || escapeHtml(q.key || '—')) + '</div>' +
            (q.sol ? '<div><strong class="text-emerald-900">Lời giải chi tiết:</strong><div class="mt-1 leading-relaxed">' + q.sol + '</div></div>' : '') +
          '</div>' +
        '</div>';
    }

    KHTN9.ui.openModal({
      title: 'Chiếu chữa bài — Câu ' + escapeHtml(qNum),
      bodyHtml: '<div class="space-y-4">' + statHtml + qHtml + '</div>',
      footerHtml: '<button id="res-preview-close" type="button" class="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold">Đóng</button>',
      maxWidth: 'max-w-3xl'
    });

    var closeBtn = document.getElementById('res-preview-close');
    if (closeBtn) closeBtn.addEventListener('click', KHTN9.ui.closeModal);
    typesetSafe(document.getElementById('app-modal'));
  }

  function openStudentAttemptsModal(group) {
    if (!group) return;
    var rowsHtml = (group.rows || []).map(function (r) {
      var hasAuto = Number(r.autoTotal) > 0;
      var badgeCls = scoreBadgeClass(r.score, r.autoTotal);
      return '<tr class="hover:bg-slate-50">' +
        '<td class="px-3 py-2 whitespace-nowrap text-xs text-slate-600">' + escapeHtml(KHTN9.utils.formatDate(r.time) || '—') + '</td>' +
        '<td class="px-3 py-2 text-xs font-medium text-slate-800">' + escapeHtml(r.exam || r.scope || '—') + '</td>' +
        '<td class="px-3 py-2 text-center text-xs whitespace-nowrap">' + (hasAuto ? (escapeHtml(r.correct) + '/' + escapeHtml(r.autoTotal)) : '—') + '</td>' +
        '<td class="px-3 py-2 text-center whitespace-nowrap"><span class="inline-block px-2 py-0.5 rounded-full border text-xs font-bold ' + badgeCls + '">' + (hasAuto ? formatScore(r.score) : 'Tự luận') + '</span></td>' +
        '<td class="px-3 py-2 text-center text-xs whitespace-nowrap text-slate-600">' + (r.minutes != null && r.minutes !== '' ? escapeHtml(r.minutes) + ' phút' : '—') + '</td>' +
      '</tr>';
    }).join('');

    var bodyHtml =
      '<div class="space-y-4">' +
        '<div class="p-3.5 rounded-xl bg-teal-50 border border-teal-200 flex flex-wrap items-center gap-4 text-xs sm:text-sm">' +
          '<div><span class="text-slate-600">Số lượt nộp:</span> <strong>' + group.attemptsCount + '</strong></div>' +
          '<div><span class="text-slate-600">Điểm đầu:</span> <strong>' + (group.firstScore !== null ? formatScore(group.firstScore) : '—') + '</strong></div>' +
          '<div><span class="text-slate-600">Gần nhất:</span> <strong>' + (group.lastScore !== null ? formatScore(group.lastScore) : '—') + '</strong></div>' +
          '<div><span class="text-slate-600">Cao nhất:</span> <strong class="text-emerald-700">' + (group.maxScore !== null ? formatScore(group.maxScore) : '—') + '</strong></div>' +
        '</div>' +
        '<div class="overflow-x-auto border border-slate-200 rounded-xl">' +
          '<table class="w-full text-left border-collapse text-xs sm:text-sm">' +
            '<thead><tr class="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">' +
              '<th class="px-3 py-2.5">Thời gian</th>' +
              '<th class="px-3 py-2.5">Đề thi / Phạm vi</th>' +
              '<th class="px-3 py-2.5 text-center">Đúng / Tổng</th>' +
              '<th class="px-3 py-2.5 text-center">Điểm /10</th>' +
              '<th class="px-3 py-2.5 text-center">Thời gian làm</th>' +
            '</tr></thead>' +
            '<tbody class="divide-y divide-slate-100">' + rowsHtml + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    KHTN9.ui.openModal({
      title: escapeHtml(group.name) + ' · Lớp ' + escapeHtml(group.cls),
      bodyHtml: bodyHtml,
      footerHtml: '<button id="res-stu-modal-close" type="button" class="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold">Đóng</button>',
      maxWidth: 'max-w-3xl'
    });

    var closeBtn = document.getElementById('res-stu-modal-close');
    if (closeBtn) closeBtn.addEventListener('click', KHTN9.ui.closeModal);
    typesetSafe(document.getElementById('app-modal'));
  }

  async function loadSheetResults(force) {
    if (!KHTN9.api.isConnected()) return;
    var currentUrl = KHTN9.api.getUrl();
    if (!force && (localState.results.loading || localState.results.loadedForUrl === currentUrl)) {
      return;
    }

    localState.results.loading = true;
    localState.results.error = '';

    var tabEl = document.getElementById('teacher-tab-content');
    if (tabEl && KHTN9.state.teacherTab === 'results') {
      renderResultsTab(tabEl);
    }

    try {
      var res = await KHTN9.api.results(KHTN9.state.teacherPin);
      if (res && res.ok) {
        localState.results.rows = Array.isArray(res.rows) ? res.rows : [];
        localState.results.loadedForUrl = currentUrl;
        localState.results.error = '';
      } else {
        localState.results.error = (res && res.error) || 'Không tải được dữ liệu từ Google Sheet';
        KHTN9.ui.toast(localState.results.error, 'error');
      }
    } catch (err) {
      localState.results.error = 'Lỗi kết nối khi tải kết quả từ Google Sheet';
      KHTN9.ui.toast(localState.results.error, 'error');
    } finally {
      localState.results.loading = false;
      var el = document.getElementById('teacher-tab-content');
      if (el && KHTN9.state.teacherTab === 'results') {
        renderResultsTab(el);
        typesetSafe(el);
      }
    }
  }

  function renderResultsTab(container) {
    if (!container) return;
    var connected = KHTN9.api.isConnected();

    if (connected && localState.results.loadedForUrl !== KHTN9.api.getUrl() && !localState.results.loading && !localState.results.error) {
      loadSheetResults(false);
    }

    var allRows = getNormalizedResults();
    var rf = localState.results.filter;
    var searchName = (rf.search || '').trim().toLowerCase();

    var distinctClasses = Array.from(new Set(allRows.map(function (r) { return normalizeClass(r.cls); }).filter(Boolean))).sort();
    var distinctScopes = Array.from(new Set(allRows.map(function (r) { return String(r.scope || '').trim(); }).filter(Boolean))).sort();

    var filtered = allRows.filter(function (r) {
      if (rf.cls !== 'all' && normalizeClass(r.cls) !== rf.cls) return false;
      if (rf.scope !== 'all' && String(r.scope || '').trim() !== rf.scope) return false;
      if (searchName) {
        var nameStr = (String(r.name || '') + ' ' + String(r.cls || '') + ' ' + String(r.exam || '')).toLowerCase();
        if (nameStr.indexOf(searchName) === -1) return false;
      }
      return true;
    });

    // KPIs & Thống kê lỗi sai / Gom theo HS
    var totalCount = filtered.length;
    var studentGroups = groupRowsByStudent(filtered);
    var analysisMode = localState.results.analysisMode || 'latest';
    var tableMode = localState.results.tableMode || 'student';
    var analysis = buildErrorAnalysis(filtered, analysisMode);

    var gradedRows = filtered.filter(function (r) { return Number(r.autoTotal) > 0; });
    var avgScore = gradedRows.length
      ? gradedRows.reduce(function (s, r) { return s + (Number(r.score) || 0); }, 0) / gradedRows.length
      : null;
    var maxScore = gradedRows.length
      ? gradedRows.reduce(function (m, r) { return Math.max(m, Number(r.score) || 0); }, 0)
      : null;
    var passHighCount = gradedRows.filter(function (r) { return Number(r.score) >= 8; }).length;
    var passRate = gradedRows.length ? Math.round((passHighCount * 100) / gradedRows.length) : null;

    var bannerHtml = connected
      ? ''
      : '<div class="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">' +
          '<div class="flex items-start gap-2.5 text-xs sm:text-sm text-amber-900">' +
            '<i data-lucide="info" class="w-4 h-4 shrink-0 mt-0.5 text-amber-600"></i>' +
            '<div>' +
              '<strong>Chưa kết nối Google Sheet:</strong> Đang hiển thị lịch sử làm bài cục bộ trên thiết bị này (<code>KHTN9.state.history</code>). ' +
              'Kết nối Google Sheet để thu thập bài nộp từ tất cả học sinh.' +
            '</div>' +
          '</div>' +
          '<button id="res-goto-settings" type="button" class="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 transition">' +
            'Kết nối Google Sheet' +
          '</button>' +
        '</div>';

    var errorHtml = localState.results.error
      ? '<div class="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-xs sm:text-sm text-rose-700 flex items-center justify-between gap-2">' +
          '<span>' + escapeHtml(localState.results.error) + '</span>' +
          '<button id="res-retry-btn" type="button" class="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold">Thử lại</button>' +
        '</div>'
      : '';

    var analysisSectionHtml =
      '<div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">' +
        '<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">' +
          '<div>' +
            '<h4 class="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">' +
              '<i data-lucide="target" class="w-4 h-4 text-rose-600"></i>' +
              '<span>Phân tích lỗi sai phổ biến của lớp</span>' +
            '</h4>' +
            '<p class="text-xs text-slate-500 mt-0.5">Tổng hợp lỗ hổng theo bài học và câu hỏi sai nhiều nhất để tập trung ôn tập.</p>' +
          '</div>' +
          '<div class="inline-flex flex-wrap rounded-xl border border-slate-200 p-1 bg-slate-50 gap-1">' +
            [
              { id: 'latest', label: 'Lượt gần nhất / HS' },
              { id: 'first', label: 'Lượt đầu / HS' },
              { id: 'all', label: 'Tất cả lượt' }
            ].map(function (m) {
              var active = analysisMode === m.id;
              return '<button type="button" data-analysis-mode="' + m.id + '" class="px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ' +
                (active ? 'bg-teal-600 text-white shadow-sm' : 'text-slate-600 hover:bg-white') + '">' + m.label + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        (analysis.totalParsedEntries === 0
          ? (filtered.length > 0 && connected
              ? '<div class="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900">' +
                  '<strong>Chưa có dữ liệu chi tiết từng câu (cột L):</strong> Hãy cập nhật <code>Code.gs</code> bản mới (trả thêm cột <code>detail</code> trong <code>results_()</code>), triển khai phiên bản mới rồi bấm <strong>"Tải từ Google Sheet"</strong>.' +
                '</div>'
              : '<div class="py-6 text-center text-xs text-slate-400">Chưa có dữ liệu chi tiết câu trả lời để phân tích.</div>')
          : '<div class="grid grid-cols-1 sm:grid-cols-3 gap-3">' +
              analysis.byPart.map(function (p) {
                var barCls = p.wrongPct >= 50 ? 'bg-rose-500' : (p.wrongPct >= 25 ? 'bg-amber-500' : 'bg-emerald-500');
                return '<div class="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5">' +
                  '<div class="flex items-center justify-between text-xs">' +
                    '<span class="font-bold px-2 py-0.5 rounded-md ' + KHTN9.utils.partBadgeClass(p.part) + '">' + escapeHtml(p.part) + '</span>' +
                    '<span class="font-bold text-slate-800">' + (p.total > 0 ? ('Sai ' + p.wrongPct + '% (' + p.wrong + '/' + p.total + ')') : 'Chưa có lượt') + '</span>' +
                  '</div>' +
                  '<div class="w-full h-2 rounded-full bg-slate-200 overflow-hidden">' +
                    '<div class="h-full rounded-full ' + barCls + '" style="width:' + Math.min(100, p.wrongPct) + '%"></div>' +
                  '</div>' +
                '</div>';
              }).join('') +
            '</div>' +
            '<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">' +
              // Bảng A: Theo Bài học / Chủ đề
              '<div class="border border-slate-200 rounded-xl p-3.5 space-y-2.5">' +
                '<h5 class="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-1.5">' +
                  '<i data-lucide="book-open" class="w-4 h-4 text-orange-500"></i>' +
                  '<span>Chủ đề / Bài học cần tập trung ôn lại</span>' +
                '</h5>' +
                (analysis.byLesson.length === 0
                  ? '<p class="text-xs text-emerald-700 py-4 text-center">Chưa ghi nhận bài học nào có câu làm sai!</p>'
                  : '<div class="space-y-2.5 max-h-80 overflow-y-auto pr-1">' +
                      analysis.byLesson.map(function (ls) {
                        var barCls = ls.wrongPct >= 50 ? 'bg-rose-500' : (ls.wrongPct >= 25 ? 'bg-amber-500' : 'bg-emerald-500');
                        var badgeTxtCls = ls.wrongPct >= 50 ? 'text-rose-700' : (ls.wrongPct >= 25 ? 'text-amber-700' : 'text-emerald-700');
                        return '<div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">' +
                          '<div class="flex items-start justify-between gap-2">' +
                            '<div class="min-w-0">' +
                              '<div class="flex items-center gap-1.5 flex-wrap">' +
                                '<span class="px-1.5 py-0.5 rounded text-[11px] font-semibold ' + KHTN9.utils.partBadgeClass(ls.part) + '">' + escapeHtml(ls.part) + '</span>' +
                                '<span class="text-xs font-bold text-slate-800">' + escapeHtml(ls.lesson) + '</span>' +
                              '</div>' +
                              (ls.chapter ? '<div class="text-[11px] text-slate-500 mt-0.5">' + escapeHtml(ls.chapter) + '</div>' : '') +
                            '</div>' +
                            '<span class="text-xs font-extrabold shrink-0 ' + badgeTxtCls + '">Sai ' + ls.wrongPct + '% (' + ls.wrong + '/' + ls.total + ')</span>' +
                          '</div>' +
                          '<div class="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">' +
                            '<div class="h-full rounded-full ' + barCls + '" style="width:' + Math.min(100, ls.wrongPct) + '%"></div>' +
                          '</div>' +
                          '<div class="flex flex-wrap gap-1 pt-0.5">' +
                            ls.questionNums.map(function (qn) {
                              return '<button type="button" data-preview-q="' + qn + '" class="px-2 py-0.5 rounded-md bg-white border border-slate-300 hover:border-teal-500 hover:text-teal-700 text-[11px] font-semibold text-slate-700 transition cursor-pointer">Câu ' + qn + '</button>';
                            }).join('') +
                          '</div>' +
                        '</div>';
                      }).join('') +
                    '</div>') +
              '</div>' +
              // Bảng B: Top câu hỏi hay sai nhất
              '<div class="border border-slate-200 rounded-xl p-3.5 space-y-2.5">' +
                '<div class="flex items-center justify-between gap-2">' +
                  '<h5 class="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-1.5">' +
                    '<i data-lucide="alert-circle" class="w-4 h-4 text-rose-500"></i>' +
                    '<span>Top câu hỏi sai nhiều nhất (' + analysis.byQuestion.length + ')</span>' +
                  '</h5>' +
                  (analysis.byQuestion.length > 10
                    ? '<button id="btn-toggle-all-wrong-qs" type="button" class="text-xs font-semibold text-teal-600 hover:underline cursor-pointer">' +
                        (localState.results.showAllWrongQs ? 'Thu gọn (Top 10)' : 'Xem tất cả (' + analysis.byQuestion.length + ' câu)') +
                      '</button>'
                    : '') +
                '</div>' +
                (analysis.byQuestion.length === 0
                  ? '<p class="text-xs text-emerald-700 py-4 text-center">Tuyệt vời! Chưa có câu hỏi nào làm sai.</p>'
                  : '<div class="overflow-x-auto max-h-80 overflow-y-auto">' +
                      '<table class="w-full text-left border-collapse text-xs">' +
                        '<thead><tr class="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">' +
                          '<th class="px-2 py-2">Câu</th>' +
                          '<th class="px-2 py-2">Bài học / Mức độ</th>' +
                          '<th class="px-2 py-2 text-center">Sai</th>' +
                          '<th class="px-2 py-2">Hay chọn nhầm</th>' +
                          '<th class="px-2 py-2 text-right">Chữa bài</th>' +
                        '</tr></thead>' +
                        '<tbody class="divide-y divide-slate-100">' +
                          (localState.results.showAllWrongQs ? analysis.byQuestion : analysis.byQuestion.slice(0, 10)).map(function (qsItem) {
                            var pctCls = qsItem.wrongPct >= 50 ? 'bg-rose-100 text-rose-800' : (qsItem.wrongPct >= 25 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800');
                            var topWrong = (qsItem.topWrongAnswers || []).slice(0, 2).map(function (w) {
                              return escapeHtml(w.ans) + ' (' + w.count + ')';
                            }).join(', ');
                            return '<tr class="hover:bg-slate-50">' +
                              '<td class="px-2 py-2 font-bold whitespace-nowrap text-slate-900">Câu ' + qsItem.n + '</td>' +
                              '<td class="px-2 py-2">' +
                                '<div class="font-medium text-slate-800 line-clamp-1">' + escapeHtml(qsItem.lesson || '—') + '</div>' +
                                '<div class="text-[11px] text-slate-500">' + escapeHtml(qsItem.part) + (qsItem.level ? ' · ' + escapeHtml(qsItem.level) : '') + '</div>' +
                              '</td>' +
                              '<td class="px-2 py-2 text-center whitespace-nowrap">' +
                                '<span class="px-2 py-0.5 rounded-full font-bold ' + pctCls + '">' + qsItem.wrongPct + '%</span>' +
                                '<div class="text-[10px] text-slate-500 mt-0.5">' + qsItem.wrong + '/' + qsItem.total + '</div>' +
                              '</td>' +
                              '<td class="px-2 py-2 text-slate-700">' + (topWrong || '—') + '</td>' +
                              '<td class="px-2 py-2 text-right whitespace-nowrap">' +
                                '<button type="button" data-preview-q="' + qsItem.n + '" class="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-600 text-teal-700 hover:text-white border border-teal-200 font-semibold transition cursor-pointer">Chiếu chữa bài</button>' +
                              '</td>' +
                            '</tr>';
                          }).join('') +
                        '</tbody>' +
                      '</table>' +
                    '</div>') +
              '</div>' +
            '</div>') +
      '</div>';

    var tableBodySectionHtml = tableMode === 'student'
      ? '<table class="w-full text-left border-collapse text-xs sm:text-sm">' +
          '<thead>' +
            '<tr class="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">' +
              '<th class="px-3.5 py-3">Họ và tên</th>' +
              '<th class="px-3.5 py-3">Lớp</th>' +
              '<th class="px-3.5 py-3 text-center">Số lượt</th>' +
              '<th class="px-3.5 py-3 text-center">Điểm đầu</th>' +
              '<th class="px-3.5 py-3 text-center">Gần nhất</th>' +
              '<th class="px-3.5 py-3 text-center">Cao nhất</th>' +
              '<th class="px-3.5 py-3">Nộp gần nhất</th>' +
              '<th class="px-3.5 py-3 text-right">Chi tiết</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody class="divide-y divide-slate-100">' +
            (studentGroups.length === 0
              ? '<tr><td colspan="8" class="px-4 py-8 text-center text-slate-500">Chưa có học sinh nào khớp điều kiện lọc.</td></tr>'
              : studentGroups.map(function (g) {
                  var lastBadge = g.lastScore !== null ? scoreBadgeClass(g.lastScore, 1) : 'bg-slate-100 text-slate-700 border-slate-200';
                  return '<tr class="hover:bg-slate-50/70">' +
                    '<td class="px-3.5 py-2.5 font-semibold text-slate-800">' + escapeHtml(g.name) + '</td>' +
                    '<td class="px-3.5 py-2.5 whitespace-nowrap text-slate-700">' + escapeHtml(g.cls) + '</td>' +
                    '<td class="px-3.5 py-2.5 text-center whitespace-nowrap font-semibold text-slate-700">' + g.attemptsCount + '</td>' +
                    '<td class="px-3.5 py-2.5 text-center whitespace-nowrap text-slate-600">' + (g.firstScore !== null ? formatScore(g.firstScore) : 'Tự luận') + '</td>' +
                    '<td class="px-3.5 py-2.5 text-center whitespace-nowrap"><span class="inline-block px-2.5 py-0.5 rounded-full border text-xs font-bold ' + lastBadge + '">' + (g.lastScore !== null ? formatScore(g.lastScore) : 'Tự luận') + '</span></td>' +
                    '<td class="px-3.5 py-2.5 text-center whitespace-nowrap font-bold text-emerald-700">' + (g.maxScore !== null ? formatScore(g.maxScore) : 'Tự luận') + '</td>' +
                    '<td class="px-3.5 py-2.5 whitespace-nowrap text-slate-500 text-xs">' + escapeHtml(KHTN9.utils.formatDate(g.lastTime) || '—') + '</td>' +
                    '<td class="px-3.5 py-2.5 text-right whitespace-nowrap">' +
                      '<button type="button" data-view-student="' + escapeHtml(g.key) + '" class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 transition cursor-pointer">Xem lượt</button>' +
                    '</td>' +
                  '</tr>';
                }).join('')) +
          '</tbody>' +
        '</table>'
      : '<table class="w-full text-left border-collapse text-xs sm:text-sm">' +
          '<thead>' +
            '<tr class="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">' +
              '<th class="px-3.5 py-3">Thời gian</th>' +
              '<th class="px-3.5 py-3">Họ và tên</th>' +
              '<th class="px-3.5 py-3">Lớp</th>' +
              '<th class="px-3.5 py-3">Phạm vi / Đề</th>' +
              '<th class="px-3.5 py-3 text-center">Đúng / Tổng</th>' +
              '<th class="px-3.5 py-3 text-center">Điểm /10</th>' +
              '<th class="px-3.5 py-3 text-center">Tự luận</th>' +
              '<th class="px-3.5 py-3 text-center">Thời gian làm</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody class="divide-y divide-slate-100">' +
            (filtered.length === 0
              ? '<tr><td colspan="8" class="px-4 py-8 text-center text-slate-500">Chưa có lượt nộp nào khớp điều kiện lọc.</td></tr>'
              : filtered.map(function (r) {
                  var hasAuto = Number(r.autoTotal) > 0;
                  var badgeCls = scoreBadgeClass(r.score, r.autoTotal);
                  return '<tr class="hover:bg-slate-50/70">' +
                    '<td class="px-3.5 py-2.5 whitespace-nowrap text-slate-500 text-xs">' + escapeHtml(KHTN9.utils.formatDate(r.time) || '—') + '</td>' +
                    '<td class="px-3.5 py-2.5 font-semibold text-slate-800">' + escapeHtml(r.name || '—') + '</td>' +
                    '<td class="px-3.5 py-2.5 whitespace-nowrap text-slate-700">' + escapeHtml(r.cls || '—') + '</td>' +
                    '<td class="px-3.5 py-2.5">' +
                      '<div class="font-medium text-slate-800">' + escapeHtml(r.scope || '—') + '</div>' +
                      (r.exam ? '<div class="text-[11px] text-slate-500">' + escapeHtml(r.exam) + '</div>' : '') +
                    '</td>' +
                    '<td class="px-3.5 py-2.5 text-center whitespace-nowrap">' +
                      (hasAuto ? (escapeHtml(r.correct) + '/' + escapeHtml(r.autoTotal)) : '—') +
                    '</td>' +
                    '<td class="px-3.5 py-2.5 text-center whitespace-nowrap">' +
                      '<span class="inline-block px-2.5 py-0.5 rounded-full border text-xs font-bold ' + badgeCls + '">' +
                        (hasAuto ? formatScore(r.score) : 'Tự luận') +
                      '</span>' +
                    '</td>' +
                    '<td class="px-3.5 py-2.5 text-center whitespace-nowrap text-slate-600">' +
                      (Number(r.essayTotal) > 0 ? (escapeHtml(r.essayDone || 0) + '/' + escapeHtml(r.essayTotal)) : '—') +
                    '</td>' +
                    '<td class="px-3.5 py-2.5 text-center whitespace-nowrap text-slate-600">' +
                      (r.minutes != null && r.minutes !== '' ? escapeHtml(r.minutes) + ' phút' : '—') +
                    '</td>' +
                  '</tr>';
                }).join('')) +
          '</tbody>' +
        '</table>';

    var html =
      '<div class="space-y-4">' +
        bannerHtml +
        errorHtml +

        // Header + Action Buttons
        '<div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">' +
          '<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">' +
            '<div>' +
              '<h3 class="text-base font-bold text-slate-900">Bảng tổng hợp kết quả học sinh</h3>' +
              '<p class="text-xs text-slate-500">' +
                (connected ? 'Nguồn dữ liệu: Google Sheet (tối đa 500 lượt nộp gần nhất)' : 'Nguồn dữ liệu: Bộ nhớ trình duyệt cục bộ') +
              '</p>' +
            '</div>' +
            '<div class="flex flex-wrap items-center gap-2">' +
              (connected
                ? '<button id="res-refresh-btn" type="button" ' + (localState.results.loading ? 'disabled ' : '') +
                    'class="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-sm transition">' +
                    '<i data-lucide="' + (localState.results.loading ? 'loader-2' : 'refresh-cw') + '" class="w-4 h-4' + (localState.results.loading ? ' animate-spin' : '') + '"></i>' +
                    '<span>' + (localState.results.loading ? 'Đang tải...' : 'Tải từ Google Sheet') + '</span>' +
                  '</button>'
                : '') +
              '<button id="res-export-csv" type="button" class="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition">' +
                '<i data-lucide="file-spreadsheet" class="w-4 h-4 text-emerald-600"></i><span>Xuất CSV</span>' +
              '</button>' +
            '</div>' +
          '</div>' +

          // Bộ lọc
          '<div class="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-2.5">' +
            '<div class="relative">' +
              '<i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>' +
              '<input id="res-search-input" type="text" value="' + escapeHtml(rf.search) + '" placeholder="Tìm tên học sinh..." ' +
                'class="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />' +
            '</div>' +
            '<select id="res-cls-select" class="px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500">' +
              '<option value="all">Tất cả các lớp</option>' +
              distinctClasses.map(function (c) {
                return '<option value="' + escapeHtml(c) + '"' + (rf.cls === c ? ' selected' : '') + '>Lớp ' + escapeHtml(c) + '</option>';
              }).join('') +
            '</select>' +
            '<select id="res-scope-select" class="px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500">' +
              '<option value="all">Tất cả phạm vi / đề thi</option>' +
              distinctScopes.map(function (sc) {
                return '<option value="' + escapeHtml(sc) + '"' + (rf.scope === sc ? ' selected' : '') + '>' + escapeHtml(sc) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
        '</div>' +

        // 4 KPI Cards
        '<div class="grid grid-cols-2 lg:grid-cols-4 gap-3">' +
          renderKpiCard('Lượt nộp / Học sinh', totalCount + ' lượt (' + studentGroups.length + ' HS)', 'users', 'bg-teal-50 text-teal-600') +
          renderKpiCard('Điểm trung bình', avgScore !== null ? formatScore(avgScore) : '—', 'trending-up', 'bg-sky-50 text-sky-600') +
          renderKpiCard('Điểm cao nhất', maxScore !== null ? formatScore(maxScore) : '—', 'award', 'bg-amber-50 text-amber-600') +
          renderKpiCard('Tỉ lệ đạt >= 8.0', passRate !== null ? (passRate + '% (' + passHighCount + '/' + gradedRows.length + ')') : '—', 'check-circle-2', 'bg-emerald-50 text-emerald-600') +
        '</div>' +

        // Biểu đồ phổ điểm
        '<div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm">' +
          '<h4 class="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">' +
            '<i data-lucide="bar-chart-2" class="w-4 h-4 text-teal-600"></i>' +
            '<span>Phân bố phổ điểm (phần tự chấm /10)</span>' +
          '</h4>' +
          (gradedRows.length === 0
            ? '<div class="py-8 text-center text-xs text-slate-400">Chưa có dữ liệu điểm tự chấm để vẽ biểu đồ.</div>'
            : '<div class="h-56 w-full"><canvas id="teacher-score-chart"></canvas></div>') +
        '</div>' +

        // Phân tích lỗi sai phổ biến của lớp
        analysisSectionHtml +

        // Bảng danh sách kết quả (Gom theo HS hoặc Từng lượt nộp)
        '<div class="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">' +
          '<div class="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">' +
            '<h4 class="text-sm font-bold text-slate-800">Danh sách kết quả</h4>' +
            '<div class="inline-flex rounded-xl border border-slate-200 p-1 bg-slate-50 gap-1">' +
              '<button type="button" data-table-mode="student" class="px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ' +
                (tableMode === 'student' ? 'bg-teal-600 text-white shadow-sm' : 'text-slate-600 hover:bg-white') + '">Gom theo học sinh (' + studentGroups.length + ')</button>' +
              '<button type="button" data-table-mode="attempts" class="px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ' +
                (tableMode === 'attempts' ? 'bg-teal-600 text-white shadow-sm' : 'text-slate-600 hover:bg-white') + '">Từng lượt nộp (' + filtered.length + ')</button>' +
            '</div>' +
          '</div>' +
          '<div class="overflow-x-auto">' + tableBodySectionHtml + '</div>' +
        '</div>' +
      '</div>';

    container.innerHTML = html;

    if (gradedRows.length > 0) {
      renderScoreChart(gradedRows);
    } else {
      destroyScoreChart();
    }

    var gotoSettingsBtn = document.getElementById('res-goto-settings');
    if (gotoSettingsBtn) {
      gotoSettingsBtn.addEventListener('click', function () {
        KHTN9.ui.setTeacherTab('settings');
      });
    }

    var refreshBtn = document.getElementById('res-refresh-btn');
    if (refreshBtn) refreshBtn.addEventListener('click', function () { loadSheetResults(true); });

    var retryBtn = document.getElementById('res-retry-btn');
    if (retryBtn) retryBtn.addEventListener('click', function () { loadSheetResults(true); });

    var csvBtn = document.getElementById('res-export-csv');
    if (csvBtn) csvBtn.addEventListener('click', function () { exportResultsCsv(filtered); });

    var searchEl = document.getElementById('res-search-input');
    var clsEl = document.getElementById('res-cls-select');
    var scopeEl = document.getElementById('res-scope-select');

    if (searchEl) {
      searchEl.addEventListener('input', function () {
        var pos = searchEl.selectionStart;
        localState.results.filter.search = searchEl.value;
        renderResultsTab(container);
        typesetSafe(container);
        var next = document.getElementById('res-search-input');
        if (next) {
          next.focus();
          try { next.setSelectionRange(pos, pos); } catch (e) {}
        }
      });
    }
    if (clsEl) {
      clsEl.addEventListener('change', function () {
        localState.results.filter.cls = clsEl.value;
        renderResultsTab(container);
        typesetSafe(container);
      });
    }
    if (scopeEl) {
      scopeEl.addEventListener('change', function () {
        localState.results.filter.scope = scopeEl.value;
        renderResultsTab(container);
        typesetSafe(container);
      });
    }

    container.querySelectorAll('[data-analysis-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.results.analysisMode = btn.getAttribute('data-analysis-mode') || 'latest';
        renderResultsTab(container);
        typesetSafe(container);
      });
    });

    container.querySelectorAll('[data-table-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.results.tableMode = btn.getAttribute('data-table-mode') || 'student';
        renderResultsTab(container);
        typesetSafe(container);
      });
    });

    var toggleAllWrongBtn = document.getElementById('btn-toggle-all-wrong-qs');
    if (toggleAllWrongBtn) {
      toggleAllWrongBtn.addEventListener('click', function () {
        localState.results.showAllWrongQs = !localState.results.showAllWrongQs;
        renderResultsTab(container);
        typesetSafe(container);
      });
    }

    container.querySelectorAll('[data-preview-q]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var qn = Number(btn.getAttribute('data-preview-q'));
        var foundStat = null;
        for (var i = 0; i < analysis.byQuestion.length; i++) {
          if (analysis.byQuestion[i].n === qn) { foundStat = analysis.byQuestion[i]; break; }
        }
        openQuestionPreviewModal(qn, foundStat);
      });
    });

    container.querySelectorAll('[data-view-student]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sk = btn.getAttribute('data-view-student');
        var foundGroup = null;
        for (var i = 0; i < studentGroups.length; i++) {
          if (studentGroups[i].key === sk) { foundGroup = studentGroups[i]; break; }
        }
        openStudentAttemptsModal(foundGroup);
      });
    });
  }

  function renderKpiCard(title, value, icon, iconCls) {
    return (
      '<div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center gap-3">' +
        '<div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ' + iconCls + '">' +
          '<i data-lucide="' + icon + '" class="w-5 h-5"></i>' +
        '</div>' +
        '<div class="min-w-0">' +
          '<div class="text-xs text-slate-500 font-medium truncate">' + escapeHtml(title) + '</div>' +
          '<div class="text-lg sm:text-xl font-extrabold text-slate-900 truncate">' + escapeHtml(value) + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderScoreChart(gradedRows) {
    destroyScoreChart();
    var canvas = document.getElementById('teacher-score-chart');
    if (!canvas || typeof Chart === 'undefined') return;

    var buckets = [0, 0, 0, 0, 0];
    gradedRows.forEach(function (r) {
      var s = Number(r.score) || 0;
      if (s < 5) buckets[0]++;
      else if (s < 6.5) buckets[1]++;
      else if (s < 8) buckets[2]++;
      else if (s < 9) buckets[3]++;
      else buckets[4]++;
    });

    var isDark = !!KHTN9.state.darkMode;
    var tickColor = isDark ? '#cbd5e1' : '#475569';
    var gridColor = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.25)';

    localState.scoreChart = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: ['< 5.0', '5.0 – 6.4', '6.5 – 7.9', '8.0 – 8.9', '9.0 – 10.0'],
        datasets: [{
          label: 'Số lượt nộp',
          data: buckets,
          backgroundColor: ['#f43f5e', '#f97316', '#eab308', '#14b8a6', '#10b981'],
          borderRadius: 8
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false }
        },
        scales: {
          x: {
            ticks: { color: tickColor },
            grid: { display: false }
          },
          y: {
            beginAtZero: true,
            ticks: { precision: 0, color: tickColor },
            grid: { color: gridColor }
          }
        }
      }
    });
  }

  function buildCsvCell(val) {
    var s = String(val == null ? '' : val);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function exportResultsCsv(rows) {
    var headers = [
      'Thời gian nộp',
      'Họ và tên',
      'Lớp',
      'Phạm vi',
      'Số câu đúng (tự chấm)',
      'Tổng câu tự chấm',
      'Điểm /10',
      'Số câu tự luận đã làm',
      'Tổng câu tự luận',
      'Thời gian làm (phút)',
      'Đề thi'
    ];

    var lines = [headers.map(buildCsvCell).join(',')];
    rows.forEach(function (r) {
      lines.push([
        KHTN9.utils.formatDate(r.time) || r.time || '',
        r.name || '',
        r.cls || '',
        r.scope || '',
        r.correct != null ? r.correct : '',
        r.autoTotal != null ? r.autoTotal : '',
        r.score != null ? r.score : '',
        r.essayDone != null ? r.essayDone : '',
        r.essayTotal != null ? r.essayTotal : '',
        r.minutes != null ? r.minutes : '',
        r.exam || ''
      ].map(buildCsvCell).join(','));
    });

    // Thêm UTF-8 BOM để mở Excel tiếng Việt không bị lỗi font
    var csvContent = '\uFEFF' + lines.join('\r\n');
    var blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'khtn9-ket-qua-hoc-sinh.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    KHTN9.ui.toast('Đã xuất tệp CSV (' + rows.length + ' dòng)', 'success');
  }

  /* -------------------------------------------------------------------------
     5. TAB KẾT NỐI GOOGLE SHEET & HƯỚNG DẪN (SETTINGS)
  ------------------------------------------------------------------------- */
  function renderSettingsTab(container) {
    if (!container) return;
    var currentUrl = KHTN9.api.getUrl();
    var connected = KHTN9.api.isConnected();
    var configUrl = (typeof KHTN9_CONFIG !== 'undefined' && KHTN9_CONFIG.API_URL) ? KHTN9_CONFIG.API_URL : '';

    var statusBadge = connected
      ? '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">' +
          '<i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>Đã cấu hình Web App URL' +
        '</span>'
      : '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold">' +
          '<i data-lucide="cloud-off" class="w-3.5 h-3.5"></i>Chưa kết nối (đang chạy cục bộ)' +
        '</span>';

    var pingInfoHtml = '';
    if (localState.settings.lastPing) {
      var lp = localState.settings.lastPing;
      pingInfoHtml =
        '<div class="p-3 rounded-xl border text-xs ' +
          (lp.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700') + '">' +
          '<strong>' + (lp.ok ? 'Kết nối thành công:' : 'Kiểm tra thất bại:') + '</strong> ' + escapeHtml(lp.msg || '') +
          (lp.time ? ' (' + escapeHtml(KHTN9.utils.formatDate(lp.time)) + ')' : '') +
        '</div>';
    }

    var html =
      '<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">' +
        // Card Cấu hình URL
        '<div class="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">' +
          '<div class="flex items-center justify-between gap-2">' +
            '<h3 class="text-base font-bold text-slate-900">Kết nối Google Sheet (Apps Script)</h3>' +
            statusBadge +
          '</div>' +

          '<p class="text-xs sm:text-sm text-slate-600 leading-relaxed">' +
            'Dán <strong>URL ứng dụng web</strong> (dạng <code>https://script.google.com/macros/s/.../exec</code>) để đồng bộ ngân hàng câu hỏi và thu bài nộp của học sinh về Google Sheet.' +
          '</p>' +

          '<div>' +
            '<label for="settings-url-input" class="block text-xs font-semibold text-slate-700 mb-1.5">Web App URL (<code>.../exec</code>)</label>' +
            '<input id="settings-url-input" type="url" value="' + escapeHtml(currentUrl) + '" ' +
              'placeholder="https://script.google.com/macros/s/.../exec" ' +
              'class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" />' +
            (configUrl
              ? '<p class="mt-1.5 text-xs text-slate-500">URL mặc định trong file HTML: <code class="break-all">' + escapeHtml(configUrl) + '</code></p>'
              : '') +
          '</div>' +

          pingInfoHtml +

          '<div class="flex flex-wrap items-center gap-2">' +
            '<button id="settings-save-ping" type="button" ' + (localState.settings.testing ? 'disabled ' : '') +
              'class="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-sm transition">' +
              '<i data-lucide="' + (localState.settings.testing ? 'loader-2' : 'plug-zap') + '" class="w-4 h-4' + (localState.settings.testing ? ' animate-spin' : '') + '"></i>' +
              '<span>Lưu &amp; Kiểm tra kết nối</span>' +
            '</button>' +
            '<button id="settings-clear-url" type="button" class="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition">' +
              '<i data-lucide="eraser" class="w-4 h-4"></i><span>Xóa URL tùy chỉnh</span>' +
            '</button>' +
          '</div>' +
        '</div>' +

        // Card Hướng dẫn 4 bước khớp Code.gs
        '<div class="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">' +
          '<h3 class="text-base font-bold text-slate-900 flex items-center gap-2">' +
            '<i data-lucide="book-open" class="w-4 h-4 text-orange-500"></i>' +
            '<span>Hướng dẫn cài đặt Code.gs (1 lần, ~3 phút)</span>' +
          '</h3>' +
          '<ol class="space-y-2.5 text-xs sm:text-sm text-slate-700 leading-relaxed list-decimal pl-5">' +
            '<li>Tạo Google Sheet mới &rarr; menu <strong>Tiện ích mở rộng (Extensions)</strong> &rarr; <strong>Apps Script</strong>.</li>' +
            '<li>Xóa code mẫu, dán toàn bộ nội dung file <code>Code.gs</code> vào, <strong>ĐỔI GIÁ TRỊ <code>var PIN = \'giaovien2026\';</code></strong> sang mã PIN riêng của bạn.</li>' +
            '<li>' +
              'Bấm <strong>Triển khai (Deploy)</strong> &rarr; <strong>Triển khai mới</strong> &rarr; chọn loại <strong>&ldquo;Ứng dụng web&rdquo;</strong>:' +
              '<ul class="list-disc pl-5 mt-1 space-y-0.5 text-xs text-slate-600">' +
                '<li>Thực thi dưới danh nghĩa: <strong>Tôi</strong></li>' +
                '<li>Ai có quyền truy cập: <strong>Bất kỳ ai</strong></li>' +
              '</ul>' +
              '&rarr; Triển khai &rarr; cho phép quyền &rarr; sao chép <strong>&ldquo;URL ứng dụng web&rdquo;</strong> (dạng <code>.../exec</code>).' +
            '</li>' +
            '<li>Mở file HTML bằng trình soạn thảo, dán URL vào dòng <code>API_URL: ""</code> (đầu phần <code>&lt;script&gt;</code>) để phát cho cả lớp, hoặc dán ngay vào ô bên cạnh (chỉ lưu trên máy này).</li>' +
          '</ol>' +
          '<div class="p-3 rounded-xl bg-orange-50 border border-orange-200 text-xs text-orange-900 leading-relaxed">' +
            '<strong>Lưu ý quan trọng:</strong> Sau khi <strong>SỬA</strong> code trong <code>Code.gs</code> (ví dụ đổi mã <code>PIN</code>), bắt buộc chọn <em>&ldquo;Triển khai &rarr; Quản lý bản triển khai &rarr; Sửa &rarr; Phiên bản mới&rdquo;</em> để thay đổi có hiệu lực.' +
          '</div>' +
        '</div>' +
      '</div>';

    container.innerHTML = html;

    var urlInput = document.getElementById('settings-url-input');
    var savePingBtn = document.getElementById('settings-save-ping');
    var clearBtn = document.getElementById('settings-clear-url');

    if (savePingBtn && urlInput) {
      savePingBtn.addEventListener('click', function () {
        saveAndTestUrl(urlInput, container);
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        clearCustomUrl(container);
      });
    }
  }

  async function saveAndTestUrl(urlInput, container) {
    var url = urlInput.value.trim();
    if (!url) {
      KHTN9.ui.shake(urlInput);
      KHTN9.ui.toast('Vui lòng nhập Web App URL (.../exec)', 'error');
      urlInput.focus();
      return;
    }
    if (!/^https?:\/\/.+/i.test(url)) {
      KHTN9.ui.shake(urlInput);
      KHTN9.ui.toast('URL không hợp lệ (phải bắt đầu bằng https://)', 'error');
      urlInput.focus();
      return;
    }

    KHTN9.api.setUrl(url);
    localState.results.loadedForUrl = null;
    localState.settings.testing = true;
    renderSettingsTab(container);
    typesetSafe(container);

    try {
      var res = await KHTN9.api.ping();
      if (res && res.ok) {
        localState.settings.lastPing = {
          ok: true,
          msg: res.msg || 'KHTN9 API hoạt động',
          time: res.time || new Date().toISOString()
        };
        KHTN9.ui.toast('Kết nối Google Sheet thành công!', 'success');
      } else {
        localState.settings.lastPing = {
          ok: false,
          msg: (res && res.error) || 'Máy chủ không trả về trạng thái ok',
          time: new Date().toISOString()
        };
        KHTN9.ui.toast('Không kết nối được tới Google Sheet', 'error');
      }
    } catch (err) {
      localState.settings.lastPing = {
        ok: false,
        msg: 'Không thể gọi API. Hãy kiểm tra URL .../exec và quyền truy cập "Bất kỳ ai".',
        time: new Date().toISOString()
      };
      KHTN9.ui.toast('Lỗi kết nối tới Web App URL', 'error');
    } finally {
      localState.settings.testing = false;
      KHTN9.ui.renderHeader();
      renderSettingsTab(container);
      typesetSafe(container);
    }
  }

  function clearCustomUrl(container) {
    KHTN9.api.setUrl('');
    localState.settings.lastPing = null;
    localState.results.loadedForUrl = null;
    localState.results.rows = [];
    localState.results.error = '';
    KHTN9.ui.toast('Đã xóa URL tùy chỉnh', 'info');
    KHTN9.ui.renderHeader();
    renderSettingsTab(container);
    typesetSafe(container);
  }

  /* -------------------------------------------------------------------------
     Đồng bộ màu biểu đồ khi đổi Dark Mode
  ------------------------------------------------------------------------- */
  window.addEventListener('khtn9:themechange', function () {
    if (window.KHTN9 && KHTN9.state && KHTN9.state.role === 'teacher' && KHTN9.state.teacherTab === 'results' && localState.scoreChart) {
      var rows = getNormalizedResults().filter(function (r) { return Number(r.autoTotal) > 0; });
      if (rows.length > 0) {
        renderScoreChart(rows);
      }
    }
  });

  /* -------------------------------------------------------------------------
     Xuất giao diện công khai vào window.KHTN9.teacher
  ------------------------------------------------------------------------- */
  window.KHTN9 = window.KHTN9 || {};
  window.KHTN9.teacher = {
    render: render,
    openLoginModal: openLoginModal,
    logout: logout
  };
})();
