use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tokio::sync::watch;

use crate::git::{child_env, git_command, git_text, GitError, RepoState};
use crate::refs::read_repo_state;

/// Mirrors `classifyGitError` in `shared/git/errors.ts`: first non-empty
/// stderr line becomes the message, keywords pick the code.
pub fn classify_git_error(stderr: &str, exit_code: Option<i32>) -> GitError {
    let text = stderr.trim();
    let lower = text.to_lowercase();
    let first_line = text
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("");
    let detail = if first_line.is_empty() {
        None
    } else {
        Some(first_line.to_string())
    };
    let make = |code: &str| {
        let message = if first_line.is_empty() {
            "An unexpected Git error occurred.".to_string()
        } else {
            first_line.to_string()
        };
        GitError::classified(code, message, detail.clone(), None)
    };
    if lower.contains("could not read username")
        || lower.contains("authentication failed")
        || lower.contains("permission denied (publickey)")
        || lower.contains("host key verification failed")
    {
        return make("Authentication");
    }
    if lower.contains("conflict")
        && (lower.contains("merge")
            || lower.contains("automatic")
            || lower.contains("cherry-pick")
            || lower.contains("rebase"))
    {
        let mut err = make("MergeConflict");
        err.files = Some(extract_conflict_files(text));
        return err;
    }
    if lower.contains("nothing to commit") || lower.contains("no changes added to commit") {
        return make("NothingToCommit");
    }
    if lower.contains("rejected") && lower.contains("non-fast-forward") {
        return make("RemoteRejected");
    }
    if lower.contains("failed to push") {
        return make("RemoteRejected");
    }
    if lower.contains("could not resolve host")
        || lower.contains("connection timed out")
        || lower.contains("network is unreachable")
    {
        return make("Network");
    }
    if lower.contains("would be overwritten")
        || lower.contains("your local changes")
        || lower.contains("please commit your changes or stash")
        || lower.contains("contains modified or untracked files")
    {
        let mut err = make("DirtyWorktree");
        let files = extract_overwrite_files(text);
        if !files.is_empty() {
            err.files = Some(files);
        }
        return err;
    }
    if lower.contains("not a git repository") {
        return make("NotARepository");
    }
    let mut err = if first_line.is_empty() {
        GitError::unknown("An unexpected Git error occurred.".to_string())
    } else {
        GitError::unknown(first_line.to_string())
    };
    err.detail = exit_code.map(|c| format!("git exited with code {c}"));
    err
}

fn extract_conflict_files(text: &str) -> Vec<String> {
    let mut files = Vec::new();
    for line in text.lines() {
        // `CONFLICT (content): Merge conflict in <path>` / `Auto-merging <path>`
        if let Some(rest) = line.strip_prefix("CONFLICT") {
            if let Some(idx) = rest.find("Merge conflict in ") {
                files.push(rest[idx + "Merge conflict in ".len()..].trim().to_string());
            }
        } else if let Some(rest) = line.strip_prefix("Auto-merging ") {
            files.push(rest.trim().to_string());
        }
    }
    files
}

/// Paths git lists after "... would be overwritten by checkout:" or
/// "... would be overwritten by merge:". They are indented one level; the
/// block ends at the first line that is not.
fn extract_overwrite_files(text: &str) -> Vec<String> {
    let mut files = Vec::new();
    let mut collecting = false;
    for line in text.lines() {
        if !collecting {
            collecting = line.contains("would be overwritten by");
            continue;
        }
        if line.starts_with('\t') || line.starts_with("  ") {
            let path = line.trim();
            if !path.is_empty() {
                files.push(path.to_string());
            }
        } else {
            collecting = false;
        }
    }
    files
}

pub struct RunResult {
    pub stdout: String,
    pub stderr: String,
    pub exit_code: Option<i32>,
}

pub struct RunOptions {
    pub allow_failure: bool,
    pub timeout: Option<Duration>,
    pub input: Option<String>,
    pub extra_env: Vec<(String, String)>,
}

impl Default for RunOptions {
    fn default() -> Self {
        Self {
            allow_failure: false,
            timeout: Some(Duration::from_secs(30)),
            input: None,
            extra_env: Vec::new(),
        }
    }
}

/// Timeout budgets for remote operations, in seconds. Fetches mirror the
/// prefetch background fetcher (5min); push/pull mirror gitcat (1min).
/// Local operations keep the 30s default from `RunOptions`.
pub const REMOTE_FETCH_TIMEOUT_SECS: u64 = 300;
pub const REMOTE_PUSH_PULL_TIMEOUT_SECS: u64 = 60;

/// Timeout budget for a single-phase remote action kind. Returns `None`
/// for non-remote kinds (caller keeps the default). `sync` is two-phase
/// (fetch leg + pull leg), so its legs use the constants directly.
pub fn remote_timeout_for(kind: &str) -> Option<Duration> {
    let secs = match kind {
        "fetch" | "fetch-all" => REMOTE_FETCH_TIMEOUT_SECS,
        "pull" | "push" | "push-tags" | "force-push" => REMOTE_PUSH_PULL_TIMEOUT_SECS,
        _ => return None,
    };
    Some(Duration::from_secs(secs))
}

/// Registry of in-flight operations for `git_cancel` (mirrors the
/// `operations` map + AbortControllers in `GitProvider`).
/// Dropping a sender closes the channel, which the runner treats as cancel.
#[derive(Default)]
pub struct Operations {
    senders: HashMap<String, watch::Sender<()>>,
}

impl Operations {
    pub fn register(&mut self, id: &str) -> watch::Receiver<()> {
        let (tx, rx) = watch::channel(());
        self.senders.insert(id.to_string(), tx);
        rx
    }

    pub fn unregister(&mut self, id: &str) {
        self.senders.remove(id);
    }

    /// Cancel everything in flight; returns how many were still registered.
    /// Dropping the senders closes the channels, which runners treat as cancel.
    pub fn cancel_all(&mut self) -> usize {
        let n = self.senders.len();
        self.senders.clear();
        n
    }
}

fn base_argv(args: &[String]) -> Vec<String> {
    let mut full = vec![
        "-c".to_string(),
        "core.quotepath=false".to_string(),
        "-c".to_string(),
        "color.ui=false".to_string(),
    ];
    full.extend(args.iter().cloned());
    full
}

/// Collects a drained pipe, but never hangs: a grandchild that inherited the
/// stdout/stderr pipe can keep it open long after git exits (or is killed).
async fn drain_or_timeout(handle: tokio::task::JoinHandle<Vec<u8>>) -> Vec<u8> {
    let mut handle = handle;
    match tokio::time::timeout(std::time::Duration::from_secs(5), &mut handle).await {
        Ok(Ok(buf)) => buf,
        _ => {
            handle.abort();
            Vec::new()
        }
    }
}

/// Throwing invocation (mirrors `gitCli.run`): non-zero exit without
/// `allow_failure` becomes a classified `GitError`; cancel/timeout kill.
pub async fn run_git(
    cwd: &Path,
    args: Vec<String>,
    mut opts: RunOptions,
    cancel: Option<watch::Receiver<()>>,
    on_progress_line: Option<&(dyn Fn(&str) + Send + Sync)>,
) -> Result<RunResult, GitError> {
    let full = base_argv(&args);
    let mut cmd = tokio::process::Command::from(git_command());
    cmd.args(&full)
        .current_dir(cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    child_env(&mut cmd);
    for (k, v) in std::mem::take(&mut opts.extra_env) {
        cmd.env(k, v);
    }
    let mut child = cmd
        .spawn()
        .map_err(|e| GitError::unknown(format!("failed to spawn git: {e}")))?;

    if let Some(input) = opts.input {
        use tokio::io::AsyncWriteExt;
        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(input.as_bytes()).await;
        }
    }

    enum WaitEnd {
        Exited(Option<i32>),
        Cancelled,
        TimedOut,
    }
    // Drain pipes concurrently so large outputs never deadlock the child.
    // (`wait_with_output` consumes the child, but cancel/timeout must still
    // be able to kill it, so pipes are drained by background tasks.)
    let stdout_take = child.stdout.take();
    let stderr_take = child.stderr.take();
    let out_handle = tokio::spawn(async move {
        use tokio::io::AsyncReadExt;
        let mut buf = Vec::new();
        if let Some(pipe) = stdout_take {
            // Bounded read: stop once the cap is reached instead of
            // buffering an unbounded `git log/diff/status`.
            let mut limited = pipe.take((MAX_OUTPUT_BYTES + 1) as u64);
            let _ = limited.read_to_end(&mut buf).await;
        }
        truncate_output(buf)
    });
    let err_handle = tokio::spawn(async move {
        use tokio::io::AsyncReadExt;
        let mut buf = Vec::new();
        if let Some(pipe) = stderr_take {
            let mut limited = pipe.take((MAX_OUTPUT_BYTES + 1) as u64);
            let _ = limited.read_to_end(&mut buf).await;
        }
        truncate_output(buf)
    });
    let timeout = opts.timeout;
    let wait_end = async {
        tokio::select! {
            st = child.wait() => WaitEnd::Exited(st.ok().and_then(|s| s.code())),
            _ = async {
                match cancel {
                    Some(mut rx) => {
                        let _ = rx.changed().await;
                    }
                    None => std::future::pending::<()>().await,
                }
            } => WaitEnd::Cancelled,
            _ = async {
                match timeout {
                    Some(d) => tokio::time::sleep(d).await,
                    None => std::future::pending::<()>().await,
                }
            } => WaitEnd::TimedOut,
        }
    }
    .await;

    let killed = match wait_end {
        WaitEnd::Cancelled | WaitEnd::TimedOut => {
            let _ = child.start_kill();
            let _ = child.wait().await;
            true
        }
        WaitEnd::Exited(_) => false,
    };
    let stdout = String::from_utf8_lossy(&drain_or_timeout(out_handle).await).into_owned();
    let stderr = String::from_utf8_lossy(&drain_or_timeout(err_handle).await).into_owned();

    if killed {
        return Err(if matches!(wait_end, WaitEnd::TimedOut) {
            GitError::unknown("Git command timed out.".to_string())
        } else {
            GitError::new("Cancelled", "The operation was cancelled.".to_string())
        });
    }
    let exit_code = match wait_end {
        WaitEnd::Exited(code) => code,
        _ => None,
    };
    {
        let ok = exit_code == Some(0);

        if let Some(cb) = on_progress_line {
            for line in stderr.split(['\n', '\r']) {
                let trimmed = line.trim();
                if !trimmed.is_empty() {
                    cb(trimmed);
                }
            }
        }

        if ok || opts.allow_failure {
            return Ok(RunResult {
                stdout,
                stderr,
                exit_code,
            });
        }
        Err(classify_git_error(
            &stderr_or_stdout(&stderr, &stdout),
            exit_code,
        ))
    }
}

fn stderr_or_stdout(stderr: &str, stdout: &str) -> String {
    if stderr.trim().is_empty() {
        stdout.to_string()
    } else {
        stderr.to_string()
    }
}

/// Streaming invocation for remote ops; progress lines go to the callback
/// (mirrors `runStreaming`, incl. auto `--progress`).
pub async fn run_git_streaming(
    cwd: &Path,
    args: Vec<String>,
    opts: RunOptions,
    cancel: Option<watch::Receiver<()>>,
    on_line: &(dyn Fn(&str) + Send + Sync),
) -> Result<RunResult, GitError> {
    let supports_progress = matches!(
        args.first().map(String::as_str),
        Some("fetch" | "push" | "pull" | "clone")
    );
    let mut args = args.to_vec();
    if supports_progress
        && !args
            .iter()
            .any(|a| a == "--progress" || a == "--no-progress")
    {
        args.push("--progress".to_string());
    }
    run_git(cwd, args, opts, cancel, Some(on_line)).await
}

/// Buffered read-only helper that resolves instead of throwing
/// (for `allowFailure`-style probes).
pub async fn probe(cwd: &Path, args: &[&str]) -> (bool, String) {
    match git_text(cwd, args).await {
        Ok((ok, stdout, _)) => (ok, stdout),
        Err(_) => (false, String::new()),
    }
}

// ---------------- journal ----------------

#[derive(Debug, Clone, PartialEq)]
pub enum JournalCapture {
    Head,
    Index,
    /// Index plus a snapshot of the working tree (stash rewrites the worktree).
    Stash,
    /// A local branch ref whose presence the action changes (delete-branch).
    Branch(String),
}

#[derive(Debug, Clone)]
pub struct Checkpoint {
    pub head_sha: String,
    pub branch: String,
    pub index_tree_sha: Option<String>,
    pub reset_mode: Option<String>,
    /// Tree of the working tree captured for `Stash` entries.
    pub worktree_tree_sha: Option<String>,
    /// Tree of the untracked files a stash stored in its third parent.
    pub untracked_tree_sha: Option<String>,
    /// Branch ref and its SHA at capture time. `None` SHA means the branch did
    /// not exist, so the checkpoint restores its absence.
    pub branch_ref: Option<(String, Option<String>)>,
    pub capture: JournalCapture,
}

#[derive(Debug, Clone)]
pub struct JournalEntry {
    pub checkpoint: Checkpoint,
    pub label: String,
    /// Repository the entry belongs to; guards undo after a tab switch.
    pub repo: PathBuf,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JournalState {
    pub can_undo: bool,
    pub can_redo: bool,
    pub undo_label: Option<String>,
    pub redo_label: Option<String>,
}

#[derive(Debug, Default)]
pub struct Journal {
    undo_stack: Vec<JournalEntry>,
    redo_stack: Vec<JournalEntry>,
}

impl Journal {
    pub fn clear(&mut self) {
        self.undo_stack.clear();
        self.redo_stack.clear();
    }

    pub fn state(&self, repo_state: &RepoState) -> JournalState {
        let safe = is_undo_redo_safe(repo_state);
        JournalState {
            can_undo: safe && !self.undo_stack.is_empty(),
            can_redo: safe && !self.redo_stack.is_empty(),
            undo_label: safe
                .then(|| self.undo_stack.last().map(|e| e.label.clone()))
                .flatten(),
            redo_label: safe
                .then(|| self.redo_stack.last().map(|e| e.label.clone()))
                .flatten(),
        }
    }

    pub fn push_undo(&mut self, checkpoint: Checkpoint, label: String, repo: &Path) {
        self.undo_stack.push(JournalEntry {
            checkpoint,
            label,
            repo: repo.to_path_buf(),
        });
        self.redo_stack.clear();
    }

    pub async fn capture(
        &self,
        cwd: &Path,
        capture: &JournalCapture,
    ) -> Result<Checkpoint, GitError> {
        let (head_ok, head_out) = probe(cwd, &["rev-parse", "HEAD"]).await;
        let (_, branch_out) = probe(cwd, &["rev-parse", "--abbrev-ref", "HEAD"]).await;
        let head_sha = head_out.trim().to_string();
        if !head_ok || head_sha.is_empty() {
            return Err(GitError::unknown("Could not read HEAD.".to_string()));
        }
        let mut index_tree_sha = None;
        if matches!(capture, JournalCapture::Index | JournalCapture::Stash) {
            let (_, tree_out) = probe(cwd, &["write-tree"]).await;
            let tree = tree_out.trim().to_string();
            if !tree.is_empty() {
                index_tree_sha = Some(tree);
            }
        }
        let worktree_tree_sha = if *capture == JournalCapture::Stash {
            capture_worktree_tree(cwd).await
        } else {
            None
        };
        let branch_ref = match capture {
            JournalCapture::Branch(name) => {
                let ref_name = format!("refs/heads/{name}");
                let (ok, out) = probe(cwd, &["rev-parse", "--verify", ref_name.as_str()]).await;
                let sha = out.trim();
                Some((
                    name.clone(),
                    (ok && !sha.is_empty()).then(|| sha.to_string()),
                ))
            }
            _ => None,
        };
        Ok(Checkpoint {
            head_sha,
            branch: {
                let b = branch_out.trim().to_string();
                if b.is_empty() {
                    "HEAD".to_string()
                } else {
                    b
                }
            },
            index_tree_sha,
            reset_mode: None,
            worktree_tree_sha,
            untracked_tree_sha: None,
            branch_ref,
            capture: capture.clone(),
        })
    }

    pub async fn undo(&mut self, cwd: &Path) -> Result<String, GitError> {
        let entry = self
            .undo_stack
            .last()
            .cloned()
            .ok_or_else(|| GitError::unknown("Nothing to undo.".to_string()))?;
        ensure_same_repo(&entry, cwd)?;
        let current = self.capture(cwd, &entry.checkpoint.capture).await?;
        // Only touch the stacks once the repository is actually restored; a
        // failed restore must leave the entry available for a retry.
        restore(cwd, &entry.checkpoint).await?;
        self.undo_stack.pop();
        self.redo_stack.push(JournalEntry {
            checkpoint: current,
            label: entry.label.clone(),
            repo: entry.repo.clone(),
        });
        Ok(format!("Undid {}", entry.label))
    }

