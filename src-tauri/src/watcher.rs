use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use notify::{
    EventKind, EventKindMask, RecommendedWatcher, RecursiveMode, Watcher as NotifyWatcher,
};
use serde::Serialize;
use tauri::{AppHandle, Emitter};

/// Mirrors `RepoChangeEvent` in `shared/git/models.ts`.
#[derive(Debug, Clone, Serialize)]
pub struct ChangeEvent {
    pub path: String,
    pub scopes: Vec<String>,
}

/// High-churn worktree directories. Matched as path components relative to the
/// repository root, never as substrings: a repository can legitimately live at
/// `~/target/project` or contain `src/node_modules.ts`.
const IGNORED_WORKTREE_DIRS: &[&str] = &[
    "node_modules",
    "dist",
    "build",
    ".next",
    "target",
    "vendor",
    "__pycache__",
    ".venv",
    ".turbo",
    ".cache",
    "coverage",
];

/// `.git` internals that change constantly but never affect what the UI shows.
const IGNORED_GIT_DIRS: &[&str] = &["objects", "logs", "hooks", "info", "lfs", "modules"];

fn is_ignored(repo_path: &Path, path: &Path) -> bool {
    let rel = relative_path(&repo_path.to_string_lossy(), &path.to_string_lossy());
    let parts: Vec<&str> = rel.split('/').filter(|part| !part.is_empty()).collect();
    let last = parts.len().saturating_sub(1);

    if let Some(git_index) = parts.iter().rposition(|part| *part == ".git") {
        let git_parts = &parts[git_index + 1..];
        // The `.git` entry itself, plus ref logs/objects/hooks.
        if git_parts.is_empty() {
            return true;
        }
        let first = git_parts[0];
        if IGNORED_GIT_DIRS.contains(&first) || first.starts_with("fsmonitor") {
            return true;
        }
        // Lock files are created and removed around every write to HEAD/index.
        if parts.last().is_some_and(|part| part.ends_with(".lock")) {
            return true;
        }
        return false;
    }

    parts.iter().enumerate().any(|(index, part)| {
        IGNORED_WORKTREE_DIRS.contains(part) && (index != last || path.is_dir())
    })
}

/// Git metadata change → the scopes the frontend must reload.
/// Mirrors `scopesForPath` in the Electron `RepositoryWatcher`.
pub fn scopes_for_path(repo_path: &str, file_path: &str) -> Vec<String> {
    let rel = relative_path(repo_path, file_path);
    let parts: Vec<&str> = rel.split('/').filter(|part| !part.is_empty()).collect();
    let git_index = parts.iter().rposition(|part| *part == ".git");
    let in_git = git_index.is_some();
    let git_parts = git_index
        .map(|index| &parts[index + 1..])
        .unwrap_or(parts.as_slice());

    let scopes = |values: &[&str]| values.iter().map(|value| value.to_string()).collect();

    // Rebases, merges and cherry-picks touch indices, refs and the graph.
    if in_git
        && git_parts.iter().any(|part| {
            matches!(
                *part,
                "MERGE_HEAD" | "REBASE_HEAD" | "CHERRY_PICK_HEAD" | "REVERT_HEAD"
            ) || matches!(*part, "rebase-apply" | "rebase-merge" | "sequencer")
        })
    {
        return scopes(&["status", "branches", "commits"]);
    }

    // A worktree's HEAD under `.git/worktrees/<name>/HEAD` is still a ref move.
    if in_git
        && (git_parts.last().is_some_and(|part| *part == "HEAD") || git_parts.contains(&"refs"))
    {
        let mut values = vec!["commits", "branches", "status"];
        // Tag and stash refs live under `refs/` too, but they do not move the
        // commit graph; without these scopes a tag/stash created outside the
        // app (embedded terminal) left the sidebar stale.
        if git_parts.iter().skip(1).any(|part| *part == "tags") {
            values.push("tags");
        }
        if git_parts.contains(&"stash") {
            values.push("stashes");
        }
        // `.git/worktrees/<name>/HEAD` also changes which branch that worktree
        // has checked out, so the worktree list is stale without this scope.
        if git_parts.contains(&"worktrees") {
            values.push("worktrees");
        }
        return scopes(&values);
    }

    if in_git && git_parts.contains(&"packed-refs") {
        return scopes(&["commits", "branches", "tags"]);
    }

    // Index-only changes affect the working tree, not the commit graph.
    if in_git && git_parts.last().is_some_and(|part| *part == "index") {
        return scopes(&["status"]);
    }

    if in_git && git_parts.contains(&"worktrees") {
        return scopes(&["worktrees"]);
    }

    scopes(&["status"])
}

