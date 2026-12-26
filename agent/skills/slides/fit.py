"""Measures text with the real letters, so that nothing ends up on top of something else."""
import re
import subprocess
import sys
from functools import lru_cache
from pathlib import Path

from PIL import ImageFont

# Liberation has the same widths as Arial and Courier New, which every laptop has.
LATIN = {"sans": ("Arial", "Liberation Sans"), "code": ("Courier New", "Liberation Mono")}
SCRIPTS = [
    (r"[\u0900-\u097f]", "Noto Sans Devanagari"), (r"[\u0a80-\u0aff]", "Noto Sans Gujarati"), (r"[\u0980-\u09ff]", "Noto Sans Bengali"),
    (r"[\u0a00-\u0a7f]", "Noto Sans Gurmukhi"), (r"[\u0b00-\u0b7f]", "Noto Sans Oriya"), (r"[\u0b80-\u0bff]", "Noto Sans Tamil"),
    (r"[\u0c00-\u0c7f]", "Noto Sans Telugu"), (r"[\u0c80-\u0cff]", "Noto Sans Kannada"), (r"[\u0d00-\u0d7f]", "Noto Sans Malayalam"),
]
MAC_FONTS = Path("/System/Library/Fonts/Supplemental")
SCALE = 8
# Programs break lines a little differently, so a line is never filled to the last hair.
SPARE = 0.97


def script_font(text):
    """The font for an Indian script in the text, or None."""
    return next((font for letters, font in SCRIPTS if re.search(letters, text)), None)


@lru_cache(maxsize=None)
def font_file(family, is_bold):
    if sys.platform == "darwin":
        names = {"Liberation Sans": "Arial", "Liberation Mono": "Courier New"}
        path = MAC_FONTS / f"{names.get(family, family)}{' Bold' if is_bold else ''}.ttf"
        if path.exists():
            return str(path)
    asked = f"{family}:style={'Bold' if is_bold else 'Regular'}"
    return subprocess.run(["fc-match", "-f", "%{file}", asked], capture_output=True, text=True, check=True).stdout


@lru_cache(maxsize=None)
def loaded(family, is_bold, size):
    return ImageFont.truetype(font_file(family, is_bold), round(size * SCALE))


def line_height(text, size):
    """In points. Letters with signs above and below need more room."""
    return size * (1.5 if script_font(text) else 1.18)


def width_of(text, size, is_bold=False, kind="sans"):
    """In points."""
    family = script_font(text) or LATIN[kind][1]
    return loaded(family, is_bold, size).getlength(text) / SCALE


def lines_of(text, size, width, is_bold=False, kind="sans"):
    """How many lines the text takes, or None if one word alone is too wide."""
    room, count = width * SPARE, 0
    for part in text.split("\n"):
        count, line = count + 1, ""
        # A space that must not break stays inside its word.
        for word in re.split(r"[ \t]+", part.strip(" \t")):
            if width_of(word, size, is_bold, kind) > room:
                return None
            longer = f"{line} {word}".strip()
            if width_of(longer, size, is_bold, kind) <= room:
                line = longer
            else:
                count, line = count + 1, word
    return count


def height_of(text, size, width, is_bold=False, kind="sans"):
    lines = lines_of(text, size, width, is_bold, kind)
    return None if lines is None else lines * line_height(text, size)


def best_size(texts, width, height, biggest, smallest, is_bold=False, gap=0.0):
    """The largest size at which all texts fit under each other, or None. One size for all, so a slide never looks patched together."""
    for size in range(biggest, smallest - 1, -1):
        heights = [height_of(text, size, width, is_bold) for text in texts]
        if None not in heights and sum(heights) + gap * size * (len(texts) - 1) <= height:
            return size
    return None
