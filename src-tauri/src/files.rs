use serde::Serialize;
use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};
use tempfile::NamedTempFile;
use uuid::Uuid;

const LIMIT: usize = 2 * 1024 * 1024;
const CONFLICT: &str = "A file changed outside Mininote. Refresh the folder to keep both versions.";
const INVALID: &str = "This path is outside the vault or uses an unsupported filename.";
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

#[derive(Serialize)]
pub struct Directory {
    id: String,
    name: String,
    path: String,
}
#[derive(Serialize)]
pub struct Record {
    path: String,
    text: String,
    modified: u64,
}
#[derive(Serialize, Default)]
pub struct Scan {
    files: Vec<Record>,
    images: Vec<String>,
    skipped: u32,
}

pub fn remember(registry: &Path, path: &Path) -> Result<Directory, String> {
    let path = path.canonicalize().map_err(err)?;
    if !path.is_dir() || path.parent().is_none() {
        return Err("Select a folder rather than a drive.".into());
    }
    let location = path.to_str().ok_or(INVALID)?;
    fs::create_dir_all(registry).map_err(err)?;
    let previous = fs::read_dir(registry).map_err(err)?.flatten().find(|f| {
        Uuid::parse_str(&f.file_name().to_string_lossy()).is_ok()
            && fs::read_to_string(f.path()).as_deref().ok() == Some(location)
    });
    let id = match previous {
        Some(entry) => entry.file_name().to_string_lossy().to_string(),
        None => {
            let id = Uuid::new_v4().to_string();
            fs::write(registry.join(&id), location).map_err(err)?;
            id
        }
    };
    Ok(Directory {
        id,
        name: path
            .file_name()
            .ok_or(INVALID)?
            .to_string_lossy()
            .to_string(),
        path: location.trim_start_matches(r"\\?\").to_string(),
    })
}

pub fn resolve(registry: &Path, id: &str) -> Result<PathBuf, String> {
    let key = Uuid::parse_str(id).map_err(|_| INVALID)?.to_string();
    let path = PathBuf::from(fs::read_to_string(registry.join(key)).map_err(err)?);
    if !path.is_dir() || path.canonicalize().map_err(err)? != path {
        return Err("The vault moved or is disconnected. Choose its folder again.".into());
    }
    Ok(path)
}

fn valid(part: &str) -> bool {
    let base = part.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = matches!(base.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (base.len() == 4
            && (base.starts_with("COM") || base.starts_with("LPT"))
            && base.as_bytes()[3].is_ascii_digit());
    !reserved
        && !part.is_empty()
        && part.encode_utf16().count() <= 160
        && part.trim() == part
        && !part.starts_with('.')
        && !part.ends_with('.')
        && !part.contains(['\\', '/', ':', '<', '>', '"', '?', '*', '|'])
        && !part.chars().any(|c| c.is_control())
}

fn link(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return true;
        }
    }
    meta.file_type().is_symlink()
}
fn directory(root: &Path, parts: &[&str], create: bool) -> Result<PathBuf, String> {
    let mut path = root.to_path_buf();
    for part in parts {
        path.push(part);
        if create && !path.try_exists().map_err(err)? {
            fs::create_dir(&path).map_err(err)?;
        }
        let meta = fs::symlink_metadata(&path).map_err(err)?;
        if link(&meta) || !meta.is_dir() {
            return Err(INVALID.into());
        }
    }
    if !path.canonicalize().map_err(err)?.starts_with(root) {
        return Err(INVALID.into());
    }
    Ok(path)
}
fn target(root: &Path, relative: &str, folder: bool, create: bool) -> Result<PathBuf, String> {
    let mut parts: Vec<_> = relative.split('/').collect();
    if parts.len() > 24 || relative.encode_utf16().count() > 720 || !parts.iter().all(|p| valid(p))
    {
        return Err(INVALID.into());
    }
    if folder {
        return directory(root, &parts, create);
    }
    let name = parts.pop().ok_or(INVALID)?;
    if !(name.to_lowercase().ends_with(".md") || name.to_lowercase().ends_with(".tex")) {
        return Err(INVALID.into());
    }
    let path = directory(root, &parts, create)?.join(name);
    match fs::symlink_metadata(&path) {
        Ok(meta) if link(&meta) || !meta.is_file() => Err(INVALID.into()),
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(err(e)),
        _ => Ok(path),
    }
}
fn picture(name: &str) -> bool {
    matches!(
        name.rsplit_once('.')
            .map(|(_, ext)| ext.to_ascii_lowercase())
            .as_deref(),
        Some("png" | "webp" | "jpeg" | "jpg" | "gif" | "avif")
    )
}
pub fn image(root: &Path, relative: &str) -> Result<Vec<u8>, String> {
    let mut parts: Vec<_> = relative.split('/').collect();
    if parts.len() > 24 || relative.encode_utf16().count() > 720 || !parts.iter().all(|n| valid(n))
    {
        return Err(INVALID.into());
    }
    let name = parts.pop().ok_or(INVALID)?;
    if !picture(name) {
        return Err(INVALID.into());
    }
    let path = directory(root, &parts, false)?.join(name);
    let meta = fs::symlink_metadata(&path).map_err(err)?;
    if !meta.is_file()
        || link(&meta)
        || meta.len() > 12 * 1024 * 1024
        || !path.canonicalize().map_err(err)?.starts_with(root)
    {
        return Err(INVALID.into());
    }
    fs::read(path).map_err(err)
}
// Only allow portable WebP attachments. Callers cannot select a destination,
// and an existing file is never overwritten, even if it has the same name.
pub fn store_image(root: &Path, bytes: &[u8]) -> Result<String, String> {
    use sha2::{Digest, Sha256};
    if bytes.len() < 20
        || bytes.len() > LIMIT
        || !bytes.starts_with(b"RIFF")
        || bytes[8..12] != *b"WEBP"
        || u32::from_le_bytes(bytes[4..8].try_into().unwrap()) as usize != bytes.len() - 8
        || !matches!(&bytes[12..16], b"VP8 " | b"VP8L" | b"VP8X")
    {
        return Err("Choose a WebP image smaller than 2 MB.".into());
    }
    use std::fmt::Write as _;
    let mut file = String::from("mn-");
    for byte in Sha256::digest(bytes) {
        write!(&mut file, "{byte:02x}").map_err(err)?;
    }
    file.push_str(".webp");
    let relative = format!("Attachments/{file}");
    let target = directory(root, &["Attachments"], true)?.join(&file);
    if target.try_exists().map_err(err)? {
        if image(root, &relative)? == bytes {
            return Ok(relative);
        }
        return Err(CONFLICT.into());
    }
    stage(&target, bytes)?
        .persist_noclobber(&target)
        .map_err(err)?;
    Ok(relative)
}
pub fn mkdir(root: &Path, path: &str) -> Result<(), String> {
    target(root, path, true, true).map(drop)
}
fn read(path: &Path) -> Result<Option<String>, String> {
    match fs::symlink_metadata(path) {
        Ok(meta) => {
            if !meta.is_file() || link(&meta) || meta.len() > LIMIT as u64 {
                return Err(INVALID.into());
            }
            let text = fs::read_to_string(path).map_err(err)?;
            if text.contains('\0') {
                return Err("Cannot read binary data as Markdown.".into());
            }
            Ok(Some(text))
        }
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(err(e)),
    }
}
fn stage(path: &Path, bytes: &[u8]) -> Result<NamedTempFile, String> {
    let mut tmp = NamedTempFile::new_in(path.parent().ok_or(INVALID)?).map_err(err)?;
    tmp.write_all(bytes).map_err(err)?;
    tmp.as_file().sync_all().map_err(err)?;
    Ok(tmp)
}
pub fn export(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let extension = path
        .extension()
        .unwrap_or_default()
        .to_string_lossy()
        .to_lowercase();
    if !matches!(extension.as_str(), "zip" | "md" | "tex" | "pdf") {
        return Err("Choose a .zip, .md, .tex or .pdf file.".into());
    }
    stage(path, bytes)?.persist(path).map_err(err)?;
    Ok(())
}
pub fn write(root: &Path, name: &str, text: &str, expected: Option<&str>) -> Result<(), String> {
    if text.len() > LIMIT || text.contains('\0') {
        return Err("Unsupported note contents or size.".into());
    }
    let path = target(root, name, false, true)?;
    let content = read(&path)?;
    if content.as_deref() == Some(text) {
        return Ok(());
    }
    if content.as_deref() != expected {
        return Err(CONFLICT.into());
    }
    let tmp = stage(&path, text.as_bytes())?;
    if expected.is_some() {
        tmp.as_file()
            .set_permissions(fs::metadata(&path).map_err(err)?.permissions())
            .map_err(err)?;
        if read(&path)?.as_deref() != expected {
            return Err(CONFLICT.into());
        }
        tmp.persist(&path).map_err(err)?;
    } else {
        tmp.persist_noclobber(&path).map_err(err)?;
    }
    Ok(())
}
pub fn trash(root: &Path, name: &str, expected: &str) -> Result<(), String> {
    let path = target(root, name, false, false)?;
    let Some(content) = read(&path)? else {
        return Ok(());
    };
    if content != expected {
        return Err(CONFLICT.into());
    }
    let id = Uuid::new_v4().to_string();
    let folder = directory(root, &[".mininote", "trash", &id], true)?;
    let to = folder.join(path.file_name().ok_or(INVALID)?);
    fs::rename(&path, to).map_err(err)
}

