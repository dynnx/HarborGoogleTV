#!/usr/bin/env node
// Puts Pier's Android TV parts into the project `pnpm android:init`
// generates. src-tauri/gen is not committed, so run this after every init.
// Safe to run again: each edit is skipped when it is already there.
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, "../src-tauri/gen/android/app");
const main = join(app, "src/main");
const MEDIA3 = "1.11.1";

function edit(file, edits) {
  let text = readFileSync(file, "utf8");
  for (const [marker, find, replace] of edits) {
    if (text.includes(marker)) continue;
    if (!text.includes(find)) throw new Error(`${file}: expected to find\n${find}`);
    text = text.replace(find, () => replace);
  }
  writeFileSync(file, text);
}

cpSync(join(here, "java"), join(main, "java/app/harbor"), { recursive: true });
cpSync(join(here, "res"), join(main, "res"), { recursive: true });

// The name under the icon, also in a project that was generated with another one.
const strings = join(main, "res/values/strings.xml");
writeFileSync(
  strings,
  readFileSync(strings, "utf8").replace(
    /(<string name="(?:app_name|main_activity_title)">)[^<]*/g,
    (_, tag) => tag + "Pier",
  ),
);

edit(join(main, "AndroidManifest.xml"), [
  // HarborUpdate.kt installs Pier's own updates.
  [
    "REQUEST_INSTALL_PACKAGES",
    "    <application\n",
    '    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n\n    <application\n',
  ],
  // HarborCast.kt calls out for TVs on the Wi-Fi.
  [
    "CHANGE_WIFI_MULTICAST_STATE",
    "    <application\n",
    '    <uses-permission android:name="android.permission.CHANGE_WIFI_MULTICAST_STATE" />\n\n    <application\n',
  ],
  [
    "android.hardware.touchscreen",
    "    <application\n",
    '    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />\n\n    <application\n',
  ],
  [
    "@drawable/tv_banner",
    '        android:icon="@mipmap/ic_launcher"\n',
    '        android:icon="@mipmap/ic_launcher"\n        android:banner="@drawable/tv_banner"\n',
  ],
  [
    "@xml/network_security_config",
    '        android:label="@string/app_name"\n',
    '        android:label="@string/app_name"\n        android:networkSecurityConfig="@xml/network_security_config"\n',
  ],
  // From Android 16 on, Back would close the app without MainActivity hearing of it.
  [
    "android:enableOnBackInvokedCallback",
    '        android:label="@string/app_name"\n',
    '        android:label="@string/app_name"\n        android:enableOnBackInvokedCallback="false"\n',
  ],
  [
    "android:screenOrientation",
    '            android:launchMode="singleTask"\n',
    '            android:launchMode="singleTask"\n            android:screenOrientation="landscape"\n',
  ],
]);

// Media3 is built with Kotlin 2.2, which the template's 1.9 compiler cannot read.
edit(join(app, "../build.gradle.kts"), [
  ["kotlin-gradle-plugin:2.1.21", "kotlin-gradle-plugin:1.9.25", "kotlin-gradle-plugin:2.1.21"],
]);

const media3 = ["exoplayer", "exoplayer-hls", "exoplayer-dash", "ui"]
  .map((name) => `    implementation("androidx.media3:media3-${name}:${MEDIA3}")\n`)
  .join("");
edit(join(app, "build.gradle.kts"), [
  ["androidx.media3", "dependencies {\n", `dependencies {\n${media3}`],
  [
    'signingConfigs.getByName("debug")',
    '        getByName("release") {\n',
    // Sideloaded onto your own television, so the debug key is enough. A store
    // build needs its own key.
    '        getByName("release") {\n            signingConfig = signingConfigs.getByName("debug")\n',
  ],
]);

console.log("Android TV parts applied");
