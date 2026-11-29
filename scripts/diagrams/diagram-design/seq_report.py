"""Sequence figures of the thesis in UML robustness notation (actor / boundary / control / entity).

    python scripts/diagrams/diagram-design/seq_report.py <report.docx> <out.docx> [--png-dir DIR]

Source: docs/diagrams/source/sequence/report-uml.seq. Each figure replaces word/media/imageN.png and
keeps its aspect ratio, so picture boxes keep their size. The section 3.7 introduction and the
"bước X–Y" ranges in captions, sub-captions and the list of figures are rewritten to match.

    == N [start=next] KEY KEY ...  figure = imageN, lifelines left to right (next: continue numbering)
    A>B text     message (solid)        A:B text   return message (dashed)
    @A text      self message           note A[,B] text
    alt|opt|loop|break|par guard   ...   else guard   ...   end
    --- text     time separator
"/" surrounded by spaces forces a line break. Messages are numbered automatically.
"""
import pathlib
import re
import struct
import sys
import zipfile

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import seqauto
from seqauto import SeqDiagram
from dd import t

SOURCE = pathlib.Path(__file__).resolve().parents[3] / "docs/diagrams/source/sequence/report-uml.seq"

# key: (lifeline name, kind) -- "\n" allowed in the name
PARTS = {
    "ND": ("Người dùng", "actor"), "KH": ("Khách hàng", "actor"), "TT": ("Thủ thư", "actor"),
    "NVK": ("Nhân viên\nkho", "actor"), "QL": ("Quản lý", "actor"), "QTV": ("Quản trị\nhệ thống", "actor"),
    "NCC": ("Nhà cung cấp", "actor"), "NVKQL": ("Nhân viên kho\nhoặc quản lý", "actor"),
    "QTVQL": ("Quản trị\nhoặc quản lý", "actor"), "KHACH": ("Khách", "actor"),
    "NVKN": ("Nhân viên\nkho nguồn", "actor"), "NVKD": ("Nhân viên\nkho đích", "actor"),
    "DKHOLT": ("Dữ liệu kho\nvà lưu thông", "entity"),
    # external systems are reached through their interface, so they are boundaries
    "VNP": ("Cổng VNPay", "boundary"), "LLM": ("Dịch vụ mô\nhình ngôn ngữ", "boundary"),
    "SMTP": ("Máy chủ\nthư điện tử", "boundary"), "NGUON": ("Nguồn dữ\nliệu sách", "boundary"),
    "CANHBAO": ("Hệ thống\ncảnh báo", "boundary"),
    "UI": ("Giao diện", "boundary"), "KENH": ("Kênh\nthông báo", "boundary"),
    "ANAINV": ("Dịch vụ phân\ntích và kho", "control"), "BLL": ("Bộ lập lịch", "control"),
    "GW": ("Cổng\ngiao tiếp", "control"), "AUTH": ("Dịch vụ\nxác thực", "control"),
    "BOR": ("Dịch vụ\nlưu thông", "control"), "INV": ("Dịch vụ kho", "control"),
    "ANA": ("Dịch vụ\nphân tích", "control"), "AI": ("Dịch vụ AI", "control"),
    "MON": ("Dịch vụ\ngiám sát", "control"), "SVC": ("Dịch vụ\nnghiệp vụ", "control"),
    "RELAY": ("Tác vụ phát\nsự kiện", "control"), "MQ": ("Hàng đợi\nthông điệp", "control"),
    "CON": ("Dịch vụ\ntiêu thụ", "control"), "TASK": ("Tác vụ\nđịnh kỳ", "control"),
    "WORKER": ("Tác vụ gửi\nthông báo", "control"), "AGENT": ("Trợ lý AI", "control"),
    "TOOL": ("Công cụ\nphân tích", "control"), "CHECK": ("Bộ kiểm tra\ncăn cứ", "control"),
    "DAUTH": ("Dữ liệu\nxác thực", "entity"), "DBOR": ("Dữ liệu\nlưu thông", "entity"),
    "DINV": ("Dữ liệu kho", "entity"), "DAI": ("Dữ liệu AI", "entity"),
    "DMON": ("Dữ liệu\ngiám sát", "entity"), "DSVC": ("Dữ liệu\nnghiệp vụ", "entity"),
    "CACHE": ("Bộ nhớ đệm", "entity"),
}
FRAMES = ("alt", "opt", "loop", "break", "par")


