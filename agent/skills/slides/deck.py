"""Makes a presentation from a list of slides: python3 deck.py slides.json "Name.pptx" """
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))

from pptx import Presentation
from pptx.util import Pt

from draw import Page, TooLong
from kinds import KINDS

WIDE, HIGH = 960, 540  # In points, which is 13.33 by 7.5 inches.
ACCENTS = {"orange": "C8451B", "blue": "1F4FD8", "green": "1E6B45", "red": "B3261E", "violet": "5B3CC4", "teal": "0F6B73", "ink": "1C1C1A"}
MOST_SLIDES = 40


def read(path):
    try:
        asked = json.loads(Path(path).read_text("utf8"))
    except (OSError, ValueError) as cause:
        raise SystemExit(f"{path} can't be read as JSON: {cause}") from None
    slides = asked.get("slides") if isinstance(asked, dict) else None
    if not isinstance(slides, list) or not 1 <= len(slides) <= MOST_SLIDES:
        raise SystemExit(f'Give {{"accent": "blue", "slides": [...]}} with 1 to {MOST_SLIDES} slides.')
    return ACCENTS.get(asked.get("accent"), ACCENTS["orange"]), slides


def build(accent, slides):
    deck = Presentation()
    deck.slide_width, deck.slide_height = Pt(WIDE), Pt(HIGH)
    problems = []
    for number, asked in enumerate(slides, 1):
        kind = asked.get("kind") if isinstance(asked, dict) else None
        if kind not in KINDS:
            problems.append(f"Slide {number}: kind has to be one of {', '.join(KINDS)}.")
            continue
        page = Page(deck, accent, number, is_full=kind in ("title", "statement", "closing"))
        try:
            KINDS[kind](page, asked)
            page.finish(asked)
        except TooLong as cause:
            problems.append(f"Slide {number}: {cause}")
        except (KeyError, TypeError, ValueError, AttributeError) as cause:
            problems.append(f"Slide {number} ({kind}): {type(cause).__name__} {cause}. Look at how this kind is written.")
    return deck, problems


def main():
    if len(sys.argv) != 3 or not sys.argv[2].endswith(".pptx"):
        raise SystemExit('Use it like this: python3 deck.py slides.json "Name.pptx"')
    deck, problems = build(*read(sys.argv[1]))
    if problems:
        raise SystemExit("Nothing was saved. Put these right with edit_file and run it again:\n" + "\n".join(problems))
    deck.save(sys.argv[2])
    print(f"Saved {sys.argv[2]} with {len(deck.slides)} slides. All text was measured and fits, so there is nothing left to check in the layout.")


if __name__ == "__main__":
    main()
