use std::path::{Path, PathBuf};
use std::process::Stdio;
use tokio::io::AsyncWriteExt;

use crate::git::{
    commit_parents, BlameResult, ConflictBlock, ConflictResult, ConflictVersions, DiffHunk,
    DiffLine, DiffLineType, DiffResult, FileHistoryEntry, FileHistoryResult, GitError,
    RebaseCommitEntry, RebaseCommitsResult, SearchCommitHit, SearchResults, WireBlameLine,
    WireWorkingTreeFile,
};
use crate::refs::parse_numstat;

pub const REBASE_LOG_FORMAT: &str = "%H%x00%h%x00%s%x00%an%x00%at%x00%x00";

const EXTENSION_MAP: &[(&str, &str)] = &[
    ("ts", "typescript"),
    ("tsx", "tsx"),
    ("mts", "typescript"),
    ("cts", "typescript"),
    ("js", "javascript"),
    ("jsx", "jsx"),
    ("mjs", "javascript"),
    ("cjs", "javascript"),
    ("rb", "ruby"),
    ("rake", "ruby"),
    ("gemspec", "ruby"),
    ("erb", "ruby"),
    ("vue", "vue"),
    ("css", "css"),
    ("scss", "css"),
    ("json", "json"),
    ("md", "markdown"),
    ("py", "python"),
    ("rs", "rust"),
    ("go", "go"),
    ("java", "java"),
    ("html", "html"),
    ("htm", "html"),
    ("xml", "xml"),
    ("yml", "yaml"),
    ("yaml", "yaml"),
    ("sh", "bash"),
    ("sql", "sql"),
];

/// Mirrors `guessLanguage` in `shared/diff/guessLanguage.ts`.
pub fn guess_language(path: &str) -> String {
    let ext = path.rsplit('.').next().unwrap_or("").to_lowercase();
    // TS `path.split('.').pop()` on extensionless names returns the whole
    // name, which then misses the map → plaintext. Same outcome here.
    for (key, lang) in EXTENSION_MAP {
        if *key == ext {
            return lang.to_string();
        }
    }
    "plaintext".to_string()
}

/// Reject relative paths escaping the repo root (mirrors `pathUtils`).
pub fn assert_path_inside_repo(repo_root: &str, relative_path: &str) -> Result<String, GitError> {
    // TS strips a single leading `./` before normalizing.
    let stripped = relative_path.strip_prefix("./").unwrap_or(relative_path);
    if stripped.starts_with('/') {
        // Absolute paths resolve outside the root (unless coincidentally
        // inside — rejected here like the TS `resolve` + prefix check).
        return Err(GitError::new(
            "Unknown",
            "Path escapes the repository root.".to_string(),
        ));
    }
    let mut parts: Vec<&str> = Vec::new();
    let mut escaped = false;
    for part in stripped.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                if parts.pop().is_none() {
                    escaped = true;
                }
            }
            _ => parts.push(part),
        }
    }
    let normalized = parts.join("/");
    if escaped || normalized == ".." || normalized.starts_with("../") {
        return Err(GitError::new(
            "Unknown",
            "Path escapes the repository root.".to_string(),
        ));
    }
    let root = repo_root.trim_end_matches('/');
    let full = if normalized.is_empty() {
        root.to_string()
    } else {
        format!("{root}/{normalized}")
    };
    if full != root && !full.starts_with(&format!("{root}/")) {
        return Err(GitError::new(
            "Unknown",
            "Path escapes the repository root.".to_string(),
        ));
    }
    Ok(normalized)
}

/// Parses unified diff output into structured hunks (mirrors `diffParser`).
pub fn parse_unified_diff(path: &str, raw: &str) -> DiffResult {
    let empty = || DiffResult {
        path: path.to_string(),
        old_path: None,
        binary: false,
        too_large: false,
        language: guess_language(path),
        hunks: Vec::new(),
        additions: 0,
        deletions: 0,
        new_file: false,
        deleted_file: false,
        file_mode: 0,
        crlf: false,
        encoding: None,
        content: None,
    };
    if raw.trim().is_empty() {
        return empty();
    }
    if raw
        .lines()
        .any(|l| l.starts_with("Binary files ") || l.starts_with("GIT binary patch"))
    {
        let mut result = empty();
        result.binary = true;
        return result;
    }

    let lines: Vec<&str> = raw.split('\n').collect();
    let mut hunks: Vec<DiffHunk> = Vec::new();
    let mut current: Option<DiffHunk> = None;
    let mut old_line: u32 = 0;
    let mut new_line: u32 = 0;
    // Remaining body lines announced by the current hunk header. They are the
    // authority on where a hunk ends: a body line can itself start with
    // `--- `/`+++ ` (e.g. deleting a `-- comment`), which is not a file header.
    let mut old_left: u32 = 0;
    let mut new_left: u32 = 0;
    let mut additions: u32 = 0;
    let mut deletions: u32 = 0;
    let mut old_path: Option<String> = None;
    let mut new_file = false;
    let mut deleted_file = false;
    let mut file_mode: u32 = 0;
    let mut crlf = false;

    let line_entry =
        |t: DiffLineType, content: String, old: Option<u32>, new: Option<u32>| DiffLine {
            line_type: t,
            content,
            old_line: old,
            new_line: new,
        };

    for (idx, raw_line) in lines.iter().enumerate() {
        if raw_line.ends_with('\r') {
            crlf = true;
        }
        let line = raw_line.strip_suffix('\r').unwrap_or(raw_line);
        let is_last = idx == lines.len() - 1;

        // `\ No newline at end of file` annotates the previous body line and
        // never consumes a hunk line.
        if line.starts_with('\\') {
            if let Some(hunk) = current.as_mut() {
                hunk.lines
                    .push(line_entry(DiffLineType::Meta, line.to_string(), None, None));
            }
            continue;
        }
        if let Some((o_start, o_lines, n_start, n_lines)) = parse_hunk_header(line) {
            if let Some(done) = current.take() {
                hunks.push(done);
            }
            old_line = o_start;
            new_line = n_start;
            old_left = o_lines;
            new_left = n_lines;
            current = Some(DiffHunk {
                header: line.to_string(),
                old_start: o_start,
                old_lines: o_lines,
                new_start: n_start,
                new_lines: n_lines,
                lines: Vec::new(),
            });
            continue;
        }

        let in_hunk = current.is_some() && (old_left > 0 || new_left > 0);
        if in_hunk {
            let Some(hunk) = current.as_mut() else {
                continue;
            };
            if let Some(content) = line.strip_prefix('+') {
                let n = new_line;
                new_line += 1;
                new_left = new_left.saturating_sub(1);
                hunk.lines.push(line_entry(
                    DiffLineType::Add,
                    content.to_string(),
                    None,
                    Some(n),
                ));
                additions += 1;
            } else if let Some(content) = line.strip_prefix('-') {
                let n = old_line;
                old_line += 1;
                old_left = old_left.saturating_sub(1);
                hunk.lines.push(line_entry(
                    DiffLineType::Del,
                    content.to_string(),
                    Some(n),
                    None,
                ));
                deletions += 1;
            } else if let Some(content) = line.strip_prefix(' ') {
                let (o, n) = (old_line, new_line);
                old_line += 1;
                new_line += 1;
                old_left = old_left.saturating_sub(1);
                new_left = new_left.saturating_sub(1);
                hunk.lines.push(line_entry(
                    DiffLineType::Context,
                    content.to_string(),
                    Some(o),
                    Some(n),
                ));
            } else if line.is_empty() && !is_last {
                let (o, n) = (old_line, new_line);
                old_line += 1;
                new_line += 1;
                old_left = old_left.saturating_sub(1);
                new_left = new_left.saturating_sub(1);
                hunk.lines.push(line_entry(
                    DiffLineType::Context,
                    String::new(),
                    Some(o),
                    Some(n),
                ));
            }
            continue;
        }

        // Outside a hunk: file headers and patch metadata.
        if let Some(rest) = line.strip_prefix("+++ ") {
            if rest.trim() == "/dev/null" {
                deleted_file = true;
            }
            continue;
        }
        if let Some(stripped) = line.strip_prefix("--- ") {
            let p = stripped.trim();
            if p == "/dev/null" {
                new_file = true;
            } else if let Some(rest) = p.strip_prefix("a/") {
                old_path = Some(rest.to_string());
            } else {
                old_path = Some(p.to_string());
            }
            continue;
        }
        if let Some(rest) = line.strip_prefix("new file mode ") {
            new_file = true;
            file_mode = rest.trim().parse().unwrap_or(100644);
            continue;
        }
        if let Some(rest) = line.strip_prefix("deleted file mode ") {
            deleted_file = true;
            file_mode = rest.trim().parse().unwrap_or(100644);
            continue;
        }
        // Combined diff (merge) headers use `@@@`; skip without losing the file.
        if line.starts_with("@@@") {
            continue;
        }
    }

    if let Some(done) = current {
        hunks.push(done);
    }
    DiffResult {
        path: path.to_string(),
        old_path,
        binary: false,
        too_large: false,
        language: guess_language(path),
        hunks,
        additions,
        deletions,
        new_file,
        deleted_file,
        file_mode,
        crlf,
        encoding: None,
        content: None,
    }
}

