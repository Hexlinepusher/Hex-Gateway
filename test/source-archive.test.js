import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

test('源码导出排除私有数据并验证内容清单', { timeout: 60_000 }, async (context) => {
  const execute = promisify(execFile);
  const root = fileURLToPath(new URL('../', import.meta.url));
  const trash = join(root, '.docs', 'trashcan');
  await mkdir(trash, { recursive: true });
  const fixture = await mkdtemp(join(trash, 'source-archive-'));
  const credentials = ['fixture-sensitive-value-20261202', 'fixture-account@example.test'];
  const contents = new Map([
    ['.gitignore', 'dist/\n.env\ndata/*\n!data/README.md\n.docs/\n'],
    ['.env', `GATEWAY_API_KEY=${credentials[0]}\n`],
    ['.env.example', 'GATEWAY_API_KEY=\n'],
    ['package.json', '{}\n'],
    ['package-lock.json', '{}\n'],
    ['src/main.js', "export default 'fixture';\n"],
    ['Dockerfile', 'FROM scratch\n'],
    ['compose.yaml', 'services: {}\n'],
    ['README.md', '# Fixture\n'],
    ['data/README.md', '# Data\n'],
    [
      'data/accounts.json',
      JSON.stringify({ accounts: [{ token: credentials[0], email: credentials[1] }] }),
    ],
  ]);
  for (const [relativePath, content] of contents) {
    const path = join(fixture, relativePath);
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, content);
  }
  await cp(join(root, 'scripts'), join(fixture, 'scripts'), { recursive: true });
  await execute('git', ['init', '--quiet', fixture]);
  const environment = {
    ...process.env,
    SOURCE_ARCHIVE_ENTRY: join(fixture, 'scripts', 'Export-SourceArchive.ps1'),
    SOURCE_ARCHIVE_ROOT: fixture,
  };
  const runPowerShell = (command) =>
    execute('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], {
      cwd: fixture,
      env: environment,
      maxBuffer: 1024 * 1024,
    });
  const exportArchive = async () =>
    JSON.parse(
      (await runPowerShell('& $env:SOURCE_ARCHIVE_ENTRY | ConvertTo-Json -Compress')).stdout
    );
  let exported;
  await context.test('相同源码重复导出内容一致，保留两个产物并剥离运行文件', async () => {
    exported = await exportArchive();
    const repeated = await exportArchive();
    assert.notEqual(exported.Archive, repeated.Archive);
    assert.equal(exported.SHA256, repeated.SHA256);
    assert.ok((await readFile(exported.Archive)).length > 0);
    environment.SOURCE_ARCHIVE_PATH = exported.Archive;
    const { stdout } = await runPowerShell(`
      $archive = [IO.Compression.ZipFile]::OpenRead($env:SOURCE_ARCHIVE_PATH)
      try { @($archive.Entries.FullName) | ConvertTo-Json -Compress } finally { $archive.Dispose() }
    `);
    const entries = JSON.parse(stdout);
    assert.equal(entries.length, exported.Files + 1);
    assert.ok(entries.some((name) => name.endsWith('/SOURCE-MANIFEST.json')));
    assert.ok(entries.some((name) => name.endsWith('/scripts/sourceArchive/policy.json')));
    assert.ok(entries.some((name) => name.endsWith('/data/README.md')));
    assert.ok(entries.every((name) => !/\/(?:\.env|\.git|\.docs|dist)(?:\/|$)/.test(name)));
    assert.ok(entries.every((name) => !name.endsWith('/data/accounts.json')));
  });
  await context.test('已知凭证和邮箱混入源码时拒绝导出，错误只定位文件', async () => {
    for (const privateValue of credentials) {
      await writeFile(join(fixture, 'README.md'), privateValue);
      try {
        await assert.rejects(exportArchive(), (error) => {
          assert.match(error.stderr, /README\.md/);
          assert.ok(!error.stderr.includes(privateValue));
          assert.ok(!error.stdout.includes(privateValue));
          return true;
        });
      } finally {
        await writeFile(join(fixture, 'README.md'), contents.get('README.md'));
      }
    }
  });
  await context.test('示例配置存在非空凭证时拒绝导出', async () => {
    await writeFile(join(fixture, '.env.example'), 'GATEWAY_API_KEY=fixture\n');
    try {
      await assert.rejects(exportArchive(), (error) => {
        assert.match(error.stderr, /\.env\.example/);
        return true;
      });
    } finally {
      await writeFile(join(fixture, '.env.example'), contents.get('.env.example'));
    }
  });
  await context.test('源码内容变化后原压缩包无法通过当前清单校验', async () => {
    assert.ok(exported);
    await writeFile(join(fixture, 'src', 'main.js'), "export default 'changed';\n");
    await assert.rejects(
      runPowerShell(`
      $ErrorActionPreference = 'Stop'
      $helperDirectory = Join-Path $env:SOURCE_ARCHIVE_ROOT 'scripts/sourceArchive'
      . (Join-Path $helperDirectory 'Get-SourceArchiveFiles.ps1')
      . (Join-Path $helperDirectory 'Assert-SourceArchive.ps1')
      $policy = Get-Content -LiteralPath (Join-Path $helperDirectory 'policy.json') -Raw | ConvertFrom-Json
      $files = @(Get-SourceArchiveFiles $env:SOURCE_ARCHIVE_ROOT $policy)
      Assert-SourceArchive $env:SOURCE_ARCHIVE_PATH (Split-Path -Leaf $env:SOURCE_ARCHIVE_ROOT) $files
    `),
      (error) => {
        assert.match(error.stderr, /src\/main\.js/);
        return true;
      }
    );
  });
});
