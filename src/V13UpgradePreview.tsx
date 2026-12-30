import { useEffect, useMemo, useState } from 'react'
import { V13RuntimeBoundary } from './V13RuntimeBoundary'
import { TeachingRuntimeWorkspace } from './TeachingRuntimeWorkspace'
import { initializeV13UpgradePreview, v13UpgradePreviewStore, type V13PreviewMode } from './data/v13UpgradePreview'
export function V13UpgradePreview() {
  const runtime = new URLSearchParams(window.location.search).get('runtime')
  const mode: V13PreviewMode = runtime === 'v13-upgrade-preview' ? 'upgrade' : runtime === 'v13-subject-preview' ? 'subject' : 'ready'
  const store = useMemo(() => v13UpgradePreviewStore(localStorage, mode), [mode])
  const [status, setStatus] = useState<'checking' | 'ready' | 'error'>('checking')
  useEffect(() => {
    let alive = true
    void initializeV13UpgradePreview(localStorage, mode).then(() => { if (alive) setStatus('ready') }, () => { if (alive) setStatus('error') })
    return () => { alive = false }
  }, [mode])
  if (status === 'checking') return <main role="status">正在驗證 V13 隔離測試資料…</main>
  if (status === 'error') return <main role="alert">隔離測試資料需要復原；原始資料與證據保留，正式帳戶資料未操作。</main>
  return <V13RuntimeBoundary store={store}>{(target) => <TeachingRuntimeWorkspace store={target} preview />}</V13RuntimeBoundary>
}
