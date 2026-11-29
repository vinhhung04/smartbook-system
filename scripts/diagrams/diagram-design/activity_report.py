"""UML activity diagrams with swimlanes for the thesis (figures 3.2-3.10), on a grid, with self-checks.

    python scripts/diagrams/diagram-design/activity_report.py                      # check + HTML/SVG/PNG
    python scripts/diagrams/diagram-design/activity_report.py --docx IN.docx OUT.docx

Source: docs/diagrams/source/activity/report-activity.act

    == 3.2 a slug w=1,1.5,1 lanes=Khách hàng|Hệ thống|Thủ thư
    title (a) text used in the sub-caption
    id lane[:dx] row kind[:width] text          kind: start act dec merge fork join end conn
    src -> dst [ports] [x=N] [lp=l|r|e] [guard]  ports: B>T (default) L>R R>L L>T R>T B>L B>R L>L R>R

Checks (any failure stops the build): UML in/out degrees (an action never has two incoming edges),
guards on every decision exit, no edge through a node, no stacked edges, no label over a node, edge or
label, nodes inside their lane, and a picture no taller than an A4 text area at 15.5 cm wide.
"""
import pathlib
import re
import sys
from xml.sax.saxutils import escape

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from dd import t, r4, tw, html

ROOT = pathlib.Path(__file__).resolve().parents[3]
SOURCE = ROOT / "docs/diagrams/source/activity/report-activity.act"
W, X0, HEAD = 760, 12, 40
FS, LFS = 14, 13                 # action and guard text: about 8 pt and 7.5 pt on A4 at 15.5 cm
GAP = 24                         # between grid rows, room for one horizontal channel
MAX_RATIO = 21.0 / 15.5
OUT_W = 808                      # picture width: the grid plus the 40px text margin, same aspect ratio
INK, PAPER = "#000000", "#ffffff"      # black and white for print
KINDS = ("start", "act", "dec", "merge", "fork", "join", "end", "conn")


def parse(text):
    figs, cur = [], None
    for ln, raw in enumerate(text.splitlines(), 1):
        s = raw.strip()
        if not s or s.startswith("#"):
            continue
        try:
            if s.startswith("== "):
                head, _, lanes = s[3:].partition(" lanes=")
                num, part, slug, *opt = head.split()
                names = lanes.split("|")
                weights = [float(v) for v in opt[0][2:].split(",")] if opt else [1.0] * len(names)
                assert len(weights) == len(names), "weights do not match lanes"
                cur = dict(num=num, part="" if part == "-" else part, slug=slug, lanes=names, weights=weights,
                           nodes={}, edges=[], title="")
                figs.append(cur)
            elif s.startswith("title "):
                cur["title"] = s[6:]
            elif " -> " in s:
                m = re.match(r"(\w+) -> (\w+)(.*)$", s)
                a, b, rest = m.groups()
                g = re.search(r"\[(.*)\]", rest)
                guard = g.group(1) if g else ""
                opts = rest[:g.start()].split() if g else rest.split()
                e = dict(a=a, b=b, guard=guard, ports="B>T", x=None, lp=None, line=ln)
                for o in opts:
                    if ">" in o:
                        e["ports"] = o
                    elif o.startswith("x="):
                        e["x"] = float(o[2:])
                    elif o.startswith("lp="):
                        e["lp"] = o[3:]
                    else:
                        raise AssertionError(f"unknown option {o}")
                assert a in cur["nodes"] and b in cur["nodes"], "unknown node"
                cur["edges"].append(e)
            else:
                nid, lane, row, kind, *rest = s.split(" ", 4)
                lane, _, dx = lane.partition(":")
                kind, _, width = kind.partition(":")
                assert kind in KINDS and nid not in cur["nodes"], "bad node"
                assert int(lane) < len(cur["lanes"]), "bad lane"
                cur["nodes"][nid] = dict(lane=int(lane), dx=float(dx or 0), row=int(row), kind=kind,
                                         width=float(width or 0), text=rest[0] if rest else "")
        except (AssertionError, AttributeError, ValueError, TypeError) as exc:
            raise SystemExit(f"{SOURCE.name}:{ln}: {exc}: {s}")
    return figs


