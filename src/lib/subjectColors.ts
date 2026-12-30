import { SUBJECT_TRADITIONAL_COLORS } from '../data/traditionalColors'

const rgb = (hex: string) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16))
const hex = (channels: number[]) => '#' + channels.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()
const mix = (color: string, target: number, amount: number) => hex(rgb(color).map((v) => v + (target - v) * amount))
const luminance = (color: string) => rgb(color).reduce((sum, value, i) => {
  const channel = value / 255
  return sum + (channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i]
}, 0)
export function colorContrast(foreground: string, background: string) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return (values[0] + .05) / (values[1] + .05)
}
/** Display-only derivation. Never writes, guesses catalog ownership, or changes stored colors. */
export function subjectColorTokens(color: string) {
  const main = /^#[0-9a-f]{6}$/i.test(color) ? color.toUpperCase() : '#707C74'
  const preset = Object.values(SUBJECT_TRADITIONAL_COLORS).find((entry) => entry.main === main)
  const background = preset && 'background' in preset ? preset.background : mix(main, 255, .82)
  let foreground = mix(main, 0, .25)
  for (let amount = .3; colorContrast(foreground, background) < 4.5 && amount <= 1; amount += .05) {
    foreground = mix(main, 0, amount)
  }
  const darkBackground = mix(main, 0, .75)
  let darkForeground = mix(main, 255, .55)
  for (let amount = .6; colorContrast(darkForeground, darkBackground) < 4.5 && amount <= 1; amount += .05) {
    darkForeground = mix(main, 255, amount)
  }
  return { main, foreground, background, darkForeground, darkBackground }
}
