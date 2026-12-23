import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const toolchainRoot = path.join(projectRoot, '.local', 'android-toolchain');

export function toolchainPaths(env = process.env) {
  const localJava = path.join(toolchainRoot, 'jdk17');
  const javaHome = env.JAVA_HOME || (existsSync(path.join(localJava, 'bin', 'java')) ? localJava : undefined);
  const sdkRoot = env.ANDROID_SDK_ROOT || env.ANDROID_HOME || path.join(toolchainRoot, 'sdk');
  return {
    javaHome,
    sdkRoot,
    gradleHome: env.GRADLE_USER_HOME || path.join(toolchainRoot, 'gradle'),
    signingKey: path.join(toolchainRoot, 'debug.keystore'),
    sdkManager: path.join(sdkRoot, 'cmdline-tools', '19.0', 'bin', process.platform === 'win32' ? 'sdkmanager.bat' : 'sdkmanager'),
  };
}

export function toolchainEnvironment(paths, env = process.env) {
  return {
    ...env,
    ...(paths.javaHome ? { JAVA_HOME: paths.javaHome } : {}),
    ANDROID_HOME: paths.sdkRoot,
    ANDROID_SDK_ROOT: paths.sdkRoot,
    ANDROID_USER_HOME: env.ANDROID_USER_HOME || path.join(toolchainRoot, 'android-user'),
    GRADLE_USER_HOME: paths.gradleHome,
    PATH: [paths.javaHome && path.join(paths.javaHome, 'bin'), path.join(paths.sdkRoot, 'platform-tools'), env.PATH].filter(Boolean).join(path.delimiter),
  };
}

export function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: projectRoot, stdio: 'inherit', shell: false, ...options });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${path.basename(command)} encerrou ${signal ? `com sinal ${signal}` : `com código ${code}`}.`));
    });
  });
}

export function fail(error) {
  console.error(`[Android] ${error.message || 'Não foi possível concluir a operação.'}`);
  process.exitCode = 1;
}
