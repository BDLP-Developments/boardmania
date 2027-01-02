// Asks Cloudflare if the token for previews may upload the page, without putting anything online:
// node .github/preview-token.js
// It asks for the token, so that's never on the screen, in a command or in the history of the terminal. It only says
// if it worked, because Cloudflare's whole answer has a temporary key in it.
const readline = require('node:readline');
const { Writable } = require('node:stream');

const WORKER = 'boardmania-preview';
const { CLOUDFLARE_API_BASE_URL: base = 'https://api.cloudflare.com/client/v4' } = process.env;

// Nothing that's typed or pasted shows up.
const lines = readline.createInterface({ input: process.stdin, output: new Writable({ write: (chunk, encoding, done) => done() }), terminal: process.stdin.isTTY });
const typed = lines[Symbol.asyncIterator]();
lines.on('SIGINT', () => process.exit(1));
async function ask(question) {
  process.stdout.write(`${question} (it stays hidden): `);
  const { value = '' } = await typed.next();
  process.stdout.write('\n');
  return value.trim();
}

async function main() {
  const account = await ask('Account ID');
  if (!/^[0-9a-f]{32}$/.test(account)) throw new Error('That isn’t an account ID. It has 32 letters and numbers.');
  const token = await ask('Token');
  if (!/^[\w-]+$/.test(token)) throw new Error('That isn’t a token. Copy it again, without anything around it.');
  let answer;
  try {
    const response = await fetch(`${base}/accounts/${account}/workers/scripts/${WORKER}/assets-upload-session`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ manifest: { '/test.txt': { hash: '0123456789abcdef0123456789abcdef', size: 1 } } }),
      signal: AbortSignal.timeout(30_000),
    });
    answer = await response.json();
  } catch {
    throw new Error('Cloudflare gave no answer we can read. Try again later.');
  }
  if (answer?.success === true) return console.log('It worked: this token may upload the page.');
  const errors = (Array.isArray(answer?.errors) ? answer.errors : []).map(({ code, message }) => `${code}: ${message}`);
  throw new Error(`It didn’t work. Cloudflare says:\n${errors.join('\n') || 'nothing about why'}`.replaceAll(token, '[token]').replaceAll(account, '[account]'));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => lines.close());