    pub async fn redo(&mut self, cwd: &Path) -> Result<String, GitError> {
        let entry = self
            .redo_stack
            .last()
            .cloned()
            .ok_or_else(|| GitError::unknown("Nothing to redo.".to_string()))?;
        ensure_same_repo(&entry, cwd)?;
        let current = self.capture(cwd, &entry.checkpoint.capture).await?;
        restore(cwd, &entry.checkpoint).await?;
        self.redo_stack.pop();
        self.undo_stack.push(JournalEntry {
            checkpoint: current,
            label: entry.label.clone(),
            repo: entry.repo.clone(),
        });
        Ok(format!("Redid {}", entry.label))
    }
}

fn ensure_same_repo(entry: &JournalEntry, cwd: &Path) -> Result<(), GitError> {
    if same_repo(&entry.repo, cwd) {
        return Ok(());
    }
    Err(GitError::new(
        "Unknown",
        "This undo entry belongs to another repository.".to_string(),
    ))
}

pub fn same_repo(a: &Path, b: &Path) -> bool {
    match (a.canonicalize(), b.canonicalize()) {
        (Ok(a), Ok(b)) => a == b,
        _ => a == b,
    }
}

/// Snapshot the full working tree (tracked + untracked) into a tree object,
/// using a throwaway index so the real index is untouched.
async fn capture_worktree_tree(cwd: &Path) -> Option<String> {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp = std::env::temp_dir().join(format!("git-light-index-{}-{nanos}", std::process::id()));
    let env = vec![(
        "GIT_INDEX_FILE".to_string(),
        tmp.to_string_lossy().to_string(),
    )];
    let tmp = tmp.to_string_lossy().to_string();
    let add = run_git(
        cwd,
        vec!["add".into(), "-A".into()],
        RunOptions {
            allow_failure: true,
            extra_env: env.clone(),
            ..RunOptions::default()
        },
        None,
        None,
    )
    .await;
    let tree = match add {
        Ok(res) if res.exit_code == Some(0) => {
            let write = run_git(
                cwd,
                vec!["write-tree".into()],
                RunOptions {
                    allow_failure: true,
                    extra_env: env,
                    ..RunOptions::default()
                },
                None,
                None,
            )
            .await;
            match write {
                Ok(res) if res.exit_code == Some(0) => {
                    let sha = res.stdout.trim().to_string();
                    (!sha.is_empty()).then_some(sha)
                }
                _ => None,
            }
        }
        _ => None,
    };
    let _ = tokio::fs::remove_file(&tmp).await;
    let _ = tokio::fs::remove_file(format!("{tmp}.lock")).await;
    tree
}

/// Number of entries in the stash reflog. `git stash push` appends one, so
/// comparing before and after tells whether the action created a stash.
async fn stash_reflog_count(cwd: &Path) -> usize {
    let (ok, out) = probe(
        cwd,
        &["rev-list", "--walk-reflogs", "--count", "refs/stash"],
    )
    .await;
    if !ok {
        return 0;
    }
    out.trim().parse().unwrap_or(0)
}

async fn tree_of_rev(cwd: &Path, rev: &str) -> Option<String> {
    let (ok, out) = probe(cwd, &["rev-parse", &format!("{rev}^{{tree}}")]).await;
    let tree = out.trim();
    (ok && !tree.is_empty()).then(|| tree.to_string())
}

/// Builds the undo checkpoint from the stash commit `git stash push` just
/// created. That commit already stores the pre-stash index and working tree
/// (plus untracked files in its third parent), so the action does not need to
/// scan the whole working tree beforehand.
async fn checkpoint_from_stash(cwd: &Path) -> Result<Checkpoint, GitError> {
    let (ok, sha_out) = probe(cwd, &["rev-parse", "--verify", "stash@{0}"]).await;
    let sha = sha_out.trim().to_string();
    if !ok || sha.is_empty() {
        return Err(GitError::unknown(
            "Could not read the new stash.".to_string(),
        ));
    }
    let head_sha = current_head(cwd).await?;
    let (_, branch_out) = probe(cwd, &["rev-parse", "--abbrev-ref", "HEAD"]).await;
    let branch = {
        let b = branch_out.trim().to_string();
        if b.is_empty() {
            "HEAD".to_string()
        } else {
            b
        }
    };
    Ok(Checkpoint {
        head_sha,
        branch,
        index_tree_sha: tree_of_rev(cwd, &format!("{sha}^2")).await,
        reset_mode: None,
        worktree_tree_sha: tree_of_rev(cwd, &sha).await,
        untracked_tree_sha: tree_of_rev(cwd, &format!("{sha}^3")).await,
        branch_ref: None,
        capture: JournalCapture::Stash,
    })
}

async fn current_head(cwd: &Path) -> Result<String, GitError> {
    let (ok, stdout) = probe(cwd, &["rev-parse", "HEAD"]).await;
    if !ok {
        return Err(GitError::unknown("Could not read HEAD.".to_string()));
    }
    Ok(stdout.trim().to_string())
}

async fn restore(cwd: &Path, entry: &Checkpoint) -> Result<(), GitError> {
    let opts = RunOptions::default();
    // A branch checkpoint only moves that ref: recreating it on undo, or
    // removing it again on redo. HEAD and the index are untouched.
    if let Some((name, sha)) = &entry.branch_ref {
        let ref_name = format!("refs/heads/{name}");
        match sha {
            Some(sha) => {
                run_git(
                    cwd,
                    vec!["update-ref".into(), ref_name, sha.clone()],
                    opts,
                    None,
                    None,
                )
                .await?;
            }
            None => {
                run_git(
                    cwd,
                    vec!["update-ref".into(), "-d".into(), ref_name],
                    opts,
                    None,
                    None,
                )
                .await?;
            }
        }
        return Ok(());
    }
    if entry.capture == JournalCapture::Stash {
        return restore_stash(cwd, entry).await;
    }
    if entry.index_tree_sha.is_some() && entry.head_sha == current_head(cwd).await? {
        run_git(
            cwd,
            vec!["read-tree".into(), entry.index_tree_sha.clone().unwrap()],
            opts,
            None,
            None,
        )
        .await?;
        return Ok(());
    }
    let reset_flag = match entry.reset_mode.as_deref() {
        Some("soft") => "--soft",
        Some("mixed") => "--mixed",
        _ => "--hard",
    };
    if reset_flag == "--hard" {
        // `reset --hard` wipes tracked modifications. Refuse instead of
        // silently destroying work the user has not committed.
        let (ok, status) = probe(cwd, &["status", "--porcelain", "--untracked-files=no"]).await;
        if ok && !status.trim().is_empty() {
            return Err(GitError::new(
                "DirtyWorktree",
                "Undoing this action would discard uncommitted changes. Commit or stash them first."
                    .to_string(),
            ));
        }
    }
    if !entry.branch.is_empty() && entry.branch != "HEAD" {
        let checkout = run_git(
            cwd,
            vec!["checkout".into(), entry.branch.clone()],
            RunOptions {
                allow_failure: true,
                ..RunOptions::default()
            },
            None,
            None,
        )
        .await?;
        if checkout.exit_code == Some(0) {
            run_git(
                cwd,
                vec!["reset".into(), reset_flag.into(), entry.head_sha.clone()],
                RunOptions::default(),
                None,
                None,
            )
            .await?;
            if entry.index_tree_sha.is_some() && reset_flag == "--hard" {
                run_git(
                    cwd,
                    vec!["read-tree".into(), entry.index_tree_sha.clone().unwrap()],
                    RunOptions::default(),
                    None,
                    None,
                )
                .await?;
            }
            return Ok(());
        }
    }
    run_git(
        cwd,
        vec!["checkout".into(), "--detach".into(), entry.head_sha.clone()],
        RunOptions::default(),
        None,
        None,
    )
    .await?;
    if let Some(tree) = &entry.index_tree_sha {
        run_git(
            cwd,
            vec!["read-tree".into(), tree.clone()],
            RunOptions::default(),
            None,
            None,
        )
        .await?;
    }
    Ok(())
}

/// Restores the index and the working tree captured before a stash.
async fn restore_stash(cwd: &Path, entry: &Checkpoint) -> Result<(), GitError> {
    if let Some(tree) = &entry.index_tree_sha {
        run_git(
            cwd,
            vec!["read-tree".into(), tree.clone()],
            RunOptions::default(),
            None,
            None,
        )
        .await?;
    }
    // Untracked files live in a separate tree, so they need their own pass.
    if let Some(tree) = &entry.worktree_tree_sha {
        checkout_tree_into_worktree(cwd, tree).await?;
    }
    if let Some(tree) = &entry.untracked_tree_sha {
        checkout_tree_into_worktree(cwd, tree).await?;
    }
    Ok(())
}

/// Materializes `tree` into the working tree through a throwaway index, so the
/// real index is untouched.
async fn checkout_tree_into_worktree(cwd: &Path, tree: &str) -> Result<(), GitError> {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp = std::env::temp_dir().join(format!("git-light-index-{}-{nanos}", std::process::id()));
    let env = vec![(
        "GIT_INDEX_FILE".to_string(),
        tmp.to_string_lossy().to_string(),
    )];
    let read = run_git(
        cwd,
        vec!["read-tree".into(), tree.to_string()],
        RunOptions {
            extra_env: env.clone(),
            ..RunOptions::default()
        },
        None,
        None,
    )
    .await;
    let result = match read {
        Ok(_) => run_git(
            cwd,
            vec!["checkout-index".into(), "--all".into(), "--force".into()],
            RunOptions {
                extra_env: env,
                ..RunOptions::default()
            },
            None,
            None,
        )
        .await
        .map(|_| ()),
        Err(err) => Err(err),
    };
    let _ = tokio::fs::remove_file(&tmp).await;
    let _ = tokio::fs::remove_file(format!("{}.lock", tmp.to_string_lossy())).await;
    result
}

/// `git stash` refuses an index holding intent-to-add entries ("Entry '…' not
/// uptodate. Cannot merge."). Older diff views added one for every untracked
/// file they showed, so drop any leftovers before stashing.
async fn clear_intent_to_add(cwd: &Path) {
    let (ok, status) = probe(
        cwd,
        &["status", "--porcelain=v1", "-z", "--untracked-files=no"],
    )
    .await;
    if !ok {
        return;
    }
    // " A" (no index change, worktree addition) is only produced by an
    // intent-to-add entry; a real staged addition reads "A ".
    let paths: Vec<&str> = status
        .split('\0')
        .filter(|entry| {
            let bytes = entry.as_bytes();
            bytes.len() > 3 && bytes[0] == b' ' && bytes[1] == b'A'
        })
        .map(|entry| &entry[3..])
        .collect();
    if paths.is_empty() {
        return;
    }
    let mut args = vec!["update-index", "--force-remove", "--"];
    args.extend(paths);
    let _ = probe(cwd, &args).await;
}

/// True when no tracked file has staged or unstaged changes. Untracked files
/// do not block a cherry-pick, so they are ignored.
async fn worktree_is_clean(cwd: &Path) -> bool {
    let (ok, status) = probe(cwd, &["status", "--porcelain", "--untracked-files=no"]).await;
    ok && status.trim().is_empty()
}

async fn cherry_pick_in_progress(cwd: &Path) -> bool {
    probe(
        cwd,
        &["rev-parse", "--verify", "--quiet", "CHERRY_PICK_HEAD"],
    )
    .await
    .0
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "kebab-case")]
enum CherryPickStep {
    Pick { sha: String },
    NoCommit { sha: String },
    Commit { sha: String },
    Amend { message: String },
}

/// Remaining steps of a multi-commit cherry-pick plan, persisted in the git
/// dir so Continue can resume after a conflict (and across restarts).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CherryPickResume {
    steps: Vec<CherryPickStep>,
    total: usize,
    parked: bool,
    start_head: String,
}

fn cherry_pick_state_path(git_dir: &Path) -> PathBuf {
    git_dir.join("git-light-cherry-pick.json")
}

fn read_cherry_pick_state(git_dir: &Path) -> Option<CherryPickResume> {
    let raw = std::fs::read_to_string(cherry_pick_state_path(git_dir)).ok()?;
    serde_json::from_str(&raw).ok()
}

fn write_cherry_pick_state(git_dir: &Path, state: &CherryPickResume) -> Result<(), GitError> {
    let json = serde_json::to_string(state)
        .map_err(|e| GitError::unknown(format!("Could not save cherry-pick plan: {e}")))?;
    std::fs::write(cherry_pick_state_path(git_dir), json)
        .map_err(|e| GitError::unknown(format!("Could not save cherry-pick plan: {e}")))
}

fn clear_cherry_pick_state(git_dir: &Path) {
    let _ = std::fs::remove_file(cherry_pick_state_path(git_dir));
}

/// Flatten a cherry-pick plan into executable steps. A single-commit group is
/// one pick (optionally amended for reword); a squash group applies every
/// commit with `--no-commit`, then commits once with the last commit's
/// message, optionally amended with the planner's combined message.
fn build_cherry_pick_steps(
    plan_entries: &[serde_json::Value],
) -> Result<(Vec<CherryPickStep>, usize), GitError> {
    struct Group {
        shas: Vec<String>,
        message: Option<String>,
    }
    let mut groups: Vec<Group> = Vec::new();
    for entry in plan_entries {
        let action = entry
            .get("action")
            .and_then(|v| v.as_str())
            .unwrap_or("pick");
        if !matches!(action, "pick" | "reword" | "squash" | "drop") {
            return Err(GitError::unknown("Invalid cherry-pick action.".to_string()));
        }
        if action == "drop" {
            continue;
        }
        let sha = checked_rev(
            entry.get("sha").and_then(|v| v.as_str()).unwrap_or(""),
            "commit",
        )?;
        let message = entry
            .get("message")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|m| !m.is_empty())
            .map(str::to_string);
        if action == "squash" {
            let Some(group) = groups.last_mut() else {
                return Err(GitError::unknown(
                    "A squash entry needs a commit to squash into.".to_string(),
                ));
            };
            group.shas.push(sha);
            if message.is_some() {
                group.message = message;
            }
        } else {
            groups.push(Group {
                shas: vec![sha],
                message: if action == "reword" { message } else { None },
            });
        }
    }
    let total = groups.iter().map(|group| group.shas.len()).sum();
    let mut steps = Vec::new();
    for group in groups {
        if group.shas.len() == 1 {
            steps.push(CherryPickStep::Pick {
                sha: group.shas[0].clone(),
            });
        } else {
            let last = group.shas.last().cloned().expect("group is not empty");
            for sha in group.shas {
                steps.push(CherryPickStep::NoCommit { sha });
            }
            steps.push(CherryPickStep::Commit { sha: last });
        }
        if let Some(message) = group.message {
            steps.push(CherryPickStep::Amend { message });
        }
    }
    Ok((steps, total))
}

async fn run_cherry_pick_command(
    cwd: &Path,
    args: Vec<String>,
    cancel: &watch::Receiver<()>,
    command_log: &std::sync::Mutex<Vec<ExecutedGitCommand>>,
) -> Result<RunResult, GitError> {
    let argv_copy = args.clone();
    let result = run_git(cwd, args, RunOptions::default(), Some(cancel.clone()), None).await;
    record_result(command_log, argv_copy, &result);
    result
}

async fn run_cherry_pick_step(
    cwd: &Path,
    step: &CherryPickStep,
    cancel: &watch::Receiver<()>,
    command_log: &std::sync::Mutex<Vec<ExecutedGitCommand>>,
) -> Result<(), GitError> {
    let args = match step {
        CherryPickStep::Pick { sha } => vec![s_arg("cherry-pick"), s_arg(sha)],
        CherryPickStep::NoCommit { sha } => {
            vec![s_arg("cherry-pick"), s_arg("--no-commit"), s_arg(sha)]
        }
        CherryPickStep::Commit { sha } => {
            vec![s_arg("commit"), s_arg("-C"), s_arg(sha)]
        }
        CherryPickStep::Amend { message } => {
            vec![
                s_arg("commit"),
                s_arg("--amend"),
                s_arg("-m"),
                s_arg(message),
            ]
        }
    };
    run_cherry_pick_command(cwd, args, cancel, command_log)
        .await
        .map(|_| ())
}

async fn drive_cherry_pick_plan(
    cwd: &Path,
    git_dir: &Path,
    cancel: &watch::Receiver<()>,
    command_log: &std::sync::Mutex<Vec<ExecutedGitCommand>>,
    state: &mut CherryPickResume,
    resuming: bool,
) -> Result<String, GitError> {
    let mut resuming = resuming;
    while let Some(step) = state.steps.first().cloned() {
        if resuming {
            resuming = false;
            match &step {
                CherryPickStep::Pick { .. } if cherry_pick_in_progress(cwd).await => {
                    run_cherry_pick_command(
                        cwd,
                        vec![s_arg("cherry-pick"), s_arg("--continue")],
                        cancel,
                        command_log,
                    )
                    .await?;
                    state.steps.remove(0);
                    write_cherry_pick_state(git_dir, state)?;
                    continue;
                }
                CherryPickStep::NoCommit { .. } => {
                    let (_, unmerged) =
                        probe(cwd, &["diff", "--name-only", "--diff-filter=U"]).await;
                    if !unmerged.trim().is_empty() {
                        return Err(GitError::unknown(
                            "Resolve all conflicts before continuing.".to_string(),
                        ));
                    }
                    state.steps.remove(0);
                    write_cherry_pick_state(git_dir, state)?;
                    continue;
                }
                _ => {}
            }
        }
        run_cherry_pick_step(cwd, &step, cancel, command_log).await?;
        state.steps.remove(0);
        write_cherry_pick_state(git_dir, state)?;
    }
    clear_cherry_pick_state(git_dir);
    let mut message = format!("Cherry-picked {} commit(s)", state.total);
    if state.parked
        && run_cherry_pick_command(cwd, vec![s_arg("stash"), s_arg("pop")], cancel, command_log)
            .await
            .is_err()
    {
        message.push_str("; restoring your local changes failed, they are kept in the stash");
    }
    Ok(message)
}

pub fn is_undo_redo_safe(state: &RepoState) -> bool {
    !state.merging
        && !state.rebasing
        && !state.cherry_picking
        && !state.reverting
        && !state.bisecting
}

/// Mirrors `journalCaptureFor` in `shared/git/undoPolicy.ts`.
pub fn journal_capture_for(kind: &str, target: Option<&str>) -> Option<JournalCapture> {
    match kind {
        "delete-branch" => target.map(|name| JournalCapture::Branch(name.to_string())),
        "commit"
        | "amend"
        | "commit-and-push"
        | "commit-and-force-push"
        | "merge"
        | "merge-continue"
        | "rebase"
        | "rebase-from-here"
        | "rebase-range"
        | "interactive-rebase"
        | "rebase-continue"
        | "cherry-pick"
        | "cherry-pick-continue"
        | "revert"
        | "revert-continue"
        | "reset-soft"
        | "reset-mixed"
        | "reset-hard"
        | "checkout"
        | "checkout-commit"
        | "checkout-tag"
        | "create-branch"
        | "pop-stash"
        | "apply-stash"
        | "apply-stash-file" => Some(JournalCapture::Head),
        "stash" | "stash-file" | "stash-files" => Some(JournalCapture::Stash),
        "stage"
        | "unstage"
        | "stage-all"
        | "unstage-all"
        | "stage-patch"
        | "unstage-patch"
        | "resolve-conflict-ours"
        | "resolve-conflict-theirs"
        | "save-conflict-resolution"
        | "mark-conflict"
        | "mark-conflict-resolved"
        | "mark-conflicts-resolved" => Some(JournalCapture::Index),
        _ => None,
    }
}

pub fn is_journalable_action(kind: &str, target: Option<&str>) -> bool {
    journal_capture_for(kind, target).is_some()
}

/// Mirrors `journalLabel` in `shared/git/undoPolicy.ts`.
pub fn journal_label(kind: &str, target: Option<&str>, meta_name: Option<&str>) -> String {
    match kind {
        "commit" => "Commit".to_string(),
        "amend" => "Amend commit".to_string(),
        "commit-and-push" => "Commit and push".to_string(),
        "commit-and-force-push" => "Commit and force push".to_string(),
        "merge" | "merge-continue" => match target {
            Some(t) if !t.is_empty() => format!("Merge {t}"),
            _ => "Merge".to_string(),
        },
        "rebase" | "rebase-continue" => match target {
            Some(t) if !t.is_empty() => format!("Rebase onto {t}"),
            _ => "Rebase".to_string(),
        },
        "rebase-from-here" => "Rebase from commit".to_string(),
        "rebase-range" => match target {
            Some(t) if !t.is_empty() => format!("Rebase {t}"),
            _ => "Rebase range".to_string(),
        },
        "interactive-rebase" => "Interactive rebase".to_string(),
        "cherry-pick" | "cherry-pick-continue" => match target {
            Some(t) if !t.is_empty() => format!("Cherry-pick {}", &t[..t.len().min(7)]),
            _ => "Cherry-pick".to_string(),
        },
        "revert" | "revert-continue" => match target {
            Some(t) if !t.is_empty() => format!("Revert {}", &t[..t.len().min(7)]),
            _ => "Revert".to_string(),
        },
        "reset-soft" => "Soft reset".to_string(),
        "reset-mixed" => "Mixed reset".to_string(),
        "reset-hard" => "Hard reset".to_string(),
        "checkout" => match target {
            Some(t) if !t.is_empty() => format!("Checkout {t}"),
            _ => "Checkout".to_string(),
        },
        "checkout-commit" => match target {
            Some(t) if !t.is_empty() => format!("Checkout {}", &t[..t.len().min(7)]),
            _ => "Checkout commit".to_string(),
        },
        "checkout-tag" => match target {
            Some(t) if !t.is_empty() => format!("Checkout tag {t}"),
            _ => "Checkout tag".to_string(),
        },
        "create-branch" => {
            let name = meta_name.or(target).unwrap_or("");
            if name.is_empty() {
                "Create branch".to_string()
            } else {
                format!("Create branch {name}")
            }
        }
        "delete-branch" => match target {
            Some(t) if !t.is_empty() => format!("Delete branch {t}"),
            _ => "Delete branch".to_string(),
        },
        "stash" => "Stash changes".to_string(),
        "stash-file" => match target {
            Some(t) if !t.is_empty() => format!("Stash {t}"),
            _ => "Stash file".to_string(),
        },
        "stash-files" => "Stash selected files".to_string(),
        "apply-stash-file" => match target {
            Some(t) if !t.is_empty() => format!("Apply {t} from stash"),
            _ => "Apply stashed file".to_string(),
        },
        "pop-stash" => "Pop stash".to_string(),
        "apply-stash" => "Apply stash".to_string(),
        "stage" | "stage-patch" => match target {
            Some(t) if !t.is_empty() => format!("Stage {t}"),
            _ => "Stage file".to_string(),
        },
        "unstage" | "unstage-patch" => match target {
            Some(t) if !t.is_empty() => format!("Unstage {t}"),
            _ => "Unstage file".to_string(),
        },
        "stage-all" => "Stage all".to_string(),
        "unstage-all" => "Unstage all".to_string(),
        "resolve-conflict-ours"
        | "resolve-conflict-theirs"
        | "save-conflict-resolution"
        | "mark-conflict-resolved" => match target {
            Some(t) if !t.is_empty() => format!("Resolve {t}"),
            _ => "Resolve conflict".to_string(),
        },
        "mark-conflicts-resolved" => "Resolve conflicts".to_string(),
        "mark-conflict" => match target {
            Some(t) if !t.is_empty() => format!("Mark {t} conflicted"),
            _ => "Mark conflicted".to_string(),
        },
        _ => kind.to_string(),
    }
}

// ---------------- rebase editor bundle ----------------

pub struct RebaseEditorBundle {
    pub env: Vec<(String, String)>,
    dir: PathBuf,
}

impl Drop for RebaseEditorBundle {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

/// Pre-built todo list + optional reword messages without an external editor.
/// Shell scripts on unix, batch files on Windows (node is not guaranteed
/// on user machines).
pub fn create_rebase_editor_bundle(
    entries: &[(String, String, String, Option<String>)],
) -> Result<RebaseEditorBundle, GitError> {
    let dir = std::env::temp_dir().join(format!("git-light-rebase-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir)
        .map_err(|e| GitError::unknown(format!("could not create rebase bundle dir: {e}")))?;
    let todo_path = dir.join("todo");
    let todo: String = entries
        .iter()
        .map(|(action, sha, subject, _)| todo_line(action, sha, subject))
        .collect();
    std::fs::write(&todo_path, &todo)
        .map_err(|e| GitError::unknown(format!("could not write rebase todo: {e}")))?;

    let rewords: Vec<String> = entries
        .iter()
        .filter_map(|(_, _, _, m)| m.clone())
        .collect();
    // Windows: drive the editors with PowerShell (`-File` + single-quoted
    // literal paths). This avoids cmd.exe command-line parsing entirely —
    // quoted `cmd /C` invocations get mangled for TEMP paths under
    // `C:\Users\...` (`'unneradmin' is not recognized as an internal or
    // external command`, even with forward slashes). Forward slashes need
    // no escaping in PowerShell; an embedded `'` is doubled. `-LiteralPath`
    // avoids wildcard parsing, and `$ErrorActionPreference = 'Stop'`
    // promotes cmdlet failures to terminating errors so git sees exit 1.
    let slash = |p: &Path| p.display().to_string().replace('\\', "/");
    let pslit = |p: &Path| slash(p).replace('\'', "''");
    let (seq_editor, msg_editor) = if cfg!(target_os = "windows") {
        let seq = dir.join("seq-editor.ps1");
        std::fs::write(
            &seq,
            format!(
                "$ErrorActionPreference = 'Stop'\nCopy-Item -LiteralPath '{}' -Destination $args[0] -Force\n",
                pslit(&todo_path)
            ),
        )
        .map_err(|e| GitError::unknown(e.to_string()))?;
        let msg_dir = dir.join("msgs");
        std::fs::create_dir_all(&msg_dir).map_err(|e| GitError::unknown(e.to_string()))?;
        for (i, msg) in rewords.iter().enumerate() {
            let mut text = msg.clone();
            if !text.ends_with('\n') {
                text.push('\n');
            }
            std::fs::write(msg_dir.join(format!("msg-{i}")), text)
                .map_err(|e| GitError::unknown(e.to_string()))?;
        }
        std::fs::write(dir.join("reword-index"), "0")
            .map_err(|e| GitError::unknown(e.to_string()))?;
        let msg = dir.join("msg-editor.ps1");
        std::fs::write(
            &msg,
            format!(
                "$ErrorActionPreference = 'Stop'\n$idx = [int](Get-Content -LiteralPath '{}' -Raw)\nCopy-Item -LiteralPath ('{}/msg-' + $idx) -Destination $args[0] -Force\nSet-Content -LiteralPath '{}' -Value ($idx + 1) -NoNewline\n",
                pslit(&dir.join("reword-index")),
                pslit(&msg_dir),
                pslit(&dir.join("reword-index"))
            ),
        )
        .map_err(|e| GitError::unknown(e.to_string()))?;
        (
            format!(
                "powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"{}\"",
                slash(&seq)
            ),
            format!(
                "powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"{}\"",
                slash(&msg)
            ),
        )
    } else {
        let seq = dir.join("seq-editor.sh");
        std::fs::write(
            &seq,
            format!("#!/bin/sh\ncp \"{}\" \"$1\"\n", todo_path.display()),
        )
        .map_err(|e| GitError::unknown(e.to_string()))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&seq, std::fs::Permissions::from_mode(0o700));
        }
        let msg_dir = dir.join("msgs");
        std::fs::create_dir_all(&msg_dir).map_err(|e| GitError::unknown(e.to_string()))?;
        for (i, msg) in rewords.iter().enumerate() {
            let mut text = msg.clone();
            if !text.ends_with('\n') {
                text.push('\n');
            }
            std::fs::write(msg_dir.join(format!("msg-{i}")), text)
                .map_err(|e| GitError::unknown(e.to_string()))?;
        }
        std::fs::write(dir.join("reword-index"), "0")
            .map_err(|e| GitError::unknown(e.to_string()))?;
        let msg = dir.join("msg-editor.sh");
        std::fs::write(
            &msg,
            format!(
                "#!/bin/sh\nIDX=$(cat \"{}\")\nIDX=${{IDX:-0}}\ncp \"{}/msg-$IDX\" \"$1\"\necho $((IDX + 1)) > \"{}\"\n",
                dir.join("reword-index").display(),
                msg_dir.display(),
                dir.join("reword-index").display()
            ),
        )
        .map_err(|e| GitError::unknown(e.to_string()))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&msg, std::fs::Permissions::from_mode(0o700));
        }
        (
            format!("sh \"{}\"", seq.display()),
            format!("sh \"{}\"", msg.display()),
        )
    };
    Ok(RebaseEditorBundle {
        env: vec![
            ("GIT_SEQUENCE_EDITOR".to_string(), seq_editor),
            ("GIT_EDITOR".to_string(), msg_editor),
        ],
        dir,
    })
}