/// `@@ -old[,count] +new[,count] @@...` — counts default to 1 like the TS regex.
fn parse_hunk_header(line: &str) -> Option<(u32, u32, u32, u32)> {
    let rest = line.strip_prefix("@@ ")?;
    let (ranges, _trailing) = rest.split_once(" @@")?;
    let mut parts = ranges.split_whitespace();
    let old = parts.next()?.strip_prefix('-')?;
    let new = parts.next()?.strip_prefix('+')?;
    if parts.next().is_some() {
        return None;
    }
    let (old_start, old_lines) = parse_range(old)?;
    let (new_start, new_lines) = parse_range(new)?;
    Some((old_start, old_lines, new_start, new_lines))
}

fn parse_range(s: &str) -> Option<(u32, u32)> {
    let (start, count) = match s.split_once(',') {
        Some((a, b)) => (a, Some(b)),
        None => (s, None),
    };
    let start: u32 = start.parse().ok()?;
    let count: u32 = match count {
        Some(c) => c.parse().ok()?,
        None => 1,
    };
    Some((start, count))
}

/// `git blame` wraps the author email in angle brackets: `<user@example.com>`.
fn strip_angle_brackets(value: &str) -> &str {
    value
        .strip_prefix('<')
        .and_then(|rest| rest.strip_suffix('>'))
        .unwrap_or(value)
}

/// Parses `git blame --line-porcelain` (mirrors `blameParser`).
pub fn parse_blame_porcelain(stdout: &str) -> Vec<WireBlameLine> {
    let mut lines = Vec::new();
    let raw_lines: Vec<&str> = stdout.split('\n').collect();
    let mut i = 0;
    while i < raw_lines.len() {
        let header = raw_lines[i];
        if header.is_empty() {
            i += 1;
            continue;
        }
        let Some((sha, line_number)) = parse_blame_header(header) else {
            i += 1;
            continue;
        };
        i += 1;

        let (mut author, mut author_email, mut author_time, mut summary, mut content) =
            (String::new(), String::new(), 0i64, None, String::new());
        while i < raw_lines.len() {
            let line = raw_lines[i];
            if let Some(rest) = line.strip_prefix('\t') {
                content = rest.to_string();
                i += 1;
                break;
            }
            if let Some(rest) = line.strip_prefix("author ") {
                author = rest.to_string();
            } else if let Some(rest) = line.strip_prefix("author-mail ") {
                author_email = strip_angle_brackets(rest.trim()).to_string();
            } else if let Some(rest) = line.strip_prefix("author-time ") {
                author_time = rest.trim().parse().unwrap_or(0);
            } else if let Some(rest) = line.strip_prefix("summary ") {
                summary = Some(rest.to_string());
            }
            i += 1;
        }
        lines.push(WireBlameLine {
            line_number,
            short_sha: sha.chars().take(7).collect(),
            commit_sha: sha,
            author,
            author_email,
            author_time,
            summary,
            content,
        });
    }
    lines
}

/// `^?<sha4..40> <orig> <final> [group]` — mirrors the TS header regex.
fn parse_blame_header(header: &str) -> Option<(String, u32)> {
    let header = header.strip_prefix('^').unwrap_or(header);
    let mut parts = header.split_whitespace();
    let sha = parts.next()?;
    if !(4..=40).contains(&sha.len()) || !sha.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    parts.next()?;
    let line_number: u32 = parts.next()?.parse().ok()?;
    Some((sha.to_string(), line_number))
}

/// Parses `git log --follow` file history (mirrors `fileHistoryParser`).
pub fn parse_file_history(stdout: &str) -> Vec<FileHistoryEntry> {
    let mut entries = Vec::new();
    for line in stdout.split('\n') {
        if line.is_empty() {
            continue;
        }
        let cleaned = line.strip_suffix('\r').unwrap_or(line);
        let mut fields = cleaned.split('\x00');
        let (sha, subject, author, at) = (
            fields.next().unwrap_or(""),
            fields.next(),
            fields.next(),
            fields.next(),
        );
        if sha.is_empty() {
            continue;
        }
        let Ok(timestamp) = at.unwrap_or("").parse::<i64>() else {
            continue;
        };
        entries.push(FileHistoryEntry {
            sha: sha.to_string(),
            short_sha: sha.chars().take(7).collect(),
            subject: subject.unwrap_or("").to_string(),
            author: author.unwrap_or("").to_string(),
            date: chrono::DateTime::from_timestamp(timestamp, 0)
                .map(|dt| dt.to_rfc3339_opts(chrono::SecondsFormat::Millis, true))
                .unwrap_or_else(|| "1970-01-01T00:00:00.000Z".to_string()),
        });
    }
    entries
}

pub struct ConflictParse {
    pub blocks: Vec<ConflictBlock>,
    pub has_markers: bool,
}

/// Parses merge-conflict markers incl. `|||||||` base (mirrors `conflictParser`).
pub fn parse_conflict_markers(content: &str) -> ConflictParse {
    let lines: Vec<&str> = content
        .split('\n')
        .map(|l| l.strip_suffix('\r').unwrap_or(l))
        .collect();
    let mut blocks = Vec::new();
    let mut saw_marker = false;
    let mut i = 0;
    while i < lines.len() {
        let Some(rest) = lines[i].strip_prefix("<<<<<<< ") else {
            i += 1;
            continue;
        };
        if rest.is_empty() {
            i += 1;
            continue;
        }
        let start_line = (i + 1) as u32;
        let ours_label = rest.trim().to_string();
        saw_marker = true;
        i += 1;
        let mut ours_lines: Vec<&str> = Vec::new();
        let mut base: Option<String> = None;
        while i < lines.len() && !lines[i].starts_with("=======") {
            // TS requires a label after `|||||||`; a bare marker is content.
            if let Some(base_rest) = lines[i].strip_prefix("||||||| ") {
                if base_rest.is_empty() {
                    ours_lines.push(lines[i]);
                    i += 1;
                    continue;
                }
                i += 1;
                let mut base_lines: Vec<&str> = Vec::new();
                while i < lines.len() && !lines[i].starts_with("=======") {
                    base_lines.push(lines[i]);
                    i += 1;
                }
                base = Some(base_lines.join("\n"));
                break;
            }
            ours_lines.push(lines[i]);
            i += 1;
        }
        if i >= lines.len() || !lines[i].starts_with("=======") {
            break;
        }
        i += 1;
        let mut theirs_lines: Vec<&str> = Vec::new();
        while i < lines.len() && !lines[i].starts_with(">>>>>>>") {
            theirs_lines.push(lines[i]);
            i += 1;
        }
        let end_label = lines.get(i).and_then(|l| l.strip_prefix(">>>>>>> "));
        let Some(end_label) = end_label else { break };
        if end_label.is_empty() {
            break;
        }
        blocks.push(ConflictBlock {
            index: blocks.len() as u32,
            ours_label,
            theirs_label: end_label.trim().to_string(),
            ours: ours_lines.join("\n"),
            theirs: theirs_lines.join("\n"),
            base,
            start_line,
            end_line: (i + 1) as u32,
        });
        i += 1;
    }
    ConflictParse {
        blocks,
        has_markers: saw_marker,
    }
}

