"""Per-user Windows and macOS pilot installer. Run with Python 3.12+."""

import json
import os
import plistlib
import re
import shutil
import stat
import struct
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path, PurePosixPath

import community_update as feed

ROOT = Path.home() / ".openpak-community-pilot"
SYSTEM = {"darwin": "macos", "win32": "windows"}.get(sys.platform)
ARCH = "universal" if SYSTEM == "macos" else feed.ARCH
APP = "OpenPak Community.app"
EXE = "openpak-community.exe"
LABEL = "org.openpak.community.pilot-update"
TASK = "OpenPak Community Pilot Update"
PLIST = Path.home() / "Library/LaunchAgents" / (LABEL + ".plist")
WIN_FILES = [
    EXE,
    "flutter_windows.dll",
    "tray_manager_plugin.dll",
    "flutter_webrtc_plugin.dll",
]


def run(args, **env):
    subprocess.run(args, check=True, timeout=120, env=dict(os.environ, **env))


def validate_zip(z, mac):
    seen = set()
    links = set()
    total = 0
    for i, member in enumerate(z.infolist()):
        name = member.filename.rstrip("/")
        parts = name.split("/")
        key = name.casefold()
        total += member.file_size
        if (
            i > 12000
            or total > 5 * feed.LIMIT
            or key in seen
            or "\\" in name
            or ":" in name
            or any(
                p in ("", ".", "..")
                or p.endswith((" ", "."))
                or re.fullmatch(
                    r"(?i)(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\..*)?", p
                )
                for p in parts
            )
        ):
            raise ValueError("Invalid archive entry")
        seen.add(key)
        if mac and parts[0] != APP:
            raise ValueError("Unexpected application")
        if stat.S_ISLNK(member.external_attr >> 16):
            if (
                not mac
                or member.file_size > 256
                or not re.fullmatch(
                    rb"(?:A|Versions/Current/[a-zA-Z0-9._+-]+)", z.read(member)
                )
                or PurePosixPath(z.read(member).decode()).name == ".."
            ):
                raise ValueError("Invalid link")
            links.add(key)
    if any(name.startswith(link + "/") for link in links for name in seen):
        raise ValueError("Archive traverses link")


def check_windows(folder, arch):
    expected = {"x64": 0x8664, "arm64": 0xAA64}[arch]
    if not (folder / "data/app.so").stat().st_size:
        raise ValueError("Missing Flutter application")
    files = WIN_FILES + (["video_player_win_plugin.dll"] if arch == "arm64" else [])
    for name in files:
        with (folder / name).open("rb") as f:
            if f.read(2) != b"MZ":
                raise ValueError("Invalid executable")
            f.seek(60)
            f.seek(int.from_bytes(f.read(4), "little"))
            if f.read(6) != struct.pack("<4sH", b"PE\0\0", expected):
                raise ValueError("Architecture mismatch")


def check_mac(folder):
    app = folder / APP
    info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
    if info["CFBundleIdentifier"] != "org.openpak.community":
        raise ValueError("Wrong bundle")
    for binary in ("MacOS/OpenPak Community", "Frameworks/App.framework/App"):
        run(
            [
                "/usr/bin/lipo",
                app / "Contents" / binary,
                "-verify_arch",
                "arm64",
                "x86_64",
            ]
        )
    run(["/usr/bin/codesign", "--verify", "--strict", app])


def unpack(archive, item, folder, system, arch):
    feed.verify(archive, item)
    with zipfile.ZipFile(archive) as outer:
        if system == "windows":
            validate_zip(outer, False)
            outer.extractall(folder)
            check_windows(folder, arch)
            return
        if (
            outer.namelist() != ["OpenPak-macos-universal.zip"]
            or outer.infolist()[0].file_size > feed.LIMIT
        ):
            raise ValueError("Unexpected Mac package")
        package = folder.parent / "mac.zip"
        with package.open("wb") as out, outer.open(outer.infolist()[0]) as src:
            shutil.copyfileobj(src, out)
        with zipfile.ZipFile(package) as z:
            validate_zip(z, True)
        run(["/usr/bin/ditto", "-x", "-k", package, folder])
        check_mac(folder)


def powershell(script, **env):
    ps = (
        Path(os.environ["SystemRoot"])
        / "System32/WindowsPowerShell/v1.0/powershell.exe"
    )
    run(
        [
            ps,
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "$ErrorActionPreference='Stop';" + script,
        ],
        **env,
    )


def shortcut():
    if SYSTEM == "macos":
        return Path.home() / "Applications/OpenPak Community Pilot.app"
    return (
        Path(os.environ["APPDATA"])
        / "Microsoft/Windows/Start Menu/Programs/OpenPak Community Pilot.lnk"
    )


def link(folder, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=path.parent) as tmp:
        staged = Path(tmp) / path.name
        if SYSTEM == "macos":
            staged.symlink_to(folder / APP, target_is_directory=True)
        else:
            powershell(
                """
            $s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:PILOT_LINK)
            $s.TargetPath=$env:PILOT_EXE
            $s.WorkingDirectory=Split-Path -Parent $env:PILOT_EXE
            $s.Save()
            """,
                PILOT_LINK=str(staged),
                PILOT_EXE=str(folder / EXE),
            )
        staged.replace(path)


def location(version):
    if type(version) is not int or version <= 0:
        raise ValueError("Invalid build number")
    return ROOT / str(version)


def save(state):
    pending = ROOT / ".next"
    pending.write_text(json.dumps(state), encoding="utf8")
    pending.replace(ROOT / "state.json")


