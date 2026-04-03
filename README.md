# GitHub Activity CLI

一个轻量的 GitHub 仓库活跃度命令行工具。

它支持两种输入方式：
- GitHub 仓库 URL，例如 `https://github.com/nodejs/node`
- `owner/repo`，例如 `nodejs/node`

## 功能

- 查看仓库基础信息：描述、默认分支、语言、Stars、Forks、Open Issues、License
- 查看最近若干条提交记录
- 生成最近 30 天活跃度分析
- 支持 `--json` 输出，方便脚本或其他程序接入
- 支持 `GITHUB_TOKEN`，减少 GitHub API 限流影响
- 支持交互模式，输入 `exit` 退出

## 安装与运行

```bash
npm link
github-activity nodejs/node
```

或直接在项目目录中运行：

```bash
node ./index.js nodejs/node
```

进入交互模式：

```bash
node ./index.js
```

## 命令示例

```bash
github-activity nodejs/node
github-activity https://github.com/nodejs/node --commits 20
github-activity vuejs/core --branch main --json
github-activity --interactive
```

## 可用参数

- `--commits <number>`：展示最近多少条提交
- `--branch <name>`：指定分支
- `--json`：输出 JSON
- `--interactive`：强制进入交互模式
- `--help`：显示帮助
- `--version`：显示版本

## 环境变量

```bash
GITHUB_TOKEN=your_token_here
```

如果配置了 `GITHUB_TOKEN`，CLI 会优先使用 GitHub API Token 请求，降低限流概率。

## 退出交互模式

```text
exit
```
