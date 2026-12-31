#!/usr/bin/env node
/**
 * Build the localized landing pages.
 *
 * Source of truth: `site/<page>.html` (templates), shared `site/partials/*.html`
 * includes, `site/locales/<code>.json`, plus `site/site.css` and `site/site.js`.
 * Output: `docs/index.html`, `docs/<code>/index.html`, the two comparison
 * landing pages (`gitkraken-alternative`, `free-git-client`) under the same
 * locale layout, and `docs/sitemap.xml`. Never edit the generated files by hand.
 *
 * Usage:
 *   npm run site:build            # render every page in every locale
 *   npm run site:build -- --check # fail when the output is stale or a catalog
 *                                 # is missing keys / has empty values
 */
import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const siteDir = join(root, 'site')
const docsDir = join(root, 'docs')
const checkOnly = process.argv.includes('--check')

const config = JSON.parse(readFileSync(join(siteDir, 'site.config.json'), 'utf8'))
const packageJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const siteCss = readFileSync(join(siteDir, 'site.css'), 'utf8')
const siteJs = readFileSync(join(siteDir, 'site.js'), 'utf8')
const partialsDir = join(siteDir, 'partials')

const defaultLocale = config.defaultLocale
const baseUrl = config.baseUrl.endsWith('/') ? config.baseUrl : `${config.baseUrl}/`
const basePath = new URL(baseUrl).pathname

/** @typedef {{ code: string, label: string, htmlLang: string, ogLocale: string, dir?: string }} LocaleConfig */

/** @type {LocaleConfig[]} */
const locales = config.locales

/**
 * Landing pages rendered for every locale. `slug` is empty for the home page;
 * `prefix` is the catalog namespace whose keys shadow the shared root keys
 * (so `{{t:seo.title}}` resolves to `landing.gitkrakenAlt.seo.title`).
 */
const pages = [
  {
    id: 'home',
    template: 'index.html',
    slug: '',
    prefix: '',
    faqIndices: null,
    nav: [
      ['#screenshots', 'nav.screenshots'],
      ['#features', 'nav.compare'],
      ['#install', 'nav.download'],
      ['#faq', 'nav.faq'],
    ],
  },
  {
    id: 'gitkraken-alternative',
    template: 'gitkraken-alternative.html',
    slug: 'gitkraken-alternative',
    prefix: 'landing.gitkrakenAlt.',
    faqIndices: null,
    nav: [
      ['#compare', 'nav.compare'],
      ['#install', 'nav.download'],
      ['#faq', 'nav.faq'],
    ],
  },
  {
    id: 'free-git-client',
    template: 'free-git-client.html',
    slug: 'free-git-client',
    prefix: 'landing.freeClient.',
    faqIndices: [0, 1, 2, 3, 4, 5, 7],
    nav: [
      ['#compare', 'nav.compare'],
      ['#install', 'nav.download'],
      ['#faq', 'nav.faq'],
    ],
  },
]

for (const page of pages) {
  page.body = readFileSync(join(siteDir, page.template), 'utf8')
}

if (!locales.some((locale) => locale.code === defaultLocale)) {
  fail(`site.config.json: defaultLocale "${defaultLocale}" is not listed in locales`)
}

const errors = []

function fail(message) {
  errors.push(message)
}

/** Deep-merge-free flatten: arrays and primitives stay leaves. */
function flatten(value, prefix = '', out = {}) {
  if (Array.isArray(value)) {
    out[prefix] = value
    return out
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, out)
    }
    return out
  }
  out[prefix] = value
  return out
}

