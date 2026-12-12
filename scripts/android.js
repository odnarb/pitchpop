// Assemble the small, dependency-free Android wrapper with the SDK tools.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
const jdk = process.env.JAVA_HOME;
if (!jdk || !sdk) throw Error('Set JAVA_HOME to a JDK 17+ and ANDROID_HOME to the Android SDK.');
const tools = join(sdk, 'build-tools', '36.0.0');
const platform = join(sdk, 'platforms', 'android-36', 'android.jar');
const exe = name => name + (process.platform === 'win32' ? '.exe' : '');
const bin = name => join(jdk, 'bin', exe(name));
const tool = name => join(tools, exe(name));
if (![bin('javac'), platform, tool('aapt2')].every(existsSync)) {
  throw Error('Check JAVA_HOME and install Android SDK Platform 36 and Build Tools 36.0.0.');
}
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' });
const sign = (...args) => run(bin('java'), '-jar', join(tools, 'lib', 'apksigner.jar'), ...args);
const output = resolve('dist', 'PitchPop.apk');
const keyDir = resolve(process.env.PITCHPOP_KEY_DIR || '.work/android-key');
const key = join(keyDir, 'test.keystore');
const pass = join(keyDir, 'password');
mkdirSync('dist', { recursive: true });
mkdirSync('.work', { recursive: true });
const work = mkdtempSync(resolve('.work', 'apk-'));
const at = file => join(work, file);
try {
  mkdirSync(at('classes'));
  mkdirSync(at('assets'));
  copyFileSync('index.html', at('assets/index.html'));
  for (const folder of ['src', 'assets']) {
    mkdirSync(at('assets/' + folder));
    for (const file of readdirSync(folder)) {
      if (/^[a-zA-Z0-9-]+\.(js|css|woff2|webp|svg|txt)$/.test(file)) {
        copyFileSync(join(folder, file), at('assets/' + folder + '/' + file));
      }
    }
  }
  run(tool('aapt2'), 'compile', '--dir', 'android/res', '-o', at('resources.zip'));
  run(tool('aapt2'), 'link', '-I', platform, '--manifest', 'android/AndroidManifest.xml',
    '-o', at('base.apk'), at('resources.zip'));
  run(bin('javac'), '--release', '8', '-encoding', 'UTF-8', '-classpath', platform,
    '-d', at('classes'), 'android/MainActivity.java');
  run(bin('jar'), 'cf', at('classes.jar'), '-C', at('classes'), '.');
  run(bin('java'), '-cp', join(tools, 'lib', 'd8.jar'), 'com.android.tools.r8.D8',
    '--min-api', '26', '--lib', platform, '--output', work, at('classes.jar'));
  // jar normalizes Windows separators in nested web assets for AssetManager.
  run(bin('jar'), 'uf', at('base.apk'), '-C', work, 'classes.dex', '-C', work, 'assets');
  run(tool('zipalign'), '-p', '4', at('base.apk'), at('aligned.apk'));

  // Private test key. Retain both files for in-place updates on the same device.
  mkdirSync(keyDir, { recursive: true, mode: 0o700 });
  if (!existsSync(key)) {
    if (!existsSync(pass)) writeFileSync(pass, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
    run(bin('keytool'), '-genkeypair', '-keystore', key, '-storepass:file', pass,
      '-alias', 'pitchpop-test', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000',
      '-dname', 'CN=PitchPop Test');
  }
  sign('sign', '--ks', key, '--ks-pass', 'file:' + pass, '--ks-key-alias', 'pitchpop-test',
    '--v4-signing-enabled', 'false', '--out', at('PitchPop.apk'), at('aligned.apk'));
  sign('verify', '--verbose', '--print-certs', at('PitchPop.apk'));
  run(tool('zipalign'), '-c', '4', at('PitchPop.apk'));
  copyFileSync(at('PitchPop.apk'), output);
  console.log('Built ' + output);
} finally {
  rmSync(work, { recursive: true, force: true });
}
