# Translation glossary & conventions

Single source of truth for everyone (human or agent) adding strings to
`src/locales/`. Read this before touching a catalog: consistent terminology
matters more than a "nicer" individual translation.

## Locales

| Code | Language | Notes |
| --- | --- | --- |
| `en` | English | Source of truth. Every other locale mirrors its key set. |
| `pt-BR` | Português (Brasil) | Also used for `pt`/`pt-PT` at detection time. |
| `zh-CN` | 简体中文 (Simplified Chinese) | `zh-TW`/`zh-Hant` are **not** covered yet. |
| `es` | Español | Also used for `es-*` (es-419, es-MX, …) at detection time. |
| `fr` | Français | Also used for `fr-*` (fr-CA, …) at detection time. |
| `de` | Deutsch | Also used for `de-*` (de-AT, de-CH, …) at detection time. |
| `ja` | 日本語 (Japanese) | No plural forms: count messages use a **single** form. |
| `it` | Italiano | Also used for `it-*` (it-CH, …) at detection time. Two plural forms. |
| `ko` | 한국어 (Korean) | No plural forms: count messages use a **single** form. |

Adding a locale: create `src/locales/<code>/` with the same 13 domain files,
add the code to `APP_LOCALES` in `src/lib/locales.ts`, add the native label to
`LOCALE_LABELS`, and add the `date-fns` locale to `DATE_FNS_LOCALES` in
`src/lib/format.ts`. The parity test enforces the rest.

## File layout

One JSON file per feature domain; a domain file is owned by the code that
feature lives in. Keep them in sync across all locales in the same change.

`common.json` holds only cross-feature vocabulary (actions, generic labels,
state words, count plurals). Feature-specific strings belong in their domain
file, never in `common.json` as a one-off.

| File | Owner |
| --- | --- |
| `common.json` | shared actions/labels/counts |
| `shell.json` | `App.vue`, `features/layout`, `toolbar`, `status-bar`, `startup` |
| `graph.json` | `features/commit-graph`, `palette`, `search` |
| `branches.json` | `features/branch-sidebar` |
| `workingTree.json` | `features/working-tree` |
| `diff.json` | `features/diff` |
| `conflicts.json` | `features/conflicts` |
| `rebase.json` | `features/rebase` |
| `palette.json` | command palette + global search copy |
| `settings.json` | `features/settings` |
| `menu.json` | native app menu labels (`src/lib/tauri/appMenu.ts`) |
| `shortcuts.json` | `COMMAND_META` titles (`src/lib/keybindings.ts`) |
| `errors.json` | `GitErrorCode` → message (`shared/git/errors.ts`) |

## Key conventions

- `camelCase`, max 3 levels deep (`graph.toolbar.scopeAll`).
- Keys describe **meaning**, not English text: `actions.discard`, not `discardChangesButton`.
- Dot paths are the contract; the parity test compares flattened keys, so
  renaming a key is a breaking change across all three locales.
- Components use `$t('graph.toolbar.scopeAll')` (global injection) — no import.
- Code outside components (stores, menus, toasts) uses
  `translate('...')` from `@/locales`.
- Interpolation is named: `{count}`, `{name}`, `{path}` — never concatenate
  translated fragments.
- Plurals use vue-i18n pipe syntax: `{count} commit | {count} commits`.
  pt-BR and it also have two forms; zh-CN, ja and ko use a **single** form.
- Sentence case for sentences, no trailing period for labels and buttons.
- Never put HTML in messages; build markup around the string.
- Empty values are rejected by the parity test.

## Never translate

- Product/brand names: `Git Light`, `GitHub`, `GitKraken`.
- Git commands and refs: `git stash`, `origin/main`, branch/tag/worktree names.
- Unix paths, SHAs, email addresses.
- Raw git stderr and `GitError.detail` (it is diagnostic output).

## Terminology