def activate(state, version):
    folder = location(version)
    if not (folder / (APP if SYSTEM == "macos" else EXE)).exists():
        raise ValueError("Build unavailable")
    path = shortcut()
    if "active" not in state and os.path.lexists(path):
        raise ValueError("Pilot shortcut already exists")
    updated = dict(state, active=version, floor=max(state["floor"], version))
    if "active" in state:
        updated["previous"] = state["active"]
    link(folder, path)
    try:
        save(updated)
    except Exception:
        if "active" in state:
            link(location(state["active"]), path)
        else:
            path.unlink()
        raise
    state.update(updated)


def check(state):
    def fetch(route, output=None):
        return feed.gh(route, output, cli=state["gh"])

    match = feed.candidate(state["floor"], SYSTEM, ARCH, fetch)
    if not match:
        if not state.get("active"):
            raise ValueError("No compatible successful pilot build available")
        print("No newer successful build")
        return
    build, item = match
    version = build["run_number"]
    dest = location(version)
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        archive = Path(tmp) / "download.zip"
        with archive.open("wb") as output:
            fetch(f"actions/artifacts/{int(item['id'])}/zip", output)
        folder = Path(tmp) / "bundle"
        folder.mkdir()
        unpack(archive, item, folder, SYSTEM, ARCH)
        if dest.exists():
            shutil.rmtree(dest)
        folder.rename(dest)
        activate(state, version)
    print("Ready for next launch", version)
    if busy():
        return
    for old in ROOT.iterdir():
        if old.name.isdecimal() and int(old.name) not in (
            version,
            state.get("previous"),
        ):
            shutil.rmtree(old, ignore_errors=True)


def busy():
    if SYSTEM == "macos":
        return (
            subprocess.run(
                [
                    "/usr/bin/pgrep",
                    "-f",
                    r"/OpenPak Community[.]app/Contents/MacOS/OpenPak Community",
                ],
                stdout=subprocess.DEVNULL,
                check=False,
            ).returncode
            != 1
        )
    result = subprocess.run(
        [
            Path(os.environ["SystemRoot"]) / "System32/tasklist.exe",
            "/FI",
            "IMAGENAME eq " + EXE,
            "/FO",
            "CSV",
        ],
        check=True,
        capture_output=True,
    )
    return EXE.encode() in result.stdout.lower()


def schedule(enabled):
    script = ROOT / "pilot.py"
    if SYSTEM == "macos":
        domain = f"gui/{os.getuid()}"
        if PLIST.exists():
            subprocess.run(["/bin/launchctl", "bootout", domain, PLIST], check=False)
            PLIST.unlink()
        if enabled:
            PLIST.parent.mkdir(parents=True, exist_ok=True)
            PLIST.write_bytes(
                plistlib.dumps(
                    {
                        "Label": LABEL,
                        "StartInterval": 3600,
                        "ProgramArguments": [
                            sys.executable,
                            "-B",
                            str(script),
                            "check",
                        ],
                    }
                )
            )
            run(["/bin/launchctl", "bootstrap", domain, PLIST])
    elif enabled:
        pythonw = Path(sys.executable).with_name("pythonw.exe")
        if not pythonw.is_file():
            raise ValueError("Install Python with pythonw.exe")
        powershell(
            """
        $a=New-ScheduledTaskAction -Execute $env:PILOT_PY -Argument ('-B "'+$env:PILOT_SCRIPT+'" check')
        $t=New-ScheduledTaskTrigger -Once -At (Get-Date).AddHours(1) -RepetitionInterval (New-TimeSpan -Hours 1)
        $u=[Security.Principal.WindowsIdentity]::GetCurrent().Name
        $p=New-ScheduledTaskPrincipal -UserId $u -LogonType Interactive -RunLevel Limited
        Register-ScheduledTask -TaskName $env:PILOT_TASK -Action $a -Trigger $t -Principal $p -Force
        """,
            PILOT_PY=str(pythonw),
            PILOT_SCRIPT=str(script),
            PILOT_TASK=TASK,
        )
    else:
        powershell(
            "Unregister-ScheduledTask -TaskName $env:PILOT_TASK -Confirm:$false",
            PILOT_TASK=TASK,
        )


def main(action):
    if SYSTEM is None or ARCH == "unsupported" or sys.version_info < (3, 12):
        sys.exit("Requires Windows x64/ARM64 or macOS and Python 3.12+")
    ROOT.mkdir(mode=0o700, exist_ok=True)
    with (ROOT / "lock").open("a+b") as lock:
        if SYSTEM == "windows":
            import msvcrt

            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        path = ROOT / "state.json"
        state = (
            json.loads(path.read_text(encoding="utf8"))
            if path.exists()
            else {"floor": 0}
        )
        if action == "install":
            cli = shutil.which("gh")
            if not cli:
                sys.exit("Install GitHub CLI and sign in first")
            state["gh"] = str(Path(cli).absolute())
            check(state)
            save(state)
            for name in ["pilot.py", "community_update.py"]:
                source = Path(__file__).with_name(name)
                if source.resolve() != ROOT / name:
                    shutil.copyfile(source, ROOT / name)
            schedule(True)
        elif action == "status":
            print({key: value for key, value in state.items() if key != "gh"})
        elif not state.get("active"):
            sys.exit("Run install first")
        elif action == "check":
            check(state)
        elif action == "rollback" and state.get("previous"):
            activate(state, state["previous"])
        elif action in ("enable", "disable"):
            schedule(action == "enable")
        else:
            sys.exit(
                "Use install, status, check, enable, disable or rollback (requires prior build)"
            )


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "status")