/// Parses the rebase todo log (mirrors `rebaseCommitsParser`).
pub fn parse_rebase_commits(stdout: &str) -> Vec<RebaseCommitEntry> {
    let mut commits = Vec::new();
    let trimmed = stdout.trim();
    if trimmed.is_empty() {
        return commits;
    }
    for record in trimmed.split("\x00\x00") {
        let line = record.trim_matches(|c| c == '\r' || c == '\n');
        if line.is_empty() {
            continue;
        }
        let mut fields = line.split('\x00');
        let (sha, short_sha, subject, author_name, at) = (
            fields.next().unwrap_or(""),
            fields.next().unwrap_or(""),
            fields.next(),
            fields.next(),
            fields.next(),
        );
        if sha.is_empty() || short_sha.is_empty() || subject.is_none() {
            continue;
        }
        let timestamp: i64 = at.unwrap_or("").parse().unwrap_or(0);
        // TS falls back to epoch only when the timestamp is not finite;
        // a missing/unparsable timestamp parses as NaN → epoch. Same here.
        let date = chrono::DateTime::from_timestamp(timestamp, 0)
            .map(|dt| dt.to_rfc3339_opts(chrono::SecondsFormat::Millis, true))
            .unwrap_or_else(|| "1970-01-01T00:00:00.000Z".to_string());
        commits.push(RebaseCommitEntry {
            sha: sha.to_string(),
            short_sha: short_sha.to_string(),
            subject: subject.unwrap_or("").to_string(),
            author_name: author_name.unwrap_or("").to_string(),
            date,
        });
    }
    commits
}

/// Parses `git diff-tree --name-status -z` into commit file rows.
pub fn parse_commit_files(
    name_status_stdout: &str,
    numstat_stdout: &str,
) -> Vec<WireWorkingTreeFile> {
    use crate::git::WireFileStatus;
    use crate::refs::map_code;
    let numstat = parse_numstat(numstat_stdout);
    let mut files = Vec::new();
    let mut id: u32 = 0;
    let tokens: Vec<&str> = name_status_stdout
        .split('\0')
        .filter(|t| !t.is_empty())
        .collect();
    let mut i = 0;
    while i < tokens.len() {
        let status_token = tokens[i];
        i += 1;
        let status = map_code(status_token.chars().next().unwrap_or('M'));
        let (path, old_path) =
            if status == WireFileStatus::Renamed || status == WireFileStatus::Copied {
                let old = tokens.get(i).copied().unwrap_or("");
                i += 1;
                let new = tokens.get(i).copied().unwrap_or(old);
                i += 1;
                (
                    new.to_string(),
                    if old.is_empty() {
                        None
                    } else {
                        Some(old.to_string())
                    },
                )
            } else {
                let p = tokens.get(i).copied().unwrap_or("");
                i += 1;
                (p.to_string(), None)
            };
        if path.is_empty() {
            continue;
        }
        let (file_name, directory) = match path.rfind('/') {
            None => (path.clone(), String::new()),
            Some(idx) => (path[idx + 1..].to_string(), path[..idx].to_string()),
        };
        let (additions, deletions) = numstat
            .get(&path)
            .map(|c| (c.additions, c.deletions))
            .unwrap_or((0, 0));
        if let Some(existing) = files
            .iter_mut()
            .find(|f: &&mut WireWorkingTreeFile| f.path == path)
        {
            existing.additions = existing.additions.max(additions);
            existing.deletions = existing.deletions.max(deletions);
            if existing.old_path.is_none() {
                existing.old_path = old_path;
            }
            continue;
        }
        files.push(WireWorkingTreeFile {
            id: format!("commit-{id}"),
            path,
            file_name,
            directory,
            status,
            staged: false,
            additions,
            deletions,
            old_path,
            is_submodule: None,
        });
        id += 1;
    }
    files
}

#[derive(Debug, Clone, PartialEq)]
pub enum DiffSource {
    Worktree,
    Index,
    Commit,
    Range,
}

pub struct DiffFetch {
    pub source: DiffSource,
    pub path: String,
    pub sha: Option<String>,
    pub to_sha: Option<String>,
    pub ignore_whitespace: bool,
}

pub async fn fetch_diff(cwd: &Path, req: &DiffFetch) -> Result<DiffResult, GitError> {
    use crate::git::git_text;
    let safe_path = assert_path_inside_repo(&cwd.to_string_lossy(), &req.path)?;

    // Mirror the 512 KiB guard (worktree files only; TS checks the FS file).
    if req.source == DiffSource::Worktree {
        if let Ok(meta) = tokio::fs::metadata(cwd.join(&safe_path)).await {
            if meta.len() > 512 * 1024 && !req.ignore_whitespace {
                let mut result = parse_unified_diff(&safe_path, "");
                result.too_large = true;
                return Ok(result);
            }
        }
    }

    let args: Vec<String> = match req.source {
        DiffSource::Index => vec![
            "diff".into(),
            "--cached".into(),
            "--".into(),
            safe_path.clone(),
        ],
        DiffSource::Commit => {
            let sha = req.sha.clone().unwrap_or_else(|| "HEAD".to_string());
            // One spawn for every commit kind: `show` covers roots and normal
            // commits, and `-m --first-parent` yields the same first-parent
            // diff for a merge. The old `rev-list` parent probe cost an extra
            // git process on every commit-file click.
            vec![
                "show".into(),
                "-m".into(),
                "--first-parent".into(),
                "--format=".into(),
                sha,
                "--".into(),
                safe_path.clone(),
            ]
        }
        DiffSource::Range => vec![
            "diff".into(),
            req.sha.clone().unwrap_or_else(|| "HEAD~1".to_string()),
            req.to_sha.clone().unwrap_or_else(|| "HEAD".to_string()),
            "--".into(),
            safe_path.clone(),
        ],
        DiffSource::Worktree => vec!["diff".into(), "--".into(), safe_path.clone()],
    };
    let stdout = if req.source == DiffSource::Worktree && !is_tracked(cwd, &safe_path).await {
        diff_untracked(cwd, &safe_path, req.ignore_whitespace).await?
    } else {
        let mut args: Vec<String> = args;
        if req.ignore_whitespace {
            args.insert(1, "-w".to_string());
        }
        let arg_refs: Vec<&str> = args.iter().map(String::as_str).collect();
        let (_, mut stdout, _) = git_text(cwd, &arg_refs).await?;
        // A stash's untracked files live in a separate parent, so `show` is
        // empty for them. Only pay for the stash probe when nothing matched.
        if req.source == DiffSource::Commit && stdout.trim().is_empty() {
            let rev = req.sha.clone().unwrap_or_else(|| "HEAD".to_string());
            stdout.push_str(&stash_untracked_diff(cwd, &rev, &safe_path).await);
        }
        stdout
    };
    let mut result = parse_unified_diff(&safe_path, &stdout);
    if !result.binary && !result.too_large {
        if let Some(bytes) = read_display_bytes(cwd, req, &safe_path).await {
            result.encoding = Some(detect_encoding(&bytes).to_string());
            result.content = decode_file_content(&bytes);
        }
    }
    Ok(result)
}

/// Files above this size are not probed for their encoding: the label is a
/// convenience, not worth reading (and validating) a huge blob.
const MAX_ENCODING_PROBE_BYTES: usize = 2 * 1024 * 1024;

/// Files above this size are not shipped as whole-file text; the panel falls
/// back to the hunk diff instead. Matches the worktree `too_large` guard.
const MAX_FILE_CONTENT_BYTES: usize = 512 * 1024;

/// Whole-file text for the inline/split views, normalized to LF so its line
/// numbers line up with the parsed hunks. Non-UTF-8 and oversized files get
/// `None`, leaving the caller on the hunk diff.
pub fn decode_file_content(bytes: &[u8]) -> Option<String> {
    if bytes.len() > MAX_FILE_CONTENT_BYTES {
        return None;
    }
    let text = String::from_utf8(bytes.to_vec()).ok()?;
    Some(text.replace("\r\n", "\n"))
}

/// Best-effort label for the bytes the diff displays. A BOM names its encoding
/// exactly; otherwise valid UTF-8 means UTF-8, and anything else stays unknown
/// because legacy encodings cannot be told apart without a full decoder.
pub fn detect_encoding(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return "UTF-8";
    }
    if bytes.starts_with(&[0xFF, 0xFE]) {
        return "UTF-16 LE";
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        return "UTF-16 BE";
    }
    if std::str::from_utf8(bytes).is_ok() {
        return "UTF-8";
    }
    "Unknown"
}

