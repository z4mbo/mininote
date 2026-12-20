use std::{env, path::PathBuf, process::Stdio};
use tokio::process::Command;

fn executable(name: &str) -> Option<PathBuf> {
    let app = format!("{}{}", name, env::consts::EXE_SUFFIX);
    let mut folders = env::var_os("PATH")
        .map(|list| {
            env::split_paths(&list)
                .filter(|p| p.is_absolute())
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    #[cfg(target_os = "macos")]
    folders.extend([
        PathBuf::from("/Applications/Codex.app/Contents/Resources"),
        PathBuf::from("/opt/homebrew/bin"),
        PathBuf::from("/usr/local/bin"),
    ]);
    if let Some(home) = env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }) {
        let home = PathBuf::from(home);
        folders.push(home.join(".local/bin"));
        folders.push(home.join(".cargo/bin"));
        #[cfg(windows)]
        folders.push(home.join("AppData/Local/Programs/OpenAI/Codex/bin"));
    }
    folders
        .into_iter()
        .filter(|dir| dir.is_absolute())
        .map(|dir| dir.join(&app))
        .find(|p| p.is_file())
}

pub fn command(name: &str) -> Result<Command, String> {
    let path = executable(name)
        .ok_or_else(|| format!("Install {name} and add it to your PATH, then restart Mininote."))?;
    let mut cmd = Command::new(path);
    cmd.kill_on_drop(true)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    cmd.creation_flags(0x08000000);
    Ok(cmd)
}
