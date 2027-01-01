// CHamoru alphabetical order, following src/data/alphabet.js (I Atfabetu).
// CH and NG count as single letters; Å and Ñ are their own letters.
// c, j, q, v, w, x, z are included only for names and borrowed words.
const ORDER = [
  ' ', "'", 'a', 'å', 'b', 'c', 'ch', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k',
  'l', 'm', 'n', 'ñ', 'ng', 'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x',
  'y', 'z',
]
const RANK = new Map(ORDER.map((letter, i) => [letter, i]))
// Acute accents mark stress, so they sort with the plain vowel.
const PLAIN = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u' }

function clean(word) {
  return (word || '').normalize('NFC').toLowerCase().replace(/[’‘ʼ]/g, "'").trim()
}

function ranks(word) {
  const text = clean(word).replace(/[áéíóú]/g, (v) => PLAIN[v])
  return (text.match(/ch|ng|./g) || [])
    .filter((letter) => RANK.has(letter))
    .map((letter) => RANK.get(letter))
}

export function compareChamorro(a, b) {
  const x = ranks(a)
  const y = ranks(b)
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] !== y[i]) return x[i] - y[i]
  }
  // Shorter word first; if the letters match, the unaccented spelling first.
  return x.length - y.length || clean(a).localeCompare(clean(b))
}
