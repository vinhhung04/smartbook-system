"""System-wide domain model (one column per business area): writes a .drawio file after checking the routes.

    python scripts/diagrams/diagram-design/domain_overview.py docs/diagrams/drawio/domain-system-overview.drawio
    # then open it with the draw.io MCP (load_diagram) and export SVG / PNG

Attributes and relations checked on 2026-11-28 against services/{auth,inventory,borrow,monitoring}-service/
prisma/schema.prisma and services/ai-service/schema.sql. Classes are conceptual; relations between services
(dashed) have no foreign key. Conceptual inside Inventory too: stock balance - movement and goods receipt -
movement. "assigned to" (user - warehouse) is the table user_warehouse_scopes.
"""
import sys
from xml.sax.saxutils import quoteattr

F = 'fontFamily=Arial;fontColor=#000000;'
CW, GAP, BH, HEAD = 110, 54, 94, 38            # class width, column gap, box height, header height
COL = [8 + i * (CW + GAP) for i in range(7)]
ROW = [76 + i * (BH + 50) for i in range(4)]
TOP1, TOP2, BOTTOM = 42, 60, ROW[3] + BH + 20   # routing channels above and below the grid
cells, boxes, routes = [], {}, []
nid = [1]


def new():
    nid[0] += 1
    return str(nid[0])


def vertex(i, label, style, x, y, w, h, parent='1'):
    cells.append(f'<mxCell id="{i}" value={quoteattr(label)} style="{style}html=1;whiteSpace=wrap;" vertex="1" parent="{parent}">'
                 f'<mxGeometry x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}" as="geometry"/></mxCell>')


def text(label, x, y, w, h=16, size=12, align='center', extra=''):
    vertex(new(), label, f'text;{F}fontSize={size};align={align};verticalAlign=middle;spacing=0;{extra}', x, y, w, h)


def cls(key, col, row, name, *attrs):
    i = new()
    x, y = COL[col], ROW[row]
    boxes[key] = (i, x, y, CW, BH)
    vertex(i, name, f'swimlane;{F}fontSize=13;fontStyle=1;startSize={HEAD};fillColor=#E8E8E8;swimlaneFillColor=#FFFFFF;'
                    'strokeColor=#000000;collapsible=0;rounded=0;', x, y, CW, BH)
    vertex(new(), '<br>'.join(attrs), f'text;{F}fontSize=13;align=left;verticalAlign=middle;spacingLeft=6;spacing=0;',
           0, HEAD, CW, BH - HEAD, parent=i)


def at(key, side, offset):
    """A point on a class edge: offset in px from the left (T, B) or from the top (L, R)."""
    _, x, y, w, h = boxes[key]
    return {'T': (x + offset, y), 'B': (x + offset, y + h), 'L': (x, y + offset), 'R': (x + w, y + offset)}[side]


def edge(start, end, via=(), dashed=False):
    """start, end: (class, side, offset)."""
    a, b = start[0], end[0]
    pts = [at(*start), *via, at(*end)]
    routes.append((a, b, pts))
    ex, en = ((p - boxes[k][1]) / CW for p, k in ((pts[0][0], a), (pts[-1][0], b)))
    ey, ny = ((p - boxes[k][2]) / BH for p, k in ((pts[0][1], a), (pts[-1][1], b)))
    style = ('edgeStyle=orthogonalEdgeStyle;rounded=0;endArrow=none;strokeColor=#000000;jumpStyle=arc;jumpSize=8;'
             f'exitX={ex:.4f};exitY={ey:.4f};exitDx=0;exitDy=0;exitPerimeter=0;'
             f'entryX={en:.4f};entryY={ny:.4f};entryDx=0;entryDy=0;entryPerimeter=0;' + ('dashed=1;' if dashed else ''))
    inner = ''.join(f'<mxPoint x="{x:g}" y="{y:g}"/>' for x, y in via)
    array = f'<Array as="points">{inner}</Array>' if via else ''
    cells.append(f'<mxCell id="{new()}" style="{style}" edge="1" parent="1" source="{boxes[a][0]}" target="{boxes[b][0]}">'
                 f'<mxGeometry relative="1" as="geometry">{array}</mxGeometry></mxCell>')
    return pts