async fn read_blob(cwd: &Path, spec: &str) -> Option<Vec<u8>> {
    match crate::git::git_bytes(cwd, &["show", spec]).await {
        Ok((true, bytes)) => Some(bytes),
        _ => None,
    }
}

/// Bytes of the side the diff shows: the working tree file, the index blob, or
/// the blob at the commit/range head revision.
async fn read_display_bytes(cwd: &Path, req: &DiffFetch, safe_path: &str) -> Option<Vec<u8>> {
    let bytes = match req.source {
        DiffSource::Worktree => tokio::fs::read(cwd.join(safe_path)).await.ok(),
        DiffSource::Index => read_blob(cwd, &format!(":{safe_path}")).await,
        DiffSource::Commit => {
            let rev = req.sha.clone().unwrap_or_else(|| "HEAD".to_string());
            match read_blob(cwd, &format!("{rev}:{safe_path}")).await {
                Some(bytes) => Some(bytes),
                // Untracked files live in the stash's third parent, not its
                // main tree.
                None => {
                    read_blob(
                        cwd,
                        &format!("{}:{safe_path}", stash_untracked_parent(cwd, &rev).await?),
                    )
                    .await
                }
            }
        }
        DiffSource::Range => {
            let rev = req
                .to_sha
                .clone()
                .or_else(|| req.sha.clone())
                .unwrap_or_else(|| "HEAD".to_string());
            read_blob(cwd, &format!("{rev}:{safe_path}")).await
        }
    }?;
    if bytes.len() > MAX_ENCODING_PROBE_BYTES {
        return None;
    }
    Some(bytes)
}

/// Whether the path already has an index entry (`git ls-files` counts an
/// intent-to-add entry as tracked, which is intentional here).
async fn is_tracked(cwd: &Path, path: &str) -> bool {
    use crate::git::git_text;
    matches!(
        git_text(cwd, &["ls-files", "--error-unmatch", "--", path]).await,
        Ok((true, _, _))
    )
}

/// `git diff` only reports paths present in the index, so an untracked file
/// needs an intent-to-add entry. Build it in a throwaway index: a persisted
/// intent-to-add entry both shows the file as staged and makes `git stash`
/// fail with "Entry '…' not uptodate. Cannot merge."
async fn diff_untracked(
    cwd: &Path,
    path: &str,
    ignore_whitespace: bool,
) -> Result<String, GitError> {
    use crate::git::git_text_with_env;
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp = std::env::temp_dir().join(format!("git-light-diff-{}-{nanos}", std::process::id()));
    let tmp = tmp.to_string_lossy().to_string();
    let env = [("GIT_INDEX_FILE", tmp.as_str())];
    let add = git_text_with_env(cwd, &["add", "-N", "--", path], &env).await;
    let diff = if matches!(add, Ok((true, _, _))) {
        let mut args = vec!["diff"];
        if ignore_whitespace {
            args.push("-w");
        }
        args.extend(["--", path]);
        git_text_with_env(cwd, &args, &env).await
    } else {
        Ok((false, String::new(), String::new()))
    };
    let _ = tokio::fs::remove_file(&tmp).await;
    let _ = tokio::fs::remove_file(format!("{tmp}.lock")).await;
    diff.map(|(_, stdout, _)| stdout)
}

pub async fn fetch_blame(
    cwd: &Path,
    source: &DiffSource,
    path: &str,
    sha: Option<&str>,
    to_sha: Option<&str>,
) -> Result<BlameResult, GitError> {
    use crate::git::git_text;
    let safe_path = assert_path_inside_repo(&cwd.to_string_lossy(), path)?;
    let (head, middle) = match source {
        DiffSource::Index => (
            vec![
                "blame".to_string(),
                "--line-porcelain".to_string(),
                "--cached".to_string(),
            ],
            None,
        ),
        DiffSource::Commit => {
            let sha = sha.unwrap_or("HEAD").to_string();
            (
                vec!["blame".to_string(), "--line-porcelain".to_string()],
                Some(sha),
            )
        }
        DiffSource::Range => {
            let sha = to_sha.or(sha).unwrap_or("HEAD").to_string();
            (
                vec!["blame".to_string(), "--line-porcelain".to_string()],
                Some(sha),
            )
        }
        DiffSource::Worktree => (
            vec!["blame".to_string(), "--line-porcelain".to_string()],
            None,
        ),
    };
    let mut args = head;
    if let Some(rev) = middle {
        args.push(rev);
    }
    args.push("--".to_string());
    args.push(safe_path.clone());
    let arg_refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let (_, stdout, _) = git_text(cwd, &arg_refs).await?;
    Ok(BlameResult {
        path: safe_path.clone(),
        language: guess_language(&safe_path),
        lines: parse_blame_porcelain(&stdout),
    })
}

pub async fn fetch_file_history(
    cwd: &Path,
    path: &str,
    limit: usize,
) -> Result<FileHistoryResult, GitError> {
    use crate::git::git_text;
    let safe_path = assert_path_inside_repo(&cwd.to_string_lossy(), path)?;
    let limit_str = limit.to_string();
    let (_, stdout, _) = git_text(
        cwd,
        &[
            "log",
            "--follow",
            "--format=%H%x00%s%x00%an%x00%at",
            "-n",
            &limit_str,
            "--",
            &safe_path,
        ],
    )
    .await?;
    Ok(FileHistoryResult {
        path: safe_path,
        entries: parse_file_history(&stdout),
    })
}

fn empty_conflict(path: &str, binary: bool) -> ConflictResult {
    ConflictResult {
        path: path.to_string(),
        binary,
        has_markers: false,
        blocks: Vec::new(),
        versions: ConflictVersions {
            base: None,
            ours: None,
            theirs: None,
        },
        ours_commit: None,
        theirs_commit: None,
        worktree: None,
    }
}

async fn read_stage_version(cwd: &Path, stage: u8, path: &str) -> Option<String> {
    use crate::git::git_text;
    let spec = format!(":{stage}:{path}");
    match git_text(cwd, &["show", &spec]).await {
        Ok((true, stdout, _)) if !stdout.is_empty() => Some(stdout),
        _ => None,
    }
}

struct BatchObject {
    oid: String,
    content: Vec<u8>,
}

/// One `git cat-file --batch` call feeds every request through the same stdin
/// pipe and returns one entry per spec (None when the object is missing).
fn parse_cat_file_batch(output: &[u8], count: usize) -> Option<Vec<Option<BatchObject>>> {
    let mut entries = Vec::with_capacity(count);
    let mut cursor = 0usize;
    for _ in 0..count {
        let line_end = output[cursor..].iter().position(|b| *b == b'\n')? + cursor;
        let header = std::str::from_utf8(&output[cursor..line_end]).ok()?;
        if header.ends_with(" missing") || header.ends_with(" ambiguous") {
            cursor = line_end + 1;
            entries.push(None);
            continue;
        }
        let mut parts = header.split(' ');
        let oid = parts.next()?.to_string();
        let _kind = parts.next()?;
        let size: usize = parts.next()?.parse().ok()?;
        let start = line_end + 1;
        let end = start.checked_add(size)?;
        if end > output.len() {
            return None;
        }
        cursor = (end + 1).min(output.len());
        entries.push(Some(BatchObject {
            oid,
            content: output[start..end].to_vec(),
        }));
    }
    Some(entries)
}

/// Reads the three index stages plus HEAD from a single git process instead
/// of spawning `git show` once per stage.
async fn read_conflict_objects(cwd: &Path, path: &str) -> Option<Vec<Option<BatchObject>>> {
    let specs = [
        format!(":1:{path}"),
        format!(":2:{path}"),
        format!(":3:{path}"),
        "HEAD".to_string(),
    ];
    let mut cmd = tokio::process::Command::new("git");
    cmd.args([
        "-c",
        "core.quotepath=false",
        "-c",
        "color.ui=false",
        "cat-file",
        "--batch",
    ])
    .current_dir(cwd)
    .stdin(Stdio::piped())
    .stdout(Stdio::piped())
    .stderr(Stdio::null());
    crate::git::child_env(&mut cmd);
    let mut child = cmd.spawn().ok()?;
    let mut stdin = child.stdin.take()?;
    let input = specs.join("\n") + "\n";
    if stdin.write_all(input.as_bytes()).await.is_err() {
        let _ = child.wait().await;
        return None;
    }
    drop(stdin);
    let output = child.wait_with_output().await.ok()?;
    if !output.status.success() {
        return None;
    }
    parse_cat_file_batch(&output.stdout, specs.len())
}

