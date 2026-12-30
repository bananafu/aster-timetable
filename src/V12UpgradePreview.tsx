import { useEffect, useMemo, useState } from 'react'
import { V12RuntimeBoundary } from './V12RuntimeBoundary'
import { TeachingRuntimeWorkspace } from './TeachingRuntimeWorkspace'
import { initializeV12UpgradePreview, v12UpgradePreviewStore } from './data/v12UpgradePreview'
export function V12UpgradePreview() {
  const ready = new URLSearchParams(window.location.search).get('runtime') === 'v12-ready-preview'
  const store = useMemo(() => v12UpgradePreviewStore(localStorage, ready), [ready])
  const [status, setStatus] = useState<'checking' | 'ready' | 'error'>('checking')
  useEffect(() => {
    let alive = true
    void initializeV12UpgradePreview(localStorage, ready).then(() => { if (alive) setStatus('ready') }, () => { if (alive) setStatus('error') })
    return () => { alive = false }
  }, [ready])
  if (status === 'checking') return <main role="status">正在驗證隔離升級測試資料…</main>
  if (status === 'error') return <main role="alert">隔離升級測試資料需要檢查；既有證據保留，正式帳戶資料未操作。</main>
  return <V12RuntimeBoundary store={store}>{(target) => <TeachingRuntimeWorkspace store={target} />}</V12RuntimeBoundary>
}
