"""The kinds of slides. Each takes a page and what was asked for."""
from pathlib import Path

from PIL import Image
from pptx.util import Pt

from charts import add_chart
from draw import BOTTOM, HAIR, INK, LEFT, RIGHT, SOFT, TOP, WIDTH, TooLong
from fit import best_size, height_of, width_of
from tables import add_table

GAP = 36
# How far below its top a letter stands, for each point of its size.
ASCENT = 0.9


def between(items, least, most, what):
    if not isinstance(items, list) or not least <= len(items) <= most:
        raise TooLong(f"it needs {least} to {most} {what}, and has {len(items) if isinstance(items, list) else 0}. Split it into two slides if there are more.")
    return items


def title(page, asked):
    end = page.fitted(asked["title"], LEFT, 150, 760, 190, 60, 36, is_bold=True)
    if asked.get("subtitle"):
        page.fitted(asked["subtitle"], LEFT, end + 18, 680, 80, 24, 16, color=page.soft)


def statement(page, asked):
    end = page.fitted(asked["title"], LEFT, 130, 800, 230, 48, 30, is_bold=True)
    if asked.get("text"):
        page.fitted(asked["text"], LEFT, end + 20, 700, 100, 22, 16, color=page.soft)


def rows(page, items, top, bottom, first_width, head_color):
    """Rows with a line above each: what it is on the left, what there is to say on the right."""
    each = min((bottom - top) / len(items), 92)
    wide = WIDTH - first_width
    heads = min(best_size([head], first_width - 20, each - 30, 20, 12, True) or 0 for head, _ in items)
    size = next((size for size in range(24, 13, -1) if all((height_of(text, size, wide) or 999) <= each - 20 for _, text in items)), None)
    if heads == 0:
        raise TooLong("a head is too long. Use 1 to 3 words.")
    if size is None:
        worst = max(items, key=lambda item: len(item[1]))
        raise TooLong(f'“{worst[1][:50]}” is too long for a row. Use at most 14 words in each, or fewer rows.')
    # The two sides stand on the same line.
    heads = min(heads, size)
    for index, (head, text) in enumerate(items):
        y = top + index * each
        page.line(LEFT, y, RIGHT, y, HAIR if not page.is_full else page.soft)
        if head:
            page.text(head, LEFT, y + 12 + (size - heads) * ASCENT, first_width - 20, heads, is_bold=True, color=head_color)
        page.text(text, LEFT + first_width, y + 12, wide, size, height=each - 12)


def points(page, asked):
    page.heading(asked["title"])
    items = between(asked["points"], 2, 6, "points")
    if all(isinstance(item, dict) for item in items):
        pairs = [(str(item["head"]), str(item["text"])) for item in items]
        # Wide enough for the longest head on one line, so the texts line up close to them.
        longest = max(width_of(head, 18, True) for head, _ in pairs)
        rows(page, pairs, page.top, BOTTOM, max(150, min(longest + 40, 320)), page.accent)
    else:
        rows(page, [(str(index), str(item)) for index, item in enumerate(items, 1)], page.top, BOTTOM, 56, page.accent)


def closing(page, asked):
    page.heading(asked["title"])
    rows(page, [(str(index), str(item)) for index, item in enumerate(between(asked["points"], 2, 5, "points"), 1)], page.top, BOTTOM, 56, page.ink)


def compare(page, asked):
    page.heading(asked["title"])
    columns = between(asked["columns"], 2, 3, "columns")
    width = (WIDTH - GAP * (len(columns) - 1)) / len(columns)
    top = page.top + 48
    size = min((best_size([str(point) for point in between(column["points"], 1, 6, "points in a column")], width, BOTTOM - top - 14, 20, 14, gap=0.7) or 0) for column in columns)
    if size == 0:
        raise TooLong("the points in one of the columns are too long. Use at most 10 words in each, or fewer points.")
    for index, column in enumerate(columns):
        left = LEFT + index * (width + GAP)
        page.fitted(column["head"], left, page.top, width, 30, 24, 16, is_bold=True, color=page.accent)
        page.line(left, top - 8, left + width, top - 8, INK, 1.25)
        y = top + 6
        for point in column["points"]:
            y = page.text(point, left, y, width, size) + size * 0.7