def mult(point, toward, value):
    """Multiplicity next to an end: below a horizontal line, left of a vertical one."""
    (x, y), (u, v) = point, toward
    w = 8 + 6.5 * len(value)
    if abs(y - v) < .5:
        text(value, x + 2 if u > x else x - w - 2, y + 1, w, 15)
    else:
        text(value, x - w - 2, y + 1 if v > y else y - 16, w, 15)


def verb(label, x, y, w, align='center'):
    text(label, x, y, w, align=align, extra='fontStyle=2;')


def down(a, b, label, ma, mb):
    """Association between two classes stacked in one column."""
    p = edge((a, 'B', CW / 2), (b, 'T', CW / 2))
    mult(p[0], p[1], ma)
    mult(p[-1], p[-2], mb)
    verb(label, p[0][0] + 5, (p[0][1] + p[-1][1]) / 2 - 8, CW / 2 + 20, 'left')


def across(a, b, offset, label, ma, mb, dashed=False):
    """Association between neighbouring columns on one row."""
    p = edge((a, 'R', offset), (b, 'L', offset), dashed=dashed)
    mult(p[0], p[1], ma)
    mult(p[-1], p[-2], mb)
    verb(label, p[0][0], p[0][1] - 17, GAP)


for col, title in enumerate(['Trợ lý AI và giám sát', 'Người dùng và quyền', 'Bạn đọc và hội viên', 'Mượn và trả',
                             'Danh mục sách', 'Kho vận', 'Mua hàng']):
    text(title, COL[col] - 22, 4, CW + 44, 18, 13, extra='fontStyle=1;')

cls('conv', 0, 0, 'Hội thoại', 'tiêu đề', 'trạng thái', 'tóm tắt')
cls('act', 0, 1, 'Hành động chờ xác nhận', 'loại', 'mức rủi ro', 'trạng thái')
cls('incid', 0, 2, 'Sự cố', 'mức độ', 'trạng thái', 'dịch vụ')
cls('event', 0, 3, 'Sự kiện sự cố', 'loại sự kiện', 'người thực hiện', 'nội dung')
cls('user', 1, 0, 'Người dùng', 'tên đăng nhập', 'email', 'trạng thái')
cls('role', 1, 1, 'Vai trò', 'mã', 'tên', 'mô tả')
cls('perm', 1, 2, 'Quyền', 'mã', 'phân hệ', 'hành động')
cls('cust', 2, 0, 'Khách hàng', 'mã khách hàng', 'trạng thái', 'dư nợ phạt')
cls('mem', 2, 1, 'Hội viên', 'số thẻ', 'thời hạn', 'trạng thái')
cls('plan', 2, 2, 'Gói hội viên', 'số cuốn tối đa', 'số ngày mượn', 'phí phạt/ngày')
cls('resv', 3, 0, 'Phiếu đặt giữ', 'số lượng', 'trạng thái', 'hạn giữ')
cls('loan', 3, 1, 'Phiếu mượn', 'ngày mượn', 'hạn trả', 'trạng thái')
cls('item', 3, 2, 'Cuốn mượn', 'hạn trả', 'ngày trả', 'tình trạng')
cls('fine', 3, 3, 'Phí phạt', 'loại', 'số tiền', 'trạng thái')
cls('author', 4, 0, 'Tác giả', 'họ tên', 'tên sắp xếp', 'tiểu sử')
cls('book', 4, 1, 'Sách', 'mã sách', 'nhan đề', 'số trang')
cls('var', 4, 2, 'Ấn bản', 'ISBN', 'SKU', 'loại bìa')
cls('wh', 5, 0, 'Kho', 'mã kho', 'loại kho', 'địa chỉ')
cls('loc', 5, 1, 'Vị trí', 'mã vị trí', 'khu, dãy, kệ', 'sức chứa')
cls('bal', 5, 2, 'Tồn kho', 'tồn thực', 'khả dụng', 'đã giữ')
cls('mov', 5, 3, 'Biến động kho', 'loại', 'số lượng', 'lý do')
cls('pr', 6, 0, 'Yêu cầu mua', 'số lượng', 'lý do', 'trạng thái')
cls('po', 6, 1, 'Đơn đặt hàng', 'số đơn', 'ngày đặt', 'trạng thái')
cls('gr', 6, 2, 'Phiếu nhập', 'số phiếu', 'trạng thái', 'ngày nhận')
cls('sup', 6, 3, 'Nhà cung cấp', 'mã', 'tên', 'mã số thuế')

