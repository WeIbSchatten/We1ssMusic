#!/usr/bin/env bash
# Writes the version of a release (or the one in app.json) everywhere it is shown. Usage: stamp-version.sh [v1.2.3]
set -euo pipefail
cd "$(dirname "$0")/.."
node - "${1#v}" << 'JS'
const fs = require('node:fs');
const app = JSON.parse(fs.readFileSync('app.json', 'utf8'));
const version = process.argv[2] || app.expo.version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`bad version ${version}`);
const [major, minor, patch] = version.split('.').map(Number);
app.expo.version = version;
app.expo.android.versionCode = major * 10000 + minor * 100 + patch;
// TestFlight takes every build number once.
app.expo.ios.buildNumber = `${process.env.GITHUB_RUN_NUMBER ?? 1}.${process.env.GITHUB_RUN_ATTEMPT ?? 0}`;
// Without this file the app is whole, only a sleeping phone cannot be notified.
if (process.env.GOOGLE_SERVICES_B64) {
  fs.writeFileSync('google-services.json', Buffer.from(process.env.GOOGLE_SERVICES_B64, 'base64'));
  app.expo.android.googleServicesFile = './google-services.json';
}
fs.writeFileSync('app.json', JSON.stringify(app, null, 2));
const cargo = fs.readFileSync('rust/Cargo.toml', 'utf8').replace(/^version = ".*"$/m, `version = "${version}"`);
fs.writeFileSync('rust/Cargo.toml', cargo);
if (process.env.GITHUB_ENV) fs.appendFileSync(process.env.GITHUB_ENV, `APP_VERSION=${version}\n`);
console.log(version);
JS
