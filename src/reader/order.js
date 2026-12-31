// reading order: a piece continues a row when it starts where the row's last piece was heading
export function order(items) {
  const rows = [];
  for (const x of [...items].sort((a, b) => a.left[0] - b.left[0])) {
    let best = null, gap = Infinity;
    for (const r of rows) {
      const last = r[r.length - 1], dy = Math.abs(last.right[1] - x.left[1]);
      if (x.left[0] > last.right[0] - 0.5 * x.h && dy < 0.5 * Math.min(last.h, x.h) && dy < gap) { best = r; gap = dy; }
    }
    if (best) best.push(x); else rows.push([x]);
  }
  return rows.sort((a, b) => a[0].left[1] - b[0].left[1]).flat();
}
