#!/usr/bin/env python3
"""Build the three Pileup queue sketches from data/dev/raw.json.

Every count, client, site, order and time on the pages is computed here from
the dev set. The only hand-written text is the headline wording per pile, the
demo states, and the update draft.

Run: python3 design/sketches/build.py
"""
import hashlib
import html
import json
import pathlib
import re
from collections import Counter
from datetime import datetime, timedelta

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RAW = json.loads((ROOT / "data" / "dev" / "raw.json").read_text())

E = html.escape

# ---------------------------------------------------------------- data model

TICKETS = sorted(RAW["tickets"], key=lambda t: t["created"])
for t in TICKETS:
    t["at"] = datetime.fromisoformat(t["created"])
    t["group"] = RAW["labels"][t["id"]]["group"]

NOW = TICKETS[-1]["at"]                      # "now" is the last ticket's time
WIN = timedelta(hours=72)
WIN_START = NOW - WIN

FR = re.compile(r"[çèêàù]|\b(le|les|est|pas|je|une|des|du|sur|nous|ça|il|on|mon|ma|svp|toujours|encore|même|avec|pour|mais|rien)\b|\b[jcl]'", re.I)
ES = re.compile(r"[ñ¿¡]|\b(el|con|sigue|ayer|está|una|lo|los|del|sin|caja|pero|hoy|aquí|tienda)\b", re.I)
EN = re.compile(r"\b(the|is|and|to|it|my|of|we|on|no|can|still|our|this|again|from|but|got|has)\b", re.I)


def lang(t):
    s = t["summary"] + " " + t["description"]
    score = {"FR": len(FR.findall(s)), "EN": len(EN.findall(s)), "ES": len(ES.findall(s))}
    return max(score, key=score.get)


ORDER_RE = re.compile(r"\b[A-Z]{2}-P?\d{4}\b")
for t in TICKETS:
    t["lang"] = lang(t)
    t["orders"] = set(ORDER_RE.findall(t["summary"] + " " + t["description"]))

# Plain headline per pile, shortened from groups.json `cause` into desk words.
HEADLINE = {
    "G-gls-de-labels": "GLS Germany labels failing",
    "G-shopify-orders": "Shopify orders not reaching WMS",
    "G-gls-it-events": "GLS Italy tracking stuck",
    "G-colissimo-us-ddp": "Colissimo US DDP needs EORI",
    "G-dpd-parcel-count": "DPD rejects over ten parcels",
    "G-brumel-print": "Quai Brumel print server full",
    "G-dispatch-mail": "Dispatch emails not sent",
    "G-shopify-stock": "Shopify stock not updating",
    "G-prestashop-payment": "Paid PrestaShop orders on hold",
}
# Short "why" signature: carrier or system, error, scope (from the cause).
SIGNATURE = {
    "G-gls-de-labels": "GLS · HTTP 503 · Germany",
    "G-shopify-orders": "Shopify · order import stalled",
    "G-gls-it-events": "GLS · Italy scans not imported",
    "G-colissimo-us-ddp": "Colissimo · US DDP · sender EORI",
    "G-dpd-parcel-count": "DPD · label limit per consignment",
    "G-brumel-print": "Print server · disk full · one site",
    "G-dispatch-mail": "Email worker stopped · all carriers",
    "G-shopify-stock": "Shopify · stock job failed",
    "G-prestashop-payment": "PrestaShop · paid read as unpaid",
}
# Demo states. Lifecycle: forming -> incident -> update -> verifying -> cleared.
STATE = {
    "G-prestashop-payment": "forming",
    "G-shopify-stock": "incident",
    "G-dispatch-mail": "update",
    "G-gls-de-labels": "verifying",
    "G-brumel-print": "cleared",
    "G-gls-it-events": "cleared",
    "G-colissimo-us-ddp": "cleared",
    "G-dpd-parcel-count": "cleared",
    "G-shopify-orders": "cleared",
}
LIFECYCLE = ["forming", "incident", "update", "verifying", "cleared"]
STATE_NAME = {"forming": "Forming", "incident": "Incident", "update": "Update sent",
              "verifying": "Verifying", "cleared": "Cleared"}
STATE_TONE = {"forming": "warning", "incident": "danger", "update": "danger",
              "verifying": "danger", "cleared": "success"}
STATE_HINT = {"forming": "Proposed, not folded", "incident": "Folded, nobody told yet",
              "update": "Requesters told", "verifying": "Orders checked one by one",
              "cleared": "Every order moving"}
SELECTED = "G-gls-de-labels"
FEATURED_CLEARED = "G-brumel-print"       # the one cleared pile shown in full

piles = {}
for gid in RAW["groups"]:
    members = [t for t in TICKETS if t["group"] == gid]
    p = {
        "id": gid,
        "headline": HEADLINE[gid],
        "sig": SIGNATURE[gid],
        "state": STATE[gid],
        "members": members,
        "n": len(members),
        "clients": sorted({t["requester"]["org"] for t in members}),
        "sites": sorted({t["site"] for t in members}),
        "first": members[0]["at"],
        "last": members[-1]["at"],
        "orders": sorted(set().union(*[t["orders"] for t in members])),
        "langs": Counter(t["lang"] for t in members),
    }
    first_day = p["first"].date()
    for t in members:
        if p["state"] == "cleared":
            t["verified"] = True
        elif p["state"] == "verifying":
            # Demo rule: the first day's orders got labels first and are verified.
            t["verified"] = t["at"].date() == first_day
        else:
            t["verified"] = False
    p["verified"] = sum(t["verified"] for t in members)
    p["waiting"] = p["n"] - p["verified"]
    piles[gid] = p

ONE_OFFS = [t for t in TICKETS if t["group"] is None]
ONE_OFFS_72 = [t for t in ONE_OFFS if t["at"] > WIN_START]
TICKETS_72 = [t for t in TICKETS if t["at"] > WIN_START]


def by_state(state):
    return sorted([p for p in piles.values() if p["state"] == state], key=lambda p: -p["n"])


