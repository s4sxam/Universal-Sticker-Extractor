// Short, original Foley-style effects. No samples, network requests or music.
export function renderEffect(id) {
  const [, , kind, variant] = id.split('-').map(Number)
  const rate = 24000, size = rate * 1.25, out = Buffer.alloc(44 + 2 * size)
  out.write('RIFF')
  out.writeUInt32LE(36 + 2 * size, 4)
  out.write('WAVEfmt ', 8)
  out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20)
  out.writeUInt16LE(1, 22)
  out.writeUInt32LE(rate, 24)
  out.writeUInt32LE(rate * 2, 28)
  out.writeUInt16LE(2, 32)
  out.writeUInt16LE(16, 34)
  out.write('data', 36)
  out.writeUInt32LE(size * 2, 40)
  let seed = 3097 + kind, low = 0
  const wave = x => Math.sin(2 * Math.PI * x)
  for (let i = 0; i < size; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    low += (noise - low) * .14
    const t = i / rate * [1.45,.78,1.17,1][variant]
    const f = [1,.72,1.45,1][variant]
    const tone = cycles => wave(cycles * f)
    const exp = Math.exp
    const x = t % .11
    let s
    switch(kind) {
      case 0: s = (noise + tone(214*t) + .4 * tone(850*t)) * exp(-27*t); break
      case 1: s = tone(88*(1-exp(-12*t))+94*t)*exp(-6*t); break
      case 2: s = tone(300*t+3100*t*t)*exp(-22*t); break
      case 3: s = Math.sign(tone(114*t))*.6*exp(-2*t); break
      case 4: s = (.8*noise + .5*tone(523*x))*exp(-78*x)*exp(-3*t); break
      case 5: s = (low*3+.23*noise)*Math.sin(Math.PI*Math.min(1,t)); break
      case 6: s = (low*3+.38*tone(120*t+420*t*t))*exp(-32*(t-.4)**2); break
      case 7: s = tone(680*t+540*t*t)*exp(-14*t); break
      case 8: s = tone(156*t+1.7*wave(7*t)*exp(-4*t))*exp(-4*t); break
      case 9: s = (noise-low)*exp(-88*(t-.14)**2); break
      case 10: s = tone(155*(1-exp(-3*t)))*exp(-3*t); break
      default: s = (tone(180*t+4*wave(2*t))+.19*noise)*exp(-4*t)
    }
    const echo = variant===3 && i>=4800 ? out.readInt16LE(44+(i-4800)*2)*.42 : 0
    const fade = Math.min(1,i/40,(size-i)/1400)
    out.writeInt16LE(Math.round(Math.tanh(s+echo/18000)*19000*fade),44+i*2)
  }
  return out
}