def parse(text):
    """-> {image number: (part keys, events, first number, last number)}"""
    figs, cur = {}, None
    for ln, raw in enumerate(text.splitlines(), 1):
        s = raw.strip()
        if not s or s.startswith("#"):
            continue
        try:
            if s.startswith("== "):
                n, *rest = s[3:].split()
                start = 1
                if rest and rest[0] == "start=next":    # continue the numbering of the previous part
                    rest.pop(0)
                    start = cur["num"]
                cur = {"keys": rest, "ev": [], "start": start, "num": start, "depth": 0}
                assert all(k in PARTS for k in rest), "unknown lifeline"
                assert int(n) not in figs, "duplicate figure"
                figs[int(n)] = cur
                continue
            head, _, body = s.partition(" ")
            body = body.replace(" / ", "\n")
            m = re.fullmatch(r"([A-Z]+)([>:])([A-Z]+)", head)
            if m:
                a, op, b = m.groups()
                assert a in cur["keys"] and b in cur["keys"] and a != b, "bad endpoints"
                kinds = {PARTS[a][1], PARTS[b][1]}
                assert "actor" not in kinds or kinds <= {"actor", "boundary"}, "actors talk to boundaries only"
                assert "entity" not in kinds or kinds == {"entity", "control"}, "entities talk to controls only"
                cur["ev"].append(("msg", a, b, f'{cur["num"]}. {body}', "return" if op == ":" else "call"))
                cur["num"] += 1
            elif head.startswith("@"):
                assert head[1:] in cur["keys"], "bad lifeline"
                cur["ev"].append(("self", head[1:], f'{cur["num"]}. {body}'))
                cur["num"] += 1
            elif head == "note":
                keys, _, body = body.partition(" ")
                keys = tuple(keys.split(","))
                assert all(k in cur["keys"] for k in keys), "bad note anchor"
                cur["ev"].append(("note", keys, body))
            elif head in FRAMES:
                cur["ev"].append(("frame", head, body))
                cur["depth"] += 1
            elif head == "else":
                assert cur["depth"], "else outside frame"
                cur["ev"].append(("else", body))
            elif head == "end":
                assert cur["depth"], "end without frame"
                cur["ev"].append(("end",))
                cur["depth"] -= 1
            elif head == "---":
                cur["ev"].append(("divider", body))
            else:
                raise AssertionError("unknown line")
        except (AssertionError, TypeError, ValueError) as e:
            raise SystemExit(f"{SOURCE.name}:{ln}: {e}: {s}")
    for n, f in figs.items():
        assert f["depth"] == 0, f"figure {n}: unclosed frame"
    return figs


class UmlSeq(SeqDiagram):
    def _mono_head(self, key, name, sub, kind, cx, bw, bottom_life):
        pen = 'fill="none" stroke="#000000" stroke-width="1.2"'
        ring = lambda x: f'<circle cx="{x}" cy="50" r="13" fill="#ffffff" stroke="#000000" stroke-width="1.2"/>'
        if kind == "actor":
            out = [f'<circle cx="{cx}" cy="40" r="6" {pen}/>',
                   f'<path d="M {cx} 46 V 58 M {cx - 10} 50 H {cx + 10} M {cx} 58 L {cx - 8} 67 M {cx} 58 L {cx + 8} 67" {pen}/>']
        elif kind == "boundary":
            out = [ring(cx + 5), f'<path d="M {cx - 20} 37 V 63 M {cx - 20} 50 H {cx - 8}" {pen}/>']
        elif kind == "control":
            out = [ring(cx), f'<path d="M {cx + 5} 32 L {cx - 3} 37 L {cx + 5} 42" {pen}/>']
        else:  # entity
            out = [ring(cx), f'<path d="M {cx - 13} 66 H {cx + 13}" {pen}/>']
        out += [t(cx, 82 + 15 * i, n, 14, False, "#000000") for i, n in enumerate(name.split("\n"))]
        self.L["lifelines"].append(f'<line x1="{cx}" y1="104" x2="{cx}" y2="{bottom_life}" stroke="#8a8a8a" stroke-width="1" stroke-dasharray="4,4"/>')
        self.L["nodes"].append("\n".join(out))