ACTIVE = [p for s in LIFECYCLE[:-1] for p in by_state(s)] + [piles[FEATURED_CLEARED]]
EARLIER = sorted([p for p in by_state("cleared") if p["id"] != FEATURED_CLEARED],
                 key=lambda p: p["first"])
SEL = piles[SELECTED]

# Why the selected pile holds together, counted from its own requests.
GERMANY = re.compile(r"Allemagne|Germany|German|\bDE\b|Alemania|Essen|Kiel|Leipzig|Bremen|Hambourg|Hamburg|Düsseldorf|Ulm|Berlin|Bonn|Cologne|Köln|München|Munich|Frankfurt|Stuttgart|Dortmund|Hannover", re.I)
NO_LABEL = re.compile(r"étiquette|label|pegatina|etiqueta|papier|\bbon\b|pdf|tracking|503|unavailable|bloqu|blocked|stuck|won't ship|pas parti|attend|waiting|reste", re.I)


def text_of(t):
    return t["summary"] + " " + t["description"]


SEL_GLS = sum(bool(re.search(r"\bGLS\b", text_of(t))) for t in SEL["members"])
SEL_DE = sum(bool(GERMANY.search(text_of(t))) for t in SEL["members"])
SEL_STUCK = sum(bool(NO_LABEL.search(text_of(t))) for t in SEL["members"])
QUOTE_503 = next(t for t in SEL["members"] if "503" in t["description"])
QUOTE_SVC = next(t for t in SEL["members"] if "temporarily unavailable" in t["description"])
SEL_SPAN = SEL["last"] - SEL["first"]


def quote_of(t, needle_re):
    m = re.search(needle_re, t["description"])
    return m.group(0)


Q503 = quote_of(QUOTE_503, r"« ?503 Service Unavailable ?»").replace(" ", "\u00a0")
QSVC = quote_of(QUOTE_SVC, r"'Service temporarily unavailable'")

DRAFT_FR = ("Bonjour, les étiquettes GLS pour l'Allemagne sortent de nouveau. "
            "Nous vérifions maintenant chaque commande signalée, une par une. "
            "Votre demande reste ouverte jusqu'à ce que votre colis ait quitté l'entrepôt. "
            "Si une commande est encore bloquée chez vous, répondez à ce message avec sa référence.")
DRAFT_EN = ("Hello, GLS labels for Germany are printing again. "
            "We are now checking each reported order, one by one. "
            "Your request stays open until your parcel has left the warehouse. "
            "If an order is still stuck on your side, reply to this message with its reference.")
assert len(DRAFT_FR.split()) < 60 and len(DRAFT_EN.split()) < 60

# ---------------------------------------------------------------- formatting


def day(d):
    return f"{d:%a} {d.day} {d:%b}"


def dtm(d):
    return f"{day(d)} {d:%H:%M}"


def span_text(p):
    h = (p["last"] - p["first"]).total_seconds() / 3600
    if p["n"] == 1:
        return "1 request"
    if h < 36:
        return f"{p['n']} requests in {max(1, round(h))} h"
    return f"{p['n']} requests over {round(h / 24)} days"


def range_text(p):
    a, b = p["first"], p["last"]
    if a.date() == b.date():
        return f"{day(a)}, {a:%H:%M} to {b:%H:%M}"
    return f"{dtm(a)} to {dtm(b)}"


def short_range(p):
    a, b = p["first"], p["last"]
    if a.month == b.month:
        return f"{a:%a} {a.day} to {b:%a} {b.day} {b:%b}"
    return f"{day(a)} to {day(b)}"


def plural(n, word, many=None):
    return f"{n} {word if n == 1 else (many or word + 's')}"


def lang_text(p):
    return ", ".join(f"{k} {v}" for k, v in sorted(p["langs"].items(), key=lambda kv: -kv[1]))


def jitter(key, lo, hi):
    h = int(hashlib.sha1(key.encode()).hexdigest()[:8], 16)
    return lo + (h % 1000) / 999 * (hi - lo)


# ---------------------------------------------------------------- svg pieces

FILL = {"open": "#C9372C", "verified": "#4C6B1F", "forming": "#FFF5DB", "neutral": "#8C8F97"}
STROKE = {"forming": "#9E4C00"}
FAN = {"open": "#C9372C", "verified": "#4C6B1F", "forming": "#9E4C00", "neutral": "#8C8F97"}


def sliver_kind(p, t):
    if p["state"] == "forming":
        return "forming"
    return "verified" if t["verified"] else "open"


def ordered_members(p):
    """Top of the stack first: waiting requests newest first, then verified ones."""
    waiting = [t for t in reversed(p["members"]) if not t["verified"]]
    done = [t for t in reversed(p["members"]) if t["verified"]]
    return waiting + done


def sliver(x, y, w, h, kind, opacity=1):
    stroke = f' stroke="{STROKE[kind]}" stroke-width="1"' if kind in STROKE else ""
    if kind in STROKE:
        x, y, w, h = x + 0.5, y + 0.5, w - 1, h - 1
    op = f' opacity="{opacity}"' if opacity != 1 else ""
    return (f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="1.5" '
            f'fill="{FILL[kind]}"{stroke}{op}/>')


def stack_svg(p, width, sh=5, gap=2, jit=4, height=None, opacity=1, label=""):
    """A physical stack: one sliver per request, newest on top, bottom-aligned."""
    items = ordered_members(p)
    total = len(items) * (sh + gap) - gap
    H = height or total
    out = []
    for i, t in enumerate(items):
        y = H - total + i * (sh + gap)
        dx = jitter(t["id"], -jit, jit)
        dw = jitter(t["id"] + "w", -jit * 2, 0)
        out.append(sliver(jit + dx, y, width - 2 * jit + dw, sh, sliver_kind(p, t), opacity))
    aria = E(label or f"{p['n']} requests")
    return (f'<svg class="stack" width="{width}" height="{H}" viewBox="0 0 {width} {H}" '
            f'role="img" aria-label="{aria}">{"".join(out)}</svg>')


