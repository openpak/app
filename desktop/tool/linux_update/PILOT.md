# OpenPak Community pilot updates on Windows and macOS

This opt-in preview tracks successful builds from the OpenPak Community pilot branch. Use it only if you trust pilot branch pushes. The helper uses your existing GitHub CLI login to download GitHub Actions artifacts. It checks the workflow, build number, commit, job, size and GitHub SHA-256 digest. The digest and download come from GitHub. These builds do not have independent publisher signing or Apple notarization. If your system blocks a build, keep the previous version and report the issue.

1. Install Python 3.12 or later and GitHub CLI. Run `gh auth login` for github.com with access to read Actions artifacts. On Windows use the native Python installation for your processor with pythonw.exe.
2. Extract **OpenPak-pilot-updater** from a trusted Community builds push run on **community-pilot-468**. Keep both Python files together. Open a terminal in the extracted folder.
3. On Windows run `py -3 pilot.py install`. On macOS run `python3 pilot.py install`. Run as your normal account. This downloads the latest compatible build and registers an hourly check with Task Scheduler or a LaunchAgent while signed in.
4. Open **OpenPak Community Pilot** from the Windows Start menu or your Mac's **~/Applications** folder. Old shortcuts to manually extracted builds keep opening those copies. Quit fully and use the new shortcut to switch versions.

Use the same command with `status`, `check`, `disable`, `enable` or `rollback` in place of `install`. Status reports the shortcut target and previous build. A running client stays on its current build. Rollback restores the previous shortcut target and skips the rejected version until a newer build arrives. Run `install` again from a newer helper download to upgrade the helper itself.

If a check fails, verify `gh auth status`, check Python is still installed and run `check` in a terminal. To remove the installation, run `disable`, quit Community, remove the Pilot shortcut, then remove the hidden folder `.openpak-community-pilot` under your home directory. This removes downloaded versions and the helper.
