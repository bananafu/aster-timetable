import { AlertCircle, CalendarDays, Check, GraduationCap, LayoutDashboard, LibraryBig, ListChecks, Settings, Shapes, UserRound, Users, X } from 'lucide-react'
import { useState, type Ref } from 'react'
import { usePreviewAccount } from '../auth/PreviewAccountContext'
import type { StorageStatus } from '../hooks/useLocalStorage'
import type { TimetableProject } from '../types'
import { MobileBottomNavigation } from './PreviewShellNavigation'
import { PreviewProjectSwitcher } from './PreviewProjectSwitcher'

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
  const [accountOpen, setAccountOpen] = useState(false)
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
          <div className="profile">
            <div className="avatar">T</div>
            <div><strong>{projects.find((project) => project.id === activeProjectId)?.name ?? '課表專案'}</strong><span>個人教師工作空間</span></div>
          </div>
          {account && <div className="preview-account">
            <button type="button" aria-label="帳戶" aria-expanded={accountOpen} title={collapsed ? '帳戶' : undefined}
              onClick={() => setAccountOpen((value) => !value)}>
              {account.user?.photoURL ? <img className="account-avatar" src={account.user.photoURL} alt="" referrerPolicy="no-referrer" />
                : <UserRound size={19} strokeWidth={1.8} />}
              <span className="sidebar-item-label">{account.user?.name || account.user?.email || '本機模式'}</span>
            </button>
            {accountOpen && <div className="preview-account-menu">
              <p>{account.user ? account.user.email || account.user.name : '目前使用本機模式'}</p>
              {account.user ? <button type="button" disabled={account.busy || accountExitBlocked}
                onClick={() => { onAccountSignOut?.(); setAccountOpen(false) }}>登出</button>
                : <button type="button" disabled={!account.configured || account.busy || accountExitBlocked}
                  onClick={() => { void account.signIn() }}>使用 Google 帳戶登入</button>}
              {!account.configured && <p>尚未設定 Firebase。</p>}
              {account.error && <p role="alert">{account.error}</p>}
            </div>}
          </div>}
        </div>
      </aside>
      <MobileBottomNavigation items={navItems.map((item) => ({ ...item,
        disabledReason: workspaceUnavailableReasons?.[item.id] }))} activePage={resourceMode ? '' : activePage}
        disabledReason={workspaceUnavailableReason} onNavigate={(id) => { onNavigate(id); onClose() }} onMore={onOpen} />
    </>
  )
}