down('conv', 'act', 'đề xuất', '0..1', '*')
down('incid', 'event', 'ghi nhận', '1', '*')
down('user', 'role', 'được gán', '*', '*')
down('role', 'perm', 'gồm', '*', '*')
down('cust', 'mem', 'đăng ký', '1', '*')
down('mem', 'plan', 'theo gói', '*', '1')
down('resv', 'loan', 'chuyển thành', '0..1', '0..1')
down('loan', 'item', 'gồm', '1', '1..*')
down('item', 'fine', 'phát sinh', '0..1', '*')
down('author', 'book', 'sáng tác', '*', '*')
down('book', 'var', 'có', '1', '1..*')
down('wh', 'loc', 'gồm', '1', '*')
down('loc', 'bal', 'chứa', '1', '*')
down('bal', 'mov', 'thay đổi', '1', '*')
down('pr', 'po', 'chuyển thành', '*', '0..1')
down('po', 'gr', 'nhận hàng', '0..1', '*')

across('conv', 'user', 30, 'của', '*', '1', dashed=True)
across('user', 'cust', 30, 'liên kết', '1', '0..1', dashed=True)
across('cust', 'resv', 30, 'đặt', '1', '*')
across('item', 'var', 64, 'thuộc', '*', '1', dashed=True)
across('var', 'bal', 64, 'tồn theo', '1', '*')

# customer - loan
x = COL[3] - 18
p = edge(('cust', 'R', 66), ('loan', 'L', 50), via=[(x, ROW[0] + 66), (x, ROW[1] + 50)])
mult(p[0], p[1], '1')
mult(p[-1], p[-2], '*')
verb('mượn', x - 36, ROW[1] - 8, 34)
# reservation - edition
x = COL[4] - 18
p = edge(('resv', 'R', 56), ('var', 'L', 24), via=[(x, ROW[0] + 56), (x, ROW[2] + 24)], dashed=True)
mult(p[0], p[1], '*')
mult(p[-1], p[-2], '1')
verb('giữ', x - 32, ROW[1] + 40, 30)
# reservation - warehouse and user - warehouse run through the channels above the grid
p = edge(('resv', 'T', 55), ('wh', 'T', 18), via=[(COL[3] + 55, TOP2), (COL[5] + 18, TOP2)], dashed=True)
text('*', COL[3] + 58, ROW[0] - 15, 12)
text('1', COL[5] + 4, ROW[0] - 15, 12)
verb('nhận tại', COL[4] + 20, TOP2 - 15, 80)
p = edge(('user', 'T', 55), ('wh', 'T', 92), via=[(COL[1] + 55, TOP1), (COL[5] + 92, TOP1)], dashed=True)
text('*', COL[1] + 58, ROW[0] - 15, 12)
text('*', COL[5] + 96, ROW[0] - 15, 12)
verb('được phân công', COL[2] + 40, TOP1 - 15, 130)
# purchase order - warehouse
x = COL[6] - 18
p = edge(('po', 'L', 24), ('wh', 'R', 50), via=[(x, ROW[1] + 24), (x, ROW[0] + 50)])
mult(p[0], p[1], '*')
mult(p[-1], p[-2], '1')
verb('nhập', x - 36, ROW[1] - 20, 34)
# goods receipt - stock movement
x = COL[6] - 36
p = edge(('gr', 'L', 50), ('mov', 'R', 50), via=[(x, ROW[2] + 50), (x, ROW[3] + 50)])
mult(p[0], p[1], '0..1')
mult(p[-1], p[-2], '*')
verb('ghi', x + 3, ROW[3] - 20, 28)
# supplier - purchase order (right margin) and purchase order - edition (right margin, bottom channel)
near, far = COL[6] + CW + 10, COL[6] + CW + 44
edge(('sup', 'R', 44), ('po', 'R', 66), via=[(near, ROW[3] + 44), (near, ROW[1] + 66)])
text('1', COL[6] + CW + 1, ROW[3] + 45, 10, 15)
text('*', COL[6] + CW + 1, ROW[1] + 67, 10, 15)
verb('cấp', near + 3, ROW[2] + 40, 28)
edge(('po', 'R', 26), ('var', 'B', 55), via=[(far, ROW[1] + 26), (far, BOTTOM), (COL[4] + 55, BOTTOM)])
text('*', COL[6] + CW + 1, ROW[1] + 10, 10, 15)
text('*', COL[4] + 40, ROW[2] + BH + 2, 12, 15)
verb('đặt mua', COL[5] + 20, BOTTOM - 17, 80)

