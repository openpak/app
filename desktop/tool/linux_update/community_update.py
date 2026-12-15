#!/usr/bin/python3
"""Per-user updater for Linux Community pilot bundles. Python 3.12+."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile

HOME = Path.home()
ROOT = HOME / ".local/opt/openpak-community-builds"
BASE = HOME / ".local/opt/openpak-community"
BIN = "openpak-community"
REPO = "openpak/app"
BRANCH = "community-pilot-468"
WORKFLOW = ".github/workflows/community.yml"
ARCH = {"x86_64": "x64", "aarch64": "arm64"}[platform.machine()]
NAME = "OpenPak-linux-" + ARCH
LIMIT = 150 * 1024 * 1024


def gh(route, output=None):
    cmd = ["gh", "api", "--hostname", "github.com", f"repos/{REPO}/{route}"]
    with tempfile.TemporaryFile(dir=ROOT) as errors:
        result = subprocess.run(cmd, check=True, timeout=180, stderr=errors,
                                stdout=output or subprocess.PIPE, stdin=subprocess.DEVNULL)
    if output is None:
        return json.loads(result.stdout)


def candidate(floor):
    runs = gh(f"actions/workflows/community.yml/runs?branch={BRANCH}&event=push&per_page=10")
    for run in sorted(runs["workflow_runs"], key=lambda r: r["run_number"], reverse=True):
        if run["run_number"] <= floor:
            break
        if (run["event"] != "push" or run["head_branch"] != BRANCH
                or run["head_repository"]["full_name"] != REPO or run["path"] != WORKFLOW
                or not re.fullmatch("[0-9a-f]{40}", run["head_sha"])):
            continue
        path = f"actions/runs/{int(run['id'])}"
        jobs = gh(path + "/jobs")["jobs"]
        if not any(j["conclusion"] == "success" and j["head_sha"] == run["head_sha"]
                   and f", linux, {ARCH}," in j["name"] for j in jobs):
            continue
        for item in gh(path + "/artifacts")["artifacts"]:
            if (item["name"] == NAME and not item["expired"]
                    and item["workflow_run"]["id"] == run["id"]
                    and item["workflow_run"]["head_sha"] == run["head_sha"]
                    and 0 < item["size_in_bytes"] <= LIMIT
                    and re.fullmatch("sha256:[0-9a-f]{64}", item["digest"] or "")):
                return run, item


def unpack(archive, item, dest):
    with archive.open("rb") as f:
        if (archive.stat().st_size != item["size_in_bytes"]
                or "sha256:" + hashlib.file_digest(f, "sha256").hexdigest() != item["digest"]):
            raise ValueError("Artifact checksum mismatch")
    with zipfile.ZipFile(archive) as z:
        if z.namelist() != [NAME + ".tar.gz"] or z.infolist()[0].file_size > LIMIT:
            raise ValueError("Unexpected update package")
        with z.open(z.infolist()[0]) as src, tarfile.open(fileobj=src, mode="r|gz") as tar:
            size = 0
            for i, member in enumerate(tar):
                size += member.size
                if (i > 12000 or size > 5 * LIMIT or Path(member.name).is_absolute()
                        or ".." in Path(member.name).parts or not (member.isfile() or member.isdir())):
                    raise ValueError("Invalid bundle member")
                tar.extract(member, dest, filter="data")
    for name in (BIN, "lib/libapp.so", "lib/libflutter_linux_gtk.so",
                 "lib/libtray_manager_plugin.so", "data/icudtl.dat"):
        if not (dest / name).stat().st_size:
            raise ValueError("Incomplete bundle")
    if not os.access(dest / BIN, os.X_OK):
        raise ValueError("Missing executable")
    for target in [dest / BIN, *(dest / "lib").glob("*.so")]:
        result = subprocess.run(["ldd", target], capture_output=True, timeout=15,
                                env=dict(os.environ, LC_ALL="C"))
        if result.returncode or b"not found" in result.stdout + result.stderr:
            print([x for x in (result.stdout + result.stderr).splitlines() if b"not found" in x])
            raise ValueError("Missing runtime libraries for " + target.name)


def read():
    return json.loads((ROOT / "state.json").read_text())


def save(state):
    temp = ROOT / ".next"
    temp.write_text(json.dumps(state) + "\n")
    temp.replace(ROOT / "state.json")


def location(version):
    return ROOT / str(int(version)) if version else BASE


def check():
    state = read()
    update = candidate(state["floor"])
    if not update:
        print("No newer successful Linux build")
        return
    run, item = update
    with tempfile.TemporaryDirectory(dir=ROOT) as d:
        archive = Path(d) / "build.zip"
        with archive.open("wb") as out:
            gh(f"actions/artifacts/{int(item['id'])}/zip", out)
        dest = Path(d) / "bundle"
        dest.mkdir()
        unpack(archive, item, dest)
        version = run["run_number"]
        if location(version).exists():
            shutil.rmtree(location(version))
        dest.rename(location(version))
    state.update(floor=version, pending=version)
    save(state)
    print("Ready for next launch", version, run["head_sha"][:10])


def running():
    for proc in Path("/proc").glob("[0-9]*/exe"):
        try:
            path = Path(os.readlink(proc))
        except OSError:
            continue
        if path.name == BIN and (ROOT in path.parents or path.parent == BASE):
            return True
    return False


def activate(rollback=False):
    state = read()
    key = "previous" if rollback else "pending"
    if key in state and not running():
        version = state[key]
        if os.access(location(version) / BIN, os.X_OK):
            state["previous"], state["active"] = state["active"], version
            state.pop("pending", None)
            save(state)
    return location(state["active"]) / BIN


def main(action):
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.environ["TMPDIR"] = str(ROOT)
    if action == "launch":
        # A network check must never delay startup.
        with (ROOT / "lock").open("a") as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                exe = location(read()["active"]) / BIN
            else:
                exe = activate()
        os.execv(exe, [str(exe), *sys.argv[2:]])
    with (ROOT / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if action == "check":
            check()
            keep = set(read().values())
            for directory in ROOT.iterdir():
                if directory.name.isdecimal() and int(directory.name) not in keep:
                    shutil.rmtree(directory)
        elif action == "rollback":
            if running() or "previous" not in read():
                sys.exit("Quit Community first. A previous version must be available.")
            print("Restored", activate(True))
        elif action == "status":
            print(read())
        else:
            sys.exit("Use check, launch, status or rollback")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "status")
