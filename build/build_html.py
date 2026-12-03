# -*- coding: utf-8 -*-
"""Gộp template, CSS, dữ liệu JSON và các module JS thành file app-on-tap-khtn9/index.html."""
import json
import os
import re
import sys

BUILD_DIR = os.path.dirname(os.path.abspath(__file__))
APP_DIR = os.path.abspath(os.path.join(BUILD_DIR, '..'))
SRC_DIR = os.path.join(APP_DIR, 'src')
JS_DIR = os.path.join(SRC_DIR, 'js')

INPUT_FILES = {
    'template': os.path.join(SRC_DIR, 'template.html'),
    'styles': os.path.join(SRC_DIR, 'styles.css'),
    'data': os.path.join(BUILD_DIR, 'data.json'),
    'core': os.path.join(JS_DIR, 'core.js'),
    'student': os.path.join(JS_DIR, 'student.js'),
    'teacher': os.path.join(JS_DIR, 'teacher.js'),
}
OUT_HTML = os.path.join(APP_DIR, 'index.html')

CONFIG_BLOCK = (
    'const KHTN9_CONFIG = {\n'
    '  API_URL: "https://script.google.com/macros/s/AKfycbzMDlu33DIo6Jc51puWbzgNvd-GEwBGpz8R64PgB90Gq2yWtCY3ab5yjEebss8cU84PgA/exec", // <-- Dán URL ứng dụng web Google Apps Script (.../exec) vào đây\n'
    '  DEFAULT_LOCAL_PIN: "giaovien2026"\n'
    '};'
)


def read_text(path):
    """Đọc file UTF-8 với thông báo lỗi rõ ràng nếu thiếu file."""
    with open(path, 'r', encoding='utf-8') as f:
        return f.read()


def build():
    """Đọc nguồn từ src/ và build/data.json, thay thế 6 placeholder và xuất index.html."""
    missing = [p for p in INPUT_FILES.values() if not os.path.isfile(p)]
    if missing:
        raise FileNotFoundError(
            'Thiếu file nguồn cần thiết để build:\n- ' + '\n- '.join(missing)
        )

    template = read_text(INPUT_FILES['template'])
    styles_css = read_text(INPUT_FILES['styles']).strip()
    core_js = read_text(INPUT_FILES['core']).strip()
    student_js = read_text(INPUT_FILES['student']).strip()
    teacher_js = read_text(INPUT_FILES['teacher']).strip()

    with open(INPUT_FILES['data'], 'r', encoding='utf-8') as f:
        data_obj = json.load(f)

    raw_json = json.dumps(data_obj, ensure_ascii=False, separators=(',', ':'))
    safe_json = re.sub(r'</script', r'<\/script', raw_json, flags=re.IGNORECASE)

    replacements = {
        '/*__KHTN9_CSS__*/': styles_css,
        '/*__KHTN9_CONFIG__*/': CONFIG_BLOCK,
        '/*__KHTN9_DATA__*/': f'const KHTN9_DEFAULT_DATA = {safe_json};',
        '/*__KHTN9_CORE_JS__*/': core_js,
        '/*__KHTN9_STUDENT_JS__*/': student_js,
        '/*__KHTN9_TEACHER_JS__*/': teacher_js,
    }

    missing_tokens = [tok for tok in replacements if tok not in template]
    if missing_tokens:
        raise ValueError(
            'template.html thiếu placeholder: ' + ', '.join(missing_tokens)
        )

    pattern = re.compile('|'.join(re.escape(tok) for tok in replacements))
    html = pattern.sub(lambda m: replacements[m.group(0)], template)

    with open(OUT_HTML, 'w', encoding='utf-8', newline='\n') as f:
        f.write(html)

    q_count = len(data_obj.get('questions', []))
    size_kb = os.path.getsize(OUT_HTML) / 1024.0
    print(f'Build thành công: {OUT_HTML} ({size_kb:.1f} KB, {q_count} câu hỏi)')


if __name__ == '__main__':
    try:
        build()
    except Exception as exc:
        print(f'Lỗi build: {exc}', file=sys.stderr)
        sys.exit(1)
