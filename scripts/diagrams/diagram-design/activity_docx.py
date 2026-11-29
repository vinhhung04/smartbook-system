"""Put the activity figures into the report: one picture per part, with sub-captions like section 3.7.

Used by activity_report.py --docx. The picture, caption, list-of-figures entry and the two section 3.6
sentences that the redraw changed are edited; page numbers need a field update in Word afterwards.
"""
import copy
import pathlib
import zipfile

from lxml import etree

NS = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
      "wp": "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing",
      "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}
W = "{%s}" % NS["w"]
REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
IMAGE_TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image"
WIDTH_EMU = 5580000          # 15.5 cm, the text width used by the other figures
MAX_HEIGHT_EMU = 7560000     # 21 cm

SENTENCES = {
    "hàng có chênh lệch được xử lý trước khi xếp kệ tại kho đích":
        "khi kiểm đếm có chênh lệch, hàng hỏng hoặc bị từ chối được đưa vào khu cách ly để quản lý xử lý, "
        "song song với việc xếp kệ hàng đạt tại kho đích",
    "để làm rõ trách nhiệm của từng tác nhân và các điểm hệ thống tự động xử lý.":
        "để làm rõ trách nhiệm của từng tác nhân và các điểm hệ thống tự động xử lý. Sơ đồ dùng ký pháp UML: "
        "nút bắt đầu, hành động, hình thoi quyết định (điều kiện ghi trong ngoặc vuông) và hợp nhất, thanh "
        "tách (fork) và nhập (join) cho việc chạy song song, nút kết thúc; vòng tròn có chữ cái nối các phần "
        "(a), (b), (c) của cùng một sơ đồ.",
}


def text_of(p):
    return "".join(n.text or "" for n in p.iter(W + "t"))


def replace_span(p, start, end, new):
    """Replace characters [start, end) of a paragraph, keeping the formatting of the runs."""
    pos = 0
    for node in p.iter(W + "t"):
        s = node.text or ""
        lo, hi = max(start - pos, 0), min(end - pos, len(s))
        pos += len(s)
        if lo < hi or (new and start == end and lo == hi and 0 < lo <= len(s)):
            node.text = s[:lo] + new + s[max(hi, lo):]
            node.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
            new = ""
            if start == end:
                return
    assert not new, "span not found"


def embed(figures, src, dst):
    assert pathlib.Path(src).resolve() != pathlib.Path(dst).resolve(), "refusing to overwrite the input"
    zin = zipfile.ZipFile(src)
    root = etree.fromstring(zin.read("word/document.xml"))
    rels = etree.fromstring(zin.read("word/_rels/document.xml.rels"))
    targets = {r.get("Id"): r.get("Target") for r in rels}
    paras = list(root.iter(W + "p"))
    sub_template = next(p for p in paras if text_of(p) == "(a) Kiểm tra mật khẩu")
    next_id = 1 + max(int(e.get("id")) for e in root.iter("{%s}docPr" % NS["wp"]))
    media, parts_by_num = {}, {}
    for f in figures:
        parts_by_num.setdefault(f["num"], []).append(f)

    for num, parts in parts_by_num.items():
        prefix = f"Hình {num} Sơ đồ hoạt động"
        hits = [p for p in paras if text_of(p).startswith(prefix)]
        body = [p for p in hits if p.getprevious() is not None and p.getprevious().findall(".//a:blip", NS)]
        assert len(body) == 1 and len(hits) >= 2, f"figure {num}: caption not found ({len(hits)} hits)"
        base = text_of(body[0])
        picture = body[0].getprevious()
        assert len(picture.findall(".//a:blip", NS)) == 1 and not text_of(picture), f"figure {num}: unexpected picture paragraph"
        old_rid = picture.find(".//a:blip", NS).get("{%s}embed" % NS["r"])
        for i, f in enumerate(parts):
            data = f["png"].read_bytes()
            cy = round(WIDTH_EMU * f["H"] / f["W"])
            assert cy <= MAX_HEIGHT_EMU, f"{f['slug']}: taller than the page"
            if i == 0:
                rid = old_rid
                media["word/" + targets[old_rid]] = data
            else:
                rid = f"rIdAct{next_id}"
                name = f"media/{f['slug']}.png"
                etree.SubElement(rels, "{%s}Relationship" % REL_NS, Id=rid, Type=IMAGE_TYPE, Target=name)
                media["word/" + name] = data
            p = copy.deepcopy(picture)
            p.find(".//a:blip", NS).set("{%s}embed" % NS["r"], rid)
            for ext in p.findall(".//wp:extent", NS) + p.findall(".//a:xfrm/a:ext", NS):
                ext.set("cx", str(WIDTH_EMU))
                ext.set("cy", str(cy))
            for pr in p.findall(".//wp:docPr", NS):
                pr.set("id", str(next_id))
                pr.set("name", f["slug"])
                pr.set("descr", f"Hình {num}{f['part']} {f['title']}")
            next_id += 1
            picture.addprevious(p)
            if len(parts) > 1:
                sub = copy.deepcopy(sub_template)
                for el in sub.xpath(".//w:bookmarkStart|.//w:bookmarkEnd", namespaces=NS):
                    el.getparent().remove(el)
                replace_span(sub, 0, len(text_of(sub)), f"({f['part']}) {f['title']}")
                picture.addprevious(sub)
        picture.getparent().remove(picture)
        if len(parts) > 1:
            suffix = ": " + "; ".join(f"({f['part']}) {f['title'][0].lower() + f['title'][1:]}" for f in parts)
            for p in hits:
                assert text_of(p).startswith(base), f"figure {num}: list entry differs from caption"
                replace_span(p, len(base), len(base), suffix)

    for old, new in SENTENCES.items():
        found = [p for p in paras if old in text_of(p)]
        assert len(found) == 1, f"sentence found {len(found)} times: {old[:40]}"
        at = text_of(found[0]).index(old)
        replace_span(found[0], at, at + len(old), new)

    out = {"word/document.xml": etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True),
           "word/_rels/document.xml.rels": etree.tostring(rels, xml_declaration=True, encoding="UTF-8", standalone=True)}
    out.update(media)
    names = set(zin.namelist())
    with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            zout.writestr(info, out.get(info.filename, zin.read(info.filename)))
        for name, data in out.items():
            if name not in names:
                zout.writestr(name, data)
    print(f"embedded {len(figures)} pictures for {len(parts_by_num)} figures -> {dst}")
