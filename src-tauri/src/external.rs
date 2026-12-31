use std::path::{Path, PathBuf};
use std::process::Stdio;

use crate::git::GitError;

fn resolve_target(repo_root: &str, path: &str) -> Result<(PathBuf, PathBuf, String), GitError> {
    let root = PathBuf::from(repo_root);
    if !root.is_dir() {
        return Err(GitError::unknown("Repository path not found.".to_string()));
    }
    let safe = crate::diff::assert_path_inside_repo(repo_root, path)?;
    let full = root.join(&safe);
    if !full.is_file() {
        return Err(GitError::unknown(format!("File not found: {safe}")));
    }
    Ok((root, full, safe))
}

fn env_value(name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
}

async fn git_config_get(cwd: &Path, key: &str) -> Option<String> {
    let output = tokio::process::Command::from(crate::git::git_command())
        .args(["config", "--get", key])
        .current_dir(cwd)
        .stdin(Stdio::null())
        .output()
        .await
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let value = String::from_utf8_lossy(&output.stdout).trim().to_string();
    (!value.is_empty()).then_some(value)
}

/// Mirrors git's editor precedence: GIT_EDITOR, core.editor, VISUAL, EDITOR.
async fn resolve_editor(cwd: &Path) -> Option<String> {
    if let Some(editor) = env_value("GIT_EDITOR") {
        return Some(editor);
    }
    if let Some(editor) = git_config_get(cwd, "core.editor").await {
        return Some(editor);
    }
    if let Some(editor) = env_value("VISUAL") {
        return Some(editor);
    }
    env_value("EDITOR")
}

async fn resolve_merge_tool(cwd: &Path, override_tool: Option<&str>) -> Option<String> {
    if let Some(tool) = override_tool.map(str::trim).filter(|tool| !tool.is_empty()) {
        return Some(tool.to_string());
    }
    if let Some(tool) = git_config_get(cwd, "merge.tool").await {
        return Some(tool);
    }
    if let Some(tool) = git_config_get(cwd, "merge.guitool").await {
        return Some(tool);
    }
    None
}

async fn resolve_diff_tool(cwd: &Path, override_tool: Option<&str>) -> Option<String> {
    if let Some(tool) = override_tool.map(str::trim).filter(|tool| !tool.is_empty()) {
        return Some(tool.to_string());
    }
    for key in ["diff.tool", "diff.guitool", "merge.tool", "merge.guitool"] {
        if let Some(tool) = git_config_get(cwd, key).await {
            return Some(tool);
        }
    }
    None
}

fn editor_command(editor: &str, file: &Path) -> tokio::process::Command {
    #[cfg(not(target_os = "windows"))]
    {
        let mut command = tokio::process::Command::new("sh");
        command
            .arg("-c")
            .arg(format!("{editor} \"$@\""))
            .arg("sh")
            .arg(file);
        command
    }
    #[cfg(target_os = "windows")]
    {
        let mut command = tokio::process::Command::new("cmd");
        command
            .arg("/C")
            .arg(format!("{editor} \"{}\"", file.display()));
        command
    }
}

fn default_editor_command(file: &Path) -> tokio::process::Command {
    #[cfg(target_os = "macos")]
    {
        let mut command = tokio::process::Command::new("open");
        command.arg("-t").arg(file);
        command
    }
    #[cfg(target_os = "windows")]
    {
        let mut command = tokio::process::Command::new("notepad");
        command.arg(file);
        command
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let mut command = tokio::process::Command::new("xdg-open");
        command.arg(file);
        command
    }
}

async fn spawn_detached(mut command: tokio::process::Command, what: &str) -> Result<(), String> {
    let mut child = command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| format!("Could not open {what}: {error}"))?;
    tokio::spawn(async move {
        let _ = child.wait().await;
    });
    Ok(())
}

fn validate_external_url(url: &str) -> Result<&str, String> {
    let trimmed = url.trim();
    let lower = trimmed.to_ascii_lowercase();
    let allowed = lower.starts_with("https://")
        || lower.starts_with("http://")
        || lower.starts_with("mailto:");
    if trimmed.is_empty() || trimmed.chars().any(char::is_control) || !allowed {
        return Err("Unsupported link.".to_string());
    }
    Ok(trimmed)
}

