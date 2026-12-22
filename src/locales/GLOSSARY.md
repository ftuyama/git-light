# Translation glossary & conventions

Single source of truth for everyone (human or agent) adding strings to
`src/locales/`. Read this before touching a catalog: consistent terminology
matters more than a "nicer" individual translation.

## Locales

| Code | Language | Notes |
| --- | --- | --- |
| `en` | English | Source of truth. Every other locale mirrors its key set. |
| `pt-BR` | Português (Brasil) | Also used for bare `pt`, `pt-BR` and unrecognised `pt-*` fallbacks. |
| `pt-PT` | Português (Portugal) | Used for `pt-PT` and European-standard variants (`pt-AO`, `pt-MZ`, `pt-CV`, `pt-GW`, `pt-ST`, `pt-TL`, `pt-MO`). Two plural forms. |
| `zh-CN` | 简体中文 (Simplified Chinese) | Also used for `zh`, `zh-CN`, `zh-Hans`, `zh-SG`. No plural forms: **single** form. |
| `es` | Español | Also used for `es-*` (es-419, es-MX, …) at detection time. |
| `fr` | Français | Also used for `fr-*` (fr-CA, …) at detection time. Two plural forms; zero uses the singular. |
| `de` | Deutsch | Also used for `de-*` (de-AT, de-CH, …) at detection time. |
| `ja` | 日本語 (Japanese) | No plural forms: count messages use a **single** form. |
| `it` | Italiano | Also used for `it-*` (it-CH, …) at detection time. Two plural forms. |
| `ko` | 한국어 (Korean) | No plural forms: count messages use a **single** form. |
| `ru` | Русский (Russian) | Also used for `ru-*`. **Three** plural forms (one / few / many). |
| `tr` | Türkçe (Turkish) | Also used for `tr-*`. No plural forms: **single** form. |
| `pl` | Polski (Polish) | Also used for `pl-*`. **Three** plural forms (one / few / many). |
| `nl` | Nederlands (Dutch) | Also used for `nl-*` (nl-BE, …). Two plural forms. |
| `id` | Bahasa Indonesia (Indonesian) | Also used for `id-*`. No plural forms: **single** form. |
| `vi` | Tiếng Việt (Vietnamese) | Also used for `vi-*`. No plural forms: **single** form. |
| `zh-TW` | 繁體中文 (Traditional Chinese) | Used for `zh-TW`/`zh-HK`/`zh-Hant`. No plural forms: **single** form. |
| `uk` | Українська (Ukrainian) | Also used for `uk-*`. **Three** plural forms (one / few / many). |
| `cs` | Čeština (Czech) | Also used for `cs-*`. **Three** plural forms (one / few / other). |
| `sv` | Svenska (Swedish) | Also used for `sv-*`. Two plural forms. |
| `ar` | العربية (Arabic) | Also used for `ar-*`. **Six** plural forms (zero / one / two / few / many / other). Right-to-left. |
| `hi` | हिन्दी (Hindi) | Also used for `hi-*`. Two plural forms. |
| `fa` | فارسی (Persian) | Also used for `fa-*`. Two plural forms. Right-to-left. |
| `he` | עברית (Hebrew) | Also used for `he-*`. **Three** plural forms (one / two / other). Right-to-left. |
| `th` | ไทย (Thai) | Also used for `th-*`. No plural forms: **single** form. |
| `el` | Ελληνικά (Greek) | Also used for `el-*`. Two plural forms. |
| `ro` | Română (Romanian) | Also used for `ro-*`. **Three** plural forms (one / few / other). |
| `hu` | Magyar (Hungarian) | Also used for `hu-*`. Count phrases use a **single** form after numerals. |
| `da` | Dansk (Danish) | Also used for `da-*`. Two plural forms. |
| `fi` | Suomi (Finnish) | Also used for `fi-*`. Two plural forms. |
| `nb` | Norsk bokmål (Norwegian Bokmål) | Also used for `nb-*` and the bare `no` macrolanguage. `nn` (Nynorsk) is not covered. Two plural forms. |
| `bg` | Български (Bulgarian) | Also used for `bg-*`. Two plural forms. |
| `ca` | Català (Catalan) | Also used for `ca-*` (ca-ES, ca-AD). Two plural forms. |
| `hr` | Hrvatski (Croatian) | Also used for `hr-*`. **Three** plural forms (one / few / other). |
| `sr` | Српски (Serbian) | Cyrillic script. Also used for `sr-*` including `sr-Latn`. **Three** plural forms (one / few / other). |
| `sk` | Slovenčina (Slovak) | Also used for `sk-*`. **Four** plural forms (one / few / many / other); `many` only applies to fractional counts. |
| `bn` | বাংলা (Bengali) | Also used for `bn-*` (bn-BD, bn-IN). Two plural forms (one / other); “one” applies to 0 and 1. |
| `ms` | Bahasa Melayu (Malay) | Also used for `ms-*`. No plural forms: **single** form. |

