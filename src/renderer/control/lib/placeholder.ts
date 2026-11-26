/** 32-bit FNV-1a. */
export function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** Integer in [0, n) from a hash, re-mixed per `salt` so the picks are independent. */
function pick(h: number, salt: number, n: number): number {
  let x = Math.imul(h ^ (salt * 0x9e3779b9), 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  x ^= x >>> 16
  return (x >>> 0) % n
}

/** A CSS background that is stable for an id and distinct between ids: dusky glows over a deep wash. */
export function placeholderBackground(id: string): string {
  const h = hash(id)
  const hue = pick(h, 1, 360)
  const hue2 = (hue + 30 + pick(h, 2, 120)) % 360
  const hue3 = (hue + 180 + pick(h, 3, 60)) % 360
  const angle = pick(h, 4, 360)
  const [x1, y1] = [10 + pick(h, 5, 50), 10 + pick(h, 6, 50)]
  const [x2, y2] = [45 + pick(h, 7, 50), 40 + pick(h, 8, 55)]
  return [
    `radial-gradient(ellipse at ${x1}% ${y1}%, hsl(${hue2} 62% 64% / 0.75), transparent 52%)`,
    `radial-gradient(ellipse at ${x2}% ${y2}%, hsl(${hue3} 48% 52% / 0.5), transparent 48%)`,
    `linear-gradient(${angle}deg, hsl(${hue} 42% 16%), hsl(${hue2} 38% 28%))`
  ].join(', ')
}
