"""ptracelib: platform trace store on the Coolify host (Platform Supervisor prerequisite A, 2026-11-30, t2617u/t2618u).

Same row format as the Agent Lab tracelib (trace_id/span_id JSONL) plus `src` and `request_id`:
  {at (UTC), trace_id, span_id, parent_span_id, run_id, cid, kind, name, status, detail, data, ws, src, request_id}
Store: ~/transovo-trace/rows/YYYY-MM-DD.jsonl (UTC day). Kill switch: touch ~/transovo-trace/TRACE_OFF.
Every string is secret-scrubbed, signed/storage URLs cut and PII masked before it is written (tracelib rules).
"""
import json, os, re, time

ROOT = os.path.expanduser('~cursor-agent/transovo-trace')
ROWS = os.path.join(ROOT, 'rows')
STATE = os.path.join(ROOT, 'state')
OFF = os.path.join(ROOT, 'TRACE_OFF')
ERRLOG = os.path.join(ROOT, 'collect-errors.log')
WS = 'transovo-platform'
DETAIL_MAX = 1200

_SECRET = [
    (re.compile(r'sk-(?:ant-|proj-)?[A-Za-z0-9_\-]{16,}'), 'sk-***'),
    (re.compile(r'\b(?:ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{16,}'), 'gh-***'),
    (re.compile(r'\bxox[abprs]-[A-Za-z0-9\-]{10,}'), 'xox-***'),
    (re.compile(r'\bAIza[0-9A-Za-z_\-]{20,}'), 'AIza***'),
    (re.compile(r'\bgsk_[A-Za-z0-9]{20,}'), 'gsk_***'),
    (re.compile(r'\bAKIA[0-9A-Z]{16}\b'), 'AKIA***'),
    (re.compile(r'\b(?:shpat|shpca|shppa|shpss)_[A-Fa-f0-9]{16,}'), 'shp***'),
    (re.compile(r'\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,}'), 'stripe-***'),
    (re.compile(r'\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}'), 'jwt-***'),
    (re.compile(r'(?i)(bearer\s+)[A-Za-z0-9._\-]{12,}'), r'\1***'),
    (re.compile(r'(?i)(basic\s+)[A-Za-z0-9+/=]{12,}'), r'\1***'),
    (re.compile(r'(?i)((?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|passwd|xi-api-key|authorization|cookie)["\']?\s*[:=]\s*["\']?)[^\s"\'&,}]{6,}'), r'\1***'),
    (re.compile(r'(?i)(postgres(?:ql)?|redis|mysql|mongodb(?:\+srv)?|amqp)://[^\s"\'@/]+@'), r'\1://***@'),
    (re.compile(r'([?&](?:sig|signature|token|key|code|Expires|AWSAccessKeyId|X-Amz-[A-Za-z\-]+|x-amz-[a-z\-]+|X-Goog-[A-Za-z\-]+)=)[^&\s"\']+'), r'\1***'),
    (re.compile(r'(?i)https?://[^\s"\']*(?:amazonaws\.com|cloudfront\.net|supabase\.co/storage|supabase\.in/storage|r2\.cloudflarestorage\.com|backblazeb2\.com|blob\.core\.windows\.net|storage\.googleapis\.com|b-cdn\.net)[^\s"\']*'), 'https://[storage-url]'),
    (re.compile(r'\b\d{13,19}\b'), '[number]'),
]
_EMAIL = re.compile(r'\b([A-Za-z0-9._%+\-])[A-Za-z0-9._%+\-]*@([A-Za-z0-9.\-]+\.[A-Za-z]{2,})\b')
_PHONE = re.compile(r'(?<![\w/])(?:\+\d{1,3}[\s.\-]?)?\(?\d{3}\)?[\s.\-]\d{3}[\s.\-]\d{4}\b|(?<![\w/])\+\d{10,14}\b')
_ADDR = re.compile(r'\b\d{1,6}\s+(?:[A-Z][A-Za-z0-9.\-]*\s+){1,4}(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Ln|Lane|Dr|Drive|'
                   r'Way|Ct|Court|Pl|Place|Pkwy|Parkway|Ter|Terrace|Cir|Circle|Hwy|Highway)\b\.?(?:,?\s*(?:Apt|Suite|Unit|#)\s*[\w\-]+)?')
