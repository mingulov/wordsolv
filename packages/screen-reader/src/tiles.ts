// Finds the boards in a picture of the screen: tiles of one size, in one colour each, that form a grid.

/** RGBA pixels, like ImageData. */
export interface Raster { width: number; height: number; data: Uint8ClampedArray | Uint8Array }
export interface Tile { x: number; y: number; w: number; h: number; r: number; g: number; b: number }
type Rgb = readonly [number, number, number]

export const dist = (d: Raster['data'], i: number, r: number, g: number, b: number): number =>
  Math.max(Math.abs(d[i] - r), Math.abs(d[i + 1] - g), Math.abs(d[i + 2] - b))

/** Page background: the most common colour along the left and right edges, where no board ever is. */
export function pageColor(img: Raster): Rgb {
  const counts = new Map<number, number>()
  const m = Math.max(2, Math.round(img.width * 0.008))
  let best = 0, bestN = 0
  for (let y = 0; y < img.height; y += 2) for (const x of [1, m, img.width - 1 - m, img.width - 2]) {
    const i = (y * img.width + x) * 4
    const k = ((img.data[i] >> 2) << 12) | ((img.data[i + 1] >> 2) << 6) | (img.data[i + 2] >> 2)
    const n = (counts.get(k) ?? 0) + 1
    counts.set(k, n)
    if (n > bestN) { bestN = n; best = k }
  }
  return [((best >> 12) & 63) * 4 + 2, ((best >> 6) & 63) * 4 + 2, (best & 63) * 4 + 2]
}

/** Square-ish areas of one colour with a filled rim. Areas in the colour of the page are left out. */
export function findSquares(img: Raster, tol: number, page: Rgb): Tile[] {
  const { width: W, height: H, data: d } = img
  const seen = new Uint8Array(W * H)
  const stack: number[] = []
  const minSide = Math.max(11, Math.round(W / 70))
  const maxSide = Math.round(W / 3.2)
  const step = Math.max(2, minSide >> 2)
  const out: Tile[] = []
  let r0 = 0, g0 = 0, b0 = 0
  const same = (p: number): boolean => {
    const i = p * 4
    return Math.abs(d[i] - r0) <= tol && Math.abs(d[i + 1] - g0) <= tol && Math.abs(d[i + 2] - b0) <= tol
  }
  for (let sy = step; sy < H; sy += step) {
    for (let sx = step; sx < W; sx += step) {
      const s = sy * W + sx
      if (seen[s] || dist(d, s * 4, ...page) <= 6) continue // the page is by far the largest area: skipping it saves most of the time
      r0 = d[s * 4]; g0 = d[s * 4 + 1]; b0 = d[s * 4 + 2]
      let x0 = sx, x1 = sx, y0 = sy, y1 = sy, n = 0, sr = 0, sg = 0, sb = 0
      stack.push(s)
      while (stack.length > 0) {
        // Take the whole horizontal run at once, then look for runs above and below it.
        const p = stack.pop()!
        if (seen[p]) continue
        const y = Math.floor(p / W), first = y * W, last = first + W - 1
        let a = p, z = p
        while (a > first && !seen[a - 1] && same(a - 1)) a--
        while (z < last && !seen[z + 1] && same(z + 1)) z++
        for (let q = a; q <= z; q++) { seen[q] = 1; sr += d[q * 4]; sg += d[q * 4 + 1]; sb += d[q * 4 + 2] }
        n += z - a + 1
        if (a - first < x0) x0 = a - first
        if (z - first > x1) x1 = z - first
        if (y < y0) y0 = y
        if (y > y1) y1 = y
        for (const next of [y - 1, y + 1]) {
          if (next < 0 || next >= H) continue
          let inRun = false
          for (let q = a + (next - y) * W, end = z + (next - y) * W; q <= end; q++) {
            const ok = seen[q] === 0 && same(q)
            if (ok && !inRun) stack.push(q)
            inRun = ok
          }
        }
      }
      const w = x1 - x0 + 1, h = y1 - y0 + 1
      if (w < minSide || h < minSide || w > maxSide || h > maxSide) continue
      if (w / h > 1.9 || h / w > 1.25 || n < 0.42 * w * h) continue
      const t: Tile = { x: x0, y: y0, w, h, r: sr / n, g: sg / n, b: sb / n }
      if (rimFilled(img, t, tol)) out.push(t)
    }
  }
  return out
}

