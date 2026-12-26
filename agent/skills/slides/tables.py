"""A real table that can be changed in PowerPoint, with lines between the rows and nothing else."""
from pptx.enum.text import MSO_ANCHOR
from pptx.oxml.ns import qn
from pptx.util import Pt

from draw import BOTTOM, HAIR, INK, LEFT, WIDTH, TooLong, style
from fit import height_of, width_of

PAD = 9
SIDE = 14


def widths_for(columns):
    """Each column gets room for what is in it, but never so little that short words break."""
    wanted = [max(min(max(width_of(cell, 16) for cell in column), 380), max(width_of(word, 18, True) for cell in column for word in cell.split() or [""]) + 6) for column in columns]
    room = WIDTH - SIDE * len(columns)
    return [want * room / sum(wanted) for want in wanted]


def line_under(cell, color, thick):
    borders = cell._tc.get_or_add_tcPr()
    for side in ("a:lnL", "a:lnR", "a:lnT", "a:lnB"):
        line = borders.makeelement(qn(side), {"w": str(int(Pt(thick))) if side == "a:lnB" else "0"})
        if side == "a:lnB":
            fill = line.makeelement(qn("a:solidFill"), {})
            fill.append(fill.makeelement(qn("a:srgbClr"), {"val": color}))
            line.append(fill)
        else:
            line.append(line.makeelement(qn("a:noFill"), {}))
        borders.append(line)
    borders.append(borders.makeelement(qn("a:noFill"), {}))


def add_table(page, head, lines):
    everything = [head, *lines]
    widths = widths_for(list(zip(*everything)))
    room = BOTTOM - page.top

    def heights(size):
        found = [[height_of(cell or " ", size, width, row == 0 or column == 0) for column, (cell, width) in enumerate(zip(line, widths))] for row, line in enumerate(everything)]
        return None if any(None in line for line in found) else [max(line) + 2 * PAD for line in found]

    size = next((size for size in range(20, 12, -1) if heights(size) and sum(heights(size)) <= room), None)
    if size is None:
        raise TooLong("the table has too much in it. Use at most 8 words in a cell, or fewer rows.")
    tall = heights(size)
    # A small table spreads out a little, so the slide isn't empty under it.
    extra = min((room - sum(tall)) / len(tall), 14)
    frame = page.slide.shapes.add_table(len(everything), len(head), Pt(LEFT), Pt(page.top), Pt(WIDTH), Pt(sum(tall) + extra * len(tall)))
    table = frame.table
    for mark in ("firstRow", "bandRow"):
        table._tbl.tblPr.set(mark, "0")
    for index, width in enumerate(widths):
        table.columns[index].width = Pt(width + SIDE)
    for row, line in enumerate(everything):
        table.rows[row].height = Pt(tall[row] + extra)
        for column, words in enumerate(line):
            cell = table.cell(row, column)
            cell.margin_left, cell.margin_right, cell.margin_top, cell.margin_bottom = Pt(0), Pt(SIDE), Pt(PAD - 1), Pt(PAD - 1)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            style(cell.text_frame.paragraphs[0].add_run(), words, size, row == 0 or column == 0, page.accent if row == 0 else INK)
            line_under(cell, INK if row == 0 else HAIR, 1.25 if row == 0 else 0.75)
