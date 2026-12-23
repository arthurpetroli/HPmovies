import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fail, projectRoot, run, toolchainEnvironment, toolchainPaths, toolchainRoot } from './android-toolchain.mjs';
import { parseAndroidConfig } from './build-android-open.mjs';

const capture = promisify(execFile);

async function build() {
  const paths = toolchainPaths();
  const env = toolchainEnvironment(paths);
  const buildTools = path.join(paths.sdkRoot, 'build-tools', '35.0.0');
  for (const required of [path.join(paths.sdkRoot, 'platforms', 'android-35', 'android.jar'), buildTools]) {
    if (!existsSync(required)) throw new Error('Android SDK 35 ausente. Execute npm run android:setup em um terminal antes de compilar.');
  }
  try { await run('java', ['-version'], { env }); }
  catch { throw new Error('JDK 17 ausente ou inválido. Execute npm run android:setup ou configure JAVA_HOME.'); }
  const testClasses = await mkdtemp(path.join(tmpdir(), 'hpmovies-android-policy-'));
  try {
    await run('javac', ['-d', testClasses,
      path.join(projectRoot, 'android', 'app', 'src', 'main', 'java', 'br', 'com', 'hpmovies', 'OriginPolicy.java'),
      path.join(projectRoot, 'android', 'tests', 'br', 'com', 'hpmovies', 'OriginPolicyTest.java')], { env });
    await run('java', ['-cp', testClasses, 'br.com.hpmovies.OriginPolicyTest'], { env });
  } finally { await rm(testClasses, { recursive: true, force: true }); }
  await mkdir(toolchainRoot, { recursive: true });
  if (!existsSync(paths.signingKey)) {
    console.log('[Android] Criando chave local para instalação pessoal. Preserve .local/android-toolchain/debug.keystore para atualizar o APK.');
    await run('keytool', ['-genkeypair', '-keystore', paths.signingKey, '-storepass', 'android', '-alias', 'androiddebugkey', '-keypass', 'android', '-dname', 'CN=HPmovies Local, O=HPmovies, C=BR', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-noprompt'], { env });
  }
  if (process.platform !== 'win32') await chmod(paths.signingKey, 0o600);
  const androidDirectory = path.join(projectRoot, 'android');
  const windows = process.platform === 'win32';
  await run(windows ? 'cmd.exe' : 'sh', windows
    ? ['/d', '/s', '/c', 'gradlew.bat --no-daemon --console=plain assembleDebug lintDebug']
    : ['./gradlew', '--no-daemon', '--console=plain', 'assembleDebug', 'lintDebug'], { cwd: androidDirectory, env });
  const source = path.join(androidDirectory, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
  const signatures = (await capture('java', ['-jar', path.join(buildTools, 'lib', 'apksigner.jar'), 'verify', '--verbose', '--print-certs', source], { env })).stdout;
  console.log(signatures.trim());
  await run('python3', [path.join(projectRoot, 'scripts', 'android-open', 'package.py'), 'verify', source]);
  const aapt = path.join(buildTools, windows ? 'aapt2.exe' : 'aapt2');
  const badging = (await capture(aapt, ['dump', 'badging', source])).stdout;
  const xmltree = (await capture(aapt, ['dump', 'xmltree', source, '--file', 'AndroidManifest.xml'])).stdout;
  if (!xmltree.includes('debuggable(0x0101000f)=false') || !xmltree.includes('hardwareAccelerated(0x010102d3)=true')) {
    throw new Error('Manifest compilado precisa desativar depuração e habilitar aceleração de vídeo.');
  }
  const destination = path.join(projectRoot, 'dist', 'apk');
  await mkdir(destination, { recursive: true });
  const apk = path.join(destination, 'HPmovies.apk');
  await copyFile(source, apk);
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(apk)) hash.update(chunk);
  const digest = hash.digest('hex');
  await writeFile(path.join(destination, 'HPmovies.apk.sha256'), `${digest}  HPmovies.apk\n`);
  const config = parseAndroidConfig(await readFile(path.join(androidDirectory, 'app', 'build.gradle'), 'utf8'));
  const bytes = (await stat(apk)).size;
  await writeFile(path.join(destination, 'HPmovies.manifest.txt'), badging);
  await writeFile(path.join(destination, 'HPmovies.manifest.xmltree.txt'), xmltree);
  await writeFile(path.join(destination, 'HPmovies.build.json'), `${JSON.stringify({ pipeline: 'gradle', config, sha256: digest, bytes, signatures: signatures.trim(), checks: ['origin-policy-jvm', 'assembleDebug', 'lintDebug', 'apksigner', 'zip-alignment', 'compiled-manifest'], androidLint: 'passed', devicePlayback: 'not-tested' }, null, 2)}\n`);
  console.log(`[Android] APK gerado: ${apk} (${bytes} bytes)`);
  console.log(`[Android] SHA-256: ${digest}`);
}

build().catch(fail);