_SECRET_KEY = re.compile(r'(?i)pass|secret|token|auth|cookie|key|signature|credential|session')


def scrub(s):
    if s is None:
        return ''
    s = str(s)
    for rx, rep in _SECRET:
        s = rx.sub(rep, s)
    s = _EMAIL.sub(lambda m: m.group(1) + '***@' + m.group(2), s)
    s = _PHONE.sub(lambda m: '***-***-' + re.sub(r'\D', '', m.group(0))[-4:], s)
    return _ADDR.sub('[address]', s)


def clean(x, depth=0):
    if depth > 4:
        return '...'
    if isinstance(x, str):
        return scrub(x)[:DETAIL_MAX]
    if isinstance(x, dict):
        return {str(k)[:60]: ('***' if _SECRET_KEY.search(str(k)) and isinstance(v, str) else clean(v, depth + 1))
                for k, v in list(x.items())[:40]}
    if isinstance(x, (list, tuple)):
        return [clean(v, depth + 1) for v in list(x)[:40]]
    if isinstance(x, (int, float, bool)) or x is None:
        return x
    return scrub(str(x))[:DETAIL_MAX]


def span():
    return os.urandom(6).hex()


def row(src, kind, name, status='info', detail='', at=None, request_id=None, data=None, span_id=None, parent=None):
    r = {'at': at or time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'trace_id': request_id,
         'span_id': span_id or span(), 'parent_span_id': parent, 'run_id': None, 'cid': None, 'kind': kind,
         'name': scrub(name)[:120], 'status': status, 'detail': scrub(detail)[:DETAIL_MAX], 'ws': WS, 'src': src,
         'request_id': request_id}
    if data is not None:
        r['data'] = clean(data)
    return r


def normalize(r, src_default='web'):
    """Re-scrub a row that came from an app's `[trace]` line (never trust the app to have done it)."""
    out = {k: r.get(k) for k in ('at', 'trace_id', 'span_id', 'parent_span_id', 'run_id', 'cid', 'kind', 'name',
                                 'status', 'detail', 'ws', 'src', 'request_id')}
    out['name'] = scrub(out.get('name'))[:120]
    out['detail'] = scrub(out.get('detail'))[:DETAIL_MAX]
    out['ws'] = WS
    out['src'] = out.get('src') or src_default
    out['span_id'] = out.get('span_id') or span()
    if out.get('status') not in ('ok', 'fail', 'warn', 'error', 'info'):
        out['status'] = 'info'
    if r.get('data') is not None:
        out['data'] = clean(r.get('data'))
    return out


def day_file(at):
    return os.path.join(ROWS, (at or '')[:10] + '.jsonl')


def append(rows):
    os.makedirs(ROWS, exist_ok=True)
    by = {}
    for r in rows:
        by.setdefault(day_file(r.get('at') or time.strftime('%Y-%m-%dT', time.gmtime())), []).append(r)
    for p, rs in by.items():
        with open(p, 'a') as f:
            for r in rs:
                f.write(json.dumps(r, ensure_ascii=False, separators=(',', ':')) + '\n')


def files(days=None):
    if not os.path.isdir(ROWS):
        return []
    fs = sorted(os.path.join(ROWS, f) for f in os.listdir(ROWS) if f.endswith('.jsonl'))
    if days:
        cut = time.strftime('%Y-%m-%d', time.gmtime(time.time() - days * 86400))
        fs = [f for f in fs if os.path.basename(f)[:10] >= cut]
    return fs


def read(days=None):
    for p in files(days):
        try:
            with open(p, errors='replace') as f:
                for ln in f:
                    try:
                        yield json.loads(ln)
                    except Exception:
                        pass
        except OSError:
            pass


def fail(where, e):
    try:
        os.makedirs(ROOT, exist_ok=True)
        with open(ERRLOG, 'a') as f:
            f.write(f"{time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())} {where}: {str(e)[:300]}\n")
    except Exception:
        pass
