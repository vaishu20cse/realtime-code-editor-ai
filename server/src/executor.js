import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MAX_CODE_SIZE = 50_000;
const MAX_INPUT_SIZE = 10_000;
const MAX_OUTPUT_SIZE = 30_000;

function runProcess(command, args, { cwd, input = '', timeoutMs = 4000 } = {}) {
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(command, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const collect = (target) => (chunk) => {
      if (target === 'out' && stdout.length < MAX_OUTPUT_SIZE) stdout += chunk.toString();
      if (target === 'err' && stderr.length < MAX_OUTPUT_SIZE) stderr += chunk.toString();
    };
    child.stdout.on('data', collect('out'));
    child.stderr.on('data', collect('err'));
    child.on('error', (error) => { stderr += error.message; });
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.on('close', (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode: exitCode ?? 1, stdout: stdout.slice(0, MAX_OUTPUT_SIZE),
        stderr: timedOut ? `${stderr}\nExecution timed out after ${timeoutMs} ms.`.trim() : stderr.slice(0, MAX_OUTPUT_SIZE),
        timedOut, durationMs: Math.round(performance.now() - started) });
    });
    child.stdin.end(input);
  });
}

export async function executeCode({ language, code, stdin = '', timeoutMs } = {}) {
  if (!['python', 'cpp', 'java'].includes(language)) throw Object.assign(new Error('Unsupported language'), { status: 400 });
  if (typeof code !== 'string' || !code.trim()) throw Object.assign(new Error('Code is required'), { status: 400 });
  if (code.length > MAX_CODE_SIZE) throw Object.assign(new Error('Code exceeds the 50 KB limit'), { status: 413 });
  if (String(stdin).length > MAX_INPUT_SIZE) throw Object.assign(new Error('Input exceeds the 10 KB limit'), { status: 413 });

  const workspace = await mkdtemp(join(tmpdir(), 'codecollab-'));
  const limit = Math.min(Number(timeoutMs) || Number(process.env.EXECUTION_TIMEOUT_MS) || 4000, 10_000);
  try {
    let result;
    if (language === 'python') {
      await writeFile(join(workspace, 'main.py'), code);
      result = await runProcess('python3', ['-I', 'main.py'], { cwd: workspace, input: stdin, timeoutMs: limit });
    } else if (language === 'cpp') {
      await writeFile(join(workspace, 'main.cpp'), code);
      const compile = await runProcess('g++', ['-std=c++17', '-O2', '-Wall', 'main.cpp', '-o', 'main'], { cwd: workspace, timeoutMs: limit });
      if (compile.exitCode !== 0) return { ...compile, stage: 'compile', success: false };
      result = await runProcess(join(workspace, 'main'), [], { cwd: workspace, input: stdin, timeoutMs: limit });
    } else {
      await writeFile(join(workspace, 'Main.java'), code);
      const compile = await runProcess('javac', ['Main.java'], { cwd: workspace, timeoutMs: limit });
      if (compile.exitCode !== 0) return { ...compile, stage: 'compile', success: false };
      result = await runProcess('java', ['-Xmx64m', '-cp', workspace, 'Main'], { cwd: workspace, input: stdin, timeoutMs: limit });
    }
    return { ...result, stage: 'run', success: result.exitCode === 0 && !result.timedOut };
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}