function assertSameShape(reference, other, path, locale) {
  if (Array.isArray(reference)) {
    if (!Array.isArray(other)) {
      fail(`${locale}: "${path}" must be an array`)
      return
    }
    if (other.length !== reference.length) {
      fail(`${locale}: "${path}" has ${other.length} item(s), expected ${reference.length}`)
      return
    }
    reference.forEach((item, index) => assertSameShape(item, other[index], `${path}[${index}]`, locale))
    return
  }
  if (reference && typeof reference === 'object') {
    if (!other || typeof other !== 'object' || Array.isArray(other)) {
      fail(`${locale}: "${path}" must be an object`)
      return
    }
    for (const key of Object.keys(reference)) {
      if (!(key in other)) fail(`${locale}: missing key "${path}.${key}"`)
      else assertSameShape(reference[key], other[key], `${path}.${key}`, locale)
    }
    for (const key of Object.keys(other)) {
      if (!(key in reference)) fail(`${locale}: unknown key "${path}.${key}"`)
    }
    return
  }
  if (typeof other !== 'string') {
    fail(`${locale}: "${path}" must be a string`)
    return
  }
  if (!other.trim()) fail(`${locale}: "${path}" is empty`)
}

/** @type {Map<string, Record<string, unknown>>} */
const catalogs = new Map()
const englishCatalog = JSON.parse(readFileSync(join(siteDir, 'locales', 'en.json'), 'utf8'))

for (const locale of locales) {
  const path = join(siteDir, 'locales', `${locale.code}.json`)
  if (!existsSync(path)) {
    fail(`missing catalog: site/locales/${locale.code}.json`)
    continue
  }
  const catalog = JSON.parse(readFileSync(path, 'utf8'))
  assertSameShape(englishCatalog, catalog, '', locale.code)
  catalogs.set(locale.code, flatten(catalog))
}

if (errors.length > 0) {
  printErrors()
  process.exit(1)
}

function printErrors() {
  console.error('Site build failed:')
  for (const error of errors) console.error(`  - ${error}`)
}

const escapeHtml = (value) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Path of a page relative to the site root, with a trailing slash. */
function pagePathFor(page, localeCode) {
  const localePart = localeCode === defaultLocale ? '' : `${localeCode}/`
  const slugPart = page.slug ? `${page.slug}/` : ''
  return `${localePart}${slugPart}`
}

function pageUrlFor(page, localeCode) {
  return `${baseUrl}${pagePathFor(page, localeCode)}`
}

/** Relative prefix from the current page back to the site root. */
function rootPrefixFor(page, locale) {
  if (page.slug) return locale.code === defaultLocale ? '../' : '../../'
  return locale.code === defaultLocale ? './' : '../'
}

function homeUrlFor(page) {
  return page.slug ? '../' : rootPrefixFor(page, { code: defaultLocale })
}

function siblingUrlFor(page, slug) {
  return `${page.slug ? '../' : './'}${slug}/`
}

function lookup(page, catalog, key) {
  if (page.prefix && catalog[page.prefix + key] !== undefined) return catalog[page.prefix + key]
  return catalog[key]
}

/** FAQ entries shown on a page (also fed to its FAQPage JSON-LD). */
function faqItems(page, catalog) {
  if (page.faqIndices) {
    const all = catalog['seo.faq']
    return page.faqIndices.map((index) => all[index])
  }
  if (page.prefix && Array.isArray(catalog[`${page.prefix}seo.faq`])) {
    return catalog[`${page.prefix}seo.faq`]
  }
  return catalog['seo.faq']
}

function stripTags(value) {
  // Repeat until stable: removing one tag can expose another (<scr<b>ipt>).
  let text = value
  let previous
  do {
    previous = text
    text = previous.replace(/<[^<>]+>/g, '')
  } while (text !== previous)
  return text.replace(/\s+/g, ' ').trim()
}

function renderFaqJsonLd(items) {
  return JSON.stringify(
    items.map((item) => ({
      '@type': 'Question',
      name: stripTags(item.q),
      acceptedAnswer: { '@type': 'Answer', text: stripTags(item.a) },
    })),
    null,
    2,
  )
}

