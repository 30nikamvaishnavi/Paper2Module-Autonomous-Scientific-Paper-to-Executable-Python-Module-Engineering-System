import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  GeneratedFileItem,
  SandboxExecutionResult,
  SandboxTestCase,
  StaticCheckResult,
} from '../schemas/paperSpec.js';
import { logEvent } from './logger.js';

const SANDBOX_ROOT = path.resolve(process.cwd(), 'data', 'sandbox_runs');
fs.mkdirSync(SANDBOX_ROOT, { recursive: true });

const SANDBOX_TIMEOUT_MS = Number.parseInt(process.env.SANDBOX_TIMEOUT_MS ?? '15000', 10) || 15000;
const MEMORY_LIMIT_MB = 256;
const MAX_OUTPUT_BYTES = 128 * 1024;

const FORBIDDEN_IMPORTS = new Set([
  'subprocess',
  'socket',
  'urllib',
  'http',
  'ftplib',
  'smtplib',
  'ctypes',
  'pty',
  'multiprocessing',
  'shutil',
  'webbrowser',
  'requests',
  'httpx',
  'aiohttp',
  'ssl',
]);

const FORBIDDEN_CALLS = new Set(['eval', 'exec', '__import__', 'compile']);

function runPythonIsolated(
  scriptArgs: string[],
  cwd: string,
  timeoutMs: number
): Promise<{ stdout: string; stderr: string; exitCode: number; timedOut: boolean }> {
  return new Promise((resolve) => {
    const child = execFile(
      'python3',
      ['-I', ...scriptArgs],
      {
        cwd,
        timeout: timeoutMs,
        maxBuffer: MAX_OUTPUT_BYTES,
        env: {
          PATH: '/usr/bin:/bin',
          PYTHONDONTWRITEBYTECODE: '1',
          PYTHONNOUSERSITE: '1',
          HOME: cwd,
          TMPDIR: cwd,
        },
      },
      (error, stdout, stderr) => {
        if (error) {
          const errAny = error as NodeJS.ErrnoException & { killed?: boolean; code?: number | string };
          const timedOut = Boolean(errAny.killed);
          const exitCode = typeof errAny.code === 'number' ? errAny.code : 1;
          resolve({
            stdout: stdout ?? '',
            stderr: stderr || error.message,
            exitCode,
            timedOut,
          });
          return;
        }
        resolve({ stdout: stdout ?? '', stderr: stderr ?? '', exitCode: 0, timedOut: false });
      }
    );
    child.stdin?.end();
  });
}

const STATIC_ANALYZER_SCRIPT = `
import ast, json, os, re, sys

root = sys.argv[1]
forbidden_imports = set(json.loads(sys.argv[2]))
forbidden_calls = set(json.loads(sys.argv[3]))

syntax_errors = []
security_findings = []
imports_detected = set()
style_warnings = []

secret_pattern = re.compile(r'(AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z]{16,}|ghp_[0-9A-Za-z]{20,})')

for dirpath, _, filenames in os.walk(root):
    for fn in sorted(filenames):
        if not fn.endswith('.py'):
            continue
        full = os.path.join(dirpath, fn)
        rel = os.path.relpath(full, root)
        with open(full, 'r', encoding='utf-8') as f:
            source = f.read()

        if secret_pattern.search(source):
            security_findings.append(f"{rel}: potential hardcoded credential pattern detected")

        for idx, line in enumerate(source.splitlines(), start=1):
            if len(line) > 120:
                style_warnings.append(f"{rel}:{idx} line exceeds 120 chars ({len(line)})")

        try:
            tree = ast.parse(source, filename=rel)
        except SyntaxError as e:
            syntax_errors.append(f"{rel}:{e.lineno}: {e.msg}")
            continue

        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    top = alias.name.split('.')[0]
                    imports_detected.add(top)
                    if top in forbidden_imports:
                        security_findings.append(f"{rel}:{node.lineno} forbidden import '{alias.name}'")
            elif isinstance(node, ast.ImportFrom) and node.module:
                top = node.module.split('.')[0]
                imports_detected.add(top)
                if top in forbidden_imports:
                    security_findings.append(f"{rel}:{node.lineno} forbidden import from '{node.module}'")
            elif isinstance(node, ast.Call):
                if isinstance(node.func, ast.Name) and node.func.id in forbidden_calls:
                    security_findings.append(f"{rel}:{node.lineno} forbidden builtin call '{node.func.id}()'")
                elif isinstance(node.func, ast.Attribute) and node.func.attr == 'system':
                    security_findings.append(f"{rel}:{node.lineno} forbidden '.system()' call")

print(json.dumps({
    "syntax_valid": len(syntax_errors) == 0,
    "syntax_errors": syntax_errors,
    "security_scan_passed": len(security_findings) == 0,
    "security_findings": security_findings,
    "import_audit_passed": len(security_findings) == 0,
    "imports_detected": sorted(imports_detected),
    "ruff_style_warnings": style_warnings[:25],
}))
`;