def fan_block(p, cap, row_h, stack_w, fan_w, sh, gap, row_html):
    """Stack on the left, curves fanning out to one row per request on the right."""
    items = ordered_members(p)
    n = len(items)
    shown = items if n <= cap else items[: cap - 1]
    rest = items[len(shown):]
    rows = len(shown) + (1 if rest else 0)
    H = rows * row_h
    total = n * (sh + gap) - gap
    top = max(0, (H - total) / 2)
    jit = 4
    svg = []
    for i, t in enumerate(items):
        y = top + i * (sh + gap)
        kind = sliver_kind(p, t)
        j = i if i < len(shown) else rows - 1
        ty = j * row_h + row_h / 2
        sy = y + sh / 2
        x0, x1 = stack_w + 2, stack_w + fan_w
        cx = x0 + fan_w * 0.55
        svg.append(f'<path d="M{x0:.1f},{sy:.1f} C{cx:.1f},{sy:.1f} {cx:.1f},{ty:.1f} {x1:.1f},{ty:.1f}" '
                   f'fill="none" stroke="{FAN[kind]}" stroke-opacity=".38" stroke-width="1"/>')
    for i, t in enumerate(items):
        y = top + i * (sh + gap)
        dx = jitter(t["id"], -jit, jit)
        dw = jitter(t["id"] + "w", -jit * 2, 0)
        svg.append(sliver(jit + dx, y, stack_w - 2 * jit + dw, sh, sliver_kind(p, t)))
    W = stack_w + fan_w
    svg_html = (f'<svg class="fan" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img" '
                f'aria-label="{n} requests fanned into their tickets">{"".join(svg)}</svg>')
    body = "".join(row_html(t) for t in shown)
    if rest:
        w = sum(not t["verified"] for t in rest)
        v = len(rest) - w
        parts = []
        if w:
            parts.append(f"{w} waiting")
        if v:
            parts.append(f"{v} verified")
        body += (f'<li class="row more" style="height:{row_h}px"><button class="link">Show '
                 f'{len(rest)} more</button><span class="subtlest">{", ".join(parts)}</span></li>')
    return svg_html, f'<ol class="rows" style="--row:{row_h}px">{body}</ol>'


def row_html_factory(p, row_h):
    def row(t):
        state = ('<span class="loz success">Verified</span>' if t["verified"]
                 else ('<span class="loz warning">Proposed</span>' if p["state"] == "forming"
                       else '<span class="state">Waiting</span>'))
        return (f'<li class="row" style="height:{row_h}px">'
                f'<span class="tid">{t["id"]}</span>'
                f'<span class="sum" title="{E(t["description"])}">{E(t["summary"])}</span>'
                f'<span class="org">{E(t["requester"]["org"])}</span>'
                f'<span class="lang">{t["lang"]}</span>'
                f'<span class="when">{dtm(t["at"])}</span>'
                f'{state}</li>')
    return row


# ---------------------------------------------------------------- page shell