Adding a locale: create `src/locales/<code>/` with the same 13 domain files,
add the code to `APP_LOCALES` in `src/lib/locales.ts`, add the native label to
`LOCALE_LABELS`, add the `date-fns` locale to `DATE_FNS_LOCALES` in
`src/lib/format.ts`, and — for locales whose plural form count differs from
English — add a category order to `PLURAL_CATEGORY_ORDER` in
`src/locales/index.ts`. The parity test enforces the rest. Right-to-left
locales also go in `RTL_LOCALES` in `src/lib/locales.ts`.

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
  renaming a key is a breaking change across all locales.
- Components use `$t('graph.toolbar.scopeAll')` (global injection) — no import.
- Code outside components (stores, menus, toasts) uses
  `translate('...')` from `@/locales`.
- Interpolation is named: `{count}`, `{name}`, `{path}` — never concatenate
  translated fragments.
- Plurals use vue-i18n pipe syntax: `{count} commit | {count} commits`.
  pt-BR, pt-PT, el and it also have two forms; fr, fa, da, fi, nb, bg, ca and bn
  have two; zh-CN, zh-TW, ja, ko, th, id, vi, ms and hu (after numerals) use a
  **single** form. ru, pl, uk, cs, hr and sr use three; he uses three
  (`one | two | other`); ro uses three (`one | few | other`); sk uses four
  (`one | few | many | other`); ar uses six and must follow
  `zero | one | two | few | many | other`. Locales whose category boundaries
  differ from English, even with the same form count (fr: zero is `one`), need
  an entry in `PLURAL_CATEGORY_ORDER` in `src/locales/index.ts`.
- Sentence case for sentences, no trailing period for labels and buttons.
- Never put HTML in messages; build markup around the string.
- Empty values are rejected by the parity test.

## Never translate

- Product/brand names: `Git Light`, `GitHub`, `GitKraken`.
- Git commands and refs: `git stash`, `origin/main`, branch/tag/worktree names.
- Unix paths, SHAs, email addresses.
- Raw git stderr and `GitError.detail` (it is diagnostic output).

## Terminology

