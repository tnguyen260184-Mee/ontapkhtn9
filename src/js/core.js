(function () {
  'use strict';

  const KHTN9 = (window.KHTN9 = window.KHTN9 || {});

  const KEYS = {
    STUDENT_INFO: 'khtn9_student_info_v1',
    HISTORY: 'khtn9_history_v1',
    WRONG_IDS: 'khtn9_wrong_ids_v1',
    LOCAL_EXAM: 'khtn9_local_exam_v1',
    API_URL: 'khtn9_api_url_v1',
    DARK_MODE: 'khtn9_dark_mode_v1'
  };

  function cloneDefaultExam() {
    const fallback = {
      meta: {
        title: 'ĐỀ CƯƠNG ÔN TẬP KHTN 9',
        subtitle: 'Khoa học tự nhiên 9',
        scope: '',
        school: ''
      },
      questions: []
    };
    if (typeof KHTN9_DEFAULT_DATA === 'undefined' || !KHTN9_DEFAULT_DATA) {
      return fallback;
    }
    try {
      return JSON.parse(JSON.stringify(KHTN9_DEFAULT_DATA));
    } catch (e) {
      return fallback;
    }
  }

  function safeGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function safeSet(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (e) {
      return false;
    }
  }

  function safeRemove(key) {
    try {
      localStorage.removeItem(key);
    } catch (e) {}
  }

  /* =========================================================================
     STATE
  ========================================================================= */
  KHTN9.state = {
    examData: cloneDefaultExam(),
    examSource: 'default', // 'default' | 'local' | 'sheet'
    examUpdatedAt: '',
    sheetReachable: null, // null | true | false
    role: 'student', // 'student' | 'teacher'
    studentTab: 'practice', // 'practice' | 'exam' | 'progress'
    teacherTab: 'bank', // 'bank' | 'results' | 'settings'
    teacherAuthed: false,
    teacherPin: '',
    darkMode: false,
    studentInfo: { name: '', cls: '' },
    history: [],
    wrongIds: []
  };

  /* =========================================================================
     STORAGE
  ========================================================================= */
  KHTN9.storage = {
    KEYS,

    saveStudentInfo() {
      safeSet(KEYS.STUDENT_INFO, JSON.stringify(KHTN9.state.studentInfo || { name: '', cls: '' }));
    },

    saveHistory() {
      const list = Array.isArray(KHTN9.state.history) ? KHTN9.state.history : [];
      safeSet(KEYS.HISTORY, JSON.stringify(list));
    },

    saveWrongIds() {
      const ids = Array.isArray(KHTN9.state.wrongIds) ? KHTN9.state.wrongIds : [];
      safeSet(KEYS.WRONG_IDS, JSON.stringify(ids));
    },

    saveLocalExam(exam) {
      if (!exam || !Array.isArray(exam.questions)) return false;
      const now = new Date().toISOString();
      const payload = { updatedAt: now, exam };
      const ok = safeSet(KEYS.LOCAL_EXAM, JSON.stringify(payload));
      KHTN9.state.examData = exam;
      KHTN9.state.examSource = 'local';
      KHTN9.state.examUpdatedAt = now;
      return ok;
    },

    clearLocalExam() {
      safeRemove(KEYS.LOCAL_EXAM);
    },

    saveDarkMode() {
      safeSet(KEYS.DARK_MODE, KHTN9.state.darkMode ? '1' : '0');
    },

    loadAll() {
      try {
        const rawInfo = safeGet(KEYS.STUDENT_INFO);
        if (rawInfo) {
          const parsed = JSON.parse(rawInfo);
          if (parsed && typeof parsed === 'object') {
            KHTN9.state.studentInfo = {
              name: String(parsed.name || ''),
              cls: String(parsed.cls || '')
            };
          }
        }
      } catch (e) {}

      try {
        const rawHist = safeGet(KEYS.HISTORY);
        if (rawHist) {
          const parsed = JSON.parse(rawHist);
          if (Array.isArray(parsed)) KHTN9.state.history = parsed;
        }
      } catch (e) {}

      try {
        const rawWrong = safeGet(KEYS.WRONG_IDS);
        if (rawWrong) {
          const parsed = JSON.parse(rawWrong);
          if (Array.isArray(parsed)) KHTN9.state.wrongIds = parsed;
        }
      } catch (e) {}

      KHTN9.state.darkMode = safeGet(KEYS.DARK_MODE) === '1';

      let loadedLocal = false;
      try {
        const rawLocal = safeGet(KEYS.LOCAL_EXAM);
        if (rawLocal) {
          const parsed = JSON.parse(rawLocal);
          const examObj = parsed && parsed.exam ? parsed.exam : parsed;
          if (examObj && Array.isArray(examObj.questions) && examObj.questions.length > 0) {
            KHTN9.state.examData = examObj;
            KHTN9.state.examSource = 'local';
            KHTN9.state.examUpdatedAt = (parsed && parsed.updatedAt) || '';
            loadedLocal = true;
          }
        }
      } catch (e) {}

      if (!loadedLocal) {
        KHTN9.state.examData = cloneDefaultExam();
        KHTN9.state.examSource = 'default';
        KHTN9.state.examUpdatedAt = '';
      }
    }
  };

  /* =========================================================================
     GOOGLE APPS SCRIPT API (CORS-SAFE text/plain POST + GET)
  ========================================================================= */
  async function apiGet(action) {
    const url = KHTN9.api.getUrl();
    if (!url) return { ok: false, error: 'Chưa cấu hình URL Google Sheet' };
    try {
      const sep = url.indexOf('?') !== -1 ? '&' : '?';
      const res = await fetch(url + sep + 'action=' + encodeURIComponent(action), {
        method: 'GET',
        redirect: 'follow'
      });
      const text = await res.text();
      const data = JSON.parse(text);
      if (data && data.ok) KHTN9.state.sheetReachable = true;
      return data;
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'Không thể kết nối Google Sheet' };
    }
  }

  async function apiPost(payload) {
    const url = KHTN9.api.getUrl();
    if (!url) return { ok: false, error: 'Chưa cấu hình URL Google Sheet' };
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        redirect: 'follow'
      });
      const text = await res.text();
      const data = JSON.parse(text);
      if (data && data.ok) KHTN9.state.sheetReachable = true;
      return data;
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'Không thể gửi dữ liệu tới Google Sheet' };
    }
  }

  KHTN9.api = {
    getUrl() {
      const override = safeGet(KEYS.API_URL);
      if (override && override.trim()) return override.trim();
      if (typeof KHTN9_CONFIG !== 'undefined' && KHTN9_CONFIG && KHTN9_CONFIG.API_URL) {
        return String(KHTN9_CONFIG.API_URL).trim();
      }
      return '';
    },

    setUrl(url) {
      const cleaned = String(url || '').trim();
      if (cleaned) {
        safeSet(KEYS.API_URL, cleaned);
      } else {
        safeRemove(KEYS.API_URL);
      }
      KHTN9.state.sheetReachable = null;
      if (KHTN9.ui && typeof KHTN9.ui.renderHeader === 'function') {
        KHTN9.ui.renderHeader();
      }
    },

    isConnected() {
      return Boolean(this.getUrl());
    },

    async ping() {
      const res = await apiGet('ping');
      KHTN9.state.sheetReachable = Boolean(res && res.ok);
      if (KHTN9.ui && typeof KHTN9.ui.renderHeader === 'function') {
        KHTN9.ui.renderHeader();
      }
      return res;
    },

    async getExam() {
      return apiGet('getExam');
    },

    async submit(payload) {
      const body = Object.assign({}, payload || {}, { action: 'submit' });
      return apiPost(body);
    },

    async auth(pin) {
      return apiPost({ action: 'auth', pin: String(pin || '') });
    },

    async saveExam(pin, exam) {
      return apiPost({ action: 'saveExam', pin: String(pin || ''), exam });
    },

    async resetExam(pin) {
      return apiPost({ action: 'resetExam', pin: String(pin || '') });
    },

    async results(pin) {
      return apiPost({ action: 'results', pin: String(pin || '') });
    }
  };

  /* =========================================================================
     UTILS
  ========================================================================= */
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function shuffle(arr) {
    const copy = Array.isArray(arr) ? arr.slice() : [];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function normalizeShortAnswer(s) {
    const cleaned = String(s == null ? '' : s)
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/,/g, '.');
    if (!cleaned) return '';

    // Match a numeric value optionally followed by unit text (no digits in unit)
    const numUnitMatch = cleaned.match(/^([+-]?\d+(?:\.\d+)?)\s*([a-zA-Z°%µμΩ/·\u00C0-\u024F\u1E00-\u1EFF]*)$/);
    if (numUnitMatch) {
      const num = parseFloat(numUnitMatch[1]);
      if (!Number.isNaN(num)) {
        return String(num);
      }
    }
    return cleaned.toLowerCase();
  }

  function normalizeTfValue(v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    if (s === 'đúng' || s === 'dung' || s === 'đ' || s === 'true') return 'đúng';
    if (s === 'sai' || s === 's' || s === 'false') return 'sai';
    return s;
  }

  function gradeQuestion(q, val) {
    if (!q || q.type === 'essay') {
      return { graded: false, correct: false };
    }
    if (q.type === 'mcq') {
      const userAns = String(val == null ? '' : val).trim().toUpperCase();
      const keyAns = String(q.key == null ? '' : q.key).trim().toUpperCase();
      return { graded: true, correct: Boolean(userAns && keyAns && userAns === keyAns) };
    }
    if (q.type === 'tf') {
      const userAns = normalizeTfValue(val);
      const keyAns = normalizeTfValue(q.key);
      return { graded: true, correct: Boolean(userAns && keyAns && userAns === keyAns) };
    }
    if (q.type === 'short') {
      const userAns = normalizeShortAnswer(val);
      const keyAns = normalizeShortAnswer(q.key);
      return { graded: true, correct: Boolean(userAns && keyAns && userAns === keyAns) };
    }
    return { graded: false, correct: false };
  }

  function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatDuration(sec) {
    const total = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (n) => (n < 10 ? '0' + n : String(n));
    if (h > 0) return h + ':' + pad(m) + ':' + pad(s);
    return pad(m) + ':' + pad(s);
  }

  function partBadgeClass(part) {
    const p = String(part || '').toLowerCase();
    if (p.includes('lí') || p.includes('lý')) {
      return 'bg-sky-100 text-sky-800 border border-sky-200';
    }
    if (p.includes('hóa') || p.includes('hoá')) {
      return 'bg-orange-100 text-orange-800 border border-orange-200';
    }
    if (p.includes('sinh')) {
      return 'bg-emerald-100 text-emerald-800 border border-emerald-200';
    }
    return 'bg-slate-100 text-slate-700 border border-slate-200';
  }

  function levelBadgeClass(level) {
    const l = String(level || '').toLowerCase();
    if (l.includes('biết')) {
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
    }
    if (l.includes('hiểu')) {
      return 'bg-amber-50 text-amber-800 border border-amber-200';
    }
    if (l.includes('vận dụng')) {
      return 'bg-rose-50 text-rose-700 border border-rose-200';
    }
    return 'bg-slate-100 text-slate-700 border border-slate-200';
  }

  function typeLabel(type) {
    switch (type) {
      case 'mcq': return 'Trắc nghiệm';
      case 'tf': return 'Đúng / Sai';
      case 'short': return 'Trả lời ngắn';
      case 'essay': return 'Tự luận';
      default: return String(type || '');
    }
  }

  KHTN9.utils = {
    escapeHtml,
    shuffle,
    normalizeShortAnswer,
    gradeQuestion,
    formatDate,
    formatDuration,
    partBadgeClass,
    levelBadgeClass,
    typeLabel
  };

  /* =========================================================================
     UI HELPERS & APP SHELL
  ========================================================================= */
  let mathJaxHooked = false;

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try {
        window.lucide.createIcons();
      } catch (e) {}
    }
  }

  function bindQimgLightbox(root) {
    const scope = root || document;
    const imgs = scope.querySelectorAll('img.qimg');
    imgs.forEach((img) => {
      if (img.dataset.zoomBound === '1') return;
      img.dataset.zoomBound = '1';
      if (!img.getAttribute('title')) {
        img.setAttribute('title', 'Nhấn để phóng to hình minh họa');
      }
      img.addEventListener('click', (e) => {
        e.stopPropagation();
        KHTN9.ui.openLightbox(img.src, img.alt || 'Hình minh họa câu hỏi');
      });
    });
  }

  KHTN9.ui = {
    toast(msg, type = 'info') {
      const container = document.getElementById('toast-container');
      if (!container) return;

      const styles = {
        success: 'bg-emerald-50 border-emerald-300 text-emerald-900',
        warning: 'bg-amber-50 border-amber-300 text-amber-900',
        error: 'bg-rose-50 border-rose-300 text-rose-900',
        info: 'bg-teal-50 border-teal-300 text-teal-900'
      };
      const icons = {
        success: 'check-circle-2',
        warning: 'alert-triangle',
        error: 'x-circle',
        info: 'info'
      };

      const el = document.createElement('div');
      el.className = 'toast-anim pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-xs sm:text-sm font-semibold ' + (styles[type] || styles.info);
      el.innerHTML = '<i data-lucide="' + (icons[type] || 'info') + '" class="w-4 h-4 shrink-0 mt-0.5"></i><span>' + escapeHtml(msg) + '</span>';
      container.appendChild(el);
      refreshIcons();

      setTimeout(() => {
        el.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
        el.style.opacity = '0';
        el.style.transform = 'translateX(20px)';
        setTimeout(() => el.remove(), 260);
      }, 3600);
    },

    openModal({ title = '', bodyHtml = '', footerHtml = '', maxWidth = 'max-w-2xl' } = {}) {
      const modal = document.getElementById('app-modal');
      const dialog = document.getElementById('modal-dialog');
      const titleEl = document.getElementById('modal-title');
      const bodyEl = document.getElementById('modal-body');
      const footerEl = document.getElementById('modal-footer');
      if (!modal || !dialog || !titleEl || !bodyEl || !footerEl) return;

      const isTailwindWidth = typeof maxWidth === 'string' && maxWidth.startsWith('max-w-');
      dialog.className = 'bg-white rounded-2xl shadow-2xl w-full ' + (isTailwindWidth ? maxWidth : '') + ' max-h-[86vh] flex flex-col overflow-hidden border border-slate-200';
      dialog.style.maxWidth = isTailwindWidth ? '' : String(maxWidth || '');

      titleEl.innerHTML = title;
      bodyEl.innerHTML = bodyHtml;

      if (footerHtml) {
        footerEl.innerHTML = footerHtml;
        footerEl.classList.remove('hidden');
      } else {
        footerEl.innerHTML = '';
        footerEl.classList.add('hidden');
      }

      modal.classList.remove('hidden');
      KHTN9.ui.typeset(dialog);
    },

    closeModal() {
      const modal = document.getElementById('app-modal');
      if (modal) modal.classList.add('hidden');
    },

    openLightbox(src, caption = 'Hình minh họa câu hỏi') {
      const lb = document.getElementById('app-lightbox');
      const img = document.getElementById('lightbox-img');
      const cap = document.getElementById('lightbox-caption');
      if (!lb || !img) return;
      img.src = src || '';
      if (cap) cap.textContent = caption || 'Hình minh họa câu hỏi';
      lb.classList.remove('hidden');
      refreshIcons();
    },

    closeLightbox() {
      const lb = document.getElementById('app-lightbox');
      if (lb) lb.classList.add('hidden');
    },

    showSubmitOverlay({ status = 'loading', title = '', subtitle = '', summary = '', buttonText = 'Xem chi tiết kết quả', retryText = '', onRetry = null } = {}) {
      const overlay = document.getElementById('submit-overlay');
      const card = document.getElementById('submit-overlay-card');
      if (!overlay || !card) return;

      const baseCardCls = 'bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md sm:max-w-lg p-7 sm:p-9 text-center';
      card.className = baseCardCls;

      if (status === 'loading') {
        overlay.dataset.closable = '0';
        card.innerHTML =
          '<div class="w-20 h-20 mx-auto mb-5 rounded-full bg-teal-50 border border-teal-200 flex items-center justify-center">' +
            '<div class="w-11 h-11 rounded-full border-4 border-teal-200 border-t-teal-600 animate-spin"></div>' +
          '</div>' +
          '<h3 class="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">' +
            escapeHtml(title || 'Đang nộp bài...') +
          '</h3>' +
          '<p class="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">' +
            escapeHtml(subtitle || 'Vui lòng chờ trong giây lát, không đóng trình duyệt.') +
          '</p>';
      } else {
        overlay.dataset.closable = '1';
        const palette = {
          synced: {
            iconWrap: 'bg-emerald-100 text-emerald-600',
            icon: 'check-circle-2',
            titleCls: 'text-emerald-700',
            btnCls: 'bg-emerald-600 hover:bg-emerald-700 text-white'
          },
          local: {
            iconWrap: 'bg-teal-100 text-teal-600',
            icon: 'check-circle-2',
            titleCls: 'text-teal-700',
            btnCls: 'bg-teal-600 hover:bg-teal-700 text-white'
          },
          error: {
            iconWrap: 'bg-amber-100 text-amber-600',
            icon: 'alert-triangle',
            titleCls: 'text-amber-700',
            btnCls: 'bg-amber-600 hover:bg-amber-700 text-white'
          }
        }[status] || {
          iconWrap: 'bg-teal-100 text-teal-600',
          icon: 'check-circle-2',
          titleCls: 'text-teal-700',
          btnCls: 'bg-teal-600 hover:bg-teal-700 text-white'
        };

        void card.offsetWidth;
        card.className = baseCardCls + ' pop-anim';

        const summaryHtml = summary
          ? '<div class="mt-4 px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800">' +
              escapeHtml(summary) +
            '</div>'
          : '';

        const hasRetry = Boolean(retryText && typeof onRetry === 'function');
        const actionsHtml = hasRetry
          ? '<div class="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">' +
              '<button id="submit-overlay-retry" type="button" ' +
                'class="px-6 py-3 rounded-2xl text-base font-extrabold shadow-md transition cursor-pointer bg-orange-500 hover:bg-orange-600 text-white w-full sm:w-auto">' +
                escapeHtml(retryText) +
              '</button>' +
              '<button id="submit-overlay-close" type="button" ' +
                'class="px-6 py-3 rounded-2xl text-base font-bold border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer w-full sm:w-auto">' +
                escapeHtml(buttonText) +
              '</button>' +
            '</div>'
          : '<button type="button" onclick="KHTN9.ui.closeSubmitOverlay()" ' +
              'class="w-full sm:w-auto mt-6 px-7 py-3 rounded-2xl text-base font-extrabold shadow-md transition cursor-pointer ' + palette.btnCls + '">' +
              escapeHtml(buttonText) +
            '</button>';

        card.innerHTML =
          '<div class="w-20 h-20 mx-auto mb-5 rounded-full ' + palette.iconWrap + ' flex items-center justify-center">' +
            '<i data-lucide="' + palette.icon + '" class="w-11 h-11"></i>' +
          '</div>' +
          '<h3 class="text-2xl sm:text-3xl font-black tracking-tight ' + palette.titleCls + '">' +
            escapeHtml(title) +
          '</h3>' +
          (subtitle
            ? '<p class="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">' + escapeHtml(subtitle) + '</p>'
            : '') +
          summaryHtml +
          actionsHtml;

        if (hasRetry) {
          const retryBtn = document.getElementById('submit-overlay-retry');
          const closeBtn = document.getElementById('submit-overlay-close');
          if (retryBtn) retryBtn.addEventListener('click', onRetry);
          if (closeBtn) closeBtn.addEventListener('click', KHTN9.ui.closeSubmitOverlay);
        }
      }

      overlay.classList.remove('hidden');
      refreshIcons();
    },

    closeSubmitOverlay() {
      const overlay = document.getElementById('submit-overlay');
      if (!overlay) return;
      overlay.classList.add('hidden');
      overlay.dataset.closable = '0';
    },

    confetti() {
      const canvas = document.getElementById('confetti-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      canvas.classList.remove('hidden');

      const colors = ['#0d9488', '#10b981', '#f97316', '#f59e0b', '#38bdf8', '#f43f5e'];
      const particles = Array.from({ length: 110 }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * -canvas.height * 0.6,
        w: 6 + Math.random() * 6,
        h: 4 + Math.random() * 5,
        vx: (Math.random() - 0.5) * 4.5,
        vy: 3 + Math.random() * 4.5,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.2,
        color: colors[Math.floor(Math.random() * colors.length)]
      }));

      const start = performance.now();
      const duration = 2600;

      function frame(now) {
        const elapsed = now - start;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const alpha = elapsed > duration - 500 ? Math.max(0, (duration - elapsed) / 500) : 1;
        ctx.globalAlpha = alpha;

        particles.forEach((p) => {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.08;
          p.rot += p.vRot;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        });

        ctx.globalAlpha = 1;
        if (elapsed < duration) {
          requestAnimationFrame(frame);
        } else {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          canvas.classList.add('hidden');
        }
      }
      requestAnimationFrame(frame);
    },

    shake(el) {
      const target = typeof el === 'string' ? document.getElementById(el) : el;
      if (!target) return;
      target.classList.remove('shake-anim');
      void target.offsetWidth;
      target.classList.add('shake-anim');
      setTimeout(() => target.classList.remove('shake-anim'), 480);
    },

    typeset(el) {
      const target = el || document.getElementById('app-main') || document.body;
      refreshIcons();
      bindQimgLightbox(target);

      const mj = window.MathJax;
      if (mj && typeof mj.typesetPromise === 'function') {
        const runTypeset = () => {
          if (typeof mj.typesetClear === 'function') {
            try { mj.typesetClear([target]); } catch (e) {}
          }
          return mj.typesetPromise([target]).catch(() => {});
        };
        if (mj.startup && mj.startup.promise) {
          mj.startup.promise = mj.startup.promise.then(runTypeset);
        } else {
          runTypeset();
        }
      } else if (!mathJaxHooked) {
        const mjScript = document.getElementById('MathJax-script');
        if (mjScript) {
          mathJaxHooked = true;
          mjScript.addEventListener('load', () => {
            const loadedMj = window.MathJax;
            const mainEl = document.getElementById('app-main') || document.body;
            if (loadedMj && loadedMj.startup && loadedMj.startup.promise) {
              loadedMj.startup.promise.then(() => KHTN9.ui.typeset(mainEl));
            } else {
              KHTN9.ui.typeset(mainEl);
            }
          });
        }
      }
    },

    toggleDarkMode() {
      KHTN9.state.darkMode = !KHTN9.state.darkMode;
      document.body.classList.toggle('dark-mode', KHTN9.state.darkMode);
      KHTN9.storage.saveDarkMode();
      KHTN9.ui.renderHeader();
      try {
        window.dispatchEvent(new CustomEvent('khtn9:themechange', { detail: { darkMode: KHTN9.state.darkMode } }));
      } catch (e) {}
    },

    setRole(role) {
      if (role === 'teacher') {
        if (!KHTN9.state.teacherAuthed) {
          if (KHTN9.teacher && typeof KHTN9.teacher.openLoginModal === 'function') {
            KHTN9.teacher.openLoginModal();
          } else {
            KHTN9.ui.toast('Chức năng giáo viên chưa sẵn sàng.', 'warning');
          }
          return;
        }
        KHTN9.state.role = 'teacher';
      } else {
        KHTN9.state.role = 'student';
      }
      KHTN9.ui.renderHeader();
      KHTN9.ui.renderApp();
    },

    setStudentTab(tab) {
      KHTN9.state.role = 'student';
      KHTN9.state.studentTab = tab;
      KHTN9.ui.renderHeader();
      KHTN9.ui.renderApp();
    },

    setTeacherTab(tab) {
      if (!KHTN9.state.teacherAuthed) {
        if (KHTN9.teacher && typeof KHTN9.teacher.openLoginModal === 'function') {
          KHTN9.teacher.openLoginModal();
        }
        return;
      }
      KHTN9.state.role = 'teacher';
      KHTN9.state.teacherTab = tab;
      KHTN9.ui.renderHeader();
      KHTN9.ui.renderApp();
    },

    renderHeader() {
      const header = document.getElementById('app-header');
      if (!header) return;

      const s = KHTN9.state;
      const meta = (s.examData && s.examData.meta) || {};
      const title = meta.title || 'ÔN TẬP KHTN 9';
      const subtitle = meta.subtitle || 'Khoa học tự nhiên 9';
      const connected = KHTN9.api.isConnected();

      let sheetBadge = '';
      if (!connected) {
        sheetBadge = '<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-orange-400/95 text-slate-950 border border-orange-200">' +
          '<span class="w-2 h-2 rounded-full bg-orange-800"></span>Chế độ cục bộ</span>';
      } else if (s.sheetReachable === true) {
        sheetBadge = '<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-400/95 text-slate-950 border border-emerald-200">' +
          '<span class="w-2 h-2 rounded-full bg-emerald-800"></span>Đã kết nối Sheet</span>';
      } else if (s.sheetReachable === false) {
        sheetBadge = '<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-400/95 text-white border border-rose-200">' +
          '<span class="w-2 h-2 rounded-full bg-white"></span>Sheet lỗi kết nối</span>';
      } else {
        sheetBadge = '<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-300/95 text-slate-950 border border-teal-100">' +
          '<span class="w-2 h-2 rounded-full bg-teal-800 animate-pulse"></span>Đang đồng bộ Sheet</span>';
      }

      const studentTabs = [
        { id: 'practice', label: 'Ôn tập tự do', icon: 'book-open' },
        { id: 'exam', label: 'Làm đề', icon: 'file-check-2' },
        { id: 'progress', label: 'Thống kê', icon: 'bar-chart-3' }
      ];

      const teacherTabs = [
        { id: 'bank', label: 'Ngân hàng câu hỏi', icon: 'folder-kanban' },
        { id: 'results', label: 'Kết quả HS', icon: 'users' },
        { id: 'settings', label: 'Kết nối Google Sheet', icon: 'settings' }
      ];

      const tabsHtml = (s.role === 'teacher' ? teacherTabs : studentTabs).map((t) => {
        const active = (s.role === 'teacher' ? s.teacherTab : s.studentTab) === t.id;
        const fn = s.role === 'teacher'
          ? "KHTN9.ui.setTeacherTab('" + t.id + "')"
          : "KHTN9.ui.setStudentTab('" + t.id + "')";
        const cls = active
          ? 'bg-orange-500 text-white shadow-sm'
          : 'text-teal-100 hover:bg-white/15 hover:text-white';
        const badge = (s.role === 'student' && t.id === 'progress' && s.wrongIds.length > 0)
          ? '<span class="px-1.5 py-0.5 text-[10px] rounded-full bg-rose-500 text-white font-extrabold">' + s.wrongIds.length + '</span>'
          : '';
        return '<button type="button" onclick="' + fn + '" class="px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition flex items-center gap-1.5 whitespace-nowrap ' + cls + '">' +
          '<i data-lucide="' + t.icon + '" class="w-4 h-4"></i><span>' + t.label + '</span>' + badge + '</button>';
      }).join('');

      const roleBtnHtml = s.role === 'teacher'
        ? '<button type="button" onclick="KHTN9.ui.setRole(\'student\')" class="px-3 py-2 rounded-xl bg-teal-400 hover:bg-teal-300 text-slate-950 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shadow-sm transition">' +
          '<i data-lucide="graduation-cap" class="w-4 h-4"></i><span>Học sinh</span></button>' +
          '<button type="button" onclick="KHTN9.teacher && KHTN9.teacher.logout && KHTN9.teacher.logout()" class="px-2.5 py-2 rounded-xl bg-rose-500/90 hover:bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1 transition" title="Đăng xuất giáo viên">' +
          '<i data-lucide="log-out" class="w-4 h-4"></i><span class="hidden sm:inline">Thoát GV</span></button>'
        : '<button type="button" onclick="KHTN9.ui.setRole(\'teacher\')" class="px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shadow-sm transition">' +
          '<i data-lucide="shield-check" class="w-4 h-4"></i><span>Giáo viên</span></button>';

      header.innerHTML =
        '<div class="max-w-7xl mx-auto px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">' +
          '<div class="flex items-center gap-3 min-w-0">' +
            '<div class="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-br from-orange-400 to-orange-600 text-white flex items-center justify-center shadow-md shrink-0">' +
              '<i data-lucide="atom" class="w-6 h-6"></i>' +
            '</div>' +
            '<div class="min-w-0">' +
              '<div class="flex items-center gap-2 flex-wrap">' +
                '<h1 class="text-sm sm:text-base font-black tracking-tight text-white truncate max-w-[240px] sm:max-w-md">' + escapeHtml(title) + '</h1>' +
                sheetBadge +
              '</div>' +
              '<p class="text-[11px] sm:text-xs text-teal-100/90 font-medium truncate">' + escapeHtml(subtitle) + (meta.school ? ' · ' + escapeHtml(meta.school) : '') + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="flex items-center gap-2 flex-wrap">' +
            '<nav class="flex items-center bg-[#00332B]/75 p-1 rounded-xl border border-teal-400/25 overflow-x-auto max-w-full">' + tabsHtml + '</nav>' +
            '<button type="button" id="btn-dark-mode" onclick="KHTN9.ui.toggleDarkMode()" ' +
              'class="px-2.5 sm:px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-amber-200 border border-teal-300/30 text-xs font-bold inline-flex items-center gap-1.5 transition" ' +
              'title="Bật/tắt chế độ ban đêm">' +
              '<i data-lucide="' + (s.darkMode ? 'sun' : 'moon') + '" class="w-4 h-4"></i>' +
              '<span class="hidden md:inline">' + (s.darkMode ? 'Ban ngày' : 'Ban đêm') + '</span>' +
            '</button>' +
            roleBtnHtml +
          '</div>' +
        '</div>';

      refreshIcons();
    },

    renderApp() {
      const main = document.getElementById('app-main');
      if (!main) return;

      if (KHTN9.state.role === 'teacher' && KHTN9.state.teacherAuthed) {
        if (KHTN9.teacher && typeof KHTN9.teacher.render === 'function') {
          KHTN9.teacher.render(main);
        } else {
          main.innerHTML = '<div class="p-6 rounded-2xl bg-white border border-slate-200 text-center text-sm text-slate-600">Đang tải giao diện Giáo viên...</div>';
        }
      } else {
        if (KHTN9.student && typeof KHTN9.student.render === 'function') {
          KHTN9.student.render(main);
        } else {
          main.innerHTML = '<div class="p-6 rounded-2xl bg-white border border-slate-200 text-center text-sm text-slate-600">Đang tải giao diện Học sinh...</div>';
        }
      }

      KHTN9.ui.typeset(main);
    }
  };

  /* =========================================================================
     BOOTSTRAP ON DOMCONTENTLOADED
  ========================================================================= */
  document.addEventListener('DOMContentLoaded', async () => {
    KHTN9.storage.loadAll();
    document.body.classList.toggle('dark-mode', Boolean(KHTN9.state.darkMode));

    // Modal & Lightbox global handlers
    const modal = document.getElementById('app-modal');
    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) KHTN9.ui.closeModal();
      });
    }
    const lb = document.getElementById('app-lightbox');
    if (lb) {
      lb.addEventListener('click', (e) => {
        if (e.target === lb) KHTN9.ui.closeLightbox();
      });
    }
    const submitOverlay = document.getElementById('submit-overlay');
    if (submitOverlay) {
      submitOverlay.addEventListener('click', (e) => {
        if (e.target === submitOverlay && submitOverlay.dataset.closable === '1') {
          KHTN9.ui.closeSubmitOverlay();
        }
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const subEl = document.getElementById('submit-overlay');
        if (subEl && !subEl.classList.contains('hidden')) {
          if (subEl.dataset.closable === '1') KHTN9.ui.closeSubmitOverlay();
          return;
        }
        const lbEl = document.getElementById('app-lightbox');
        if (lbEl && !lbEl.classList.contains('hidden')) {
          KHTN9.ui.closeLightbox();
        } else {
          const modalEl = document.getElementById('app-modal');
          if (modalEl && !modalEl.classList.contains('hidden')) {
            KHTN9.ui.closeModal();
          }
        }
      }
    });

    KHTN9.ui.renderHeader();
    KHTN9.ui.renderApp();

    // Auto-sync exam from Google Sheet if API URL is configured
    if (KHTN9.api.isConnected()) {
      const res = await KHTN9.api.getExam();
      if (res && res.ok) {
        KHTN9.state.sheetReachable = true;
        if (res.custom && res.exam && Array.isArray(res.exam.questions) && res.exam.questions.length > 0) {
          KHTN9.state.examData = res.exam;
          KHTN9.state.examSource = 'sheet';
          KHTN9.state.examUpdatedAt = res.updatedAt || '';
          KHTN9.ui.renderHeader();
          KHTN9.ui.renderApp();
          KHTN9.ui.toast('Đã đồng bộ đề thi mới nhất từ Google Sheet.', 'success');
        } else {
          KHTN9.ui.renderHeader();
        }
      } else {
        KHTN9.state.sheetReachable = false;
        KHTN9.ui.renderHeader();
      }
    }
  });
})();