function resolveToken(page, catalog, type, key) {
  if (type === 'j' && key.endsWith('faqJsonLd')) {
    return renderFaqJsonLd(faqItems(page, catalog))
  }

  const value = lookup(page, catalog, key)
  if (value === undefined) {
    fail(`${page.id}: template references missing key "${key}"`)
    return ''
  }
  if (typeof value !== 'string') {
    if (type !== 'j') {
      fail(`${page.id}: key "${key}" is not a string and cannot be used with {{${type}:...}}`)
      return ''
    }
    return JSON.stringify(value)
  }
  if (type === 'a') return escapeHtml(value)
  if (type === 'j') return JSON.stringify(value)
  return value
}

function renderFaqItems(page, catalog) {
  return faqItems(page, catalog)
    .map(
      (item) => `            <article class="faq-item">
              <h3>${escapeHtml(item.q)}</h3>
              <p>${item.a}</p>
            </article>`,
    )
    .join('\n')
}

function renderCompareRows(catalog) {
  return catalog['compare.rows']
    .map(
      (row) => `                <tr>
                  <th scope="row">${escapeHtml(row.label)}</th>
                  <td class="yes" data-label="Git Light">✅</td>
                  <td data-label="GitKraken">${escapeHtml(row.gitkraken)}</td>
                  <td data-label="GitHub Desktop">${escapeHtml(row.githubDesktop)}</td>
                  <td data-label="Sourcetree">${escapeHtml(row.sourcetree)}</td>
                </tr>`,
    )
    .join('\n')
}

function renderCards(page, catalog, key) {
  const items = lookup(page, catalog, key)
  if (!Array.isArray(items)) {
    fail(`${page.id}: "${key}" must be an array of cards`)
    return ''
  }
  return items
    .map(
      (item) => `            <article class="feature-card">
              <h3>${escapeHtml(item.title)}</h3>
              <p>${escapeHtml(item.body)}</p>
            </article>`,
    )
    .join('\n')
}

function renderSteps(page, catalog, key) {
  const items = lookup(page, catalog, key)
  if (!Array.isArray(items)) {
    fail(`${page.id}: "${key}" must be an array of steps`)
    return ''
  }
  return items.map((item) => `          <li>${escapeHtml(item)}</li>`).join('\n')
}

function renderChecklist(page, catalog, key) {
  const items = lookup(page, catalog, key)
  if (!Array.isArray(items)) {
    fail(`${page.id}: "${key}" must be an array of features`)
    return ''
  }
  return items.map((item) => `          <li>${escapeHtml(item)}</li>`).join('\n')
}

function renderFeatureList(catalog) {
  return catalog['seo.featureList']
    .map((item) => `          <li>${escapeHtml(item)}</li>`)
    .join('\n')
}

function renderLangOptions(page, locale) {
  const rootPrefix = rootPrefixFor(page, locale)
  return locales
    .map((entry) => {
      const href = `${rootPrefix}${pagePathFor(page, entry.code)}`
      const selected = entry.code === locale.code ? ' selected' : ''
      return `            <option value="${escapeHtml(href)}"${selected}>${escapeHtml(entry.label)}</option>`
    })
    .join('\n')
}

function renderHreflang(page) {
  const lines = locales.map(
    (entry) =>
      `    <link rel="alternate" hreflang="${entry.htmlLang}" href="${pageUrlFor(page, entry.code)}" />`,
  )
  lines.push(
    `    <link rel="alternate" hreflang="x-default" href="${pageUrlFor(page, defaultLocale)}" />`,
  )
  return lines.join('\n')
}

function renderOgAlternates(locale) {
  return locales
    .filter((entry) => entry.code !== locale.code)
    .map((entry) => `    <meta property="og:locale:alternate" content="${entry.ogLocale}" />`)
    .join('\n')
}

function renderHintBanner(catalog) {
  return `      <div id="lang-hint" class="lang-hint" hidden>
        <span id="lang-hint-text"></span>
        <a id="lang-hint-link" href="#"></a>
        <button
          id="lang-hint-close"
          class="lang-hint-close"
          type="button"
          aria-label="${escapeHtml(catalog['hint.close'])}"
        >
          ×
        </button>
      </div>`
}

