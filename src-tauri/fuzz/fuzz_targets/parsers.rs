#![no_main]

use std::collections::{HashMap, HashSet};

use libfuzzer_sys::fuzz_target;

// The parsers live in the binary crate; include the pure modules here so the
// fuzz target can exercise them without restructuring the app into a library.
#[path = "../../src/diff.rs"]
#[allow(dead_code)]
mod diff;
#[path = "../../src/git.rs"]
#[allow(dead_code)]
mod git;
#[path = "../../src/log.rs"]
#[allow(dead_code)]
mod log;
#[path = "../../src/refs.rs"]
#[allow(dead_code)]
mod refs;

fuzz_target!(|data: &[u8]| {
    let text = String::from_utf8_lossy(data);
    let empty: HashMap<String, git::NumstatEntry> = HashMap::new();
    let _ = refs::parse_git_date(&text);
    let _ = refs::parse_track(&text);
    let _ = refs::parse_branches(&text, &HashSet::new());
    let _ = refs::parse_tags(&text);
    let _ = refs::parse_remotes(&text);
    let _ = refs::parse_stashes(&text);
    let _ = refs::parse_worktrees(&text, "/repo");
    let _ = refs::parse_numstat(&text);
    let _ = refs::parse_status(refs::StatusInput {
        porcelain: &text,
        staged: &empty,
        unstaged: &empty,
    });
    let _ = refs::count_status_entries(&text);
    let _ = refs::is_full_sha(&text);

    let _ = diff::parse_unified_diff("file.rs", &text);
    let _ = diff::parse_blame_porcelain(&text);
    let _ = diff::parse_file_history(&text);
    let _ = diff::parse_conflict_markers(&text);
    let _ = diff::parse_rebase_commits(&text);
    let _ = diff::parse_commit_files(&text, &text);
    let _ = diff::guess_language(&text);
    let _ = diff::assert_path_inside_repo("/repo", &text);

    let mut authors = log::AuthorRegistry::default();
    let _ = log::parse_commits(&text, &mut authors);
    let _ = log::format_ref_label(&text, None);
    let _ = log::initials_for(&text);
    let _ = log::github_avatar_url(&text, 80);
});
