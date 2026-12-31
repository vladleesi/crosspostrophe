import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/crosspostrophe.mjs', import.meta.url));

/** Runs the command as a shell would. `said` resolves with the output once it holds the pattern. */
function run(flags, env = {}) {
    const child = spawn(process.execPath, [BIN, ...flags], { env: { ...process.env, PORT: '', HOST: '', ...env } });
    let output = '';
    let errors = '';
    const ended = new Promise(resolve => child.on('close', code => resolve({ code, output, errors })));
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { errors += chunk; });
    const said = pattern => new Promise((resolve, reject) => {
        child.stdout.on('data', () => { const match = pattern.exec(output); if (match) resolve(match); });
        ended.then(() => reject(new Error(`It stopped before it said ${pattern}. ${errors}`)));
    });
    return { child, ended, said };
}

test('--help names every option, and a wrong command, option or port explains itself', async () => {
    const help = run(['--help']);
    const [text] = await help.said(/[\s\S]*--help +Show/);
    for (const name of ['crosspostrophe mcp', '--port', '--host', '--no-links', '--local-links', '--version']) assert.ok(text.includes(name), name);
    assert.equal((await help.ended).code, 0);

    const wrong = [[['serve'], /Unknown command: serve\./], [['mcp', 'more'], /Unknown command: mcp more\./], [['--prot', '1'], /--prot/], [['--port', 'abc'], /number from 0 to 65535/], [['--port', '70000'], /number from 0 to 65535/]];
    await Promise.all(wrong.map(async ([flags, message]) => {
        const { code, errors } = await run(flags).ended;
        assert.equal(code, 1, flags.join(' '));
        assert.match(errors, message);
        assert.doesNotMatch(errors, /\n\s+at /, 'A stack trace is no explanation.');
    }));
});

test('--version prints the version alone, so a script can read it', async () => {
    const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
    await Promise.all([['--version'], ['-v'], ['mcp', '--version']].map(async flags => {
        const { code, output, errors } = await run(flags).ended;
        assert.deepEqual({ code, output: output.trim(), errors }, { code: 0, output: version, errors: '' }, flags.join(' '));
    }));
});

test('starts the page where it is told to, and stops when asked', async () => {
    const page = run(['--port', '0']);
    const [, address] = await page.said(/running at (http:\/\/localhost:\d+\/)/);
    const answer = await fetch(address);
    assert.equal(answer.status, 200);
    assert.match(await answer.text(), /<title>crosspostrophe/);
    page.child.kill('SIGTERM');
    const { code } = await page.ended;
    // Windows has no signals, so there it ends without a code of its own.
    if (process.platform !== 'win32') assert.equal(code, 0);
});

test('an empty address in the environment never opens the page to the network', async () => {
    const page = run([], { HOST: '', PORT: '0' });
    await page.said(/running at http:\/\/localhost:\d+\//);
    page.child.kill();
    await page.ended;
});

test('names the port when another program holds it, and reads it from the environment', async () => {
    const other = createServer();
    await new Promise(resolve => other.listen(0, '127.0.0.1', resolve));
    const { port } = other.address();
    const { code, errors } = await run([], { PORT: String(port) }).ended;
    other.close();
    assert.equal(code, 1);
    assert.match(errors, new RegExp(`Port ${port} is already in use\\. Choose another one with --port\\.`));
});
