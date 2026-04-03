#!/usr/bin/env node

import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const APP_NAME = 'github-activity-cli';
const APP_VERSION = '1.1.0';
const DEFAULT_COMMIT_COUNT = 10;
const DEFAULT_ACTIVITY_WINDOW_DAYS = 30;
const HELP_TEXT = `GitHub Activity CLI

Usage:
  github-activity [repo] [options]
  node ./index.js [repo] [options]

Arguments:
  repo                   GitHub repo URL or owner/repo

Options:
  --commits <number>     Number of recent commits to display (default: ${DEFAULT_COMMIT_COUNT})
  --branch <name>        Branch name for commit and activity queries
  --json                 Output structured JSON instead of formatted terminal view
  --interactive          Force interactive mode even if repo argument is provided
  --help                 Show this help message
  --version              Show CLI version

Examples:
  github-activity nodejs/node
  github-activity https://github.com/nodejs/node --commits 20
  github-activity vuejs/core --json

Environment:
  GITHUB_TOKEN           Optional GitHub token to reduce rate limits`;

const UI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  gray: '\x1b[90m'
};

function colorize(text, color) {
  return `${color}${text}${UI.reset}`;
}

function stripAnsi(text) {
  return text.replace(/\x1b\[[0-9;]*m/g, '');
}

function visibleWidth(text) {
  return stripAnsi(text).length;
}

function padRight(text, width) {
  const padding = Math.max(0, width - visibleWidth(text));
  return text + ' '.repeat(padding);
}

function printBanner() {
  const lines = [
    colorize('GitHub Activity CLI', UI.bold + UI.cyan),
    colorize('查看仓库活动 / 解析 owner & repo / 展示最近提交', UI.gray)
  ];

  lines.forEach((line) => console.log(line));
  console.log(colorize('='.repeat(58), UI.gray));
}

function printSection(title) {
  console.log(`\n${colorize(`>>> ${title}`, UI.bold + UI.yellow)}`);
}

function printKeyValueRows(rows) {
  const labelWidth = Math.max(...rows.map(([label]) => label.length));

  for (const [label, value] of rows) {
    console.log(`  ${colorize(padRight(label, labelWidth), UI.cyan)} : ${value}`);
  }
}

function printCommitCard(commit, index) {
  const sha = commit.sha?.slice(0, 7) ?? '未知SHA';
  const message = commit.commit?.message?.split('\n')[0] ?? '无提交信息';
  const author = commit.commit?.author?.name ?? commit.author?.login ?? '未知作者';
  const date = formatDate(commit.commit?.author?.date);
  const rows = [
    ['标题', message],
    ['SHA', sha],
    ['作者', author],
    ['时间', date],
    ['链接', commit.html_url ?? '无']
  ];
  const innerWidth = Math.max(...rows.map(([label, value]) => visibleWidth(`${label}: ${value}`)), 22);

  console.log(colorize(`\n  提交 #${index + 1}`, UI.bold + UI.green));
  console.log(`  +-${'-'.repeat(innerWidth + 2)}-+`);

  for (const [label, value] of rows) {
    const line = `${label}: ${value}`;
    console.log(`  | ${padRight(line, innerWidth)} |`);
  }

  console.log(`  +-${'-'.repeat(innerWidth + 2)}-+`);
}

function printHint(message) {
  console.log(colorize(message, UI.gray));
}

function printHelp() {
  console.log(HELP_TEXT);
}

function printVersion() {
  console.log(`${APP_NAME} v${APP_VERSION}`);
}

function parsePositiveInteger(value, optionName) {
  const parsed = Number.parseInt(value, 10);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${optionName} 需要传入一个大于 0 的整数。`);
  }

  return parsed;
}

function parseCliArgs(argv) {
  const args = [...argv];
  const options = {
    repoInput: '',
    commitCount: DEFAULT_COMMIT_COUNT,
    branch: '',
    json: false,
    interactive: false,
    help: false,
    version: false
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === '--json') {
      options.json = true;
      continue;
    }

    if (arg === '--interactive') {
      options.interactive = true;
      continue;
    }

    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }

    if (arg === '--version' || arg === '-v') {
      options.version = true;
      continue;
    }

    if (arg === '--commits') {
      const value = args[index + 1];

      if (!value) {
        throw new Error('--commits 需要一个数值参数。');
      }

      options.commitCount = parsePositiveInteger(value, '--commits');
      index += 1;
      continue;
    }

    if (arg === '--branch') {
      const value = args[index + 1];

      if (!value) {
        throw new Error('--branch 需要一个分支名称。');
      }

      options.branch = value.trim();
      index += 1;
      continue;
    }

    if (arg.startsWith('--')) {
      throw new Error(`不支持的参数: ${arg}`);
    }

    if (options.repoInput) {
      throw new Error('一次只能查询一个仓库，请只传入一个 repo 参数。');
    }

    options.repoInput = arg.trim();
  }

  return options;
}

function parseGitHubRepoInput(rawInput) {
  const inputValue = rawInput.trim();

  if (!inputValue) {
    throw new Error('仓库地址不能为空。');
  }

  if (/^https?:\/\//i.test(inputValue)) {
    let parsedUrl;

    try {
      parsedUrl = new URL(inputValue);
    } catch {
      throw new Error('请输入合法的 GitHub 仓库 URL。');
    }

    if (parsedUrl.hostname !== 'github.com' && parsedUrl.hostname !== 'www.github.com') {
      throw new Error('目前只支持 github.com 仓库地址。');
    }

    const segments = parsedUrl.pathname
      .replace(/^\/+|\/+$/g, '')
      .split('/')
      .filter(Boolean);

    if (segments.length < 2) {
      throw new Error('仓库地址格式应为 https://github.com/<owner>/<repo>');
    }

    const owner = segments[0];
    const repo = segments[1].replace(/\.git$/, '');

    if (!owner || !repo) {
      throw new Error('无法从地址中解析 owner 和 repo。');
    }

    return { owner, repo, normalized: `${owner}/${repo}` };
  }

  const match = inputValue.match(/^([^/\s]+)\/([^/\s]+?)(?:\.git)?$/);

  if (!match) {
    throw new Error('请输入 GitHub 仓库 URL，或使用 owner/repo 格式。');
  }

  const owner = match[1];
  const repo = match[2];
  return { owner, repo, normalized: `${owner}/${repo}` };
}

function getGitHubHeaders() {
  const headers = {
    'Accept': 'application/vnd.github+json',
    'User-Agent': APP_NAME
  };

  const token = process.env.GITHUB_TOKEN?.trim();

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return headers;
}

async function requestGitHubJson(url) {
  const response = await fetch(url, {
    headers: getGitHubHeaders()
  });

  if (response.status === 404) {
    throw new Error('仓库不存在，或者当前网络无法访问该仓库。');
  }

  if (response.status === 403) {
    const text = await response.text();

    if (text.includes('rate limit exceeded')) {
      throw new Error('RATE_LIMIT_EXCEEDED');
    }

    throw new Error(`GitHub API 请求失败: 403 Forbidden\n${text}`);
  }

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`GitHub API 请求失败: ${response.status} ${response.statusText}\n${text}`);
  }

  return response.json();
}

function formatDate(isoString) {
  if (!isoString) {
    return '未知时间';
  }

  return new Date(isoString).toLocaleString('zh-CN', {
    hour12: false
  });
}

function decodeXml(text) {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function extractTagValue(block, tagName) {
  const regex = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)</${tagName}>`);
  const match = block.match(regex);
  return match ? decodeXml(match[1]).trim() : '';
}

