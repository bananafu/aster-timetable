export function browserAcceptanceArtifacts(scope: string): string {
  const runId = process.env.TOKI_PLAYWRIGHT_RUN_ID
  if (!runId) throw new Error('Missing Playwright run ID for acceptance evidence')
  return `test-results/playwright/${runId}/acceptance/${scope}`
}