fn batch_text(entry: Option<BatchObject>) -> Option<String> {
    let text = String::from_utf8_lossy(&entry?.content).into_owned();
    (!text.is_empty()).then_some(text)
}

pub async fn fetch_conflict(cwd: &Path, path: &str) -> Result<ConflictResult, GitError> {
    let safe_path = assert_path_inside_repo(&cwd.to_string_lossy(), path)?;
    let full = cwd.join(&safe_path);
    match tokio::fs::metadata(&full).await {
        Ok(meta) if meta.len() > 512 * 1024 => return Ok(empty_conflict(&safe_path, true)),
        Err(_) => return Ok(empty_conflict(&safe_path, false)),
        _ => {}
    }
    let content = match tokio::fs::read_to_string(&full).await {
        Ok(c) => c,
        Err(_) => return Ok(empty_conflict(&safe_path, false)),
    };
    if content.contains('\0') {
        return Ok(empty_conflict(&safe_path, true));
    }
    let parsed = parse_conflict_markers(&content);
    let theirs_commit = resolve_incoming_commit(cwd).await;
    let (base, ours, theirs, ours_commit) = if safe_path.contains(['\n', '\r']) {
        tokio::join!(
            read_stage_version(cwd, 1, &safe_path),
            read_stage_version(cwd, 2, &safe_path),
            read_stage_version(cwd, 3, &safe_path),
            resolve_commit(cwd, &["HEAD"]),
        )
    } else if let Some(mut objects) = read_conflict_objects(cwd, &safe_path).await {
        let base = batch_text(objects.get_mut(0).and_then(Option::take));
        let ours = batch_text(objects.get_mut(1).and_then(Option::take));
        let theirs = batch_text(objects.get_mut(2).and_then(Option::take));
        let head = objects
            .get_mut(3)
            .and_then(Option::take)
            .map(|object| object.oid);
        (base, ours, theirs, head)
    } else {
        tokio::join!(
            read_stage_version(cwd, 1, &safe_path),
            read_stage_version(cwd, 2, &safe_path),
            read_stage_version(cwd, 3, &safe_path),
            resolve_commit(cwd, &["HEAD"]),
        )
    };
    Ok(ConflictResult {
        path: safe_path,
        binary: false,
        has_markers: parsed.has_markers,
        blocks: parsed.blocks,
        versions: ConflictVersions { base, ours, theirs },
        ours_commit,
        theirs_commit,
        worktree: Some(content),
    })
}

async fn resolve_commit(cwd: &Path, refs: &[&str]) -> Option<String> {
    use crate::git::git_text;
    for name in refs {
        let Ok((true, stdout, _)) =
            git_text(cwd, &["rev-parse", "--verify", "--quiet", name]).await
        else {
            continue;
        };
        let sha = stdout.trim();
        if !sha.is_empty() {
            return Some(sha.to_string());
        }
    }
    None
}

/// Git writes the in-progress operation's incoming commit as a plain SHA file
/// in the git dir; reading it directly avoids one git spawn per missing ref.
fn read_git_head_file(cwd: &Path, name: &str) -> Option<String> {
    let dotgit = cwd.join(".git");
    let git_dir = if dotgit.is_dir() {
        dotgit
    } else {
        let line = std::fs::read_to_string(&dotgit).ok()?;
        let raw = line.strip_prefix("gitdir:")?.trim();
        let dir = PathBuf::from(raw);
        if dir.is_absolute() {
            dir
        } else {
            cwd.join(dir)
        }
    };
    let value = std::fs::read_to_string(git_dir.join(name)).ok()?;
    let sha = value.trim();
    (!sha.is_empty()).then(|| sha.to_string())
}

async fn resolve_incoming_commit(cwd: &Path) -> Option<String> {
    [
        "MERGE_HEAD",
        "REBASE_HEAD",
        "CHERRY_PICK_HEAD",
        "REVERT_HEAD",
    ]
    .into_iter()
    .find_map(|name| read_git_head_file(cwd, name))
}

/// The extra parent `git stash push --include-untracked` uses to store
/// untracked files, when `rev` is a stash commit.
async fn stash_untracked_parent(cwd: &Path, rev: &str) -> Option<String> {
    use crate::git::git_text;
    let Ok((true, resolved, _)) = git_text(cwd, &["rev-parse", "--verify", "--quiet", rev]).await
    else {
        return None;
    };
    let sha = resolved.trim();
    if sha.is_empty() || !is_stash_commit(cwd, sha).await {
        return None;
    }
    commit_parents(cwd, sha).await.ok()?.get(2).cloned()
}

async fn is_stash_commit(cwd: &Path, sha: &str) -> bool {
    use crate::git::git_text;
    match git_text(cwd, &["stash", "list", "--format=%H"]).await {
        Ok((true, list, _)) => list.lines().any(|line| line.trim() == sha),
        _ => false,
    }
}

/// Patch for a file that only exists in a stash's untracked parent.
async fn stash_untracked_diff(cwd: &Path, rev: &str, path: &str) -> String {
    use crate::git::git_text;
    let Some(parent) = stash_untracked_parent(cwd, rev).await else {
        return String::new();
    };
    match git_text(
        cwd,
        &[
            "diff-tree",
            "--root",
            "--no-commit-id",
            "-p",
            "-r",
            &parent,
            "--",
            path,
        ],
    )
    .await
    {
        Ok((true, out, _)) => out,
        _ => String::new(),
    }
}

pub async fn fetch_commit_files(
    cwd: &Path,
    sha: &str,
) -> Result<Vec<WireWorkingTreeFile>, GitError> {
    use crate::git::git_text;
    let parents = commit_parents(cwd, sha).await?;
    let (tree_args, numstat_args): (Vec<String>, Vec<String>) = if parents.is_empty() {
        (
            vec![
                "diff-tree",
                "--root",
                "--no-commit-id",
                "--name-status",
                "-z",
                "-r",
                sha,
            ]
            .into_iter()
            .map(str::to_string)
            .collect(),
            vec![
                "diff-tree",
                "--root",
                "--no-commit-id",
                "--numstat",
                "-z",
                "-r",
                sha,
            ]
            .into_iter()
            .map(str::to_string)
            .collect(),
        )
    } else if parents.len() > 1 {
        // Merge: diff against the first parent only (same reference as GitKraken).
        (
            vec!["diff", "--name-status", "-z", &parents[0], sha]
                .into_iter()
                .map(|s: &str| s.to_string())
                .collect(),
            vec!["diff", "--numstat", "-z", &parents[0], sha]
                .into_iter()
                .map(|s: &str| s.to_string())
                .collect(),
        )
    } else {
        (
            vec![
                "diff-tree",
                "--no-commit-id",
                "--name-status",
                "-z",
                "-r",
                "-m",
                sha,
            ]
            .into_iter()
            .map(str::to_string)
            .collect(),
            vec![
                "diff-tree",
                "--no-commit-id",
                "--numstat",
                "-z",
                "-r",
                "-m",
                sha,
            ]
            .into_iter()
            .map(str::to_string)
            .collect(),
        )
    };
    let tree_refs: Vec<&str> = tree_args.iter().map(String::as_str).collect();
    let numstat_refs: Vec<&str> = numstat_args.iter().map(String::as_str).collect();
    let (name_status, numstat) =
        tokio::join!(git_text(cwd, &tree_refs), git_text(cwd, &numstat_refs));
    let mut name_status = name_status.unwrap_or_default().1;
    let mut numstat = numstat.unwrap_or_default().1;
    // A stash created with `--include-untracked` keeps new files in a third
    // parent whose tree is separate from the stash tree, so diffing the stash
    // alone lists nothing. Fold that parent's root diff into the list.
    if parents.len() >= 3 {
        if let Some(untracked) = stash_untracked_parent(cwd, sha).await {
            let status_args = vec![
                "diff-tree",
                "--root",
                "--no-commit-id",
                "--name-status",
                "-z",
                "-r",
                untracked.as_str(),
            ];
            let numstat_args = vec![
                "diff-tree",
                "--root",
                "--no-commit-id",
                "--numstat",
                "-z",
                "-r",
                untracked.as_str(),
            ];
            let (extra_status, extra_numstat) =
                tokio::join!(git_text(cwd, &status_args), git_text(cwd, &numstat_args));
            name_status.push_str(&extra_status.unwrap_or_default().1);
            numstat.push_str(&extra_numstat.unwrap_or_default().1);
        }
    }
    Ok(parse_commit_files(&name_status, &numstat))
}

