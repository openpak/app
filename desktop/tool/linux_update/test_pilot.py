import hashlib
import json
import os
import plistlib
import struct
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import pilot as p


def metadata(path):
    with path.open("rb") as f:
        return {
            "size_in_bytes": path.stat().st_size,
            "digest": "sha256:" + hashlib.file_digest(f, "sha256").hexdigest(),
        }


class PilotTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="Community update ")
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        env = patch.object(p, "ROOT", self.root)
        env.start()
        self.addCleanup(env.stop)

    def test_retries_discard_incomplete_bytes(self):
        target = self.root / "download.zip"

        def attempt(*args, **kwargs):
            output = kwargs["stdout"]
            if output.tell() or output.seek(0, 2):
                raise AssertionError("Partial data left in file")
            if call.call_count == 1:
                output.write(b"partial bytes")
                raise p.subprocess.CalledProcessError(1, "gh")
            output.write(b"ok")

        with (
            patch.object(p.feed.subprocess, "run", side_effect=attempt) as call,
            patch.object(p.feed.time, "sleep"),
            target.open("wb") as stream,
        ):
            p.feed.gh("test", stream)
        self.assertEqual(target.read_bytes(), b"ok")

    def test_select_platform(self):
        for system, arch, title in [
            ("windows", "x64", "desktop (windows-2025, windows, x64, 34404)"),
            ("windows", "arm64", "desktop (windows-11-arm, windows, arm64, 43620)"),
            ("macos", "universal", "desktop (macos-15-intel, macos, universal)"),
        ]:
            run = {
                "run_number": 12,
                "head_sha": "a" * 40,
                "head_branch": p.feed.BRANCH,
                "event": "push",
                "head_repository": {"full_name": p.feed.REPO},
                "path": p.feed.WORKFLOW,
                "id": 12,
            }
            job = {"head_sha": run["head_sha"], "name": title, "conclusion": "success"}
            item = {
                "workflow_run": run,
                "name": f"OpenPak-{system}-{arch}",
                "expired": False,
                "digest": "sha256:" + "0" * 64,
                "size_in_bytes": 10,
            }

            def fetch(route, run=run, job=job, item=item):
                return {"workflow_runs": [run], "jobs": [job], "artifacts": [item]}

            self.assertEqual(p.feed.candidate(8, system, arch, fetch), (run, item))
            self.assertIsNone(p.feed.candidate(12, system, arch, fetch))
            item["expired"] = True
            self.assertIsNone(p.feed.candidate(8, system, arch, fetch))
            item["expired"] = False
            job["head_sha"] = "b" * 40
            self.assertIsNone(p.feed.candidate(8, system, arch, fetch))

    def test_windows_package(self):
        path = self.root / "build.zip"
        for arch, machine in [("x64", 0x8664), ("arm64", 0xAA64)]:
            data = b"MZ" + bytes(58) + struct.pack("<I4sH", 64, b"PE\0\0", machine)
            with zipfile.ZipFile(path, "w") as z:
                z.writestr("data/app.so", b"OK")
                for name in p.WIN_FILES + ["video_player_win_plugin.dll"]:
                    z.writestr(name, data)
            folder = self.root / arch
            p.unpack(path, metadata(path), folder, "windows", arch)
            with self.assertRaisesRegex(ValueError, "Architecture"):
                p.check_windows(folder, "x64" if arch == "arm64" else "arm64")

    def test_unsafe_archive(self):
        for name in [
            "../file",
            "/file",
            "C:/file",
            "app:stream",
            "nul.txt",
            "App/file.",
            "\\evil",
        ]:
            path = self.root / "bad.zip"
            with zipfile.ZipFile(path, "w") as z:
                z.writestr(name, b"bad")
            with zipfile.ZipFile(path) as z, self.assertRaises(ValueError):
                p.validate_zip(z, False)
        for link in ["../../bad", "Versions/Current/App"]:
            with zipfile.ZipFile(path, "w") as z:
                entry = zipfile.ZipInfo(p.APP + "/Contents/link")
                entry.external_attr = 0o120777 << 16
                z.writestr(entry, link)
                z.writestr(entry.filename + "/child", b"file")
            with zipfile.ZipFile(path) as z, self.assertRaises(ValueError):
                p.validate_zip(z, True)

    @unittest.skipIf(os.name == "nt", "Mac shortcut requires symlinks")
    def test_version_switch_and_rollback(self):
        shortcut = self.root / "Applications" / p.APP
        state = {"floor": 0}
        with (
            patch.object(p, "SYSTEM", "macos"),
            patch.object(p, "shortcut", return_value=shortcut),
        ):
            for v in [10, 11]:
                (p.location(v) / p.APP).mkdir(parents=True)
                p.activate(state, v)
                self.assertEqual(shortcut.resolve(), p.location(v) / p.APP)
            p.activate(state, state["previous"])
            self.assertEqual(state, {"floor": 11, "active": 10, "previous": 11})
            self.assertEqual(shortcut.resolve(), p.location(10) / p.APP)
            with (
                patch.object(p, "save", side_effect=OSError),
                self.assertRaises(OSError),
            ):
                p.activate(state, 11)
            self.assertEqual(shortcut.resolve(), p.location(10) / p.APP)
            self.assertEqual(json.loads((self.root / "state.json").read_text()), state)

    def test_mac_agent(self):
        plist = self.root / "agent.plist"
        with (
            patch.multiple(p, SYSTEM="macos", PLIST=plist),
            patch.object(p, "run"),
            patch.object(os, "getuid", return_value=501, create=True),
        ):
            p.schedule(True)
            config = plistlib.loads(plist.read_bytes())
            self.assertEqual(config["StartInterval"], 3600)
            self.assertEqual(
                config["ProgramArguments"][-2:], [str(self.root / "pilot.py"), "check"]
            )

    @unittest.skipUnless(os.environ.get("PILOT_PACKAGE"), "Native packaging job")
    def test_native_built_package(self):
        package = Path(os.environ["PILOT_PACKAGE"])
        arch = os.environ["PILOT_ARCH"]
        path = self.root / "artifact.zip"
        with zipfile.ZipFile(path, "w") as z:
            for file in package.rglob("*"):
                if file.is_file():
                    z.write(file, file.relative_to(package).as_posix())
        dest = self.root / "bundle"
        dest.mkdir()
        p.unpack(path, metadata(path), dest, p.SYSTEM, arch)
        shortcut = self.root / ("Pilot.lnk" if p.SYSTEM == "windows" else "Pilot.app")
        p.link(dest, shortcut)
        self.assertTrue(shortcut.exists())