/// Lexical relative path (no filesystem access), `/`-normalized.
fn relative_path(repo_path: &str, file_path: &str) -> String {
    let norm = |p: &str| p.replace('\\', "/").trim_end_matches('/').to_string();
    let repo = norm(repo_path);
    let file = norm(file_path);
    if file == repo {
        return String::new();
    }
    match file.strip_prefix(&format!("{repo}/")) {
        Some(rest) => rest.to_string(),
        None => file,
    }
}

/// Resolve the git dir and common dir. A linked worktree keeps its refs in the
/// main repository's `.git`, outside the watched working tree.
fn git_dirs(repo_path: &Path) -> Vec<PathBuf> {
    let output = std::process::Command::new("git")
        .arg("-C")
        .arg(repo_path)
        .args(["rev-parse", "--git-dir", "--git-common-dir"])
        .output();
    let Ok(output) = output else {
        return Vec::new();
    };
    if !output.status.success() {
        return Vec::new();
    }

    let mut dirs: Vec<PathBuf> = Vec::new();
    for line in String::from_utf8_lossy(&output.stdout)
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
    {
        let path = Path::new(line);
        let absolute = if path.is_absolute() {
            path.to_path_buf()
        } else {
            repo_path.join(path)
        };
        if !dirs.contains(&absolute) {
            dirs.push(absolute);
        }
    }
    dirs
}

struct Worker {
    stop_tx: mpsc::Sender<()>,
    thread: Option<std::thread::JoinHandle<()>>,
}

const DEBOUNCE: Duration = Duration::from_millis(150);
/// Under a continuous event stream (long checkout, aggressive autosave) the
/// quiet-window debounce can starve. Flush anyway once events have been
/// pending this long.
const MAX_LATENCY: Duration = Duration::from_millis(300);

/// Only mutating filesystem events matter. notify's default config also asks
/// for `ACCESS_OPEN` / `ACCESS_CLOSE`, which on Linux/inotify turn every read
/// by our own git commands (`.git/HEAD`, refs, worktree files) into an event
/// and make the app refresh itself in a loop.
fn watcher_config() -> notify::Config {
    notify::Config::default().with_event_kinds(EventKindMask::CORE)
}

fn is_relevant_event(kind: &EventKind) -> bool {
    !matches!(kind, EventKind::Access(_))
}

/// Watches the working tree + git dir for out-of-band changes, debouncing to
/// scoped `git:changed` events (150 ms quiet window, 300 ms cap).
#[derive(Default)]
pub struct RepoWatcher {
    worker: Option<Worker>,
}

