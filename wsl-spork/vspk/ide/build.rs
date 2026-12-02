fn main() {
    #[cfg(windows)]
    {
        let mut res = winres::WindowsResource::new();
        res.set_icon("icons/appIcon.ico");
        res.set("ProductName", "Spork Studio");
        res.set("FileDescription", "Spork Studio IDE");
        res.set("LegalCopyright", "Spork");
        res.compile().expect("Error compilando recursos Windows");
    }
}
