/** One CSV row and the file line it starts on (1-based), for messages like "Line 43". */
export interface CsvRow {
  line: number;
  fields: string[];
}

export class CsvError extends Error {
  readonly line: number;

  constructor(line: number, message: string) {
    super(message);
    this.name = 'CsvError';
    this.line = line;
  }
}

/**
 * Reads CSV text. Quoted fields may hold commas, line breaks and doubled quotes ("").
 * Tolerates a byte order mark, CRLF line ends, spaces around fields (MyMoney writes a
 * space after the last quote of every line) and blank lines, which are skipped.
 * Throws CsvError only for a quote that is never closed.
 */
export function parseCsv(text: string): CsvRow[] {
  const src = text.startsWith('﻿') ? text.slice(1) : text;
  const rows: CsvRow[] = [];
  let line = 1;
  let i = 0;

  while (i < src.length) {
    const startLine = line;
    const fields: string[] = [];
    let blank = true;

    for (;;) {
      // Spaces before a field.
      while (src[i] === ' ' || src[i] === '\t') i++;
      let value = '';
      if (src[i] === '"') {
        blank = false;
        i++;
        for (;;) {
          if (i >= src.length) throw new CsvError(startLine, 'A quote is never closed');
          const ch = src[i];
          if (ch === '"') {
            if (src[i + 1] === '"') {
              value += '"';
              i += 2;
              continue;
            }
            i++;
            break;
          }
          if (ch === '\n') line++;
          value += ch;
          i++;
        }
        // Anything after the closing quote up to the comma or line end (MyMoney's space).
        while (i < src.length && src[i] !== ',' && src[i] !== '\n' && src[i] !== '\r') i++;
      } else {
        while (i < src.length && src[i] !== ',' && src[i] !== '\n' && src[i] !== '\r') {
          value += src[i];
          i++;
        }
        value = value.trim();
        if (value !== '') blank = false;
      }
      fields.push(value);

      if (src[i] === ',') {
        blank = false;
        i++;
        continue;
      }
      // Line end or the end of the text.
      if (src[i] === '\r') i++;
      if (src[i] === '\n') {
        i++;
        line++;
      }
      break;
    }

    if (!blank) rows.push({ line: startLine, fields });
  }
  return rows;
}

/** One field, always quoted; quotes inside are doubled. */
function quote(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

/** Writes rows with every field quoted, LF line ends and a final line end. */
export function writeCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => row.map(quote).join(',') + '\n').join('');
}