function renderI18nData(page) {
  const data = {
    defaultLocale,
    locales: {},
  }
  for (const entry of locales) {
    if (entry.code === defaultLocale) continue
    const catalog = catalogs.get(entry.code)
    data.locales[entry.code] = {
      label: entry.label,
      htmlLang: entry.htmlLang,
      href: pageUrlFor(page, entry.code),
      hint: catalog['hint.message'],
      view: catalog['hint.view'],
    }
  }
  return `    <script>window.SITE_I18N = ${JSON.stringify(data, null, 2)};</script>`
}

function renderHeaderLinks(page, catalog) {
  return page.nav
    .map(([href, key]) => `          <a href="${href}">${escapeHtml(catalog[key])}</a>`)
    .join('\n')
}

/** Expand `<!-- site:include:name.html -->` markers from `site/partials/`. */
function expandIncludes(html, pageId, seen = new Set()) {
  return html.replace(/<!-- site:include:([A-Za-z0-9_.-]+) -->/g, (_match, name) => {
    if (seen.has(name)) {
      fail(`${pageId}: recursive include "${name}"`)
      return ''
    }
    const path = join(partialsDir, name)
    if (!existsSync(path)) {
      fail(`${pageId}: missing partial "site/partials/${name}"`)
      return ''
    }
    return expandIncludes(readFileSync(path, 'utf8').trimEnd(), pageId, new Set([...seen, name]))
  })
}

/** Footer links to the other landing pages (and home from subpages). */
function renderFooterNav(page, catalog) {
  const links = []
  if (page.slug) {
    links.push(`<a href="${homeUrlFor(page)}">${escapeHtml(catalog['nav.home'])}</a>`)
  }
  for (const target of pages) {
    if (!target.slug || target.id === page.id) continue
    const label = catalog[`landing.${target.prefix.slice('landing.'.length, -1)}.linkLabel`]
    if (!label) {
      fail(`${page.id}: missing linkLabel for ${target.id}`)
      continue
    }
    links.push(`<a href="${siblingUrlFor(page, target.slug)}">${escapeHtml(label)}</a>`)
  }
  return links.join(' · ')
}

function renderPage(page, locale) {
  const catalog = catalogs.get(locale.code)
  let html = expandIncludes(page.body, page.id)

  html = html
    .replaceAll('<!-- site:css -->', `<style>\n${siteCss}    </style>`)
    .replaceAll('<!-- site:script -->', `<script>\n${siteJs}    </script>`)
    .replaceAll('{{j:lang}}', JSON.stringify(locale.htmlLang))
    .replaceAll('{{j:version}}', JSON.stringify(packageJson.version))

  html = html.replace(/\{\{([a-z]):([A-Za-z0-9_.]+)\}\}/g, (_match, type, key) =>
    resolveToken(page, catalog, type, key),
  )

  html = html
    .replaceAll('{{version}}', packageJson.version)
    .replaceAll('{{lang}}', locale.htmlLang)
    .replaceAll('{{dir}}', locale.dir ?? 'ltr')
    .replaceAll('{{baseUrl}}', baseUrl)
    .replaceAll('{{basePath}}', rootPrefixFor(page, locale))
    .replaceAll('{{homeUrl}}', homeUrlFor(page))
    .replaceAll('{{pageUrl}}', pageUrlFor(page, locale.code))
    .replaceAll('{{ogLocale}}', locale.ogLocale)

  const replacements = [
    ['<!-- site:hreflang -->', renderHreflang(page)],
    ['<!-- site:og-alternates -->', renderOgAlternates(locale)],
    ['<!-- site:lang-options -->', renderLangOptions(page, locale)],
    ['<!-- site:compare-rows -->', renderCompareRows(catalog)],
    ['<!-- site:faq-items -->', renderFaqItems(page, catalog)],
    ['<!-- site:feature-list -->', renderFeatureList(catalog)],
    ['<!-- site:footer-nav -->', renderFooterNav(page, catalog)],
    ['<!-- site:header-links -->', renderHeaderLinks(page, catalog)],
    ['<!-- site:hint -->', locale.code === defaultLocale ? renderHintBanner(catalog) : ''],
    ['<!-- site:i18n-data -->', renderI18nData(page)],
  ]
  for (const [marker, replacement] of replacements) {
    if (!html.includes(marker)) continue
    html = html.replaceAll(marker, replacement)
  }

  html = html.replace(/<!-- site:cards:([A-Za-z0-9_.]+) -->/g, (_match, key) =>
    renderCards(page, catalog, key),
  )
  html = html.replace(/<!-- site:steps:([A-Za-z0-9_.]+) -->/g, (_match, key) =>
    renderSteps(page, catalog, key),
  )
  html = html.replace(/<!-- site:checklist:([A-Za-z0-9_.]+) -->/g, (_match, key) =>
    renderChecklist(page, catalog, key),
  )

  const leftoverToken = html.match(/\{\{[a-z]?:?[A-Za-z0-9_.]*\}\}/)
  if (leftoverToken) fail(`${page.id}: template left an unresolved token: ${leftoverToken[0]}`)
  const leftoverMarker = html.match(/<!-- site:[a-z]/)
  if (leftoverMarker) fail(`${page.id}: template left an unresolved placeholder: ${leftoverMarker[0]}`)
  if (html.includes('<!-- site:')) fail(`${page.id}: template left an unresolved site placeholder`)

  return `${html.trimEnd()}\n`
}

