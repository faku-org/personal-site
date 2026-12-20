// Collect browser console warnings/errors and page errors of a Playwright page.
import type { Page } from 'playwright'

export function captureLogs(page: Page): string[] {
  const logs: string[] = []
  page.on(
    'console',
    (m) =>
      (m.type() === 'error' || m.type() === 'warning') && logs.push(`${m.type()}: ${m.text()}`),
  )
  page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`))
  return logs
}
