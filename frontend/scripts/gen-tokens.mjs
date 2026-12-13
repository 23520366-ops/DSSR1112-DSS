// Sinh src/tokens.css từ src/tokens.json (chạy tự động trước dev/build).
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const t = JSON.parse(readFileSync(join(root, 'src/tokens.json'), 'utf8'))

const block = (sel, theme, sups, extra) => {
  const lines = Object.entries(theme).map(([k, v]) => `  --${k}: ${v};`)
  for (const [code, v] of Object.entries(sups)) lines.push(`  --sup-${code.toLowerCase()}: ${v};`)
  extra.forEach((v, i) => lines.push(`  --sup-x${i}: ${v};`))
  return `${sel} {\n${lines.join('\n')}\n}\n`
}

const css = `/* Tự sinh từ tokens.json bởi scripts/gen-tokens.mjs. Không sửa tay. */\n`
  + block(':root', t.light, t.suppliers.light, t.suppliers.extra_light)
  + block('[data-theme="dark"]', t.dark, t.suppliers.dark, t.suppliers.extra_dark)
  // Khi in luôn dùng bảng màu sáng, kể cả lúc đang bật nền tối.
  + `@media print {\n`
  + block(':root, [data-theme="dark"]', { ...t.light, bg: t.light.surface }, t.suppliers.light, t.suppliers.extra_light)
  + `}\n`
writeFileSync(join(root, 'src/tokens.css'), css)
console.log('tokens.css: ok')
