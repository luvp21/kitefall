"""One slide, and the few things that are ever put on it: text, lines and areas. Everything is in points."""
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Pt

from fit import LATIN, best_size, height_of, script_font

INK, SOFT, HAIR, PAPER, WHITE = "1C1C1A", "5E5C57", "CFCCC4", "FAF9F6", "FFFFFF"
LEFT, RIGHT, TOP, BOTTOM = 54, 906, 48, 486
WIDTH = RIGHT - LEFT
BODY_GAP = 30


def even(title):
    """Keeps the last two words together, so a title never ends in one lonely word."""
    before, space, last = title.rpartition(" ")
    return f"{before}\u00a0{last}" if space and " " in before and len(last) < 12 else title


class TooLong(Exception):
    """Says which text has to be shorter."""


def colour(value):
    return RGBColor.from_string(value)


def plain(shape):
    """Without the shadow that the default look of a file gives to lines and areas."""
    look = shape._element.find(qn("p:style"))
    if look is not None:
        shape._element.remove(look)
    return shape


def short(text, length=50):
    return text if len(text) <= length else f"{text[:length - 1]}…"


class Page:
    def __init__(self, deck, accent, number, is_full):
        self.slide = deck.slides.add_slide(deck.slide_layouts[6])
        self.accent, self.number, self.is_full = accent, number, is_full
        self.ink, self.soft = (WHITE, "F0EDE6") if is_full else (INK, SOFT)
        self.top = TOP
        fill = self.slide.background.fill
        fill.solid()
        fill.fore_color.rgb = colour(accent if is_full else PAPER)

    def text(self, words, left, top, width, size, height=None, is_bold=False, color=None, kind="sans", align="left", anchor="top"):
        """Puts text down and returns where it ends."""
        words = str(words).strip()
        needed = height_of(words, size, width, is_bold, kind)
        if needed is None or needed > (height or needed) + 0.5 or top + needed > 540:
            raise TooLong(f'“{short(words)}” is too long for its place. Use fewer or shorter words.')
        box = self.slide.shapes.add_textbox(Pt(left), Pt(top), Pt(width), Pt(height or needed))
        frame = box.text_frame
        frame.word_wrap = True
        frame.margin_left = frame.margin_right = frame.margin_top = frame.margin_bottom = 0
        frame.vertical_anchor = {"top": MSO_ANCHOR.TOP, "middle": MSO_ANCHOR.MIDDLE, "bottom": MSO_ANCHOR.BOTTOM}[anchor]
        for index, line in enumerate(words.split("\n")):
            paragraph = frame.paragraphs[0] if index == 0 else frame.add_paragraph()
            paragraph.alignment = {"left": PP_ALIGN.LEFT, "right": PP_ALIGN.RIGHT, "center": PP_ALIGN.CENTER}[align]
            style(paragraph.add_run(), line, size, is_bold, color or self.ink, kind)
        return top + needed

    def fitted(self, words, left, top, width, height, biggest, smallest, **how):
        """The same, as large as it fits."""
        size = best_size([str(words)], width, height, biggest, smallest, how.get("is_bold", False))
        if size is None:
            raise TooLong(f'“{short(str(words))}” is too long for its place. Use fewer or shorter words.')
        return self.text(words, left, top, width, size, **how)

    def heading(self, title):
        """Says the point of the slide. What comes under it starts at the same height on every slide."""
        self.fitted(even(str(title).strip()), LEFT, TOP, WIDTH, 80, 34, 26, is_bold=True)
        self.top = TOP + 80 + BODY_GAP

    def line(self, left, top, right, bottom, color=HAIR, thick=0.75):
        line = plain(self.slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Pt(left), Pt(top), Pt(right), Pt(bottom)))
        line.line.color.rgb = colour(color)
        line.line.width = Pt(thick)

    def area(self, left, top, width, height, color):
        area = plain(self.slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Pt(left), Pt(top), Pt(width), Pt(height)))
        area.fill.solid()
        area.fill.fore_color.rgb = colour(color)
        area.line.fill.background()
        return area

    def finish(self, asked):
        """The source, the number of the slide and what the speaker says."""
        if asked.get("source"):
            self.text(asked["source"], LEFT, 506, WIDTH - 90, 11, height=14, color=self.soft)
        if self.number > 1:
            self.text(str(self.number), RIGHT - 60, 506, 60, 11, color=self.soft, align="right")
        if asked.get("notes"):
            self.slide.notes_slide.notes_text_frame.text = str(asked["notes"])


def style(run, words, size, is_bold, color, kind="sans"):
    run.text = words
    run.font.size, run.font.bold, run.font.color.rgb = Pt(size), is_bold, colour(color)
    run.font.name = LATIN[kind][0]
    other = script_font(words)
    if other:
        # Office picks this one for the letters that Arial doesn't have.
        mark = run._r.get_or_add_rPr().makeelement(qn("a:cs"), {"typeface": other})
        run._r.get_or_add_rPr().append(mark)
