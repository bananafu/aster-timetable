import { AlertCircle, CalendarDays, Check, Cloud, GraduationCap, LayoutDashboard, LibraryBig, ListChecks, Settings, Shapes, UserRound, Users, X } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { createPortal } from 'react-dom'
import { usePreviewAccount } from '../auth/PreviewAccountContext'
import type { StorageStatus } from '../hooks/useLocalStorage'
import type { TimetableProject } from '../types'
import { MobileBottomNavigation } from './PreviewShellNavigation'
import { PreviewProjectSwitcher } from './PreviewProjectSwitcher'
import { useSyncRuntime, useSyncView } from '../sync/SyncRuntimeContext'
import { syncStatusText } from '../sync/syncRuntimeController'

interface SidebarProps {
  activePage: string
  onNavigate: (page: string) => void
  open: boolean
  onOpen: () => void
  onClose: () => void
  storageStatus: StorageStatus
  projects: Pick<TimetableProject, 'id' | 'name' | 'archivedAt'>[]
  activeProjectId: string | null
  onProjectChange: (projectId: string) => void
  canManageResources?: boolean
  resourceMode?: 'classes' | 'subjects' | null
  subjectCount: number
  classCount: number
  collapsed: boolean
  onCollapsedChange: (collapsed: boolean) => void
  subjectManagerButtonRef?: Ref<HTMLButtonElement>
  classManagerButtonRef?: Ref<HTMLButtonElement>
  projectSelectionDisabled?: boolean
  workspaceUnavailableReason?: string
  workspaceUnavailableReasons?: Readonly<Record<string, string | undefined>>
  storageLabel?: string
  teachingEnabled?: boolean
  academicManagementEnabled?: boolean
  accountExitBlocked?: boolean
  onAccountSignOut?: () => void
}

const navItems = [
  { id: 'dashboard', label: '總覽', icon: LayoutDashboard },
  { id: 'timetable', label: '我的課表', icon: CalendarDays },
  { id: 'events', label: '會議與活動', icon: Users },
]

