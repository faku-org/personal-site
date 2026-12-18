#!/usr/bin/env bun
/**
 * Publication gate for the built site: Open Graph assets, favicon set,
 * SEO, GEO/AEO, house code rules and CI workflows. Emits a JSON report and
 * exits non-zero when anything is missing.
 *
 *   bun scripts/site-check.ts            # checks the existing dist/
 *   bun scripts/site-check.ts --build    # runs bun run build first
 *   bun scripts/site-check.ts --json     # prints the JSON report to stdout
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { buildFailureReport, formatReport, runSiteCheck } from './site-check/index'
import { CATEGORIES, type Category, type SiteCheckReport } from './site-check/types'

interface CliOptions {
  root: string
  dist: string
  origin: string | null
  report: string
  build: boolean
  json: boolean
  only: Category[] | undefined
}

const USAGE = `Usage: bun scripts/site-check.ts [options]

  --root <dir>       Repo root (default: current directory)
  --dist <dir>       Built site directory, relative to root (default: dist)
  --origin <url>     Expected canonical origin (default: SITE_URL from src/seo/site.ts)
  --report <file>    Where to write the JSON report (default: reports/site-check.json)
  --build            Run bun run build before checking
  --only <a,b>       Run only these categories: ${CATEGORIES.join(', ')}
  --json             Print only the JSON report to stdout
  -h, --help         Show this help
`

function valueOf(args: string[], index: number, flag: string): [string, number] {
  const value = args[index + 1]
  if (!value || value.startsWith('--')) throw new Error(`${flag} needs a value`)
  return [value, index + 2]
}

function parseArgs(argv: string[]): CliOptions | null {
  const root = process.cwd()
  const options: CliOptions = {
    root,
    dist: 'dist',
    origin: null,
    report: join(root, 'reports', 'site-check.json'),
    build: false,
    json: false,
    only: undefined,
  }
  let index = 0
  while (index < argv.length) {
    const arg = argv[index]
    if (arg === '-h' || arg === '--help') return null
    if (arg === '--build') {
      options.build = true
      index += 1
    } else if (arg === '--json') {
      options.json = true
      index += 1
    } else if (arg === '--root' || arg === '--dist' || arg === '--origin' || arg === '--report') {
      const [value, next] = valueOf(argv, index, arg)
      if (arg === '--root') {
        options.root = resolve(value)
        if (options.report === join(root, 'reports', 'site-check.json')) {
          options.report = join(options.root, 'reports', 'site-check.json')
        }
      } else if (arg === '--dist') options.dist = value
      else if (arg === '--origin') options.origin = value
      else options.report = resolve(value)
      index = next
    } else if (arg === '--only') {
      const [value, next] = valueOf(argv, index, arg)
      const requested = value.split(',').map((item) => item.trim()) as Category[]
      const invalid = requested.filter((item) => !CATEGORIES.includes(item))
      if (invalid.length > 0) throw new Error(`Unknown categories: ${invalid.join(', ')}`)
      options.only = requested
      index = next
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }
  return options
}

function runWithBuild(options: CliOptions): SiteCheckReport {
  const built = spawnSync(process.execPath, ['run', 'build'], {
    cwd: options.root,
    stdio: 'inherit',
  })
  if (built.error || built.status !== 0) {
    const code = built.status ?? 'unknown'
    const detail = built.error ? `: ${built.error.message}` : ''
    return buildFailureReport(`bun run build exited with code ${code}${detail}`, {
      root: options.root,
      origin: options.origin,
      dist: options.dist,
    })
  }
  return runSiteCheck(options)
}

function writeReport(report: SiteCheckReport, reportPath: string): boolean {
  try {
    mkdirSync(dirname(reportPath), { recursive: true })
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`)
    return true
  } catch (error) {
    process.stderr.write(
      `Could not write ${reportPath}: ${error instanceof Error ? error.message : String(error)}\n`,
    )
    return false
  }
}

function main(): number {
  let options: CliOptions | null
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n\n${USAGE}`)
    return 2
  }
  if (!options) {
    process.stdout.write(USAGE)
    return 0
  }
  const report = options.build ? runWithBuild(options) : runSiteCheck(options)
  const written = writeReport(report, options.report)
  if (options.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  } else {
    process.stdout.write(`${formatReport(report)}\nReport: ${options.report}\n`)
  }
  return report.ok && written ? 0 : 1
}

process.exitCode = main()
