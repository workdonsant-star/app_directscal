// CloudScal Local: janela nativa do macOS para o servidor de desenvolvimento.
// Sobe `npm run dev` no repositório (se ainda não estiver rodando), espera a
// porta responder e carrega o app num WKWebView. Ao sair, encerra apenas o
// servidor que ele mesmo iniciou.
import Cocoa
import WebKit

let appURL = URL(string: "http://localhost:3000")!
// Google bloqueia OAuth em user agents de webview; usar o do Safari mantém o login.
let safariUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    var window: NSWindow!
    var webView: WKWebView!
    var server: Process?
    var pollTimer: Timer?
    let repoPath: String = Bundle.main.object(forInfoDictionaryKey: "CloudScalRepoPath") as? String ?? ""
    let logPath = NSHomeDirectory() + "/Library/Logs/CloudScal Local.log"

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        webView = WKWebView(frame: .zero, configuration: config)
        webView.customUserAgent = safariUserAgent
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900),
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered, defer: false)
        window.title = "CloudScal"
        // Barra de título sem texto, com o conteúdo começando abaixo dela; a cor
        // da barra acompanha o canto superior esquerdo da página (sidebar).
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.setFrameAutosaveName("CloudScalLocalMain")
        let container = NSView()
        webView.translatesAutoresizingMaskIntoConstraints = false
        container.addSubview(webView)
        window.contentView = container
        let safeArea = window.contentLayoutGuide as! NSLayoutGuide
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: safeArea.topAnchor),
            webView.bottomAnchor.constraint(equalTo: container.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: container.trailingAnchor),
        ])
        window.center()
        window.makeKeyAndOrderFront(nil)

        showStatus("Iniciando o servidor local…")
        isServerUp { up in
            if up { self.webView.load(URLRequest(url: appURL)) } else { self.startServer() }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationWillTerminate(_ notification: Notification) {
        guard let server, server.isRunning else { return }
        // Encerra a árvore inteira (npm -> next -> workers), folhas primeiro.
        killTree(server.processIdentifier)
    }

    func killTree(_ pid: pid_t) {
        let pgrep = Process()
        pgrep.executableURL = URL(fileURLWithPath: "/usr/bin/pgrep")
        pgrep.arguments = ["-P", String(pid)]
        let pipe = Pipe()
        pgrep.standardOutput = pipe
        try? pgrep.run()
        pgrep.waitUntilExit()
        let out = String(data: pipe.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
        for child in out.split(separator: "\n").compactMap({ pid_t($0) }) { killTree(child) }
        kill(pid, SIGTERM)
    }

    // MARK: Servidor

    func startServer() {
        guard FileManager.default.fileExists(atPath: repoPath + "/package.json") else {
            showStatus("Repositório não encontrado em \(repoPath). Rode scripts/mac-app/build.sh novamente.")
            return
        }
        FileManager.default.createFile(atPath: logPath, contents: nil)
        let log = FileHandle(forWritingAtPath: logPath)
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/bin/zsh")
        // Shell de login para herdar PATH (node/npm) do perfil do usuário.
        p.arguments = ["-lc", "cd \"$CLOUDSCAL_REPO\" && exec npm run dev"]
        var env = ProcessInfo.processInfo.environment
        env["CLOUDSCAL_REPO"] = repoPath
        p.environment = env
        p.standardOutput = log
        p.standardError = log
        p.terminationHandler = { proc in
            DispatchQueue.main.async {
                if proc.terminationStatus != 0 && proc.terminationStatus != SIGTERM {
                    self.showStatus("O servidor parou (código \(proc.terminationStatus)). Veja o log em \(self.logPath).")
                }
            }
        }
        do {
            try p.run()
            server = p
        } catch {
            showStatus("Não foi possível iniciar o npm: \(error.localizedDescription)")
            return
        }
        var attempts = 0
        pollTimer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { timer in
            attempts += 1
            self.isServerUp { up in
                if up {
                    timer.invalidate()
                    self.webView.load(URLRequest(url: appURL))
                } else if attempts > 120 {
                    timer.invalidate()
                    self.showStatus("O servidor não respondeu em 2 minutos. Veja o log em \(self.logPath).")
                }
            }
        }
    }

    func isServerUp(_ done: @escaping (Bool) -> Void) {
        var req = URLRequest(url: appURL)
        req.timeoutInterval = 2
        req.httpMethod = "HEAD"
        URLSession.shared.dataTask(with: req) { _, resp, _ in
            DispatchQueue.main.async { done(resp != nil) }
        }.resume()
    }

    func showStatus(_ text: String) {
        let safe = text.replacingOccurrences(of: "<", with: "&lt;")
        let html = """
        <html><head><meta charset="utf-8"><style>
        :root { color-scheme: light dark; }
        body { margin:0; height:100vh; display:flex; align-items:center; justify-content:center;
               font: 14px -apple-system, system-ui; color: #6b7280; background: Canvas; }
        </style></head><body><p>\(safe)</p></body></html>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }

    // MARK: Navegação

    // Links externos (fora do localhost e do Google OAuth) abrem no navegador padrão.
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        syncTitlebarColor()
        // Tema claro/escuro pode trocar depois do carregamento (next-themes).
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { self.syncTitlebarColor() }
    }

    func syncTitlebarColor() {
        let js = """
        (() => {
          let el = document.elementFromPoint(4, 4);
          while (el) {
            const c = getComputedStyle(el).backgroundColor;
            if (c && c !== 'transparent' && !/rgba\\(.*,\\s*0\\)$/.test(c)) return c;
            el = el.parentElement;
          }
          return getComputedStyle(document.body).backgroundColor;
        })()
        """
        webView.evaluateJavaScript(js) { result, _ in
            guard let css = result as? String else { return }
            let nums = css.components(separatedBy: CharacterSet(charactersIn: "0123456789.").inverted)
                .compactMap { Double($0) }
            guard nums.count >= 3 else { return }
            self.window.backgroundColor = NSColor(srgbRed: nums[0] / 255, green: nums[1] / 255,
                                                  blue: nums[2] / 255, alpha: 1)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, let host = url.host else { return decisionHandler(.allow) }
        let staysInApp = host == "localhost" || host == "127.0.0.1"
            || host.hasSuffix("google.com") || host.hasSuffix("googleusercontent.com")
            || host.hasSuffix("supabase.co") || host.hasSuffix("slack.com")
        if !staysInApp && action.navigationType == .linkActivated {
            NSWorkspace.shared.open(url)
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }

    // target=_blank: carrega na mesma janela (ou no navegador se externo).
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            if url.host == "localhost" { webView.load(action.request) } else { NSWorkspace.shared.open(url) }
        }
        return nil
    }

    // Downloads (PDF de relatórios etc.) vão para ~/Downloads.
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = DownloadSaver.shared
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = DownloadSaver.shared
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.begin { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = NSAlert(); alert.messageText = message; alert.runModal(); completionHandler()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert(); alert.messageText = message
        alert.addButton(withTitle: "OK"); alert.addButton(withTitle: "Cancelar")
        completionHandler(alert.runModal() == .alertFirstButtonReturn)
    }

    // MARK: Menu

    @objc func reload() { webView.reload() }
    @objc func goBack() { webView.goBack() }
    @objc func goForward() { webView.goForward() }
    @objc func goHome() { webView.load(URLRequest(url: appURL)) }
    @objc func openInBrowser() { NSWorkspace.shared.open(webView.url ?? appURL) }
    @objc func openLog() { NSWorkspace.shared.open(URL(fileURLWithPath: logPath)) }

    func buildMenu() {
        let main = NSMenu()
        func item(_ menu: NSMenu, _ title: String, _ sel: Selector?, _ key: String, _ target: AnyObject? = nil) {
            let i = NSMenuItem(title: title, action: sel, keyEquivalent: key)
            i.target = target
            menu.addItem(i)
        }
        let appMenu = NSMenu()
        item(appMenu, "Ocultar CloudScal", #selector(NSApplication.hide(_:)), "h")
        appMenu.addItem(.separator())
        item(appMenu, "Sair do CloudScal", #selector(NSApplication.terminate(_:)), "q")
        let editMenu = NSMenu(title: "Editar")
        item(editMenu, "Desfazer", Selector(("undo:")), "z")
        item(editMenu, "Refazer", Selector(("redo:")), "Z")
        editMenu.addItem(.separator())
        item(editMenu, "Recortar", #selector(NSText.cut(_:)), "x")
        item(editMenu, "Copiar", #selector(NSText.copy(_:)), "c")
        item(editMenu, "Colar", #selector(NSText.paste(_:)), "v")
        item(editMenu, "Selecionar tudo", #selector(NSText.selectAll(_:)), "a")
        let viewMenu = NSMenu(title: "Visualizar")
        item(viewMenu, "Recarregar", #selector(reload), "r", self)
        item(viewMenu, "Voltar", #selector(goBack), "[", self)
        item(viewMenu, "Avançar", #selector(goForward), "]", self)
        item(viewMenu, "Início", #selector(goHome), "H", self)
        viewMenu.addItem(.separator())
        item(viewMenu, "Abrir no navegador", #selector(openInBrowser), "O", self)
        item(viewMenu, "Ver log do servidor", #selector(openLog), "L", self)
        let windowMenu = NSMenu(title: "Janela")
        item(windowMenu, "Minimizar", #selector(NSWindow.performMiniaturize(_:)), "m")
        item(windowMenu, "Fechar", #selector(NSWindow.performClose(_:)), "w")
        for (title, sub) in [("CloudScal", appMenu), ("Editar", editMenu), ("Visualizar", viewMenu), ("Janela", windowMenu)] {
            let top = NSMenuItem(title: title, action: nil, keyEquivalent: "")
            top.submenu = sub
            main.addItem(top)
        }
        NSApp.mainMenu = main
        NSApp.windowsMenu = windowMenu
    }
}

final class DownloadSaver: NSObject, WKDownloadDelegate {
    static let shared = DownloadSaver()
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let dir = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        var dest = dir.appendingPathComponent(suggestedFilename)
        var n = 1
        let base = dest.deletingPathExtension().lastPathComponent, ext = dest.pathExtension
        while FileManager.default.fileExists(atPath: dest.path) {
            dest = dir.appendingPathComponent("\(base) (\(n))" + (ext.isEmpty ? "" : ".\(ext)"))
            n += 1
        }
        completionHandler(dest)
    }
    func downloadDidFinish(_ download: WKDownload) {
        NSSound(named: "Glass")?.play()
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.activate(ignoringOtherApps: true)
app.run()