export function Sidebar({ activePage, onNavigate, open, onOpen, onClose, storageStatus, projects, activeProjectId, onProjectChange, canManageResources = Boolean(activeProjectId) && storageStatus === 'saved', resourceMode = null, subjectCount, classCount, collapsed, onCollapsedChange, subjectManagerButtonRef, classManagerButtonRef, projectSelectionDisabled = false, workspaceUnavailableReason, workspaceUnavailableReasons, storageLabel, teachingEnabled = false, academicManagementEnabled = false, accountExitBlocked = false, onAccountSignOut }: SidebarProps) {
  const account = usePreviewAccount()
  const sync = useSyncRuntime(), syncView = useSyncView(sync?.controller ?? null)
  const cloudLabel = syncView ? syncStatusText[syncView.status] : sync?.error ? '同步設定無法驗證' : null
  const [accountOpen, setAccountOpen] = useState(false)
  const accountTrigger = useRef<HTMLButtonElement>(null)
  const accountMenu = useRef<HTMLDivElement>(null)
  const accountMenuId = useId()
  useLayoutEffect(() => {
    if (!accountOpen) return
    const trigger = accountTrigger.current
    const menu = accountMenu.current
    if (!trigger || !menu) return
    const viewport = window.visualViewport
    const position = () => {
      const edge = 12
      const left = viewport?.offsetLeft ?? 0
      const top = viewport?.offsetTop ?? 0
      const width = viewport?.width ?? window.innerWidth
      const height = viewport?.height ?? window.innerHeight
      const anchor = trigger.getBoundingClientRect()
      menu.style.maxWidth = `${Math.max(0, width - edge * 2)}px`
      menu.style.maxHeight = `${Math.max(0, height - edge * 2)}px`
      const bounds = menu.getBoundingClientRect()
      menu.style.left = `${Math.max(left + edge, Math.min(anchor.left, left + width - bounds.width - edge))}px`
      menu.style.top = `${Math.max(top + edge, Math.min(anchor.top - bounds.height - 8, top + height - bounds.height - edge))}px`
    }
    const outside = (event: MouseEvent) => {
      if (!trigger.contains(event.target as Node) && !menu.contains(event.target as Node)) setAccountOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setAccountOpen(false); trigger.focus() }
    }
    position()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(position)
    observer?.observe(trigger)
    observer?.observe(menu)
    window.addEventListener('resize', position)
    document.addEventListener('scroll', position, true)
    viewport?.addEventListener('resize', position)
    viewport?.addEventListener('scroll', position)
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', position)
      document.removeEventListener('scroll', position, true)
      viewport?.removeEventListener('resize', position)
      viewport?.removeEventListener('scroll', position)
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [accountOpen, collapsed, open])
  const items = teachingEnabled ? [...navItems, { id: 'teaching', label: '教學進度', icon: ListChecks }] : navItems
  const statusLabel = storageLabel ?? (storageStatus === 'saved' ? '已儲存至此裝置'
    : storageStatus === 'conflict' ? '偵測到多分頁衝突'
      : storageStatus === 'read-error' ? '資料讀取失敗，已暫停寫入'
        : '資料寫入失敗')
  return (
    <>
      {open && <button className="sidebar-backdrop" aria-label="關閉選單" onClick={onClose} />}
      <aside className={`sidebar ${open ? 'sidebar-open' : ''} ${collapsed ? 'sidebar-collapsed' : ''}`}>
        <div className="brand">
          <button type="button" className="brand-toggle" aria-label={collapsed ? '展開側邊欄' : '收合側邊欄'} title={collapsed ? '展開側邊欄' : '收合側邊欄'} aria-expanded={!collapsed} onClick={() => onCollapsedChange(!collapsed)}>
            <span className="brand-mark" role="img" aria-label="Toki 品牌標誌"><GraduationCap size={21} aria-hidden="true" /></span>
            <span className="sidebar-brand"><strong>Toki</strong><span lang="ja">とき・時間</span></span>
          </button>
          <button className="icon-button mobile-only" onClick={onClose} aria-label="關閉選單"><X size={20} /></button>
        </div>
        <div className="project-switcher"><span>課表專案</span>
          <PreviewProjectSwitcher projects={projects.filter((project) => !project.archivedAt)}
            selectedId={activeProjectId} disabled={projectSelectionDisabled || storageStatus === 'read-error'} onSelect={onProjectChange} />
        </div>
        <nav className="side-nav" aria-label="主要導覽">
          <p className="nav-label">工作空間</p>
          {items.map(({ id, label, icon: Icon }) => {
            const unavailableReason = workspaceUnavailableReasons?.[id] ?? workspaceUnavailableReason
            return <button key={id} disabled={Boolean(unavailableReason)} className={activePage === id && !resourceMode ? 'active' : ''} aria-current={activePage === id && !resourceMode ? 'page' : undefined} aria-label={label} title={unavailableReason ?? (collapsed ? label : undefined)} onClick={() => { onNavigate(id); onClose() }}>
              <Icon size={19} strokeWidth={1.8} /><span className="sidebar-item-label">{label}</span>
            </button>
          })}
          <p className="nav-label">資源</p>
          {academicManagementEnabled && <button aria-label="管理學校與學制" title={collapsed ? '管理學校與學制' : undefined} onClick={() => { onNavigate('schools'); onClose() }}><GraduationCap size={19} strokeWidth={1.8} /><span className="sidebar-item-label">管理學校與學制</span></button>}
          <button ref={subjectManagerButtonRef} className={resourceMode === 'subjects' ? 'active' : ''} aria-current={resourceMode === 'subjects' ? 'page' : undefined} aria-label={`管理科目，已選 ${subjectCount} 科`} title={collapsed ? `管理科目・已選 ${subjectCount} 科` : undefined} disabled={!canManageResources} onClick={() => { onNavigate('subjects'); onClose() }}>
            <LibraryBig size={19} strokeWidth={1.8} /><span className="sidebar-item-label">管理科目</span><span className="sidebar-count" aria-hidden="true">{subjectCount}</span>
          </button>
          <button ref={classManagerButtonRef} className={resourceMode === 'classes' ? 'active' : ''} aria-current={resourceMode === 'classes' ? 'page' : undefined} aria-label={`管理班級，${classCount} 個有效班級`} title={collapsed ? `管理班級・${classCount} 個有效班級` : undefined} disabled={!canManageResources} onClick={() => { onNavigate('classes'); onClose() }}>
            <Shapes size={19} strokeWidth={1.8} /><span className="sidebar-item-label">管理班級</span><span className="sidebar-count" aria-hidden="true">{classCount}</span>
          </button>
        </nav>
        <div className="sidebar-bottom">
          <button aria-label="專案設定" title={collapsed ? '專案設定' : undefined} disabled={storageStatus === 'read-error'} onClick={() => { onNavigate('settings'); onClose() }}><Settings size={19} /><span className="sidebar-item-label">專案設定</span></button>
          <div className={`storage-status ${storageStatus}`} role="status">
            {storageStatus === 'saved' ? <Check size={13} /> : <AlertCircle size={13} />}
            {statusLabel}
          </div>
          {account && <div className="preview-account">
            <button ref={accountTrigger} type="button" aria-label={cloudLabel ? `帳戶，雲端同步：${cloudLabel}` : '帳戶'} aria-expanded={accountOpen} aria-haspopup="dialog" aria-controls={accountOpen ? accountMenuId : undefined} title={collapsed ? cloudLabel ?? '帳戶' : undefined}
              onClick={() => setAccountOpen((value) => !value)}>
              {account.user?.photoURL ? <img className="account-avatar" src={account.user.photoURL} alt="" referrerPolicy="no-referrer" />
                : <UserRound size={19} strokeWidth={1.8} />}
              <span className="sidebar-item-label">{account.user?.name || account.user?.email || '本機模式'}</span>
              {account.user && cloudLabel && <span className={`sync-cloud sync-cloud-${syncView?.status ?? 'failed'}`} role="img" aria-label={`雲端同步：${cloudLabel}`} title={cloudLabel}><Cloud size={17} strokeWidth={1.8} /></span>}
            </button>
            {accountOpen && createPortal(<div ref={accountMenu} id={accountMenuId} className="preview-account-menu" role="dialog" aria-label="帳戶設定">
              <p>{account.user ? account.user.email || account.user.name : '目前使用本機模式'}</p>
              {account.user && sync && <div className="sync-account-menu">
                <p className="sync-account-status"><Cloud size={16} aria-hidden="true" />{cloudLabel}</p>
                {syncView?.enabled && <p>最後成功同步：{syncView.lastSyncedAt ? new Date(syncView.lastSyncedAt).toLocaleString('zh-TW') : '尚無紀錄'}</p>}
                {syncView?.error && <p role="alert">{syncView.error}</p>}
                {sync.error && <p role="alert">{sync.error}</p>}
                {sync.controller && syncView && <>
                  {syncView.status === 'conflict' && <button type="button" disabled={syncView.busy || accountExitBlocked}
                    onClick={() => { void sync.controller?.openConflict().catch(() => undefined); setAccountOpen(false) }}>處理同步衝突</button>}
                  {syncView.enabled ? <>
                  {syncView.status === 'unauthorized' && <button type="button" disabled={syncView.busy || accountExitBlocked}
                    onClick={() => { void sync.controller?.reauthorize().catch(() => undefined); setAccountOpen(false) }}>重新授權</button>}
                  <button type="button" disabled={syncView.busy || accountExitBlocked || syncView.status === 'unauthorized'}
                    onClick={() => { void sync.controller?.manual(); setAccountOpen(false) }}>立即同步</button>
                  <button type="button" disabled={syncView.busy || accountExitBlocked}
                    onClick={() => { sync.openSettings(); setAccountOpen(false) }}>同步設定</button>
                  </> : syncView.status !== 'conflict' && <button type="button" disabled={syncView.busy || accountExitBlocked}
                    onClick={() => { void sync.controller?.enable().catch(() => undefined); setAccountOpen(false) }}>啟用雲端同步</button>}
                </>}
              </div>}
              {account.user ? <button type="button" disabled={account.busy || accountExitBlocked}
                onClick={() => { onAccountSignOut?.(); setAccountOpen(false) }}>登出</button>
                : <button type="button" disabled={!account.configured || account.busy || accountExitBlocked}
                  onClick={() => { void account.signIn() }}>使用 Google 帳戶登入</button>}
              {!account.configured && <p>尚未設定 Firebase。</p>}
              {account.error && <p role="alert">{account.error}</p>}
            </div>, document.body)}
          </div>}
        </div>
      </aside>
      <MobileBottomNavigation items={navItems.map((item) => ({ ...item,
        disabledReason: workspaceUnavailableReasons?.[item.id] }))} activePage={resourceMode ? '' : activePage}
        disabledReason={workspaceUnavailableReason} onNavigate={(id) => { onNavigate(id); onClose() }} onMore={onOpen} />
    </>
  )
}