// ---------------- execute ----------------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecutedGitCommand {
    pub argv: Vec<String>,
    pub command: String,
    pub stdout: String,
    pub stderr: String,
    pub exit_code: Option<i32>,
    pub ok: bool,
    pub truncated: bool,
}

/// Per-stream cap for the command log sent to the renderer. The full
/// 8MiB `MAX_OUTPUT_BYTES` buffer is kept for internal use; only a small
/// prefix crosses the IPC boundary so a verbose `fetch/push` never
/// balloons renderer memory.
pub const MAX_COMMAND_LOG_CHARS: usize = 8 * 1024;

fn format_git_command(argv: &[String]) -> String {
    let mut out = String::from("git");
    for a in argv {
        out.push(' ');
        if a.chars()
            .any(|c| c.is_whitespace() || c == '"' || c == '\'')
        {
            out.push('"');
            for c in a.chars() {
                if c == '"' {
                    out.push('\\');
                }
                out.push(c);
            }
            out.push('"');
        } else {
            out.push_str(a);
        }
    }
    out
}

fn truncate_for_log(text: &str) -> (String, bool) {
    if text.len() <= MAX_COMMAND_LOG_CHARS {
        return (text.to_string(), false);
    }
    let mut end = MAX_COMMAND_LOG_CHARS;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    (format!("{}…", &text[..end]), true)
}

impl ExecutedGitCommand {
    fn from_success(argv: Vec<String>, stdout: &str, stderr: &str, exit_code: Option<i32>) -> Self {
        let (stdout_t, t1) = truncate_for_log(stdout);
        let (stderr_t, t2) = truncate_for_log(stderr);
        Self {
            command: format_git_command(&argv),
            argv,
            stdout: stdout_t,
            stderr: stderr_t,
            exit_code,
            ok: true,
            truncated: t1 || t2,
        }
    }

    fn from_failure(argv: Vec<String>, stderr_fallback: &str) -> Self {
        let (stderr_t, truncated) = truncate_for_log(stderr_fallback);
        Self {
            command: format_git_command(&argv),
            argv,
            stdout: String::new(),
            stderr: stderr_t,
            exit_code: None,
            ok: false,
            truncated,
        }
    }
}

fn record_result(
    log: &std::sync::Mutex<Vec<ExecutedGitCommand>>,
    argv: Vec<String>,
    result: &Result<RunResult, GitError>,
) {
    let mut guard = match log.lock() {
        Ok(g) => g,
        Err(_) => return,
    };
    if guard.len() >= 50 {
        return;
    }
    match result {
        Ok(r) => guard.push(ExecutedGitCommand::from_success(
            argv,
            &r.stdout,
            &r.stderr,
            r.exit_code,
        )),
        Err(e) => guard.push(ExecutedGitCommand::from_failure(argv, &e.message)),
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActionEnvelope {
    pub ok: bool,
    pub message: String,
    /// A successful action that changed nothing (e.g. stash with no changes).
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub noop: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<GitError>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub conflicts: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub commands: Option<Vec<ExecutedGitCommand>>,
}

impl ActionEnvelope {
    fn ok(message: String) -> Self {
        Self {
            ok: true,
            message,
            noop: false,
            error: None,
            conflicts: None,
            commands: None,
        }
    }

    fn noop(message: String) -> Self {
        Self {
            noop: true,
            ..Self::ok(message)
        }
    }

    pub fn err(error: GitError) -> Self {
        let conflicts = error.files.clone().filter(|f| !f.is_empty());
        Self {
            ok: false,
            message: error.message.clone(),
            noop: false,
            error: Some(error),
            conflicts,
            commands: None,
        }
    }

    fn with_commands(mut self, commands: Vec<ExecutedGitCommand>) -> Self {
        if !commands.is_empty() {
            self.commands = Some(commands);
        }
        self
    }
}

fn meta_str<'a>(meta: &'a serde_json::Value, key: &str) -> Option<&'a str> {
    meta.get(key)?.as_str()
}

fn meta_bool(meta: &serde_json::Value, key: &str) -> bool {
    meta.get(key).and_then(|v| v.as_bool()).unwrap_or(false)
}

fn s_arg(value: &str) -> String {
    value.to_string()
}

/// Paths carried by a working-tree action: `meta.paths` for a batch selection,
/// otherwise the single `target` path.
fn action_paths(target: Option<&str>, meta: &serde_json::Value) -> Vec<String> {
    let from_meta: Vec<String> = meta
        .get("paths")
        .and_then(|v| v.as_array())
        .map(|paths| {
            paths
                .iter()
                .filter_map(|v| v.as_str())
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    if from_meta.is_empty() {
        target.map(str::to_string).into_iter().collect()
    } else {
        from_meta
    }
}

fn stage_message(verb: &str, paths: &[String]) -> String {
    if paths.len() == 1 {
        format!("{verb} {}", paths[0])
    } else {
        format!("{verb} {} files", paths.len())
    }
}

/// `git pull` argv for the fast-forward policy selected in the toolbar.
/// Unknown values are rejected instead of silently falling back.
fn pull_args(mode: Option<&str>) -> Result<Vec<String>, GitError> {
    match mode {
        None | Some("ff-only") => Ok(vec![
            s_arg("pull"),
            s_arg("--autostash"),
            s_arg("--ff-only"),
        ]),
        Some("ff") => Ok(vec![s_arg("pull"), s_arg("--autostash"), s_arg("--ff")]),
        Some("rebase") => Ok(vec![s_arg("pull"), s_arg("--autostash"), s_arg("--rebase")]),
        Some(other) => Err(GitError::unknown(format!("Unknown pull mode: {other}."))),
    }
}

/// Checked-out branch and its configured upstream ("origin/main") as
/// `(branch, upstream)`. Detached HEAD or a branch without upstream yields
/// `None` for the missing half.
async fn branch_and_upstream(cwd: &Path) -> (Option<String>, Option<String>) {
    let (_, branch) = probe(cwd, &["symbolic-ref", "--quiet", "--short", "HEAD"]).await;
    let branch = branch.trim();
    let (ok, upstream) = probe(
        cwd,
        &[
            "rev-parse",
            "--abbrev-ref",
            "--symbolic-full-name",
            "@{upstream}",
        ],
    )
    .await;
    (
        (!branch.is_empty()).then(|| branch.to_string()),
        (ok && !upstream.trim().is_empty()).then(|| upstream.trim().to_string()),
    )
}

/// Whether the upstream names the same branch, as `push.default=simple`
/// requires. A branch created from `origin/main` can otherwise inherit
/// `origin/main` as upstream, and a plain `git push` then exits 128 while a
/// plain `git pull` merges `main` into the feature branch.
fn upstream_tracks_branch(branch: Option<&str>, upstream: Option<&str>) -> bool {
    match (branch, upstream) {
        (Some(branch), Some(upstream)) => upstream
            .split_once('/')
            .is_some_and(|(_, remote_branch)| remote_branch == branch),
        _ => false,
    }
}

/// Cap for captured git output (stdout/stderr each). Prevents a huge
/// `git log/diff/status` from ballooning renderer memory.
pub const MAX_OUTPUT_BYTES: usize = 8 * 1024 * 1024;

fn truncate_output(mut buf: Vec<u8>) -> Vec<u8> {
    if buf.len() > MAX_OUTPUT_BYTES {
        buf.truncate(MAX_OUTPUT_BYTES);
    }
    buf
}

/// Reject values that could be parsed as CLI flags or inject new argv
/// entries (e.g. a branch named `-h` or a ref containing a newline).
fn reject_option_like(value: &str, what: &str) -> Result<(), GitError> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(GitError::unknown(format!("{what} is required.")));
    }
    if trimmed.starts_with('-') || trimmed.contains(['\0', '\n', '\r']) {
        return Err(GitError::unknown(format!("Invalid {what}.")));
    }
    Ok(())
}

fn checked_target<'a>(target: Option<&'a str>, what: &str) -> Result<&'a str, GitError> {
    let value = target
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| GitError::unknown(format!("{what} is required.")))?;
    reject_option_like(value, what)?;
    Ok(value)
}

fn checked_meta<'a>(
    meta: &'a serde_json::Value,
    key: &str,
    what: &str,
) -> Result<&'a str, GitError> {
    let value = meta
        .get(key)
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| GitError::unknown(format!("{what} is required.")))?;
    reject_option_like(value, what)?;
    Ok(value)
}

/// A rev spec is valid when it is short, has no whitespace/control chars,
/// and does not look like a CLI flag. Git itself is the final validator.
fn checked_rev(value: &str, what: &str) -> Result<String, GitError> {
    let trimmed = value.trim();
    reject_option_like(trimmed, what)?;
    if trimmed.len() > 256 || trimmed.contains(char::is_whitespace) || trimmed.contains('\0') {
        return Err(GitError::unknown(format!("Invalid {what}.")));
    }
    Ok(trimmed.to_string())
}

/// Single-line text for the rebase todo file: newlines would inject extra
/// todo entries, so collapse them to spaces.
fn todo_line(action: &str, sha: &str, subject: &str) -> String {
    let clean = |s: &str| s.replace(['\r', '\n'], " ");
    format!("{} {} {}\n", clean(action), clean(sha), clean(subject))
}

/// Full execute flow: journal checkpoint, route, push-undo, progress.
/// Mirrors `GitProvider.execute`.
#[allow(clippy::too_many_arguments)]
pub async fn execute_action(
    operation_id: &str,
    cwd: &Path,
    git_dir: &Path,
    kind: &str,
    target: Option<&str>,
    meta: &serde_json::Value,
    journal: &tokio::sync::Mutex<Journal>,
    ops: &tokio::sync::Mutex<Operations>,
    emit: &(dyn Fn(&str, Option<u32>, bool) + Send + Sync),
    repo_active: &(dyn Fn() -> bool + Send + Sync),
) -> ActionEnvelope {
    let cancel_rx = ops.lock().await.register(operation_id);
    let repo_state = read_repo_state(git_dir);

    let squash_merge = kind == "merge"
        && meta
            .get("squash")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
    // `git stash push` records the pre-stash index and working tree in the
    // stash commit itself, so capturing them up front would scan the working
    // tree twice. Rebuild the checkpoint from that commit after it succeeds.
    let derives_from_stash = kind == "stash" || kind == "stash-files";
    let capture_kind = if squash_merge || derives_from_stash {
        None
    } else {
        journal_capture_for(kind, target)
    };
    let stash_count_before = if derives_from_stash {
        Some(stash_reflog_count(cwd).await)
    } else {
        None
    };
    let mut checkpoint = None;
    if let Some(cap) = capture_kind {
        if let Ok(mut cp) = journal.lock().await.capture(cwd, &cap).await {
            match kind {
                "reset-soft" => cp.reset_mode = Some("soft".to_string()),
                "reset-mixed" => cp.reset_mode = Some("mixed".to_string()),
                "reset-hard" => cp.reset_mode = Some("hard".to_string()),
                _ => {}
            }
            checkpoint = Some(cp);
        }
    }

    emit("Starting…", Some(0), false);
    let progress_cb = |phase: &str| emit(phase, None, false);
    let command_log = std::sync::Mutex::new(Vec::<ExecutedGitCommand>::new());
    let result = route_action(
        cwd,
        git_dir,
        kind,
        target,
        meta,
        journal,
        &cancel_rx,
        &progress_cb,
        &repo_state,
        &command_log,
    )
    .await;
    ops.lock().await.unregister(operation_id);
    let commands = command_log.into_inner().unwrap_or_default();
    let journalizable = is_journalable_action(kind, target);
    let undo_label = || {
        // A batch action has no `target`; label it by its path count.
        let batch = meta
            .get("paths")
            .and_then(|v| v.as_array())
            .filter(|paths| paths.len() > 1)
            .map(|paths| format!("{} files", paths.len()));
        journal_label(
            kind,
            batch.as_deref().or(target),
            meta.get("name").and_then(|v| v.as_str()),
        )
    };

    match result {
        Ok(message) => {
            let checkpoint = match stash_count_before {
                Some(before) => {
                    if stash_reflog_count(cwd).await > before {
                        checkpoint_from_stash(cwd).await.ok()
                    } else {
                        None
                    }
                }
                None => checkpoint,
            };
            if let Some(cp) = checkpoint {
                // A concurrent tab switch can land here after the backend
                // moved on; never journal into another repository's stack.
                if journalizable && repo_active() {
                    let label = undo_label();
                    journal.lock().await.push_undo(cp, label, cwd);
                }
            }
            emit("Done", Some(100), true);
            if matches!(kind, "stash" | "stash-file" | "stash-files")
                && message == "No local changes to stash"
            {
                ActionEnvelope::noop(message).with_commands(commands)
            } else {
                ActionEnvelope::ok(message).with_commands(commands)
            }
        }
        Err(error) => {
            // `commit-and-push` commits first and pushes second: a failed push
            // must not lose the undo entry for the commit that did land.
            if matches!(kind, "commit-and-push" | "commit-and-force-push") {
                if let Some(cp) = checkpoint {
                    let head_moved = current_head(cwd)
                        .await
                        .map(|head| head != cp.head_sha)
                        .unwrap_or(false);
                    if head_moved && repo_active() {
                        let label = undo_label();
                        journal.lock().await.push_undo(cp, label, cwd);
                    }
                }
            }
            emit("Done", Some(100), true);
            ActionEnvelope::err(error).with_commands(commands)
        }
    }
}

fn is_lfs_missing(message: &str) -> bool {
    let m = message.to_lowercase();
    m.contains("not a git command")
        || m.match_indices("lfs")
            .any(|(i, _)| m[i..].contains("not found"))
}

fn lfs_error(error: GitError) -> GitError {
    if is_lfs_missing(&error.message) {
        GitError::unknown("Git LFS is not installed. Install git-lfs, then retry.".to_string())
    } else {
        error
    }
}