def steps(page, asked):
    page.heading(asked["title"])
    items = between(asked["steps"], 3, 8, "steps")
    across = len(items) if len(items) <= 4 else -(-len(items) // 2)
    down = -(-len(items) // across)
    gap = 24
    width, high = (WIDTH - gap * (across - 1)) / across, (BOTTOM - page.top) / down
    names = min(best_size([str(item["name"])], width, 48, 20, 14, True) or 0 for item in items)
    size = min(best_size([str(item["text"])], width, min(high, 210) - 92, 18, 13) or 0 for item in items)
    if names == 0 or size == 0:
        raise TooLong(f"a step has too many words. Give each a name of 1 to 3 words and at most {12 if across > 3 else 18} words of text.")
    # Names on two lines push all texts down by the same amount.
    name_height = max(height_of(str(item["name"]), names, width, True) for item in items)
    for index, item in enumerate(items):
        left, top = LEFT + (index % across) * (width + gap), page.top + (index // across) * high
        is_last = index == len(items) - 1
        page.line(left, top, left + width + (0 if (index + 1) % across == 0 or is_last else gap), top, page.accent, 1.5)
        page.text(str(index + 1), left, top + 12, width, 16, is_bold=True, color=page.accent)
        page.text(item["name"], left, top + 36, width, names, is_bold=True)
        page.text(item["text"], left, top + 36 + name_height + 8, width, size, color=SOFT)


def number(page, asked):
    page.heading(asked["title"])
    end = page.fitted(asked["number"], LEFT, page.top, WIDTH, 190, 150, 60, is_bold=True, color=page.accent)
    page.fitted(asked["text"], LEFT, end + 12, 640, BOTTOM - end - 12, 26, 16)


def table(page, asked):
    page.heading(asked["title"])
    head, lines = between(asked["head"], 2, 6, "columns"), between(asked["rows"], 1, 9, "rows")
    if any(len(line) != len(head) for line in lines):
        raise TooLong(f"every row needs {len(head)} cells, like the head.")
    add_table(page, [str(cell) for cell in head], [[str(cell) for cell in line] for line in lines])


def chart(page, asked):
    page.heading(asked["title"])
    add_chart(page, asked)


def code(page, asked):
    page.heading(asked["title"])
    lines = str(asked["code"]).strip("\n").split("\n")
    has_text = bool(asked.get("text"))
    width = WIDTH * (0.58 if has_text else 1)
    longest = max(len(line) for line in lines)
    # Every letter of this font is 0.6 of its size wide.
    size = min(20, int((width - 40) / (0.62 * max(longest, 1))), int((BOTTOM - page.top - 32) / (1.2 * len(lines))))
    if size < 12:
        raise TooLong("the code is too long. Show at most 16 lines of 60 letters.")
    page.area(LEFT, page.top, width, min(BOTTOM - page.top, size * 1.2 * len(lines) + 40), "EFEDE7")
    # A space at the start of a line is kept only if it can't be broken.
    kept = "\n".join(line.replace(" ", "\u00a0") or "\u00a0" for line in lines)
    page.text(kept, LEFT + 20, page.top + 18, width - 20, size, kind="code")
    if has_text:
        page.fitted(asked["text"], LEFT + width + GAP, page.top, WIDTH - width - GAP, BOTTOM - page.top, 22, 14)


def picture(page, asked):
    page.heading(asked["title"])
    path = Path(asked["image"])
    if not path.is_file():
        raise TooLong(f"there is no picture at {path}.")
    has_text = bool(asked.get("text"))
    width, height = WIDTH * (0.6 if has_text else 1), BOTTOM - page.top
    with Image.open(path) as image:
        scale = min(width / image.width, height / image.height)
        page.slide.shapes.add_picture(str(path), Pt(LEFT), Pt(page.top), Pt(image.width * scale), Pt(image.height * scale))
        drawn = image.width * scale
    if has_text:
        page.fitted(asked["text"], LEFT + drawn + GAP, page.top, WIDTH - drawn - GAP, height, 22, 14)


KINDS = {"title": title, "points": points, "compare": compare, "steps": steps, "table": table, "chart": chart, "number": number, "statement": statement, "code": code, "picture": picture, "closing": closing}
