"""Finds the empty places on a form, and writes in them. Runs inside the sandbox.

look SOURCE OUT TURN   puts base.pdf and form.json in OUT, and marked.pdf if pages are pictures
fill JOB TARGET MODE   writes the answers in JOB on the base.pdf that comes in, and prints the file and what didn't fit
"""
import importlib.util, io, json, os, subprocess, sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

DPI = 150
POINTS = 72 / DPI
MAX_PAGES = 10
MAX_PLACES = 300
A4_WIDTH = 595
FEW_LETTERS = 40
INK = (0.06, 0.16, 0.52)
BIGGEST, SMALLEST = 11, 6.5


# ---------- Pictures ----------
def ink_of(image):
    """Dark compared with what is around it, so a shadow over the page doesn't matter."""
    grey = image.convert("L")
    around = np.asarray(grey.filter(ImageFilter.BoxBlur(20)), dtype=np.int16)
    return np.asarray(grey, dtype=np.int16) < around - 22


def straighten(image):
    """Turns a page that was photographed or scanned at a slight angle."""
    small = image.convert("L")
    small.thumbnail((700, 700))
    dark = Image.fromarray((ink_of(small) * 255).astype(np.uint8))
    def sharpness(angle):
        rows = np.asarray(dark.rotate(angle, resample=Image.NEAREST), dtype=np.float32).sum(axis=1)
        return float(((rows[1:] - rows[:-1]) ** 2).sum())
    angle = max(np.arange(-6, 6.01, 0.5), key=sharpness)
    angle = max(np.arange(angle - 0.5, angle + 0.51, 0.1), key=sharpness)
    if abs(angle) < 0.15: return image
    # The edge is carried on outwards, as white corners would look like lines on the form.
    x, y = (int(side * abs(np.sin(np.radians(angle))) / 2) + 2 for side in (image.height, image.width))
    wide = Image.fromarray(np.pad(np.asarray(image), ((y, y), (x, x), (0, 0)), mode="edge"))
    return wide.rotate(float(angle), resample=Image.BICUBIC, fillcolor=(255, 255, 255))


def is_edge(grey, points, start, end):
    """Whether the brightness really jumps along this side. A shadow over the page only fades."""
    height, width = grey.shape
    middle = np.mean(points, axis=0)
    way = np.array([end[1] - start[1], start[0] - end[0]], dtype=float)
    way *= 5 / max(1, np.hypot(*way))
    if np.dot(way, middle - np.array(start)) < 0: way = -way
    steps = []
    for part in np.linspace(0.08, 0.92, 24):
        point = np.array(start) + part * (np.array(end) - np.array(start))
        (ix, iy), (ox, oy) = (point + way).astype(int), (point - way).astype(int)
        if 0 <= ox < width and 0 <= oy < height and 0 <= ix < width and 0 <= iy < height: steps.append(int(grey[iy, ix]) - int(grey[oy, ox]))
    return len(steps) < 8 or np.median(steps) >= 25


def paper_corners(image):
    """The corners of a sheet that was photographed on a darker table, or None if the picture is the page itself."""
    small = image.convert("L")
    small.thumbnail((400, 400))
    grey = np.asarray(small.filter(ImageFilter.MedianFilter(5)))
    counts = np.bincount(grey.ravel(), minlength=256).astype(float)
    # Otsu: the split that keeps dark and light furthest apart.
    below, sums = np.cumsum(counts), np.cumsum(counts * np.arange(256))
    with np.errstate(divide="ignore", invalid="ignore"): spread = (sums[-1] * below / below[-1] - sums) ** 2 / (below * (below[-1] - below))
    light = grey > int(np.nanargmax(np.where(np.isfinite(spread), spread, -1)))
    sheet = max(areas(light), key=lambda area: area[4], default=None)
    if not sheet or sheet[4] < 0.25 * light.size: return None
    ys, xs = np.nonzero(light[sheet[1]:sheet[3], sheet[0]:sheet[2]])
    xs, ys = xs + sheet[0], ys + sheet[1]
    points = [(int(xs[at]), int(ys[at])) for at in (np.argmin(xs + ys), np.argmax(ys - xs), np.argmax(xs + ys), np.argmax(xs - ys))]
    size = abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(points, points[1:] + points[:1]))) / 2
    height, width = light.shape
    at_edge = sum(x <= 2 or y <= 2 or x >= width - 3 or y >= height - 3 for x, y in points)
    if at_edge >= 3 or not 0.25 * light.size < size < 0.97 * light.size: return None
    # Only a clear outline counts. A wrong guess would cut off part of the form.
    outline = Image.new("L", (width, height))
    ImageDraw.Draw(outline).polygon(points, fill=255)
    inside = np.asarray(outline) > 0
    if (light & inside).sum() < 0.93 * inside.sum() or (light & ~inside).sum() > 0.04 * inside.sum(): return None
    if not all(is_edge(grey, points, a, b) for a, b in zip(points, points[1:] + points[:1])): return None
    scale = image.width / width
    return [(x * scale, y * scale) for x, y in points]