function parseCommitFeed(xmlText) {
  const entryBlocks = [...xmlText.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((match) => match[1]);

  const commits = entryBlocks.map((entry) => {
    const title = extractTagValue(entry, 'title').replace(/\s+/g, ' ').trim();
    const updated = extractTagValue(entry, 'updated');
    const author = extractTagValue(entry, 'name');
    const linkMatch = entry.match(/<link[^>]*href="([^"]+)"/);
    const link = linkMatch ? decodeXml(linkMatch[1]) : '';
    const shaMatch = link.match(/\/commit\/([0-9a-f]+)/i);

    return {
      sha: shaMatch ? shaMatch[1] : '',
      html_url: link,
      commit: {
        message: title || '无提交信息',
        author: {
          name: author || '未知作者',
          date: updated || ''
        }
      }
    };
  });

  const updated = extractTagValue(xmlText, 'updated');

  return {
    updated,
    commits
  };
}

async function requestCommitFeed(owner, repo) {
  const branchCandidates = ['master', 'main'];

  for (const branch of branchCandidates) {
    const feedUrl = `https://github.com/${owner}/${repo}/commits/${branch}.atom`;
    const response = await fetch(feedUrl, {
      headers: {
        'User-Agent': APP_NAME
      }
    });

    if (response.status === 404) {
      continue;
    }

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`提交 Feed 请求失败: ${response.status} ${response.statusText}\n${text}`);
    }

    const xmlText = await response.text();
    const parsed = parseCommitFeed(xmlText);

    return {
      ...parsed,
      defaultBranch: branch
    };
  }

  throw new Error('仓库存在，但无法读取 commits feed，可能是分支名不是 main/master。');
}