function outputPath(page, locale) {
  const parts = [docsDir]
  if (locale.code !== defaultLocale) parts.push(locale.code)
  if (page.slug) parts.push(page.slug)
  parts.push('index.html')
  return join(...parts)
}

function renderSitemap() {
  const blocks = []
  for (const page of pages) {
    const alternates = locales
      .map(
        (entry) =>
          `    <xhtml:link rel="alternate" hreflang="${entry.htmlLang}" href="${pageUrlFor(page, entry.code)}" />`,
      )
      .concat(`    <xhtml:link rel="alternate" hreflang="x-default" href="${pageUrlFor(page, defaultLocale)}" />`)
      .join('\n')
    for (const entry of locales) {
      const priority = page.slug ? '0.8' : entry.code === defaultLocale ? '1.0' : '0.9'
      blocks.push(`  <url>
    <loc>${pageUrlFor(page, entry.code)}</loc>
    <lastmod>${config.lastmod}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>${priority}</priority>
${alternates}
  </url>`)
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset
  xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
  xmlns:xhtml="http://www.w3.org/1999/xhtml"
>
${blocks.join('\n')}
</urlset>
`
}

if (errors.length > 0) {
  printErrors()
  process.exit(1)
}

/** @type {{ path: string, contents: string }[]} */
const outputs = []
for (const page of pages) {
  for (const locale of locales) {
    outputs.push({ path: outputPath(page, locale), contents: renderPage(page, locale) })
  }
}
outputs.push({ path: join(docsDir, 'sitemap.xml'), contents: renderSitemap() })

if (errors.length > 0) {
  printErrors()
  process.exit(1)
}

let stale = 0
for (const output of outputs) {
  const current = existsSync(output.path) ? readFileSync(output.path, 'utf8') : null
  if (current === output.contents) continue
  stale += 1
  if (checkOnly) {
    const relative = output.path.slice(root.length + 1)
    console.error(`stale: ${relative} (run \`npm run site:build\`)`)
    continue
  }
  mkdirSync(dirname(output.path), { recursive: true })
  writeFileSync(output.path, output.contents)
  console.log(`wrote ${output.path.slice(root.length + 1)}`)
}

if (checkOnly) {
  if (stale > 0) {
    console.error(`site build is stale: ${stale} file(s) need regenerating`)
    process.exit(1)
  }
  console.log(`site build ok (${locales.length} locales, ${pages.length} pages)`)
  process.exit(0)
}

console.log(`site built: ${locales.length} locales, ${pages.length} pages → docs/`)
