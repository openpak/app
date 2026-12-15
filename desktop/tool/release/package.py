"""Build the standalone desktop release from the same tested Flutter bundle."""
import os
import pathlib
import plistlib
import re
import shutil
import subprocess
import sys
import zipfile

Path = pathlib.Path
system, arch = sys.argv[1:]
here = Path(__file__).resolve().parent
desktop = here.parents[1]
os.chdir(desktop)
version = re.search(r"^version: (\d+\.\d+\.\d+)\+", Path("../pubspec.yaml").read_text(), re.M)[1]
tag = "v" + version
if os.getenv("GITHUB_REF_TYPE") == "tag" and os.environ["GITHUB_REF_NAME"] != tag:
    raise SystemExit("Tag and pubspec version differ")
root = desktop / "build" / "release-package"
if root.exists():
    shutil.rmtree(root)
root.mkdir(parents=True)
out = desktop / "release-assets"
out.mkdir(exist_ok=True)
asset = out / f"OpenPak-Community-{system}-{arch}.zip"
asset.unlink(missing_ok=True)

def build(target, cpu):
    env = dict(os.environ, GOARCH=cpu, GOOS={"macos": "darwin"}.get(system, system),
               CGO_ENABLED="0", GOWORK="off")
    flags = f"-s -w -X main.bundled={tag}"
    if system == "windows":
        flags += " -H windowsgui"
    subprocess.run(["go", "build", "-trimpath", "-ldflags", flags, "-o", target, "."],
                   cwd=here, env=env, check=True)

if system == "macos":
    app = "OpenPak Community.app"
    contents = root / app / "Contents"
    (contents / "MacOS").mkdir(parents=True)
    (contents / "Helpers").mkdir()
    source = desktop / "build/macos/Build/Products/Release" / app
    subprocess.run(["ditto", source, contents / "Helpers" / app], check=True)
    info = dict(CFBundleExecutable="OpenPak", CFBundleName="OpenPak Community",
                CFBundleIdentifier="org.openpak.community.launcher", CFBundlePackageType="APPL",
                CFBundleShortVersionString=version, CFBundleVersion=version, LSUIElement=True)
    icon = next((source / "Contents/Resources").glob("*.icns"), None)
    if icon:
        (contents / "Resources").mkdir()
        shutil.copy2(icon, contents / "Resources")
        info["CFBundleIconFile"] = icon.name
    (contents / "Info.plist").write_bytes(plistlib.dumps(info))
    binaries = []
    for cpu in ("amd64", "arm64"):
        binary = desktop / "build" / ("launcher-" + cpu)
        build(binary, cpu)
        binaries.append(binary)
    subprocess.run(["lipo", "-create", *binaries, "-output", contents / "MacOS/OpenPak"], check=True)
    subprocess.run(["codesign", "--force", "--sign", "-", root / app], check=True)
    subprocess.run(["codesign", "--verify", "--deep", root / app], check=True)
    subprocess.run(["zip", "-qry", asset, app], cwd=root, check=True)
else:
    windows = system == "windows"
    source = Path("package") if windows else Path("build/linux") / arch / "release/bundle"
    shutil.copytree(source, root / "client")
    binary = "openpak-community.exe" if windows else "openpak-community"
    if not (root / "client" / binary).is_file():
        raise SystemExit("Missing Flutter client")
    build(root / binary, {"x64": "amd64", "arm64": "arm64"}[arch])
    with zipfile.ZipFile(asset, "w", zipfile.ZIP_DEFLATED) as z:
        for path in root.rglob("*"):
            if path.is_file():
                z.write(path, path.relative_to(root))
print(asset)