function printRepoSummary(repo) {
  printSection('仓库信息');
  printKeyValueRows([
    ['所有者', repo.owner?.login ?? '未知'],
    ['仓库名', repo.name ?? '未知'],
    ['完整名称', repo.full_name ?? '未知'],
    ['描述', repo.description ?? '无'],
    ['默认分支', repo.default_branch ?? '未知'],
    ['主要语言', repo.language ?? '未知'],
    ['Stars', String(repo.stargazers_count ?? 0)],
    ['Forks', String(repo.forks_count ?? 0)],
    ['Open Issues', String(repo.open_issues_count ?? 0)],
    ['License', repo.license?.spdx_id ?? repo.license?.name ?? '无'],
    ['最近更新时间', formatDate(repo.updated_at)],
    ['仓库地址', repo.html_url ?? '未知']
  ]);
}

function printCommitList(commits) {
  printSection(`最近 ${commits.length} 条修改信息`);

  if (!Array.isArray(commits) || commits.length === 0) {
    console.log(colorize('  没有查询到提交记录。', UI.red));
    return;
  }

  commits.forEach((commit, index) => {
    printCommitCard(commit, index);
  });
}

function countCommitsWithinDays(commits, days) {
  const now = Date.now();
  const windowMs = days * 24 * 60 * 60 * 1000;

  return commits.filter((commit) => {
    const dateValue = commit.commit?.author?.date;

    if (!dateValue) {
      return false;
    }

    const timestamp = new Date(dateValue).getTime();
    return Number.isFinite(timestamp) && now - timestamp <= windowMs;
  }).length;
}

function getCommitTimestamp(commit) {
  const dateValue = commit.commit?.author?.date;

  if (!dateValue) {
    return Number.NEGATIVE_INFINITY;
  }

  const timestamp = new Date(dateValue).getTime();
  return Number.isFinite(timestamp) ? timestamp : Number.NEGATIVE_INFINITY;
}

function sortCommitsByDateDesc(commits) {
  return [...commits].sort((left, right) => getCommitTimestamp(right) - getCommitTimestamp(left));
}

