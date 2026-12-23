import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { chmod, copyFile, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { fail, projectRoot, run, toolchainEnvironment, toolchainPaths, toolchainRoot } from './android-toolchain.mjs';

const capture = promisify(execFile);
const root = path.join(projectRoot, '.local', 'android-open-build');
const maven = 'https://dl.google.com/dl/android/maven2';
const artifacts = [
  { file: 'android-all.jar', version: '15-robolectric-12650502', license: 'Apache-2.0',
    url: 'https://repo.maven.apache.org/maven2/org/robolectric/android-all/15-robolectric-12650502/android-all-15-robolectric-12650502.jar',
    sha256: '6c0670454f6fcee9f1b17aa393e81d71bf26e7e6ae7c5777ed3924b062191d5b' },
  { file: 'aapt2.jar', version: '8.9.2-12782657', license: 'Apache-2.0 and bundled notices',
    url: `${maven}/com/android/tools/build/aapt2/8.9.2-12782657/aapt2-8.9.2-12782657-linux.jar`,
    sha256: 'ffb7b7d419c7341dd013f2f87bfb0148f8bff0a2a47c222f54935b3b8f233605',
    pom: `${maven}/com/android/tools/build/aapt2/8.9.2-12782657/aapt2-8.9.2-12782657.pom` },
  { file: 'r8.jar', version: '8.7.18', license: 'BSD-3-Clause, Apache-2.0 and bundled notices',
    url: `${maven}/com/android/tools/r8/8.7.18/r8-8.7.18.jar`,
    sha256: '58366f77067207c39a17d469de7b05701d2877212a9c55201bcb0af43e59e903' },
  { file: 'apksig.jar', version: '8.9.2', license: 'Apache-2.0',
    url: `${maven}/com/android/tools/build/apksig/8.9.2/apksig-8.9.2.jar`,
    sha256: 'c070ed1394629d74641aa0906f60b2ffa1ee77e6366a1f93437f59717b1aeb89' },
];

const jdk = {
  file: 'jdk17.tar.gz',
  url: 'https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.21%2B9/OpenJDK17U-jdk_x64_linux_hotspot_17.0.21_9.tar.gz',
  sha256: '8b9b611d917e3dfd8419d3566b5949226f69b052fed7e109c1368add1dfe8711',
};

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function download(url, target, checksum) {
  if (existsSync(target) && (!checksum || await digest(target) === checksum)) return;
  console.log(`[Android aberto] Baixando ${path.basename(target)} da distribuição oficial.`);
  const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!response.ok || !response.body) throw new Error(`Download recusado (${response.status}). Tente novamente.`);
  const partial = `${target}.part`;
  await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
  if (checksum && await digest(partial) !== checksum) {
    await rm(partial, { force: true });
    throw new Error(`Checksum inválido: ${path.basename(target)}. Arquivo descartado.`);
  }
  await rename(partial, target);
}

export function parseAndroidConfig(source) {
  const result = {};
  for (const key of ['applicationId', 'versionName']) {
    const match = source.match(new RegExp(`\\b${key}\\s+['"]([^'"]+)['"]`));
    if (!match) throw new Error(`Configuração Android ausente: ${key}.`);
    result[key] = match[1];
  }
  for (const key of ['compileSdk', 'minSdk', 'targetSdk', 'versionCode']) {
    const match = source.match(new RegExp(`\\b${key}\\s+(\\d+)`));
    if (!match) throw new Error(`Configuração Android ausente: ${key}.`);
    result[key] = Number(match[1]);
  }
  if (!/^[a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*)+$/.test(result.applicationId)
      || result.compileSdk !== 35 || result.minSdk < 24 || result.minSdk > result.targetSdk
      || result.targetSdk > 35 || result.versionCode < 1) {
    throw new Error('O build aberto atual requer compileSdk 35, minSdk 24+ e targetSdk até 35.');
  }
  return result;
}

async function javaSources(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map(entry => entry.isDirectory()
    ? javaSources(path.join(directory, entry.name))
    : entry.name.endsWith('.java') ? [path.join(directory, entry.name)] : []));
  return files.flat();
}

