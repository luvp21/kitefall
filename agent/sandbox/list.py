"""Reads the rows of a sheet, a table in a document or a text file. Prints them as JSON."""
import csv, datetime, io, json, sys, zipfile
from xml.etree import ElementTree

MOST_ROWS, MOST_COLUMNS = 2000, 40

def plain(value):
    if value is None: return ""
    if isinstance(value, datetime.datetime): return value.date().isoformat() if value.time() == datetime.time(0) else value.isoformat(" ", "minutes")
    if isinstance(value, datetime.date): return value.isoformat()
    if isinstance(value, bool): return "Yes" if value else "No"
    # Excel keeps every number with decimals, so a roll number would turn into 12.0.
    if isinstance(value, float) and value.is_integer(): return str(int(value))
    return " ".join(str(value).split())

def from_sheet(path):
    import openpyxl
    book = openpyxl.load_workbook(path, data_only=True, read_only=False)
    sheets = [sheet for sheet in book.worksheets if sheet.sheet_state == "visible" and sheet.max_row > 1] or book.worksheets
    # Rows and columns that are hidden or filtered out are not part of what the user sees as their list.
    sheet = sheets[0]
    hidden = {index for index, letter in enumerate(openpyxl.utils.get_column_letter(n) for n in range(1, sheet.max_column + 1)) if sheet.column_dimensions[letter].hidden}
    return [[cell for index, cell in enumerate(row) if index not in hidden] for number, row in enumerate(sheet.iter_rows(values_only=True), 1) if not sheet.row_dimensions[number].hidden]

def from_text(path):
    raw = open(path, "rb").read()
    text = raw.decode("utf-8-sig") if not raw.startswith((b"\xff\xfe", b"\xfe\xff")) else raw.decode("utf-16")
    first = next((line for line in text.splitlines() if line.strip()), "")
    mark = max("\t,;|", key=first.count)
    return list(csv.reader(io.StringIO(text), delimiter=mark))

def from_word(path):
    import docx
    tables = docx.Document(path).tables
    return [[cell.text for cell in row.cells] for row in max(tables, key=lambda table: len(table.rows)).rows] if tables else []

def from_open_sheet(path):
    office, table, words = (f"{{urn:oasis:names:tc:opendocument:xmlns:{name}:1.0}}" for name in ("office", "table", "text"))
    sheet = ElementTree.fromstring(zipfile.ZipFile(path).read("content.xml")).find(f".//{table}table")
    rows = []
    for row in sheet.iter(f"{table}table-row"):
        cells = []
        for cell in row:
            said = cell.get(f"{office}date-value") or " ".join("".join(part.itertext()) for part in cell.iter(f"{words}p"))
            # Empty cells up to the edge of the sheet are written as one cell that repeats.
            cells += [said] * min(MOST_COLUMNS, int(cell.get(f"{table}number-columns-repeated", 1)))
        if any(cells): rows += [cells] * min(MOST_ROWS, int(row.get(f"{table}number-rows-repeated", 1)))
    return rows

path = sys.argv[1]
kind = path.rsplit(".", 1)[-1].lower()
rows = {"xlsx": from_sheet, "docx": from_word, "ods": from_open_sheet}.get(kind, from_text)(path)
rows = [[plain(cell) for cell in row[:MOST_COLUMNS]] for row in rows]
rows = [row for row in rows if any(row)][:MOST_ROWS]
json.dump(rows, open(sys.argv[2] + "/list.json", "w"), ensure_ascii=False)
