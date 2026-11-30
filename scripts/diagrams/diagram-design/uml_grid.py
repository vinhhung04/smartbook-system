"""Black and white UML domain / class diagrams: classes placed on a grid, relations routed automatically.

    python scripts/diagrams/diagram-design/uml_grid.py <source.uml> <export sub-folder>

Source:
    == slug | title
    c key col row | Name | attribute; attribute | operation(); operation() | «stereotype»
    r a b | multiplicity a | multiplicity b | verb | kind      kind: (empty) association, dash, dep, comp
    legend dash | text of a legend entry (kind assoc / dash / dep / comp)

The router is a grid A*: orthogonal, never through a class, never on top of another route, as few bends
and crossings as possible. The build stops when a route or a label cannot be placed, or when the figure
would not fit an A4 text area (15.5 cm wide) with readable text.
"""
import heapq
import pathlib
import sys
from xml.sax.saxutils import escape

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from dd import t, tw

ROOT = pathlib.Path(__file__).resolve().parents[3]
G = 8                                   # routing grid
FS, LS = 13, 12                         # class text / relation text
LINE = 17
MARGIN, COLGAP, ROWGAP = 32, 72, 64
MAX_W, MAX_RATIO = 880, 21.0 / 15.5
INK, HEAD = "#000000", "#E8E8E8"


