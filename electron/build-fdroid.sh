#!/usr/bin/env bash
# Run in a disposable source export. Keep the existing store and direct builds independent.
set -euo pipefail
cd "$(dirname "$0")"
if [[ -f android/key.properties || -f android/play-key.properties || -f android/app/google-services.json || -e .git || ( -e ../.git && $(basename "$PWD") != fd-build ) ]]; then
  echo 'Use a clean source export with no local credentials.' >&2
  exit 1
fi
# F-Droid strips wrapper scripts during its source scan.
gradle_cmd=./gradlew
if [[ ! -x android/gradlew || ! -f android/gradle/wrapper/gradle-wrapper.jar ]]; then
  gradle_cmd=$(command -v gradle) || { echo "Install Gradle 8.11.1 on PATH" >&2; exit 1; }
fi
export OPENPAK_BUILD=197310482
export VITE_FDROID=true VITE_ANDROID_DISTRIBUTION=play VITE_COMPANION_ONLY=true
cp -R android/app/src/fdroid/. android/app/src/play/
# Reuse the store layout with no sideload updater or installation permission.
node --input-type=module <<'JS'
import fs from 'node:fs';
for (const path of ['package.json','package-lock.json']) {
  const pkg=JSON.parse(fs.readFileSync(path));
  delete (pkg.packages?.[''] ?? pkg).dependencies['@capacitor/push-notifications'];
  if (pkg.packages) delete pkg.packages['node_modules/@capacitor/push-notifications'];
  fs.writeFileSync(path,JSON.stringify(pkg,null,2)+'\n');
}
JS
sed -i "s|from '@capacitor/push-notifications'|from './unifiedPush'|" src/platform/mobilePush.ts
sed -i '/com.google.gms:google-services/d' android/build.gradle
sed -i '/^try {$/,$d; /signingConfig signingConfigs.debug/d' android/app/build.gradle
sed -i '/firebase_/d' android/app/src/main/AndroidManifest.xml
sed -i '/res.put("pushConfigured"/,+1c\        res.put("pushConfigured", true);' android/app/src/main/java/org/openpak/openpak/AppDistributionPlugin.java
npm ci --ignore-scripts --no-audit --no-fund
./node_modules/.bin/vite build --base=./
./node_modules/.bin/cap sync android
cd android
"$gradle_cmd" --no-daemon --max-workers=2 :app:dependencies --configuration playReleaseRuntimeClasspath > runtime-dependencies.txt
if grep -E 'com.google.firebase:|com.google.android.gms:|capacitor-push-notifications| FAILED' runtime-dependencies.txt; then exit 1; fi
grep -q 'org.unifiedpush.android:connector' runtime-dependencies.txt
"$gradle_cmd" --no-daemon --max-workers=2 :app:assemblePlayRelease