| English | pt-BR | zh-CN | es | fr | de | ja | it | ko |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| repository | repositório | 仓库 | repositorio | dépôt | Repository | リポジトリ | repository | 리포지토리 |
| branch | branch | 分支 | rama | branche | Branch | ブランチ | branch | 브랜치 |
| remote | remoto | 远程 | remoto | distant | Remote | リモート | remoto | 리모트 |
| remote-tracking branch | branch de rastreamento remoto | 远程跟踪分支 | rama de seguimiento remoto | branche de suivi distant | Remote-Tracking-Branch | リモート追跡ブランチ | branch di tracciamento remoto | 리모트 추적 브랜치 |
| tag | tag | 标签 | etiqueta | étiquette | Tag | タグ | tag | 태그 |
| commit | commit | 提交 | commit | commit | Commit | コミット | commit | 커밋 |
| commit message | mensagem do commit | 提交信息 | mensaje del commit | message de commit | Commit-Nachricht | コミットメッセージ | messaggio del commit | 커밋 메시지 |
| author | autor | 作者 | autor | auteur | Autor | 作成者 | autore | 작성자 |
| committer | autor do commit | 提交者 | autor del commit | auteur du commit | Committer | コミッター | committer | 커미터 |
| stash | stash | 贮藏 | stash | remisage | Stash | スタッシュ | stash | 스태시 |
| worktree | worktree | 工作树 | worktree | worktree | Worktree | ワークツリー | worktree | 워크트리 |
| working tree | árvore de trabalho | 工作区 | árbol de trabajo | arbre de travail | Arbeitsbaum | 作業ツリー | albero di lavoro | 작업 트리 |
| staging area / index | área de staging | 暂存区 | área de preparación | zone d'index | Index | ステージングエリア | area di staging | 스테이징 영역 |
| staged changes | alterações preparadas | 已暂存的更改 | cambios preparados | modifications indexées | gestagte Änderungen | ステージ済みの変更 | modifiche in staging | 스테이징된 변경 사항 |
| unstaged changes | alterações não preparadas | 未暂存的更改 | cambios sin preparar | modifications non indexées | nicht gestagte Änderungen | 未ステージの変更 | modifiche non in staging | 스테이징되지 않은 변경 사항 |
| discard changes | descartar alterações | 丢弃更改 | descartar cambios | annuler les modifications | Änderungen verwerfen | 変更を破棄 | annulla modifiche | 변경 사항 버리기 |
| hunk | trecho | 代码块 | fragmento | bloc | Hunk | ハンク | hunk | 헌크 |
| diff | diff | 差异 | diferencias | différences | Diff | 差分 | diff | diff |
| blame | blame | 追溯 | blame | blame | Blame | blame | blame | blame |
| file history | histórico do arquivo | 文件历史 | historial del archivo | historique du fichier | Dateiverlauf | ファイル履歴 | cronologia del file | 파일 기록 |
| merge | merge | 合并 | fusión | fusion | Merge | マージ | merge | 병합 |
| merge conflict | conflito de merge | 合并冲突 | conflicto de fusión | conflit de fusion | Merge-Konflikt | マージ競合 | conflitto di merge | 병합 충돌 |
| resolve conflict | resolver conflito | 解决冲突 | resolver conflicto | résoudre le conflit | Konflikt lösen | 競合を解決 | risolvi conflitto | 충돌 해결 |
| rebase | rebase | 变基 | rebase | rebasage | Rebase | リベース | rebase | 리베이스 |
| cherry-pick | cherry-pick | 拣选 | cherry-pick | cherry-pick | Cherry-Pick | チェリーピック | cherry-pick | 체리픽 |
| fast-forward | fast-forward | 快进 | avance rápido | avance rapide | Fast-Forward | ファストフォワード | fast-forward | 빨리 감기 |
| pull | pull | 拉取 | pull | pull | Pull | プル | pull | 풀 |
| push | push | 推送 | push | push | Push | プッシュ | push | 푸시 |
| fetch | fetch | 获取 | fetch | fetch | Fetch | フェッチ | fetch | 페치 |
| upstream | upstream | 上游 | upstream | upstream | Upstream | 上流 | upstream | 업스트림 |
| detached HEAD | HEAD destacado | 分离的 HEAD | HEAD separado | HEAD détaché | Detached HEAD | デタッチド HEAD | HEAD separato | 분리된 HEAD |
| checkout | checkout | 检出 | checkout | checkout | Checkout | チェックアウト | checkout | 체크아웃 |
| revert | reverter | 还原 | revertir | annuler | Revert | 打ち消し | revert | 되돌리기 |
| reset | reset | 重置 | reset | reset | Reset | リセット | reset | 리셋 |
| amend | emendar | 修补 | enmendar | amender | Amend | 修正 | amend | 수정 |
| squash | squash | 压缩 | squash | squash | Squash | スカッシュ | squash | 스쿼시 |
| sign-off | sign-off | 署名 | sign-off | sign-off | Sign-off | サインオフ | sign-off | 사인오프 |
| commit signing | assinatura de commit | 提交签名 | firma de commits | signature des commits | Commit-Signierung | コミット署名 | firma dei commit | 커밋 서명 |
| submodule | submódulo | 子模块 | submódulo | sous-module | Submodul | サブモジュール | sottomodulo | 서브모듈 |
| reflog | reflog | 引用日志 | reflog | reflog | Reflog | reflog | reflog | reflog |
| bare repository | repositório bare | 裸仓库 | repositorio bare | dépôt nu | Bare-Repository | ベアリポジトリ | repository bare | 베어 리포지토리 |
| ignore whitespace | ignorar espaços em branco | 忽略空白 | ignorar espacios en blanco | ignorer les espaces blancs | Leerraum ignorieren | 空白を無視 | ignora spazi bianchi | 공백 무시 |
| word wrap | quebra de linha automática | 自动换行 | ajuste de línea | retour à la ligne automatique | Zeilenumbruch | 折り返し | a capo automatico | 자동 줄바꿈 |
| sidebar | barra lateral | 侧边栏 | barra lateral | barre latérale | Seitenleiste | サイドバー | barra laterale | 사이드바 |
| tab | aba | 标签页 | pestaña | onglet | Tab | タブ | scheda | 탭 |
| toast | notificação | 通知 | notificación | notification | Benachrichtigung | 通知 | notifica | 알림 |
| shortcut / keybinding | atalho | 快捷键 | atajo | raccourci | Tastenkürzel | ショートカット | scorciatoia | 단축키 |
| command palette | paleta de comandos | 命令面板 | paleta de comandos | palette de commandes | Befehlspalette | コマンドパレット | palette dei comandi | 명령 팔레트 |
| undo / redo | desfazer / refazer | 撤销 / 重做 | deshacer / rehacer | annuler / rétablir | Rückgängig / Wiederholen | 元に戻す / やり直す | annulla / ripeti | 실행 취소 / 다시 실행 |

## Migration guard

`npm run i18n:audit` counts user-visible literals still hardcoded in Vue
templates and `toast.push()` calls, and compares with
`scripts/i18n-baseline.json`. It fails when a change adds new literals; after a
migration batch, refresh the baseline with
`node scripts/i18n-audit.mjs --update`.
