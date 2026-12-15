import { LanguageDescription, type LanguageSupport } from '@codemirror/language'
import { languages } from '@codemirror/language-data'

const languageLoads = new Map<string, Promise<LanguageSupport | null>>()

/**
 * Loads the CodeMirror grammar for `path` once. Conflict files share an
 * extension most of the time, so the in-flight promise serves both warmup
 * and the editor's first mount without importing the chunk twice.
 */
export function loadLanguageSupport(path: string): Promise<LanguageSupport | null> {
  const description = LanguageDescription.matchFilename(languages, path)
  if (!description) return Promise.resolve(null)
  const existing = languageLoads.get(description.name)
  if (existing) return existing
  const loading = description.load().then(
    (support) => support,
    () => null,
  )
  languageLoads.set(description.name, loading)
  return loading
}

export function preloadConflictLanguages(paths: string[]): Promise<void> {
  return Promise.all(paths.map((path) => loadLanguageSupport(path))).then(() => undefined)
}
