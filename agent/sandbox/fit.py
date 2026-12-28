"""Makes a copy of a picture or document that a website takes. Called with the file, a folder for the copy, and the rules as JSON.
Writes the copy as "fitted" and what was done to it as "about.json". The file itself is never changed."""
import io, json, subprocess, sys, tempfile
import numpy
import pypdfium2
from PIL import Image, ImageFilter, ImageOps, PngImagePlugin

path, out, rules = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
least, most, shape, target, about = rules["least"], rules["most"], rules["shape"], rules["to"], rules["about"]
Image.MAX_IMAGE_PIXELS = 200_000_000
WHITE = (255, 255, 255)
MOST_PAGES = 30
SMALLEST = 60  # A side shorter than this shows nothing any more.
STEP = 0.85
notes = []


class CannotFit(Exception):
    pass


def on_white(image):
    image = ImageOps.exif_transpose(image)
    if image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info:
        image = image.convert("RGBA")
        paper = Image.new("RGBA", image.size, (*WHITE, 255))
        paper.alpha_composite(image)
        image = paper
    return image.convert("RGB")


def draw(page, dpi):
    return page.render(scale=dpi / 72).to_pil().convert("RGB")


def ink_on_white(image):
    """A photographed signature lies in some shadow. The paper becomes white, and what is empty around the ink is cut away, never the ink itself."""
    small = image.resize((max(24, image.width // 16), max(24, image.height // 16)), Image.BOX)
    # The lightest spots nearby are the paper, also where a pen went over it.
    paper = small.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(5)).resize(image.size, Image.BICUBIC)
    share = numpy.asarray(image, dtype="float32") / numpy.maximum(numpy.asarray(paper, dtype="float32"), 1)
    clean = Image.fromarray((numpy.clip((share - 0.08) / 0.8, 0, 1) * 255).astype("uint8"))
    # Looked at in small, so that single specks don't count as ink.
    look = Image.fromarray(((share.mean(axis=2) < 0.72) * 255).astype("uint8"))
    look.thumbnail((600, 600), Image.BOX)
    box = look.point(lambda ink: 255 if ink > 40 else 0).getbbox()
    if not box:
        return clean
    grow = image.width / look.width
    left, top, right, bottom = (side * grow for side in box)
    room = max(4, (right - left) * 0.05)
    return clean.crop((max(0, int(left - room)), max(0, int(top - room)), min(image.width, int(right + room)), min(image.height, int(bottom + room))))


def shaped(image):
    if about == "signature":
        image = ink_on_white(image)
    if not shape:
        return image
    width, height, rule = shape["width"], shape["height"], shape["rule"]
    if rule == "most":
        image.thumbnail((width, height), Image.LANCZOS)
        return image
    if rule == "least":
        grow = max(width / image.width, height / image.height, 1)
        return image.resize((round(image.width * grow + 0.49), round(image.height * grow + 0.49)), Image.LANCZOS) if grow > 1 else image
    wanted, has = width / height, image.width / image.height
    if rule == "ratio":
        # Only the shape counts, so as much of the picture as possible is kept.
        inside = has > wanted if about == "photo" else has < wanted
        width, height = (round(image.height * wanted), image.height) if inside else (image.width, round(image.width / wanted))
    if abs(wanted - has) < 0.01:
        return image.resize((width, height), Image.LANCZOS)
    if about == "photo":
        notes.append("cut to the shape the site asks for")
        # The head is in the upper half of nearly every portrait.
        return ImageOps.fit(image, (width, height), Image.LANCZOS, centering=(0.5, 0.2))
    notes.append("white was added at the sides, and nothing was cut off")
    return ImageOps.pad(image, (width, height), Image.LANCZOS, color=WHITE)


def as_jpg(image, quality):
    data = io.BytesIO()
    image.save(data, "JPEG", quality=quality, optimize=True, subsampling=0 if quality > 90 else 2)
    return data.getvalue()


def as_webp(image, quality):
    data = io.BytesIO()
    image.save(data, "WEBP", quality=quality)
    return data.getvalue()


def as_pdf(image, quality):
    images = image if isinstance(image, list) else [image]
    data = io.BytesIO()
    images[0].save(data, "PDF", quality=quality, resolution=150, save_all=True, append_images=images[1:])
    return data.getvalue()


def as_png(image, quality):
    data = io.BytesIO()
    # Fewer colours are what quality is for a PNG.
    (image if quality > 90 else image.quantize(max(8, quality * 2))).save(data, "PNG", optimize=True)
    return data.getvalue()


def squeezed(image, save, can_shrink, lowest=35):
    """The best quality that is small enough. Only if that is not enough does the picture get smaller too."""
    while True:
        best = save(image, 92)
        if most is None or len(best) <= most:
            return image, best
        low, high, best = lowest, 91, None
        while low <= high:
            middle = (low + high) // 2
            data = save(image, middle)
            if len(data) <= most:
                best, low = data, middle + 1
            else:
                high = middle - 1
        if best:
            return image, best
        if not can_shrink:
            if lowest <= 8:
                raise CannotFit("even the lowest quality is too large at that many pixels")
            lowest = 8
            continue
        smaller = (round(image.width * STEP), round(image.height * STEP))
        if min(smaller) < SMALLEST:
            raise CannotFit("nothing could be read on a copy as small as that")
        image = image.resize(smaller, Image.LANCZOS)


def filled_up(image, data):
    """Some sites refuse files that are too small. First the quality goes up, then a remark nobody sees fills the rest."""
    if least is None or len(data) >= least:
        return data
    if target == "jpg":
        finer = as_jpg(image, 100)
        if len(finer) >= least and (most is None or len(finer) <= most):
            return finer
        data = finer if most is None or len(finer) <= most else data
        missing = least - len(data) + 64
        while missing > 0:
            part = min(missing, 60_000)
            data = data[:2] + b"\xff\xfe" + (part + 2).to_bytes(2, "big") + b" " * part + data[2:]
            missing -= part
    elif target == "png":
        again, remark = io.BytesIO(), PngImagePlugin.PngInfo()
        remark.add_text("Comment", " " * (least - len(data) + 64))
        Image.open(io.BytesIO(data)).save(again, "PNG", optimize=True, pnginfo=remark)
        data = again.getvalue()
    elif target == "pdf":
        data += b"\n%" + b" " * (least - len(data) + 64)
    if len(data) < least or (most is not None and len(data) > most):
        raise CannotFit("it is smaller than the site allows")
    return data


def lighter_pdf():
    """First only its pictures get lighter, so that its words stay words. Every page becomes a picture if that isn't enough."""
    for level in ("/ebook", "/screen"):
        with tempfile.NamedTemporaryFile(suffix=".pdf") as copy:
            try:
                done = subprocess.run(["gs", "-q", "-dSAFER", "-dBATCH", "-dNOPAUSE", "-sDEVICE=pdfwrite", f"-dPDFSETTINGS={level}", f"-sOutputFile={copy.name}", path], timeout=60, capture_output=True)
            except (FileNotFoundError, subprocess.TimeoutExpired):
                break
            data = copy.read()
            if done.returncode == 0 and data and len(data) <= most:
                notes.append("the pictures in it are a little less sharp")
                return data
    pages = pypdfium2.PdfDocument(path)
    if len(pages) > MOST_PAGES:
        raise CannotFit(f"it has {len(pages)} pages, which is too many for that size")
    for dpi, quality in ((130, 60), (110, 50), (90, 42), (72, 35)):
        data = as_pdf([draw(page, dpi) for page in pages], quality)
        if len(data) <= most:
            notes.append("every page is a picture now, so its words can't be searched or copied")
            return data
    raise CannotFit("its pages could not be read any more at that size")


def first_picture():
    if rules["from"] != "pdf":
        return on_white(Image.open(path))
    pages = pypdfium2.PdfDocument(path)
    if len(pages) > 1:
        notes.append(f"only the first of its {len(pages)} pages, as the site takes a picture here")
    return draw(pages[0], 200)


def fit():
    if rules["from"] == "pdf" and target == "pdf":
        with open(path, "rb") as source:
            data = source.read()
        return None, filled_up(None, data if most is None or len(data) <= most else lighter_pdf())
    image = first_picture() if target == "pdf" else shaped(first_picture())
    save = {"jpg": as_jpg, "png": as_png, "webp": as_webp, "pdf": as_pdf}[target]
    image, data = squeezed(image, save, not (shape and shape["rule"] in ("exact", "least")))
    return image, filled_up(image, data)


try:
    image, data = fit()
    with open(f"{out}/fitted", "wb") as copy:
        copy.write(data)
    told = {"width": image.width if image and target != "pdf" else None, "height": image.height if image and target != "pdf" else None, "notes": notes, "problem": None}
except CannotFit as why:
    told = {"width": None, "height": None, "notes": [], "problem": str(why)}
except (OSError, pypdfium2.PdfiumError, Image.DecompressionBombError):
    told = {"width": None, "height": None, "notes": [], "problem": "it could not be opened as a picture or a PDF"}
with open(f"{out}/about.json", "w") as file:
    json.dump(told, file)