| English | pt-BR | zh-CN | es | fr | de | ja | it | ko | ru | tr | pl | nl | id | vi |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| repository | repositório | 仓库 | repositorio | dépôt | Repository | リポジトリ | repository | 리포지토리 | репозиторий | depo | repozytorium | repository | repositori | kho lưu trữ |
| branch | branch | 分支 | rama | branche | Branch | ブランチ | branch | 브랜치 | ветка | dal | gałąź | branch | cabang | nhánh |
| remote | remoto | 远程 | remoto | distant | Remote | リモート | remoto | 리모트 | удалённый | uzak | zdalny | remote | remote | remote |
| remote-tracking branch | branch de rastreamento remoto | 远程跟踪分支 | rama de seguimiento remoto | branche de suivi distant | Remote-Tracking-Branch | リモート追跡ブランチ | branch di tracciamento remoto | 리모트 추적 브랜치 | удалённая отслеживаемая ветка | uzak izleme dalı | zdalna gałąź śledząca | remote-tracking branch | cabang pelacak remote | nhánh theo dõi remote |
| tag | tag | 标签 | etiqueta | étiquette | Tag | タグ | tag | 태그 | тег | etiket | tag | tag | tag | thẻ |
| commit | commit | 提交 | commit | commit | Commit | コミット | commit | 커밋 | коммит | commit | commit | commit | commit | commit |
| commit message | mensagem do commit | 提交信息 | mensaje del commit | message de commit | Commit-Nachricht | コミットメッセージ | messaggio del commit | 커밋 메시지 | сообщение коммита | commit mesajı | wiadomość commita | commitbericht | pesan commit | thông điệp commit |
| author | autor | 作者 | autor | auteur | Autor | 作成者 | autore | 작성자 | автор | yazar | autor | auteur | penulis | tác giả |
| committer | autor do commit | 提交者 | autor del commit | auteur du commit | Committer | コミッター | committer | 커미터 | коммиттер | commit eden | zatwierdzający | committer | committer | người commit |
| stash | stash | 贮藏 | stash | remisage | Stash | スタッシュ | stash | 스태시 | stash | stash | stash | stash | stash | stash |
| worktree | worktree | 工作树 | worktree | worktree | Worktree | ワークツリー | worktree | 워크트리 | worktree | worktree | worktree | worktree | worktree | worktree |
| working tree | árvore de trabalho | 工作区 | árbol de trabajo | arbre de travail | Arbeitsbaum | 作業ツリー | albero di lavoro | 작업 트리 | рабочее дерево | çalışma ağacı | drzewo robocze | werkboom | working tree | cây làm việc |
| staging area / index | área de staging | 暂存区 | área de preparación | zone d'index | Index | ステージングエリア | area di staging | 스테이징 영역 | область подготовки / индекс | hazırlık alanı / dizin | obszar przygotowania / indeks | staginggebied / index | area staging / indeks | vùng staging / chỉ mục |
| staged changes | alterações preparadas | 已暂存的更改 | cambios preparados | modifications indexées | gestagte Änderungen | ステージ済みの変更 | modifiche in staging | 스테이징된 변경 사항 | подготовленные изменения | hazırlanan değişiklikler | zmiany przygotowane | gestagede wijzigingen | perubahan ter-stage | thay đổi đã stage |
| unstaged changes | alterações não preparadas | 未暂存的更改 | cambios sin preparar | modifications non indexées | nicht gestagte Änderungen | 未ステージの変更 | modifiche non in staging | 스테이징되지 않은 변경 사항 | неподготовленные изменения | hazırlanmamış değişiklikler | zmiany nieprzygotowane | niet-gestagede wijzigingen | perubahan belum di-stage | thay đổi chưa stage |
| discard changes | descartar alterações | 丢弃更改 | descartar cambios | annuler les modifications | Änderungen verwerfen | 変更を破棄 | annulla modifiche | 변경 사항 버리기 | отменить изменения | değişiklikleri at | odrzuć zmiany | wijzigingen verwerpen | buang perubahan | hủy thay đổi |
| hunk | trecho | 代码块 | fragmento | bloc | Hunk | ハンク | hunk | 헌크 | фрагмент | parça | fragment | hunk | hunk | đoạn |
| diff | diff | 差异 | diferencias | différences | Diff | 差分 | diff | diff | diff | fark | diff | diff | diff | diff |
| blame | blame | 追溯 | blame | blame | Blame | blame | blame | blame | blame | blame | blame | blame | blame | blame |
| file history | histórico do arquivo | 文件历史 | historial del archivo | historique du fichier | Dateiverlauf | ファイル履歴 | cronologia del file | 파일 기록 | история файла | dosya geçmişi | historia pliku | bestandsgeschiedenis | riwayat file | lịch sử tệp |
| merge | merge | 合并 | fusión | fusion | Merge | マージ | merge | 병합 | слияние | birleştirme | scalenie | merge | merge | hợp nhất |
| merge conflict | conflito de merge | 合并冲突 | conflicto de fusión | conflit de fusion | Merge-Konflikt | マージ競合 | conflitto di merge | 병합 충돌 | конфликт слияния | birleştirme çakışması | konflikt scalenia | mergeconflict | konflik merge | xung đột hợp nhất |
| resolve conflict | resolver conflito | 解决冲突 | resolver conflicto | résoudre le conflit | Konflikt lösen | 競合を解決 | risolvi conflitto | 충돌 해결 | разрешить конфликт | çakışmayı çöz | rozwiąż konflikt | conflict oplossen | selesaikan konflik | giải quyết xung đột |
| rebase | rebase | 变基 | rebase | rebasage | Rebase | リベース | rebase | 리베이스 | rebase | rebase | rebase | rebase | rebase | rebase |
| cherry-pick | cherry-pick | 拣选 | cherry-pick | cherry-pick | Cherry-Pick | チェリーピック | cherry-pick | 체리픽 | cherry-pick | cherry-pick | cherry-pick | cherry-pick | cherry-pick | cherry-pick |
| fast-forward | fast-forward | 快进 | avance rápido | avance rapide | Fast-Forward | ファストフォワード | fast-forward | 빨리 감기 | fast-forward | ileri sarma | fast-forward | fast-forward | fast-forward | fast-forward |
| pull | pull | 拉取 | pull | pull | Pull | プル | pull | 풀 | pull | pull | pull | pull | pull | pull |
| push | push | 推送 | push | push | Push | プッシュ | push | 푸시 | push | push | push | push | push | push |
| fetch | fetch | 获取 | fetch | fetch | Fetch | フェッチ | fetch | 페치 | fetch | fetch | fetch | fetch | fetch | fetch |
| upstream | upstream | 上游 | upstream | upstream | Upstream | 上流 | upstream | 업스트림 | upstream | upstream | upstream | upstream | upstream | upstream |
| detached HEAD | HEAD destacado | 分离的 HEAD | HEAD separado | HEAD détaché | Detached HEAD | デタッチド HEAD | HEAD separato | 분리된 HEAD | отсоединённый HEAD | ayrık HEAD | odłączony HEAD | detached HEAD | HEAD terlepas | HEAD tách rời |
| checkout | checkout | 检出 | checkout | checkout | Checkout | チェックアウト | checkout | 체크아웃 | checkout | checkout | checkout | checkout | checkout | checkout |
| revert | reverter | 还原 | revertir | annuler | Revert | 打ち消し | revert | 되돌리기 | отменить | geri al | cofnij | terugdraaien | kembalikan | hoàn tác |
| reset | reset | 重置 | reset | reset | Reset | リセット | reset | 리셋 | reset | sıfırla | reset | reset | reset | reset |
| amend | emendar | 修补 | enmendar | amender | Amend | 修正 | amend | 수정 | исправить | değiştir | popraw | amenderen | amandemen | sửa đổi |
| squash | squash | 压缩 | squash | squash | Squash | スカッシュ | squash | 스쿼시 | squash | squash | squash | squash | squash | squash |
| sign-off | sign-off | 署名 | sign-off | sign-off | Sign-off | サインオフ | sign-off | 사인오프 | sign-off | sign-off | sign-off | sign-off | sign-off | sign-off |
| commit signing | assinatura de commit | 提交签名 | firma de commits | signature des commits | Commit-Signierung | コミット署名 | firma dei commit | 커밋 서명 | подпись коммитов | commit imzalama | podpisywanie commitów | commitondertekening | penandatanganan commit | ký commit |
| submodule | submódulo | 子模块 | submódulo | sous-module | Submodul | サブモジュール | sottomodulo | 서브모듈 | подмодуль | alt modül | podmoduł | submodule | submodul | mô-đun con |
| reflog | reflog | 引用日志 | reflog | reflog | Reflog | reflog | reflog | reflog | reflog | reflog | reflog | reflog | reflog | reflog |
| bare repository | repositório bare | 裸仓库 | repositorio bare | dépôt nu | Bare-Repository | ベアリポジトリ | repository bare | 베어 리포지토리 | bare-репозиторий | bare depo | repozytorium bare | bare repository | repositori bare | kho lưu trữ bare |
| ignore whitespace | ignorar espaços em branco | 忽略空白 | ignorar espacios en blanco | ignorer les espaces blancs | Leerraum ignorieren | 空白を無視 | ignora spazi bianchi | 공백 무시 | игнорировать пробелы | boşlukları yok say | ignoruj białe znaki | witruimte negeren | abaikan spasi | bỏ qua khoảng trắng |
| word wrap | quebra de linha automática | 自动换行 | ajuste de línea | retour à la ligne automatique | Zeilenumbruch | 折り返し | a capo automatico | 자동 줄바꿈 | перенос строк | sözcük kaydırma | zawijanie wierszy | woordafbreking | bungkus kata | ngắt dòng |
| sidebar | barra lateral | 侧边栏 | barra lateral | barre latérale | Seitenleiste | サイドバー | barra laterale | 사이드바 | боковая панель | kenar çubuğu | pasek boczny | zijbalk | bilah sisi | thanh bên |
| tab | aba | 标签页 | pestaña | onglet | Tab | タブ | scheda | 탭 | вкладка | sekme | karta | tabblad | tab | thẻ |
| toast | notificação | 通知 | notificación | notification | Benachrichtigung | 通知 | notifica | 알림 | уведомление | bildirim | powiadomienie | melding | notifikasi | thông báo |
| shortcut / keybinding | atalho | 快捷键 | atajo | raccourci | Tastenkürzel | ショートカット | scorciatoia | 단축키 | сочетание клавиш | kısayol | skrót | sneltoets | pintasan | phím tắt |
| command palette | paleta de comandos | 命令面板 | paleta de comandos | palette de commandes | Befehlspalette | コマンドパレット | palette dei comandi | 명령 팔레트 | палитра команд | komut paleti | paleta poleceń | opdrachtenpalet | palet perintah | bảng lệnh |
| undo / redo | desfazer / refazer | 撤销 / 重做 | deshacer / rehacer | annuler / rétablir | Rückgängig / Wiederholen | 元に戻す / やり直す | annulla / ripeti | 실행 취소 / 다시 실행 | отменить / повторить | geri al / yinele | cofnij / ponów | ongedaan maken / opnieuw | urungkan / ulangi | hoàn tác / làm lại |

