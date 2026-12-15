package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func archive(t *testing.T, name string, content []byte) []byte {
	t.Helper()
	var buf bytes.Buffer
	writer := zip.NewWriter(&buf)
	h := &zip.FileHeader{Name: name}
	h.SetMode(0755)
	f, e := writer.CreateHeader(h)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = f.Write(content); e != nil {
		t.Fatal(e)
	}
	if e = writer.Close(); e != nil {
		t.Fatal(e)
	}
	return buf.Bytes()
}
func fixture(data []byte) release {
	name := "OpenPak-Community-" + platform() + ".zip"
	return release{Tag: "v1.10.0", Assets: []asset{{Name: name, URL: downloads + "v1.10.0/" + name, Size: int64(len(data)), Digest: fmt.Sprintf("sha256:%x", sha256.Sum256(data))}}}
}
func TestSelection(t *testing.T) {
	for _, bad := range []string{"1.0.1", "v1.0.1-rc.2", "../v1.0.1", "v1.01.0", "v-1.0.1"} {
		if number(bad) != 0 {
			t.Fatal(bad)
		}
	}
	r := fixture([]byte("test"))
	if a, e := eligible(r, number("v1.9.9")); e != nil || a.Name == "" {
		t.Fatal(a, e)
	}
	for _, v := range []string{"v1.10.0", "v2.0.0"} {
		if a, e := eligible(r, number(v)); e != nil || a.Name != "" {
			t.Fatal(a, e)
		}
	}
	for _, change := range []func(*release){
		func(r *release) { r.Prerelease = true }, func(r *release) { r.Draft = true },
		func(r *release) { r.Assets[0].Name = "other.zip" },
		func(r *release) { r.Assets[0].URL = "https://example.com/other.zip" },
		func(r *release) { r.Assets[0].Digest = "" },
		func(r *release) { r.Assets = append(r.Assets, r.Assets[0]) },
	} {
		r := fixture([]byte("test"))
		change(&r)
		if _, e := eligible(r, 1); e == nil {
			t.Fatal("accepted invalid release")
		}
	}
}
func TestRejectedDownloads(t *testing.T) {
	root := t.TempDir()
	for _, name := range []string{"../outside", "/absolute", "client/../../escape", "client\\x", "client/missing", clientPath()} {
		data := archive(t, name, []byte("test"))
		r := fixture(data)
		if name == clientPath() {
			data[3] ^= 1
		}
		if stage(root, r.Tag, r.Assets[0], bytes.NewReader(data)) == nil {
			t.Fatal(name)
		}
		if list, _ := os.ReadDir(root); len(list) != 0 {
			t.Fatalf("left files %v", list)
		}
	}
}
func TestControl(t *testing.T) {
	u := &updater{dir: t.TempDir(), key: "test"}
	for _, permission := range []bool{false, true} {
		req := httptest.NewRequest("POST", "/disable", nil)
		if permission {
			req.Header.Set("Authorization", "Bearer test")
		}
		rec := httptest.NewRecorder()
		u.ServeHTTP(rec, req)
		if u.Disabled != permission || (rec.Code == 200) != permission {
			t.Fatal(rec.Code)
		}
	}
	loaded := &updater{dir: u.dir}
	loaded.load()
	if !loaded.Disabled {
		t.Fatal("preference lost")
	}
}
func TestMain(m *testing.M) {
	if os.Getenv("TEST_UPDATE_CHILD") == "yes" {
		if strings.Contains(os.Args[0], "v1.10.0") && os.Getenv("TEST_UPDATE_FAIL") == "yes" {
			os.Exit(9)
		}
		req, _ := http.NewRequest("POST", "http://127.0.0.1:"+os.Getenv("OPENPAK_UPDATE_PORT")+"/ready", nil)
		req.Header.Set("Authorization", "Bearer "+os.Getenv("OPENPAK_UPDATE_TOKEN"))
		res, e := http.DefaultClient.Do(req)
		if e != nil || res.StatusCode != 200 {
			os.Exit(3)
		}
		res.Body.Close()
		os.WriteFile(os.Getenv("TEST_UPDATE_RECORD"), []byte(os.Args[0]), 0600)
		os.Exit(0)
	}
	os.Exit(m.Run())
}
func TestUpdateAndRollback(t *testing.T) {
	bundled = "v1.9.9"
	exe, e := os.Executable()
	if e != nil {
		t.Fatal(e)
	}
	payload, e := os.ReadFile(exe)
	if e != nil {
		t.Fatal(e)
	}
	data := archive(t, clientPath(), payload)
	rel := fixture(data)
	client := &http.Client{Transport: transport(func(req *http.Request) (*http.Response, error) {
		var buf []byte
		switch req.URL.String() {
		case api:
			buf, _ = json.Marshal(rel)
		case rel.Assets[0].URL:
			buf = data
		default:
			t.Fatal(req.URL)
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(bytes.NewReader(buf))}, nil
	})}
	for _, fail := range []bool{false, true} {
		dir := t.TempDir()
		base := filepath.Join(dir, "original")
		file := filepath.Join(base, clientPath())
		if e = os.MkdirAll(filepath.Dir(file), 0700); e != nil {
			t.Fatal(e)
		}
		if e = os.WriteFile(file, payload, 0755); e != nil {
			t.Fatal(e)
		}
		next, e := check(dir, number(bundled), client)
		if e != nil || next != rel.Tag {
			t.Fatal(next, e)
		}
		u := &updater{dir: dir, base: base, state: state{Disabled: true, Active: bundled, Pending: next}}
		if e = u.save(); e != nil {
			t.Fatal(e)
		}
		t.Setenv("TEST_UPDATE_CHILD", "yes")
		t.Setenv("TEST_UPDATE_RECORD", filepath.Join(dir, "ran"))
		if fail {
			t.Setenv("TEST_UPDATE_FAIL", "yes")
		}
		if e = u.run(); e != nil {
			t.Fatal(e)
		}
		again := &updater{dir: dir, base: base}
		again.load()
		want := next
		if fail {
			want = bundled
			if again.Rejected != next {
				t.Fatal("failed version not quarantined")
			}
		}
		ran, e := os.ReadFile(filepath.Join(dir, "ran"))
		if e != nil || again.Active != want || again.Pending != "" || string(ran) != filepath.Join(u.path(want), clientPath()) {
			t.Fatalf("%v %v %s", e, again.state, ran)
		}
	}
}