function rimFilled(img: Raster, t: Tile, tol: number): boolean {
  const inset = Math.max(1, Math.round(t.w * 0.05))
  let ok = 0, all = 0
  for (let k = 0.35; k <= 0.65; k += 0.03) { // only the middle of each side: tiles can be round
    const px = Math.round(t.x + t.w * k), py = Math.round(t.y + t.h * k)
    for (const [x, y] of [[px, t.y + inset], [px, t.y + t.h - 1 - inset], [t.x + inset, py], [t.x + t.w - 1 - inset, py]]) {
      all++
      if (dist(img.data, (y * img.width + x) * 4, t.r, t.g, t.b) <= tol + 8) ok++
    }
  }
  if (ok < all * 0.9) return false
  // A cell with a thick border is not a tile: a tile is also filled between its corners and the letter.
  const corners = [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]].filter(([fx, fy]) =>
    dist(img.data, (Math.round(t.y + (t.h - 1) * fy) * img.width + Math.round(t.x + (t.w - 1) * fx)) * 4, t.r, t.g, t.b) <= Math.min(tol, 20))
  return corners.length >= 3
}

// --- grid

const median = (v: number[]): number => [...v].sort((a, b) => a - b)[v.length >> 1]

function clusterAxis(v: number[], tol: number): number[] {
  const s = [...v].sort((a, b) => a - b)
  const out: number[][] = []
  for (const x of s) {
    const last = out[out.length - 1]
    if (last && x - last[last.length - 1] <= tol) last.push(x)
    else out.push([x])
  }
  return out.map(median)
}

/** Splits sorted line positions into groups wherever the gap is wider than the tile pitch. */
function splitGroups(lines: number[], side: number): number[][] {
  if (lines.length === 0) return []
  const gaps = lines.slice(1).map((x, i) => x - lines[i])
  const tight = gaps.filter((g) => g <= side * 1.45)
  if (tight.length === 0) return lines.map((l) => [l])
  const limit = median(tight) + Math.max(2.5, side * 0.08) // tiles are rounded to whole pixels, so their distances vary
  const groups: number[][] = [[lines[0]]]
  gaps.forEach((g, i) => (g <= limit ? groups[groups.length - 1].push(lines[i + 1]) : groups.push([lines[i + 1]])))
  return groups
}

export interface Grid {
  wordLength: number
  side: number
  /** boards[b][row][pos]; a board shows only the rows that were played on it */
  boards: Tile[][][]
}

const near = (t: Tile, c: Rgb, tol: number): boolean =>
  Math.max(Math.abs(t.r - c[0]), Math.abs(t.g - c[1]), Math.abs(t.b - c[2])) <= tol

/** The boards of the game: the most tiles of one size that form equal grids. */
export function assemble(img: Raster, squares: Tile[], page: Rgb, tol: number): Grid | null {
  const lettered = new Set(squares.filter((t) => hasGlyph(img, t)))
  let best: Grid | null = null, bestScore = 0
  const tried: Tile[] = []
  for (const seed of [...lettered].sort((a, b) => b.w - a.w)) {
    if (near(seed, page, 12) || tried.some((t) => Math.abs(t.w - seed.w) <= t.w * 0.04 && Math.abs(t.h - seed.h) <= t.h * 0.04)) continue
    tried.push(seed)
    for (const slack of [0.05, 0.12]) {
      const same = squares.filter((t) => Math.abs(t.w - seed.w) <= seed.w * slack && Math.abs(t.h - seed.h) <= seed.h * slack)
      // Cells without a letter show what "not played yet" looks like; a hint letter does not make such a cell played.
      const blank = same.filter((t) => !near(t, page, 12) && contrast(img, t) < FAINT)
      const empty: Rgb | null = blank.length >= 3 ? [median(blank.map((t) => t.r)), median(blank.map((t) => t.g)), median(blank.map((t) => t.b))] : null
      const coloured = (t: Tile): boolean => !near(t, page, 12) && !(empty && near(t, empty, 10))
      const letter = (t: Tile): boolean => lettered.has(t) || hasGlyph(img, t)
      const tiles = same.filter((t) => coloured(t) && letter(t))
      if (tiles.length < 4) continue
      const grid = gridOf(img, tiles, (row) => row.every(coloured) && row.filter(letter).length >= Math.ceil(row.length * 0.6), tol)
      if (!grid) continue
      const score = grid.boards.flat(2).length * Math.sqrt(grid.side)
      if (score > bestScore) { bestScore = score; best = grid }
    }
  }
  return best
}

