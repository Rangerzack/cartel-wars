/** "1.2.10" > "1.2.9": compare dotted versions number by number. Exported for the tests. */
export function olderThan(have: string, need: string) {
  const a = have.split('.').map(n => parseInt(n, 10) || 0), b = need.split('.').map(n => parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0, y = b[i] ?? 0
    if (x !== y) return x < y
  }
  return false
}