def up(v):
    return int(-(-v // G) * G)


def wrap(text, width, size, bold=False):
    out, cur = [], ""
    for word in text.split(" "):
        cand = (cur + " " + word).strip()
        if cur and tw(cand, size, bold=bold) > width:
            out.append(cur)
            cur = word
        else:
            cur = cand
    return out + [cur]


def parse(text):
    figs = []
    for ln, raw in enumerate(text.splitlines(), 1):
        s = raw.strip()
        if not s or s.startswith("#"):
            continue
        try:
            if s.startswith("== "):
                slug, _, title = s[3:].partition("|")
                figs.append(dict(slug=slug.strip(), title=title.strip(), classes={}, rels=[], legend=[]))
                continue
            head, *parts = [p.strip() for p in s.split("|")]
            f = figs[-1]
            cmd, *args = head.split()
            if cmd == "c":
                key, col, row = args
                name, attrs, ops, stereo = (parts + ["", "", "", ""])[:4]
                assert key not in f["classes"], "duplicate class"
                f["classes"][key] = dict(col=int(col), row=int(row), name=name, stereo=stereo,
                                         attrs=[a.strip() for a in attrs.split(";") if a.strip()],
                                         ops=[o.strip() for o in ops.split(";") if o.strip()])
            elif cmd == "r":
                a, b = args
                ma, mb, verb, kind = (parts + ["", "", "", ""])[:4]
                assert a in f["classes"] and b in f["classes"], "unknown class"
                f["rels"].append(dict(a=a, b=b, ma=ma, mb=mb, verb=verb, kind=kind or "assoc", line=ln))
            elif cmd == "legend":
                f["legend"].append((args[0], parts[0]))
            else:
                raise AssertionError("unknown line")
        except (AssertionError, ValueError, IndexError) as exc:
            raise SystemExit(f"line {ln}: {exc}: {s}")
    return figs


def place(f):
    C = f["classes"]
    for c in C.values():
        body = c["attrs"] + c["ops"]
        widest = max([tw(x, FS) for x in body] + [max(tw(w, FS, bold=True) for w in c["name"].split(" "))]
                     + [tw(c["stereo"], LS)])
        c["w"] = up(max(112, widest + 18))
    cols = sorted({c["col"] for c in C.values()})
    rows = sorted({c["row"] for c in C.values()})
    cw = {k: max(c["w"] for c in C.values() if c["col"] == k) for k in cols}
    for c in C.values():
        c["w"] = cw[c["col"]]
        c["title"] = wrap(c["name"], c["w"] - 12, FS, True)
        c["head"] = up(len(c["title"]) * LINE + (LINE if c["stereo"] else 0) + 10)
        c["h"] = c["head"] + (up(len(c["attrs"]) * LINE + 10) if c["attrs"] else 0) \
            + (up(len(c["ops"]) * LINE + 10) if c["ops"] else 0)
    rh = {k: max(c["h"] for c in C.values() if c["row"] == k) for k in rows}
    gap = f.get("colgap", COLGAP)
    x, xs = MARGIN, {}
    for k in cols:
        xs[k] = x
        x += cw[k] + gap
    f["W"] = up(x - gap + MARGIN)
    y, ys = MARGIN, {}
    for k in rows:
        ys[k] = y
        y += rh[k] + ROWGAP
    f["gridH"] = y - ROWGAP + MARGIN
    f["H"] = f["gridH"] + (28 if f["legend"] else 0)
    seen = set()
    for key, c in C.items():
        assert (c["col"], c["row"]) not in seen, f"{f['slug']}: two classes in one cell ({key})"
        seen.add((c["col"], c["row"]))
        c["x"], c["y"] = xs[c["col"]], ys[c["row"]]


def ports(c, used):
    """(point on the edge, outward direction, preference cost) for every free port of a class."""
    x, y, w, h = c["x"], c["y"], c["w"], c["h"]
    out = []
    for side, d in (("T", (0, -1)), ("B", (0, 1)), ("L", (-1, 0)), ("R", (1, 0))):
        length = w if side in "TB" else h
        for off in range(2 * G, length - 2 * G + 1, G):
            p = (x + off, y if side == "T" else y + h) if side in "TB" else (x if side == "L" else x + w, y + off)
            if any(abs(p[0] - q[0]) + abs(p[1] - q[1]) < 3 * G for q in used):
                continue
            out.append((p, d, abs(off - length / 2) * .35))
    return out


def route(f):
    C = f["classes"]
    nx, ny = f["W"] // G + 1, f["gridH"] // G + 1
    blocked = set()
    for c in C.values():
        for i in range(c["x"] // G - 1, (c["x"] + c["w"]) // G + 2):
            for j in range(c["y"] // G - 1, (c["y"] + c["h"]) // G + 2):
                blocked.add((i, j))
    occ = {}                                # cell -> set of "h" / "v"
    used = []
    failures = []

    def span(r):
        a, b = C[r["a"]], C[r["b"]]
        return abs(a["x"] - b["x"]) + abs(a["y"] - b["y"])

    for r in sorted(f["rels"], key=span):   # short relations take the straight lines first
        starts = ports(C[r["a"]], used)
        goals = {}
        for p, d, cost in ports(C[r["b"]], used):
            cell = ((p[0] + 2 * G * d[0]) // G, (p[1] + 2 * G * d[1]) // G)
            goals.setdefault(cell, []).append((p, (-d[0], -d[1]), cost))
        queue, best, came = [], {}, {}
        goal = ((-1, -1), (0, 0))           # sentinel state, comparable with the real ones in the heap
        for p, d, cost in starts:
            cell = ((p[0] + 2 * G * d[0]) // G, (p[1] + 2 * G * d[1]) // G)
            near = ((p[0] + G * d[0]) // G, (p[1] + G * d[1]) // G)
            axis = "h" if d[0] else "v"
            if axis in occ.get(cell, ()) or axis in occ.get(near, ()):
                continue
            state = (cell, d)
            g = cost + (150 if occ.get(cell) else 0)
            if g < best.get(state, 1e9):
                best[state] = g
                came[state] = ("start", p)
                heapq.heappush(queue, (g, g, state))
        found = None
        while queue:
            _, g, state = heapq.heappop(queue)
            if state == goal:
                found = True
                break
            if g > best[state]:
                continue
            cell, d = state
            for p, into, cost in goals.get(cell, ()):
                total = g + cost + (0 if into == d else 40)
                if into != (-d[0], -d[1]) and total < best.get(goal, 1e9) and not (into != d and occ.get(cell)):
                    best[goal] = total
                    came[goal] = (state, p)
                    heapq.heappush(queue, (total, total, goal))
            for nd in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                if nd == (-d[0], -d[1]):
                    continue
                turn = nd != d
                if turn and occ.get(cell):
                    continue                # never bend on top of another route
                nc = (cell[0] + nd[0], cell[1] + nd[1])
                if not (1 <= nc[0] < nx - 1 and 1 <= nc[1] < ny - 1) or nc in blocked:
                    continue
                axis = "h" if nd[0] else "v"
                here = occ.get(nc, ())
                if axis in here:
                    continue
                side = ((0, 1), (0, -1)) if nd[0] else ((1, 0), (-1, 0))
                hug = any(axis in occ.get((nc[0] + sx, nc[1] + sy), ()) for sx, sy in side)
                step = G + (36 if turn else 0) + (160 if here else 0) + (60 if hug else 0)
                nstate = (nc, nd)
                if g + step < best.get(nstate, 1e9):
                    best[nstate] = g + step
                    came[nstate] = (state, None)
                    h = min(abs(nc[0] - k[0]) + abs(nc[1] - k[1]) for k in goals) * G
                    heapq.heappush(queue, (g + step + h, g + step, nstate))
        if not found:
            failures.append(f"no route {r['a']} - {r['b']}")
            r["pts"] = None
            continue
        state, end = came[goal]
        chain = []
        while True:
            chain.append(state[0])
            prev, p = came[state]
            if prev == "start":
                begin = p
                break
            state = prev
        chain.reverse()
        pts = [begin] + [(i * G, j * G) for i, j in chain] + [end]
        slim = [pts[0]]
        for k in range(1, len(pts) - 1):
            (x0, y0), (x1, y1), (x2, y2) = slim[-1], pts[k], pts[k + 1]
            if not ((x0 == x1 == x2) or (y0 == y1 == y2)):
                slim.append(pts[k])
        slim.append(pts[-1])
        r["pts"] = slim
        used += [begin, end]
        for (x0, y0), (x1, y1) in zip(slim, slim[1:]):
            axis = "h" if y0 == y1 else "v"
            for i in range(min(x0, x1) // G, max(x0, x1) // G + 1):
                for j in range(min(y0, y1) // G, max(y0, y1) // G + 1):
                    occ.setdefault((i, j), set()).add(axis)
    return failures


def overlap(a, b):
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def labels(f):
    C = f["classes"]
    boxes = [(c["x"], c["y"], c["x"] + c["w"], c["y"] + c["h"]) for c in C.values()]
    segs = [(min(x0, x1) - 1, min(y0, y1) - 1, max(x0, x1) + 1, max(y0, y1) + 1)
            for r in f["rels"] if r["pts"] for (x0, y0), (x1, y1) in zip(r["pts"], r["pts"][1:])]
    placed, failures = [], []

    def free(box):
        return box[0] >= 2 and box[1] >= 2 and box[2] <= f["W"] - 2 and box[3] <= f["gridH"] - 2 \
            and not any(overlap(box, o) for o in boxes) and not any(overlap(box, o) for o in segs) \
            and not any(overlap(box, o) for o in placed)

    def put(r, text, cands):
        w, h = tw(text, LS) + 4, 14
        for cx, cy, anchor in cands:
            x0 = cx if anchor == "l" else cx - w if anchor == "r" else cx - w / 2
            box = (x0, cy - h / 2, x0 + w, cy + h / 2)
            if free(box):
                placed.append(box)
                f["texts"].append((x0 + w / 2, cy + 4, text, r["verb"] == text))
                return True
        failures.append(f"no room for '{text}' on {r['a']} - {r['b']}")
        return False

    f["texts"] = []
    for r in f["rels"]:
        if not r["pts"]:
            continue
        for text, (p, q) in ((r["ma"], r["pts"][:2]), (r["mb"], r["pts"][::-1][:2])):
            if not text:
                continue
            dx, dy = (q[0] > p[0]) - (q[0] < p[0]), (q[1] > p[1]) - (q[1] < p[1])
            cands = []
            for along in (3, 12, 22, 34):
                if dx:
                    x = p[0] + dx * along
                    a = "l" if dx > 0 else "r"
                    cands += [(x, p[1] - 9, a), (x, p[1] + 10, a)]
                else:
                    y = p[1] + dy * (along + 7)
                    cands += [(p[0] - 4, y, "r"), (p[0] + 4, y, "l")]
            put(r, text, cands)
    for r in f["rels"]:
        if not r["pts"] or not r["verb"]:
            continue
        cands = []
        pairs = sorted(zip(r["pts"], r["pts"][1:]), key=lambda s: -(abs(s[1][0] - s[0][0]) + abs(s[1][1] - s[0][1])))
        for (x0, y0), (x1, y1) in pairs:
            for frac in (.5, .35, .65, .2, .8):
                x, y = x0 + (x1 - x0) * frac, y0 + (y1 - y0) * frac
                if y0 == y1:
                    cands += [(x, y - 9, "c"), (x, y + 10, "c"), (x, y - 22, "c"), (x, y + 23, "c")]
                else:
                    cands += [(x + 5, y, "l"), (x - 5, y, "r"), (x + 18, y, "l"), (x - 18, y, "r")]
        put(r, r["verb"], cands)
    return failures


def crossings(f):
    segs = [(k, min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)) for k, r in enumerate(f["rels"]) if r["pts"]
            for (x0, y0), (x1, y1) in zip(r["pts"], r["pts"][1:])]
    return sum(1 for k, ax0, ay0, ax1, ay1 in segs for m, bx0, by0, bx1, by1 in segs
               if k != m and ay0 == ay1 and bx0 == bx1 and ax0 < bx0 < ax1 and by0 < ay0 < by1)


def svg(f):
    s, W, H = f["slug"], f["W"], f["H"]
    out = []
    for r in f["rels"]:
        pts = r["pts"]
        d = "M " + " L ".join(f"{x} {y}" for x, y in pts)
        dash = ' stroke-dasharray="5,4"' if r["kind"] in ("dash", "dep") else ""
        mark = f' marker-end="url(#{s}-open)"' if r["kind"] == "dep" else ""
        if r["kind"] == "comp":
            mark = f' marker-start="url(#{s}-diamond)"'
        out.append(f'<path d="{d}" fill="none" stroke="{INK}" stroke-width="1.1"{dash}{mark}/>')
    for c in f["classes"].values():
        x, y, w, h = c["x"], c["y"], c["w"], c["h"]
        out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#ffffff" stroke="{INK}" stroke-width="1.2"/>')
        out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{c["head"]}" fill="{HEAD}" stroke="{INK}" stroke-width="1.2"/>')
        ty = y + (c["head"] - len(c["title"]) * LINE - (LINE if c["stereo"] else 0)) / 2 + 13
        if c["stereo"]:
            out.append(t(x + w / 2, ty, c["stereo"], LS, False, INK))
            ty += LINE
        for line in c["title"]:
            out.append(t(x + w / 2, ty, line, FS, False, INK, weight="700"))
            ty += LINE
        top = y + c["head"]
        for group in (c["attrs"], c["ops"]):
            if not group:
                continue
            if top > y + c["head"]:
                out.append(f'<line x1="{x}" y1="{top}" x2="{x + w}" y2="{top}" stroke="{INK}" stroke-width="1"/>')
            for i, line in enumerate(group):
                out.append(t(x + 8, top + 17 + i * LINE, line, FS, False, INK, anchor="start"))
            top += up(len(group) * LINE + 10)
    for cx, cy, text, italic in f["texts"]:
        out.append(t(round(cx, 1), round(cy, 1), text, LS, False, INK, extra=' font-style="italic"' if italic else ""))
    x = MARGIN
    for kind, text in f["legend"]:
        y = f["gridH"] + 6
        dash = ' stroke-dasharray="5,4"' if kind in ("dash", "dep") else ""
        mark = f' marker-end="url(#{s}-open)"' if kind == "dep" else (f' marker-start="url(#{s}-diamond)"' if kind == "comp" else "")
        out.append(f'<path d="M {x} {y} H {x + 36}" fill="none" stroke="{INK}" stroke-width="1.1"{dash}{mark}/>')
        out.append(t(x + 44, y + 4, text, LS, False, INK, anchor="start"))
        x += 44 + tw(text, LS) + 36
    return (f'<svg viewBox="0 0 {W} {H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="{s}-title {s}-desc">\n'
            f'<title id="{s}-title">{escape(f["title"])}</title>\n<desc id="{s}-desc">{escape(f["title"])}, '
            f'{len(f["classes"])} lớp, {len(f["rels"])} quan hệ.</desc>\n<defs>\n'
            f'<marker id="{s}-open" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto" markerUnits="userSpaceOnUse">'
            f'<polyline points="0 0, 9 4, 0 8" fill="none" stroke="{INK}" stroke-width="1.1"/></marker>\n'
            f'<marker id="{s}-diamond" markerWidth="14" markerHeight="8" refX="1" refY="4" orient="auto" markerUnits="userSpaceOnUse">'
            f'<polygon points="1 4, 7 1, 13 4, 7 7" fill="{INK}"/></marker>\n</defs>\n'
            f'<rect width="100%" height="100%" fill="#ffffff"/>\n' + "\n".join(out) + "\n</svg>")


def build(source, sub, only=None):
    from playwright.sync_api import sync_playwright
    figs = parse(pathlib.Path(source).read_text(encoding="utf-8"))
    bad = 0
    for f in figs:
        for gap in (104, 128, 88, 152, 176, 72, 56):      # retry with other column gaps
            f["colgap"] = gap
            place(f)
            errs = route(f) + []
            errs += labels(f) if not errs else []
            if f["W"] > MAX_W:
                errs.append(f"too wide: {f['W']} > {MAX_W}")
            if f["H"] > f["W"] * MAX_RATIO and f["H"] > MAX_W * MAX_RATIO:
                errs.append(f"too tall: {f['H']}")
            if not errs:
                break
        n = crossings(f) if all(r["pts"] for r in f["rels"]) else -1
        print(f"{f['slug']}: {f['W']}x{f['H']} classes={len(f['classes'])} relations={len(f['rels'])} "
              f"crossings={n} gap={f['colgap']} {'OK' if not errs else 'FAIL'}")
        for e in errs:
            print("    ", e)
        bad += bool(errs)
    if bad:
        raise SystemExit(f"{bad} diagram(s) failed")
    dirs = {k: ROOT / "docs/diagrams/exports" / k / sub for k in ("svg", "png")}
    for p in dirs.values():
        p.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for f in figs:
            # a narrow figure is centred on a wider canvas so its text is not enlarged on the page
            W = max(f["W"], 760)
            body = svg(f)
            if W != f["W"]:
                body = body.replace(f'viewBox="0 0 {f["W"]} {f["H"]}"', f'viewBox="{-(W - f["W"]) / 2:g} 0 {W} {f["H"]}"') \
                           .replace('<rect width="100%" height="100%"', f'<rect x="{-(W - f["W"]) / 2:g}" width="100%" height="100%"')
            (dirs["svg"] / f"{f['slug']}.svg").write_text(body, encoding="utf-8")
            page = browser.new_page(viewport={"width": W, "height": f["H"]}, device_scale_factor=3)
            sized = body.replace("<svg ", f'<svg width="{W}" height="{f["H"]}" ', 1)
            page.set_content(f'<body style="margin:0">{sized}</body>')
            f["png"] = dirs["png"] / f"{f['slug']}.png"
            page.screenshot(path=str(f["png"]))
            page.close()
            f["canvas"] = (W, f["H"])
        browser.close()
    return figs


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2])