async function build() {
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    throw new Error('O build aberto automático atende Linux x64. Em outro sistema, use JDK 17/Android SDK e npm run android:build.');
  }
  await mkdir(root, { recursive: true });
  const paths = toolchainPaths();
  if (!paths.javaHome) {
    const downloads = path.join(toolchainRoot, 'downloads');
    await mkdir(downloads, { recursive: true });
    const archive = path.join(downloads, jdk.file);
    await download(jdk.url, archive, jdk.sha256);
    paths.javaHome = path.join(toolchainRoot, 'jdk17');
    await mkdir(paths.javaHome, { recursive: true });
    await run('tar', ['-xzf', archive, '--strip-components=1', '-C', paths.javaHome]);
  }
  const env = toolchainEnvironment(paths);
  await run('java', ['-version'], { env });
  for (const artifact of artifacts) await download(artifact.url, path.join(root, artifact.file), artifact.sha256);
  const licenses = path.join(root, 'licenses');
  await mkdir(licenses, { recursive: true });
  for (const artifact of artifacts) {
    const pom = artifact.pom || artifact.url.replace(/\.jar$/, '.pom');
    await download(pom, path.join(licenses, `${artifact.file}.pom`));
  }
  // POMs identify the source-built AOSP framework and each tool's open license.
  // No Android SDK package, SDK license acceptance or framework class is bundled.
  await run('python3', ['-c',
    'import sys,zipfile,pathlib; r=pathlib.Path(sys.argv[1]); zipfile.ZipFile(r/"aapt2.jar").extractall(r/"aapt2"); (r/"licenses"/"aapt2-NOTICE.txt").write_bytes(zipfile.ZipFile(r/"aapt2.jar").read("NOTICE")); (r/"licenses"/"r8-LICENSE.txt").write_bytes(zipfile.ZipFile(r/"r8.jar").read("LICENSE"))', root]);
  await writeFile(path.join(licenses, 'artifacts.json'), `${JSON.stringify(artifacts, null, 2)}\n`);
  const aapt = path.join(root, 'aapt2', 'aapt2');
  await chmod(aapt, 0o755);
  const config = parseAndroidConfig(await readFile(path.join(projectRoot, 'android', 'app', 'build.gradle'), 'utf8'));
  const work = await mkdtemp(path.join(root, 'work-'));
  try {
    const generated = path.join(work, 'generated');
    const classes = path.join(work, 'classes');
    const signer = path.join(work, 'signer');
    const policy = path.join(work, 'policy');
    await Promise.all([generated, classes, signer, policy].map(directory => mkdir(directory)));
    await run('javac', ['-d', policy,
      path.join(projectRoot, 'android', 'app', 'src', 'main', 'java', 'br', 'com', 'hpmovies', 'OriginPolicy.java'),
      path.join(projectRoot, 'android', 'tests', 'br', 'com', 'hpmovies', 'OriginPolicyTest.java')], { env });
    await run('java', ['-cp', policy, 'br.com.hpmovies.OriginPolicyTest'], { env });
    const packer = path.join(projectRoot, 'scripts', 'android-open', 'package.py');
    const manifest = path.join(work, 'AndroidManifest.xml');
    await run('python3', [packer, 'manifest', path.join(projectRoot, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), manifest, config.applicationId]);
    const resources = path.join(work, 'resources.zip');
    await run(aapt, ['compile', '--dir', path.join(projectRoot, 'android', 'app', 'src', 'main', 'res'), '-o', resources]);
    const resourceApk = path.join(work, 'resources.apk');
    const framework = path.join(root, 'android-all.jar');
    await run(aapt, ['link', '-o', resourceApk, '-I', framework, '--manifest', manifest, '--java', generated,
      '--min-sdk-version', String(config.minSdk), '--target-sdk-version', String(config.targetSdk),
      '--version-code', String(config.versionCode), '--version-name', config.versionName, resources]);
    const sources = [...await javaSources(path.join(projectRoot, 'android', 'app', 'src', 'main', 'java')), ...await javaSources(generated)];
    await run('javac', ['--release', '8', '-Xlint:deprecation', '-cp', framework, '-d', classes, ...sources], { env });
    const classJar = path.join(work, 'classes.jar');
    await run('jar', ['cf', classJar, '-C', classes, '.'], { env });
    await run('java', ['-cp', path.join(root, 'r8.jar'), 'com.android.tools.r8.D8', '--min-api', String(config.minSdk), '--lib', framework, '--output', work, classJar], { env });
    const unsigned = path.join(work, 'unsigned.apk');
    await run('python3', [packer, 'package', resourceApk, path.join(work, 'classes.dex'), unsigned]);
    if (!existsSync(paths.signingKey)) {
      await mkdir(path.dirname(paths.signingKey), { recursive: true });
      await run('keytool', ['-genkeypair', '-keystore', paths.signingKey, '-storepass', 'android', '-alias', 'androiddebugkey', '-keypass', 'android', '-dname', 'CN=HPmovies Local, O=HPmovies, C=BR', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-noprompt'], { env });
    }
    await chmod(paths.signingKey, 0o600);
    const apksig = path.join(root, 'apksig.jar');
    await run('javac', ['-cp', apksig, '-d', signer, path.join(projectRoot, 'scripts', 'android-open', 'SignApk.java')], { env });
    const signed = path.join(work, 'HPmovies.apk');
    const signatures = await capture('java', ['-cp', `${apksig}${path.delimiter}${signer}`, 'SignApk', paths.signingKey, unsigned, signed, String(config.minSdk)], { env });
    console.log(signatures.stdout.trim());
    await run('python3', [packer, 'verify', signed]);
    const badging = (await capture(aapt, ['dump', 'badging', signed])).stdout;
    for (const expected of [`name='${config.applicationId}'`, `versionCode='${config.versionCode}'`, `minSdkVersion:'${config.minSdk}'`, `targetSdkVersion:'${config.targetSdk}'`, 'leanback-launchable-activity:', "uses-feature-not-required: name='android.hardware.touchscreen'"]) {
      if (!badging.includes(expected)) throw new Error('Manifest compilado diverge da configuração Android.');
    }
    const xmltree = (await capture(aapt, ['dump', 'xmltree', signed, '--file', 'AndroidManifest.xml'])).stdout;
    if (!xmltree.includes('debuggable(0x0101000f)=false') || !xmltree.includes('hardwareAccelerated(0x010102d3)=true')) {
      throw new Error('Manifest compilado precisa desativar depuração e habilitar aceleração de vídeo.');
    }
    const output = path.join(projectRoot, 'dist', 'apk');
    await mkdir(output, { recursive: true });
    const apk = path.join(output, 'HPmovies.apk');
    await copyFile(signed, apk);
    const sha256 = await digest(apk);
    const bytes = (await stat(apk)).size;
    await writeFile(path.join(output, 'HPmovies.apk.sha256'), `${sha256}  HPmovies.apk\n`);
    await writeFile(path.join(output, 'HPmovies.manifest.txt'), badging);
    await writeFile(path.join(output, 'HPmovies.manifest.xmltree.txt'), xmltree);
    await writeFile(path.join(output, 'HPmovies.build.json'), `${JSON.stringify({ pipeline: 'open-aosp', config, sha256, bytes, signatures: signatures.stdout.trim(), checks: ['origin-policy-jvm', 'javac', 'aapt2', 'd8', 'apksig', 'zip-alignment', 'compiled-manifest'], androidLint: 'not-run-sdk-not-installed', devicePlayback: 'not-tested', artifacts }, null, 2)}\n`);
    console.log(`[Android aberto] APK gerado: ${apk} (${bytes} bytes). SHA-256: ${sha256}`);
    console.log('[Android aberto] Preserve .local/android-toolchain/debug.keystore para atualizar o APK.');
    console.log('[Android aberto] Build/assinatura aprovados. Android lintDebug e reprodução em aparelho exigem verificações separadas.');
  } finally { await rm(work, { recursive: true, force: true }); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) build().catch(fail);
