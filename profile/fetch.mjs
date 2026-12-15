// Reads public GitHub data and saves it to profile/data/github.json.
// Needs GITHUB_TOKEN. Without it, prints a message and exits without an error.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(here, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

// Your public GitHub photo, used by the header card.
fs.mkdirSync(path.join(here, 'data'), { recursive: true });
try {
  const img = await fetch(`https://github.com/${config.username}.png?size=320`, { redirect: 'follow' });
  if (img.ok) fs.writeFileSync(path.join(here, 'data', 'avatar.img'), Buffer.from(await img.arrayBuffer()));
} catch (e) {
  console.log('Could not download the avatar, the header keeps its last photo.');
}

if (!token) {
  console.log('No GITHUB_TOKEN set, so no real data was fetched. The cards will use sample data.');
  process.exit(0);
}

const query = `
query($login: String!) {
  user(login: $login) {
    name
    followers { totalCount }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
    repositories(ownerAffiliations: OWNER, isFork: false, first: 100) {
      totalCount
      nodes {
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
  body: JSON.stringify({ query, variables: { login: config.username } }),
});
if (!res.ok) {
  console.error(`GitHub API answered ${res.status}. Keeping any earlier data.`);
  process.exit(0);
}
const json = await res.json();
if (json.errors || !json.data?.user) {
  console.error('GitHub API returned an error:', JSON.stringify(json.errors ?? json));
  process.exit(0);
}

const u = json.data.user;
const cc = u.contributionsCollection;
const calendar = cc.contributionCalendar.weeks
  .flatMap((w) => w.contributionDays)
  .map((d) => ({ date: d.date, count: d.contributionCount }));

const langMap = new Map();
let stars = 0;
for (const repo of u.repositories.nodes) {
  stars += repo.stargazerCount;
  for (const e of repo.languages.edges) {
    const cur = langMap.get(e.node.name) ?? { name: e.node.name, color: e.node.color, size: 0 };
    cur.size += e.size;
    langMap.set(e.node.name, cur);
  }
}
const languages = [...langMap.values()].sort((a, b) => b.size - a.size);

const out = {
  fetchedAt: new Date().toISOString(),
  login: config.username,
  followers: u.followers.totalCount,
  totalContributions: cc.contributionCalendar.totalContributions,
  commits: cc.totalCommitContributions,
  prs: cc.totalPullRequestContributions,
  issues: cc.totalIssueContributions,
  stars,
  repos: u.repositories.totalCount,
  calendar,
  languages,
};
fs.mkdirSync(path.join(here, 'data'), { recursive: true });
fs.writeFileSync(path.join(here, 'data', 'github.json'), JSON.stringify(out, null, 2));
console.log(`Saved ${calendar.length} days, ${languages.length} languages for ${config.username}.`);
