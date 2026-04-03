# GitHub Activity CLI

一个轻量但实用的 GitHub 仓库活跃度命令行工具，用来快速查看仓库基础信息、最近提交和近 30 天活跃情况。

## 功能特性

- 支持两种输入：GitHub 仓库 URL 和 `owner/repo`
- 支持交互模式，连续查询多个仓库，输入 `exit` 退出
- 展示仓库描述、默认分支、语言、Stars、Forks、Open Issues、License
- 展示最近若干条提交记录
- 生成最近 30 天活跃度分析和 Top Authors
- 支持 `--json` 输出，方便脚本处理
- 支持 `GITHUB_TOKEN`，降低 GitHub API 限流影响

## 安装

### 本地运行

```bash
node ./index.js nodejs/node
```

### 注册为全局命令

```bash
npm link
github-activity nodejs/node
```

## 使用方式

### 直接查询

```bash
github-activity nodejs/node
github-activity https://github.com/nodejs/node --commits 20
github-activity vuejs/core --branch main --json
```

### 交互模式

```bash
github-activity
```

或：

```bash
node ./index.js
```

## 命令参数

- `--commits <number>`：展示最近多少条提交
- `--branch <name>`：指定分支查询
- `--json`：输出 JSON
- `--interactive`：强制进入交互模式
- `--help`：显示帮助信息
- `--version`：显示版本

## 环境变量

```bash
GITHUB_TOKEN=your_token_here
```

配置后会自动带上 GitHub Token 请求 API，适合频繁查询时减少限流。

## 输出内容

默认终端输出包含：

- 仓库基础信息
- 最近若干条提交
- 最近 30 天提交数
- 活跃作者数
- 最近一次提交时间
- Top Authors 排行

## 示例

```bash
github-activity nodejs/node --commits 5
github-activity microsoft/typescript --json
github-activity vercel/next.js --branch canary
```

## 退出交互模式

```text
exit
```

## 开发

```bash
npm test
```

当前项目基于 Node.js 原生能力实现，要求 Node.js 18 或更高版本。

## License

MIT
