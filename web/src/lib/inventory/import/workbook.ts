import * as XLSX from "xlsx"

/**
 * Reads an uploaded workbook in the browser. The file never leaves the tab
 * until the user has picked a sheet and confirmed — only the chosen sheet's
 * cells are sent on, as text.
 */

/** Rows beyond this are left out of one request; a bigger sheet is imported in passes. */
export const MAX_ROWS_PER_REQUEST = 2000

export interface SheetSummary {
  name: string
  /** Excel's own 1-based row number of the last row with content. */
  lastRow: number
  rows: number
  cols: number
  /** The first rows, for the picker's preview table. */
  preview: string[][]
  empty: boolean
}

export interface LoadedWorkbook {
  fileName: string
  /** Kept so a sheet can be extracted after the user picks one. */
  book: XLSX.WorkBook
  sheets: SheetSummary[]
}

export class WorkbookError extends Error {}

export async function readWorkbook(file: File): Promise<LoadedWorkbook> {
  let book: XLSX.WorkBook
  try {
    const buffer = await file.arrayBuffer()
    // cellDates so dates arrive as Date objects rather than serial numbers;
    // cellNF keeps the number format that `w` is rendered with.
    book = XLSX.read(buffer, { cellDates: true, cellNF: true, cellText: true })
  } catch (err) {
    throw new WorkbookError(
      err instanceof Error && /password|encrypt/i.test(err.message)
        ? "That workbook is password-protected. Save an unprotected copy and try again."
        : "That file could not be read as a spreadsheet. Export it as .xlsx or .csv and try again."
    )
  }

  if (!book.SheetNames.length) throw new WorkbookError("That workbook has no sheets.")

  const sheets = book.SheetNames.map((name) => summarize(book, name))
  return { fileName: file.name, book, sheets }
}

function summarize(book: XLSX.WorkBook, name: string): SheetSummary {
  const ws = book.Sheets[name]
  // Keys that don't start with "!" are cells; a sheet with none is empty
  // whatever its declared range says. Enumerating keys is far cheaper than
  // extracting every sheet of a large workbook just to find out.
  const hasCells = !!ws && Object.keys(ws).some((key) => !key.startsWith("!"))
  if (!ws?.["!ref"] || !hasCells) {
    return { name, lastRow: 0, rows: 0, cols: 0, preview: [], empty: true }
  }

  const range = XLSX.utils.decode_range(ws["!ref"])
  // The first rows with something in them — a sheet that starts with blank
  // spacer rows should still show a recognisable preview, and must not be
  // mistaken for an empty one.
  const head = extract(ws, { maxRows: 40 })
  const preview = head.rows.filter((r) => r.cells.some((c) => c)).slice(0, 5)

  return {
    name,
    lastRow: range.e.r + 1,
    rows: range.e.r - range.s.r + 1,
    cols: range.e.c - range.s.c + 1,
    preview: preview.map((r) => r.cells),
    empty: false,
  }
}

export interface GridRow {
  /** Excel's row number, so `source_rows` in the plan means something to a human. */
  n: number
  cells: string[]
}

export interface Grid {
  rows: GridRow[]
  cols: number
  /** Rows present in the sheet, before any cap was applied. */
  totalRows: number
  truncated: boolean
}

/**
 * Cell text for one sheet, in the sheet's own row numbering. Merged ranges are
 * filled with their top-left value: that is what a person sees in Excel, and
 * it keeps a merged header or a carried-down product name attached to every
 * row it covers.
 */
export function extract(
  ws: XLSX.WorkSheet,
  { maxRows = MAX_ROWS_PER_REQUEST }: { maxRows?: number } = {}
): Grid {
  if (!ws?.["!ref"]) return { rows: [], cols: 0, totalRows: 0, truncated: false }

  const range = XLSX.utils.decode_range(ws["!ref"])
  const totalRows = range.e.r - range.s.r + 1
  const lastRow = Math.min(range.e.r, range.s.r + maxRows - 1)

  const merged = new Map<string, string>()
  for (const m of ws["!merges"] ?? []) {
    const value = text(ws[XLSX.utils.encode_cell({ r: m.s.r, c: m.s.c })])
    if (!value) continue
    for (let r = m.s.r; r <= m.e.r; r++) {
      for (let c = m.s.c; c <= m.e.c; c++) merged.set(`${r}:${c}`, value)
    }
  }

  const rows: GridRow[] = []
  for (let r = range.s.r; r <= lastRow; r++) {
    const cells: string[] = []
    for (let c = range.s.c; c <= range.e.c; c++) {
      cells.push(merged.get(`${r}:${c}`) ?? text(ws[XLSX.utils.encode_cell({ r, c })]))
    }
    // Keep blank rows: they are evidence of where one block ends and the next
    // begins, and dropping them would break the row numbering.
    rows.push({ n: r + 1, cells })
  }

  // Trailing blank rows carry no such signal.
  while (rows.length && rows[rows.length - 1].cells.every((c) => !c)) rows.pop()

  const truncated = lastRow < range.e.r
  return {
    rows,
    cols: range.e.c - range.s.c + 1,
    // With nothing cut off, every row of content is here: report that rather
    // than the sheet's range, which counts trailing blanks and would read as
    // though rows had been withheld.
    totalRows: truncated ? totalRows : rows.length,
    truncated,
  }
}

function text(cell: XLSX.CellObject | undefined): string {
  if (!cell) return ""
  if (cell.t === "e") return `#ERROR(${cell.w ?? cell.v ?? ""})`
  if (cell.v instanceof Date) {
    // ISO day, not a locale rendering — the model should not have to guess
    // whether 03/04 is March or April.
    return cell.v.toISOString().slice(0, 10)
  }
  if (cell.w !== undefined) return String(cell.w).trim()
  if (cell.v === undefined || cell.v === null) return ""
  return String(cell.v).trim()
}

/**
 * The grid as the text sent to the model: a header line of spreadsheet column
 * letters, then one tab-separated line per row prefixed with its real row
 * number. Tabs and newlines inside a cell are escaped so one row is one line.
 */
export function gridToText(grid: Grid): string {
  const letters = Array.from({ length: grid.cols }, (_, i) => XLSX.utils.encode_col(i))
  const lines = [`row\t${letters.join("\t")}`]
  for (const row of grid.rows) {
    lines.push(`${row.n}\t${row.cells.map(escape).join("\t")}`)
  }
  return lines.join("\n")
}

const escape = (cell: string) => cell.replace(/\t/g, " ").replace(/\r?\n/g, " ⏎ ")

/**
 * Rough input size for the confirm step. Spreadsheet text is dense in short
 * tokens, so ~3.5 characters per token is closer than the usual 4.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.5)
}