function buildTopAuthors(commits) {
  const counts = new Map();

  for (const commit of commits) {
    const author = commit.commit?.author?.name ?? commit.author?.login ?? '未知作者';
    counts.set(author, (counts.get(author) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([author, commitCount]) => ({ author, commitCount }))
    .sort((left, right) => right.commitCount - left.commitCount || left.author.localeCompare(right.author, 'zh-CN'))
    .slice(0, 5);
}

function countUniqueAuthors(commits) {
  return new Set(
    commits.map((commit) => commit.commit?.author?.name ?? commit.author?.login ?? '未知作者')
  ).size;
}

function buildActivitySummary(commits, days) {
  const sortedCommits = sortCommitsByDateDesc(commits);
  const recentCommitCount = countCommitsWithinDays(sortedCommits, days);
  const topAuthors = buildTopAuthors(sortedCommits);
  const uniqueAuthorCount = countUniqueAuthors(sortedCommits);
  const latestCommitDate = sortedCommits[0]?.commit?.author?.date ?? '';
  const latestCommitDaysAgo = latestCommitDate
    ? Math.floor((Date.now() - new Date(latestCommitDate).getTime()) / (24 * 60 * 60 * 1000))
    : null;

  let health = '低活跃';

  if (recentCommitCount >= 20) {
    health = '高活跃';
  } else if (recentCommitCount >= 5) {
    health = '中等活跃';
  }

  return {
    windowDays: days,
    recentCommitCount,
    uniqueAuthorCount,
    latestCommitDate,
    latestCommitDaysAgo,
    health,
    topAuthors
  };
}

function printActivitySummary(activity) {
  printSection(`${activity.windowDays} 天活跃度分析`);
  printKeyValueRows([
    ['活跃度等级', activity.health],
    [`${activity.windowDays} 天提交数`, String(activity.recentCommitCount)],
    ['活跃作者数', String(activity.uniqueAuthorCount)],
    ['最近一次提交', activity.latestCommitDate ? formatDate(activity.latestCommitDate) : '未知'],
    ['距今', activity.latestCommitDaysAgo === null ? '未知' : `${activity.latestCommitDaysAgo} 天前`]
  ]);

  if (activity.topAuthors.length > 0) {
    console.log(colorize('\n  Top Authors', UI.bold + UI.green));
    activity.topAuthors.forEach((item, index) => {
      console.log(`  ${index + 1}. ${item.author} - ${item.commitCount} commits`);
    });
  }
}

function buildJsonPayload({ repoInput, repoInfo, commits, activity, options }) {
  return {
    repoInput,
    commitCount: options.commitCount,
    branch: options.branch || repoInfo.default_branch || '',
    tokenConfigured: Boolean(process.env.GITHUB_TOKEN?.trim()),
    repo: {
      owner: repoInfo.owner?.login ?? '',
      name: repoInfo.name ?? '',
      fullName: repoInfo.full_name ?? '',
      description: repoInfo.description ?? '',
      defaultBranch: repoInfo.default_branch ?? '',
      language: repoInfo.language ?? '',
      stars: repoInfo.stargazers_count ?? 0,
      forks: repoInfo.forks_count ?? 0,
      openIssues: repoInfo.open_issues_count ?? 0,
      license: repoInfo.license?.spdx_id ?? repoInfo.license?.name ?? '',
      updatedAt: repoInfo.updated_at ?? '',
      url: repoInfo.html_url ?? ''
    },
    activity,
    commits: commits.map((commit) => ({
      sha: commit.sha ?? '',
      shortSha: commit.sha?.slice(0, 7) ?? '',
      message: commit.commit?.message?.split('\n')[0] ?? '',
      author: commit.commit?.author?.name ?? commit.author?.login ?? '',
      date: commit.commit?.author?.date ?? '',
      url: commit.html_url ?? ''
    }))
  };
}

async function getRepositoryUrlFromUser() {
  console.log();
  console.log(colorize('请输入一个 GitHub 仓库地址，例如：', UI.gray));
  console.log(colorize('https://github.com/lidajier/code-problem-solve', UI.gray));
  console.log(colorize('也支持 owner/repo，例如：nodejs/node', UI.gray));
  console.log(colorize('输入 exit 可退出程序。', UI.gray));
  const rl = readline.createInterface({ input, output });

  return {
    rl,
    question: () => rl.question(colorize('\nGitHub URL > ', UI.bold + UI.green)).then((answer) => answer.trim())
  };
}

function printSuccess(owner, repo, commitCount) {
  printSection('查询完成');
  console.log(colorize(`  已完成 ${owner}/${repo} 的活动分析，共展示 ${commitCount} 条提交记录。`, UI.green));
}

async function analyzeRepository(rawInput, options = {}) {
  const { owner, repo, normalized } = parseGitHubRepoInput(rawInput);
  const branchQuery = options.branch ? `&sha=${encodeURIComponent(options.branch)}` : '';
  const isJsonMode = Boolean(options.json);

  if (!isJsonMode) {
    printSection('开始分析');
    console.log(`  ${colorize('目标仓库', UI.cyan)} : ${owner}/${repo}`);
    printHint('  正在请求 GitHub 数据，请稍等...');
    printHint(`  输出模式: pretty${process.env.GITHUB_TOKEN?.trim() ? ' | 已启用 GITHUB_TOKEN' : ''}`);
  }

  const repoInfoUrl = `https://api.github.com/repos/${owner}/${repo}`;
  const commitInfoUrl = `https://api.github.com/repos/${owner}/${repo}/commits?per_page=${options.commitCount ?? DEFAULT_COMMIT_COUNT}${branchQuery}`;
  const activityInfoUrl = `https://api.github.com/repos/${owner}/${repo}/commits?per_page=100${branchQuery}`;

  let repoInfo;
  let commits;
  let activityCommits;

  try {
    [repoInfo, commits, activityCommits] = await Promise.all([
      requestGitHubJson(repoInfoUrl),
      requestGitHubJson(commitInfoUrl),
      requestGitHubJson(activityInfoUrl)
    ]);
  } catch (error) {
    if (error.message !== 'RATE_LIMIT_EXCEEDED') {
      throw error;
    }

    if (!isJsonMode) {
      printHint('  GitHub API 触发限流，自动切换到公开 commits feed...');
    }

    const feedData = await requestCommitFeed(owner, repo);

    repoInfo = {
      owner: { login: owner },
      name: repo,
      full_name: `${owner}/${repo}`,
      description: 'GitHub API 触发限流，已自动切换到公开提交 Feed。',
      default_branch: feedData.defaultBranch,
      language: null,
      stargazers_count: 0,
      forks_count: 0,
      open_issues_count: 0,
      license: null,
      updated_at: feedData.updated,
      html_url: `https://github.com/${owner}/${repo}`
    };

    commits = sortCommitsByDateDesc(feedData.commits).slice(0, options.commitCount ?? DEFAULT_COMMIT_COUNT);
    activityCommits = sortCommitsByDateDesc(feedData.commits);
  }

  commits = sortCommitsByDateDesc(commits);
  activityCommits = sortCommitsByDateDesc(activityCommits);

  const activity = buildActivitySummary(activityCommits, DEFAULT_ACTIVITY_WINDOW_DAYS);

  if (isJsonMode) {
    console.log(JSON.stringify(buildJsonPayload({ repoInput: normalized, repoInfo, commits, activity, options }), null, 2));
    return;
  }

  printRepoSummary(repoInfo);
  printActivitySummary(activity);
  printCommitList(commits);
  printSuccess(owner, repo, commits.length);
}

async function runInteractiveMode() {
  const { rl, question } = await getRepositoryUrlFromUser();

  try {
    while (true) {
      const rawUrl = await question();

      if (!rawUrl) {
        console.error(`\n${colorize('执行失败', UI.bold + UI.red)}: 仓库地址不能为空。`);
        continue;
      }

      if (rawUrl.toLowerCase() === 'exit') {
        console.log(`\n${colorize('已退出程序。', UI.green)}`);
        break;
      }

      try {
        await analyzeRepository(rawUrl, { commitCount: DEFAULT_COMMIT_COUNT, branch: '', json: false });
      } catch (error) {
        console.error(`\n${colorize('执行失败', UI.bold + UI.red)}: ${error.message}`);
      }
    }
  } finally {
    rl.close();
  }
}

async function main() {
  try {
    const options = parseCliArgs(process.argv.slice(2));

    if (options.help) {
      printHelp();
      return;
    }

    if (options.version) {
      printVersion();
      return;
    }

    if (!options.json) {
      printBanner();
    }

    if (options.repoInput && !options.interactive) {
      await analyzeRepository(options.repoInput, options);
      return;
    }

    await runInteractiveMode();
  } catch (error) {
    console.error(`\n${colorize('执行失败', UI.bold + UI.red)}: ${error.message}`);
    process.exitCode = 1;
  }
}

main();
