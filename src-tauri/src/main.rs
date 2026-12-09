// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::{Path, PathBuf};
use tauri::ipc::{InvokeBody, Request, Response};

fn fnv1a_64(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let h1 = (bytes[i + 1] as char).to_digit(16);
            let h2 = (bytes[i + 2] as char).to_digit(16);
            if let (Some(a), Some(b)) = (h1, h2) {
                out.push(((a << 4) | b) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn sanitize_slug(input: &str) -> String {
    let mut out = String::new();
    for ch in input.chars() {
        if ch.is_alphanumeric() || ch == '-' || ch == '_' {
            out.push(ch);
        } else if ch.is_whitespace() && !out.ends_with('_') {
            out.push('_');
        }
        if out.chars().count() >= 36 {
            break;
        }
    }
    let trimmed = out.trim_matches(|c| c == '_' || c == '-');
    if trimmed.is_empty() {
        "comic".to_string()
    } else {
        trimmed.to_string()
    }
}

fn sanitize_ext(ext: &str) -> String {
    let clean: String = ext
        .trim()
        .trim_start_matches('.')
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect();
    match clean.as_str() {
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "avif" | "bmp" | "svg" => clean,
        _ => "png".to_string(),
    }
}

fn get_data_dir() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| format!("无法获取程序路径: {}", e))?;
    let parent = exe
        .parent()
        .ok_or_else(|| "无法获取程序所在目录".to_string())?;
    Ok(parent.join("data"))
}

fn get_covers_dir() -> Result<PathBuf, String> {
    Ok(get_data_dir()?.join("covers"))
}

fn get_library_json_path() -> Result<PathBuf, String> {
    Ok(get_data_dir()?.join("library.json"))
}

fn cover_hash_suffix(comic_id: &str) -> String {
    format!("_{:016x}", fnv1a_64(comic_id.as_bytes()))
}

fn find_cover_file(dir: &Path, comic_id: &str) -> Option<PathBuf> {
    let suffix = cover_hash_suffix(comic_id);
    let entries = fs::read_dir(dir).ok()?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                if stem.ends_with(&suffix) {
                    return Some(path);
                }
            }
        }
    }
    None
}

fn remove_existing_covers(dir: &Path, comic_id: &str) {
    let suffix = cover_hash_suffix(comic_id);
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    if stem.ends_with(&suffix) {
                        let _ = fs::remove_file(path);
                    }
                }
            }
        }
    }
}

fn read_header_utf8(request: &Request<'_>, name: &str) -> String {
    request
        .headers()
        .get(name)
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .unwrap_or_default()
}

#[tauri::command]
fn get_portable_data_dir() -> Result<String, String> {
    let data_dir = get_data_dir()?;
    let covers_dir = get_covers_dir()?;
    fs::create_dir_all(&data_dir).map_err(|e| format!("无法创建 data 目录: {}", e))?;
    fs::create_dir_all(&covers_dir).map_err(|e| format!("无法创建 covers 目录: {}", e))?;
    Ok(data_dir.to_string_lossy().to_string())
}

#[tauri::command]
fn load_portable_library_json() -> Result<String, String> {
    let path = get_library_json_path()?;
    if !path.exists() {
        return Ok(String::new());
    }
    fs::read_to_string(&path).map_err(|e| format!("读取 data/library.json 失败: {}", e))
}

#[tauri::command]
fn save_portable_library_json(json_text: String) -> Result<String, String> {
    let data_dir = get_data_dir()?;
    let covers_dir = get_covers_dir()?;
    fs::create_dir_all(&data_dir).map_err(|e| format!("无法创建 data 目录: {}", e))?;
    fs::create_dir_all(&covers_dir).map_err(|e| format!("无法创建 covers 目录: {}", e))?;
    let path = get_library_json_path()?;
    fs::write(&path, json_text.as_bytes())
        .map_err(|e| format!("写入 data/library.json 失败: {}", e))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
fn save_portable_cover(request: Request<'_>) -> Result<String, String> {
    let comic_id = read_header_utf8(&request, "x-comic-id");
    let title = read_header_utf8(&request, "x-comic-title");
    let ext = sanitize_ext(&read_header_utf8(&request, "x-cover-ext"));

    let bytes = match request.body() {
        InvokeBody::Raw(raw) => raw.as_slice(),
        InvokeBody::Json(_) => return Err("需要二进制图片数据".to_string()),
    };

    if comic_id.is_empty() || bytes.is_empty() {
        return Err("无效的封面参数".to_string());
    }

    let dir = get_covers_dir()?;
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建 covers 目录: {}", e))?;
    remove_existing_covers(&dir, &comic_id);

    let base = if title.trim().is_empty() {
        &comic_id
    } else {
        &title
    };
    let file_name = format!(
        "{}{}.{}",
        sanitize_slug(base),
        cover_hash_suffix(&comic_id),
        ext
    );
    let target = dir.join(&file_name);
    fs::write(&target, bytes).map_err(|e| format!("写入封面文件失败: {}", e))?;
    Ok(format!("covers/{}", file_name))
}

#[tauri::command]
fn load_portable_cover(comic_id: String) -> Result<Response, String> {
    if comic_id.is_empty() {
        return Ok(Response::new(Vec::new()));
    }
    let dir = get_covers_dir()?;
    if !dir.exists() {
        return Ok(Response::new(Vec::new()));
    }
    if let Some(path) = find_cover_file(&dir, &comic_id) {
        let data = fs::read(&path).map_err(|e| format!("读取封面文件失败: {}", e))?;
        return Ok(Response::new(data));
    }
    Ok(Response::new(Vec::new()))
}

#[tauri::command]
fn delete_portable_cover(comic_id: String) -> Result<(), String> {
    if comic_id.is_empty() {
        return Ok(());
    }
    let dir = get_covers_dir()?;
    if dir.exists() {
        remove_existing_covers(&dir, &comic_id);
    }
    Ok(())
}

#[tauri::command]
fn clear_portable_covers() -> Result<(), String> {
    let dir = get_covers_dir()?;
    if dir.exists() {
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_file() {
                    let _ = fs::remove_file(path);
                }
            }
        }
    }
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_portable_data_dir,
            load_portable_library_json,
            save_portable_library_json,
            save_portable_cover,
            load_portable_cover,
            delete_portable_cover,
            clear_portable_covers
        ])
        .run(tauri::generate_context!())
        .expect("error while running ScrollToon");
}
