import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { run, toolchainEnvironment, toolchainPaths, toolchainRoot } from '../scripts/android-toolchain.mjs';
import { parseAndroidConfig } from '../scripts/build-android-open.mjs';

const execFileAsync = promisify(execFile);

describe('local Android build tools', () => {
  it('uses explicitly configured Java and SDK without changing the process environment', () => {
    const input = { JAVA_HOME: '/custom/java', ANDROID_HOME: '/custom/sdk', PATH: '/custom/bin', GRADLE_USER_HOME: '/custom/gradle' };
    const paths = toolchainPaths(input);
    const env = toolchainEnvironment(paths, input);
    expect(paths.javaHome).toBe('/custom/java');
    expect(paths.sdkRoot).toBe('/custom/sdk');
    expect(paths.gradleHome).toBe('/custom/gradle');
    expect(env.ANDROID_SDK_ROOT).toBe('/custom/sdk');
    expect(env.PATH.split(path.delimiter)).toEqual([path.join('/custom/java', 'bin'), path.join('/custom/sdk', 'platform-tools'), '/custom/bin']);
    expect(input.PATH).toBe('/custom/bin');
  });

  it('keeps SDK, Gradle cache and signing key private to the project by default', () => {
    const paths = toolchainPaths({});
    expect(paths.sdkRoot).toBe(path.join(toolchainRoot, 'sdk'));
    expect(paths.gradleHome).toBe(path.join(toolchainRoot, 'gradle'));
    expect(paths.signingKey).toBe(path.join(toolchainRoot, 'debug.keystore'));
    expect(paths.sdkManager).toContain(path.join('cmdline-tools', '19.0', 'bin'));
  });

  it('prefers ANDROID_SDK_ROOT over the compatibility variable', () => {
    expect(toolchainPaths({ ANDROID_SDK_ROOT: '/selected', ANDROID_HOME: '/other' }).sdkRoot).toBe('/selected');
  });

  it('propagates a failed build command instead of reporting success', async () => {
    await expect(run(process.execPath, ['-e', 'process.exit(7)'], { stdio: 'ignore' })).rejects.toThrow('código 7');
  });

  it('reports missing SDK with a concrete setup command before generating a key or APK', async () => {
    const script = fileURLToPath(new URL('../scripts/build-android.mjs', import.meta.url));
    try {
      await execFileAsync(process.execPath, [script], { env: { ...process.env, ANDROID_SDK_ROOT: '/missing-hpmovies-test-sdk' } });
      expect.fail('The missing SDK should stop the build.');
    } catch (error) {
      expect((error as { stderr: string }).stderr).toContain('Execute npm run android:setup');
    }
  });

  it('reads the Android app settings for both packaging routes and rejects an unsupported framework', () => {
    const settings = "applicationId 'br.com.hpmovies' versionName '1.0.0' compileSdk 35 minSdk 24 targetSdk 35 versionCode 1";
    expect(parseAndroidConfig(settings)).toEqual({ applicationId: 'br.com.hpmovies', versionName: '1.0.0', compileSdk: 35, minSdk: 24, targetSdk: 35, versionCode: 1 });
    expect(() => parseAndroidConfig(settings.replace('compileSdk 35', 'compileSdk 36'))).toThrow('compileSdk 35');
    expect(() => parseAndroidConfig(settings.replace('minSdk 24', 'minSdk 22'))).toThrow('minSdk 24+');
  });
});