CSS = """
@font-face{font-family:"Atlassian Sans";font-weight:400;src:local("Atlassian Sans"),local("Inter Regular"),local("Inter-Regular")}
@font-face{font-family:"Atlassian Sans";font-weight:500;src:local("Atlassian Sans Medium"),local("Inter Medium"),local("Inter-Medium")}
@font-face{font-family:"Atlassian Sans";font-weight:600;src:local("Atlassian Sans Semibold"),local("Inter SemiBold"),local("Inter-SemiBold")}
@font-face{font-family:"Atlassian Sans";font-weight:700;src:local("Atlassian Sans Bold"),local("Inter Bold"),local("Inter-Bold")}
:root{
  --text:#292A2E;--text-subtle:#505258;--text-subtlest:#6B6E76;
  --surface:#FFFFFF;--surface-sunken:#F8F8F8;--border:#0B120E24;
  --brand:#1868DB;
  --danger:#AE2E24;--danger-bg:#FFECEB;--danger-bold:#C9372C;
  --warning:#9E4C00;--warning-bg:#FFF5DB;
  --success:#4C6B1F;--success-bg:#EFFFD6;
  --chart-neutral:#8C8F97;
  --placeholder:#0B120E14;
  --selected-bg:color-mix(in srgb,var(--brand) 8%,var(--surface));
  --shadow-raised:0 1px 1px #1E1F2140,0 0 1px #1E1F214F;
}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:var(--surface)}
body{font:400 14px/20px "Atlassian Sans",ui-sans-serif,-apple-system,"Segoe UI",system-ui,sans-serif;
  color:var(--text);-webkit-font-smoothing:antialiased;
  width:1440px;height:900px;overflow:hidden}
::selection{background:color-mix(in srgb,var(--brand) 22%,transparent)}
ol,ul{list-style:none}
button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}
:focus-visible{outline:2px solid var(--brand);outline-offset:2px}
.app{display:grid;grid-template-columns:240px 1fr;grid-template-rows:48px 1fr;height:900px}
.topbar{grid-column:1/-1;display:flex;align-items:center;gap:12px;padding:0 12px;border-bottom:1px solid var(--border)}
.ph{display:inline-block;background:var(--placeholder);border-radius:3px;height:8px;flex:none}
.ph.sq{width:24px;height:24px;border-radius:4px}
.ph.round{width:24px;height:24px;border-radius:50%}
.search{width:280px;height:32px;border:1px solid var(--border);border-radius:4px;display:flex;align-items:center;padding:0 10px;margin-left:24px}
.topbar .right{margin-left:auto;display:flex;gap:12px}
.nav{border-right:1px solid var(--border);padding:16px 12px;display:flex;flex-direction:column;gap:4px}
.nav .item{display:flex;align-items:center;gap:10px;height:32px;padding:0 8px;border-radius:4px}
.nav .item .ph:first-child{width:16px;height:16px;border-radius:3px}
.nav .item.on{background:var(--selected-bg);color:var(--brand);font-weight:600}
.nav .item.on .ico{width:16px;height:16px;flex:none}
.nav .group{height:20px;margin-top:16px}
main{padding:16px 24px 16px;min-width:0;display:flex;flex-direction:column;height:852px}
.crumbs{display:flex;align-items:center;gap:8px;color:var(--text-subtlest);font-size:12px;line-height:16px}
.crumbs .slash{color:var(--text-subtlest)}
.titlerow{display:flex;align-items:baseline;gap:16px;margin-top:6px}
h1{font-size:20px;line-height:24px;font-weight:600;letter-spacing:-.005em}
.meta{color:var(--text-subtle)}
.keys{margin-left:auto;color:var(--text-subtlest);font-size:12px;display:flex;gap:6px;align-items:center}
kbd{font:inherit;font-size:11px;line-height:16px;min-width:18px;text-align:center;padding:0 4px;border:1px solid var(--border);border-bottom-width:2px;border-radius:3px;color:var(--text-subtle);background:var(--surface)}
.keys .gapx{margin-right:8px}
h2{font-size:16px;line-height:20px;font-weight:600}
h3{font-size:14px;line-height:20px;font-weight:600}
h4{font-size:12px;line-height:16px;font-weight:600;color:var(--text-subtle)}
.subtle{color:var(--text-subtle)}
.subtlest{color:var(--text-subtlest)}
.small{font-size:12px;line-height:16px}
.loz{display:inline-flex;align-items:center;height:20px;padding:0 6px;border-radius:3px;font-size:12px;font-weight:600;line-height:16px;white-space:nowrap}
.loz.danger{background:var(--danger-bg);color:var(--danger)}
.loz.warning{background:var(--warning-bg);color:var(--warning)}
.loz.success{background:var(--success-bg);color:var(--success)}
.loz.neutral{background:var(--surface-sunken);color:var(--text-subtle);box-shadow:inset 0 0 0 1px var(--border)}
.btn{display:inline-flex;align-items:center;height:32px;padding:0 12px;border-radius:4px;font-weight:500;border:1px solid var(--border);background:var(--surface);color:var(--text);white-space:nowrap}
.btn:hover{background:var(--surface-sunken)}
.btn.primary{background:var(--brand);border-color:var(--brand);color:#fff}
.btn.sm{height:28px;padding:0 10px;font-size:13px}
.link{color:var(--brand);font-weight:500}
.link:hover{text-decoration:underline;text-underline-offset:2px}
.seg{display:inline-flex}
.seg button{height:32px;padding:0 12px;font-size:13px;color:var(--text-subtle);border:1px solid var(--border)}
.seg button+button{margin-left:-1px}
.seg button:first-child{border-radius:4px 0 0 4px}
.seg button:last-child{border-radius:0 4px 4px 0}
.seg button[aria-pressed=true]{background:var(--selected-bg);color:var(--brand);font-weight:600}
/* rows of a fanned pile */
.rows{min-width:0}
.row .when{font-variant-numeric:tabular-nums}
.row{display:grid;grid-template-columns:44px minmax(0,1fr) 96px 20px 104px 66px;align-items:center;column-gap:10px;padding:0 8px;border-radius:4px;font-size:13px}
.row:hover{background:var(--surface-sunken)}
.row .tid{color:var(--text-subtlest);font-size:12px}
.row .sum{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.row .org{color:var(--text-subtle);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.row .lang{color:var(--text-subtlest);font-size:11px;font-weight:600}
.row .when{color:var(--text-subtlest);font-size:12px}
.row .loz{justify-self:start}
.row .state{color:var(--text-subtle);font-size:12px;padding-left:6px}
.row.more{display:flex;gap:12px}
.fanwrap{display:flex;align-items:flex-start;min-width:0}
.fan{flex:none;display:block}
.fanwrap .rows{flex:1}
dl.why{display:grid;grid-template-columns:80px 1fr;row-gap:6px;column-gap:12px;font-size:13px;line-height:18px}
dl.why dt{color:var(--text-subtlest)}
dl.why q{quotes:none}
.panel h3{margin-bottom:8px}
.panel section+section{margin-top:20px}
"""


def nav():
    widths = [120, 96, 132, 84, 110]
    items = "".join(f'<div class="item"><span class="ph"></span><span class="ph" style="width:{w}px"></span></div>' for w in widths[:3])
    items += ('<div class="item on"><svg class="ico" viewBox="0 0 16 16" aria-hidden="true">'
              '<rect x="2" y="3" width="12" height="2" rx="1" fill="currentColor"/>'
              '<rect x="3" y="7" width="10" height="2" rx="1" fill="currentColor"/>'
              '<rect x="2" y="11" width="12" height="2" rx="1" fill="currentColor"/></svg>Pileup</div>')
    items += "".join(f'<div class="item"><span class="ph"></span><span class="ph" style="width:{w}px"></span></div>' for w in widths[3:])
    items += '<div class="group"><span class="ph" style="width:64px"></span></div>'
    items += "".join(f'<div class="item"><span class="ph"></span><span class="ph" style="width:{w}px"></span></div>' for w in (104, 72, 120, 90))
    return (f'<nav class="nav" aria-label="Service project">'
            f'<div class="item" style="height:40px;margin-bottom:8px"><span class="ph sq"></span>'
            f'<span class="ph" style="width:110px;height:10px"></span></div>{items}</nav>')


def topbar():
    return ('<header class="topbar"><span class="ph sq"></span><span class="ph" style="width:88px;height:12px"></span>'
            '<div class="search"><span class="ph" style="width:96px"></span></div>'
            '<div class="right"><span class="ph round"></span><span class="ph round"></span><span class="ph round"></span></div></header>')


def page_head():
    return (f'<div class="crumbs"><span class="ph" style="width:64px"></span><span class="slash">/</span>'
            f'<span class="ph" style="width:96px"></span><span class="slash">/</span><span>Queues</span></div>'
            f'<div class="titlerow"><h1>Pileup</h1>'
            f'<p class="meta">{len(TICKETS)} requests read, {day(TICKETS[0]["at"])} to {dtm(NOW)}'
            f' · {len(piles)} piles · {len(ONE_OFFS)} one-offs</p>'
            f'<div class="keys"><kbd>j</kbd><kbd>k</kbd><span class="gapx">move</span>'
            f'<kbd>f</kbd><span class="gapx">fold</span><kbd>x</kbd><span>pull out</span></div></div>')


