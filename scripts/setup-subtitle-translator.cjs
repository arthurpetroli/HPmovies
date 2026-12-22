'use strict';

// Runs the Python installer with whichever Python 3 this system has. On Windows,
// `python3` usually resolves to the Microsoft Store placeholder.
const { spawnSync } = require('node:child_process');
const { existsSync, readdirSync } = require('node:fs');
const { join } = require('node:path');

function candidates() {
  if (process.platform !== 'win32') return [['python3'], ['python']];
  const root = join(process.env.LOCALAPPDATA || '', 'Programs', 'Python');
  const installed = existsSync(root)
    ? readdirSync(root).filter(name => /^Python3\d+$/.test(name)).sort((a, b) => Number(b.slice(6)) - Number(a.slice(6))).map(name => [join(root, name, 'python.exe')])
    : [];
  return [['py', '-3'], [join(root, 'Launcher', 'py.exe'), '-3'], ['python'], ...installed];
}

const python = candidates().find(([command, ...args]) => spawnSync(command, [...args, '-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)'], { stdio: 'ignore' }).status === 0);
if (!python) {
  console.error('Python 3.9 ou mais novo não foi encontrado. No Windows: winget install Python.Python.3.12');
  process.exit(1);
}
const [command, ...args] = python;
process.exit(spawnSync(command, [...args, join(__dirname, 'setup-subtitle-translator.py')], { stdio: 'inherit' }).status ?? 1);
