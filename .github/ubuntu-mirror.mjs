// Stands in for Ubuntu's server while install-browser.sh installs the packages for a browser.
// With a server in the second argument, it gets each file there and keeps it in the folder in the first one.
// Without one, it only has what's in that folder. Ubuntu's installer checks the signature and every file
// as always, so a file that was changed or damaged meanwhile is refused.
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const [folder, server] = process.argv.slice(2);

createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, 'http://localhost');
    const file = join(folder, pathname);
    let body;
    if (server) {
      const answer = await fetch(new URL(pathname.slice(1), server));
      if (!answer.ok) throw new Error(`${answer.status} ${pathname}`);
      body = Buffer.from(await answer.arrayBuffer());
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, body);
    } else body = await readFile(file);
    response.writeHead(200, { 'content-length': body.length }).end(body);
  } catch {
    response.writeHead(404).end();
  }
}).listen(8099, '127.0.0.1');
