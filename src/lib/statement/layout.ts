/** A piece of text from a PDF page with its position (PDF units, origin bottom-left). */
export interface TextItem {
  str: string;
  x0: number;
  x1: number;
  y: number;
  /** Font height */
  h: number;
  page: number;
}

export interface Line {
  page: number;
  y: number;
  h: number;
  /** Sorted left to right */
  items: TextItem[];
}

/** Group page items into visual lines, top to bottom, page by page. */
export function groupLines(items: TextItem[]): Line[] {
  const pages = [...new Set(items.map(i => i.page))].sort((a, b) => a - b);
  const lines: Line[] = [];
  for (const page of pages) {
    const onPage = items.filter(i => i.page === page && i.str.trim() !== '').sort((a, b) => b.y - a.y || a.x0 - b.x0);
    let cur: Line | null = null;
    for (const it of onPage) {
      const tol = Math.max(1.2, 0.45 * Math.max(it.h, cur?.h ?? 0, 1));
      if (cur && Math.abs(it.y - cur.y) <= tol) {
        cur.items.push(it);
        cur.h = Math.max(cur.h, it.h);
      } else {
        cur = {page, y: it.y, h: it.h, items: [it]};
        lines.push(cur);
      }
    }
  }
  for (const l of lines) l.items.sort((a, b) => a.x0 - b.x0);
  return lines;
}

/** Join items that sit next to each other into one string (a space where there is a gap). */
export function joinItems(items: TextItem[]): string {
  let out = '';
  let prev: TextItem | null = null;
  for (const it of [...items].sort((a, b) => a.x0 - b.x0)) {
    const s = it.str.replace(/\s+/g, ' ').trim();
    if (!s) continue;
    if (prev && it.x0 - prev.x1 > 0.12 * Math.max(it.h, prev.h, 1)) out += ' ';
    out += s;
    prev = it;
  }
  return out.trim();
}

export const lineText = (l: Line) => joinItems(l.items);

export interface Cell {
  text: string;
  x0: number;
  x1: number;
  /** Lowest baseline of the cell, so a two-line header keeps its position */
  y: number;
}

/**
 * Cluster items into cells by horizontal proximity, ignoring vertical position, so a header split
 * over two lines ("Closing" above "Balance") becomes one cell.
 */
export function clusterCells(items: TextItem[]): Cell[] {
  const sorted = [...items].filter(i => i.str.trim() !== '').sort((a, b) => a.x0 - b.x0);
  const groups: TextItem[][] = [];
  let end = -Infinity;
  for (const it of sorted) {
    const gap = 0.6 * Math.max(it.h, 1);
    const last = groups[groups.length - 1];
    if (last && it.x0 <= end + gap) {
      last.push(it);
      end = Math.max(end, it.x1);
    } else {
      groups.push([it]);
      end = it.x1;
    }
  }
  return groups.map(g => {
    const byLine = [...g].sort((a, b) => b.y - a.y || a.x0 - b.x0);
    const text = byLine
      .reduce<TextItem[][]>((rows, it) => {
        const row = rows[rows.length - 1];
        if (row && Math.abs(row[0].y - it.y) <= Math.max(1.2, 0.45 * it.h)) row.push(it);
        else rows.push([it]);
        return rows;
      }, [])
      .map(joinItems)
      .join(' ');
    return {text, x0: Math.min(...g.map(i => i.x0)), x1: Math.max(...g.map(i => i.x1)), y: Math.min(...g.map(i => i.y))};
  });
}
