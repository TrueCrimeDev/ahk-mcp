/** Helpers that separate AutoHotkey v2 code from comments and string literals. */

/** Remove a trailing `;` comment (AHK: only at line start or after whitespace). */
export function stripComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '`') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === ';' && (i === 0 || /\s/.test(line[i - 1] ?? ''))) return line.slice(0, i);
  }
  return line;
}

/** Replace string literal contents with spaces so searches skip them, keeping columns. */
export function blankStrings(line: string): string {
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i] ?? '';
    if (quote) {
      if (ch === '`') {
        out += '  ';
        i++;
        continue;
      }
      if (ch === quote) {
        quote = null;
        out += ch;
        continue;
      }
      out += ' ';
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    out += ch;
  }
  return out;
}

/**
 * Split a script into lines with comments removed and string contents blanked, so
 * line-based checks only see code. The array has one entry per source line.
 */
export function codeLines(text: string): string[] {
  let inBlockComment = false;
  return text.split('\n').map(line => {
    if (!inBlockComment && !/^\s*\/\*/.test(line)) return blankStrings(stripComment(line));
    const end = line.indexOf('*/');
    inBlockComment = end === -1;
    return inBlockComment
      ? ''
      : ' '.repeat(end + 2) + blankStrings(stripComment(line.slice(end + 2)));
  });
}