def flatten(image):
    """Lays a photographed sheet flat, and takes the shadow off the paper."""
    corners = paper_corners(image)
    if corners:
        (ax, ay), (bx, by), (cx, cy), (dx, dy) = corners
        w = int(max(np.hypot(dx - ax, dy - ay), np.hypot(cx - bx, cy - by)))
        h = int(max(np.hypot(bx - ax, by - ay), np.hypot(cx - dx, cy - dy)))
        rows, right = [], []
        for (x, y), (u, v) in zip(((0, 0), (0, h), (w, h), (w, 0)), corners):
            rows += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
            right += [u, v]
        image = image.transform((w, h), Image.PERSPECTIVE, np.linalg.solve(np.array(rows, float), np.array(right, float)).tolist(), Image.BICUBIC)
        edge = max(4, w // 150)
        image = image.crop((edge, edge, w - edge, h - edge))
    small = image.resize((max(1, image.width // 8), max(1, image.height // 8)))
    paper = small.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(12)).resize(image.size)
    light = np.maximum(np.asarray(paper, dtype=np.float32), 60)
    return Image.fromarray(np.clip(np.asarray(image, dtype=np.float32) / light * 250, 0, 255).astype(np.uint8))


# ---------- Lines and boxes ----------
def shifted(mask, by):
    moved = np.zeros_like(mask)
    if by > 0: moved[by:] = mask[:-by]
    else: moved[:by] = mask[-by:]
    return moved


def long_runs(ink, length, share=0.9):
    """The pixels in rows of at least this length. A little slope and small gaps are fine."""
    near = ink | shifted(ink, 1) | shifted(ink, -1)
    height, width = near.shape
    if width <= length: return np.zeros_like(ink)
    total = np.cumsum(np.pad(near.astype(np.int32), ((0, 0), (1, 0))), axis=1)
    full = (total[:, length:] - total[:, :-length] >= length * share).astype(np.int32)
    marks = np.zeros((height, width + 1), dtype=np.int32)
    marks[:, : width + 1 - length] += full
    marks[:, length:] -= full
    return (np.cumsum(marks, axis=1)[:, :width] > 0) & near


def thin_lines(ink, length):
    """Long rows that are not part of something solid, such as a dark heading."""
    runs = long_runs(ink, length)
    solid = long_runs(runs.T, 11, 1).T
    return runs & ~solid


def runs_of(row):
    edges = np.flatnonzero(np.diff(np.concatenate(([0], row.view(np.uint8), [0])).astype(np.int8)))
    return edges.reshape(-1, 2)


def areas(mask):
    """Every connected area, as (x0, y0, x1, y1, pixels)."""
    parent, boxes, above = [], [], []
    def root(one):
        while parent[one] != one:
            parent[one] = parent[parent[one]]
            one = parent[one]
        return one
    for y, row in enumerate(mask):
        now, start = [], 0
        for x0, x1 in runs_of(row):
            mine = None
            while start < len(above) and above[start][1] <= x0: start += 1
            for a0, a1, name in above[start:]:
                if a0 >= x1: break
                other = root(name)
                if mine is None: mine = other
                elif mine != other:
                    parent[other] = mine
                    a, b = boxes[mine], boxes[other]
                    boxes[mine] = [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3]), a[4] + b[4]]
            if mine is None:
                mine = len(parent)
                parent.append(mine)
                boxes.append([x0, y, x1, y + 1, 0])
            box = boxes[mine]
            boxes[mine] = [min(box[0], x0), box[1], max(box[2], x1), y + 1, box[4] + x1 - x0]
            now.append((x0, x1, mine))
        above = now
    return [tuple(int(value) for value in boxes[one]) for one in range(len(parent)) if parent[one] == one]


def tick_boxes(ink):
    """Small empty squares that stand on their own."""
    found = []
    for x0, y0, x1, y1, _ in areas(ink):
        w, h = x1 - x0, y1 - y0
        if not (13 <= w <= 48 and 13 <= h <= 48 and abs(w - h) <= 0.25 * max(w, h)): continue
        box = ink[y0:y1, x0:x1]
        sides = (box[:3].any(axis=0), box[-3:].any(axis=0), box[:, :3].any(axis=1), box[:, -3:].any(axis=1))
        # A letter such as D or O has round sides.
        if min(side.mean() for side in sides) >= 0.95 and all(corner.any() for corner in (box[:3, :3], box[:3, -3:], box[-3:, :3], box[-3:, -3:])) and box[5:-5, 5:-5].mean() < 0.04: found.append((x0, y0, x1, y1))
    return found


def widest_gap(columns):
    gaps = runs_of(~columns)
    return max(gaps, key=lambda gap: gap[1] - gap[0], default=None)


def dotted_lines(ink):
    """Rows of dots, as forms use them for writing on."""
    found = []
    thick = ink | shifted(ink, 1) | shifted(ink, -1)
    for y in range(8, len(ink) - 8):
        runs = runs_of(thick[y])
        if len(runs) < 10: continue
        start = 0
        for index in range(1, len(runs) + 1):
            is_dot = index < len(runs) and runs[index][1] - runs[index][0] <= 7 and 1 <= runs[index][0] - runs[index - 1][1] <= 14
            # Dots are evenly spaced, and letters in front of them are not.
            is_next = is_dot and (index - start < 2 or abs((runs[index][0] - runs[index - 1][0]) - (runs[index - 1][0] - runs[index - 2][0])) <= 2)
            if is_next: continue
            if index - start >= 10 and runs[start][1] - runs[start][0] <= 7:
                x0, x1 = int(runs[start][0]), int(runs[index - 1][1])
                if ink[y - 7, x0:x1].mean() < 0.02 and ink[y + 6, x0:x1].mean() < 0.02: found.append((x0, y, x1, y + 1))
            start = index - 1 if is_dot else index
    kept = []
    for x0, y0, x1, y1 in found:
        same = next((one for one in kept if y0 - one[3] <= 3 and x0 < one[2] and x1 > one[0]), None)
        if same: same[:] = [min(same[0], x0), same[1], max(same[2], x1), y1]
        else: kept.append([x0, y0, x1, y1])
    lines = []
    for one in sorted(kept, key=lambda box: (round(box[1] / 8), box[0])):
        last = lines[-1] if lines else None
        # A speck or a paler dot can break one line into pieces.
        if last and abs(last[1] - one[1]) <= 5 and one[0] - last[2] <= 45: last[2] = max(last[2], one[2])
        else: lines.append(list(one))
    return [tuple(one) for one in lines]


def find_places(image):
    """The places where something can be written. In pixels, from the top left."""
    ink, level = ink_of(image), np.asarray(image.convert("L"), dtype=np.int16)
    height, width = ink.shape
    across, down = thin_lines(ink, 60), thin_lines(ink.T, 22).T
    lines = across | down
    closed = lines | shifted(lines, 1) | shifted(lines, -1)
    closed = closed | shifted(closed.T, 1).T | shifted(closed.T, -1).T
    letters = ink & ~closed
    # Single specks are dirt from the scanner.
    near = letters.astype(np.int8)
    near = sum(np.roll(np.roll(near, a, 0), b, 1) for a in (-1, 0, 1) for b in (-1, 0, 1))
    letters = letters & (near >= 4)

    cells = []
    for x0, y0, x1, y1, pixels in areas(~closed):
        w, h = x1 - x0, y1 - y0
        if x0 <= 1 or y0 <= 1 or x1 >= width - 1 or y1 >= height - 1 or w < 12 or h < 12 or w * h > 0.5 * width * height: continue
        if pixels >= 0.85 * w * h: cells.append((x0, y0, x1, y1))
    def written(box, inset=2):
        x0, y0, x1, y1 = box
        return letters[y0 + inset:y1 - inset, x0 + inset:x1 - inset]
    is_empty = {box: written(box).sum() <= max(6, 0.002 * (box[2] - box[0]) * (box[3] - box[1])) for box in cells}

    places, small = [], []
    for box in cells:
        x0, y0, x1, y1 = box
        w, h = x1 - x0, y1 - y0
        if is_empty[box]:
            if w <= 52 and h <= 60: small.append(box)
            elif h >= 18: places.append({"kind": "cell", "box": box})
            continue
        beside = [other for other in cells if other != box and is_empty[other] and min(y1, other[3]) - max(y0, other[1]) > 0.6 * min(h, other[3] - other[1])]
        if beside or h < 24: continue
        content = written(box)
        last_column, last_row = int(np.flatnonzero(content.any(axis=0))[-1]) + 2, int(np.flatnonzero(content.any(axis=1))[-1]) + 2
        if h - last_row >= 40 and w >= 150: places.append({"kind": "cell", "box": (x0, y0 + last_row + 4, x1, y1)})
        elif w - last_column >= 110 and h <= 100: places.append({"kind": "cell", "box": (x0 + last_column + 8, y0, x1, y1)})

    small.sort(key=lambda box: (round(box[1] / 12), box[0]))
    groups = []
    for box in small:
        last = groups[-1][-1] if groups else None
        if last and abs(last[1] - box[1]) <= 6 and 0 <= box[0] - last[2] <= 10 and abs((box[2] - box[0]) - (last[2] - last[0])) <= 0.3 * (last[2] - last[0]) + 2: groups[-1].append(box)
        else: groups.append([box])
    for group in groups:
        if len(group) > 1: places.append({"kind": "letters", "box": (group[0][0], min(box[1] for box in group), group[-1][2], max(box[3] for box in group)), "cells": [(box[0], box[2]) for box in group]})
        else: places.append({"kind": "tick" if group[0][2] - group[0][0] <= 1.5 * (group[0][3] - group[0][1]) else "cell", "box": group[0]})

    taken = [place["box"] for place in places]
    places += [{"kind": "tick", "box": box} for box in tick_boxes(ink) if not any(box[0] < other[2] and box[2] > other[0] and box[1] < other[3] and box[3] > other[1] for other in taken)]

    rules = [box[:4] for box in areas(across) if box[2] - box[0] >= 60 and box[3] - box[1] <= 10] + dotted_lines(ink & ~closed)
    for x0, y0, x1, y1 in rules:
        is_border = any(min(x1, c[2]) - max(x0, c[0]) > 0.5 * min(x1 - x0, c[2] - c[0]) and (abs(c[1] - y1) <= 8 or abs(c[3] - y0) <= 8) for c in cells)
        if is_border or y0 < 32 or y1 + 9 > height: continue
        # The edge of the sheet has paper on one side only. A line to write on has it on both.
        if abs(np.median(level[y0 - 9:y0 - 3, x0:x1]) - np.median(level[y1 + 3:y1 + 9, x0:x1])) > 8: continue
        gap = widest_gap(letters[y0 - 28:y0 - 3, x0:x1].any(axis=0))
        if gap is None or gap[1] - gap[0] < 45: continue
        places.append({"kind": "line", "box": (x0 + int(gap[0]), y0 - 32, x0 + int(gap[1]), y0)})
    return places


# ---------- Reading the form ----------
def numbered(pages):
    """Gives every place a number, from the top of the first page to the bottom of the last."""
    places = sorted(((index, place) for index, page in enumerate(pages) for place in page["places"]), key=lambda item: (item[0], round(item[1]["box"][3] / 6), item[1]["box"][0]))
    for number, (index, place) in enumerate(places, 1): place.update(n=number, page=index)
    return [place for _, place in places]


def with_numbers(image, width, places):
    """The page with its number in every empty place, so the words around it say what belongs there."""
    marked, scale = image.copy(), image.width / width
    draw = ImageDraw.Draw(marked)
    for place in places:
        x0, y0, x1, y1 = (value * scale for value in place["box"])
        size = min(11 * scale, max(7 * scale, (y1 - y0) * 0.8))
        font = ImageFont.truetype(plain_font(), int(size))
        text = f"[{place['n']}]"
        # Without its frame, the number reads like any other word.
        edge = 2.5 * scale
        if place["kind"] in ("letters", "tick"): draw.rectangle((x0 - edge, y0 - edge, x1 + edge, y1 + edge), fill="white")
        # A tick box is smaller than its number, which may only cover what is left of it.
        if place["kind"] == "tick": draw.text((x1, (y0 + y1) / 2), text, font=font, fill="black", anchor="rm")
        else: draw.text((x0 + 3 * scale, min((y0 + y1) / 2, y0 + 12 * scale)), text, font=font, fill="black", anchor="lm")
    return marked


def in_rows(page):
    """What a typed page says, line by line, with the numbers in the empty places."""
    marks = []
    for place in page["places"]:
        x0, y0, x1, y1 = place["box"]
        middle = y1 - 4 if place["kind"] == "line" else (y0 + y1) / 2 if y1 - y0 < 30 else y0 + 10
        # A tall answer goes with the first line of what it answers.
        beside = [word["box"] for word in page["words"] if word["box"][2] <= x0 + 2 and x0 - word["box"][2] < 160 and y0 - 2 <= (word["box"][1] + word["box"][3]) / 2 <= y1]
        if y1 - y0 >= 30 and beside: middle = min((box[1] + box[3]) / 2 for box in beside)
        marks.append((middle, x0, f"[{place['n']}]"))
    parts = sorted([((word["box"][1] + word["box"][3]) / 2, word["box"][0], word["text"]) for word in page["words"] if word["text"].strip("._…")] + marks)
    rows = []
    for middle, left, text in parts:
        if rows and middle - rows[-1][0] <= 6: rows[-1][1].append((left, text))
        else: rows.append((middle, [(left, text)]))
    return "\n".join(" ".join(text for _, text in sorted(row)) for _, row in rows)


def plain_font():
    return os.path.join(os.path.dirname(importlib.util.find_spec("matplotlib").origin), "mpl-data/fonts/ttf/DejaVuSans.ttf")


def in_points(box): return [round(value * POINTS, 1) for value in box]


def fields_of(page, height):
    """The fields of a PDF that was made to be filled in."""
    found = []
    for item in page.get("/Annots") or []:
        item = item.get_object()
        if item.get("/Subtype") != "/Widget": continue
        parent = item.get("/Parent").get_object() if item.get("/Parent") else {}
        def of(key): return item.get(key, parent.get(key))
        kind, flags = of("/FT"), int(of("/Ff") or 0)
        if kind not in ("/Tx", "/Btn", "/Ch") or flags & 1 or (kind == "/Btn" and flags & 65536): continue
        names = [str(part) for part in (parent.get("/T"), item.get("/T")) if part]
        x0, y0, x1, y1 = (float(value) for value in item["/Rect"])
        place = {"kind": "field", "box": [min(x0, x1), height - max(y0, y1), max(x0, x1), height - min(y0, y1)], "field": ".".join(names), "hint": str(of("/TU") or "")}
        if kind == "/Btn":
            states = [str(state) for state in ((item.get("/AP") or {}).get("/N") or {}).keys() if state != "/Off"]
            place.update(kind="tick", state=states[0] if states else "/Yes")
        if kind == "/Ch": place["options"] = [str(option[1] if isinstance(option, list) else option) for option in of("/Opt") or []][:40]
        found.append(place)
    return found


def page_from(image, writer, width):
    """A PDF page that is one picture."""
    from pypdf import PdfReader
    data = io.BytesIO()
    image.save(data, "PDF", resolution=image.width / width * 72, quality=88)
    writer.add_page(PdfReader(data).pages[0])


def look(source, out, turn):
    import pdfplumber
    import pypdfium2
    from pypdf import PdfReader, PdfWriter, Transformation
    from pypdf.generic import RectangleObject
    Image.init()
    writer, pictures, base = PdfWriter(), {}, out + "/base.pdf"
    def scanned(image, width):
        image = straighten(flatten(image.rotate(-turn, expand=True)))
        pictures[len(writer.pages)] = image
        page_from(image, writer, width)

    all_pages, is_fillable = 1, False
    if source.lower().endswith(".pdf"):
        reader, drawn = PdfReader(source), pypdfium2.PdfDocument(source)
        all_pages = len(reader.pages)
        is_fillable = any(fields_of(page, 0) for page in reader.pages[:MAX_PAGES])
        if is_fillable: writer.append(reader)
        else:
            with pdfplumber.open(source) as text:
                for index, page in enumerate(reader.pages[:MAX_PAGES]):
                    contents = page.get_contents()
                    has_picture = contents is not None and any(step in (b"Do", b"INLINE IMAGE") for _, step in contents.operations)
                    if len((text.pages[index].extract_text() or "").replace(" ", "")) < FEW_LETTERS and has_picture:
                        image = drawn[index].render(scale=200 / 72).to_pil().convert("RGB")
                        scanned(image, (image.height if turn % 180 else image.width) * 72 / 200)
                        continue
                    if page.rotation: page.transfer_rotation_to_content()
                    left, bottom, w, h = float(page.cropbox.left), float(page.cropbox.bottom), float(page.cropbox.width), float(page.cropbox.height)
                    if left or bottom: page.add_transformation(Transformation().translate(-left, -bottom))
                    for kind in ("mediabox", "cropbox", "trimbox", "bleedbox", "artbox"): setattr(page, kind, RectangleObject((0, 0, w, h)))
                    writer.add_page(page)
    else:
        image = ImageOps.exif_transpose(Image.open(source)).convert("RGB")
        image.thumbnail((3000, 3000))
        scanned(image, A4_WIDTH)
    writer.write(base)

    pages, reader, drawn = [], PdfReader(base), pypdfium2.PdfDocument(base)
    with pdfplumber.open(base) as text:
        for index, page in enumerate(reader.pages[:MAX_PAGES]):
            width, height = float(page.mediabox.width), float(page.mediabox.height)
            words = [] if index in pictures else [{"text": word["text"], "box": [round(float(word[key]), 1) for key in ("x0", "top", "x1", "bottom")]} for word in text.pages[index].extract_words(use_text_flow=False, keep_blank_chars=False)]
            if is_fillable: places = fields_of(page, height)
            else:
                found = find_places(drawn[index].render(scale=DPI / 72).to_pil().convert("RGB"))
                places = [{**place, "box": in_points(place["box"]), **({"cells": [in_points(cell) for cell in place["cells"]]} if "cells" in place else {})} for place in found]
            pages.append({"width": width, "height": height, "words": words, "places": places[:MAX_PLACES]})
    places, marked = numbered(pages), PdfWriter()
    for index, image in pictures.items(): page_from(with_numbers(image, pages[index]["width"], pages[index]["places"]), marked, pages[index]["width"])
    if pictures: marked.write(out + "/marked.pdf")
    # A page that is a picture has no text yet. Somebody has to read marked.pdf for that.
    said = [None if index in pictures else in_rows(page) for index, page in enumerate(pages)]
    with open(out + "/form.json", "w") as file: json.dump({"all": all_pages, "pages": [{"width": page["width"], "height": page["height"], "text": text} for page, text in zip(pages, said)], "places": places}, file)


# ---------- Writing ----------
LANGUAGES = ((0x0900, "hi"), (0x0980, "bn"), (0x0A00, "pa"), (0x0A80, "gu"), (0x0B00, "or"), (0x0B80, "ta"), (0x0C00, "te"), (0x0C80, "kn"), (0x0D00, "ml"), (0x0D80, None))


def script_font(text):
    """A font for letters that have to be joined, or None for plain ones."""
    first = next((ord(letter) for letter in text if 0x0900 <= ord(letter) < 0x0D80 or 0x0600 <= ord(letter) < 0x0700), None)
    if first is None: return None
    language = "ur" if first < 0x0900 else next(name for (start, name), (end, _) in zip(LANGUAGES, LANGUAGES[1:]) if start <= first < end)
    try: found = subprocess.run(["fc-match", "-f", "%{file}|%{lang}", f":lang={language}"], capture_output=True, text=True).stdout
    except FileNotFoundError: found = ""
    file, *languages = found.split("|")
    if language not in languages: raise ValueError("there is no font for these letters on this laptop")
    return file


def wrapped(text, width, measure):
    lines = [""]
    for word in text.split():
        longer = f"{lines[-1]} {word}".strip()
        if measure(longer) <= width or not lines[-1]: lines[-1] = longer
        else: lines.append(word)
    return lines


def write(canvas, height, place, text):
    """Writes one answer. Fails if it can't be made to fit."""
    from reportlab.lib.utils import ImageReader
    from reportlab.pdfbase.pdfmetrics import stringWidth
    x0, top, x1, bottom = place["box"]
    canvas.setFillColorRGB(*INK)
    canvas.setStrokeColorRGB(*INK)
    if place["kind"] == "tick":
        w, h = x1 - x0, bottom - top
        canvas.setLineWidth(max(1.1, w * 0.12))
        canvas.lines([(x0 + w * 0.2, height - top - h * 0.55, x0 + w * 0.42, height - top - h * 0.8), (x0 + w * 0.42, height - top - h * 0.8, x0 + w * 0.85, height - top - h * 0.18)])
        return
    font = script_font(text)
    if place["kind"] == "letters":
        if font: raise ValueError("these boxes take plain letters and numbers only")
        cells = place["cells"]
        letters = text if len(text) <= len(cells) else "".join(letter for letter in text if letter.isalnum())
        if len(letters) > len(cells): raise ValueError(f"there are only {len(cells)} boxes")
        size = min(BIGGEST + 1, (bottom - top) * 0.7, min(b - a for a, b in cells) * 1.1)
        canvas.setFont("Ink", size)
        for letter, (a, b) in zip(letters.upper(), cells): canvas.drawCentredString((a + b) / 2, height - (top + bottom) / 2 - size * 0.35, letter)
        return
    room, tall, pad = x1 - x0 - 5, bottom - top, 3
    def measure_at(size):
        if not font: return lambda line: stringWidth(line, "Ink", size)
        drawn = ImageFont.truetype(font, 100)
        return lambda line: drawn.getlength(line) * size / 100
    # One line if it can stay readable, and more lines only where there is height for them.
    size, lines = min(BIGGEST, max(SMALLEST, tall * 0.72)), None
    while size >= SMALLEST:
        measure = measure_at(size)
        tried = [text] if measure(text) <= room else wrapped(text, room, measure)
        if len(tried) == 1 and measure(tried[0]) <= room or len(tried) > 1 and all(measure(line) <= room for line in tried) and len(tried) * size * 1.25 <= tall - 2:
            lines = tried
            break
        size -= 0.5
    if lines is None: raise ValueError(f"it is too long, about {int(room / (SMALLEST * 0.56)) * max(1, int((tall - 2) / (SMALLEST * 1.25)))} letters fit")
    for index, line in enumerate(lines):
        if len(lines) > 1: base = top + 2 + size * (0.95 + 1.25 * index)
        else: base = bottom - 3.2 if place["kind"] == "line" else top + min(tall / 2, 16) + size * 0.35
        if not font:
            canvas.setFont("Ink", size)
            canvas.drawString(x0 + pad, height - base, line)
            continue
        scale = 8
        drawn = ImageFont.truetype(font, int(size * scale))
        w, h = int(drawn.getlength(line)) + 2 * scale, int(size * 2 * scale)
        picture = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        ImageDraw.Draw(picture).text((scale, h * 0.68), line, font=drawn, anchor="ls", fill=tuple(int(part * 255) for part in INK) + (255,))
        canvas.drawImage(ImageReader(picture), x0 + pad - 1, height - base - h * 0.32 / scale, w / scale, h / scale, mask="auto")


def free_name(target):
    """Never writes over a file that was there before."""
    name, number = target, 1
    while os.path.exists(name):
        number += 1
        name = f"{target[:-4]} {number}.pdf"
    return name


def fill(job, target, mode):
    from pypdf import PdfReader, PdfWriter
    from pypdf.generic import NameObject
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.pdfgen.canvas import Canvas
    pdfmetrics.registerFont(TTFont("Ink", plain_font()))
    answers = json.loads(job)
    writer, problems = PdfWriter(clone_from=PdfReader(io.BytesIO(sys.stdin.buffer.read()))), []
    if mode == "new": target = free_name(target)
    for index, page in enumerate(writer.pages):
        mine = [answer for answer in answers if answer["place"]["page"] == index]
        if not mine: continue
        data, height = io.BytesIO(), float(page.mediabox.height)
        canvas = Canvas(data, pagesize=(float(page.mediabox.width), height))
        for answer in mine:
            place = answer["place"]
            try:
                if not place.get("field"): write(canvas, height, place, answer["text"])
                elif place.get("options") and answer["text"] not in place["options"]: raise ValueError(f"it has to be one of: {', '.join(place['options'])}")
                else: writer.update_page_form_field_values(page, {place["field"]: NameObject(place["state"]) if place["kind"] == "tick" else answer["text"]}, auto_regenerate=False)
            except ValueError as cause: problems.append({"n": place["n"], "why": str(cause)})
        canvas.showPage()
        canvas.save()
        page.merge_page(PdfReader(data).pages[0])
    os.makedirs(os.path.dirname(target), exist_ok=True)
    writer.write(target)
    print("\n" + json.dumps({"file": os.path.basename(target), "problems": problems}))


if __name__ == "__main__":
    if sys.argv[1] == "look": look(sys.argv[2], sys.argv[3], int(sys.argv[4]))
    else: fill(*sys.argv[2:5])