impl RepoWatcher {
    pub fn watch(&mut self, app: &AppHandle, repo_path: &Path) {
        self.stop();
        let watch_paths = {
            let mut paths = vec![repo_path.to_path_buf()];
            for dir in git_dirs(repo_path) {
                // `.git` inside the worktree is already covered by the
                // recursive watch; a linked worktree's common dir is not.
                if !paths.iter().any(|watched| dir.starts_with(watched)) {
                    paths.push(dir);
                }
            }
            paths
        };
        let (event_tx, event_rx) = mpsc::channel::<Vec<PathBuf>>();
        let mut watcher: RecommendedWatcher = match RecommendedWatcher::new(
            move |res: Result<notify::Event, notify::Error>| {
                if let Ok(event) = res {
                    if is_relevant_event(&event.kind) {
                        let _ = event_tx.send(event.paths);
                    }
                }
            },
            watcher_config(),
        ) {
            Ok(w) => w,
            Err(_) => return,
        };
        let mut watched = false;
        for path in &watch_paths {
            if watcher.watch(path, RecursiveMode::Recursive).is_ok() {
                watched = true;
            }
        }
        if !watched {
            return;
        }
        // Keep the watcher alive on the worker thread.
        let (stop_tx, stop_rx) = mpsc::channel::<()>();
        let app = app.clone();
        let repo = repo_path.to_string_lossy().into_owned();
        let thread = std::thread::spawn(move || {
            let _watcher = watcher;
            let mut pending: Vec<String> = Vec::new();
            let mut pending_since: Option<Instant> = None;
            loop {
                match event_rx.recv_timeout(DEBOUNCE) {
                    Ok(paths) => {
                        for p in paths {
                            if is_ignored(Path::new(&repo), &p) {
                                continue;
                            }
                            for scope in scopes_for_path(&repo, &p.to_string_lossy()) {
                                if !pending.contains(&scope) {
                                    pending.push(scope);
                                    pending_since.get_or_insert_with(Instant::now);
                                }
                            }
                        }
                        if pending_since.is_some_and(|since| since.elapsed() >= MAX_LATENCY) {
                            let scopes = std::mem::take(&mut pending);
                            pending_since = None;
                            let _ = app.emit(
                                "git:changed",
                                ChangeEvent {
                                    path: repo.clone(),
                                    scopes,
                                },
                            );
                        }
                    }
                    Err(mpsc::RecvTimeoutError::Timeout) => {
                        if !pending.is_empty() {
                            let scopes = std::mem::take(&mut pending);
                            pending_since = None;
                            let _ = app.emit(
                                "git:changed",
                                ChangeEvent {
                                    path: repo.clone(),
                                    scopes,
                                },
                            );
                        }
                        if stop_rx.try_recv().is_ok() {
                            return;
                        }
                    }
                    Err(mpsc::RecvTimeoutError::Disconnected) => return,
                }
                if stop_rx.try_recv().is_ok() {
                    return;
                }
            }
        });
        self.worker = Some(Worker {
            stop_tx,
            thread: Some(thread),
        });
    }

