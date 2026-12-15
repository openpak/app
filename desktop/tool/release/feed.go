package main

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
)

const api = "https://api.github.com/repos/openpak/app/releases/latest"
const downloads = "https://github.com/openpak/app/releases/download/"
const maxAsset = 512 << 20

var invalid = errors.New("invalid Community release")
var stable = regexp.MustCompile("^v(0|[1-9][0-9]{0,3})[.](0|[1-9][0-9]{0,3})[.](0|[1-9][0-9]{0,3})$")

func number(tag string) int64 {
	m := stable.FindStringSubmatch(tag)
	if m == nil {
		return 0
	}
	var n int64
	for _, part := range m[1:] {
		v, _ := strconv.ParseInt(part, 10, 64)
		n = n*10000 + v
	}
	return n
}
func platform() string {
	if runtime.GOOS == "darwin" {
		return "macos-universal"
	}
	arch := runtime.GOARCH
	if arch == "amd64" {
		arch = "x64"
	}
	return runtime.GOOS + "-" + arch
}
func clientPath() string {
	switch runtime.GOOS {
	case "darwin":
		return "OpenPak Community.app/Contents/Helpers/OpenPak Community.app/Contents/MacOS/OpenPak Community"
	case "windows":
		return "client/openpak-community.exe"
	default:
		return "client/openpak-community"
	}
}

type asset struct {
	Name, Digest string
	Size         int64
	URL          string `json:"browser_download_url"`
}
type release struct {
	Tag               string `json:"tag_name"`
	Draft, Prerelease bool
	Assets            []asset
}

func eligible(r release, floor int64) (asset, error) {
	if r.Draft || r.Prerelease || number(r.Tag) == 0 {
		return asset{}, invalid
	}
	if number(r.Tag) <= floor {
		return asset{}, nil
	}
	name := "OpenPak-Community-" + platform() + ".zip"
	var found asset
	for _, a := range r.Assets {
		if a.Name != name {
			continue
		}
		if found.Name != "" || a.Size <= 0 || a.Size > maxAsset || a.URL != downloads+r.Tag+"/"+name || !regexp.MustCompile("^sha256:[0-9a-f]{64}$").MatchString(a.Digest) {
			return asset{}, invalid
		}
		found = a
	}
	if found.Name == "" {
		return asset{}, invalid
	}
	return found, nil
}
func redirect(req *http.Request, via []*http.Request) error {
	u := req.URL
	if len(via) > 4 || u.Scheme != "https" || u.User != nil || u.Port() != "" {
		return invalid
	}
	switch u.Hostname() {
	case "release-assets.githubusercontent.com", "objects.githubusercontent.com", "github.com":
		return nil
	}
	return invalid
}
func get(client *http.Client, raw string) (io.ReadCloser, error) {
	u, e := url.Parse(raw)
	if e != nil || u.Scheme != "https" {
		return nil, invalid
	}
	res, e := client.Get(raw)
	if e != nil {
		return nil, e
	}
	if res.StatusCode != 200 {
		res.Body.Close()
		return nil, invalid
	}
	return res.Body, nil
}
func check(dir string, floor int64, client *http.Client) (string, error) {
	body, e := get(client, api)
	if e != nil {
		return "", e
	}
	defer body.Close()
	var r release
	if e = json.NewDecoder(io.LimitReader(body, 2<<20)).Decode(&r); e != nil {
		return "", e
	}
	a, e := eligible(r, floor)
	if e != nil || a.Name == "" {
		return "", e
	}
	payload, e := get(client, a.URL)
	if e != nil {
		return "", e
	}
	defer payload.Close()
	if e = stage(dir, r.Tag, a, payload); e != nil {
		return "", e
	}
	return r.Tag, nil
}

func stage(dir, tag string, a asset, payload io.Reader) error {
	if number(tag) == 0 {
		return invalid
	}
	work, e := os.MkdirTemp(dir, ".download-")
	if e != nil {
		return e
	}
	defer os.RemoveAll(work)
	path := filepath.Join(work, "download")
	f, e := os.Create(path)
	if e != nil {
		return e
	}
	h := sha256.New()
	n, e := io.Copy(io.MultiWriter(f, h), io.LimitReader(payload, a.Size+1))
	closeErr := f.Close()
	if e != nil || closeErr != nil || n != a.Size || fmt.Sprintf("sha256:%x", h.Sum(nil)) != a.Digest {
		return invalid
	}
	zipfile, e := zip.OpenReader(path)
	if e != nil {
		return e
	}
	defer zipfile.Close()
	target := filepath.Join(work, "app")
	if e = os.Mkdir(target, 0700); e != nil {
		return e
	}
	if e = extract(&zipfile.Reader, target); e != nil {
		return e
	}
	if !validClient(target) {
		return invalid
	}
	// Keep the installed version intact until the new client acknowledges startup.
	return os.Rename(target, filepath.Join(dir, tag))
}
func validClient(dir string) bool {
	info, e := os.Lstat(filepath.Join(dir, clientPath()))
	return e == nil && info.Mode().IsRegular() && info.Size() > 0 && (runtime.GOOS == "windows" || info.Mode().Perm()&0111 != 0)
}
func extract(z *zip.Reader, dir string) error {
	if len(z.File) > 24000 {
		return invalid
	}
	root, e := os.OpenRoot(dir)
	if e != nil {
		return e
	}
	defer root.Close()
	var links []struct{ name, target string }
	var remaining int64 = 2 << 30
	for _, entry := range z.File {
		raw := strings.TrimSuffix(entry.Name, "/")
		name, e := filepath.Localize(raw)
		if e != nil || name == "." || strings.ContainsAny(raw, "\\:") || !filepath.IsLocal(name) || entry.UncompressedSize64 > uint64(remaining) {
			return invalid
		}
		remaining -= int64(entry.UncompressedSize64)
		if entry.FileInfo().IsDir() {
			if e = root.MkdirAll(name, 0755); e != nil {
				return e
			}
			continue
		}
		if e = root.MkdirAll(filepath.Dir(name), 0755); e != nil {
			return e
		}
		if entry.Mode()&os.ModeSymlink != 0 {
			if runtime.GOOS != "darwin" || entry.UncompressedSize64 > 1024 {
				return invalid
			}
			src, e := entry.Open()
			if e != nil {
				return e
			}
			data, e := io.ReadAll(src)
			src.Close()
			dest := string(data)
			if e != nil || !filepath.IsLocal(dest) {
				return invalid
			}
			links = append(links, struct{ name, target string }{name, dest})
			continue
		}
		if !entry.Mode().IsRegular() {
			return invalid
		}
		if e = copyFile(root, name, entry); e != nil {
			return e
		}
	}
	for _, l := range links {
		if e = root.Symlink(l.target, l.name); e != nil {
			return e
		}
	}
	return nil
}
func copyFile(root *os.Root, name string, file *zip.File) error {
	in, e := file.Open()
	if e != nil {
		return e
	}
	defer in.Close()
	mode := os.FileMode(0644)
	if file.Mode()&0111 != 0 {
		mode = 0755
	}
	out, e := root.OpenFile(name, os.O_CREATE|os.O_EXCL|os.O_WRONLY, mode)
	if e != nil {
		return e
	}
	n, e := io.Copy(out, io.LimitReader(in, int64(file.UncompressedSize64)+1))
	ce := out.Close()
	if e != nil || ce != nil || uint64(n) != file.UncompressedSize64 {
		return invalid
	}
	return nil
}

var github = &http.Client{Timeout: 5 * time.Minute, CheckRedirect: redirect}
