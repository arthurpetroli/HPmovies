import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { fail, run, toolchainEnvironment, toolchainPaths, toolchainRoot } from './android-toolchain.mjs';

// Versions are pinned; no global installations or shell/profile changes.
const archives = {
  java: {
    url: 'https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.21%2B9/OpenJDK17U-jdk_x64_linux_hotspot_17.0.21_9.tar.gz',
    sha256: '8b9b611d917e3dfd8419d3566b5949226f69b052fed7e109c1368add1dfe8711',
    file: 'jdk17.tar.gz',
  },
  tools: {
    url: 'https://dl.google.com/android/repository/commandlinetools-linux-13114758_latest.zip',
    sha256: '7ec965280a073311c339e571cd5de778b9975026cfcbe79f2b1cdcb1e15317ee',
    file: 'cmdline-tools.zip',
  },
};

async function checksum(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function download(archive) {
  const directory = path.join(toolchainRoot, 'downloads');
  await mkdir(directory, { recursive: true });
  const target = path.join(directory, archive.file);
  if (existsSync(target) && await checksum(target) === archive.sha256) return target;
  console.log(`[Android] Baixando ${archive.file} da distribuição oficial.`);
  const response = await fetch(archive.url, { signal: AbortSignal.timeout(300_000) });
  if (!response.ok || !response.body) throw new Error(`Download recusado (${response.status}). Tente novamente.`);
  const partial = `${target}.part`;
  await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
  if (await checksum(partial) !== archive.sha256) {
    await rm(partial, { force: true });
    throw new Error(`Checksum inválido: ${archive.file}. Arquivo descartado.`);
  }
  await rename(partial, target);
  return target;
}

async function setup() {
  const flags = new Set(process.argv.slice(2));
  if ([...flags].some(flag => !['--download-only'].includes(flag))) {
    throw new Error('Opção desconhecida. Use android:setup ou android:setup -- --download-only.');
  }
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    throw new Error('O setup automático atende Linux x64. Instale JDK 17 e Android SDK pelo Android Studio; configure JAVA_HOME e ANDROID_HOME.');
  }
  const paths = toolchainPaths();
  const localJava = path.join(toolchainRoot, 'jdk17');
  if (!paths.javaHome) {
    const javaArchive = await download(archives.java);
    await mkdir(localJava, { recursive: true });
    await run('tar', ['-xzf', javaArchive, '--strip-components=1', '-C', localJava]);
    paths.javaHome = localJava;
  }
  if (!existsSync(paths.sdkManager)) {
    const toolsArchive = await download(archives.tools);
    const stage = path.join(toolchainRoot, 'extract-tools');
    await rm(stage, { recursive: true, force: true });
    await mkdir(stage, { recursive: true });
    // Python's ZIP reader preserves archive layout without requiring unzip.
    await run('python3', ['-c', 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', toolsArchive, stage]);
    const destination = path.join(paths.sdkRoot, 'cmdline-tools', '19.0');
    await mkdir(path.dirname(destination), { recursive: true });
    await rm(destination, { recursive: true, force: true });
    await rename(path.join(stage, 'cmdline-tools'), destination);
    await run('chmod', ['-R', 'u+X', destination]);
    // zipfile does not restore the executable bit on launcher scripts.
    await run('python3', ['-c', 'import pathlib,sys; [p.chmod(p.stat().st_mode | 0o100) for p in pathlib.Path(sys.argv[1]).iterdir() if p.is_file()]', path.join(destination, 'bin')]);
    await rm(stage, { recursive: true, force: true });
  }
  const env = toolchainEnvironment(paths);
  await run('java', ['-version'], { env });
  console.log(`[Android] Ferramentas locais: ${toolchainRoot}`);
  console.log('[Android] Termos Android SDK: https://developer.android.com/studio/terms.html');
  if (flags.has('--download-only')) {
    console.log('[Android] Download concluído. Execute npm run android:setup em um terminal para revisar os termos e instalar o SDK.');
    return;
  }
  if (!process.stdin.isTTY && !existsSync(path.join(paths.sdkRoot, 'licenses', 'android-sdk-license'))) {
    throw new Error('O SDK ainda requer aceite dos termos. Execute npm run android:setup em um terminal interativo e responda aos termos exibidos pelo sdkmanager.');
  }
  // sdkmanager displays the actual agreement and asks for acceptance. Never pipe yes.
  await run(paths.sdkManager, [`--sdk_root=${paths.sdkRoot}`, 'platform-tools', 'platforms;android-35', 'build-tools;35.0.0'], { env });
  console.log('[Android] SDK pronto. Execute npm run android:build para gerar dist/apk/HPmovies.apk.');
}

setup().catch(fail);
