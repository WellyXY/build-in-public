// What the player of a video needs: it comes from the worker in parts. `EVERY`: Orca lets a page ask 120 times in 10 seconds.
export const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
export const whole = (b, type) => {
  const v = new DataView(b.buffer, b.byteOffset, b.length), four = at => String.fromCharCode(...b.subarray(at, at + 4))
  if (type === 'image/png') { for (let at = 8; at + 12 <= b.length; at += 12 + v.getUint32(at)) if (four(at + 4) === 'IEND') return true; return false }
  if (type === 'video/mp4') { let at = 0, moov = false; while (at + 8 <= b.length) { const n = v.getUint32(at), size = n === 1 && at + 16 <= b.length ? Number(v.getBigUint64(at + 8)) : n || b.length - at; if (size < 8) return false; moov ||= four(at + 4) === 'moov'; at += size } return moov && at === b.length }
  if (type === 'video/webm') return true // says nowhere how long it is; the page finds out when it opens it
  if (type === 'image/webp') return v.getUint32(4, true) + 8 <= b.length
  if (type === 'image/jpeg') {
    let at = 2
    while (at + 4 <= b.length && b[at] === 0xff && b[at + 1] !== 0xda) at += b[at + 1] === 0xff ? 1 : 2 + v.getUint16(at + 2) // up to where the picture itself begins: a small one in front has an end of its own
    for (; at + 1 < b.length; at++) if (b[at] === 0xff && b[at + 1] === 0xd9) return true
    return false
  }
  return b.at(-1) === 0x3b || b.lastIndexOf(0x3b) > b.length - 1024 // a GIF
}
export const nap = ms => new Promise(r => setTimeout(r, ms)), EVERY = 150 // Orca lets a plugin's pages ask 120 times in 10 seconds, and a long video must leave room for the rest
