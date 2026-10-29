// Development-only migration. The installed plugin uses committed .njk files, no runtime syntax rewriting.
import { readFile, writeFile, readdir, cp, mkdir } from 'node:fs/promises'
import { resolve, relative, dirname } from 'node:path'
const source = resolve('../astrbot_plugin_endfield/resources')
const dest = resolve('resources')
const groups = ['achievement', 'announcement', 'area', 'calendar', 'crisis-contract', 'enduid', 'gacha', 'help', 'note', 'operator', 'stamina', 'font', 'img', 'meta']
await mkdir(dest, { recursive: true })
for (const group of groups) await cp(resolve(source, group), resolve(dest, group), { recursive: true, filter: path => !path.includes('simulate-result') && !path.endsWith('.html') })
function expr(s, frames = []) {
  const f = frames.at(-1)
  return s.replaceAll('sys?.copyright', 'copyright').replace(/\$value\b/g, f?.item ?? 'item').replace(/\$index\b/g, f?.index ?? 'loop.index0')
    .replaceAll('===', '==').replaceAll('!==', '!=').replaceAll('&&', ' and ').replaceAll('||', ' or ')
    .replace(/\bnull\b/g, 'none').replace(/\b([\w.]+)\.length\b/g, '($1 | length)')
    .replace(/\b([\w.]+)\[:(\d+)\]/g, '($1 | take($2))')
    .replace("loop.cycle('theme-red', 'theme-yellow', 'theme-dark')", "['theme-red', 'theme-yellow', 'theme-dark'][loop.index0 % 3]")
}
for (const group of groups) {
  for (const entry of await readdir(resolve(source, group), { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.html') || entry.name.includes('simulate')) continue
    const frames = []
    let content = await readFile(resolve(source, group, entry.name), 'utf8')
    content = content.replace(/{{([\s\S]*?)}}|{%([\s\S]*?)%}/g, (full, art, jinja) => {
      if (jinja !== undefined) return '{% ' + expr(jinja.trim(), frames) + ' %}'
      const t = art.trim()
      if (t.startsWith('each ')) {
        const [items, named, idx] = t.slice(5).trim().split(/\s+/)
        const item = named || `item${frames.length}`
        const index = idx || `idx${frames.length}`
        const collection = expr(items, frames)
        frames.push({ item, index })
        return `{% for ${item} in ${collection} %}{% set ${index} = loop.index0 %}`
      }
      if (t === '/each') { frames.pop(); return '{% endfor %}' }
      if (t.startsWith('if ')) return '{% if ' + expr(t.slice(3), frames) + ' %}'
      if (t.startsWith('else if ')) return '{% elif ' + expr(t.slice(8), frames) + ' %}'
      if (t === 'else') return '{% else %}'
      if (t === '/if') return '{% endif %}'
      // Only announcement captionHtml is intentionally rich HTML; data preparation sanitizes it.
      return '{{ ' + expr(t.replace(/^@\s*/, ''), frames) + (t === '@captionHtml' ? ' | safe' : '') + ' }}'
    })
    content = content.replaceAll('AstrBot', 'Koishi').replaceAll('astrbot', 'Koishi')
    await writeFile(resolve(dest, group, entry.name.replace('.html', '.njk')), content)
  }
}
console.log('Converted 16 active templates to committed Nunjucks sources.')