### Additional locales

| English | pt-PT | fa | he | th | el | ro | hu |
| --- | --- | --- | --- | --- | --- | --- | --- |
| repository | repositório | مخزن | מאגר | รีโพซิทอรี | αποθετήριο | depozit | tároló |
| branch | ramo | شاخه | ענף | สาขา | κλάδος | ramură | ág |
| remote | remoto | ریموت | מרוחק | รีโมต | απομακρυσμένο | remote | távoli |
| remote-tracking branch | ramo de acompanhamento remoto | شاخه ردیابی ریموت | ענף מרוחק במעקב | สาขาที่ติดตามรีโมต | κλάδος παρακολούθησης απομακρυσμένου | ramură de urmărire remote | távoli követő ág |
| tag | tag | برچسب | תג | แท็ก | ετικέτα | etichetă | címke |
| commit | commit | کامیت | קומיט | คอมมิต | commit | commit | commit |
| conflict | conflito | تعارض | קונפליקט | ความขัดแย้ง | σύγκρουση | conflict | konfliktus |
| merge | merge | ادغام | מיזוג | รวม | συγχώνευση | fuziune | egyesítés |
| merge conflict | conflito de merge | تعارض ادغام | קונפליקט מיזוג | ความขัดแย้งในการรวม | σύγκρουση συγχώνευσης | conflict de fuziune | egyesítési konfliktus |
| stash | stash | استش | סטאש | แสตช์ | stash | stash | stash |
| worktree | worktree | ورک‌تری | וורקטרי | เวิร์กทรี | worktree | worktree | worktree |
| working tree | árvore de trabalho | درخت کاری | עץ עבודה | ทรีการทำงาน | δέντρο εργασίας | arbore de lucru | munkakönyvtár |
| staging area | área de preparação | ناحیه استیج | אזור העמדה | พื้นที่จัดเตรียม | περιοχή προετοιμασίας | zonă de pregătire | előkészítő terület |
| discard changes | descartar alterações | دور ریختن تغییرات | השלכת שינויים | ทิ้งการเปลี่ยนแปลง | απόρριψη αλλαγών | renunță la modificări | változások elvetése |

## Migration guard

`npm run i18n:audit` counts user-visible literals still hardcoded in Vue
templates and `toast.push()` calls, and compares with
`scripts/i18n-baseline.json`. It fails when a change adds new literals; after a
migration batch, refresh the baseline with
`node scripts/i18n-audit.mjs --update`.