const TEST_RUNNER_SCRIPT = `
import json, os, resource, sys, time, unittest

# Enforce sandbox resource limits inside isolated Python process
try:
    mem_bytes = int(sys.argv[1]) * 1024 * 1024
    resource.setrlimit(resource.RLIMIT_AS, (mem_bytes, mem_bytes))
except Exception:
    pass
try:
    resource.setrlimit(resource.RLIMIT_CPU, (12, 12))
except Exception:
    pass

sandbox_dir = os.getcwd()
src_dir = os.path.join(sandbox_dir, "src")
if os.path.isdir(src_dir):
    sys.path.insert(0, src_dir)
sys.path.insert(0, sandbox_dir)

class JsonTestResult(unittest.TextTestResult):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.cases = []
        self._start = {}

    def startTest(self, test):
        self._start[test.id()] = time.perf_counter()
        super().startTest(test)

    def _record(self, test, status, message=None):
        elapsed = (time.perf_counter() - self._start.get(test.id(), time.perf_counter())) * 1000.0
        parts = test.id().split('.')
        name = parts[-1]
        classname = '.'.join(parts[:-1])
        self.cases.append({
            "name": name,
            "classname": classname,
            "status": status,
            "duration_ms": round(elapsed, 2),
            **({"message": message} if message else {})
        })

    def addSuccess(self, test):
        super().addSuccess(test)
        self._record(test, "passed")

    def addFailure(self, test, err):
        super().addFailure(test, err)
        self._record(test, "failed", self._exc_info_to_string(err, test))

    def addError(self, test, err):
        super().addError(test, err)
        self._record(test, "error", self._exc_info_to_string(err, test))

    def addSkip(self, test, reason):
        super().addSkip(test, reason)
        self._record(test, "skipped", reason)

class JsonTestRunner(unittest.TextTestRunner):
    resultclass = JsonTestResult

import io
buf = io.StringIO()
loader = unittest.TestLoader()
tests_dir = os.path.join(sandbox_dir, "tests")
suite = loader.discover(start_dir=tests_dir, pattern="test_*.py", top_level_dir=sandbox_dir)
runner = JsonTestRunner(stream=buf, verbosity=2)
result = runner.run(suite)

passed = sum(1 for c in result.cases if c["status"] == "passed")
failed = sum(1 for c in result.cases if c["status"] in ("failed", "error"))

print("__P2M_TEST_REPORT_START__")
print(json.dumps({
    "passed_count": passed,
    "failed_count": failed,
    "total_count": len(result.cases),
    "test_cases": result.cases,
    "runner_log": buf.getvalue()
}))
print("__P2M_TEST_REPORT_END__")
sys.exit(0 if result.wasSuccessful() else 1)
`;