/// Open an external http(s)/mailto link in the system browser/mail client.
#[tauri::command]
pub async fn open_external_url(url: String) -> Result<(), String> {
    let target = validate_external_url(&url)?.to_string();
    tokio::task::spawn_blocking(move || open::that_detached(target))
        .await
        .map_err(|_| "Could not open link.".to_string())?
        .map_err(|error| format!("Could not open link: {error}"))
}

/// Open a local file or directory with the system default application.
#[tauri::command]
pub async fn open_local_path(path: String) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() || trimmed.contains('\0') {
        return Err("Could not open path.".to_string());
    }
    let target = match tokio::fs::canonicalize(trimmed)
        .await
        .map(crate::git::normalize_canonical)
    {
        Ok(target) => target,
        Err(_) => return Err("Could not open path.".to_string()),
    };
    tokio::task::spawn_blocking(move || open::that_detached(target))
        .await
        .map_err(|_| "Could not open path.".to_string())?
        .map_err(|error| format!("Could not open path: {error}"))
}

#[tauri::command]
pub async fn git_open_in_editor(repo_root: String, path: String) -> Result<(), String> {
    let (root, full, _) = resolve_target(&repo_root, &path).map_err(|error| error.message)?;
    let command = match resolve_editor(&root).await {
        Some(editor) => editor_command(&editor, &full),
        None => default_editor_command(&full),
    };
    spawn_detached(command, "editor").await
}

#[tauri::command]
pub async fn git_open_merge_tool(
    repo_root: String,
    path: String,
    tool: Option<String>,
) -> Result<bool, String> {
    let (root, _, safe) = resolve_target(&repo_root, &path).map_err(|error| error.message)?;
    let Some(tool) = resolve_merge_tool(&root, tool.as_deref()).await else {
        return Ok(false);
    };
    let mut command = tokio::process::Command::new("git");
    command
        .current_dir(&root)
        .arg("mergetool")
        .arg("--no-prompt")
        .arg(format!("--tool={tool}"))
        .arg("--")
        .arg(&safe);
    let mut child = command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| format!("Could not open merge tool: {error}"))?;
    // A missing/broken tool makes `git mergetool` exit almost immediately;
    // catch that instead of reporting success and leaving the user with nothing.
    for _ in 0..2 {
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        match child.try_wait() {
            Ok(Some(status)) => return Ok(status.success()),
            Ok(None) => {}
            Err(_) => return Ok(false),
        }
    }
    tokio::spawn(async move {
        let _ = child.wait().await;
    });
    Ok(true)
}

#[tauri::command]
pub async fn git_open_diff_tool(
    repo_root: String,
    path: String,
    staged: bool,
    tool: Option<String>,
) -> Result<(), String> {
    let (root, _, safe) = resolve_target(&repo_root, &path).map_err(|error| error.message)?;
    let Some(tool) = resolve_diff_tool(&root, tool.as_deref()).await else {
        return Err(
            "No external diff tool configured. Set git config diff.tool to enable this action."
                .to_string(),
        );
    };
    let mut command = tokio::process::Command::new("git");
    command
        .current_dir(&root)
        .arg("difftool")
        .arg("--no-prompt")
        .arg(format!("--tool={tool}"));
    if staged {
        command.arg("--staged");
    }
    command.arg("--").arg(&safe);
    let mut child = command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| format!("Could not open diff tool: {error}"))?;
    for _ in 0..2 {
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        match child.try_wait() {
            Ok(Some(status)) if status.success() => return Ok(()),
            Ok(Some(_)) => return Err(format!("Could not open diff tool: {tool}")),
            Ok(None) => {}
            Err(_) => return Err("Could not open diff tool".to_string()),
        }
    }
    tokio::spawn(async move {
        let _ = child.wait().await;
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::validate_external_url;

    #[test]
    fn external_urls_are_limited_to_web_and_mail() {
        assert!(validate_external_url("https://example.com/a").is_ok());
        assert!(validate_external_url("http://example.com").is_ok());
        assert!(validate_external_url("mailto:dev@example.com").is_ok());
        assert!(validate_external_url("file:///etc/passwd").is_err());
        assert!(validate_external_url("javascript:alert(1)").is_err());
        assert!(validate_external_url("https://example.com/\nnext").is_err());
    }
}