function gridOf(img: Raster, tiles: Tile[], played: (row: Tile[]) => boolean, tol: number): Grid | null {
  const w = median(tiles.map((t) => t.w)), h = median(tiles.map((t) => t.h))
  const cx = (t: Tile): number => t.x + t.w / 2, cy = (t: Tile): number => t.y + t.h / 2
  const colGroups = splitGroups(clusterAxis(tiles.map(cx), w * 0.25), w)
  const L = colGroups[0].length
  if (L < 4 || L > 9 || colGroups.some((g) => g.length !== L)) return null
  const mineOf = (cg: number[]): Tile[] => tiles.filter((t) => cx(t) > cg[0] - w / 2 && cx(t) < cg[L - 1] + w / 2)
  /** The tiles around height `y`. We know where a missed one must be, so it is read from its position. */
  const rowAt = (cg: number[], mine: Tile[], y: number): Tile[] | null => {
    if (y < h / 2 || y > img.height - h / 2) return null
    const line = cg.map((x) => mine.find((t) => Math.abs(cx(t) - x) < w * 0.3 && Math.abs(cy(t) - y) < h * 0.35))
    const row = line.map((t, i) => t ?? sampleTile(img, cg[i] - w / 2, y - h / 2, w, h))
    const clear = line.filter(Boolean).length >= Math.ceil(L * 0.4) || row.every((t, i) => line[i] || rimFilled(img, t, tol))
    return clear && played(row) ? row : null
  }
  // Rows are lined up per board column: neighbouring boards may have rows of different height.
  const columns = colGroups.map((cg) => {
    const mine = mineOf(cg)
    return { cg, mine, ys: clusterAxis(mine.map(cy), h * 0.3).filter((y) => rowAt(cg, mine, y)) }
  })
  const steps = columns.flatMap(({ ys }) => ys.slice(1).map((y, i) => y - ys[i])).filter((d) => d <= h * 1.45)
  const pitch = steps.length > 0 ? median(steps) : h + (colGroups[0][1] - colGroups[0][0] - w)
  const slack = Math.max(2.5, h * 0.08)

  const found: { top: number; left: number; rows: Tile[][] }[] = []
  for (const { cg, mine, ys } of columns) {
    const taken: number[] = []
    const free = (y: number): boolean => !taken.some((other) => Math.abs(other - y) < h / 2)
    // A board can also begin next to one that was found.
    for (const start of [...ys, ...columns.flatMap((c) => c.ys)]) {
      const first = free(start) && rowAt(cg, mine, start)
      if (!first) continue
      const rows = [first]
      taken.push(start)
      // Walk up and down in steps of one row. A row that was not found, for example dark grey tiles on a black page
      // that blur into each other, is read from its position.
      for (const step of [-pitch, pitch]) {
        for (let y = start; ; ) {
          const expected = y + step
          if (!free(expected)) break
          const next = ys.find((other) => Math.abs(other - expected) < h * 0.35)
          if (next !== undefined && Math.abs(next - expected) > slack) break // the first row of the board below or above
          y = next ?? expected
          const row = rowAt(cg, mine, y)
          if (!row) break
          taken.push(y)
          if (step < 0) rows.unshift(row)
          else rows.push(row)
        }
      }
      found.push({ top: rows[0][0].y, left: cg[0], rows })
    }
  }
  if (found.length === 0) return null
  // Reading order: boards that start at about the same height belong to one line.
  const lines = clusterAxis(found.map((b) => b.top), h * 0.8)
  const line = (b: { top: number }): number => lines.reduce((m, y, i) => (Math.abs(y - b.top) < Math.abs(lines[m] - b.top) ? i : m), 0)
  found.sort((a, b) => line(a) - line(b) || a.left - b.left)
  return { wordLength: L, side: w, boards: found.map((b) => b.rows) }
}

function sampleTile(img: Raster, x: number, y: number, w: number, h: number): Tile {
  const rs: number[] = [], gs: number[] = [], bs: number[] = []
  for (let k = 0.15; k <= 0.85; k += 0.05) {
    for (const [fx, fy] of [[k, 0.09], [k, 0.91], [0.09, k], [0.91, k]]) {
      const i = (Math.round(y + h * fy) * img.width + Math.round(x + w * fx)) * 4
      rs.push(img.data[i]); gs.push(img.data[i + 1]); bs.push(img.data[i + 2])
    }
  }
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), r: median(rs), g: median(gs), b: median(bs) }
}

// --- is there a letter?

/** Compression noise stays below this contrast; grey letters on grey do not. */
const FAINT = 16

/** Strongest contrast inside the tile, ignoring the odd noisy pixel. */
export function contrast(img: Raster, t: Tile): number {
  const v: number[] = []
  for (let fy = 0.16; fy <= 0.84; fy += 0.034) for (let fx = 0.16; fx <= 0.84; fx += 0.034) {
    v.push(dist(img.data, (Math.round(t.y + (t.h - 1) * fy) * img.width + Math.round(t.x + (t.w - 1) * fx)) * 4, t.r, t.g, t.b))
  }
  v.sort((a, b) => b - a)
  return v[Math.floor(v.length * 0.02)]
}

function hasGlyph(img: Raster, t: Tile): boolean {
  const c = contrast(img, t)
  if (c < FAINT) return false
  let n = 0, all = 0
  for (let fy = 0.2; fy <= 0.8; fy += 0.04) for (let fx = 0.2; fx <= 0.8; fx += 0.04) {
    all++
    if (dist(img.data, (Math.round(t.y + t.h * fy) * img.width + Math.round(t.x + t.w * fx)) * 4, t.r, t.g, t.b) > c * 0.5) n++
  }
  return n >= all * 0.03 && n <= all * 0.7
}