pub async fn fetch_compare_files(
    cwd: &Path,
    from_sha: &str,
    to_sha: &str,
) -> Result<Vec<WireWorkingTreeFile>, GitError> {
    use crate::git::git_text;
    let tree_args = ["diff", "--name-status", "-z", from_sha, to_sha];
    let numstat_args = ["diff", "--numstat", "-z", from_sha, to_sha];
    let (name_status, numstat) =
        tokio::join!(git_text(cwd, &tree_args), git_text(cwd, &numstat_args));
    Ok(parse_commit_files(
        &name_status.unwrap_or_default().1,
        &numstat.unwrap_or_default().1,
    ))
}

pub async fn fetch_rebase_commits(cwd: &Path, base: &str) -> Result<RebaseCommitsResult, GitError> {
    use crate::git::{git_text, GitError};
    let base = base.trim();
    if base.is_empty() {
        return Err(GitError::unknown("No base ref specified.".to_string()));
    }
    let (ok, short_out, _) = git_text(cwd, &["rev-parse", "--short", base]).await?;
    if !ok {
        return Err(GitError::unknown(format!(
            "Could not resolve base ref \"{base}\"."
        )));
    }
    let range = format!("{base}..HEAD");
    let (_, stdout, _) = git_text(
        cwd,
        &[
            "log",
            "--reverse",
            &format!("--format={REBASE_LOG_FORMAT}"),
            &range,
        ],
    )
    .await?;
    let commits = parse_rebase_commits(&stdout);
    if commits.is_empty() {
        return Err(GitError::unknown(format!(
            "No commits between {base} and HEAD."
        )));
    }
    Ok(RebaseCommitsResult {
        base: base.to_string(),
        base_short_sha: short_out.trim().to_string(),
        commits,
    })
}

pub struct SearchFetch {
    pub text: String,
    pub regex: bool,
    pub limit: usize,
    pub graph_all: bool,
    pub author_field: bool,
}

pub async fn fetch_search(cwd: &Path, req: &SearchFetch) -> Result<SearchResults, GitError> {
    use crate::git::git_text;
    let text = req.text.trim();
    if text.is_empty() {
        return Ok(SearchResults {
            commits: Vec::new(),
            files: Vec::new(),
        });
    }
    let limit_str = req.limit.to_string();
    // A hex-looking word is only a SHA if git can resolve it to a commit.
    // Otherwise `facade` or `dead` would replace the text search with a path
    // revision and silently return unrelated history.
    let looks_like_sha =
        (4..=40).contains(&text.len()) && text.chars().all(|c| c.is_ascii_hexdigit());
    let is_sha = if looks_like_sha {
        match git_text(
            cwd,
            &["rev-parse", "--verify", &format!("{text}^{{commit}}")],
        )
        .await
        {
            Ok((true, out, _)) => !out.trim().is_empty(),
            _ => false,
        }
    } else {
        false
    };
    let mut args: Vec<String> = vec![
        "log".to_string(),
        "--format=%H%x00%s%x00%an%x00%at".to_string(),
    ];
    if is_sha {
        // `--all` is a union: `log --all -n 40 <sha>` returns the newest
        // commits of the whole repository instead of the requested one.
        args.push("-n".to_string());
        args.push("1".to_string());
        args.push(text.to_string());
    } else {
        args.push("-n".to_string());
        args.push(limit_str);
        if req.graph_all {
            args.insert(1, "--all".to_string());
        }
        if req.regex {
            args.push("--extended-regexp".to_string());
        } else {
            args.push("--fixed-strings".to_string());
        }
        args.push(format!("--grep={text}"));
        if req.author_field {
            args.push(format!("--author={text}"));
        }
    }
    let arg_refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let (_, stdout, _) = git_text(cwd, &arg_refs).await?;
    let mut commits = Vec::new();
    for line in stdout.split('\n') {
        if line.is_empty() {
            continue;
        }
        let mut fields = line.split('\x00');
        let (sha, subject, author, at) = (
            fields.next().unwrap_or(""),
            fields.next().unwrap_or(""),
            fields.next().unwrap_or(""),
            fields.next().unwrap_or(""),
        );
        if sha.is_empty() {
            continue;
        }
        let timestamp: i64 = at.parse().unwrap_or(0);
        commits.push(SearchCommitHit {
            sha: sha.to_string(),
            short_sha: sha.chars().take(7).collect(),
            subject: subject.to_string(),
            author: author.to_string(),
            date: chrono::DateTime::from_timestamp(timestamp, 0)
                .map(|dt| dt.to_rfc3339_opts(chrono::SecondsFormat::Millis, true))
                .unwrap_or_else(|| "1970-01-01T00:00:00.000Z".to_string()),
        });
    }
    let files = search_files(cwd, text, req.regex, req.limit).await;
    Ok(SearchResults { commits, files })
}

