// Tags every version that just went live, and makes a GitHub release of it with what players read under "What's new".
// It runs after a deploy, in .github/workflows/deploy.yml. Versions that have a release are left alone, so running it
// again does no harm. One deploy can bring several versions, when merges follow each other quickly.
const { execFileSync } = require('node:child_process');

const FIRST = '1.46'; // The ones before it went live without a tag.

/** The versions that need a release, oldest first, so GitHub calls the last one the latest. */
function unreleased(versions, tags) {
  const first = versions.findIndex(({ version }) => version === FIRST);
  return versions.slice(0, first + 1).filter(({ version }) => !tags.includes(`v${version}`)).reverse();
}

async function release() {
  const { versions } = await import('../src/news.ts');
  const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  const tags = gh('api', '--paginate', 'repos/{owner}/{repo}/releases?per_page=100', '--jq', '.[].tag_name').split('\n');
  for (const { version, title, text } of unreleased(versions, tags)) {
    console.log(`Releasing v${version}: ${title}`);
    gh('release', 'create', `v${version}`, '--target', process.env.GITHUB_SHA, '--title', `${version}: ${title}`, '--notes', text);
  }
}

module.exports = { unreleased };
if (require.main === module) release();
