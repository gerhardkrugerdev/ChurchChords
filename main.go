// Church Chords: run as a desktop window (default) or as a web app (-web).
package main

import (
	"embed"
	"flag"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"time"
)

//go:embed web
var files embed.FS

// The only place songs may be fetched from, so this cannot be used to reach anything else.
func allowed(u *url.URL) bool {
	return u.Scheme == "https" && u.Host == "tabs.ultimate-guitar.com"
}

var client = &http.Client{
	Timeout: 20 * time.Second,
	CheckRedirect: func(r *http.Request, via []*http.Request) error {
		if !allowed(r.URL) || len(via) > 3 {
			return http.ErrUseLastResponse
		}
		return nil
	},
}

// fetchSong gets a song page for the app, because a web page may not read another site.
func fetchSong(w http.ResponseWriter, r *http.Request) {
	u, err := url.Parse(r.URL.Query().Get("url"))
	if err != nil || !allowed(u) {
		http.Error(w, "not a song link", http.StatusBadRequest)
		return
	}
	req, err := http.NewRequest("GET", u.String(), nil)
	if err != nil {
		http.Error(w, "not a song link", http.StatusBadRequest)
		return
	}
	req.Header.Set("User-Agent", "ChurchChords/1.0")
	reply, err := client.Do(req)
	if err != nil || reply.StatusCode != http.StatusOK {
		if err == nil {
			reply.Body.Close()
		}
		http.Error(w, "could not get the song", http.StatusBadGateway)
		return
	}
	defer reply.Body.Close()
	// plain text, so another site's page is never run as part of this app
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	io.Copy(w, io.LimitReader(reply.Body, 3_000_000))
}

// browser finds Edge or Chrome, which can show a page as an app window.
func browser() string {
	var list []string
	switch runtime.GOOS {
	case "windows":
		for _, root := range []string{os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramFiles"), os.Getenv("LocalAppData")} {
			list = append(list,
				filepath.Join(root, `Microsoft\Edge\Application\msedge.exe`),
				filepath.Join(root, `Google\Chrome\Application\chrome.exe`))
		}
	case "darwin":
		list = []string{"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"}
	default:
		list = []string{"google-chrome", "chromium", "chromium-browser", "microsoft-edge"}
	}
	for _, p := range list {
		if found, err := exec.LookPath(p); err == nil {
			return found
		}
	}
	return ""
}

func main() {
	web := flag.Bool("web", false, "run as a web app only")
	addr := flag.String("addr", "127.0.0.1:8765", "address to serve on (use :8765 for other devices on your network)")
	flag.Parse()

	site, err := fs.Sub(files, "web")
	if err != nil {
		log.Fatal(err)
	}
	ln, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatalf("cannot start (is Church Chords already running?): %v", err)
	}
	_, port, _ := net.SplitHostPort(ln.Addr().String())
	url := "http://127.0.0.1:" + port
	handler := http.NewServeMux()
	handler.Handle("/", http.FileServer(http.FS(site)))
	handler.HandleFunc("/fetch", fetchSong)
	log.Println("Church Chords is at", url)

	exe := browser()
	if *web || exe == "" {
		log.Println("Open that address in your browser. Press Ctrl+C to stop.")
		log.Fatal(http.Serve(ln, handler))
	}

	go func() { log.Fatal(http.Serve(ln, handler)) }()
	dir, err := os.UserConfigDir()
	if err != nil {
		log.Fatal(err)
	}
	cmd := exec.Command(exe, "--app="+url, "--no-first-run",
		"--user-data-dir="+filepath.Join(dir, "ChurchChords"))
	if err := cmd.Run(); err != nil { // returns when the window is closed
		log.Fatal(err)
	}
}
