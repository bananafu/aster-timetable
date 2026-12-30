import { hasV12Artifacts } from './data/v12Keys'
import { V12RuntimeBoundary } from './V12RuntimeBoundary'
import { initializeClassPreviewV12 } from './data/initializeClassPreviewV12'
import { scopedV12PreviewStore } from './data/v12PreviewStore'
import { useEffect, useMemo, useState } from 'react'
import { scopedV11PreviewStore, initializeV11PreviewFixture } from './data/v11PreviewFixture'
import { AccountDataPreview } from './auth/AccountDataPreview'
import { TeachingRuntimeWorkspace } from './TeachingRuntimeWorkspace'
/** Only reachable from the explicit localhost DEV entry. Never receives the unscoped store. */
function V11FixturePreview() {
  const store = useMemo(() => scopedV11PreviewStore(localStorage), [])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => {
    let active = true
    // StrictMode and simultaneous tabs share the existing storage lock via initialization.
    void initializeV11PreviewFixture(store).then(() => { if (active) setStatus('ready') },
      () => { if (active) setStatus('error') })
    return () => { active = false }
  }, [store])
  if (status !== 'ready') return <main role="alert">{status === 'loading' ? '正在準備隔離測試資料…' : '隔離測試資料初始化未完成，證據已保留；正式資料未操作。'}</main>
  return <TeachingRuntimeWorkspace store={store} preview />
}

/** The account exercise is a separate opt-in wrapper around the same disposable V11 fixture. */
export function V11AccountPreview() {
  if (classPreviewRequested()) return <V12ClassPreview />
  return <AccountDataPreview>{(store) => hasV12Artifacts(store) ? <V12RuntimeBoundary store={store}>{(target) => <TeachingRuntimeWorkspace store={target} preview />}</V12RuntimeBoundary> : <TeachingRuntimeWorkspace store={store} preview />}</AccountDataPreview>
}

function classPreviewRequested() { return new URLSearchParams(window.location.search).get('class-preview') === '1' }
export function V11TeachingPreview() { return classPreviewRequested() ? <V12ClassPreview /> : <V11FixturePreview /> }
function V12ClassPreview() {
  const store = useMemo(() => scopedV12PreviewStore(localStorage), [])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => {
    let alive = true
    void initializeClassPreviewV12(localStorage).then(() => { if (alive) setStatus('ready') }, () => { if (alive) setStatus('error') })
    return () => { alive = false }
  }, [])
  if (status !== 'ready') return <main role="alert">{status === 'loading' ? '正在驗證 V12 隔離班級測試資料…' : 'V12 隔離測試資料未通過驗證；來源及證據保留，既有帳戶資料未操作。'}</main>
  return <TeachingRuntimeWorkspace store={store} preview />
}