#[allow(clippy::too_many_lines)]
#[allow(clippy::too_many_arguments)]
async fn route_action(
    cwd: &Path,
    git_dir: &Path,
    kind: &str,
    target: Option<&str>,
    meta: &serde_json::Value,
    journal: &tokio::sync::Mutex<Journal>,
    cancel: &watch::Receiver<()>,
    on_progress: &(dyn Fn(&str) + Send + Sync),
    repo_state: &RepoState,
    command_log: &std::sync::Mutex<Vec<ExecutedGitCommand>>,
) -> Result<String, GitError> {
    let run = |args: Vec<String>| {
        let cancel_c = cancel.clone();
        async move {
            let argv_copy = args.clone();
            let res = run_git(cwd, args, RunOptions::default(), Some(cancel_c), None).await;
            record_result(command_log, argv_copy, &res);
            res
        }
    };
    let run_allow = |args: Vec<String>| {
        let cancel_c = cancel.clone();
        async move {
            let argv_copy = args.clone();
            let res = run_git(
                cwd,
                args,
                RunOptions {
                    allow_failure: true,
                    ..RunOptions::default()
                },
                Some(cancel_c),
                None,
            )
            .await;
            record_result(command_log, argv_copy, &res);
            res
        }
    };
    let run_stream = |args: Vec<String>, op: &str| {
        let cancel_c = cancel.clone();
        let op_owned = op.to_string();
        async move {
            let argv_copy = args.clone();
            let res = run_git_streaming(
                cwd,
                args,
                RunOptions {
                    timeout: remote_timeout_for(&op_owned).or(RunOptions::default().timeout),
                    ..RunOptions::default()
                },
                Some(cancel_c),
                on_progress,
            )
            .await;
            record_result(command_log, argv_copy, &res);
            res
        }
    };
    let no_target = || GitError::unknown("No target specified.".to_string());

    // Semantic validation (argv arrays already prevent shell injection, but
    // a value like `-h` would still be parsed as a flag by git itself).
    // Ref-like targets are validated per-kind below via `checked_target`;
    // here we reject obviously dangerous targets early for the ref family.
    if let Some(target) = target {
        let ref_kinds = [
            "checkout",
            "merge",
            "rebase",
            "rebase-from-here",
            "rebase-range",
            "cherry-pick",
            "reset-soft",
            "reset-mixed",
            "reset-hard",
            "revert",
            "create-branch",
            "rename-branch",
            "delete-branch",
            "force-delete-branch",
            "set-upstream",
            "delete-tag",
            "create-tag",
            "bisect-good",
            "bisect-bad",
        ];
        if ref_kinds.contains(&kind) {
            reject_option_like(target.trim(), "target")?;
        }
        if kind == "stage-patch" || kind == "discard-patch" {
            let patch = meta.get("patch").and_then(|v| v.as_str()).unwrap_or("");
            if !patch.starts_with("diff --git") || patch.contains('\0') {
                return Err(GitError::unknown("Invalid patch.".to_string()));
            }
        }
    }

    match kind {
        "fetch" => {
            run_stream(vec![s_arg("fetch"), s_arg("--all")], "fetch").await?;
            Ok("Fetched from all remotes".to_string())
        }
        "fetch-all" => {
            run_stream(
                vec![s_arg("fetch"), s_arg("--all"), s_arg("--prune")],
                "fetch-all",
            )
            .await?;
            Ok("Fetched and pruned remotes".to_string())
        }
        "pull" => {
            match target.map(str::trim).filter(|t| !t.is_empty()) {
                // A branch that is not checked out cannot be merged or rebased
                // into the working tree, so update just its ref and only when
                // the remote is a fast-forward of it.
                Some(branch) => {
                    reject_option_like(branch, "branch")?;
                    let remote = meta_str(meta, "remote").unwrap_or("origin");
                    reject_option_like(remote, "remote")?;
                    let remote_branch = meta_str(meta, "remoteBranch").unwrap_or(branch);
                    reject_option_like(remote_branch, "remote branch")?;
                    // Fetch the remote branch without a destination ref: git
                    // refuses to fetch into a branch checked out in any
                    // worktree, not just this checkout. The local ref is then
                    // moved by hand, still fast-forward only.
                    run_stream(
                        vec![s_arg("fetch"), s_arg(remote), s_arg(remote_branch)],
                        "pull",
                    )
                    .await?;
                    let local_ref = format!("refs/heads/{branch}");
                    let fetched = run_allow(vec![
                        s_arg("rev-parse"),
                        s_arg("--verify"),
                        s_arg("FETCH_HEAD^{commit}"),
                    ])
                    .await?;
                    let new_tip = fetched.stdout.trim();
                    if fetched.exit_code != Some(0) || new_tip.is_empty() {
                        return Err(GitError::unknown(format!(
                            "Could not resolve the fetched tip of {remote}/{remote_branch}."
                        )));
                    }
                    let existing = run_allow(vec![
                        s_arg("rev-parse"),
                        s_arg("--verify"),
                        s_arg(&local_ref),
                    ])
                    .await?;
                    let old_tip =
                        (existing.exit_code == Some(0)).then(|| existing.stdout.trim().to_string());
                    if old_tip.as_deref() == Some(new_tip) {
                        return Ok(format!("{branch} is already up to date"));
                    }
                    if let Some(old_tip) = old_tip.as_deref() {
                        let ff = run_allow(vec![
                            s_arg("merge-base"),
                            s_arg("--is-ancestor"),
                            s_arg(old_tip),
                            s_arg(new_tip),
                        ])
                        .await?;
                        if ff.exit_code != Some(0) {
                            return Err(GitError::unknown(format!(
                                "Cannot fast-forward {branch}: it has commits not in {remote}/{remote_branch}."
                            )));
                        }
                    }
                    // A branch checked out in another worktree cannot be
                    // moved without also updating that checkout, or its files
                    // would drift from HEAD. Fast-forward it there instead.
                    let worktrees =
                        run_allow(vec![s_arg("worktree"), s_arg("list"), s_arg("--porcelain")])
                            .await?;
                    let main_path = cwd.to_string_lossy();
                    let holder = crate::refs::parse_worktrees(&worktrees.stdout, &main_path)
                        .into_iter()
                        .find(|worktree| worktree.branch == branch);
                    if let Some(worktree) = holder {
                        run(vec![
                            s_arg("-C"),
                            s_arg(&worktree.path),
                            s_arg("merge"),
                            s_arg("--ff-only"),
                            s_arg(new_tip),
                        ])
                        .await?;
                        return Ok(format!(
                            "Fast-forwarded {branch} from {remote}/{remote_branch}"
                        ));
                    }
                    let mut update = vec![s_arg("update-ref"), s_arg(&local_ref), s_arg(new_tip)];
                    // Compare-and-swap so a concurrent move is not lost.
                    if let Some(old_tip) = old_tip.as_deref() {
                        update.push(s_arg(old_tip));
                    }
                    run(update).await?;
                    Ok(format!(
                        "Fast-forwarded {branch} from {remote}/{remote_branch}"
                    ))
                }
                None => {
                    // A plain `git pull` follows the upstream. Refuse when the
                    // upstream names a different branch (e.g. `origin/main` on
                    // a feature branch): that silently merges `main` in.
                    let (branch, upstream) = branch_and_upstream(cwd).await;
                    if let (Some(branch), Some(upstream)) = (branch.as_deref(), upstream.as_deref())
                    {
                        if !upstream_tracks_branch(Some(branch), Some(upstream)) {
                            return Err(GitError::unknown(format!(
                                "{branch} tracks {upstream}, so pulling would merge it into {branch}. Set the upstream to {branch} first."
                            )));
                        }
                    }
                    let args = pull_args(meta_str(meta, "mode"))?;
                    run_stream(args, "pull").await?;
                    Ok("Pulled latest changes".to_string())
                }
            }
        }
        "push" => match target.map(str::trim).filter(|t| !t.is_empty()) {
            Some(branch) => {
                reject_option_like(branch, "branch")?;
                let remote = meta_str(meta, "remote").unwrap_or("origin");
                reject_option_like(remote, "remote")?;
                let remote_branch = meta_str(meta, "remoteBranch").unwrap_or(branch);
                reject_option_like(remote_branch, "remote branch")?;
                run_stream(
                    vec![
                        s_arg("push"),
                        s_arg(remote),
                        format!("{branch}:{remote_branch}"),
                    ],
                    "push",
                )
                .await?;
                Ok(format!("Pushed {branch} to {remote}/{remote_branch}"))
            }
            None => {
                // A plain `git push` needs an upstream that names the same
                // branch (`push.default=simple`). A branch that was never
                // published has none, and one created from a remote branch can
                // inherit e.g. `origin/main`, which `git push` refuses with
                // exit 128. Treat both as unpublished and publish `HEAD` under
                // its own name, setting the upstream as most Git clients do.
                let (branch, upstream) = branch_and_upstream(cwd).await;
                if upstream_tracks_branch(branch.as_deref(), upstream.as_deref()) {
                    run_stream(vec![s_arg("push")], "push").await?;
                    Ok("Pushed to remote".to_string())
                } else {
                    run_stream(
                        vec![
                            s_arg("push"),
                            s_arg("--set-upstream"),
                            s_arg("origin"),
                            s_arg("HEAD"),
                        ],
                        "push",
                    )
                    .await?;
                    Ok("Published branch to origin".to_string())
                }
            }
        },
        "force-push" => {
            run_stream(
                vec![s_arg("push"), s_arg("--force-with-lease")],
                "force-push",
            )
            .await?;
            Ok("Force-pushed to remote".to_string())
        }
        "push-tags" => {
            run_stream(vec![s_arg("push"), s_arg("--tags")], "push-tags").await?;
            Ok("Pushed tags".to_string())
        }
        "prune" => {
            let remote = meta_str(meta, "remote")
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or("origin");
            reject_option_like(remote, "remote")?;
            run(vec![s_arg("remote"), s_arg("prune"), s_arg(remote)]).await?;
            Ok(format!("Pruned stale remote branches ({remote})"))
        }
        "remote-add" => {
            let name = checked_target(target, "remote name")?;
            let url = checked_meta(meta, "url", "remote URL")?;
            run(vec![s_arg("remote"), s_arg("add"), s_arg(name), s_arg(url)]).await?;
            Ok(format!("Added remote {name}"))
        }
        "sync" => {
            run_stream(vec![s_arg("fetch"), s_arg("--all")], "fetch").await?;
            run_stream(vec![s_arg("pull"), s_arg("--ff-only")], "pull").await?;
            Ok("Synced with remote".to_string())
        }

        "stash" => {
            let msg = meta_str(meta, "message").unwrap_or("WIP");
            clear_intent_to_add(cwd).await;
            let mut args = vec![s_arg("stash"), s_arg("push"), s_arg("-m"), s_arg(msg)];
            if meta_bool(meta, "includeUntracked") {
                args.push(s_arg("-u"));
            }
            if meta_bool(meta, "keepIndex") {
                args.push(s_arg("-k"));
            }
            let result = run(args).await?;
            // `git stash push` exits 0 with this message when the tree has
            // nothing to save; reporting success would claim a stash that does
            // not exist.
            if result.stdout.contains("No local changes to save") {
                return Ok("No local changes to stash".to_string());
            }
            Ok("Saved working tree to stash".to_string())
        }
        "stash-file" => {
            let t = target.ok_or_else(no_target)?;
            let safe = crate::diff::assert_path_inside_repo(&cwd.to_string_lossy(), t)?;
            let msg = meta_str(meta, "message").unwrap_or("WIP");
            clear_intent_to_add(cwd).await;
            let result = run(vec![
                s_arg("stash"),
                s_arg("push"),
                s_arg("--include-untracked"),
                s_arg("-m"),
                s_arg(msg),
                s_arg("--"),
                s_arg(&safe),
            ])
            .await?;
            if result.stdout.contains("No local changes to save") {
                return Ok("No local changes to stash".to_string());
            }
            Ok(format!("Stashed {t}"))
        }
        "stash-files" => {
            let paths = action_paths(target, meta);
            if paths.is_empty() {
                return Err(GitError::unknown("No files specified.".to_string()));
            }
            let mut safe_paths = Vec::new();
            for path in &paths {
                safe_paths.push(crate::diff::assert_path_inside_repo(
                    &cwd.to_string_lossy(),
                    path,
                )?);
            }
            let msg = meta_str(meta, "message").unwrap_or("WIP");
            clear_intent_to_add(cwd).await;
            let mut args = vec![
                s_arg("stash"),
                s_arg("push"),
                s_arg("--include-untracked"),
                s_arg("-m"),
                s_arg(msg),
                s_arg("--"),
            ];
            args.extend(safe_paths.iter().map(|path| s_arg(path)));
            let result = run(args).await?;
            if result.stdout.contains("No local changes to save") {
                return Ok("No local changes to stash".to_string());
            }
            Ok(format!("Stashed {} files", safe_paths.len()))
        }
        "ignore-file" => {
            let t = target.ok_or_else(no_target)?;
            let safe = crate::diff::assert_path_inside_repo(&cwd.to_string_lossy(), t)?;
            let pattern = match meta_str(meta, "scope").unwrap_or("file") {
                "folder" => match safe.rsplit_once('/') {
                    Some((dir, _)) if !dir.is_empty() => format!("{dir}/"),
                    _ => return Err(GitError::unknown("This file has no folder.".to_string())),
                },
                "extension" => {
                    let ext = Path::new(&safe)
                        .extension()
                        .and_then(|e| e.to_str())
                        .unwrap_or("");
                    if ext.is_empty() {
                        return Err(GitError::unknown("This file has no extension.".to_string()));
                    }
                    format!("*.{ext}")
                }
                _ => safe.clone(),
            };
            let gitignore = cwd.join(".gitignore");
            let mut content = match tokio::fs::read_to_string(&gitignore).await {
                Ok(existing) => existing,
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => String::new(),
                Err(error) => {
                    return Err(GitError::unknown(format!(
                        "Could not read .gitignore: {error}"
                    )))
                }
            };
            if content.lines().any(|line| line.trim() == pattern) {
                return Ok(format!("{pattern} is already ignored"));
            }
            if !content.is_empty() && !content.ends_with('\n') {
                content.push('\n');
            }
            content.push_str(&pattern);
            content.push('\n');
            tokio::fs::write(&gitignore, content)
                .await
                .map_err(|e| GitError::unknown(format!("Could not update .gitignore: {e}")))?;
            if meta_bool(meta, "stopTracking") {
                let (tracked, _) = probe(cwd, &["ls-files", "--error-unmatch", "--", &safe]).await;
                if tracked {
                    run(vec![
                        s_arg("rm"),
                        s_arg("--cached"),
                        s_arg("--"),
                        s_arg(&safe),
                    ])
                    .await?;
                    return Ok(format!("Ignored and stopped tracking {safe}"));
                }
            }
            Ok(format!("Ignored {pattern}"))
        }
        "create-patch" => {
            let t = target.ok_or_else(no_target)?;
            let safe = crate::diff::assert_path_inside_repo(&cwd.to_string_lossy(), t)?;
            let save_path = meta_str(meta, "savePath")
                .map(str::trim)
                .filter(|p| !p.is_empty() && !p.contains('\0'))
                .ok_or_else(|| GitError::unknown("No save location specified.".to_string()))?;
            let result = run(vec![
                s_arg("diff"),
                s_arg("HEAD"),
                s_arg("--"),
                s_arg(&safe),
            ])
            .await?;
            if result.stdout.trim().is_empty() {
                return Err(GitError::unknown(
                    "No tracked changes to export for this file.".to_string(),
                ));
            }
            tokio::fs::write(save_path, result.stdout)
                .await
                .map_err(|e| GitError::unknown(format!("Could not write patch: {e}")))?;
            Ok(format!("Exported patch to {save_path}"))
        }
        "delete-file" => {
            let t = target.ok_or_else(no_target)?;
            let safe = crate::diff::assert_path_inside_repo(&cwd.to_string_lossy(), t)?;
            let full = cwd.join(&safe);
            let metadata = tokio::fs::symlink_metadata(&full)
                .await
                .map_err(|e| GitError::unknown(format!("Could not delete file: {e}")))?;
            if metadata.file_type().is_dir() {
                tokio::fs::remove_dir_all(&full)
                    .await
                    .map_err(|e| GitError::unknown(format!("Could not delete folder: {e}")))?;
            } else {
                tokio::fs::remove_file(&full)
                    .await
                    .map_err(|e| GitError::unknown(format!("Could not delete file: {e}")))?;
            }
            Ok(format!("Deleted {t}"))
        }
        "pop-stash" => {
            let stash_ref = checked_rev(target.unwrap_or("stash@{0}"), "stash")?;
            run(vec![s_arg("stash"), s_arg("pop"), s_arg(&stash_ref)]).await?;
            Ok("Popped stash".to_string())
        }
        "apply-stash" => {
            let stash_ref = checked_rev(target.unwrap_or("stash@{0}"), "stash")?;
            run(vec![s_arg("stash"), s_arg("apply"), s_arg(&stash_ref)]).await?;
            Ok("Applied stash".to_string())
        }
        "apply-stash-file" => {
            let t = checked_target(target, "file")?;
            let safe = crate::diff::assert_path_inside_repo(&cwd.to_string_lossy(), t)?;
            let stash_ref = checked_rev(meta_str(meta, "stash").unwrap_or("stash@{0}"), "stash")?;
            // Files that were untracked when the stash was created live in the
            // stash's third parent, not in its main tree.
            let third_parent_path = format!("{stash_ref}^3:{safe}");
            let (untracked_in_stash, _) = probe(cwd, &["cat-file", "-e", &third_parent_path]).await;
            if untracked_in_stash {
                if cwd.join(&safe).exists() {
                    return Err(GitError::unknown(format!(
                        "{safe} already exists; remove it before applying the stashed file."
                    )));
                }
                run(vec![
                    s_arg("checkout"),
                    s_arg(&format!("{stash_ref}^3")),
                    s_arg("--"),
                    s_arg(&safe),
                ])
                .await?;
                run(vec![s_arg("reset"), s_arg("--"), s_arg(&safe)]).await?;
            } else {
                let patch = run(vec![
                    s_arg("diff"),
                    s_arg("--binary"),
                    s_arg(&format!("{stash_ref}^1")),
                    s_arg(&stash_ref),
                    s_arg("--"),
                    s_arg(&safe),
                ])
                .await?;
                if patch.stdout.trim().is_empty() {
                    // No diff against the base: restore straight from the stash
                    // tree (also handles a file whose mode-only change is the
                    // only difference).
                    run(vec![
                        s_arg("restore"),
                        s_arg(&format!("--source={stash_ref}")),
                        s_arg("--worktree"),
                        s_arg("--"),
                        s_arg(&safe),
                    ])
                    .await?;
                } else {
                    let argv = vec![s_arg("apply")];
                    let res = run_git(
                        cwd,
                        argv.clone(),
                        RunOptions {
                            input: Some(patch.stdout),
                            ..RunOptions::default()
                        },
                        Some(cancel.clone()),
                        None,
                    )
                    .await;
                    record_result(command_log, argv, &res);
                    res?;
                }
            }
            Ok(format!("Applied {t} from {stash_ref}"))
        }
        "drop-stash" => {
            let stash_ref = checked_rev(target.unwrap_or("stash@{0}"), "stash")?;
            run(vec![s_arg("stash"), s_arg("drop"), s_arg(&stash_ref)]).await?;
            Ok("Dropped stash".to_string())
        }
        "rename-stash" => {
            let stash_ref = &checked_rev(target.unwrap_or("stash@{0}"), "stash")?;
            let message = meta_str(meta, "message").map(str::trim).unwrap_or("");
            if message.is_empty() {
                return Err(GitError::unknown("Stash message is required.".to_string()));
            }
            let rev = run(vec![s_arg("rev-parse"), s_arg(stash_ref)]).await?;
            let sha = rev.stdout.trim().to_string();
            if sha.is_empty() {
                return Err(GitError::unknown(
                    "Could not resolve stash ref.".to_string(),
                ));
            }
            // `stash store` with the same sha while the ref exists is a no-op,
            // so drop first (sha stays in the object db) then re-store.
            run(vec![s_arg("stash"), s_arg("drop"), s_arg(stash_ref)]).await?;
            run(vec![
                s_arg("stash"),
                s_arg("store"),
                s_arg("-m"),
                s_arg(message),
                s_arg(&sha),
            ])
            .await
            .map_err(|_| {
                GitError::unknown(format!(
                    "Renamed stash was dropped but re-storing failed (recover with {sha})."
                ))
            })?;
            Ok("Renamed stash".to_string())
        }

        "stage" => {
            let paths = action_paths(target, meta);
            if paths.is_empty() {
                return Err(GitError::unknown("No file specified.".to_string()));
            }
            let mut args = vec![s_arg("add"), s_arg("--")];
            for path in &paths {
                args.push(s_arg(&crate::diff::assert_path_inside_repo(
                    &cwd.to_string_lossy(),
                    path,
                )?));
            }
            run(args).await?;
            Ok(stage_message("Staged", &paths))
        }
        "unstage" => {
            let paths = action_paths(target, meta);
            if paths.is_empty() {
                return Err(GitError::unknown("No file specified.".to_string()));
            }
            let mut args = vec![s_arg("restore"), s_arg("--staged"), s_arg("--")];
            for path in &paths {
                args.push(s_arg(&crate::diff::assert_path_inside_repo(
                    &cwd.to_string_lossy(),
                    path,
                )?));
            }
            run(args).await?;
            Ok(stage_message("Unstaged", &paths))
        }
        "stage-all" => {
            run(vec![s_arg("add"), s_arg("-A")]).await?;
            Ok("Staged all changes".to_string())
        }
        "unstage-all" => {
            run(vec![
                s_arg("restore"),
                s_arg("--staged"),
                s_arg("--"),
                s_arg("."),
            ])
            .await?;
            Ok("Unstaged all changes".to_string())
        }
        "discard-file" => {
            let paths = action_paths(target, meta);
            if paths.is_empty() {
                return Err(GitError::unknown("No file specified.".to_string()));
            }
            for path in &paths {
                let safe = crate::diff::assert_path_inside_repo(&cwd.to_string_lossy(), path)?;
                let attempt = run(vec![
                    s_arg("restore"),
                    s_arg("--source=HEAD"),
                    s_arg("--staged"),
                    s_arg("--worktree"),
                    s_arg("--"),
                    s_arg(&safe),
                ])
                .await;
                if let Err(error) = attempt {
                    // Untracked files are unknown to git — restore fails with a
                    // pathspec error, so delete them from disk instead.
                    let msg = error.message.to_lowercase();
                    if msg.contains("did not match any file") && msg.contains("known to git") {
                        let full = cwd.join(&safe);
                        // `remove_file` fails on a directory, so the file
                        // attempt doubles as the is-a-dir check.
                        if tokio::fs::remove_file(&full).await.is_err() {
                            let _ = tokio::fs::remove_dir_all(&full).await;
                        }
                    } else {
                        return Err(error);
                    }
                }
            }
            Ok(stage_message("Discarded changes in", &paths))
        }
        "discard-all" => {
            run(vec![
                s_arg("restore"),
                s_arg("--source=HEAD"),
                s_arg("--staged"),
                s_arg("--worktree"),
                s_arg("--"),
                s_arg("."),
            ])
            .await?;
            Ok("Discarded all changes".to_string())
        }
        "restore-file" => {
            let t = target.ok_or_else(|| GitError::unknown("No file specified.".to_string()))?;
            let sha = checked_rev(meta_str(meta, "sha").unwrap_or("HEAD"), "revision")?;
            let safe = crate::diff::assert_path_inside_repo(&cwd.to_string_lossy(), t)?;
            run(vec![
                s_arg("restore"),
                s_arg("--source"),
                s_arg(&sha),
                s_arg("--"),
                s_arg(&safe),
            ])
            .await?;
            Ok(format!("Restored {t} from {}", &sha[..sha.len().min(7)]))
        }

        "stage-patch" | "unstage-patch" => {
            let t = target.ok_or_else(|| GitError::unknown("No file specified.".to_string()))?;
            let patch = meta_str(meta, "patch").unwrap_or("");
            if patch.trim().is_empty() {
                return Err(GitError::unknown("No patch specified.".to_string()));
            }
            let safe = crate::diff::assert_path_inside_repo(&cwd.to_string_lossy(), t)?;
            if meta_bool(meta, "intentToAdd") {
                run_allow(vec![s_arg("add"), s_arg("-N"), s_arg("--"), s_arg(&safe)]).await?;
            }
            if !patch.starts_with("diff --git") {
                return Err(GitError::unknown("Invalid patch.".to_string()));
            }
            let mut apply_args = vec![
                s_arg("apply"),
                s_arg("--cached"),
                s_arg(&format!("--include={safe}")),
            ];
            if kind == "unstage-patch" {
                apply_args.push(s_arg("-R"));
            }
            {
                let argv_copy = apply_args.clone();
                let res = run_git(
                    cwd,
                    apply_args,
                    RunOptions {
                        input: Some(patch.to_string()),
                        ..RunOptions::default()
                    },
                    Some(cancel.clone()),
                    None,
                )
                .await;
                record_result(command_log, argv_copy, &res);
                res?;
            }
            Ok(if kind == "unstage-patch" {
                format!("Unstaged hunk in {t}")
            } else {
                format!("Staged hunk in {t}")
            })
        }
        "discard-patch" => {
            let t = target.ok_or_else(|| GitError::unknown("No file specified.".to_string()))?;
            let patch = meta_str(meta, "patch").unwrap_or("");
            if patch.trim().is_empty() {
                return Err(GitError::unknown("No patch specified.".to_string()));
            }
            let safe = crate::diff::assert_path_inside_repo(&cwd.to_string_lossy(), t)?;
            if meta_bool(meta, "intentToAdd") {
                run_allow(vec![s_arg("add"), s_arg("-N"), s_arg("--"), s_arg(&safe)]).await?;
            }
            if !patch.starts_with("diff --git") {
                return Err(GitError::unknown("Invalid patch.".to_string()));
            }
            {
                let argv_copy = vec![
                    s_arg("apply"),
                    s_arg("-R"),
                    s_arg(&format!("--include={safe}")),
                ];
                let res = run_git(
                    cwd,
                    argv_copy.clone(),
                    RunOptions {
                        input: Some(patch.to_string()),
                        ..RunOptions::default()
                    },
                    Some(cancel.clone()),
                    None,
                )
                .await;
                record_result(command_log, argv_copy, &res);
                res?;
            }
            Ok(format!("Discarded hunk in {t}"))
        }

        "resolve-conflict-ours" | "resolve-conflict-theirs" => {
            let t = target.ok_or_else(|| GitError::unknown("No file specified.".to_string()))?;
            let safe = crate::diff::assert_path_inside_repo(&cwd.to_string_lossy(), t)?;
            let side = if kind == "resolve-conflict-ours" {
                "--ours"
            } else {
                "--theirs"
            };
            run(vec![
                s_arg("checkout"),
                s_arg(side),
                s_arg("--"),
                s_arg(&safe),
            ])
            .await?;
            run(vec![s_arg("add"), s_arg("--"), s_arg(&safe)]).await?;
            let label = if kind == "resolve-conflict-ours" {
                "ours"
            } else {
                "theirs"
            };
            Ok(format!("Resolved {t} using {label}"))
        }
        "save-conflict-resolution" => {
            let t = target.ok_or_else(|| GitError::unknown("No file specified.".to_string()))?;
            let safe = crate::diff::assert_path_inside_repo(&cwd.to_string_lossy(), t)?;
            let content = meta_str(meta, "content")
                .ok_or_else(|| GitError::unknown("No resolved content provided.".to_string()))?;
            if crate::diff::parse_conflict_markers(content).has_markers {
                return Err(GitError::unknown(format!(
                    "{t} still contains conflict markers; resolve them before saving."
                )));
            }
            let (probed, unmerged) = probe(cwd, &["ls-files", "--unmerged", "--", &safe]).await;
            if !probed || unmerged.trim().is_empty() {
                return Err(GitError::unknown(format!(
                    "{t} is no longer conflicted; reload before saving."
                )));
            }
            let full = cwd.join(&safe);
            let uses_crlf = tokio::fs::read_to_string(&full)
                .await
                .map(|existing| existing.contains("\r\n"))
                .unwrap_or(false);
            let normalized = content.replace("\r\n", "\n");
            let final_content = if uses_crlf {
                normalized.replace('\n', "\r\n")
            } else {
                normalized
            };
            tokio::fs::write(&full, final_content.as_bytes())
                .await
                .map_err(|e| GitError::unknown(format!("could not write resolved file: {e}")))?;
            run(vec![s_arg("add"), s_arg("--"), s_arg(&safe)]).await?;
            Ok(format!("Saved and staged {t}"))
        }
        "mark-conflict" => {
            let t = target.ok_or_else(|| GitError::unknown("No file specified.".to_string()))?;
            let safe = crate::diff::assert_path_inside_repo(&cwd.to_string_lossy(), t)?;
            // `git add` keeps the pre-resolution stages in the index's
            // resolve-undo data; this restores them as unmerged entries.
            run(vec![
                s_arg("update-index"),
                s_arg("--unresolve"),
                s_arg("--"),
                s_arg(&safe),
            ])
            .await?;
            let (_, unmerged) = probe(cwd, &["ls-files", "--unmerged", "--", &safe]).await;
            if unmerged.trim().is_empty() {
                return Err(GitError::unknown(format!(
                    "{t} has no resolved conflict to restore."
                )));
            }
            let mut has_ours = false;
            let mut has_theirs = false;
            for line in unmerged.lines() {
                if let Some((meta, _)) = line.split_once('\t') {
                    match meta.split_whitespace().nth(2) {
                        Some("2") => has_ours = true,
                        Some("3") => has_theirs = true,
                        _ => {}
                    }
                }
            }
            // Content conflicts can recreate the marker file; delete/modify
            // conflicts only have one side so their index state is enough.
            if has_ours && has_theirs {
                let _ = run_allow(vec![
                    s_arg("checkout"),
                    s_arg("-m"),
                    s_arg("--"),
                    s_arg(&safe),
                ])
                .await;
            }
            Ok(format!("Marked {t} as conflicted"))
        }
        "mark-conflict-resolved" => {
            let t = target.ok_or_else(|| GitError::unknown("No file specified.".to_string()))?;
            let safe = crate::diff::assert_path_inside_repo(&cwd.to_string_lossy(), t)?;
            // Manual "mark resolved" stages whatever is on disk, like GitKraken,
            // so conflicts are never blocked by leftover markers.
            run(vec![s_arg("add"), s_arg("--"), s_arg(&safe)]).await?;
            Ok(format!("Marked {t} as resolved"))
        }
        "mark-conflicts-resolved" => {
            let paths = action_paths(target, meta);
            if paths.is_empty() {
                return Err(GitError::unknown("No files specified.".to_string()));
            }
            let mut marked = 0usize;
            for path in &paths {
                let safe = crate::diff::assert_path_inside_repo(&cwd.to_string_lossy(), path)?;
                run(vec![s_arg("add"), s_arg("--"), s_arg(&safe)]).await?;
                marked += 1;
            }
            Ok(format!("Marked {marked} resolved"))
        }

        "commit" => {
            let title = meta_str(meta, "message").map(str::trim).unwrap_or("");
            if title.is_empty() {
                return Err(GitError::new(
                    "NothingToCommit",
                    "Commit message is required.".to_string(),
                ));
            }
            let mut args = vec![s_arg("commit"), s_arg("-m"), s_arg(title)];
            if let Some(body) = meta_str(meta, "body")
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                args.push(s_arg("-m"));
                args.push(s_arg(body));
            }
            if meta_bool(meta, "signOff") {
                args.push(s_arg("--signoff"));
            }
            if meta_bool(meta, "sign") {
                args.push(s_arg("-S"));
            }
            run(args).await?;
            Ok("Created commit".to_string())
        }
        "amend" => {
            let title = meta_str(meta, "message").map(str::trim).unwrap_or("");
            let mut args = vec![s_arg("commit"), s_arg("--amend"), s_arg("--no-edit")];
            if !title.is_empty() {
                args = vec![s_arg("commit"), s_arg("--amend"), s_arg("-m"), s_arg(title)];
                if let Some(body) = meta_str(meta, "body")
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                {
                    args.push(s_arg("-m"));
                    args.push(s_arg(body));
                }
            }
            if meta_bool(meta, "signOff") {
                args.push(s_arg("--signoff"));
            }
            if meta_bool(meta, "sign") {
                args.push(s_arg("-S"));
            }
            run(args).await?;
            Ok("Amended commit".to_string())
        }
        "commit-and-push" | "commit-and-force-push" => {
            let commit_kind = if meta_bool(meta, "amend") {
                "amend"
            } else {
                "commit"
            };
            Box::pin(route_action(
                cwd,
                git_dir,
                commit_kind,
                target,
                meta,
                journal,
                cancel,
                on_progress,
                repo_state,
                command_log,
            ))
            .await?;
            let push_kind = if kind == "commit-and-force-push" {
                "force-push"
            } else {
                "push"
            };
            Box::pin(route_action(
                cwd,
                git_dir,
                push_kind,
                None,
                meta,
                journal,
                cancel,
                on_progress,
                repo_state,
                command_log,
            ))
            .await?;
            Ok(if meta_bool(meta, "amend") {
                if kind == "commit-and-force-push" {
                    "Amended and force-pushed".to_string()
                } else {
                    "Amended and pushed".to_string()
                }
            } else if kind == "commit-and-force-push" {
                "Committed and force-pushed".to_string()
            } else {
                "Committed and pushed".to_string()
            })
        }

        "checkout" => {
            let t = checked_target(target, "branch")?;
            if let Some(remote) = meta_str(meta, "remote") {
                let remote = remote.trim();
                reject_option_like(remote, "remote")?;
                let remote_ref = format!("{remote}/{t}");
                let created = run_allow(vec![
                    s_arg("checkout"),
                    s_arg("-b"),
                    s_arg(t),
                    s_arg(&remote_ref),
                ])
                .await?;
                if created.exit_code != Some(0) {
                    run(vec![s_arg("checkout"), s_arg(t)]).await?;
                }
            } else {
                run(vec![s_arg("checkout"), s_arg(t)]).await?;
            }
            Ok(format!("Checked out {t}"))
        }
        "checkout-commit" => {
            let t = target.ok_or_else(no_target)?;
            let rev = checked_rev(t, "commit")?;
            run(vec![s_arg("checkout"), s_arg("--detach"), s_arg(&rev)]).await?;
            Ok(format!(
                "Checked out {} (detached HEAD)",
                &rev[..rev.len().min(7)]
            ))
        }
        "create-branch" => {
            let name = match meta_str(meta, "name")
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                Some(name) => {
                    reject_option_like(name, "branch name")?;
                    name.to_string()
                }
                None => checked_target(target, "branch name")?.to_string(),
            };
            if let Some(start) = meta_str(meta, "startPoint") {
                let start = checked_rev(start, "start point")?;
                // `--no-track`: starting from a remote-tracking branch must not
                // make the new branch (usually a different name) push to and
                // pull from that branch. That config makes plain `git push`
                // fail with "upstream branch ... does not match".
                run(vec![
                    s_arg("checkout"),
                    s_arg("--no-track"),
                    s_arg("-b"),
                    s_arg(&name),
                    s_arg(&start),
                ])
                .await?;
            } else {
                run(vec![s_arg("checkout"), s_arg("-b"), s_arg(&name)]).await?;
            }
            Ok(format!("Created and checked out {name}"))
        }
        "rename-branch" => {
            let new_name = meta_str(meta, "newName")
                .or(meta_str(meta, "name"))
                .map(str::trim)
                .unwrap_or("");
            if new_name.is_empty() {
                return Err(GitError::unknown("Branch names required.".to_string()));
            }
            reject_option_like(new_name, "branch name")?;
            let t = checked_target(target, "branch")?;
            run(vec![
                s_arg("branch"),
                s_arg("-m"),
                s_arg(t),
                s_arg(new_name),
            ])
            .await?;
            Ok(format!("Renamed branch to {new_name}"))
        }
        "delete-branch" => {
            let t = checked_target(target, "branch")?;
            // GitKraken-style: deleting a branch never blocks on merge state.
            // The journal captures the ref so Undo can recreate it.
            run(vec![s_arg("branch"), s_arg("-D"), s_arg(t)]).await?;
            Ok(format!("Deleted branch {t}"))
        }
        "delete-remote-branch" => {
            let t = checked_target(target, "remote branch")?;
            let explicit = meta_str(meta, "remote").map(str::trim).unwrap_or("");
            if !explicit.is_empty() {
                reject_option_like(explicit, "remote")?;
            }
            let (remote, branch) = if !explicit.is_empty() {
                (explicit.to_string(), t.to_string())
            } else if let Some(slash) = t.find('/') {
                (t[..slash].to_string(), t[slash + 1..].to_string())
            } else {
                ("origin".to_string(), t.to_string())
            };
            if branch.is_empty() {
                return Err(GitError::unknown("No remote branch specified.".to_string()));
            }
            reject_option_like(&remote, "remote")?;
            reject_option_like(&branch, "branch")?;
            run(vec![
                s_arg("push"),
                s_arg(&remote),
                s_arg("--delete"),
                s_arg(&branch),
            ])
            .await?;
            Ok(format!("Deleted remote branch {branch}"))
        }
        "set-upstream" => {
            let t = checked_target(target, "upstream")?;
            // Upstream must be `<remote>/<branch>`; validate both halves.
            let (remote, branch) = t.split_once('/').ok_or_else(|| {
                GitError::unknown("Upstream must be <remote>/<branch>.".to_string())
            })?;
            reject_option_like(remote, "remote")?;
            reject_option_like(branch, "branch")?;
            run(vec![s_arg("branch"), s_arg("-u"), s_arg(t)]).await?;
            Ok(format!("Set upstream to {t}"))
        }
        "compare-branches" => {
            let t = checked_target(target, "branch")?;
            let other = checked_meta(meta, "other", "branch")?;
            let out = run(vec![
                s_arg("log"),
                s_arg("--oneline"),
                s_arg(&format!("{t}..{other}")),
            ])
            .await?;
            let count = out.stdout.lines().filter(|l| !l.trim().is_empty()).count();
            Ok(format!("{count} commits in {other} not in {t}"))
        }

        "worktree-add" => {
            let wt_path = meta_str(meta, "path").unwrap_or("");
            if wt_path.trim().is_empty() {
                return Err(GitError::unknown("Worktree path required.".to_string()));
            }
            reject_option_like(wt_path.trim(), "worktree path")?;
            let mut args = vec![s_arg("worktree"), s_arg("add"), s_arg(wt_path)];
            if let Some(branch) = meta_str(meta, "branch") {
                let branch = branch.trim();
                if !branch.is_empty() {
                    reject_option_like(branch, "branch")?;
                    args.push(s_arg(branch));
                }
            }
            run(args).await?;
            Ok(format!("Added worktree at {wt_path}"))
        }
        "worktree-remove" => {
            let t = checked_target(target, "worktree path")?;
            let force = meta.get("force").and_then(|v| v.as_bool()).unwrap_or(false);
            let mut args = vec![s_arg("worktree"), s_arg("remove")];
            if force {
                args.push(s_arg("--force"));
            }
            args.push(s_arg(t));
            match run(args).await {
                Ok(_) => Ok(format!("Removed worktree at {t}")),
                // A stale entry whose checkout `.git` link is gone fails git's
                // worktree validation. `worktree prune` clears that metadata.
                Err(err)
                    if err
                        .message
                        .contains("validation failed, cannot remove working tree") =>
                {
                    run(vec![s_arg("worktree"), s_arg("prune")]).await?;
                    Ok(format!("Removed stale worktree at {t}"))
                }
                Err(err) => Err(err),
            }
        }

        "lfs-track" => {
            let t = checked_target(target, "tracking pattern")?;
            run(vec![s_arg("lfs"), s_arg("track"), s_arg(t)])
                .await
                .map_err(lfs_error)?;
            Ok(format!("Tracking {t} with Git LFS"))
        }
        "lfs-untrack" => {
            let t = checked_target(target, "tracking pattern")?;
            run(vec![s_arg("lfs"), s_arg("untrack"), s_arg(t)])
                .await
                .map_err(lfs_error)?;
            Ok(format!("Stopped tracking {t} with Git LFS"))
        }
        "lfs-prune" => {
            run(vec![s_arg("lfs"), s_arg("prune")])
                .await
                .map_err(lfs_error)?;
            Ok("Pruned local Git LFS objects".to_string())
        }

        "merge" => {
            let t = checked_target(target, "branch")?;
            let mut args = vec![s_arg("merge"), s_arg("--autostash")];
            if meta_bool(meta, "ffOnly") {
                args.push(s_arg("--ff-only"));
            } else if meta_bool(meta, "noFf") {
                args.push(s_arg("--no-ff"));
            } else if meta_bool(meta, "squash") {
                args.push(s_arg("--squash"));
            }
            args.push(s_arg(t));
            run(args).await?;
            if meta_bool(meta, "squash") {
                Ok(format!("Squashed {t} — review staged changes and commit"))
            } else {
                Ok(format!("Merged {t}"))
            }
        }
        "merge-continue" => {
            run(vec![s_arg("merge"), s_arg("--continue")]).await?;
            Ok("Merge completed".to_string())
        }
        "merge-abort" => {
            run(vec![s_arg("merge"), s_arg("--abort")]).await?;
            Ok("Merge aborted".to_string())
        }

        "rebase" => {
            let t = checked_target(target, "upstream")?;
            run(vec![s_arg("rebase"), s_arg("--autostash"), s_arg(t)]).await?;
            Ok(format!("Rebased onto {t}"))
        }
        "rebase-range" => {
            let onto = checked_target(target, "branch")?;
            let upstream = checked_rev(
                meta_str(meta, "upstream").ok_or_else(|| {
                    GitError::unknown("No upstream commit specified.".to_string())
                })?,
                "upstream commit",
            )?;
            run(vec![
                s_arg("rebase"),
                s_arg("--autostash"),
                s_arg("--onto"),
                s_arg(onto),
                s_arg(&upstream),
            ])
            .await?;
            Ok(format!("Rebased commits onto {onto}"))
        }
        "rebase-from-here" => {
            let t = target.ok_or_else(|| GitError::unknown("No commit specified.".to_string()))?;
            let rev = checked_rev(t, "commit")?;
            // Rebase the current branch onto `rev`, replaying only commits that
            // are not already reachable from it. Using the merge base as the
            // upstream keeps every commit after the fork point; `HEAD~1` here
            // would replay just the tip and drop everything in between.
            let merge_base = run(vec![s_arg("merge-base"), s_arg(&rev), s_arg("HEAD")]).await?;
            let upstream = merge_base.stdout.trim();
            if upstream.is_empty() {
                return Err(GitError::unknown(
                    "The selected commit shares no history with the current branch.".to_string(),
                ));
            }
            run(vec![
                s_arg("rebase"),
                s_arg("--autostash"),
                s_arg("--onto"),
                s_arg(&rev),
                s_arg(upstream),
            ])
            .await?;
            Ok(format!(
                "Rebased current branch onto {}",
                &rev[..rev.len().min(7)]
            ))
        }
        "interactive-rebase" => {
            let t = target.ok_or_else(|| GitError::unknown("No base specified.".to_string()))?;
            let base = checked_rev(t, "base")?;
            let entries = meta
                .get("entries")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            if entries.is_empty() {
                return Err(GitError::unknown("No rebase plan specified.".to_string()));
            }
            if entries.len() > 500 {
                return Err(GitError::unknown("Rebase plan is too large.".to_string()));
            }
            const REBASE_ACTIONS: &[&str] = &["pick", "reword", "edit", "squash", "fixup", "drop"];
            let mut todo_entries = Vec::new();
            for e in &entries {
                let action = e.get("action").and_then(|v| v.as_str()).unwrap_or("pick");
                if !REBASE_ACTIONS.contains(&action) {
                    return Err(GitError::unknown("Invalid rebase action.".to_string()));
                }
                let sha = e.get("sha").and_then(|v| v.as_str()).unwrap_or("");
                let sha = checked_rev(sha, "commit")?;
                let subject = e.get("subject").and_then(|v| v.as_str()).unwrap_or("");
                if subject.len() > 4096 {
                    return Err(GitError::unknown("Rebase subject is too long.".to_string()));
                }
                let message = e
                    .get("message")
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
                todo_entries.push((
                    action.to_string(),
                    sha.to_string(),
                    subject.to_string(),
                    message,
                ));
            }
            let bundle = create_rebase_editor_bundle(&todo_entries)?;
            let env: Vec<(String, String)> = bundle.env.clone();
            let argv_copy = vec![
                s_arg("rebase"),
                s_arg("--autostash"),
                s_arg("-i"),
                s_arg(&base),
            ];
            let result = run_git(
                cwd,
                argv_copy.clone(),
                RunOptions {
                    timeout: None,
                    extra_env: env,
                    ..RunOptions::default()
                },
                Some(cancel.clone()),
                None,
            )
            .await;
            record_result(command_log, argv_copy, &result);
            drop(bundle);
            result?;
            Ok("Interactive rebase started".to_string())
        }
        "rebase-continue" => {
            run(vec![s_arg("rebase"), s_arg("--continue")]).await?;
            Ok("Rebase continued".to_string())
        }
        "rebase-abort" => {
            run(vec![s_arg("rebase"), s_arg("--abort")]).await?;
            Ok("Rebase aborted".to_string())
        }
        "rebase-skip" => {
            run(vec![s_arg("rebase"), s_arg("--skip")]).await?;
            Ok("Rebase skipped commit".to_string())
        }

        "cherry-pick" => {
            let plan_entries = meta
                .get("entries")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            let commit = meta.get("commit").and_then(|v| v.as_bool()).unwrap_or(true);

            if !plan_entries.is_empty() {
                if plan_entries.len() > 500 {
                    return Err(GitError::unknown(
                        "Cherry-pick plan is too large.".to_string(),
                    ));
                }
                let (steps, total) = build_cherry_pick_steps(&plan_entries)?;
                if steps.is_empty() {
                    return Err(GitError::unknown("No commits to cherry-pick.".to_string()));
                }
                let start_head = current_head(cwd).await?;
                let mut state = CherryPickResume {
                    steps,
                    total,
                    parked: false,
                    start_head,
                };
                if !worktree_is_clean(cwd).await {
                    clear_intent_to_add(cwd).await;
                    let before = stash_reflog_count(cwd).await;
                    run(vec![
                        s_arg("stash"),
                        s_arg("push"),
                        s_arg("-u"),
                        s_arg("-m"),
                        s_arg("git-light: before cherry-pick"),
                    ])
                    .await?;
                    state.parked = stash_reflog_count(cwd).await > before;
                }
                write_cherry_pick_state(git_dir, &state)?;
                return drive_cherry_pick_plan(
                    cwd,
                    git_dir,
                    cancel,
                    command_log,
                    &mut state,
                    false,
                )
                .await;
            }

            // Git refuses to cherry-pick when uncommitted tracked or untracked
            // changes would be overwritten. Park them first and put them back
            // afterwards, like a Git GUI does, instead of failing outright.
            let mut parked = false;
            if !worktree_is_clean(cwd).await {
                clear_intent_to_add(cwd).await;
                let before = stash_reflog_count(cwd).await;
                run(vec![
                    s_arg("stash"),
                    s_arg("push"),
                    s_arg("-u"),
                    s_arg("-m"),
                    s_arg("git-light: before cherry-pick"),
                ])
                .await?;
                parked = stash_reflog_count(cwd).await > before;
            }

            let t = target.ok_or_else(|| GitError::unknown("No commit specified.".to_string()))?;
            let rev = checked_rev(t, "commit")?;
            let mut args = vec![s_arg("cherry-pick")];
            if !commit {
                args.push(s_arg("--no-commit"));
            }
            args.push(s_arg(&rev));
            let picked = run(args).await;
            if let Err(error) = picked {
                // Put the work back only when the pick left nothing behind; a
                // conflicted or in-progress pick cannot take the stash.
                if parked && !cherry_pick_in_progress(cwd).await && worktree_is_clean(cwd).await {
                    let _ = run(vec![s_arg("stash"), s_arg("pop")]).await;
                }
                return Err(error);
            }
            let short = &rev[..rev.len().min(7)];
            let mut message = if commit {
                format!("Cherry-picked {short}")
            } else {
                format!("Applied {short} to the working tree")
            };
            if parked {
                // A failed pop keeps the stash entry, so nothing is lost.
                if run(vec![s_arg("stash"), s_arg("pop")]).await.is_err() {
                    message.push_str(
                        "; restoring your local changes failed, they are kept in the stash",
                    );
                }
            }
            Ok(message)
        }
        "cherry-pick-continue" => {
            if let Some(mut state) = read_cherry_pick_state(git_dir) {
                drive_cherry_pick_plan(cwd, git_dir, cancel, command_log, &mut state, true).await
            } else {
                run(vec![s_arg("cherry-pick"), s_arg("--continue")]).await?;
                Ok("Cherry-pick continued".to_string())
            }
        }
        "cherry-pick-abort" => {
            if let Some(state) = read_cherry_pick_state(git_dir) {
                let start = checked_rev(&state.start_head, "cherry-pick start")?;
                run(vec![s_arg("reset"), s_arg("--hard"), s_arg(&start)]).await?;
                clear_cherry_pick_state(git_dir);
                let mut message = "Cherry-pick aborted".to_string();
                if state.parked && run(vec![s_arg("stash"), s_arg("pop")]).await.is_err() {
                    message.push_str(
                        "; restoring your local changes failed, they are kept in the stash",
                    );
                }
                Ok(message)
            } else {
                run(vec![s_arg("cherry-pick"), s_arg("--abort")]).await?;
                Ok("Cherry-pick aborted".to_string())
            }
        }

        "bisect-start" => {
            let bad = match meta_str(meta, "bad")
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .or(target)
            {
                Some(value) => checked_rev(value, "revision")?,
                None => "HEAD".to_string(),
            };
            let good = match meta_str(meta, "good")
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                Some(value) => Some(checked_rev(value, "revision")?),
                None => None,
            };
            run(vec![s_arg("bisect"), s_arg("start")]).await?;
            let marked = async {
                run(vec![s_arg("bisect"), s_arg("bad"), s_arg(&bad)]).await?;
                if let Some(good) = good.as_ref() {
                    run(vec![s_arg("bisect"), s_arg("good"), s_arg(good)]).await?;
                }
                Ok::<(), GitError>(())
            }
            .await;
            if let Err(error) = marked {
                run(vec![s_arg("bisect"), s_arg("reset")]).await.ok();
                return Err(error);
            }
            Ok(match good.as_ref() {
                Some(good) => format!("Bisecting {bad} against {good}"),
                None => format!("Bisect started at {bad}"),
            })
        }
        "bisect-good" => {
            if let Some(t) = target {
                let rev = checked_rev(t, "revision")?;
                run(vec![s_arg("bisect"), s_arg("good"), s_arg(&rev)]).await?;
            } else {
                run(vec![s_arg("bisect"), s_arg("good")]).await?;
            }
            Ok("Marked commit as good".to_string())
        }
        "bisect-bad" => {
            if let Some(t) = target {
                let rev = checked_rev(t, "revision")?;
                run(vec![s_arg("bisect"), s_arg("bad"), s_arg(&rev)]).await?;
            } else {
                run(vec![s_arg("bisect"), s_arg("bad")]).await?;
            }
            Ok("Marked commit as bad".to_string())
        }
        "bisect-skip" => {
            run(vec![s_arg("bisect"), s_arg("skip")]).await?;
            Ok("Skipped commit during bisect".to_string())
        }
        "bisect-reset" => {
            run(vec![s_arg("bisect"), s_arg("reset")]).await?;
            Ok("Bisect ended".to_string())
        }

        "reset-soft" => {
            let rev = checked_rev(target.unwrap_or("HEAD"), "revision")?;
            run(vec![s_arg("reset"), s_arg("--soft"), s_arg(&rev)]).await?;
            Ok("Soft reset complete".to_string())
        }
        "reset-mixed" => {
            let rev = checked_rev(target.unwrap_or("HEAD"), "revision")?;
            run(vec![s_arg("reset"), s_arg("--mixed"), s_arg(&rev)]).await?;
            Ok("Mixed reset complete".to_string())
        }
        "reset-hard" => {
            let rev = checked_rev(target.unwrap_or("HEAD"), "revision")?;
            run(vec![s_arg("reset"), s_arg("--hard"), s_arg(&rev)]).await?;
            Ok("Hard reset complete".to_string())
        }

        "revert" => {
            let t = target.ok_or_else(|| GitError::unknown("No commit specified.".to_string()))?;
            let rev = checked_rev(t, "commit")?;
            run(vec![s_arg("revert"), s_arg("--no-edit"), s_arg(&rev)]).await?;
            Ok(format!("Reverted {}", &rev[..rev.len().min(7)]))
        }
        "revert-continue" => {
            run(vec![s_arg("revert"), s_arg("--continue")]).await?;
            Ok("Revert continued".to_string())
        }
        "revert-abort" => {
            run(vec![s_arg("revert"), s_arg("--abort")]).await?;
            Ok("Revert aborted".to_string())
        }

        "create-tag" | "tag" => {
            let name = match meta_str(meta, "name")
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                Some(name) => {
                    reject_option_like(name, "tag name")?;
                    name.to_string()
                }
                None => checked_target(target, "tag name")?.to_string(),
            };
            let mut args = if meta_bool(meta, "annotated") {
                vec![
                    s_arg("tag"),
                    s_arg("-a"),
                    s_arg(&name),
                    s_arg("-m"),
                    s_arg(meta_str(meta, "message").unwrap_or(&name)),
                ]
            } else {
                vec![s_arg("tag"), s_arg(&name)]
            };
            if let Some(sha) = meta_str(meta, "sha") {
                let sha = sha.trim();
                if !sha.is_empty() {
                    args.push(s_arg(&checked_rev(sha, "revision")?));
                }
            }
            run(args).await?;
            Ok(format!("Created tag {name}"))
        }
        "delete-tag" => {
            let t = checked_target(target, "tag")?;
            run(vec![s_arg("tag"), s_arg("-d"), s_arg(t)]).await?;
            Ok(format!("Deleted tag {t}"))
        }
        "checkout-tag" => {
            let t = checked_target(target, "tag")?;
            run(vec![s_arg("checkout"), s_arg("--detach"), s_arg(t)]).await?;
            Ok(format!("Checked out tag {t}"))
        }

        "refresh" => Ok("Repository refreshed".to_string()),
        "undo" => {
            if !is_undo_redo_safe(repo_state) {
                return Err(GitError::unknown(
                    "Cannot undo while an operation is in progress.".to_string(),
                ));
            }
            journal.lock().await.undo(cwd).await
        }
        "redo" => {
            if !is_undo_redo_safe(repo_state) {
                return Err(GitError::unknown(
                    "Cannot redo while an operation is in progress.".to_string(),
                ));
            }
            journal.lock().await.redo(cwd).await
        }
        "open-terminal" | "reveal-in-finder" | "open-file" | "open-remote" | "copy-sha"
        | "open-on-github" => Ok("Handled in renderer".to_string()),
        _ => Err(GitError::unknown(format!("Unsupported action: {kind}"))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_authentication_failures() {
        let err = classify_git_error("fatal: Authentication failed for 'https://x'", Some(128));
        assert_eq!(err.code, "Authentication");
        assert!(err.message.contains("Authentication failed"));
    }

    #[test]
    fn classifies_conflicts_with_files() {
        let err = classify_git_error(
            "CONFLICT (content): Merge conflict in src/a.ts\nAuto-merging src/b.ts",
            Some(1),
        );
        assert_eq!(err.code, "MergeConflict");
        assert_eq!(
            err.files.unwrap(),
            vec!["src/a.ts".to_string(), "src/b.ts".to_string()]
        );
    }

    #[test]
    fn classifies_network_and_dirty_states() {
        assert_eq!(
            classify_git_error("fatal: could not resolve host github.com", Some(128)).code,
            "Network"
        );
        assert_eq!(
            classify_git_error("error: Your local changes would be overwritten", Some(1)).code,
            "DirtyWorktree"
        );
        assert_eq!(
            classify_git_error("fatal: not a git repository", Some(128)).code,
            "NotARepository"
        );
        assert_eq!(
            classify_git_error("nothing to commit, working tree clean", Some(1)).code,
            "NothingToCommit"
        );
    }

    #[test]
    fn dirty_checkout_lists_the_conflicting_paths() {
        let err = classify_git_error(
            "error: Your local changes to the following files would be overwritten by checkout:\n\
             \t.claude/commands/a.md\n\
             \t.claude/commands/b.md\n\
             Please commit your changes or stash them before you switch branches.\n\
             Aborting",
            Some(1),
        );
        assert_eq!(err.code, "DirtyWorktree");
        assert_eq!(
            err.files.unwrap(),
            vec![
                ".claude/commands/a.md".to_string(),
                ".claude/commands/b.md".to_string()
            ]
        );
    }

    #[test]
    fn unknown_errors_carry_exit_code() {
        let err = classify_git_error("", Some(1));
        assert_eq!(err.code, "Unknown");
        assert_eq!(err.detail.as_deref(), Some("git exited with code 1"));
    }

    #[test]
    fn journal_labels_match_shared_policy() {
        assert_eq!(journal_label("commit", None, None), "Commit");
        assert_eq!(journal_label("merge", Some("main"), None), "Merge main");
        assert_eq!(journal_label("merge", None, None), "Merge");
        assert_eq!(
            journal_label("cherry-pick", Some("abcdef12345"), None),
            "Cherry-pick abcdef1"
        );
        assert_eq!(
            journal_label("create-branch", None, Some("feat")),
            "Create branch feat"
        );
        assert_eq!(journal_label("stage", Some("a.ts"), None), "Stage a.ts");
        assert_eq!(journal_label("weird-kind", None, None), "weird-kind");
    }

    #[test]
    fn capture_table_matches_shared_policy() {
        assert_eq!(
            journal_capture_for("stage", None),
            Some(JournalCapture::Index)
        );
        assert_eq!(
            journal_capture_for("merge", Some("main")),
            Some(JournalCapture::Head)
        );
        assert_eq!(
            journal_capture_for("delete-branch", Some("feat")),
            Some(JournalCapture::Branch("feat".to_string()))
        );
        assert_eq!(journal_capture_for("delete-branch", None), None);
        assert_eq!(journal_capture_for("push", None), None);
        assert_eq!(journal_capture_for("refresh", None), None);
        assert!(is_journalable_action("commit", None));
        assert!(!is_journalable_action("push", None));
    }

    #[test]
    fn undo_redo_safety_flags() {
        let mut state = RepoState {
            detached_head: false,
            merging: true,
            rebasing: false,
            cherry_picking: false,
            reverting: false,
            bisecting: false,
            operation_label: None,
            operation_source: None,
            merge_message: None,
        };
        assert!(!is_undo_redo_safe(&state));
        state.merging = false;
        assert!(is_undo_redo_safe(&state));
    }

    #[test]
    fn rebase_bundle_writes_todo_and_cleans_up() {
        let dir = {
            let bundle = create_rebase_editor_bundle(&[
                (
                    "pick".to_string(),
                    "abc123".to_string(),
                    "first".to_string(),
                    None,
                ),
                (
                    "reword".to_string(),
                    "def456".to_string(),
                    "second".to_string(),
                    Some("Better title".to_string()),
                ),
            ])
            .expect("bundle");
            let todo = std::fs::read_to_string(bundle.dir.join("todo")).expect("todo file");
            assert_eq!(todo, "pick abc123 first\nreword def456 second\n");
            assert!(bundle.dir.join("msgs").join("msg-0").exists());
            assert_eq!(bundle.env.len(), 2);
            bundle.dir.clone()
        };
        assert!(!dir.exists(), "bundle dir must be cleaned up on drop");
    }

    /// End-to-end proof that the Windows `.ps1` editors drive a real
    /// `git rebase -i`. Runtime-gated (not `#[cfg]`) so it type-checks on
    /// every platform; it only executes on Windows CI.
    #[tokio::test]
    async fn windows_rebase_bundle_drives_real_rebase() {
        if !cfg!(target_os = "windows") {
            return;
        }
        let (_dir, cwd) = init_repo().await;
        let run = |args: Vec<String>| run_git(&cwd, args, RunOptions::default(), None, None);
        std::fs::write(cwd.join("b.txt"), "two\n").unwrap();
        run(vec!["add".into(), "-A".into()]).await.expect("add");
        run(vec!["commit".into(), "-m".into(), "second".into()])
            .await
            .expect("commit");
        let log = run(vec!["log".into(), "--reverse".into(), "--format=%H".into()])
            .await
            .expect("log");
        let shas: Vec<&str> = log.stdout.lines().collect();
        assert_eq!(shas.len(), 2, "unexpected log: {}", log.stdout);
        let bundle = create_rebase_editor_bundle(&[
            (
                "pick".to_string(),
                shas[1].to_string(),
                "second".to_string(),
                None,
            ),
            (
                "pick".to_string(),
                shas[0].to_string(),
                "first".to_string(),
                None,
            ),
        ])
        .expect("bundle");
        // `allow_failure` keeps the full stdout/stderr for diagnosis;
        // the exit-code assertion below preserves the test's strength.
        let result = run_git(
            &cwd,
            vec!["rebase".into(), "-i".into(), "--root".into()],
            RunOptions {
                extra_env: bundle.env.clone(),
                allow_failure: true,
                ..RunOptions::default()
            },
            None,
            None,
        )
        .await
        .expect("spawn rebase");
        if result.exit_code != Some(0) {
            eprintln!(
                "rebase bundle failed: dir={} env={:?} exit={:?} stdout={:?} stderr={:?}",
                bundle.dir.display(),
                bundle.env,
                result.exit_code,
                result.stdout,
                result.stderr
            );
        }
        drop(bundle);
        assert_eq!(result.exit_code, Some(0), "rebase driven by .ps1 editors");
        let log = run(vec!["log".into(), "--format=%s".into()])
            .await
            .expect("log");
        assert_eq!(
            log.stdout.lines().collect::<Vec<_>>(),
            vec!["first", "second"]
        );
    }

    fn null_meta() -> serde_json::Value {
        serde_json::Value::Null
    }

    async fn init_repo() -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().expect("tempdir");
        let cwd = dir.path().to_path_buf();
        let run = |args: Vec<String>| run_git(&cwd, args, RunOptions::default(), None, None);
        run(vec!["init".into(), "-b".into(), "main".into()])
            .await
            .expect("init");
        run(vec!["config".into(), "user.email".into(), "t@t".into()])
            .await
            .expect("config");
        run(vec!["config".into(), "user.name".into(), "t".into()])
            .await
            .expect("config");
        // Deterministic LF checkouts: Windows runners default to
        // `core.autocrlf=true`, which would check out `a.txt` as CRLF and
        // break exact-content assertions below.
        run(vec![
            "config".into(),
            "core.autocrlf".into(),
            "false".into(),
        ])
        .await
        .expect("config");
        std::fs::write(cwd.join("a.txt"), "one\n").unwrap();
        run(vec!["add".into(), "-A".into()]).await.expect("add");
        run(vec!["commit".into(), "-m".into(), "first".into()])
            .await
            .expect("commit");
        (dir, cwd)
    }

    struct Harness {
        _dir: tempfile::TempDir,
        cwd: PathBuf,
        journal: tokio::sync::Mutex<Journal>,
        ops: tokio::sync::Mutex<Operations>,
    }

    impl Harness {
        async fn new() -> Self {
            let (dir, cwd) = init_repo().await;
            Self {
                _dir: dir,
                cwd,
                journal: tokio::sync::Mutex::new(Journal::default()),
                ops: tokio::sync::Mutex::new(Operations::default()),
            }
        }

        fn git_dir(&self) -> PathBuf {
            self.cwd.join(".git")
        }

        async fn exec(
            &self,
            kind: &str,
            target: Option<&str>,
            meta: &serde_json::Value,
        ) -> ActionEnvelope {
            let emit = |_: &str, _: Option<u32>, _: bool| {};
            execute_action(
                &"test-op".to_string(),
                &self.cwd,
                &self.git_dir(),
                kind,
                target,
                meta,
                &self.journal,
                &self.ops,
                &emit,
                &|| true,
            )
            .await
        }

        async fn head(&self) -> String {
            let (ok, out) = probe(&self.cwd, &["rev-parse", "HEAD"]).await;
            assert!(ok);
            out.trim().to_string()
        }
    }

    #[tokio::test]
    async fn stages_and_commits_a_file() {
        let h = Harness::new().await;
        std::fs::write(h.cwd.join("b.txt"), "two\n").unwrap();
        let env = h.exec("stage", Some("b.txt"), &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        let env = h
            .exec("commit", None, &serde_json::json!({ "message": "second" }))
            .await;
        assert!(env.ok, "{}", env.message);
        let (ok, log) = probe(&h.cwd, &["log", "--oneline"]).await;
        assert!(ok && log.contains("second"));
        // Undo restores the pre-commit HEAD.
        let before_undo = h.head().await;
        let env = h.exec("undo", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        assert_ne!(h.head().await, before_undo);
    }

    #[tokio::test]
    async fn adds_a_remote() {
        let h = Harness::new().await;
        let env = h
            .exec(
                "remote-add",
                Some("upstream"),
                &serde_json::json!({ "url": "https://example.com/repo.git" }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        let (ok, out) = probe(&h.cwd, &["remote", "-v"]).await;
        assert!(ok);
        assert!(out.contains("upstream\thttps://example.com/repo.git"));
    }

    #[tokio::test]
    async fn removes_a_worktree_with_changes_only_with_force() {
        let h = Harness::new().await;
        let worktrees = tempfile::tempdir().expect("worktree tempdir");
        let path = worktrees.path().join("wt");
        let path_str = path.to_string_lossy().to_string();
        let env = h
            .exec(
                "worktree-add",
                None,
                &serde_json::json!({ "path": path_str }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        std::fs::write(path.join("untracked.txt"), "work\n").unwrap();

        let env = h
            .exec("worktree-remove", Some(&path_str), &null_meta())
            .await;
        assert!(!env.ok);
        assert_eq!(
            env.error.as_ref().map(|e| e.code.as_str()),
            Some("DirtyWorktree")
        );

        let env = h
            .exec(
                "worktree-remove",
                Some(&path_str),
                &serde_json::json!({ "force": true }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        assert!(!path.exists());
    }

    #[tokio::test]
    async fn removes_a_stale_worktree_whose_git_link_is_missing() {
        let h = Harness::new().await;
        let worktrees = tempfile::tempdir().expect("worktree tempdir");
        let path = worktrees.path().join("wt");
        let path_str = path.to_string_lossy().to_string();
        let env = h
            .exec(
                "worktree-add",
                None,
                &serde_json::json!({ "path": path_str }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        std::fs::remove_file(path.join(".git")).unwrap();

        let env = h
            .exec("worktree-remove", Some(&path_str), &null_meta())
            .await;
        assert!(env.ok, "{}", env.message);
        let (ok, list) = probe(&h.cwd, &["worktree", "list", "--porcelain"]).await;
        assert!(ok);
        assert!(!list.contains(&path_str));
    }

    #[tokio::test]
    async fn manages_branches() {
        let h = Harness::new().await;
        let env = h
            .exec(
                "create-branch",
                None,
                &serde_json::json!({ "name": "feat" }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        let env = h.exec("checkout", Some("main"), &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        let env = h.exec("delete-branch", Some("feat"), &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        let env = h
            .exec("create-tag", None, &serde_json::json!({ "name": "v1" }))
            .await;
        assert!(env.ok, "{}", env.message);
        let env = h.exec("delete-tag", Some("v1"), &null_meta()).await;
        assert!(env.ok, "{}", env.message);
    }

    #[tokio::test]
    async fn deletes_unmerged_branch_and_undo_restores_it() {
        let h = Harness::new().await;
        let env = h
            .exec(
                "create-branch",
                None,
                &serde_json::json!({ "name": "feat" }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        let env = h.exec("checkout", Some("feat"), &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        std::fs::write(h.cwd.join("feat.txt"), "work\n").unwrap();
        let env = h.exec("stage", Some("feat.txt"), &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        let env = h
            .exec(
                "commit",
                None,
                &serde_json::json!({ "message": "feat work" }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        let feat_sha = h.head().await;
        let env = h.exec("checkout", Some("main"), &null_meta()).await;
        assert!(env.ok, "{}", env.message);

        // `feat` is not merged into main, but deletion must still succeed.
        let env = h.exec("delete-branch", Some("feat"), &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        let (exists, _) = probe(&h.cwd, &["rev-parse", "--verify", "refs/heads/feat"]).await;
        assert!(!exists);

        let env = h.exec("undo", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        let (ok, out) = probe(&h.cwd, &["rev-parse", "--verify", "refs/heads/feat"]).await;
        assert!(ok);
        assert_eq!(out.trim(), feat_sha);

        let env = h.exec("redo", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        let (exists, _) = probe(&h.cwd, &["rev-parse", "--verify", "refs/heads/feat"]).await;
        assert!(!exists);
    }

    #[tokio::test]
    async fn rebase_from_here_replays_every_commit_since_the_fork() {
        let h = Harness::new().await;
        std::fs::write(h.cwd.join("b.txt"), "two\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        let env = h
            .exec("commit", None, &serde_json::json!({ "message": "second" }))
            .await;
        assert!(env.ok, "{}", env.message);
        std::fs::write(h.cwd.join("c.txt"), "three\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        let env = h
            .exec("commit", None, &serde_json::json!({ "message": "third" }))
            .await;
        assert!(env.ok, "{}", env.message);

        let (_, first) = probe(&h.cwd, &["rev-parse", "HEAD~2"]).await;
        let first = first.trim().to_string();
        let env = h
            .exec(
                "create-branch",
                None,
                &serde_json::json!({ "name": "side", "startPoint": first }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        std::fs::write(h.cwd.join("d.txt"), "side\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        let env = h
            .exec("commit", None, &serde_json::json!({ "message": "side" }))
            .await;
        assert!(env.ok, "{}", env.message);
        let (_, side_tip) = probe(&h.cwd, &["rev-parse", "side"]).await;
        let env = h.exec("checkout", Some("main"), &null_meta()).await;
        assert!(env.ok, "{}", env.message);

        let env = h
            .exec("rebase-from-here", Some(side_tip.trim()), &null_meta())
            .await;
        assert!(env.ok, "{}", env.message);
        let (_, log) = probe(&h.cwd, &["log", "--format=%s"]).await;
        assert_eq!(
            log.lines().collect::<Vec<_>>(),
            vec!["third", "second", "side", "first"]
        );

        // Selecting an ancestor is a no-op, not history loss.
        let before = h.head().await;
        let env = h.exec("rebase-from-here", Some(&first), &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(h.head().await, before);
    }

    #[tokio::test]
    async fn rebase_range_replays_only_the_selected_range() {
        let h = Harness::new().await;
        std::fs::write(h.cwd.join("b.txt"), "two\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "second" }))
            .await;
        std::fs::write(h.cwd.join("c.txt"), "three\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "third" }))
            .await;
        let (_, first) = probe(&h.cwd, &["rev-parse", "HEAD~2"]).await;
        h.exec(
            "create-branch",
            None,
            &serde_json::json!({ "name": "feature", "startPoint": first.trim() }),
        )
        .await;
        std::fs::write(h.cwd.join("d.txt"), "feature\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "feature" }))
            .await;
        h.exec("checkout", Some("main"), &null_meta()).await;

        let env = h
            .exec(
                "rebase-range",
                Some("feature"),
                &serde_json::json!({ "upstream": first.trim() }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        let (_, log) = probe(&h.cwd, &["log", "--format=%s"]).await;
        assert_eq!(
            log.lines().collect::<Vec<_>>(),
            vec!["third", "second", "feature", "first"]
        );
    }

    #[tokio::test]
    async fn cherry_pick_plan_supports_squash_and_reword() {
        let h = Harness::new().await;
        std::fs::write(h.cwd.join("b.txt"), "two\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "second" }))
            .await;
        std::fs::write(h.cwd.join("c.txt"), "three\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "third" }))
            .await;
        let (_, second) = probe(&h.cwd, &["rev-parse", "HEAD~1"]).await;
        let (_, third) = probe(&h.cwd, &["rev-parse", "HEAD"]).await;
        let (_, first) = probe(&h.cwd, &["rev-parse", "HEAD~2"]).await;
        let env = h
            .exec(
                "create-branch",
                None,
                &serde_json::json!({ "name": "target", "startPoint": first.trim() }),
            )
            .await;
        assert!(env.ok, "{}", env.message);

        let entries = serde_json::json!([
            { "sha": second.trim(), "action": "pick", "message": "second" },
            { "sha": third.trim(), "action": "squash", "message": "combined" }
        ]);
        let env = h
            .exec(
                "cherry-pick",
                None,
                &serde_json::json!({ "entries": entries }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        let (_, log) = probe(&h.cwd, &["log", "--format=%s"]).await;
        assert_eq!(log.lines().collect::<Vec<_>>(), vec!["combined", "first"]);
    }

    #[tokio::test]
    async fn cherry_pick_plan_continues_all_commits_after_conflict() {
        let h = Harness::new().await;
        h.exec(
            "create-branch",
            None,
            &serde_json::json!({ "name": "side" }),
        )
        .await;
        std::fs::write(h.cwd.join("a.txt"), "side1\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "side1" }))
            .await;
        let s1 = h.head().await;
        std::fs::write(h.cwd.join("b.txt"), "side2\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "side2" }))
            .await;
        let s2 = h.head().await;
        std::fs::write(h.cwd.join("c.txt"), "side3\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "side3" }))
            .await;
        let s3 = h.head().await;
        h.exec("checkout", Some("main"), &null_meta()).await;
        std::fs::write(h.cwd.join("a.txt"), "main\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "main" }))
            .await;
        std::fs::write(h.cwd.join("local.txt"), "local\n").unwrap();

        let entries = serde_json::json!([
            { "sha": s1, "action": "pick", "message": "side1" },
            { "sha": s2, "action": "pick", "message": "side2" },
            { "sha": s3, "action": "pick", "message": "side3" }
        ]);
        let env = h
            .exec(
                "cherry-pick",
                None,
                &serde_json::json!({ "entries": entries }),
            )
            .await;
        assert!(!env.ok, "side1 should conflict");
        assert_eq!(
            env.error.as_ref().map(|e| e.code.as_str()),
            Some("MergeConflict")
        );
        let (in_progress, _) = probe(
            &h.cwd,
            &["rev-parse", "--verify", "--quiet", "CHERRY_PICK_HEAD"],
        )
        .await;
        assert!(in_progress);

        std::fs::write(h.cwd.join("a.txt"), "resolved\n").unwrap();
        let (ok, _) = probe(&h.cwd, &["add", "a.txt"]).await;
        assert!(ok);
        let env = h.exec("cherry-pick-continue", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        let (_, log) = probe(&h.cwd, &["log", "--format=%s"]).await;
        assert_eq!(
            log.lines().collect::<Vec<_>>(),
            vec!["side3", "side2", "side1", "main", "first"]
        );
        assert!(h.cwd.join("b.txt").exists());
        assert!(h.cwd.join("c.txt").exists());
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("local.txt")).unwrap(),
            "local\n"
        );
        assert!(!cherry_pick_state_path(&h.git_dir()).exists());
        let (_, stash) = probe(&h.cwd, &["stash", "list"]).await;
        assert!(stash.trim().is_empty(), "{stash}");
    }

    #[tokio::test]
    async fn cherry_pick_plan_continues_after_repeated_conflicts() {
        let h = Harness::new().await;
        h.exec(
            "create-branch",
            None,
            &serde_json::json!({ "name": "side" }),
        )
        .await;
        std::fs::write(h.cwd.join("a.txt"), "side1\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "side1" }))
            .await;
        let s1 = h.head().await;
        std::fs::write(h.cwd.join("a.txt"), "side2\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "side2" }))
            .await;
        let s2 = h.head().await;
        std::fs::write(h.cwd.join("c.txt"), "side3\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "side3" }))
            .await;
        let s3 = h.head().await;
        h.exec("checkout", Some("main"), &null_meta()).await;
        std::fs::write(h.cwd.join("a.txt"), "main\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "main" }))
            .await;

        let entries = serde_json::json!([
            { "sha": s1, "action": "pick", "message": "side1" },
            { "sha": s2, "action": "pick", "message": "side2" },
            { "sha": s3, "action": "pick", "message": "side3" }
        ]);
        let env = h
            .exec(
                "cherry-pick",
                None,
                &serde_json::json!({ "entries": entries }),
            )
            .await;
        assert!(!env.ok);
        std::fs::write(h.cwd.join("a.txt"), "resolved1\n").unwrap();
        let (ok, _) = probe(&h.cwd, &["add", "a.txt"]).await;
        assert!(ok);

        let env = h.exec("cherry-pick-continue", None, &null_meta()).await;
        assert!(!env.ok, "side2 should conflict too");
        assert_eq!(
            env.error.as_ref().map(|e| e.code.as_str()),
            Some("MergeConflict")
        );
        assert!(cherry_pick_state_path(&h.git_dir()).exists());

        std::fs::write(h.cwd.join("a.txt"), "resolved2\n").unwrap();
        let (ok, _) = probe(&h.cwd, &["add", "a.txt"]).await;
        assert!(ok);
        let env = h.exec("cherry-pick-continue", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        let (_, log) = probe(&h.cwd, &["log", "--format=%s"]).await;
        assert_eq!(
            log.lines().collect::<Vec<_>>(),
            vec!["side3", "side2", "side1", "main", "first"]
        );
        assert!(h.cwd.join("c.txt").exists());
        assert!(!cherry_pick_state_path(&h.git_dir()).exists());
    }

    #[tokio::test]
    async fn cherry_pick_plan_continues_after_squash_conflict() {
        let h = Harness::new().await;
        h.exec(
            "create-branch",
            None,
            &serde_json::json!({ "name": "side" }),
        )
        .await;
        std::fs::write(h.cwd.join("d.txt"), "side d\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "side d" }))
            .await;
        let s1 = h.head().await;
        std::fs::write(h.cwd.join("a.txt"), "side a\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "side a" }))
            .await;
        let s2 = h.head().await;
        h.exec("checkout", Some("main"), &null_meta()).await;
        std::fs::write(h.cwd.join("a.txt"), "main a\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "main a" }))
            .await;

        let entries = serde_json::json!([
            { "sha": s1, "action": "pick", "message": "side d" },
            { "sha": s2, "action": "squash", "message": "combined" }
        ]);
        let env = h
            .exec(
                "cherry-pick",
                None,
                &serde_json::json!({ "entries": entries }),
            )
            .await;
        assert!(!env.ok);
        assert_eq!(
            env.error.as_ref().map(|e| e.code.as_str()),
            Some("MergeConflict")
        );
        assert!(cherry_pick_state_path(&h.git_dir()).exists());
        assert!(crate::refs::read_repo_state(&h.git_dir()).cherry_picking);

        std::fs::write(h.cwd.join("a.txt"), "resolved a\n").unwrap();
        let (ok, _) = probe(&h.cwd, &["add", "a.txt"]).await;
        assert!(ok);
        let env = h.exec("cherry-pick-continue", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        let (_, log) = probe(&h.cwd, &["log", "--format=%s"]).await;
        assert_eq!(
            log.lines().collect::<Vec<_>>(),
            vec!["combined", "main a", "first"]
        );
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "resolved a\n"
        );
        assert!(h.cwd.join("d.txt").exists());
        assert!(!cherry_pick_state_path(&h.git_dir()).exists());
    }

    #[tokio::test]
    async fn cherry_pick_plan_abort_rolls_back_all_picked_commits() {
        let h = Harness::new().await;
        h.exec(
            "create-branch",
            None,
            &serde_json::json!({ "name": "side" }),
        )
        .await;
        std::fs::write(h.cwd.join("d.txt"), "side d\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "side d" }))
            .await;
        let s1 = h.head().await;
        std::fs::write(h.cwd.join("a.txt"), "side a\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "side a" }))
            .await;
        let s2 = h.head().await;
        h.exec("checkout", Some("main"), &null_meta()).await;
        std::fs::write(h.cwd.join("a.txt"), "main a\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec("commit", None, &serde_json::json!({ "message": "main a" }))
            .await;
        let start = h.head().await;

        let entries = serde_json::json!([
            { "sha": s1, "action": "pick", "message": "side d" },
            { "sha": s2, "action": "pick", "message": "side a" }
        ]);
        let env = h
            .exec(
                "cherry-pick",
                None,
                &serde_json::json!({ "entries": entries }),
            )
            .await;
        assert!(!env.ok);
        assert!(
            h.cwd.join("d.txt").exists(),
            "first pick landed before conflict"
        );

        let env = h.exec("cherry-pick-abort", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(h.head().await, start);
        assert!(!h.cwd.join("d.txt").exists());
        assert!(!cherry_pick_state_path(&h.git_dir()).exists());
    }

    #[tokio::test]
    async fn ignore_can_stop_tracking_a_tracked_file() {
        let h = Harness::new().await;
        let env = h
            .exec(
                "ignore-file",
                Some("a.txt"),
                &serde_json::json!({ "scope": "file", "stopTracking": true }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        let (tracked, _) = probe(&h.cwd, &["ls-files", "--error-unmatch", "--", "a.txt"]).await;
        assert!(!tracked, "file must leave the index");
        let gitignore = std::fs::read_to_string(h.cwd.join(".gitignore")).unwrap();
        assert!(gitignore.lines().any(|line| line == "a.txt"));
    }

    #[tokio::test]
    async fn stash_roundtrip_and_reset_undo() {
        let h = Harness::new().await;
        std::fs::write(h.cwd.join("a.txt"), "modified\n").unwrap();
        let env = h
            .exec("stash", None, &serde_json::json!({ "message": "wip" }))
            .await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "one\n"
        );
        let env = h.exec("pop-stash", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "modified\n"
        );

        // Commit the change, reset away, then undo/redo the reset.
        std::fs::write(h.cwd.join("a.txt"), "modified\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        let env = h
            .exec("commit", None, &serde_json::json!({ "message": "second" }))
            .await;
        assert!(env.ok, "{}", env.message);
        let env = h.exec("reset-hard", Some("HEAD~1"), &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "one\n"
        );
        let env = h.exec("undo", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "modified\n"
        );
        let env = h.exec("redo", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "one\n"
        );
    }

    #[tokio::test]
    async fn stash_clears_leftover_intent_to_add_entries() {
        let h = Harness::new().await;
        std::fs::write(h.cwd.join("a.txt"), "modified\n").unwrap();
        std::fs::write(h.cwd.join("new.txt"), "fresh\n").unwrap();
        let (ok, _) = probe(&h.cwd, &["add", "-N", "--", "new.txt"]).await;
        assert!(ok);
        // `git stash` rejects an index holding an intent-to-add entry.
        let env = h
            .exec("stash", None, &serde_json::json!({ "message": "wip" }))
            .await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "one\n"
        );
        // The heal must not touch the file itself or stage it.
        assert!(h.cwd.join("new.txt").exists());
        let (_, status) = probe(&h.cwd, &["status", "--porcelain"]).await;
        assert_eq!(status.trim(), "?? new.txt");
    }

    #[tokio::test]
    async fn stash_with_untracked_files_creates_a_stash() {
        let h = Harness::new().await;
        std::fs::write(h.cwd.join("new.txt"), "fresh\n").unwrap();
        let env = h
            .exec(
                "stash",
                None,
                &serde_json::json!({ "message": "wip", "includeUntracked": true }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        assert!(!h.cwd.join("new.txt").exists());
        let (_, list) = probe(&h.cwd, &["stash", "list"]).await;
        assert!(list.contains("wip"), "{list}");
    }

    #[tokio::test]
    async fn stash_on_clean_tree_reports_nothing_to_stash() {
        let h = Harness::new().await;
        let env = h
            .exec("stash", None, &serde_json::json!({ "message": "wip" }))
            .await;
        assert!(env.ok, "{}", env.message);
        assert!(env.message.contains("No local changes"), "{}", env.message);
        let (_, list) = probe(&h.cwd, &["stash", "list"]).await;
        assert!(list.trim().is_empty());
    }

    #[tokio::test]
    async fn stash_files_stashes_only_the_selected_paths() {
        let h = Harness::new().await;
        std::fs::write(h.cwd.join("a.txt"), "modified\n").unwrap();
        std::fs::write(h.cwd.join("b.txt"), "fresh\n").unwrap();

        let env = h
            .exec(
                "stash-files",
                None,
                &serde_json::json!({ "paths": ["b.txt"], "message": "partial" }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        assert!(!h.cwd.join("b.txt").exists());
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "modified\n"
        );
        let (_, list) = probe(&h.cwd, &["stash", "list"]).await;
        assert!(list.contains("partial"), "{list}");

        // The untracked file lives in the stash's third parent and comes back
        // as untracked, not staged.
        let env = h
            .exec(
                "apply-stash-file",
                Some("b.txt"),
                &serde_json::json!({ "stash": "stash@{0}" }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("b.txt")).unwrap(),
            "fresh\n"
        );
        let (_, status) = probe(&h.cwd, &["status", "--porcelain"]).await;
        assert!(status.contains("?? b.txt"), "{status}");
    }

    #[tokio::test]
    async fn apply_stash_file_restores_a_tracked_file() {
        let h = Harness::new().await;
        std::fs::write(h.cwd.join("a.txt"), "stashed\n").unwrap();
        let env = h
            .exec(
                "stash-files",
                None,
                &serde_json::json!({ "paths": ["a.txt"], "message": "tracked" }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "one\n"
        );

        let env = h
            .exec(
                "apply-stash-file",
                Some("a.txt"),
                &serde_json::json!({ "stash": "stash@{0}" }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "stashed\n"
        );
        let (_, status) = probe(&h.cwd, &["status", "--porcelain"]).await;
        assert!(status.contains(" M a.txt"), "{status}");
    }

    #[tokio::test]
    async fn mark_resolved_stages_files_even_with_conflict_markers() {
        let h = Harness::new().await;
        let markers = "one\n<<<<<<< HEAD\nmine\n=======\ntheirs\n>>>>>>> side\n";
        std::fs::write(h.cwd.join("a.txt"), markers).unwrap();
        std::fs::write(h.cwd.join("b.txt"), "clean\n").unwrap();

        let env = h
            .exec(
                "mark-conflicts-resolved",
                None,
                &serde_json::json!({ "paths": ["a.txt", "b.txt"] }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        assert!(env.message.contains("Marked 2 resolved"), "{}", env.message);

        let (_, status) = probe(&h.cwd, &["status", "--porcelain"]).await;
        assert!(status.contains("M  a.txt"), "{status}");
        assert!(status.contains("A  b.txt"), "{status}");
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            markers
        );

        std::fs::write(h.cwd.join("c.txt"), markers).unwrap();
        let env = h
            .exec("mark-conflict-resolved", Some("c.txt"), &null_meta())
            .await;
        assert!(env.ok, "{}", env.message);
        let (_, status) = probe(&h.cwd, &["status", "--porcelain"]).await;
        assert!(status.contains("A  c.txt"), "{status}");
    }

    #[tokio::test]
    async fn mark_conflict_restores_unmerged_state_and_markers() {
        let h = conflicted_harness().await;
        let env = h
            .exec(
                "save-conflict-resolution",
                Some("a.txt"),
                &serde_json::json!({ "content": "resolved\n" }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        let (_, unmerged) = probe(&h.cwd, &["ls-files", "--unmerged"]).await;
        assert!(unmerged.trim().is_empty(), "{unmerged}");

        let env = h.exec("mark-conflict", Some("a.txt"), &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        let (_, unmerged) = probe(&h.cwd, &["ls-files", "--unmerged"]).await;
        assert!(!unmerged.trim().is_empty(), "{unmerged}");
        let content = std::fs::read_to_string(h.cwd.join("a.txt")).unwrap();
        assert!(content.contains("<<<<<<<"), "{content}");
        let (_, status) = probe(&h.cwd, &["status", "--porcelain"]).await;
        assert!(status.contains("UU a.txt"), "{status}");

        let unknown = h
            .exec("mark-conflict", Some("missing.txt"), &null_meta())
            .await;
        assert!(!unknown.ok, "{}", unknown.message);
    }

    async fn git_ok(cwd: &Path, args: &[&str]) {
        let argv: Vec<String> = args.iter().map(|s| s.to_string()).collect();
        run_git(cwd, argv, RunOptions::default(), None, None)
            .await
            .unwrap_or_else(|e| panic!("git {:?} failed: {}", args, e.message));
    }

    async fn conflicted_harness() -> Harness {
        let h = Harness::new().await;
        git_ok(&h.cwd, &["checkout", "-b", "side"]).await;
        std::fs::write(h.cwd.join("a.txt"), "theirs\n").unwrap();
        git_ok(&h.cwd, &["commit", "-am", "side"]).await;
        git_ok(&h.cwd, &["checkout", "main"]).await;
        std::fs::write(h.cwd.join("a.txt"), "ours\n").unwrap();
        git_ok(&h.cwd, &["commit", "-am", "main"]).await;
        let env = h
            .exec(
                "merge",
                Some("side"),
                &serde_json::json!({ "skipConfirm": true }),
            )
            .await;
        assert!(!env.ok, "merge should conflict: {}", env.message);
        h
    }

    #[tokio::test]
    async fn save_conflict_resolution_writes_and_stages_the_file() {
        let h = conflicted_harness().await;
        let conflict = crate::diff::fetch_conflict(&h.cwd, "a.txt").await.unwrap();
        assert_eq!(conflict.blocks.len(), 1);
        assert!(conflict.ours_commit.is_some());
        assert!(conflict.theirs_commit.is_some());
        assert_ne!(conflict.ours_commit, conflict.theirs_commit);
        assert!(conflict.worktree.as_deref().unwrap().contains("<<<<<<<"));

        let env = h
            .exec(
                "save-conflict-resolution",
                Some("a.txt"),
                &serde_json::json!({ "content": "resolved\nboth\n" }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "resolved\nboth\n"
        );
        let (_, unmerged) = probe(&h.cwd, &["ls-files", "--unmerged"]).await;
        assert!(unmerged.trim().is_empty(), "{unmerged}");
        let (_, status) = probe(&h.cwd, &["status", "--porcelain"]).await;
        assert!(status.contains("M  a.txt"), "{status}");

        let again = h
            .exec(
                "save-conflict-resolution",
                Some("a.txt"),
                &serde_json::json!({ "content": "overwrite\n" }),
            )
            .await;
        assert!(!again.ok, "{}", again.message);
        assert!(
            again.message.contains("no longer conflicted"),
            "{}",
            again.message
        );
    }

    #[tokio::test]
    async fn save_conflict_resolution_rejects_markers_and_crlf_is_preserved() {
        let h = conflicted_harness().await;
        let original = std::fs::read_to_string(h.cwd.join("a.txt")).unwrap();
        let rejected = h
            .exec(
                "save-conflict-resolution",
                Some("a.txt"),
                &serde_json::json!({ "content": original }),
            )
            .await;
        assert!(!rejected.ok, "{}", rejected.message);
        assert!(
            rejected.message.contains("conflict markers"),
            "{}",
            rejected.message
        );
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            original
        );

        let crlf = original.replace('\n', "\r\n");
        std::fs::write(h.cwd.join("a.txt"), crlf).unwrap();
        let env = h
            .exec(
                "save-conflict-resolution",
                Some("a.txt"),
                &serde_json::json!({ "content": "resolved\nnext\n" }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "resolved\r\nnext\r\n"
        );
    }

    #[tokio::test]
    async fn save_conflict_resolution_rejects_unrelated_paths() {
        let h = conflicted_harness().await;
        std::fs::write(h.cwd.join("untracked.txt"), "keep\n").unwrap();
        let env = h
            .exec(
                "save-conflict-resolution",
                Some("untracked.txt"),
                &serde_json::json!({ "content": "clobbered\n" }),
            )
            .await;
        assert!(!env.ok, "{}", env.message);
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("untracked.txt")).unwrap(),
            "keep\n"
        );
    }

    #[tokio::test]
    async fn cherry_pick_parks_and_restores_local_changes() {
        let h = Harness::new().await;
        h.exec(
            "create-branch",
            None,
            &serde_json::json!({ "name": "side" }),
        )
        .await;
        std::fs::write(h.cwd.join("b.txt"), "side\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec(
            "commit",
            None,
            &serde_json::json!({ "message": "side work" }),
        )
        .await;
        let (_, out) = probe(&h.cwd, &["rev-parse", "HEAD"]).await;
        let side = out.trim().to_string();
        h.exec("checkout", Some("main"), &null_meta()).await;

        std::fs::write(h.cwd.join("a.txt"), "wip\n").unwrap();
        let env = h.exec("cherry-pick", Some(&side), &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        // The picked file landed and the parked change came back untouched.
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("b.txt")).unwrap(),
            "side\n"
        );
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "wip\n"
        );
        let (_, list) = probe(&h.cwd, &["stash", "list"]).await;
        assert!(list.trim().is_empty(), "stash should be popped: {list}");
    }

    #[tokio::test]
    async fn cherry_pick_keeps_conflicting_stash() {
        let h = Harness::new().await;
        h.exec(
            "create-branch",
            None,
            &serde_json::json!({ "name": "side" }),
        )
        .await;
        std::fs::write(h.cwd.join("a.txt"), "side\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec(
            "commit",
            None,
            &serde_json::json!({ "message": "side work" }),
        )
        .await;
        let (_, out) = probe(&h.cwd, &["rev-parse", "HEAD"]).await;
        let side = out.trim().to_string();
        h.exec("checkout", Some("main"), &null_meta()).await;

        std::fs::write(h.cwd.join("a.txt"), "local\n").unwrap();
        let env = h.exec("cherry-pick", Some(&side), &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        assert!(env.message.contains("stash"), "{}", env.message);
        // The pick committed, then restoring the parked work conflicted.
        let (_, status) = probe(&h.cwd, &["status", "--porcelain"]).await;
        assert!(status.contains("UU a.txt"), "{status}");
        let (_, log) = probe(&h.cwd, &["log", "-1", "--format=%s"]).await;
        assert_eq!(log.trim(), "side work");
        let (_, list) = probe(&h.cwd, &["stash", "list"]).await;
        assert!(!list.trim().is_empty(), "conflicted stash must be kept");
    }

    #[tokio::test]
    async fn cherry_pick_without_commit_leaves_staged_changes() {
        let h = Harness::new().await;
        h.exec(
            "create-branch",
            None,
            &serde_json::json!({ "name": "side" }),
        )
        .await;
        std::fs::write(h.cwd.join("b.txt"), "side\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec(
            "commit",
            None,
            &serde_json::json!({ "message": "side work" }),
        )
        .await;
        let (_, out) = probe(&h.cwd, &["rev-parse", "HEAD"]).await;
        let side = out.trim().to_string();
        h.exec("checkout", Some("main"), &null_meta()).await;

        let env = h
            .exec(
                "cherry-pick",
                Some(&side),
                &serde_json::json!({ "commit": false }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        let (_, log) = probe(&h.cwd, &["log", "-1", "--format=%s"]).await;
        assert_eq!(log.trim(), "first");
        let (_, status) = probe(&h.cwd, &["status", "--porcelain"]).await;
        assert!(status.contains("A  b.txt"), "{status}");
    }

    #[tokio::test]
    async fn cherry_pick_does_not_pop_an_unrelated_stash() {
        let h = Harness::new().await;
        h.exec(
            "create-branch",
            None,
            &serde_json::json!({ "name": "side" }),
        )
        .await;
        std::fs::write(h.cwd.join("b.txt"), "side\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec(
            "commit",
            None,
            &serde_json::json!({ "message": "side work" }),
        )
        .await;
        let (_, out) = probe(&h.cwd, &["rev-parse", "HEAD"]).await;
        let side = out.trim().to_string();
        h.exec("checkout", Some("main"), &null_meta()).await;

        // An older stash must survive an intent-to-add-only worktree, which
        // `git stash push` cannot park.
        std::fs::write(h.cwd.join("a.txt"), "older\n").unwrap();
        h.exec(
            "stash",
            None,
            &serde_json::json!({ "message": "older work" }),
        )
        .await;
        std::fs::write(h.cwd.join("new.txt"), "fresh\n").unwrap();
        let (ok, _) = probe(&h.cwd, &["add", "-N", "--", "new.txt"]).await;
        assert!(ok);

        let env = h.exec("cherry-pick", Some(&side), &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        assert!(h.cwd.join("b.txt").exists());
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "one\n"
        );
        assert!(h.cwd.join("new.txt").exists());
        let (_, list) = probe(&h.cwd, &["stash", "list"]).await;
        assert_eq!(list.lines().count(), 1, "{list}");
        assert!(list.contains("older work"), "{list}");
    }

    #[tokio::test]
    async fn merges_fast_forward_and_rejects_unknown() {
        let h = Harness::new().await;
        h.exec(
            "create-branch",
            None,
            &serde_json::json!({ "name": "side" }),
        )
        .await;
        std::fs::write(h.cwd.join("c.txt"), "c\n").unwrap();
        h.exec("stage-all", None, &null_meta()).await;
        h.exec(
            "commit",
            None,
            &serde_json::json!({ "message": "side work" }),
        )
        .await;
        h.exec("checkout", Some("main"), &null_meta()).await;
        let env = h.exec("merge", Some("side"), &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        assert!(h.cwd.join("c.txt").exists());

        let env = h.exec("no-such-kind", None, &null_meta()).await;
        assert!(!env.ok);
        assert!(env.message.contains("Unsupported action"));

        let env = h
            .exec("commit", None, &serde_json::json!({ "message": "   " }))
            .await;
        assert!(!env.ok);
        assert_eq!(env.error.unwrap().code, "NothingToCommit");
    }

    #[tokio::test]
    async fn pulls_a_branch_checked_out_in_another_worktree() {
        async fn run(cwd: &Path, args: &[&str]) -> RunResult {
            run_git(
                cwd,
                args.iter().map(|s| s.to_string()).collect(),
                RunOptions::default(),
                None,
                None,
            )
            .await
            .unwrap_or_else(|e| panic!("git {:?} failed: {}", args, e.message))
        }

        let h = Harness::new().await;
        let origin = tempfile::tempdir().expect("origin tempdir");
        run(
            &origin.path().to_path_buf(),
            &["init", "--bare", "-b", "main"],
        )
        .await;
        let origin_url = origin.path().to_string_lossy().to_string();
        run(&h.cwd, &["remote", "add", "origin", &origin_url]).await;
        run(&h.cwd, &["push", "-q", "origin", "main"]).await;
        run(&h.cwd, &["branch", "feat"]).await;
        run(&h.cwd, &["push", "-q", "origin", "feat"]).await;

        // `feat` is checked out by another worktree; git refuses to fetch
        // directly into it.
        let worktrees = tempfile::tempdir().expect("worktree tempdir");
        let worktree_path = worktrees.path().join("feat");
        run(
            &h.cwd,
            &[
                "worktree",
                "add",
                "-q",
                &worktree_path.to_string_lossy(),
                "feat",
            ],
        )
        .await;

        // Advance `feat` on the remote from a separate clone.
        let pusher_root = tempfile::tempdir().expect("pusher tempdir");
        let pusher = pusher_root.path().join("clone");
        run(
            &pusher_root.path().to_path_buf(),
            &["clone", "-q", &origin_url, &pusher.to_string_lossy()],
        )
        .await;
        run(&pusher, &["config", "user.email", "t@t"]).await;
        run(&pusher, &["config", "user.name", "t"]).await;
        run(&pusher, &["checkout", "-q", "feat"]).await;
        std::fs::write(pusher.join("feat.txt"), "feat\n").unwrap();
        run(&pusher, &["add", "-A"]).await;
        run(&pusher, &["commit", "-q", "-m", "feat work"]).await;
        run(&pusher, &["push", "-q", "origin", "feat"]).await;

        let env = h
            .exec(
                "pull",
                Some("feat"),
                &serde_json::json!({ "remote": "origin", "remoteBranch": "feat" }),
            )
            .await;
        assert!(env.ok, "{}", env.message);

        let local = run(&h.cwd, &["rev-parse", "refs/heads/feat"]).await;
        let remote = run(&h.cwd, &["rev-parse", "refs/remotes/origin/feat"]).await;
        assert_eq!(local.stdout.trim(), remote.stdout.trim());
        // The worktree that owns the branch was updated too, not just the ref.
        assert_eq!(
            std::fs::read_to_string(worktree_path.join("feat.txt")).unwrap(),
            "feat\n"
        );
        assert!(run(&worktree_path, &["status", "--porcelain"])
            .await
            .stdout
            .trim()
            .is_empty());
        let branch = run(&h.cwd, &["rev-parse", "--abbrev-ref", "HEAD"]).await;
        assert_eq!(branch.stdout.trim(), "main");
    }

    #[tokio::test]
    async fn discards_untracked_file_from_disk() {
        let h = Harness::new().await;
        std::fs::write(h.cwd.join("junk.txt"), "x\n").unwrap();
        let env = h.exec("discard-file", Some("junk.txt"), &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        assert!(!h.cwd.join("junk.txt").exists());
    }

    #[tokio::test]
    async fn undo_without_history_fails_cleanly() {
        let h = Harness::new().await;
        let env = h.exec("undo", None, &null_meta()).await;
        assert!(!env.ok);
        assert!(env.message.contains("Nothing to undo"));
    }

    #[tokio::test]
    async fn undo_of_stash_restores_the_worktree() {
        let h = Harness::new().await;
        std::fs::write(h.cwd.join("a.txt"), "changed\n").unwrap();
        let env = h.exec("stash", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "one\n"
        );
        let env = h.exec("undo", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "changed\n"
        );
    }

    #[tokio::test]
    async fn undo_of_stash_restores_the_index_and_untracked_files() {
        let h = Harness::new().await;
        std::fs::write(h.cwd.join("a.txt"), "staged\n").unwrap();
        assert!(h.exec("stage", Some("a.txt"), &null_meta()).await.ok);
        std::fs::write(h.cwd.join("a.txt"), "staged + unstaged\n").unwrap();
        std::fs::write(h.cwd.join("new.txt"), "fresh\n").unwrap();
        let (_, before) = probe(&h.cwd, &["status", "--porcelain"]).await;

        let env = h
            .exec(
                "stash",
                None,
                &serde_json::json!({ "message": "wip", "includeUntracked": true }),
            )
            .await;
        assert!(env.ok, "{}", env.message);
        assert!(!h.cwd.join("new.txt").exists());

        // The checkpoint is rebuilt from the stash commit, so undo must bring
        // back the staged index, the unstaged edit and the untracked file.
        let env = h.exec("undo", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        let (_, after) = probe(&h.cwd, &["status", "--porcelain"]).await;
        assert_eq!(after, before);
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "staged + unstaged\n"
        );
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("new.txt")).unwrap(),
            "fresh\n"
        );
    }

    #[tokio::test]
    async fn stash_on_clean_tree_adds_no_undo_entry() {
        let h = Harness::new().await;
        let env = h
            .exec("stash", None, &serde_json::json!({ "message": "wip" }))
            .await;
        assert!(env.ok, "{}", env.message);
        let env = h.exec("undo", None, &null_meta()).await;
        assert!(!env.ok);
        assert!(env.message.contains("Nothing to undo"), "{}", env.message);
    }

    #[tokio::test]
    async fn undo_refuses_to_discard_uncommitted_work() {
        let h = Harness::new().await;
        std::fs::write(h.cwd.join("b.txt"), "two\n").unwrap();
        assert!(h.exec("stage", Some("b.txt"), &null_meta()).await.ok);
        let env = h
            .exec("commit", None, &serde_json::json!({ "message": "second" }))
            .await;
        assert!(env.ok, "{}", env.message);
        // New work on top of the commit would be wiped by `reset --hard`.
        std::fs::write(h.cwd.join("a.txt"), "precious\n").unwrap();
        let env = h.exec("undo", None, &null_meta()).await;
        assert!(!env.ok);
        assert!(
            env.message.contains("uncommitted changes"),
            "{}",
            env.message
        );
        assert_eq!(
            std::fs::read_to_string(h.cwd.join("a.txt")).unwrap(),
            "precious\n"
        );
        // The entry survives the refusal, so undo works once the tree is clean.
        std::fs::write(h.cwd.join("a.txt"), "one\n").unwrap();
        let env = h.exec("undo", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);
    }

    #[test]
    fn action_paths_prefers_batch_meta() {
        let single = serde_json::json!({});
        assert_eq!(action_paths(Some("a.ts"), &single), vec!["a.ts"]);
        assert!(action_paths(None, &single).is_empty());

        let batch = serde_json::json!({ "paths": ["a.ts", "b.ts"] });
        assert_eq!(
            action_paths(Some("ignored.ts"), &batch),
            vec!["a.ts", "b.ts"]
        );
    }

    #[test]
    fn stage_message_labels_batches() {
        assert_eq!(
            stage_message("Staged", &["a.ts".to_string()]),
            "Staged a.ts"
        );
        assert_eq!(
            stage_message("Staged", &["a.ts".to_string(), "b.ts".to_string()]),
            "Staged 2 files"
        );
    }

    #[test]
    fn pull_modes_map_to_git_flags() {
        assert_eq!(
            pull_args(None).unwrap(),
            vec!["pull", "--autostash", "--ff-only"]
        );
        assert_eq!(
            pull_args(Some("ff-only")).unwrap(),
            vec!["pull", "--autostash", "--ff-only"]
        );
        assert_eq!(
            pull_args(Some("ff")).unwrap(),
            vec!["pull", "--autostash", "--ff"]
        );
        assert_eq!(
            pull_args(Some("rebase")).unwrap(),
            vec!["pull", "--autostash", "--rebase"]
        );
        assert!(pull_args(Some("merge")).is_err());
    }

    #[test]
    fn remote_timeout_budgets_match_policy() {
        assert_eq!(REMOTE_FETCH_TIMEOUT_SECS, 300);
        assert_eq!(REMOTE_PUSH_PULL_TIMEOUT_SECS, 60);
        assert_eq!(
            remote_timeout_for("fetch"),
            Some(Duration::from_secs(REMOTE_FETCH_TIMEOUT_SECS))
        );
        assert_eq!(
            remote_timeout_for("fetch-all"),
            Some(Duration::from_secs(REMOTE_FETCH_TIMEOUT_SECS))
        );
        for kind in ["pull", "push", "push-tags", "force-push"] {
            assert_eq!(
                remote_timeout_for(kind),
                Some(Duration::from_secs(REMOTE_PUSH_PULL_TIMEOUT_SECS)),
                "kind: {kind}"
            );
        }
        assert_eq!(remote_timeout_for("commit"), None);
        assert_eq!(remote_timeout_for("sync"), None);
        assert_eq!(remote_timeout_for("status"), None);
    }

    #[tokio::test]
    async fn remote_actions_stream_progress_against_local_remote() {
        let h = Harness::new().await;
        let remote_dir = tempfile::tempdir().expect("remote tempdir");
        let remote_arg = remote_dir
            .path()
            .join("origin.git")
            .to_string_lossy()
            .into_owned();
        let run = |args: Vec<String>| run_git(&h.cwd, args, RunOptions::default(), None, None);
        run(vec!["init".into(), "--bare".into(), remote_arg.clone()])
            .await
            .expect("init bare remote");
        run(vec![
            "remote".into(),
            "add".into(),
            "origin".into(),
            remote_arg,
        ])
        .await
        .expect("remote add");
        run(vec![
            "push".into(),
            "-u".into(),
            "origin".into(),
            "main".into(),
        ])
        .await
        .expect("initial push");

        async fn exec_with_progress(h: &Harness, kind: &str) -> (ActionEnvelope, Vec<String>) {
            let phases = std::sync::Mutex::new(Vec::new());
            let emit = |phase: &str, _: Option<u32>, _: bool| {
                phases.lock().unwrap().push(phase.to_string());
            };
            let env = execute_action(
                &"test-op".to_string(),
                &h.cwd,
                &h.git_dir(),
                kind,
                None,
                &serde_json::Value::Null,
                &h.journal,
                &h.ops,
                &emit,
                &|| true,
            )
            .await;
            (env, phases.into_inner().unwrap())
        }

        // `pull` and `push-tags` previously used the non-streaming runner;
        // every remote kind must flow through `run_git_streaming` so the
        // frontend gets live phases plus a working cancel.
        for kind in ["push", "fetch", "pull", "push-tags"] {
            let (env, phases) = exec_with_progress(&h, kind).await;
            assert!(env.ok, "{kind}: {}", env.message);
            assert!(
                phases.iter().any(|p| p.contains("Starting")),
                "{kind}: missing start phase in {phases:?}"
            );
            assert!(
                phases.iter().any(|p| p == "Done"),
                "{kind}: missing done phase in {phases:?}"
            );
        }
    }

    /// Origin bare repo wired to the harness checkout, with `main` published
    /// so `origin/main` exists as a remote-tracking ref.
    async fn repo_with_origin(h: &Harness) -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().expect("remote tempdir");
        let path = dir.path().join("origin.git");
        let arg = path.to_string_lossy().into_owned();
        let run = |args: Vec<String>| run_git(&h.cwd, args, RunOptions::default(), None, None);
        run(vec!["init".into(), "--bare".into(), arg.clone()])
            .await
            .expect("init bare remote");
        run(vec!["remote".into(), "add".into(), "origin".into(), arg])
            .await
            .expect("remote add");
        run(vec![
            "push".into(),
            "-u".into(),
            "origin".into(),
            "main".into(),
        ])
        .await
        .expect("push main");
        (dir, path)
    }

    /// `@{upstream}` of the checked-out branch, empty when it has none.
    async fn upstream_of(cwd: &Path) -> String {
        let (ok, out) = probe(
            cwd,
            &[
                "rev-parse",
                "--abbrev-ref",
                "--symbolic-full-name",
                "@{upstream}",
            ],
        )
        .await;
        if ok {
            out.trim().to_string()
        } else {
            String::new()
        }
    }

    #[tokio::test]
    async fn push_publishes_branch_without_upstream() {
        let h = Harness::new().await;
        let (_remote_dir, remote_path) = repo_with_origin(&h).await;

        // No upstream yet: `git push` alone would exit 128. The action must
        // publish the branch and set its upstream instead.
        let env = h.exec("push", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);

        assert_eq!(upstream_of(&h.cwd).await, "origin/main");

        run_git(
            &remote_path,
            vec![
                "rev-parse".into(),
                "--verify".into(),
                "refs/heads/main".into(),
            ],
            RunOptions::default(),
            None,
            None,
        )
        .await
        .expect("remote branch exists");
    }

    #[tokio::test]
    async fn create_branch_from_remote_branch_does_not_track_it() {
        let h = Harness::new().await;
        let _remote = repo_with_origin(&h).await;

        let env = h
            .exec(
                "create-branch",
                None,
                &serde_json::json!({ "name": "feat", "startPoint": "origin/main" }),
            )
            .await;
        assert!(env.ok, "{}", env.message);

        // A differently named branch must start unpublished: inheriting
        // origin/main makes plain push fail and plain pull merge main in.
        assert_eq!(upstream_of(&h.cwd).await, "");
    }

    #[tokio::test]
    async fn push_repairs_upstream_that_names_another_branch() {
        let h = Harness::new().await;
        let (_remote_dir, remote_path) = repo_with_origin(&h).await;
        // Reproduce a branch created from origin/main before the fix.
        run_git(
            &h.cwd,
            vec![
                "checkout".into(),
                "-b".into(),
                "feat".into(),
                "origin/main".into(),
            ],
            RunOptions::default(),
            None,
            None,
        )
        .await
        .expect("checkout");
        assert_eq!(upstream_of(&h.cwd).await, "origin/main");

        let env = h.exec("push", None, &null_meta()).await;
        assert!(env.ok, "{}", env.message);
        assert_eq!(upstream_of(&h.cwd).await, "origin/feat");

        run_git(
            &remote_path,
            vec![
                "rev-parse".into(),
                "--verify".into(),
                "refs/heads/feat".into(),
            ],
            RunOptions::default(),
            None,
            None,
        )
        .await
        .expect("remote feat exists");
    }

    #[tokio::test]
    async fn pull_refuses_upstream_that_names_another_branch() {
        let h = Harness::new().await;
        let _remote = repo_with_origin(&h).await;
        run_git(
            &h.cwd,
            vec![
                "checkout".into(),
                "-b".into(),
                "feat".into(),
                "origin/main".into(),
            ],
            RunOptions::default(),
            None,
            None,
        )
        .await
        .expect("checkout");

        let before = h.head().await;
        let env = h.exec("pull", None, &null_meta()).await;
        assert!(!env.ok, "{}", env.message);
        assert!(env.message.contains("origin/main"), "{}", env.message);
        assert_eq!(h.head().await, before);
    }

    #[tokio::test]
    async fn operations_registry_cancels() {
        let mut ops = Operations::default();
        let rx = ops.register("op-1");
        // Dropping via cancel_all closes the channel.
        assert_eq!(ops.cancel_all(), 1);
        let mut rx = rx;
        assert!(rx.changed().await.is_err());
        assert_eq!(ops.cancel_all(), 0);
    }
}
