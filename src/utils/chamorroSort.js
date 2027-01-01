// CHamoru alphabetical order, following src/data/alphabet.js (I Atfabetu).
// CH and NG count as single letters; Å and Ñ are their own letters.
// c, j, q, v, w, x, z are included only for names and borrowed words.
const ORDER = [
  ' ', "'", 'a', 'á', 'å', 'b', 'c', 'ch', 'd', 'e', 'é', 'f', 'g', 'h', 'i', 'í', 'j', 'k',
  'l', 'm', 'n', 'ñ', 'ng', 'o', 'ó', 'p', 'q', 'r', 's', 't', 'u', 'ú', 'v', 'w', 'x',
  'y', 'z',
]
const RANK = new Map(ORDER.map((letter, i) => [letter, i]))

function clean(word) {
  return (word || '').normalize('NFC').toLowerCase().replace(/[’‘ʼ]/g, "'").trim()
}

function ranks(word) {
  return (clean(word).match(/ch|ng|./g) || [])
    .filter((letter) => RANK.has(letter))
    .map((letter) => RANK.get(letter))
}

export function compareChamorro(a, b) {
  const x = ranks(a)
  const y = ranks(b)
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] !== y[i]) return x[i] - y[i]
  }
  // Shorter word first when one word begins the other.
  return x.length - y.length || clean(a).localeCompare(clean(b))
}