async fn search_files(cwd: &Path, text: &str, regex: bool, limit: usize) -> Vec<String> {
    use crate::git::git_text;
    if regex {
        let (_, stdout, _) = git_text(
            cwd,
            &["grep", "-l", "-E", "--full-name", "-e", text, "HEAD"],
        )
        .await
        .unwrap_or_default();
        return stdout
            .split('\n')
            .filter(|s| !s.is_empty())
            .take(limit)
            .map(str::to_string)
            .collect();
    }
    let from_content = git_text(cwd, &["grep", "-l", "-i", "-F", "-e", text, "HEAD"])
        .await
        .map(|(_, out, _)| out)
        .unwrap_or_default();
    let from_content: Vec<&str> = from_content.split('\n').filter(|s| !s.is_empty()).collect();
    let tracked = git_text(cwd, &["ls-files", "-z"])
        .await
        .map(|(_, out, _)| out)
        .unwrap_or_default();
    let needle = text.to_lowercase();
    let from_paths: Vec<&str> = tracked
        .split('\0')
        .filter(|f| !f.is_empty() && f.to_lowercase().contains(&needle))
        .collect();
    let mut merged: Vec<String> = Vec::new();
    for path in from_paths.into_iter().chain(from_content) {
        if !merged.iter().any(|p| p == path) {
            merged.push(path.to_string());
            if merged.len() >= limit {
                break;
            }
        }
    }
    merged
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run_git_in(dir: &Path, args: &[&str]) {
        let out = std::process::Command::new("git")
            .args(args)
            .current_dir(dir)
            .env("GIT_AUTHOR_NAME", "t")
            .env("GIT_AUTHOR_EMAIL", "t@example.com")
            .env("GIT_COMMITTER_NAME", "t")
            .env("GIT_COMMITTER_EMAIL", "t@example.com")
            .output()
            .expect("spawn git");
        assert!(
            out.status.success(),
            "{}",
            String::from_utf8_lossy(&out.stderr)
        );
    }

    #[test]
    fn detects_text_encodings() {
        assert_eq!(detect_encoding(b"plain ascii\n"), "UTF-8");
        assert_eq!(detect_encoding("olá\n".as_bytes()), "UTF-8");
        assert_eq!(detect_encoding(&[0xEF, 0xBB, 0xBF, b'a']), "UTF-8");
        assert_eq!(detect_encoding(&[0xFF, 0xFE, b'a', 0x00]), "UTF-16 LE");
        assert_eq!(detect_encoding(&[0xFE, 0xFF, 0x00, b'a']), "UTF-16 BE");
        assert_eq!(detect_encoding(&[0xE9, 0xE8]), "Unknown");
    }

    #[test]
    fn decodes_whole_file_content_as_lf() {
        assert_eq!(decode_file_content(b"a\nb"), Some("a\nb".to_string()));
        assert_eq!(
            decode_file_content(b"a\r\nb\r\n"),
            Some("a\nb\n".to_string())
        );
        // Invalid UTF-8 is not shipped to the UI.
        assert_eq!(decode_file_content(&[0xE9, 0xE8]), None);
        // Oversized files stay on the hunk diff.
        assert_eq!(
            decode_file_content(&vec![b'a'; MAX_FILE_CONTENT_BYTES + 1]),
            None
        );
    }

    #[test]
    fn guesses_language_by_extension() {
        assert_eq!(guess_language("src/a.ts"), "typescript");
        assert_eq!(guess_language("src/a.tsx"), "tsx");
        assert_eq!(guess_language("src/a.jsx"), "jsx");
        assert_eq!(guess_language("app.vue"), "vue");
        assert_eq!(guess_language("Makefile"), "plaintext");
        assert_eq!(guess_language("a.TS"), "typescript");
    }

    #[test]
    fn rejects_escaping_paths() {
        assert!(assert_path_inside_repo("/repo", "src/a.ts").is_ok());
        assert!(assert_path_inside_repo("/repo", "../evil").is_err());
        assert!(assert_path_inside_repo("/repo", "a/../../evil").is_err());
        assert!(assert_path_inside_repo("/repo", "./src/a.ts").is_ok());
    }

    #[test]
    fn parses_empty_diff() {
        let result = parse_unified_diff("a.ts", "  \n");
        assert!(result.hunks.is_empty());
        assert!(!result.binary);
        assert_eq!(result.language, "typescript");
    }

    #[test]
    fn detects_binary_diff() {
        let result = parse_unified_diff("img.png", "Binary files a/img.png and b/img.png differ\n");
        assert!(result.binary);
        assert!(result.hunks.is_empty());
    }

    #[test]
    fn parses_hunk_with_line_numbers() {
        let raw = "--- a/a.ts\n+++ b/a.ts\n@@ -1,3 +1,4 @@\n context\n-old\n+new\n+added\n\\ No newline at end of file\n";
        let result = parse_unified_diff("a.ts", raw);
        assert_eq!(result.hunks.len(), 1);
        let hunk = &result.hunks[0];
        assert_eq!(
            (
                hunk.old_start,
                hunk.old_lines,
                hunk.new_start,
                hunk.new_lines
            ),
            (1, 3, 1, 4)
        );
        assert_eq!(hunk.lines.len(), 5);
        assert!(matches!(hunk.lines[0].line_type, DiffLineType::Context));
        assert_eq!(
            (hunk.lines[0].old_line, hunk.lines[0].new_line),
            (Some(1), Some(1))
        );
        assert_eq!(
            (hunk.lines[1].old_line, hunk.lines[1].new_line),
            (Some(2), None)
        );
        assert_eq!(
            (hunk.lines[2].old_line, hunk.lines[2].new_line),
            (None, Some(2))
        );
        assert!(matches!(hunk.lines[4].line_type, DiffLineType::Meta));
        assert_eq!((result.additions, result.deletions), (2, 1));
        assert_eq!(result.old_path.as_deref(), Some("a.ts"));
    }

    #[test]
    fn treats_header_like_body_lines_as_content() {
        // Deleting `-- comment` renders as `--- comment`, which used to be
        // swallowed as a file header.
        let raw = "--- a/a.sql\n+++ b/a.sql\n@@ -1,2 +1,1 @@\n--- comment\n select 1;\n";
        let result = parse_unified_diff("a.sql", raw);
        assert_eq!(result.hunks.len(), 1);
        assert_eq!(result.additions, 0);
        assert_eq!(result.deletions, 1);
        assert_eq!(result.hunks[0].lines[0].content, "-- comment");
        assert_eq!(result.old_path.as_deref(), Some("a.sql"));
    }

    #[test]
    fn detects_new_and_deleted_files() {
        let new_raw = "diff --git a/n.txt b/n.txt\nnew file mode 100644\n--- /dev/null\n+++ b/n.txt\n@@ -0,0 +1,2 @@\n+one\n+two\n";
        let new_file = parse_unified_diff("n.txt", new_raw);
        assert!(new_file.new_file);
        assert!(!new_file.deleted_file);
        assert_eq!(new_file.file_mode, 100644);
        assert_eq!(new_file.old_path, None);

        let deleted_raw = "diff --git a/d.sh b/d.sh\ndeleted file mode 100755\n--- a/d.sh\n+++ /dev/null\n@@ -1,1 +0,0 @@\n-gone\n";
        let deleted = parse_unified_diff("d.sh", deleted_raw);
        assert!(!deleted.new_file);
        assert!(deleted.deleted_file);
        assert_eq!(deleted.file_mode, 100755);
        assert_eq!(deleted.deletions, 1);
        assert_eq!(deleted.old_path.as_deref(), Some("d.sh"));
    }

    #[test]
    fn flags_crlf_diffs_without_leaking_carriage_returns() {
        let raw = "--- a/win.txt\r\n+++ b/win.txt\r\n@@ -1,1 +1,1 @@\r\n-old\r\n+new\r\n";
        let result = parse_unified_diff("win.txt", raw);
        assert!(result.crlf);
        assert_eq!(result.hunks.len(), 1);
        assert_eq!(result.hunks[0].lines[1].content, "new");
    }

    #[test]
    fn parses_blame_porcelain() {
        let raw = "abc1234567 1 1 1\nauthor Ada\nauthor-mail <ada@x>\nauthor-time 1700000000\nsummary fix\n\tline one\n";
        let lines = parse_blame_porcelain(raw);
        assert_eq!(lines.len(), 1);
        assert_eq!(lines[0].line_number, 1);
        assert_eq!(lines[0].short_sha, "abc1234");
        assert_eq!(lines[0].author, "Ada");
        assert_eq!(lines[0].author_email, "ada@x");
        assert_eq!(lines[0].content, "line one");
    }

    #[test]
    fn parses_file_history() {
        let raw = "abc123\x00subject\x00Ada\x001700000000\nbadline\n\x00";
        let entries = parse_file_history(raw);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].date, "2023-11-14T22:13:20.000Z");
    }

    #[test]
    fn parses_conflict_with_base() {
        let content =
            "a\n<<<<<<< HEAD\nours\n||||||| base\norig\n=======\ntheirs\n>>>>>>> branch\nb\n";
        let parsed = parse_conflict_markers(content);
        assert!(parsed.has_markers);
        assert_eq!(parsed.blocks.len(), 1);
        let block = &parsed.blocks[0];
        assert_eq!((block.start_line, block.end_line), (2, 8));
        assert_eq!(block.base.as_deref(), Some("orig"));
        assert_eq!(block.ours, "ours");
        assert_eq!(block.theirs, "theirs");
    }

    #[test]
    fn unterminated_conflict_still_flags_markers() {
        let parsed = parse_conflict_markers("<<<<<<< HEAD\nours\n");
        assert!(parsed.has_markers);
        assert!(parsed.blocks.is_empty());
    }

    #[test]
    fn parses_rebase_commits() {
        let raw = "abc123\x00abc\x00subject\x00Ada\x001700000000\x00\x00";
        let commits = parse_rebase_commits(raw);
        assert_eq!(commits.len(), 1);
        assert_eq!(commits[0].short_sha, "abc");
        assert_eq!(commits[0].date, "2023-11-14T22:13:20.000Z");
    }

    #[test]
    fn parses_commit_files_with_rename() {
        let name_status = "M\0src/a.ts\0R100\0old.ts\0new.ts\0";
        let numstat = "3\t1\tsrc/a.ts\0";
        let files = parse_commit_files(name_status, numstat);
        assert_eq!(files.len(), 2);
        assert_eq!(files[0].id, "commit-0");
        assert_eq!(files[0].additions, 3);
        assert_eq!(files[1].status, crate::git::WireFileStatus::Renamed);
        assert_eq!(files[1].old_path.as_deref(), Some("old.ts"));
    }

    fn fixture_repo() -> std::path::PathBuf {
        std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..")
    }

    #[tokio::test]
    async fn blames_real_file() {
        let blame = fetch_blame(
            &fixture_repo(),
            &DiffSource::Worktree,
            "package.json",
            None,
            None,
        )
        .await
        .expect("blame must work");
        assert_eq!(blame.path, "package.json");
        assert_eq!(blame.language, "json");
        assert!(!blame.lines.is_empty());
        assert!(blame.lines.iter().all(|l| l.line_number >= 1));
    }

    #[tokio::test]
    async fn histories_real_file() {
        let history = fetch_file_history(&fixture_repo(), "package.json", 5)
            .await
            .expect("history must work");
        assert!(!history.entries.is_empty());
        assert!(history.entries.len() <= 5);
        assert!(history.entries.iter().all(|e| e.sha.len() == 40));
    }

    #[tokio::test]
    async fn lists_head_commit_files() {
        let (ok, stdout, _) = crate::git::git_text(&fixture_repo(), &["rev-parse", "HEAD"])
            .await
            .unwrap();
        assert!(ok);
        let sha = stdout.trim().to_string();
        let files = fetch_commit_files(&fixture_repo(), &sha)
            .await
            .expect("commit files must work");
        assert!(!files.is_empty());
        assert!(files.iter().all(|f| !f.path.is_empty()));
    }

    #[tokio::test]
    async fn fetches_commit_diff_for_head_file() {
        let cwd = fixture_repo();
        let (ok, stdout, _) = crate::git::git_text(&cwd, &["rev-parse", "HEAD"])
            .await
            .unwrap();
        assert!(ok);
        let sha = stdout.trim().to_string();
        let files = fetch_commit_files(&cwd, &sha)
            .await
            .expect("commit files must work");
        let file = files
            .iter()
            .find(|f| !matches!(f.status, crate::git::WireFileStatus::Deleted))
            .expect("HEAD commit must touch a file");
        let diff = fetch_diff(
            &cwd,
            &DiffFetch {
                source: DiffSource::Commit,
                path: file.path.clone(),
                sha: Some(sha),
                to_sha: None,
                ignore_whitespace: false,
            },
        )
        .await
        .expect("commit diff must work");
        assert_eq!(diff.path, file.path);
        assert!(!diff.hunks.is_empty(), "commit diff must have hunks");
        assert!(
            diff.content.as_deref().is_some_and(|text| !text.is_empty()),
            "commit diff must carry whole-file content"
        );
    }

    #[tokio::test]
    async fn searches_by_sha_prefix() {
        let (ok, stdout, _) =
            crate::git::git_text(&fixture_repo(), &["rev-parse", "--short", "HEAD"])
                .await
                .unwrap();
        assert!(ok);
        let short = stdout.trim().to_string();
        let results = fetch_search(
            &fixture_repo(),
            &SearchFetch {
                text: short.clone(),
                regex: false,
                limit: 10,
                graph_all: true,
                author_field: false,
            },
        )
        .await
        .expect("search must work");
        assert!(results.commits.iter().any(|c| c.sha.starts_with(&short)));
    }

    #[tokio::test]
    async fn rebase_commits_rejects_empty_base() {
        let err = fetch_rebase_commits(&fixture_repo(), "  ")
            .await
            .expect_err("must fail");
        assert_eq!(err.code, "Unknown");
    }

    #[tokio::test]
    async fn diff_of_untracked_file_leaves_the_index_alone() {
        let dir = tempfile::tempdir().unwrap();
        let cwd = dir.path();
        run_git_in(cwd, &["init", "-q"]);
        std::fs::write(cwd.join("tracked.txt"), "one\n").unwrap();
        run_git_in(cwd, &["add", "-A"]);
        run_git_in(cwd, &["commit", "-q", "-m", "init"]);
        std::fs::write(cwd.join("new.txt"), "fresh\n").unwrap();

        let diff = fetch_diff(
            cwd,
            &DiffFetch {
                source: DiffSource::Worktree,
                path: "new.txt".to_string(),
                sha: None,
                to_sha: None,
                ignore_whitespace: false,
            },
        )
        .await
        .expect("untracked diff must work");
        assert_eq!(diff.additions, 1);
        assert!(diff.new_file);

        // The intent-to-add entry lives in a throwaway index, not the real one
        // (a persisted one makes `git stash` refuse to run).
        let (ok, out, _) = crate::git::git_text(cwd, &["ls-files", "--", "new.txt"])
            .await
            .unwrap();
        assert!(ok);
        assert_eq!(out.trim(), "");
    }

    /// Repo with a stash whose only new file is untracked (stored in `^3`).
    fn repo_with_untracked_stash() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        let cwd = dir.path();
        run_git_in(cwd, &["init", "-q"]);
        std::fs::write(cwd.join("tracked.txt"), "one\n").unwrap();
        run_git_in(cwd, &["add", "-A"]);
        run_git_in(cwd, &["commit", "-q", "-m", "init"]);
        std::fs::write(cwd.join("tracked.txt"), "one\ntwo\n").unwrap();
        std::fs::write(cwd.join("new.txt"), "fresh\n").unwrap();
        run_git_in(cwd, &["stash", "push", "-u", "-m", "wip"]);
        dir
    }

    #[tokio::test]
    async fn lists_untracked_files_inside_a_stash() {
        let dir = repo_with_untracked_stash();
        let files = fetch_commit_files(dir.path(), "stash@{0}")
            .await
            .expect("stash files must load");
        let mut paths: Vec<&str> = files.iter().map(|f| f.path.as_str()).collect();
        paths.sort_unstable();
        assert_eq!(paths, ["new.txt", "tracked.txt"]);
    }

    #[tokio::test]
    async fn diffs_untracked_file_inside_a_stash() {
        let dir = repo_with_untracked_stash();
        let diff = fetch_diff(
            dir.path(),
            &DiffFetch {
                source: DiffSource::Commit,
                path: "new.txt".to_string(),
                sha: Some("stash@{0}".to_string()),
                to_sha: None,
                ignore_whitespace: false,
            },
        )
        .await
        .expect("stash diff must work");
        assert_eq!(diff.additions, 1);
        assert!(diff.new_file);
        assert_eq!(diff.content.as_deref(), Some("fresh\n"));
    }

    #[tokio::test]
    async fn conflict_on_missing_file_is_empty() {
        let result = fetch_conflict(&fixture_repo(), "does/not/exist.ts")
            .await
            .expect("must not throw");
        assert!(!result.has_markers);
        assert!(result.blocks.is_empty());
    }

    #[tokio::test]
    async fn fetch_conflict_reads_all_stages_and_head() {
        let dir = tempfile::tempdir().unwrap();
        let cwd = dir.path();
        run_git_in(cwd, &["init", "-q"]);
        run_git_in(cwd, &["config", "user.name", "t"]);
        run_git_in(cwd, &["config", "user.email", "t@example.com"]);
        std::fs::write(cwd.join("a.txt"), "base\n").unwrap();
        run_git_in(cwd, &["add", "-A"]);
        run_git_in(cwd, &["commit", "-q", "-m", "base"]);
        run_git_in(cwd, &["checkout", "-q", "-b", "feature"]);
        std::fs::write(cwd.join("a.txt"), "theirs\n").unwrap();
        run_git_in(cwd, &["commit", "-q", "-am", "theirs"]);
        run_git_in(cwd, &["checkout", "-q", "-"]);
        std::fs::write(cwd.join("a.txt"), "ours\n").unwrap();
        run_git_in(cwd, &["commit", "-q", "-am", "ours"]);
        let merge = std::process::Command::new("git")
            .args(["merge", "feature"])
            .current_dir(cwd)
            .output()
            .expect("spawn git");
        assert!(!merge.status.success());
        std::fs::write(
            cwd.join("a.txt"),
            "<<<<<<< HEAD\nours\n=======\ntheirs\n>>>>>>> feature\n",
        )
        .unwrap();

        let result = fetch_conflict(cwd, "a.txt").await.expect("conflict fetch");
        assert_eq!(result.versions.base.as_deref(), Some("base\n"));
        assert_eq!(result.versions.ours.as_deref(), Some("ours\n"));
        assert_eq!(result.versions.theirs.as_deref(), Some("theirs\n"));
        assert_eq!(result.blocks.len(), 1);
        assert!(result
            .ours_commit
            .as_deref()
            .is_some_and(|sha| sha.len() == 40));
        assert!(result
            .theirs_commit
            .as_deref()
            .is_some_and(|sha| sha.len() == 40));
    }
}