    pub fn stop(&mut self) {
        if let Some(mut worker) = self.worker.take() {
            // Ask the worker to exit, then let it go. It observes the stop flag
            // on its next loop tick (every 150ms) and drops its own `notify`
            // watcher on the way out. Joining here would block the caller —
            // and therefore every tab switch and `git_close_repo` — for up to a
            // full debounce tick. A detached worker can still emit one
            // `git:changed` for the repo it watched; the frontend already
            // ignores events whose path is not the visible repository.
            let _ = worker.stop_tx.send(());
            // Dropping the handle detaches the thread.
            drop(worker.thread.take());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn watcher_ignores_read_only_access_events() {
        assert!(!is_relevant_event(&EventKind::Access(
            notify::event::AccessKind::Any
        )));
        assert!(is_relevant_event(&EventKind::Create(
            notify::event::CreateKind::Any
        )));
        assert!(is_relevant_event(&EventKind::Modify(
            notify::event::ModifyKind::Any
        )));
        assert!(is_relevant_event(&EventKind::Remove(
            notify::event::RemoveKind::Any
        )));
        assert_eq!(watcher_config().event_kinds(), EventKindMask::CORE);
    }

    #[test]
    fn head_and_refs_trigger_graph_scopes() {
        assert_eq!(
            scopes_for_path("/repo", "/repo/.git/HEAD"),
            vec![
                "commits".to_string(),
                "branches".to_string(),
                "status".to_string()
            ]
        );
        assert_eq!(
            scopes_for_path("/repo", "/repo/.git/refs/heads/main"),
            vec![
                "commits".to_string(),
                "branches".to_string(),
                "status".to_string()
            ]
        );
    }

    #[test]
    fn merge_state_triggers_status_first() {
        assert_eq!(
            scopes_for_path("/repo", "/repo/.git/MERGE_HEAD"),
            vec![
                "status".to_string(),
                "branches".to_string(),
                "commits".to_string()
            ]
        );
    }

    #[test]
    fn other_git_files_and_worktree_files_map_to_status() {
        assert_eq!(
            scopes_for_path("/repo", "/repo/.git/COMMIT_EDITMSG"),
            vec!["status".to_string()]
        );
        assert_eq!(
            scopes_for_path("/repo", "/repo/src/a.ts"),
            vec!["status".to_string()]
        );
    }

    #[test]
    fn packed_refs_and_index_refresh_only_what_changed() {
        assert_eq!(
            scopes_for_path("/repo", "/repo/.git/packed-refs"),
            vec![
                "commits".to_string(),
                "branches".to_string(),
                "tags".to_string()
            ]
        );
        assert_eq!(
            scopes_for_path("/repo", "/repo/.git/index"),
            vec!["status".to_string()]
        );
    }

    #[test]
    fn tag_and_stash_refs_refresh_their_own_scope() {
        assert_eq!(
            scopes_for_path("/repo", "/repo/.git/refs/tags/v1.0.0"),
            vec![
                "commits".to_string(),
                "branches".to_string(),
                "status".to_string(),
                "tags".to_string()
            ]
        );
        assert_eq!(
            scopes_for_path("/repo", "/repo/.git/refs/stash"),
            vec![
                "commits".to_string(),
                "branches".to_string(),
                "status".to_string(),
                "stashes".to_string()
            ]
        );
    }

    #[test]
    fn linked_worktree_common_dir_is_classified() {
        assert_eq!(
            scopes_for_path("/repo/worktrees/feature", "/repo/main/.git/refs/heads/main"),
            vec![
                "commits".to_string(),
                "branches".to_string(),
                "status".to_string()
            ]
        );
        assert_eq!(
            scopes_for_path(
                "/repo/worktrees/feature",
                "/repo/main/.git/worktrees/feature/HEAD"
            ),
            vec![
                "commits".to_string(),
                "branches".to_string(),
                "status".to_string(),
                "worktrees".to_string()
            ]
        );
        assert_eq!(
            scopes_for_path(
                "/repo/worktrees/feature",
                "/repo/main/.git/worktrees/feature/gitdir"
            ),
            vec!["worktrees".to_string()]
        );
    }

    #[test]
    fn git_metadata_is_not_ignored() {
        let ignored = |path: &str| is_ignored(Path::new("/repo"), Path::new(path));
        assert!(!ignored("/repo/.git/HEAD"));
        assert!(!ignored("/repo/.git/index"));
        assert!(!ignored("/repo/.git/refs/heads/main"));
        assert!(!ignored("/repo/.git/packed-refs"));
        assert!(!ignored("/repo/.git/MERGE_HEAD"));
        assert!(ignored("/repo/.git/objects/ab/cdef"));
        assert!(ignored("/repo/.git/logs/HEAD"));
        assert!(ignored("/repo/.git/index.lock"));
        assert!(ignored("/repo/.git/HEAD.lock"));
        assert!(ignored("/repo/.git/hooks/pre-commit"));
    }

    #[test]
    fn ignored_directories_match_components_not_substrings() {
        let ignored = |path: &str| is_ignored(Path::new("/repo"), Path::new(path));
        assert!(ignored("/repo/node_modules/pkg/index.js"));
        assert!(ignored("/repo/src/target/debug/app"));
        assert!(!ignored("/repo/src/node_modules.ts"));
        assert!(!ignored("/repo/src/targeted/file.ts"));
    }

    #[test]
    fn repository_inside_an_ignored_directory_name_still_works() {
        let ignored = |path: &str| is_ignored(Path::new("/Users/me/target/app"), Path::new(path));
        assert!(!ignored("/Users/me/target/app/src/main.ts"));
        assert!(ignored("/Users/me/target/app/target/debug/app"));
    }

    #[test]
    fn start_stop_is_safe_without_events() {
        let mut watcher = RepoWatcher::default();
        watcher.stop();
    }
}
