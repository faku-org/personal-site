import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { listFiles, type SiteContext } from '../context'

const CHECKS = '.github/workflows/checks.yml'
const FORMAT = '.github/workflows/format.yml'
const REPORT_PATH = 'reports/site-check.json'
const FOREIGN_TOOL = /\b(npm|npx|yarn|pnpm)\b/i

function readWorkflow(ctx: SiteContext, relPath: string): string | null {
  const file = join(ctx.root, relPath)
  return existsSync(file) ? readFileSync(file, 'utf8') : null
}

function commonIssues(text: string): string[] {
  const issues: string[] = []
  if (!/(^|\n)\s*pull_request\s*:/.test(text)) issues.push('must run on pull_request')
  if (!/(^|\n)\s*push\s*:/.test(text)) issues.push('must run on push')
  if (!/\bmain\b/.test(text)) issues.push('push trigger must include main')
  if (!text.includes('ubuntu-latest')) issues.push('must run on ubuntu-latest (GitHub-hosted)')
  if (!text.includes('oven-sh/setup-bun@')) issues.push('must set up Bun with oven-sh/setup-bun')
  if (!/run:\s*bun install --frozen-lockfile\b/.test(text))
    issues.push('must run bun install --frozen-lockfile')
  if (!/permissions:\s*\n\s*contents:\s*read\b/.test(text))
    issues.push('must declare permissions: contents: read')
  return issues
}

function checksWorkflowIssues(text: string): string[] {
  const issues = commonIssues(text)
  if (!/run:\s*bun run check\b/.test(text))
    issues.push('must run bun run check (the site check lives inside it)')
  return issues
}

function reportIssues(text: string): string[] {
  const issues: string[] = []
  if (!text.includes('actions/upload-artifact@'))
    issues.push('must upload the report with actions/upload-artifact')
  if (!new RegExp(`path:\\s*${REPORT_PATH.replaceAll('.', '\\.')}\\b`).test(text)) {
    issues.push(`must upload ${REPORT_PATH}`)
  }
  if (!/if:\s*(?:\$\{\{\s*)?always\(\)(?:\s*\}\})?\s*$/m.test(text)) {
    issues.push('the upload step must use "if: always()" so the JSON is published when checks fail')
  }
  return issues
}

function formatWorkflowIssues(text: string): string[] {
  const issues = commonIssues(text)
  if (!/run:\s*bun run format:check\b/.test(text)) issues.push('must run bun run format:check')
  return issues
}

function checkWorkflow(
  ctx: SiteContext,
  id: string,
  target: string,
  issues: (text: string) => string[],
  okMessage: string,
  expected: string,
): void {
  const text = readWorkflow(ctx, target)
  if (text === null) {
    ctx.reporter.fail('workflows', {
      id,
      target,
      message: `${target} is missing`,
      expected,
      found: 'missing',
    })
    return
  }
  const found = issues(text)
  ctx.reporter.expect(
    'workflows',
    found.length === 0,
    { id, target, message: okMessage },
    { id, target, message: found.join('; '), expected, found: found.join('; ') || 'none' },
  )
}

function checkBunOnly(ctx: SiteContext): void {
  const dir = join(ctx.root, '.github', 'workflows')
  const files = listFiles(dir).filter((file) => /\.ya?ml$/.test(file))
  const offenders: string[] = []
  for (const file of files) {
    const text = readFileSync(join(dir, file), 'utf8')
    text.split(/\r?\n/).forEach((line, index) => {
      if (line.trimStart().startsWith('#')) return
      if (FOREIGN_TOOL.test(line)) offenders.push(`${file}:${index + 1}`)
    })
  }
  ctx.reporter.expect(
    'workflows',
    offenders.length === 0,
    {
      id: 'workflows/bun-only',
      target: '.github/workflows',
      message: 'Workflows use Bun commands only',
    },
    {
      id: 'workflows/bun-only',
      target: '.github/workflows',
      message: `Workflows call npm, npx, yarn or pnpm: ${offenders.join(', ')}`,
      expected: 'Bun commands only in workflows',
      found: offenders.join(', ') || 'none',
    },
  )
}

export function checkWorkflows(ctx: SiteContext): void {
  checkWorkflow(
    ctx,
    'workflows/checks-workflow',
    CHECKS,
    checksWorkflowIssues,
    'Checks workflow runs on PRs and main, installs with Bun and runs bun run check',
    `workflow on pull_request + push main, ubuntu-latest, oven-sh/setup-bun, bun install --frozen-lockfile, bun run check, permissions contents: read`,
  )
  checkWorkflow(
    ctx,
    'workflows/report-artifact',
    CHECKS,
    reportIssues,
    'Checks workflow uploads reports/site-check.json even when it fails',
    `actions/upload-artifact uploading ${REPORT_PATH} with if: always()`,
  )
  checkWorkflow(
    ctx,
    'workflows/format-workflow',
    FORMAT,
    formatWorkflowIssues,
    'Format workflow runs bun run format:check on PRs and main',
    'workflow on pull_request + push main, ubuntu-latest, oven-sh/setup-bun, bun install --frozen-lockfile, bun run format:check, permissions contents: read',
  )
  checkBunOnly(ctx)
}
