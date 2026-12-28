/**
 * Regression tests for lint rules that read AutoHotkey v2 strings and comments as code,
 * and for the auto-fix that rewrote backslashes in Windows paths.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AhkCompiler } from '../../src/compiler/ahk-compiler';
import { ClaudeStandardsEngine } from '../../src/core/claude-standards';
import { AutoFixEngine } from '../../src/core/linting/auto-fix-engine';
import { FastSyntaxChecker } from '../../src/core/linting/fast-syntax-checker';
import { AhkAnalyzeTool } from '../../src/tools/ahk-analyze-code';
import { codeLines } from '../../src/utils/ahk-source-text';

const PATHS = [
  '#Requires AutoHotkey v2.0',
  'Settings_SavePath_Image := A_Desktop "\\temp\\screenshots-captures\\"',
  'FileName := A_ScriptDir "\\" FileName',
  'found := RegExMatch(text, "\\r\\n")',
].join('\n');

async function analyze(code: string): Promise<string> {
  const response = await new AhkAnalyzeTool().execute({ code });
  return response.content.map(part => ('text' in part ? part.text : '')).join('\n');
}

function indentation(code: string): Array<[number, string]> {
  return (AhkCompiler.lint(code).data ?? [])
    .filter(d => d.code === 'InconsistentIndentation')
    .map(d => [d.range.start[0], d.message]);
}

// The allowed roots are cached on first use, so set them before any tool runs.
const savedEnv = { ...process.env };
let tmpDir: string;

beforeAll(() => {
  tmpDir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'lint-paths-')));
  process.env.AHK_MCP_ALLOWED_DIRS = tmpDir;
});

afterAll(() => {
  process.env = savedEnv;
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('backslashes in strings', () => {
  it('are not reported as escape sequences', async () => {
    const { errors, warnings } = new FastSyntaxChecker().check(PATHS);
    expect(errors).toEqual([]);
    expect(warnings.filter(w => /escape/i.test(w.message))).toEqual([]);
    expect(await analyze(PATHS)).not.toMatch(/escape quotes/i);
  });

  it('are left alone by auto-fix', async () => {
    const file = path.join(tmpDir, 'paths.ahk');
    fs.writeFileSync(file, PATHS);
    const { errors, warnings } = new FastSyntaxChecker().check(PATHS);
    const result = await new AutoFixEngine().applyFixes(file, [...errors, ...warnings], {
      createBackup: false,
    });
    expect(result.success).toBe(true);
    expect(result.fixedContent).toBe(PATHS);
    expect(fs.readFileSync(file, 'utf-8')).toBe(PATHS);
  });
});

describe('"new" keyword', () => {
  const PROSE = [
    '#Requires AutoHotkey v2.0',
    'SendMode("Input")  ; Recommended for new scripts due to its superior speed and reliability.',
    '/*',
    'Creates new Foo() objects',
    '*/',
    'MsgBox("Press OK for new Item(s)")',
  ].join('\n');

  it('is ignored in comments and strings', async () => {
    expect(await analyze(PROSE)).not.toContain('Remove "new" keyword');
    const rules = new ClaudeStandardsEngine().validateCode(PROSE).map(v => v.rule);
    expect(rules).not.toContain('no_new_keyword');
  });

  it('is still reported in code', async () => {
    const code = '#Requires AutoHotkey v2.0\nx := new Foo("new")  ; new object';
    expect(await analyze(code)).toContain('Remove "new" keyword');
    const violations = new ClaudeStandardsEngine()
      .validateCode(code)
      .filter(v => v.rule === 'no_new_keyword');
    expect(violations.map(v => v.line)).toEqual([2]);
  });
});

describe('indentation', () => {
  it('expects block openers at the outer level', () => {
    const code = [
      'for path in v1Paths {    ; first block',
      '    if FileExist(path) {',
      '        found := path',
      '    } else {',
      '        found := "}"',
      '    }',
      '}',
      'Run(x) {',
      '    return {a: x}',
      '}',
    ].join('\n');
    expect(indentation(code)).toEqual([]);
    expect(indentation(code.replace(/\n/g, '\r\n'))).toEqual([]);
  });

  it('still reports lines that are out of place inside a block', () => {
    const code = ['if ready {', '  x := 1', '    y := 2', '}'].join('\n');
    expect(indentation(code)).toEqual([[2, 'Expected 4 spaces, found 2']]);
  });
});

describe('codeLines', () => {
  it('keeps line numbers and columns', () => {
    const lines = codeLines("a := 'b;c' ; d\n/* x\ny */ z := 1");
    expect(lines).toEqual(["a := '   ' ", '', '     z := 1']);
  });
});