def wrap(text, maxw, size):
    out = []
    for raw in text.split(" / "):
        cur = ""
        for word in raw.split(" "):
            cand = (cur + " " + word).strip()
            if cur and tw(cand, size) > maxw:
                out.append(cur)
                cur = word
            else:
                cur = cand
        out.append(cur)
    return out


def hit(a, b, pad=0.0):
    """Do rectangles (x0, y0, x1, y1) overlap?"""
    return a[0] < b[2] - pad and b[0] < a[2] - pad and a[1] < b[3] - pad and b[1] < a[3] - pad


def layout(f):
    errs = []
    n = len(f["lanes"])
    span = W - 2 * X0
    lx = [X0]
    for wgt in f["weights"]:
        lx.append(lx[-1] + span * wgt / sum(f["weights"]))
    N = f["nodes"]
    for nid, d in N.items():
        lane_w = lx[d["lane"] + 1] - lx[d["lane"]]
        d["x"] = round((lx[d["lane"]] + lx[d["lane"] + 1]) / 2 + d["dx"])
        k = d["kind"]
        d["lines"] = []
        if k == "act":
            maxw = d["width"] or lane_w - 12
            d["lines"] = wrap(d["text"], maxw - 14, FS)
            d["w"] = r4(min(max(tw(s, FS) for s in d["lines"]) + 22, maxw))
            d["h"] = 14 + 18 * len(d["lines"])
        elif k in ("dec", "merge"):
            d["w"], d["h"] = 28, 28
        elif k in ("fork", "join"):
            d["w"], d["h"] = d["width"] or lane_w - 24, 6
        elif k == "conn":
            d["w"], d["h"] = 28, 28
        else:
            d["w"], d["h"] = 22, 22
    rows = sorted({d["row"] for d in N.values()})
    names = [wrap(s, lx[i + 1] - lx[i] - 10, FS) for i, s in enumerate(f["lanes"])]
    head = max(HEAD, 18 * max(len(v) for v in names) + 14)
    y = 8 + head + 18
    for r in rows:
        group = [d for d in N.values() if d["row"] == r]
        hmax = max(d["h"] for d in group)
        for d in group:
            d["cy"] = y + hmax / 2
        y += hmax + GAP
    H = r4(y - GAP + 26)
    for nid, d in N.items():
        d["box"] = (d["x"] - d["w"] / 2, d["cy"] - d["h"] / 2, d["x"] + d["w"] / 2, d["cy"] + d["h"] / 2)
        if d["kind"] not in ("fork", "join") and (d["box"][0] < lx[d["lane"]] + 2 or d["box"][2] > lx[d["lane"] + 1] - 2):
            errs.append(f"node {nid} crosses its lane")
    ids = list(N)
    for i, a in enumerate(ids):
        for b in ids[i + 1:]:
            if hit(N[a]["box"], N[b]["box"]):
                errs.append(f"nodes {a} and {b} overlap")

    # UML degrees
    for nid, d in N.items():
        i = sum(e["b"] == nid for e in f["edges"])
        o = sum(e["a"] == nid for e in f["edges"])
        ok = {"start": i == 0 and o == 1, "act": i == 1 and o == 1, "dec": i == 1 and o >= 2,
              "merge": i >= 2 and o == 1, "fork": i == 1 and o >= 2, "join": i >= 2 and o == 1,
              "end": i == 1 and o == 0, "conn": i + o == 1}[d["kind"]]
        if not ok:
            errs.append(f"{d['kind']} {nid} has {i} incoming, {o} outgoing")
    for e in f["edges"]:
        if N[e["a"]]["kind"] == "dec" and not e["guard"]:
            errs.append(f"decision exit {e['a']}->{e['b']} has no guard")

    def port(d, p):
        x0, y0, x1, y1 = d["box"]
        return {"T": (d["x"], y0), "B": (d["x"], y1), "L": (x0, d["cy"]), "R": (x1, d["cy"])}[p]

    for e in f["edges"]:
        A, B = N[e["a"]], N[e["b"]]
        pa, pb = e["ports"].split(">")
        (sx, sy), (tx, ty) = port(A, pa), port(B, pb)
        # a bar is entered and left anywhere along it: keep the edge straight where the bar reaches
        if A["kind"] in ("fork", "join") and pa == "B":
            sx = min(max(tx, A["box"][0] + 8), A["box"][2] - 8)
        if B["kind"] in ("fork", "join") and pb == "T":
            tx = min(max(sx, B["box"][0] + 8), B["box"][2] - 8)
        if pa == "B" and pb == "T":
            if abs(sx - tx) < 1:
                pts = [(sx, sy), (tx, ty)]
            else:
                top = min(d["box"][1] for d in N.values() if d["row"] == B["row"])
                cy = top - GAP / 2
                pts = [(sx, sy), (sx, cy), (tx, cy), (tx, ty)]
        elif pa in "LR" and pb in "LR" and pa != pb:
            if abs(sy - ty) > 0.5:
                errs.append(f"{e['a']}->{e['b']}: {e['ports']} needs both nodes on one row")
            pts = [(sx, sy), (tx, ty)]
        elif pa in "LR" and pb == "T":
            pts = [(sx, sy), (tx, sy), (tx, ty)]
        elif pa == "B" and pb in "LR":
            pts = [(sx, sy), (sx, ty), (tx, ty)]
        elif pa == pb and pa in "LR":
            sign = -1 if pa == "L" else 1
            X = e["x"] if e["x"] is not None else (min(sx, tx) - 16 if pa == "L" else max(sx, tx) + 16)
            if (X - sx) * sign < 8 or (X - tx) * sign < 8:
                errs.append(f"{e['a']}->{e['b']}: side channel x={X:g} too close to a node")
            pts = [(sx, sy), (X, sy), (X, ty), (tx, ty)]
        else:
            errs.append(f"{e['a']}->{e['b']}: unsupported ports {e['ports']}")
            pts = [(sx, sy), (tx, ty)]
        e["pts"] = pts
        for node, (px, py), end in ((A, pts[0], e["a"]), (B, pts[-1], e["b"])):
            x0, y0, x1, y1 = node["box"]
            if not (x0 - 0.5 <= px <= x1 + 0.5 and y0 - 0.5 <= py <= y1 + 0.5):
                errs.append(f"{e['a']}->{e['b']}: does not touch node {end}")
        if pb == "T" and pts[-2][1] > ty + 0.5:
            errs.append(f"{e['a']}->{e['b']}: enters from above but runs upward")

    segs = []
    for k, e in enumerate(f["edges"]):
        for (x0, y0), (x1, y1) in zip(e["pts"], e["pts"][1:]):
            if abs(x0 - x1) > 0.5 and abs(y0 - y1) > 0.5:
                errs.append(f"{e['a']}->{e['b']}: diagonal segment")
            segs.append((k, min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)))
    for k, x0, y0, x1, y1 in segs:
        e = f["edges"][k]
        for nid, d in N.items():
            bx0, by0, bx1, by1 = d["box"]
            if x0 < bx1 - 1 and bx0 + 1 < x1 + 0.01 and y0 < by1 - 1 and by0 + 1 < y1 + 0.01:
                errs.append(f"edge {e['a']}->{e['b']} runs through node {nid}")
    crossings = 0
    for i, (k, x0, y0, x1, y1) in enumerate(segs):
        for kk, u0, v0, u1, v1 in segs[i + 1:]:
            if kk == k:
                continue
            a, b = f["edges"][k], f["edges"][kk]
            names_ = f"{a['a']}->{a['b']} / {b['a']}->{b['b']}"
            for horiz, lo, hi, other_lo, other_hi, c1, c2 in (
                    (True, x0, x1, u0, u1, y0, v0), (False, y0, y1, v0, v1, x0, u0)):
                flat = (y1 - y0 < 0.5 and v1 - v0 < 0.5) if horiz else (x1 - x0 < 0.5 and u1 - u0 < 0.5)
                if flat and abs(c1 - c2) < 8 and min(hi, other_hi) - max(lo, other_lo) > 4:
                    errs.append(f"stacked edges {names_}")
            if y1 - y0 < 0.5 and u1 - u0 < 0.5 and x0 + 3 < u0 < x1 - 3 and v0 + 3 < y0 < v1 - 3:
                crossings += 1
            if v1 - v0 < 0.5 and x1 - x0 < 0.5 and u0 + 3 < x0 < u1 - 3 and y0 + 3 < v0 < y1 - 3:
                crossings += 1

    labels = []
    for k, e in enumerate(f["edges"]):
        if not e["guard"]:
            continue
        lines = wrap(f"[{e['guard']}]", 150, LFS)
        w = r4(max(tw(s, LFS) for s in lines) + 6)
        h = 16 * len(lines) + 2
        pts = e["pts"]
        if e["lp"] == "e":                      # beside the last segment, near the target
            (px, py), (qx, qy) = pts[-2], pts[-1]
            if abs(px - qx) < 0.5:
                box = (qx + 5, qy - h - 6)
            else:
                box = ((qx + 8) if px > qx else (qx - 8 - w), qy - h - 3)
        else:
            (px, py), (qx, qy) = pts[0], pts[1]
            if abs(px - qx) < 0.5:              # leaves downwards
                # a guard sits on the side the edge does not turn towards
                turns_right = len(pts) > 2 and pts[2][0] > px + 0.5
                left = e["lp"] == "l" or (e["lp"] is None and turns_right)
                box = (px - 5 - w, py + 2) if left else (px + 5, py + 2)
            else:
                box = ((px + 4) if qx > px else (px - 4 - w), py - h - 2)
        r = (box[0], box[1], box[0] + w, box[1] + h)
        e["label"] = (r, lines)
        who = f"label {e['a']}->{e['b']}"
        if r[0] < X0 + 1 or r[2] > W - X0 - 1:
            errs.append(f"{who} leaves the picture")
        for nid, d in N.items():
            if hit(r, d["box"], 0.5):
                errs.append(f"{who} covers node {nid}")
        for kk, x0, y0, x1, y1 in segs:
            if r[0] + 1 < x1 + 0.6 and x0 - 0.6 < r[2] - 1 and r[1] + 1 < y1 + 0.6 and y0 - 0.6 < r[3] - 1:
                o = f["edges"][kk]
                errs.append(f"{who} covers edge {o['a']}->{o['b']}")
        for other, name in labels:
            if hit(r, other, 0.5):
                errs.append(f"{who} covers {name}")
        labels.append((r, who))
    if H > W * MAX_RATIO:
        errs.append(f"too tall for A4: {H}px > {int(W * MAX_RATIO)}px")
    f.update(W=W, H=H, lx=lx, head=head, names=names, segs=segs, crossings=crossings)
    return errs


