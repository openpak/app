// The release launcher keeps the original bundle immutable and runs one native
// Flutter client at a time. No GitHub token, package manager or elevation.
package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

// Set by the release build from the matching pubspec version.
var bundled string

type state struct {
	Active, Previous, Pending, Rejected string
	Disabled, Failed                    bool
	LastCheck                           string
}
type updater struct {
	sync.Mutex
	state
	dir, base, key    string
	checking, restart bool
	ready             chan struct{}
}

func (u *updater) save() error {
	buf, e := json.Marshal(u.state)
	if e != nil {
		return e
	}
	tmp, e := os.CreateTemp(u.dir, ".state-")
	if e != nil {
		return e
	}
	defer os.Remove(tmp.Name())
	_, e = tmp.Write(buf)
	ce := tmp.Close()
	if e != nil {
		return e
	}
	if ce != nil {
		return ce
	}
	return os.Rename(tmp.Name(), filepath.Join(u.dir, "state.json"))
}
func (u *updater) path(tag string) string {
	if tag == bundled {
		return u.base
	}
	return filepath.Join(u.dir, tag)
}
func (u *updater) load() {
	buf, e := os.ReadFile(filepath.Join(u.dir, "state.json"))
	var s state
	if e == nil && json.Unmarshal(buf, &s) == nil {
		u.state = s
	}
	if number(u.Active) <= number(bundled) || !validClient(u.path(u.Active)) {
		u.Active = bundled
	}
	if number(u.Pending) <= number(u.Active) || !validClient(u.path(u.Pending)) {
		u.Pending = ""
	}
	if number(u.Previous) <= number(bundled) || !validClient(u.path(u.Previous)) {
		u.Previous = bundled
	}
}
func (u *updater) poll(manual bool) {
	u.Lock()
	if u.checking || u.Pending != "" || (!manual && u.Disabled) {
		u.Unlock()
		return
	}
	u.checking = true
	floor := max(number(u.Active), number(u.Rejected))
	u.Unlock()
	go func() {
		tag, e := check(u.dir, floor, github)
		u.Lock()
		defer u.Unlock()
		u.checking = false
		u.LastCheck = time.Now().Format("2006-01-02 15:04")
		u.Failed = e != nil
		if e == nil && tag != "" {
			u.Pending = tag
		}
		if u.save() != nil {
			u.Failed = true
		}
	}()
}
func (u *updater) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	u.Lock()
	key := u.key
	u.Unlock()
	if r.Method != "POST" || key == "" || r.Header.Get("Authorization") != "Bearer "+key || r.Header.Get("Origin") != "" {
		http.NotFound(w, r)
		return
	}
	if r.URL.Path == "/check" {
		u.poll(true)
	}
	u.Lock()
	defer u.Unlock()
	switch r.URL.Path {
	case "/ready":
		select {
		case <-u.ready:
		default:
			close(u.ready)
		}
	case "/enable", "/disable":
		u.Disabled = r.URL.Path == "/disable"
		if u.save() != nil {
			http.Error(w, "save failed", 500)
			return
		}
	case "/restart":
		if u.Pending == "" || u.checking {
			http.Error(w, "no update", 409)
			return
		}
		u.restart = true
	case "/check", "/status":
	default:
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"active": number(u.Active), "pending": number(u.Pending), "automatic": !u.Disabled, "checking": u.checking, "failed": u.Failed, "lastCheck": u.LastCheck})
}

func (u *updater) start(tag string) (*exec.Cmd, *http.Server, error) {
	root := u.path(tag)
	cmd := exec.Command(filepath.Join(root, clientPath()))
	cmd.Dir = filepath.Dir(cmd.Path)
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	listener, e := net.Listen("tcp4", "127.0.0.1:0")
	if e != nil {
		return nil, nil, e
	}
	var secret [32]byte
	if _, e = rand.Read(secret[:]); e != nil {
		listener.Close()
		return nil, nil, e
	}
	u.Lock()
	u.key = hex.EncodeToString(secret[:])
	u.ready = make(chan struct{})
	u.restart = false
	cmd.Env = append(os.Environ(), "OPENPAK_UPDATE_PORT="+fmt.Sprint(listener.Addr().(*net.TCPAddr).Port), "OPENPAK_UPDATE_TOKEN="+u.key)
	u.Unlock()
	srv := &http.Server{Handler: u, ReadHeaderTimeout: 4 * time.Second, IdleTimeout: 10 * time.Second, MaxHeaderBytes: 4096}
	go srv.Serve(listener)
	if e = cmd.Start(); e != nil {
		srv.Close()
		return nil, nil, e
	}
	return cmd, srv, nil
}

func (u *updater) run() error {
	for {
		u.Lock()
		target := u.Pending
		if target == "" {
			target = u.Active
		}
		trial := target != u.Active
		u.Unlock()
		cmd, srv, e := u.start(target)
		var done chan error
		if e == nil {
			done = make(chan error, 1)
			go func() { done <- cmd.Wait() }()
			select {
			case <-u.ready:
			case e = <-done:
				if e == nil && trial {
					e = errors.New("update exited before startup")
				}
				if e == nil {
					srv.Close()
					return nil
				}
			case <-time.After(60 * time.Second):
				if trial {
					cmd.Process.Kill()
					<-done
					e = errors.New("update failed to start")
				}
			}
		}
		if e != nil {
			if srv != nil {
				srv.Close()
			}
			if !trial {
				return e
			}
			u.Lock()
			u.Rejected = target
			u.Pending = ""
			u.Failed = true
			u.save()
			u.Unlock()
			continue
		}
		if trial {
			u.Lock()
			u.Previous = u.Active
			u.Active = target
			u.Pending = ""
			u.save()
			u.Unlock()
		}
		u.poll(false)
		tick := time.NewTicker(time.Hour)
		running := true
		for running {
			select {
			case <-tick.C:
				u.poll(false)
			case <-done:
				running = false
			}
		}
		tick.Stop()
		srv.Close()
		u.Lock()
		again := u.restart && u.Pending != ""
		u.Unlock()
		if !again {
			return nil
		}
	}
}
func main() {
	exe, e := os.Executable()
	if e != nil || number(bundled) == 0 {
		os.Exit(1)
	}
	base := filepath.Dir(exe)
	if runtime.GOOS == "darwin" {
		base = filepath.Clean(filepath.Join(base, "../../.."))
	}
	home, e := os.UserConfigDir()
	if e != nil {
		os.Exit(1)
	}
	dir := filepath.Join(home, "OpenPak", "Community", "releases", platform())
	if os.MkdirAll(dir, 0700) != nil {
		os.Exit(1)
	}
	lock, e := exclusive(filepath.Join(dir, "running.lock"))
	if e != nil {
		return
	}
	defer lock.Close()
	u := &updater{dir: dir, base: base}
	u.load()
	// Only remove abandoned staging directories and superseded managed versions.
	entries, _ := os.ReadDir(dir)
	for _, entry := range entries {
		tag := entry.Name()
		if !entry.IsDir() || tag == u.Active || tag == u.Previous || tag == u.Pending {
			continue
		}
		if strings.HasPrefix(tag, ".download-") || number(tag) > 0 {
			os.RemoveAll(filepath.Join(dir, tag))
		}
	}
	if e = u.run(); e != nil {
		fmt.Fprintln(os.Stderr, "Could not start OpenPak Community", e)
		os.Exit(1)
	}
}
