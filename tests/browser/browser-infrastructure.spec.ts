import { expect, test } from './fixtures/formalV9'

test('browser fixture keeps local module caching while blocking external fonts', async ({ formalPage: page }, info) => {
  await page.addInitScript(() => {
    const violations: Array<{ uri: string; directive: string }> = []
    Object.assign(window, { fontPolicyViolations: violations })
    document.addEventListener('securitypolicyviolation', (event) => {
      violations.push({ uri: event.blockedURI, directive: event.effectiveDirective })
    })
  })
  await page.goto('?runtime=formal', { waitUntil: 'load' })
  const response = await page.reload({ waitUntil: 'load' })
  const evidence = await page.evaluate(() => ({
    scripts: performance.getEntriesByType('resource').filter((entry) => entry instanceof PerformanceResourceTiming)
      .map((entry) => ({ path: new URL(entry.name).pathname, bytes: entry.transferSize, decoded: entry.decodedBodySize }))
      .filter((entry) => entry.path.includes('/node_modules/.vite/deps/') && entry.path.endsWith('.js')),
    sources: performance.getEntriesByType('resource').filter((entry) => entry instanceof PerformanceResourceTiming)
      .map((entry) => ({ path: new URL(entry.name).pathname, bytes: entry.transferSize, decoded: entry.decodedBodySize }))
      .filter((entry) => entry.path.includes('/src/') && /\.[jt]sx?$/.test(entry.path)),
    violations: (window as unknown as { fontPolicyViolations: Array<{ uri: string; directive: string }> }).fontPolicyViolations,
  }))
  await info.attach('module-cache-evidence', { body: JSON.stringify(evidence, null, 2), contentType: 'application/json' })
  expect(evidence.scripts.length).toBeGreaterThan(0)
  expect(evidence.scripts.some((entry) => entry.bytes === 0 && entry.decoded > 0)).toBe(true)
  expect(evidence.sources.length).toBeGreaterThan(0)
  expect(evidence.sources.every((entry) => entry.bytes === 0 && entry.decoded > 0)).toBe(true)
  expect(response?.headers()['content-security-policy']).toContain("font-src 'self'")
  expect(evidence.violations.some((entry) => entry.uri.startsWith('https://fonts.googleapis.com/'))).toBe(true)
})