pub fn scan(root: &Path) -> Result<Scan, String> {
    let mut scan = Scan::default();
    let mut dirs = vec![(root.to_owned(), String::new())];
    let (mut bytes, mut entries) = (0, 0);
    while let Some((path, prefix)) = dirs.pop() {
        for entry in fs::read_dir(path).map_err(err)? {
            let entry = entry.map_err(err)?;
            let Ok(name) = entry.file_name().into_string() else {
                scan.skipped += 1;
                continue;
            };
            if name.starts_with('.') || name == "node_modules" {
                continue;
            }
            entries += 1;
            if entries > 30000 {
                return Err("Choose a smaller folder.".into());
            }
            let relative = format!("{prefix}{name}");
            let meta = fs::symlink_metadata(entry.path()).map_err(err)?;
            if !valid(&name)
                || link(&meta)
                || relative.encode_utf16().count() > 720
                || relative.split('/').count() > 24
            {
                scan.skipped += 1;
                continue;
            }
            if meta.is_dir() {
                dirs.push((entry.path(), relative + "/"));
                continue;
            }
            if meta.is_file() && picture(&name) {
                scan.images.push(relative);
                continue;
            }
            if !meta.is_file()
                || !(name.to_lowercase().ends_with(".md") || name.to_lowercase().ends_with(".tex"))
            {
                continue;
            }
            if meta.len() > LIMIT as u64 {
                scan.skipped += 1;
                continue;
            }
            bytes += meta.len();
            if scan.files.len() >= 4000 || bytes > 64 * 1024 * 1024 {
                return Err(
                    "Choose a smaller folder, up to 4,000 notes and 64 MB of Markdown.".into(),
                );
            }
            let Ok(Some(text)) = read(&entry.path()) else {
                scan.skipped += 1;
                continue;
            };
            let modified = meta
                .modified()
                .ok()
                .and_then(|d| d.duration_since(UNIX_EPOCH).ok())
                .map_or(0, |t| t.as_millis() as u64);
            scan.files.push(Record {
                path: relative,
                text,
                modified,
            });
        }
    }
    scan.files.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(scan)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_vault_images_are_readable() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().canonicalize().unwrap();
        fs::write(root.join("photo.png"), [1, 2, 3]).unwrap();
        assert_eq!(image(&root, "photo.png").unwrap(), [1, 2, 3]);
        assert_eq!(scan(&root).unwrap().images, vec!["photo.png"]);
        for bad in [
            "../photo.png",
            "dir/../photo.png",
            "private.md",
            "../private.key",
            "//host/file.png",
        ] {
            assert!(image(&root, bad).is_err());
        }
        write(&root, "Equation.tex", r"\begin{document}", None).unwrap();
        assert_eq!(scan(&root).unwrap().files[0].path, "Equation.tex");
    }
    #[test]
    fn managed_images_are_idempotent_and_never_clobber_files() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().canonicalize().unwrap();
        let bytes = b"RIFF\x0c\0\0\0WEBPVP8 \0\0\0\0";
        assert!(store_image(&root, b"not an image").is_err());
        let path = store_image(&root, bytes).unwrap();
        assert!(path.starts_with("Attachments/mn-"));
        assert_eq!(path, store_image(&root, bytes).unwrap());
        assert_eq!(image(&root, &path).unwrap(), bytes);
        fs::write(root.join(&path), b"different").unwrap();
        assert!(store_image(&root, bytes).is_err());
        assert_eq!(image(&root, &path).unwrap(), b"different");
    }
    #[test]
    fn local_round_trip() {
        let temp = tempfile::tempdir().unwrap();
        let root = &temp.path().canonicalize().unwrap();
        let file = "Travel/花.md";
        write(root, file, "hello", None).unwrap();
        write(root, file, "hello\n\n- [x] done", Some("hello")).unwrap();
        assert!(write(root, file, "oops", Some("obsolete")).is_err());
        assert!(trash(root, file, "obsolete").is_err());
        assert_eq!(scan(root).unwrap().files[0].text, "hello\n\n- [x] done");
        trash(root, file, "hello\n\n- [x] done").unwrap();
        assert!(scan(root).unwrap().files.is_empty());
        assert_eq!(
            fs::read_dir(root.join(".mininote/trash")).unwrap().count(),
            1
        );
    }
    #[test]
    fn restrict_targets() {
        let temp = tempfile::tempdir().unwrap();
        let root = &temp.path().canonicalize().unwrap();
        for path in [
            "../bad.md",
            "/absolute.md",
            "C:/Users/Hacked.md",
            "a\\b.md",
            "secret.txt",
            ".git/config.md",
            "NUL.md",
            "a//b.md",
            "foo.md:bar.md",
        ] {
            assert!(write(root, path, "", None).is_err(), "accepted {path}");
        }
        let reg = root.join("registry");
        let v = remember(&reg, root).unwrap();
        assert_eq!(v.id, remember(&reg, root).unwrap().id);
        assert!(resolve(&reg, "../../outside").is_err());
        assert_eq!(resolve(&reg, &v.id).unwrap(), *root);
    }
    #[cfg(unix)]
    #[test]
    fn reject_links() {
        let tmp = tempfile::tempdir().unwrap();
        let root = &tmp.path().canonicalize().unwrap();
        std::os::unix::fs::symlink("/tmp", root.join("outside")).unwrap();
        assert!(write(root, "outside/secret.md", "a", None).is_err());
    }
}
