import io
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path
import community_update as u


class UpdateTests(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        root = Path(d.name)
        env = patch.multiple(u, ROOT=root, BASE=root / "initial")
        env.start()
        self.addCleanup(env.stop)
        u.save(dict(active=0, floor=8))
        for version in [0, 9]:
            exe = u.location(version) / u.BIN
            exe.parent.mkdir()
            exe.touch(mode=0o755)

    def test_select(self):
        run = dict(run_number=9, head_sha="a"*40, head_branch=u.BRANCH, event="push",
                   head_repository=dict(full_name=u.REPO), path=u.WORKFLOW, id=12)
        job = dict(head_sha=run["head_sha"], name=f"desktop (runner, linux, {u.ARCH}, arch)",
                   conclusion="success")
        item = dict(workflow_run=run, name=u.NAME, expired=False,
                    digest="sha256:" + "0"*64, size_in_bytes=10)

        def fetch(route):
            return dict(workflow_runs=[run], jobs=[job], artifacts=[item])

        with patch.object(u, "gh", fetch):
            self.assertEqual(u.candidate(8), (run, item))
            self.assertIsNone(u.candidate(9))
            job["conclusion"] = "failure"
            self.assertIsNone(u.candidate(8))
            job["conclusion"] = "success"
            run["event"] = "pull_request"
            self.assertIsNone(u.candidate(8))

    def test_activation_and_rollback(self):
        u.save(dict(active=0, pending=9, floor=9))
        with patch.object(u, "running", return_value=True):
            self.assertEqual(u.activate(), u.BASE / u.BIN)
        with patch.object(u, "running", return_value=False):
            self.assertEqual(u.activate(), u.ROOT / "9" / u.BIN)
            self.assertEqual(u.activate(True), u.BASE / u.BIN)
        self.assertEqual(u.read(), dict(active=0, previous=9, floor=9))

    def test_bad_packages(self):
        archive = u.ROOT / "archive"
        dest = u.ROOT / "bundle"
        for name in ["../escape", "/escape", "symlink"]:
            data = io.BytesIO()
            with u.tarfile.open(fileobj=data, mode="w:gz") as t:
                member = u.tarfile.TarInfo(name)
                if name == "symlink":
                    member.type = u.tarfile.SYMTYPE
                    member.linkname = "../escape"
                t.addfile(member)
            with u.zipfile.ZipFile(archive, "w") as z:
                z.writestr(u.NAME + ".tar.gz", data.getvalue())
            item = dict(size_in_bytes=archive.stat().st_size, digest="bad")
            with self.assertRaisesRegex(ValueError, "checksum"):
                u.unpack(archive, item, dest)
            item["digest"] = "sha256:" + u.hashlib.sha256(archive.read_bytes()).hexdigest()
            with self.assertRaisesRegex(ValueError, "member"):
                u.unpack(archive, item, dest)
            self.assertFalse((u.ROOT / "escape").exists())

    def test_use_runner_dependency_tree(self):
        archive = u.ROOT / "download.zip"
        data = io.BytesIO()
        with u.tarfile.open(fileobj=data, mode="w:gz") as t:
            for name in (u.BIN, "lib/libapp.so", "lib/libflutter_linux_gtk.so",
                         "lib/libtray_manager_plugin.so", "lib/libdartjni.so",
                         "data/icudtl.dat"):
                member = u.tarfile.TarInfo(name)
                member.size = 1
                member.mode = 0o755
                t.addfile(member, io.BytesIO(b"x"))
        with u.zipfile.ZipFile(archive, "w") as z:
            z.writestr(u.NAME + ".tar.gz", data.getvalue())
        item = dict(size_in_bytes=archive.stat().st_size,
                    digest="sha256:" + u.hashlib.sha256(archive.read_bytes()).hexdigest())
        dest = u.ROOT / "bundle"
        with patch.object(u.subprocess, "run") as run:
            run.return_value = u.subprocess.CompletedProcess([], 0, b"", b"")
            u.unpack(archive, item, dest)
            self.assertEqual(run.call_count, 1)
            self.assertEqual(run.call_args.args[0], ["ldd", dest / u.BIN])
            run.return_value = u.subprocess.CompletedProcess([], 0, b"librequired => not found", b"")
            with self.assertRaisesRegex(ValueError, "Missing runtime"):
                u.unpack(archive, item, dest)