def frame(f):
    """Move the checked grid into the picture, adding the text margin without changing the aspect ratio."""
    H = round(f["H"] * OUT_W / W, 2)
    dx, dy = (OUT_W - W) / 2, (H - f["H"]) / 2
    for d in f["nodes"].values():
        d["x"] += dx
        d["cy"] += dy
        d["box"] = (d["box"][0] + dx, d["box"][1] + dy, d["box"][2] + dx, d["box"][3] + dy)
    for e in f["edges"]:
        e["pts"] = [(x + dx, y + dy) for x, y in e["pts"]]
        if "label" in e:
            (x0, y0, x1, y1), lines = e["label"]
            e["label"] = ((x0 + dx, y0 + dy, x1 + dx, y1 + dy), lines)
    f["segs"] = [(k, x0 + dx, y0 + dy, x1 + dx, y1 + dy) for k, x0, y0, x1, y1 in f["segs"]]
    f.update(W=OUT_W, H=H, lx=[x + dx for x in f["lx"]], top=8 + dy)


def svg(f):
    s, W, H, lx, head, top = f["slug"], f["W"], f["H"], f["lx"], f["head"], f["top"]
    ink = INK
    out = [f'<rect x="{lx[0]:.1f}" y="{top:.1f}" width="{lx[-1] - lx[0]:.1f}" height="{H - 2 * top:.1f}" fill="#ffffff" stroke="{INK}" stroke-width="1"/>',
           f'<rect x="{lx[0]:.1f}" y="{top:.1f}" width="{lx[-1] - lx[0]:.1f}" height="{head}" fill="{PAPER}" stroke="{INK}" stroke-width="1"/>']
    for i in range(1, len(f["lanes"])):
        out.append(f'<line x1="{lx[i]:.1f}" y1="{top:.1f}" x2="{lx[i]:.1f}" y2="{H - top:.1f}" stroke="{INK}" stroke-width="1"/>')
    for i, lines in enumerate(f["names"]):
        cx = (lx[i] + lx[i + 1]) / 2
        for j, txt in enumerate(lines):
            out.append(t(cx, top + head / 2 + 5 - 9 * (len(lines) - 1) + 18 * j, txt, FS, False, ink, weight="700"))
    verts = [(k, x0, y0, y1) for k, x0, y0, x1, y1 in f["segs"] if x1 - x0 < 0.5]
    for k, e in enumerate(f["edges"]):
        pts = e["pts"]
        d = f"M {pts[0][0]:.1f} {pts[0][1]:.1f}"
        pairs = list(zip(pts, pts[1:]))
        for j, ((x0, y0), (x1, y1)) in enumerate(pairs):
            ln = abs(x1 - x0) + abs(y1 - y0)
            rout = min(8, ln / 2) if j < len(pairs) - 1 else 0
            ux, uy = (x1 > x0) - (x1 < x0), (y1 > y0) - (y1 < y0)
            if uy == 0:                         # hop over crossing verticals
                for vx in sorted([vx for kk, vx, v0, v1 in verts if kk != k and min(x0, x1) + 3 < vx < max(x0, x1) - 3
                                  and v0 + 3 < y0 < v1 - 3], reverse=x1 < x0):
                    d += f" L {vx - 6 * ux:.1f} {y0:.1f} A 6 6 0 0 {0 if ux < 0 else 1} {vx + 6 * ux:.1f} {y0:.1f}"
            d += f" L {x1 - ux * rout:.1f} {y1 - uy * rout:.1f}"
            if rout:
                nx, ny = pairs[j + 1][1]
                vx_, vy_ = (nx > x1) - (nx < x1), (ny > y1) - (ny < y1)
                r2 = min(8, ln / 2, (abs(nx - x1) + abs(ny - y1)) / 2)
                d += f" Q {x1:.1f} {y1:.1f} {x1 + vx_ * r2:.1f} {y1 + vy_ * r2:.1f}"
        out.append(f'<path d="{d}" fill="none" stroke="{ink}" stroke-width="1.2" marker-end="url(#{s}-arrow)"/>')
    for e in f["edges"]:
        if "label" in e:
            (x0, y0, x1, y1), lines = e["label"]
            out.append(f'<rect x="{x0:.1f}" y="{y0:.1f}" width="{x1 - x0:.1f}" height="{y1 - y0:.1f}" rx="2" fill="#ffffff"/>')
            for j, txt in enumerate(lines):
                out.append(t(f"{x0 + 3:.1f}", f"{y0 + 13 + 16 * j:.1f}", txt, LFS, False, INK, anchor="start"))
    for d in f["nodes"].values():
        x, cy, k = d["x"], d["cy"], d["kind"]
        x0, y0, x1, y1 = d["box"]
        if k == "start":
            out.append(f'<circle cx="{x}" cy="{cy}" r="10" fill="{ink}"/>')
        elif k == "end":
            out.append(f'<circle cx="{x}" cy="{cy}" r="11" fill="#ffffff" stroke="{ink}" stroke-width="1.4"/><circle cx="{x}" cy="{cy}" r="6.5" fill="{ink}"/>')
        elif k in ("dec", "merge"):
            out.append(f'<polygon points="{x},{y0} {x1},{cy} {x},{y1} {x0},{cy}" fill="#ffffff" stroke="{ink}" stroke-width="1.4"/>')
        elif k in ("fork", "join"):
            out.append(f'<rect x="{x0}" y="{y0}" width="{x1 - x0}" height="{y1 - y0}" rx="2" fill="{ink}"/>')
        elif k == "conn":
            out.append(f'<circle cx="{x}" cy="{cy}" r="14" fill="{PAPER}" stroke="{ink}" stroke-width="1.4"/>')
            out.append(t(x, cy + 5, d["text"], FS, False, ink, weight="700"))
        else:
            out.append(f'<rect x="{x0}" y="{y0}" width="{x1 - x0}" height="{y1 - y0}" rx="12" fill="#ffffff" stroke="{ink}" stroke-width="1.3"/>')
            for j, txt in enumerate(d["lines"]):
                out.append(t(x, cy - 9 * (len(d["lines"]) - 1) + 18 * j + 5, txt, FS, False, ink))
    title = f"Hình {f['num']}{f['part']} {f['title']}"
    return (f'<svg viewBox="0 0 {W} {H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="{s}-title {s}-desc">\n'
            f'<title id="{s}-title">{escape(title)}</title>\n<desc id="{s}-desc">Sơ đồ hoạt động UML có làn: {escape(", ".join(f["lanes"]))}.</desc>\n'
            f'<defs>\n<marker id="{s}-arrow" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto"><polygon points="0 0, 9 3.5, 0 7" fill="{ink}"/></marker>\n</defs>\n'
            f'<rect width="100%" height="100%" fill="#ffffff"/>\n' + "\n".join(out) + "\n</svg>")