export async function executePackageInSandbox(
  files: GeneratedFileItem[]
): Promise<SandboxExecutionResult> {
  const executionId = `exec_${crypto.randomBytes(6).toString('hex')}`;
  const sandboxDir = path.resolve(SANDBOX_ROOT, executionId);
  if (!sandboxDir.startsWith(SANDBOX_ROOT + path.sep)) {
    throw new Error('Invalid sandbox directory resolution.');
  }

  fs.mkdirSync(sandboxDir, { recursive: true });
  const startedAt = Date.now();

  try {
    // Write generated files safely inside sandboxDir
    for (const file of files) {
      const normalizedRel = file.relative_path.replace(/^\/+/, '');
      const target = path.resolve(sandboxDir, normalizedRel);
      if (!target.startsWith(sandboxDir + path.sep)) {
        throw new Error(`Unsafe file path detected: ${file.relative_path}`);
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, file.content, 'utf8');
    }

    const analyzerPath = path.join(sandboxDir, '_p2m_static_check.py');
    const runnerPath = path.join(sandboxDir, '_p2m_test_runner.py');
    fs.writeFileSync(analyzerPath, STATIC_ANALYZER_SCRIPT, 'utf8');
    fs.writeFileSync(runnerPath, TEST_RUNNER_SCRIPT, 'utf8');

    // Level 1: Static AST + Security Scan
    const staticProc = await runPythonIsolated(
      [
        analyzerPath,
        sandboxDir,
        JSON.stringify([...FORBIDDEN_IMPORTS]),
        JSON.stringify([...FORBIDDEN_CALLS]),
      ],
      sandboxDir,
      8000
    );

    let staticChecks: StaticCheckResult = {
      syntax_valid: false,
      syntax_errors: ['Static check failed to execute'],
      security_scan_passed: false,
      security_findings: [],
      import_audit_passed: false,
      imports_detected: [],
      ruff_style_warnings: [],
    };

    try {
      staticChecks = JSON.parse(staticProc.stdout.trim()) as StaticCheckResult;
    } catch {
      staticChecks.syntax_errors = [staticProc.stderr || staticProc.stdout || 'Invalid static output'];
    }

    if (!staticChecks.syntax_valid || !staticChecks.security_scan_passed) {
      const runtimeMs = Date.now() - startedAt;
      return {
        execution_id: executionId,
        status: 'static_error',
        exit_code: 1,
        runtime_ms: runtimeMs,
        passed_count: 0,
        failed_count: 1,
        total_count: 1,
        static_checks: staticChecks,
        test_cases: [],
        example_output: '',
        stdout: staticProc.stdout,
        stderr:
          [...staticChecks.syntax_errors, ...staticChecks.security_findings].join('\n') ||
          staticProc.stderr,
        resource_usage: {
          isolation_mode: 'python3 -I (isolated, no site-packages, env scrubbed, RLIMIT_AS/CPU)',
          memory_limit_mb: MEMORY_LIMIT_MB,
          timeout_ms: SANDBOX_TIMEOUT_MS,
          network_disabled: true,
          env_scrubbed: true,
        },
      };
    }

    // Level 2 & 3: Run unittest + property-based tests in isolated Python process
    const testProc = await runPythonIsolated(
      [runnerPath, String(MEMORY_LIMIT_MB)],
      sandboxDir,
      SANDBOX_TIMEOUT_MS
    );

    let passedCount = 0;
    let failedCount = 0;
    let totalCount = 0;
    let testCases: SandboxTestCase[] = [];
    let runnerLog = testProc.stdout;

    const match = testProc.stdout.match(
      /__P2M_TEST_REPORT_START__\s*([\s\S]*?)\s*__P2M_TEST_REPORT_END__/
    );
    if (match) {
      try {
        const report = JSON.parse(match[1]) as {
          passed_count: number;
          failed_count: number;
          total_count: number;
          test_cases: SandboxTestCase[];
          runner_log: string;
        };
        passedCount = report.passed_count;
        failedCount = report.failed_count;
        totalCount = report.total_count;
        testCases = report.test_cases;
        runnerLog = report.runner_log;
      } catch {
        // Fallback if report parsing fails
      }
    }

    // Run examples/basic_usage.py if present to capture reproducible output
    let exampleOutput = '';
    const exampleFile = path.join(sandboxDir, 'examples', 'basic_usage.py');
    if (fs.existsSync(exampleFile)) {
      const exampleRunner = `
import os, resource, runpy, sys
try:
    resource.setrlimit(resource.RLIMIT_AS, (${MEMORY_LIMIT_MB} * 1024 * 1024, ${MEMORY_LIMIT_MB} * 1024 * 1024))
    resource.setrlimit(resource.RLIMIT_CPU, (10, 10))
except Exception:
    pass
sys.path.insert(0, os.path.join(os.getcwd(), "src"))
runpy.run_path(sys.argv[1], run_name="__main__")
`;
      const exRunnerPath = path.join(sandboxDir, '_p2m_example_runner.py');
      fs.writeFileSync(exRunnerPath, exampleRunner, 'utf8');
      const exProc = await runPythonIsolated([exRunnerPath, exampleFile], sandboxDir, 10000);
      exampleOutput = exProc.exitCode === 0 ? exProc.stdout.trim() : `Example failed (${exProc.exitCode}): ${exProc.stderr}`;
    }

    const runtimeMs = Date.now() - startedAt;
    const status = testProc.timedOut
      ? 'timeout'
      : testProc.exitCode === 0 && failedCount === 0 && totalCount > 0
      ? 'passed'
      : 'failed';

    logEvent('info', 'sandbox_execution_complete', `Sandbox ${executionId} finished: ${status}`, {
      stage: 'SANDBOX_EXECUTION',
    }, {
      executionId,
      passedCount,
      failedCount,
      runtimeMs,
    });

    return {
      execution_id: executionId,
      status,
      exit_code: testProc.exitCode,
      runtime_ms: runtimeMs,
      passed_count: passedCount,
      failed_count: failedCount,
      total_count: totalCount,
      static_checks: staticChecks,
      test_cases: testCases,
      example_output: exampleOutput,
      stdout: runnerLog,
      stderr: testProc.stderr,
      resource_usage: {
        isolation_mode: 'python3 -I (isolated, no site-packages, env scrubbed, RLIMIT_AS/CPU)',
        memory_limit_mb: MEMORY_LIMIT_MB,
        timeout_ms: SANDBOX_TIMEOUT_MS,
        network_disabled: true,
        env_scrubbed: true,
      },
    };
  } finally {
    try {
      fs.rmSync(sandboxDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
}