def draw(num, fig, ratio):
    """SVG whose height/width equals `ratio`: widen the canvas when too tall, air the steps when too short."""
    parts = [(k, PARTS[k][0], "", PARTS[k][1]) for k in fig["keys"]]
    def render(width, gap):
        seqauto.GAP = gap
        d = UmlSeq(f"s{num}", parts, fig["ev"], width=width, title=f"image{num}", skin="mono").build()
        seqauto.GAP = 0
        return d, *d.svg()

    # tighten the steps before widening, because a wider canvas prints smaller text
    for width, gap in ((w, g) for w in range(800, 1241, 40) for g in (0, -4)):
        d, svg, h = render(width, gap)
        if h <= width * ratio:
            break
    height = round(width * ratio)
    if h > height:
        raise SystemExit(f"image{num}: {h}px does not fit {height}px even at width {width}")
    # spread the spare height evenly between steps (at most 22px each), centre what is left
    steps = sum(e[0] in ("msg", "self", "note") for e in fig["ev"])
    extra = min(22, (height - h) // max(1, steps))
    if gap == 0 and extra >= 4:
        d2, svg2, h2 = render(width, extra // 4 * 4)
        if h2 <= height:
            d, svg, h = d2, svg2, h2
    pad = (height - h) / 2
    svg = svg.replace(f'viewBox="0 0 {width} {h}"', f'viewBox="0 {-pad:g} {width} {height}"')
    svg = svg.replace('<rect width="100%" height="100%"', f'<rect y="{-pad:g}" width="100%" height="100%"')
    for w in d.warn:
        print(f"WARN image{num}: {w}")
    return svg, width, height


W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
INTRO_START = "Phần này mô tả luồng xử lý của các use case bằng sơ đồ tuần tự"
INTRO = (
    "Phần này mô tả luồng xử lý của các use case bằng sơ đồ tuần tự; mỗi use case có ít nhất một sơ đồ, "
    "các use case liên quan chặt chẽ được ghép chung. Sơ đồ dùng thống nhất bốn loại đối tượng của UML: "
    "tác nhân (actor) là người dùng; đối tượng biên (boundary) là giao diện web hoặc di động, kênh thông báo "
    "và hệ thống bên ngoài; đối tượng điều khiển (control) là cổng giao tiếp (API Gateway), các service và "
    "tác vụ nền; đối tượng thực thể (entity) là dữ liệu của từng service và bộ nhớ đệm Redis. Tác nhân chỉ "
    "trao đổi với đối tượng biên, thực thể chỉ được truy cập qua đối tượng điều khiển. Tên đối tượng và thông "
    "điệp viết bằng tiếng Việt theo nghiệp vụ: Dịch vụ xác thực, lưu thông, kho, phân tích và giám sát lần "
    "lượt là Auth, Borrow, Inventory, Analytics và Monitoring Service; các endpoint chính được liệt kê ở "
    "Phụ lục B. Các bước trong cùng một giao dịch cơ sở dữ liệu được ghi gộp trên một thông điệp; mũi tên "
    "nét liền là lời gọi, mũi tên nét đứt là phản hồi trả về."
)
# caption wording that follows "bước X–Y: " -> the figure it counts
RANGES = {
    "lập đơn, gửi duyệt": 31, "nhà cung cấp đề xuất": 32, "lập và duyệt hóa đơn": 33, "lập phiếu nhập": 34,
    "thêm yêu thích": 63, "gửi thông báo khi có sách": 64, "nhận việc và giao việc": 74,
    "báo cáo và xử lý sự cố": 75, "tạo, duyệt và lấy hàng": 77, "lấy bù": 78, "tạo, duyệt và gửi hàng": 79,
    "nhận hàng tại kho đích": 80, "lập phiếu và kiểm đếm": 81, "duyệt phiếu": 82,
}


def set_span(nodes, start, end, new):
    """Replace characters [start, end) of the text spread over `nodes`, keeping each run's formatting."""
    pos = 0
    for node in nodes:
        text = node.text or ""
        lo, hi = max(start - pos, 0), min(end - pos, len(text))
        pos += len(text)
        if lo < hi:
            node.text = text[:lo] + new + text[hi:]
            node.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
            new = ""


def edit_text(xml, figs):
    from lxml import etree
    root = etree.fromstring(xml)
    intro, hits = 0, {key: 0 for key in RANGES}
    for para in root.iter(W + "p"):
        nodes = list(para.iter(W + "t"))
        text = "".join(n.text or "" for n in nodes)
        if text.startswith(INTRO_START):
            set_span(nodes, 0, len(text), INTRO)
            intro += 1
            continue
        for key, num in RANGES.items():
            for m in reversed(list(re.finditer(r"ước (\d+–\d+): " + re.escape(key), text))):
                set_span(nodes, *m.span(1), f"{figs[num]['start']}–{figs[num]['num'] - 1}")
                hits[key] += 1
    assert intro == 1, f"section 3.7 introduction found {intro} times"
    missed = [key for key, n in hits.items() if n < 2]    # at least sub-caption + caption
    assert not missed, f"captions not found: {missed}"
    print("captions updated:", sum(hits.values()))
    return etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)


def main(src, dst, png_dir=None):
    from playwright.sync_api import sync_playwright
    figs = parse(SOURCE.read_text(encoding="utf-8"))
    assert pathlib.Path(src).resolve() != pathlib.Path(dst).resolve(), "refusing to overwrite the input"
    zin = zipfile.ZipFile(src)
    new = {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        for num, fig in sorted(figs.items()):
            name = f"word/media/image{num}.png"
            w0, h0 = struct.unpack(">II", zin.read(name)[16:24])
            svg, w, h = draw(num, fig, h0 / w0)
            page.set_viewport_size({"width": w0, "height": h0})
            sized = svg.replace("<svg ", f'<svg width="{w0}" height="{h0}" preserveAspectRatio="xMidYMid meet" ', 1)
            page.set_content(f'<body style="margin:0;background:#fff">{sized}</body>')
            new[name] = page.screenshot()
            if png_dir:
                pathlib.Path(png_dir).mkdir(parents=True, exist_ok=True)
                (pathlib.Path(png_dir) / f"image{num}.png").write_bytes(new[name])
            print(f"image{num}: steps {fig['start']}-{fig['num'] - 1} canvas {w}x{h}")
        browser.close()
    new["word/document.xml"] = edit_text(zin.read("word/document.xml"), figs)
    with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            zout.writestr(info, new.get(info.filename, zin.read(info.filename)))
    print(f"replaced {len(new) - 1} figures -> {dst}")


if __name__ == "__main__":
    args = sys.argv[1:]
    png = None
    if "--png-dir" in args:
        i = args.index("--png-dir")
        png = args[i + 1]
        del args[i:i + 2]
    main(args[0], args[1], png)
