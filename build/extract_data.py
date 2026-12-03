# -*- coding: utf-8 -*-
"""Trích đề cương + đáp án (Word) -> data.json (HTML + LaTeX cho MathJax)."""
import re, json, base64, os, sys
import pypandoc
ROOT = os.path.dirname(os.path.abspath(__file__))
SCR = os.path.join(ROOT, '..', '..', 'scratch')
dc = open(os.path.join(SCR, 'dc.md'), encoding='utf-8').read().replace('\r\n', '\n')
da = open(os.path.join(SCR, 'da.md'), encoding='utf-8').read().replace('\r\n', '\n')

def img_uri(name):
    p = os.path.join(SCR, 'dcmedia', 'media', name)
    return 'data:image/png;base64,' + base64.b64encode(open(p, 'rb').read()).decode()

def md2html(md, inline=False):
    md = md.strip()
    if not md: return ''
    h = pypandoc.convert_text(md, 'html', format='markdown-citations', extra_args=['--mathjax', '--wrap=none'])
    h = h.strip()
    if inline:
        m = re.fullmatch(r'<p>(.*)</p>', h, flags=re.S)
        if m and '<p>' not in m.group(1): h = m.group(1)
    return h

PART_MAP = {'VẬT LÍ': 'Vật lí', 'HÓA HỌC': 'Hóa học', 'SINH HỌC': 'Sinh học'}

# ---------- ĐỀ ----------
qs = {}
part = chapter = None
cur = None
for line in dc.split('\n'):
    m = re.match(r'^\*\*PHẦN [IVX]+\. PHÂN MÔN (.+?)\*\*$', line)
    if m: part = PART_MAP[m.group(1).strip()]; chapter = None; cur = None; continue
    m = re.match(r'^\*\*\*([^*]+)\*\*\*$', line)
    if m: chapter = m.group(1).strip(); cur = None; continue
    if line.startswith('**\\-\\--') or 'HẾT' in line and line.startswith('**'): cur = None; continue
    m = re.match(r'^\*\*Câu (\d+)\.\*\* ?(.*)$', line)
    if m:
        n = int(m.group(1)); cur = qs[n] = {'n': n, 'part': part, 'chapter': chapter, 'lines': [m.group(2)]}; continue
    if cur is not None: cur['lines'].append(line)

out = []
for n in sorted(qs):
    q = qs[n]; lines = q['lines']
    opts = []; keep = []
    for l in lines:
        mo = re.match(r'^\s{2}([A-D]\. .*)$', l)
        if mo:
            cells = re.split(r'\s{2,}(?=[A-D]\. )', mo.group(1).strip())
            for c in cells: opts.append(c.strip())
        elif re.match(r'^\s+-{5,}[ -]*$', l): pass
        else: keep.append(l)
    stem = '\n'.join(keep)
    imgs = {}
    def rep(m):
        name = os.path.basename(m.group(1).replace('\\', '/'))
        k = 'IMGTOKEN%dEND' % (len(imgs) + 1); imgs[k] = name; return k
    stem = re.sub(r'!\[\]\(([^)]+)\)(\{[^}]*\})?', rep, stem)
    stem = stem.replace('\\"', '"')
    sh = md2html(stem)
    for k, name in imgs.items():
        sh = sh.replace(k, '<img class="qimg" alt="Hình minh họa" src="%s">' % img_uri(name))
    optsh = []
    for o in opts:
        o = re.sub(r'^[A-D]\. ', '', o)
        optsh.append(md2html(o, inline=True))
    if opts: assert len(opts) == 4, (n, opts)
    out.append({'n': n, 'part': q['part'], 'chapter': q['chapter'], 'stem': sh, 'opts': optsh})

# ---------- ĐÁP ÁN ----------
hdr = re.compile(r'^\*\*Câu (\d+)\.\*\* \\\[(.*?) \\\| Dạng: (.*?) \\\| Mức độ: (M\d)\\\] → \*\*Đáp án:\*\* (.*)$')
ans = {}; cur = None
for line in da.split('\n'):
    m = hdr.match(line)
    if m:
        n = int(m.group(1))
        cur = ans[n] = {'lesson': m.group(2), 'dang': m.group(3), 'lv': m.group(4), 'key': m.group(5).strip(), 'sol': []}; continue
    if re.match(r'^\*\*[A-C]\. PHÂN MÔN', line) or line.startswith('**\\-\\--'): cur = None; continue
    if cur is not None and line.startswith('>'):
        t = re.sub(r'^>\s?', '', line)
        t = re.sub(r'^\\([-+]) ', r'\1 ', t)
        t = t.replace('\\*', '*')
        cur['sol'].append(t)

TYPE = {'Nhiều lựa chọn': 'mcq', 'Đúng/Sai': 'tf', 'Trả lời ngắn': 'short', 'Tự luận': 'essay'}
LV = {'M1': 'Biết', 'M2': 'Hiểu', 'M3': 'Vận dụng'}
for q in out:
    a = ans[q['n']]
    q['type'] = TYPE[a['dang']]
    q['lesson'] = re.sub(r'\\', '', a['lesson'])
    q['level'] = LV[a['lv']]
    key = a['key']
    if q['type'] == 'mcq':
        q['key'] = re.match(r'[A-D]', key).group(0); assert len(q['opts']) == 4
    elif q['type'] == 'tf':
        q['key'] = 'Đúng' if key.startswith('Đúng') else 'Sai'
    elif q['type'] == 'short':
        num = re.search(r'\d+(?:,\d+)?', key).group(0)
        q['key'] = num
    else:
        q['key'] = ''
    q['ans'] = md2html(key, inline=True)
    q['sol'] = md2html('\n'.join(a['sol']))
    if q['type'] == 'essay' and not q['sol']: q['sol'] = q['ans']

meta = {
    'title': 'ĐỀ CƯƠNG ÔN TẬP CUỐI HỌC KÌ I',
    'subtitle': 'Khoa học tự nhiên 9 · Năm học 2026 – 2027',
    'scope': 'Vật lí (Bài 2 – Bài 10, Bài 16); Hóa học (Bài 1, Bài 22 – Bài 31, Bài 32 tiết 1); Sinh học (Bài 36 – Bài 41, Bài 42 tiết 1).',
    'school': 'Trường Lâm Viên',
}
json.dump({'meta': meta, 'questions': out}, open(os.path.join(ROOT, 'data.json'), 'w', encoding='utf-8'), ensure_ascii=False)
from collections import Counter
print(len(out), Counter(q['type'] for q in out), Counter(q['part'] for q in out))
print([q['n'] for q in out if q['type'] != 'essay' and not q['key']])