def page(title, extra_css, body):
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1440">
<title>{E(title)}</title>
<style>{CSS}{extra_css}</style>
</head>
<body>
<div class="app">
{topbar()}
{nav()}
<main>
{page_head()}
{body}
</main>
</div>
</body>
</html>
"""


def state_caption(p):
    s = p["state"]
    if s == "forming":
        return f'<span class="loz warning">Forming</span><span class="subtle">not folded yet</span>'
    if s == "incident":
        return f'<span class="loz danger">Incident</span><span class="subtle">no update sent</span>'
    if s == "update":
        return f'<span class="loz danger">Update sent</span><span class="subtle">in {lang_text(p)}</span>'
    if s == "verifying":
        return (f'<span class="loz success">{p["verified"]} verified</span>'
                f'<span class="loz danger">{p["waiting"]} waiting</span>')
    return f'<span class="loz success">Cleared</span><span class="subtle">all {p["n"]} verified</span>'


def facts(p, with_orders=True):
    parts = [plural(p["n"], "request"), plural(len(p["clients"]), "client"), plural(len(p["sites"]), "site")]
    if with_orders and p["orders"]:
        parts.append(plural(len(p["orders"]), "order") + " named")
    items = [x.replace(" ", "\u00a0") for x in parts]
    return '<p class="facts">' + "\u00a0· ".join(items) + "</p>"


# ---------------------------------------------------------------- A: board

A_CSS = """
.board{flex:1;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;margin-top:20px;min-height:0}
.col{background:var(--surface-sunken);border-radius:6px;padding:12px 8px 8px;display:flex;flex-direction:column;gap:8px;min-width:0}
.colhead{padding:0 4px 4px}
.colhead h2.name{display:flex;align-items:center;gap:8px;font-weight:600;font-size:13px;color:var(--text-subtle)}
.colhead .count{font-size:12px;font-weight:600;color:var(--text-subtlest)}
.colhead .hint{font-size:12px;line-height:16px;color:var(--text-subtlest)}
.card{background:var(--surface);border-radius:6px;box-shadow:var(--shadow-raised);padding:12px;display:flex;flex-direction:column;gap:8px;min-width:0}
.card.sel{box-shadow:0 0 0 2px var(--brand),var(--shadow-raised)}
.card .sig{font-size:12px;line-height:16px;color:var(--text-subtle);margin-top:-6px}
.card .stack{display:block;margin:4px 0 2px}
.card .cap{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12px}
.card .facts{font-size:12px;line-height:16px;color:var(--text-subtle)}
.card .facts+.facts{margin-top:-8px}
.card .when{font-size:12px;line-height:16px;color:var(--text-subtlest)}
.card .actions{display:flex;gap:8px;margin-top:4px}
.earlier{padding:12px 4px 0}
.earlier h4{margin-bottom:6px}
.earlier li{padding:6px 0;border-top:1px solid var(--border);font-size:12px;line-height:16px}
.earlier li .t{color:var(--text);font-size:13px;line-height:18px}
.oneoffs{display:flex;align-items:center;gap:16px;margin-top:12px;padding:10px 12px;border:1px solid var(--border);border-radius:6px;font-size:13px;color:var(--text-subtle)}
.oneoffs svg{flex:none}
.oneoffs .link{margin-left:auto}
"""


def ticks_svg(tickets, width, height, start, end, color="#8C8F97"):
    span = (end - start).total_seconds()
    out = []
    for t in tickets:
        x = (t["at"] - start).total_seconds() / span * (width - 2) + 1
        out.append(f'<rect x="{x:.1f}" y="0" width="1.5" height="{height}" fill="{color}" opacity=".7"/>')
    return (f'<svg width="{width}" height="{height}" viewBox="0 0 {width} {height}" role="img" '
            f'aria-label="{len(tickets)} one-off requests">{"".join(out)}</svg>')


def board_card(p):
    sel = " sel" if p["id"] == SELECTED else ""
    orders_line = (f'<p class="facts">{plural(len(p["orders"]), "order")} named in requests</p>'
                   if p["orders"] else "")
    actions = ""
    if p["state"] == "forming":
        actions = '<div class="actions"><button class="btn primary sm">Fold into incident</button></div>'
    elif p["id"] == SELECTED:
        actions = '<div class="actions"><button class="btn sm">Verify orders</button></div>'
    return (f'<article class="card{sel}" aria-label="{E(p["headline"])}">'
            f'<h3>{E(p["headline"])}</h3><p class="sig">{E(p["sig"])}</p>'
            f'{stack_svg(p, 180, sh=5, gap=2, jit=3)}'
            f'<div class="cap">{state_caption(p)}</div>'
            f'{facts(p, with_orders=False)}{orders_line}<p class="when">{range_text(p)}</p>{actions}</article>')


def build_a():
    cols = []
    for s in LIFECYCLE:
        ps = [p for p in ACTIVE if p["state"] == s]
        total = sum(p["n"] for p in ps)
        head = (f'<div class="colhead"><h2 class="name">{STATE_NAME[s]}'
                f'<span class="count">{plural(len(ps), "pile")} · {plural(total, "request")}</span></h2>'
                f'<div class="hint">{STATE_HINT[s]}</div></div>')
        body = "".join(board_card(p) for p in ps)
        if s == "cleared":
            rows = "".join(f'<li><div class="t">{E(p["headline"])}</div>'
                           f'<div class="subtlest">{p["n"]} requests · {short_range(p)}</div></li>'
                           for p in EARLIER)
            body += f'<div class="earlier"><h4>Cleared earlier</h4><ul>{rows}</ul></div>'
        cols.append(f'<section class="col" aria-label="{STATE_NAME[s]}">{head}{body}</section>')
    oneoffs = (f'<div class="oneoffs">{ticks_svg(ONE_OFFS_72, 220, 14, WIN_START, NOW)}'
               f'<span><strong class="subtle">{len(ONE_OFFS_72)} one-offs</strong> in the last 72 h, '
               f'each with its own cause.</span>'
               f'<button class="link">Show one-offs</button></div>')
    body = f'<div class="board">{"".join(cols)}</div>{oneoffs}'
    return page("Pileup board", A_CSS, body)


# ---------------------------------------------------------------- B: stacks

B_CSS = """
.shelf{margin-top:20px;display:grid;grid-template-columns:repeat(5,minmax(0,1fr)) 1.15fr;gap:12px;position:relative}
.slot{border-radius:6px;padding:12px 12px 10px;display:flex;flex-direction:column;min-width:0;border:2px solid transparent}
.slot.sel{border-color:var(--brand)}
.slot .stage{height:var(--stage);display:flex;align-items:flex-end;justify-content:center;border-bottom:2px solid var(--text-subtlest);padding-bottom:1px}
.slot .n{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:20px;line-height:24px;font-weight:600}
.slot .hl{font-weight:600;font-size:13px;line-height:18px;margin-top:4px}
.slot .sig{font-size:12px;line-height:16px;color:var(--text-subtle)}
.slot.earlier .stage{justify-content:space-around;gap:8px}
.slot.earlier .mini{display:flex;flex-direction:column;align-items:center}
.slot.earlier .hl{font-weight:500;color:var(--text-subtle)}
.minis{display:flex;justify-content:space-around;font-size:12px;color:var(--text-subtlest);margin-top:4px}
.detail{margin-top:16px;flex:1;min-height:0;display:flex;flex-direction:column;border-top:1px solid var(--border);padding-top:14px}
.dhead{display:flex;align-items:center;gap:10px}
.dhead .sig{color:var(--text-subtle)}
.dhead .actions{margin-left:auto;display:flex;gap:8px}
.dbody{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:28px;margin-top:14px;min-height:0}
.panel{font-size:13px;line-height:18px}
"""


def build_b():
    stage = SEL["n"] * 6 - 2  # tallest stack sets the stage height
    slots = []
    for p in ACTIVE:
        sel = " sel" if p["id"] == SELECTED else ""
        tone = STATE_TONE[p["state"]]
        slots.append(
            f'<li class="slot{sel}" style="--stage:{stage}px">'
            f'<div class="stage">{stack_svg(p, 150, sh=4, gap=2, jit=5)}</div>'
            f'<div class="n">{p["n"]}<span class="loz {tone}">{STATE_NAME[p["state"]]}</span></div>'
            f'<div class="hl">{E(p["headline"])}</div><div class="sig">{E(p["sig"])}</div></li>')
    minis = "".join(f'<div class="mini">{stack_svg(p, 34, sh=4, gap=2, jit=2, opacity=.55)}</div>' for p in EARLIER)
    counts = "".join(f"<span>{p['n']}</span>" for p in EARLIER)
    earlier_n = sum(p["n"] for p in EARLIER)
    names = ", ".join(p["headline"].split(" ")[0] for p in EARLIER)
    slots.append(
        f'<li class="slot earlier" style="--stage:{stage}px"><div class="stage">{minis}</div>'
        f'<div class="minis">{counts}</div>'
        f'<div class="n" style="font-size:14px;line-height:20px;margin-top:6px">'
        f'<span class="loz success">Cleared</span><span class="subtle" style="font-weight:500">earlier</span></div>'
        f'<div class="hl">{plural(len(EARLIER), "pile")}, {earlier_n} requests</div>'
        f'<div class="sig">{E(names)}</div></li>')
    shelf = f'<ul class="shelf" aria-label="Piles">{"".join(slots)}</ul>'

    row_h = 28
    svg, rows = fan_block(SEL, 14, row_h, 96, 64, 6, 3, row_html_factory(SEL, row_h))
    panel = (
        f'<aside class="panel">'
        f'<section><h3>Why these belong together</h3><dl class="why">'
        f'<dt>Carrier</dt><dd>GLS, named in {SEL_GLS} of {SEL["n"]}</dd>'
        f'<dt>Destination</dt><dd>Germany or a German city in {SEL_DE} of {SEL["n"]}</dd>'
        f'<dt>Failure</dt><dd>No label after a long wait. {QUOTE_503["id"]} quotes <q>{E(Q503)}</q></dd>'
        f'<dt>Time</dt><dd>{span_text(SEL)}, {range_text(SEL)}</dd></dl></section>'
        f'<section><h3>Blast radius</h3>{facts(SEL)}'
        f'<p class="subtlest" style="margin-top:4px">{E(", ".join(SEL["clients"]))}</p>'
        f'<p class="subtlest">{E(", ".join(SEL["sites"]))}</p></section>'
        f'<section><h3>Updates</h3><p>Update 1 sent to {SEL["n"]} requesters, each in their language: '
        f'{lang_text(SEL)}.</p></section></aside>')
    detail = (
        f'<section class="detail" aria-label="Selected pile">'
        f'<div class="dhead"><h2>{E(SEL["headline"])}</h2><span class="sig">{E(SEL["sig"])}</span>'
        f'<span class="loz danger">Verifying</span><span class="subtle">{SEL["verified"]} of {SEL["n"]} orders verified</span>'
        f'<div class="actions"><button class="btn">Pull a request out</button>'
        f'<button class="btn">Verify orders</button><button class="btn primary">Draft update 2</button></div></div>'
        f'<div class="dbody"><div class="fanwrap">{svg}{rows}</div>{panel}</div></section>')
    return page("Pileup stacks", B_CSS, shelf + detail)


# ---------------------------------------------------------------- C: timeline + stack

C_CSS = """
.strip{margin-top:18px}
.striphead{display:flex;align-items:center;gap:12px;margin-bottom:8px}
.striphead .subtlest{font-size:13px}
.striphead .right{margin-left:auto;display:flex;align-items:center;gap:16px}
.lanes{display:block}
.lanes text{font-family:inherit}
.detail{margin-top:14px;flex:1;min-height:0;display:flex;flex-direction:column;border-top:1px solid var(--border);padding-top:12px}
.dhead{display:flex;align-items:center;gap:10px}
.dhead .sig{color:var(--text-subtle)}
.dhead .actions{margin-left:auto;display:flex;gap:8px}
.dbody{display:grid;grid-template-columns:minmax(0,1fr) 420px;gap:28px;margin-top:12px;min-height:0}
.panel{font-size:13px;line-height:18px}
.panel section+section{margin-top:14px}
.panel h3{margin-bottom:6px}
dl.proof{display:grid;grid-template-columns:96px 1fr;column-gap:12px;row-gap:2px;margin-top:8px;font-size:13px;line-height:20px}
dl.proof dt{color:var(--text-subtlest)}
dl.proof dd{display:flex;flex-wrap:wrap;column-gap:8px}
dl.proof .sep{color:var(--text-subtlest)}
dl.proof q{quotes:none}
.h3row{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.draft{border:1px solid var(--border);border-radius:6px;padding:10px 12px}
.draft p{font-size:13px;line-height:18px}
.draft p+p{margin-top:8px;padding-top:8px;border-top:1px solid var(--border)}
.draft .tag{font-size:11px;font-weight:600;color:var(--text-subtlest);margin-right:6px}
.draft-actions{display:flex;align-items:center;gap:8px;margin-top:10px}
.draft-actions .subtlest{font-size:12px;margin-left:auto}
"""

LANE_FILL = {"forming": "#FFF5DB", "incident": "#C9372C", "update": "#C9372C",
             "verifying": "#C9372C", "cleared": "#4C6B1F"}


def build_strip():
    W = 1152
    gutter = 330
    pw = W - gutter - 8
    k = 2.0                     # px of band thickness per request
    lanes = [p for p in ACTIVE]

    def x(t):
        return gutter + (t - WIN_START).total_seconds() / WIN.total_seconds() * pw

    heights = {p["id"]: max(32, p["n"] * k + 12) for p in lanes}
    axis_h = 22
    oneoff_h = 30
    H = axis_h + sum(heights.values()) + oneoff_h + 4
    out = []
    # day lines and labels
    d0 = (WIN_START + timedelta(days=1)).replace(hour=0, minute=0)
    d = d0
    while d < NOW:
        xx = x(d)
        out.append(f'<line x1="{xx:.1f}" x2="{xx:.1f}" y1="{axis_h - 4}" y2="{H}" stroke="#0B120E24" stroke-width="1"/>')
        out.append(f'<text x="{xx + 6:.1f}" y="13" font-size="12" fill="#6B6E76">{day(d)}</text>')
        for hh in (12,):
            tx = x(d + timedelta(hours=hh))
            if gutter < tx < x(NOW) - 100:
                out.append(f'<text x="{tx:.1f}" y="13" font-size="11" fill="#6B6E76" text-anchor="middle" opacity=".8">{hh:02d}</text>')
        d += timedelta(days=1)
    xn = x(NOW)
    out.append(f'<line x1="{xn:.1f}" x2="{xn:.1f}" y1="{axis_h - 4}" y2="{H}" stroke="#292A2E" stroke-width="1"/>')
    out.append(f'<text x="{xn - 6:.1f}" y="13" font-size="12" font-weight="600" fill="#292A2E" text-anchor="end">Now {NOW:%H:%M}</text>')

    y = axis_h
    for p in lanes:
        h = heights[p["id"]]
        mid = y + h / 2
        sel = p["id"] == SELECTED
        if sel:
            out.append(f'<rect x="1" y="{y + 1:.1f}" width="{W - 2}" height="{h - 2:.1f}" rx="5" fill="none" stroke="#1868DB" stroke-width="2"/>')
        else:
            out.append(f'<line x1="0" x2="{W}" y1="{y + h:.1f}" y2="{y + h:.1f}" stroke="#0B120E24"/>')
        # gutter label
        tone = STATE_TONE[p["state"]]
        out.append(f'<foreignObject x="12" y="{mid - 11:.1f}" width="{gutter - 24}" height="22">'
                   f'<div xmlns="http://www.w3.org/1999/xhtml" class="lanelab">'
                   f'<span class="hl">{E(p["headline"])}</span><span class="c">{p["n"]}</span>'
                   f'<span class="loz {tone}">{STATE_NAME[p["state"]]}</span></div></foreignObject>')
        # band: cumulative count over time, thickness = requests so far
        arr = [t["at"] for t in p["members"]]
        before = sum(a <= WIN_START for a in arr)
        inside = [a for a in arr if a > WIN_START]
        end = NOW if p["state"] != "cleared" else (inside[-1] if inside else WIN_START)
        start = WIN_START if before else inside[0]
        pts_top, c, cx = [], before, x(start)
        pts_top.append((cx, c))
        for a in inside:
            if c == 0:
                c = 1
                pts_top = [(x(a), 1)]
                continue
            xa = x(a)
            pts_top.append((xa, c))
            c += 1
            pts_top.append((xa + 2, c))
        pts_top.append((max(x(end), pts_top[-1][0]), c))
        top = " ".join(f"{px:.1f},{mid - n * k / 2:.1f}" for px, n in pts_top)
        bot = " ".join(f"{px:.1f},{mid + n * k / 2:.1f}" for px, n in reversed(pts_top))
        fill = LANE_FILL[p["state"]]
        stroke = ' stroke="#9E4C00" stroke-width="1"' if p["state"] == "forming" else ""
        out.append(f'<polygon points="{top} {bot}" fill="{fill}"{stroke}/>')
        if p["state"] == "verifying" and p["verified"]:
            # verified share of the band, drawn in success along its lower edge
            vy = mid + c * k / 2 - p["verified"] * k
            out.append(f'<rect x="{x(start):.1f}" y="{vy:.1f}" width="{x(end) - x(start):.1f}" '
                       f'height="{p["verified"] * k:.1f}" fill="#4C6B1F"/>')
        # arrival ticks under the band
        for a in inside:
            out.append(f'<rect x="{x(a) - .5:.1f}" y="{mid + c * k / 2 + 3:.1f}" width="1.5" height="5" fill="{FAN[sliver_kind(p, p["members"][0])] if p["state"] != "cleared" else "#4C6B1F"}"/>')
        if before and not inside:
            band_top = mid - c * k / 2
            red_mid = band_top + p["waiting"] * k / 2
            green_mid = band_top + p["waiting"] * k + p["verified"] * k / 2
            out.append(f'<text x="{x(start) + 10:.1f}" y="{red_mid + 4:.1f}" font-size="12" font-weight="500" fill="#FFFFFF">'
                       f'All {p["n"]} arrived {short_range(p)}. Nothing new in 72 h.</text>')
            out.append(f'<text x="{x(end) - 10:.1f}" y="{red_mid + 4:.1f}" font-size="12" font-weight="600" fill="#FFFFFF" text-anchor="end">'
                       f'{p["waiting"]} waiting</text>')
            out.append(f'<text x="{x(end) - 10:.1f}" y="{green_mid + 4:.1f}" font-size="12" font-weight="600" fill="#FFFFFF" text-anchor="end">'
                       f'{p["verified"]} verified</text>')
        if p["state"] == "cleared":
            out.append(f'<text x="{x(end) + 10:.1f}" y="{mid + 4:.1f}" font-size="12" fill="#4C6B1F">'
                       f'cleared, all {p["n"]} verified</text>')
        y += h
    # one-offs lane: faint ticks
    out.append(f'<foreignObject x="12" y="{y + oneoff_h / 2 - 11:.1f}" width="{gutter - 24}" height="22">'
               f'<div xmlns="http://www.w3.org/1999/xhtml" class="lanelab">'
               f'<span class="hl" style="font-weight:500;color:#505258">One-offs, each its own cause</span>'
               f'<span class="c">{len(ONE_OFFS_72)}</span><span class="loz neutral">One-off</span></div></foreignObject>')
    for t in ONE_OFFS_72:
        out.append(f'<rect x="{x(t["at"]) - .5:.1f}" y="{y + 8}" width="1.5" height="{oneoff_h - 16}" fill="#8C8F97" opacity=".55"/>')
    svg = (f'<svg class="lanes" width="{W}" height="{H:.0f}" viewBox="0 0 {W} {H:.0f}" role="img" '
           f'aria-label="Arrivals in the last 72 hours by pile">{"".join(out)}</svg>')
    return svg


C_LANE_CSS = """
.lanelab{display:flex;align-items:center;gap:8px;height:22px;font-size:13px;line-height:18px}
.lanelab .hl{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:1}
.lanelab .loz{width:84px;justify-content:center}
.lanelab .c{color:var(--text-subtle);font-weight:600;font-variant-numeric:tabular-nums}
"""


def build_c():
    strip = (f'<section class="strip" aria-label="Arrivals">'
             f'<div class="striphead"><h2>Arrivals, last 72 hours</h2>'
             f'<span class="subtlest">{len(TICKETS_72)} requests since {dtm(WIN_START)}. '
             f'Band thickness is requests so far.</span>'
             f'<div class="right"><button class="link">{plural(len(EARLIER), "pile")} cleared earlier</button>'
             f'<div class="seg" role="group" aria-label="Range"><button aria-pressed="true">72 h</button>'
             f'<button aria-pressed="false">7 days</button><button aria-pressed="false">All</button></div></div></div>'
             f'{build_strip()}</section>')
    row_h = 26
    svg, rows = fan_block(SEL, 13, row_h, 84, 64, 5, 2, row_html_factory(SEL, row_h))
    fr_n = SEL["langs"].get("FR", 0)
    en_n = SEL["langs"].get("EN", 0)
    es_n = SEL["langs"].get("ES", 0)
    proof = (
        f'<dl class="proof">'
        f'<dt>Why</dt><dd>GLS named in {SEL_GLS} of {SEL["n"]}<span class="sep">·</span>'
        f'Germany or a German city in {SEL_DE} of {SEL["n"]}<span class="sep">·</span>'
        f'no label after a wait; {QUOTE_503["id"]} quotes <q>{E(Q503)}</q></dd>'
        f'<dt>Blast radius</dt><dd>{facts(SEL)}<span class="subtlest">{E(", ".join(SEL["clients"]))}</span></dd></dl>')
    panel = (
        f'<aside class="panel">'
        f'<section><div class="h3row"><h3>Update 2, draft</h3><span class="subtlest small">Update 1 went to all {SEL["n"]}: {lang_text(SEL)}</span></div><div class="draft">'
        f'<p lang="fr"><span class="tag">FR · {fr_n}</span>{E(DRAFT_FR)}</p>'
        f'<p lang="en"><span class="tag">EN · {en_n}</span>{E(DRAFT_EN)}</p></div>'
        f'<div class="draft-actions"><button class="btn primary">Send to {SEL["n"]} requesters</button>'
        f'<button class="btn">Edit</button><span class="subtlest">ES for {es_n} written on send</span></div>'
        f'</section></aside>')
    detail = (
        f'<section class="detail" aria-label="Selected pile">'
        f'<div class="dhead"><h2>{E(SEL["headline"])}</h2><span class="sig">{E(SEL["sig"])}</span>'
        f'<span class="loz danger">Verifying</span><span class="subtle">{SEL["verified"]} of {SEL["n"]} orders verified · {span_text(SEL)}</span>'
        f'<div class="actions"><button class="btn">Pull a request out</button>'
        f'<button class="btn">Verify orders</button></div></div>{proof}'
        f'<div class="dbody"><div class="fanwrap">{svg}{rows}</div>{panel}</div></section>')
    return page("Pileup timeline", C_CSS + C_LANE_CSS, strip + detail)


if __name__ == "__main__":
    out = {"a-board.html": build_a(), "b-stacks.html": build_b(), "c-timeline.html": build_c()}
    for name, text in out.items():
        (HERE / name).write_text(text)
    print(f"now={NOW:%Y-%m-%d %H:%M} window_start={WIN_START:%Y-%m-%d %H:%M} "
          f"selected={SEL['n']} verified={SEL['verified']} gls={SEL_GLS} de={SEL_DE} stuck={SEL_STUCK} "
          f"orders={len(SEL['orders'])} langs={dict(SEL['langs'])} oneoffs72={len(ONE_OFFS_72)} t72={len(TICKETS_72)}")
    for p in ACTIVE + EARLIER:
        print(f"  {p['state']:<9} {p['n']:>3} {p['headline']}  clients={len(p['clients'])} sites={len(p['sites'])} orders={len(p['orders'])}")