def build():
    from playwright.sync_api import sync_playwright
    figs = parse(SOURCE.read_text(encoding="utf-8"))
    bad = 0
    for f in figs:
        errs = layout(f)
        print(f"{f['num']}{f['part']}: H={f['H']} crossings={f['crossings']} {'OK' if not errs else 'FAIL'}")
        for e in dict.fromkeys(errs):
            print("    ", e)
        bad += bool(errs)
    if bad:
        raise SystemExit(f"{bad} diagram(s) failed the checks")
    dirs = {k: ROOT / "docs/diagrams" / k / "activity" for k in ("designed", "exports/svg", "exports/png")}
    for p in dirs.values():
        p.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for f in figs:
            frame(f)
            s = svg(f)
            name = f["slug"]
            (dirs["designed"] / f"{name}.html").write_text(
                html(name, "Activity · UML · SmartBook", f"Hình {f['num']}{f['part']} {f['title']}", s, OUT_W), encoding="utf-8")
            (dirs["exports/svg"] / f"{name}.svg").write_text(s, encoding="utf-8")
            out_h = round(f["H"])
            page = browser.new_page(viewport={"width": OUT_W, "height": out_h}, device_scale_factor=3)
            sized = s.replace("<svg ", f'<svg width="{OUT_W}" height="{out_h}" ', 1)
            page.set_content(f'<body style="margin:0">{sized}</body>')
            f["png"] = dirs["exports/png"] / f"{name}.png"
            page.screenshot(path=str(f["png"]))
            page.close()
        browser.close()
    return figs


if __name__ == "__main__":
    figures = build()
    if sys.argv[1:2] == ["--docx"]:
        from activity_docx import embed
        embed(figures, sys.argv[2], sys.argv[3])