LEGEND = BOTTOM + 26
for x, dashed, label in ((COL[1], False, 'Liên kết trong cùng một service (bội số ở hai đầu)'),
                         (COL[4], True, 'Tham chiếu logic giữa hai service')):
    cells.append(f'<mxCell id="{new()}" style="endArrow=none;strokeColor=#000000;{"dashed=1;" if dashed else ""}" edge="1" parent="1">'
                 f'<mxGeometry relative="1" as="geometry"><mxPoint x="{x}" y="{LEGEND}" as="sourcePoint"/>'
                 f'<mxPoint x="{x + 40}" y="{LEGEND}" as="targetPoint"/></mxGeometry></mxCell>')
    text(label, x + 48, LEGEND - 9, 330, 18, 12, 'left')


def check():
    """Orthogonal routes, none through a class or on top of another. Returns (errors, crossings)."""
    errs, segs = [], []
    for a, b, pts in routes:
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            if abs(x0 - x1) > .6 and abs(y0 - y1) > .6:
                errs.append(f'{a}-{b} diagonal')
            s = (min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1))
            segs.append((a + '-' + b, s))
            for k, (_, bx, by, bw, bh) in boxes.items():
                if s[0] < bx + bw - 1 and bx + 1 < s[2] + .01 and s[1] < by + bh - 1 and by + 1 < s[3] + .01:
                    errs.append(f'{a}-{b} runs through {k}')
    cross = 0
    for i, (n, s) in enumerate(segs):
        for m, u in segs[i + 1:]:
            if n == m:
                continue
            for ax in (0, 1):
                o = 1 - ax
                if s[o + 2] - s[o] < .6 and u[o + 2] - u[o] < .6 and abs(s[o] - u[o]) < 8 \
                        and min(s[ax + 2], u[ax + 2]) - max(s[ax], u[ax]) > 3:
                    errs.append(f'stacked {n} / {m}')
            for h, v in ((s, u), (u, s)):
                if h[3] - h[1] < .6 and v[2] - v[0] < .6 and h[0] + 2 < v[0] < h[2] - 2 and v[1] + 2 < h[1] < v[3] - 2:
                    cross += 1
    return list(dict.fromkeys(errs)), cross


errors, crossings = check()
print('classes', len(boxes), 'relations', len(routes), 'crossings', crossings, 'errors', len(errors))
for e in errors:
    print('  ', e)
if errors:
    raise SystemExit(1)
document = ('<mxfile><diagram id="domain" name="Mô hình miền tổng quát"><mxGraphModel page="0"><root>'
            '<mxCell id="0"/><mxCell id="1" parent="0"/>' + ''.join(cells) + '</root></mxGraphModel></diagram></mxfile>')
with open(sys.argv[1], 'w', encoding='utf-8') as out:
    out.write(document)
