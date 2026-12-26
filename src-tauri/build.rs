fn main() {
    let lock = std::fs::File::open("build.rs").expect("open build.rs");
    lock.lock().expect("lock build.rs");
    tauri_build::build()
}
