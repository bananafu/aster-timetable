# Toki — Master Specification

> **文件性質**：單一長期產品／技術契約與 Codex 精簡上下文。**文件不是程式修改、schema/key 變更、Git 寫入或部署授權。**  
> **文件版本**：R6-1F-R3 科目重新關聯／封存之契約預檢與最小 V13 提案 · 2026-12-30（PARTIAL：產品行為已核准，V12 反證及唯讀影響預檢完成；V13 契約與遷移實作尚待另行核准）
> **文件路徑**：`docs/TOKI_MASTER_SPEC.md`  
> **產品目標**：個人教師的完整教學工作管理平台；課表為核心，整合會議活動、教學進度、作業評量、資料與備份管理。  
> **階段標記**：`[決策]` 已由使用者核定；`[歷史驗收]` 來自過去 Codex 報告、**非目前 checkout 即時驗證**；`[規劃]` 尚未實作；`[待驗證]` 技術或程式狀態仍須查證；`[歷史／取代]` 僅留沿革。

---

## 00. Codex Quick Context（每輪先讀這節）

### 00.1 絕對優先原則

1. **產品決策與程式事實分開**。使用者明確授權、核定的產品行為優先定義「應該如何運作」；目前 repo 的程式碼與測試定義「實際已如何運作」。發現矛盾時**先報告，不擅自修補或重構**。歷史文件不能推翻較新的使用者決策。
2. **預設唯讀**。未取得本輪明確授權，不寫程式／測試／文件，不修改真實課表資料，不執行 Git 寫入，不部署；本文件的存在不構成全專案實作授權。
3. **依已驗證的 Formal Runtime Gate 使用單一版本 Host**。現有 V9／V10 寫入路徑維持 revision、Web Locks、receipts、備份與 Recovery；不得自行建立平行 Host、重設 storage key、升版、執行遷移或全面改寫架構。V10 已有的程式能力不等於第 04 節產品規格已完成。
4. **UI/UX 由使用者決定**。未核准不變更既有標題、副標、版面、間距、字體、顏色、捲動、Sidebar、Popover、Modal 或操作入口。禁止任教單位名稱出現在不應出現的 UI。已確認的新功能 UI 也要沿用既有設計與元件。
5. **資料安全不可退讓**：永遠保護本機資料、歷史紀錄與未提交的編輯；全量替換、重大刪除、永久課程異動、匯入與還原須先完成適用的備份、驗證、預覽及確認。失敗不顯示成功。
6. **任務導向閱讀以省 token**：每輪先讀本節、當前里程碑及與任務相關的章節／檔案。不要無差別掃描全部歷史、commit 或整個 repo。

### 00.2 最後已知開發環境（只作歷史參考）

- Repository：`bananafu/aster-timetable`；分支：`dev/toki-4d-ui-subject-management`。
- 本機曾用 Mac `~/Developer/aster-timetable`、Windows 開發機；路徑、HEAD、dirty tree 均須當輪驗證。
- Formal 開發入口：`npm run dev` 後 `http://localhost:5173/?runtime=formal`（實際 port 以 Vite 顯示為準）。
- 歷史已知 HEAD：`3d01200fe276f4818e5d8db3c0c350669b7b74ec`；**不是當前 HEAD 保證**。
- 歷史 R5-S1 結束時有 3 個 tracked modified、0 個 untracked，未 commit/push；不得假設目前仍相同。
- 常用驗證：正式 `npm run test`（4 workers）、隔離 `npm run test:serial`（1 worker）、壓力 `npm run test:stress`（原自動 workers）、`npm run lint`、`npm run build` 及原 `npm run test:browser`。三模式維持原 5000ms；歷史 15000ms override 只留於第 09.14 節，不作 R4 預設。

### 00.3 最新已核定產品階段與下一步

**Roadmap 順序 [決策]**：先穩定 Formal V9 → 完成課表／跨日活動及永久異動缺口 → 教學進度 → 作業及評量 → Google 登入／手動 Drive 同步 → 全面發布驗收。先發布**完整教學功能本機版**，之後發布**Google 雲端正式版**。

**目前授權範圍**：R6-1F-R3（§09.33）。已核准「已配置／有歷史計畫安全改科目」與「刪科目時保留計畫並封存引用」的產品行為；實測現行 V12 無法完整表達不可變歷史科目、封存及暫無有效科目的計畫。已新增唯讀影響預檢與契約反證，不新增正式 schema version／key、不放寬 V12 validator、不遷移真實資料。最小 V13 候選、migration／rollback／帳戶方案在 §09.33，須使用者另核准後才實作；現有 R2 安全操作與 R1 UI 保留，未把兩項核心功能列為完成。

**前輪 R6-1F-R2 里程碑（保留）**：R6-1F-R2（§09.32）。使用者核准先完成 V12 科目下拉、明確任課班級及分組、無引用計畫改科目、可安全刪除的科目／計畫原子操作；有歷史配置的計畫改科目、永久刪科目但保留計畫先阻擋，不能猜測或遷移真實資料。整體 PARTIAL，Playwright 15／15、TypeScript／build／lint／diff check 通過；Vitest 111／112，唯一舊 reader harness build 失敗在起始快照同樣重現，保留未算 PASS。

**前輪 R6-1F-R1 里程碑（保留）**：R6-1F-R1 僅修正刪除課表設定區塊／確認 Dialog、課程編輯教學資訊及依班級查閱的摘要／空狀態（§09.31）。沿用有效 App 主題與既有元件，未改 V12 schema、Migration、Host、Persistence、Auth、帳戶隔離、Runtime Gate 或資料操作 callback。定向 Vitest 45／45、Playwright 19／19、TypeScript／build／lint／diff check 通過；四項實際瀏覽器截圖已留證，人工 UI／UX 尚未驗收，整體 PARTIAL。

**前輪 R6-1E 里程碑（保留）**：使用者接受 R6-1D 教師班級隔離、跨教師同名班級與一鍵刪除功能；CSS 微調延後。本輪 R6-1E 已完成 V12 正式程式接線與隔離驗證（§09.30）：沿用單一 teaching Host／Storage Port／revision transaction，V11 來源保留並進入明確升級確認，只有完整備份、無損映射、正式 receipt 與 activation journal 均驗證後才掛載 V12；新帳戶可經原首次設定直接建立 V12。正式 Gate 只做所需版本辨識／舊 writer 防護。既有 UID＋Firebase project namespace、登入／登出／離線與草稿保護保留；沒有腳本操作真實 browser storage、真實帳戶 activation、部署或 Drive。技術判定 PASS，實際帳戶須由使用者核對來源、未排課班級 owner 並確認啟用。歷史 R5／R6-1C-R6 的 PARTIAL 與原證據保留，不重新診斷。

### 00.4 狀態快照

| 項目 | 狀態與證據性質 |
|---|---|
| Formal V9 專案／課表、科目班級、固定課程、單日異動、OneOff、跨 A/B 交換 | `[歷史驗收]` 有先前實作與測試報告；需重新確認當前 checkout |
| 單日 Meeting／Activity CRUD、5 分鐘步進、週首星期日、A/B／開學週次 UI、JSON 匯入匯出 | `[歷史驗收]` R5-B 系列報告 |
| 本機備份輪替修復 R5-S1 | `[歷史驗收]` Vitest 1585/1585、Playwright 41/41、lint/build PASS；當時未提交 |
| 跨日／全天 Activity（R5-C2） | `[歷史驗收]` Formal V9 實作；2026-11-22 報告：Vitest 1593/1593、相關 Playwright 9/9、lint/build PASS；2026-12-05 本輪完整 Playwright 43/43 PASS。產品驗收仍由使用者確認 |
| 永久修改／交換／結束 | `[待驗證]` 不得直接沿用舊 V4「完成」宣稱 |
| 教學進度 | `[歷史驗收]` R4-UI、R5／R1／R2／R3 技術結果與失敗證據保留於第 09.12–09.15 節。`[決策]` R5 桌面／手機已人工驗收並凍結；方案 B 三模式已核准。R4 正式 4-worker 1774/1779、5 FAIL，其他完整結果與 Mac 接受決策／本機查核界線見第 09.16 節，最終 PARTIAL，未具結案條件。正式 V11 啟用與真實遷移仍關閉 |
| 作業／評量 | `[規劃]` 產品需求已核定，尚未進入本輪實作範圍 |
| Google 登入／資料隔離／Drive | `[R6-1C 隔離實作]` localhost DEV Preview 具有 UID＋Firebase project 隔離、本機／帳戶空間、明確首次複製及離線恢復。登入／Sidebar UI 已接受；本輪未操作真實 Google 登入。新增流程待人工驗收；Drive 與正式環境啟用未實作 |

---

## 01. 定位、範圍、命名與產品原則

### 01.1 產品定位 [決策]

- **Toki（とき／時）** 是**個人教師**的課表與教學工作管理工具；不是學校級多人協作、學生管理、成績個人檔案或教學資源庫系統。
- 包含五大領域：① 課表與課程異動；② 會議／活動與行事曆；③ 教學進度；④ 作業與評量；⑤ 個人資料、備份及系統管理。
- 不做獨立「教材資源管理」模組；不管理個別學生繳交紀錄或個別分數。未來跨裝置同步不等於提供多人共同編輯。
- 品牌是 Toki，不以個人原始資料名稱取代品牌；遷移須保留原始使用者資料，不得把某位使用者既有課表名稱當作通用預設值。
- 延續既有 Japanese Architectural Minimalism；不加問候詞或未經批准的裝飾。Repository／部署路徑／舊 LocalStorage key 不因品牌更名擅改。

### 01.2 權威層次與狀態標籤 [決策]

- 使用者最新明確決策定義產品目標；本文件整合之正式決策為 Codex 產品依據。程式碼／測試／當輪 Git 證據決定實際實作狀態。
- 相衝突時不得靜默挑一個技術方案。優先記錄差異，必要時另提決策。
- 舊 Roadmap 中的「完成」僅說明舊版本或當時階段；不得自動推定 V9 Formal 已完成。
- 本文對尚未決定的資料欄位只描述需求或候選設計，不構成新 schema 授權。

---

## 02. Project／Timetable／學校／科目／班級

### 02.1 所有權與資料關係 [決策]

- 一個 **Project** 為一個可命名的學期專案，建立時**必須填學年度與學期**；同學年度／學期可有不同名稱的 Project。
- 新建 Project **不自動建立 Timetable、學校配置、班級、課程或教學紀錄**；需教師後續自行新增。這不表示 `academicYear`／`semester` 可以省略。
- 一個 Project 可包含多個 Timetable、學校與其教學配置；一份 Timetable 對應一位教師、可跨多所學校／配置使用。
- `TeachingUnit`（內部資料概念）包含學制、各自的學期起訖日、A/B 週 anchor 與節次時間快照；各校節次 ID、數量、順序與時間不必相同。UI 不隨意露出任教單位名稱。
- **Subject 歸屬 Project**；透過 `TeachingUnitSubject` 關聯到適用配置。同名科目可在不同 Project 或學制配置中存在。從標籤移除科目只解除配置，不等於永久刪除 Subject。
- 班級屬明確的 Project／學校學制配置。可依國中 7/8/9、高中 1/2/3 與班號呈現如 701、802、910、101、202、310；既有資料須相容。 R6-1D 新決策為各教師課表獨立班級、可跨教師同名；V11 原資料仍保留 Project／TeachingUnit 共用語意。R6-1D 合成 V12 的必填 timetableId 與教師範圍唯一鍵已人工功能驗收；R6-1E 正式 Runtime 與安全遷移程式已接線（第 09.30 節），真實帳戶資料仍須使用者確認後才啟用。
- Lesson、OneOff、Meeting、Activity 與相應課表異動依 **Project＋Timetable** 隔離；不能因為相同學校／任教配置，就把事件套用到其他教師。無法安全歸屬的舊異動保留為 unresolved，不參與正式排課。
- 教學進度以 Timetable 和班級／科目關聯；作業及評量依適當 Project、Timetable、班級／科目歸屬隔離，避免跨課表污染（具體實體形狀待設計）。

### 02.2 建立、編輯、封存、刪除 [決策]

- 新建 Project 一律空白（除必要專案基本欄位）。無教師課表時，依既有規格停用需要 Timetable 的新增課程入口。
- Project 可封存；**封存後全部內容唯讀**，包括進度、作業、評量等；修改前必須由使用者重新啟用。
- 刪除 Project：重大結構操作，先列出完整影響、完成備份／驗證、再明確確認。不得跨專案誤刪。
- **R6-1D [新決策]**：教師課表經既有樣式的二次確認、完整影響與保護備份後，可由同一 Host／transaction 一次刪除此課表及明確專屬資料，不要求先逐筆清除依賴。其他教師、共用學校／學制／Project 不刪；無法安全決定歸屬的跨課表引用仍阻擋。此授權取代原「有任何引用便不得刪除 Timetable」的產品限制；目前只接入隔離 V11 Preview，舊正式 Runtime 仍沿用原 guard，未啟用正式 V11。封存唯讀、原子安全及 receipt 不變。
- Subject 被課程、歷史版本、替代、單日課等引用時不得永久刪除；班級等關聯資料也需保護引用。移除科目配置與永久刪除分開。
- 學校可直接發起刪除，不需先逐筆刪除學制。預覽目標學校、所屬學制及專屬節次時間、實際引用；確認後由同一 V11 Host 以單一原子 mutation 刪除學校及可安全刪除的所屬配置。有班級、科目配置、課程、異動、事件、教學或修復歷史引用時拒絕並說明原因，不連帶刪除歷史。沿用備份、backup readback、revision、Web Lock、receipt、封存唯讀及過期確認保護；取消或備份失敗不得部分刪除。保留單獨刪除學制及既有最後一筆保護。
- 學校與學制管理入口和科目、班級管理同層，從專案設定移出，不保留重複入口；重用現有管理 Modal 與相同 canonical ownership，不使學校跨專案共用。
- 切換 Project、Timetable、篩選時，不能錯誤顯示他者課程／紀錄；已編輯未儲存內容先提示。

### 02.2a 各學制課堂時間設定 [決策；R3 整合]

- 同校各學制獨立管理時間表，明確以 School／TeachingUnit ID 選取與寫入；切換不可被最後新增項目覆蓋。一般畫面只顯示必要學校／學制名稱，不露出 UUID 或 TeachingUnit ID。
- 已有班級、科目配置或課程引用，仍允許修改既有節次起訖時間及顯示名稱、新增合法節次、刪除未被引用的節次。編輯既有節次保留穩定 ID，來源、移動目標與 OneOff 引用中的節次不可刪除。仍驗證合法起訖、5 分鐘刻度、學制內時間重疊及教師跨校衝堂，拒絕新增衝突。
- 學校／學制歸屬、學期及 A/B 錨點等結構身分仍有引用保護。時間修改不能夾帶其他集合或歷史改寫。
- Resolver 依目前配置呈現排定課表；既有契約未提供節次生效日期版本，故無法重建過去配置的課表時間。不得為此回填或改寫教學紀錄；實授日期、分鐘、換算基準及分配證據使用原 immutable 快照。

### 02.3 複製為新學期 [決策]

- 「建立空白 Project」與「複製為新學期」是**兩種不同操作**。
- 複製時可選 **只複製基礎設定**或**加上有效固定週課表**。複製前預覽選取範圍與影響。
- 多份 Timetable 時，**預設全部選取，允許取消個別教師課表**。
- 基礎設定包含適用的學校、學制、科目、班級、教師課表資訊與節次制度；目的學期起訖日和 A/B 基準必須重新設定或確認。新物件重建合法 ID 並維持引用。
- 若選固定週課表，只取教師指定基準日期當時有效的固定模式（EVERY／A／B 等），不複製歷史有效日期版本或過期／未來的歷史操作。
- **不複製**單日調課、取消、補課、會議活動、逐堂教學紀錄、作業、評量與歷史結果。來源資料保持不變。
- 若來源在預覽到儲存之間改變，拒絕過期操作；取得正式 persistence receipt 才顯示成功。

### 02.4 同 Project 內複製 Timetable（保留舊文件有效描述；V9 需回歸驗證）

- 這與跨學期複製不同。舊 Roadmap 4C-3C-2E 規範：指定基準日、僅取當日有效固定週課表，不複製單日異動，名稱預填「（副本）」、教師姓名沿用，重新產生 timetable／lesson／series ID；來源受保護、封存不可操作、寫入確認才切換。
- 屬**歷史實作契約**，可能沿用其安全原則，但不可把其中「Project 共用事件」當成現行 V9 的事件所有權。

---

## 03. 課表、課程異動、會議與活動

### 03.1 課表檢視與日期 [決策]

- 預設單日列表；週視圖可水平捲動，五天／七天模式由教師切換。週首為**星期日**，依各 TeachingUnit anchor 計算 A/B 週與開學週次。
- 總課表可顯示 A/B 週課程的混合情境，必須清楚呈現週型；學校／學制篩選不可漏出或誤入其他教師課表。
- 跨校總覽以實際上課時間排序，不以不同學校節次 ID 強制對齊。衝堂採半開時間區間；時間剛好相接不算衝堂。
- 總覽行事曆為行程閱讀介面，不提供頂部「新增」或「本週行事曆／新增課程」操作；維持七欄、日期週次、今天、課表切換、卡片、詳細資訊、配色及捲動。我的課表及其他頁面原有新增能力不受影響。
- 今天高亮、日期導航、週首、原有欄寬與捲動已形成 UI 契約，非特定任務不得更動。

### 03.2 課程與異動 [決策]

- 固定課支援 EVERY／A／B 及 effective-dated 版本。教師在統一 LessonEditor 內區分「**僅此次**」和「**自指定日期起**」。
- 固定課程撞堂須呈現衝突科目、班級、輪週或日期、節次與實際時間。不同學制按教師課表的實際時間與輪週契約判定。真正的 Host、revision、backup、receipt 故障須保留各自錯誤，不能一律說成撞堂。
- 單日取消、移動、替代、交換、撤銷；OneOff 的新增／修改／刪除、補課，是獨立操作，不覆寫固定課表。
- 同日／跨日交換應為原子操作，拒絕不合法 scope；單日移動可跨 A/B 週但**禁止跨學期**。預設拒絕衝堂，非使用者明確確認不得製造例外。
- 永久異動只改生效日以後的課程版本，歷史及既有教學紀錄不可被靜默回寫。
- 當前 V9「永久結束」和「永久交換」的實際 domain／UI 接線仍須稽核，不因 V4 先前報告完成而跳過。
- 課程卡片點擊仍沿用 LessonEditor；教學紀錄由單日課表狀態圖示直接開啟共用紀錄 Modal，LessonEditor 的教學資訊預設展開、可由教師收合；作業、評量操作入口融入既有詳情，不先插入額外 Popover。週課表與總課表保留原有卡片。Sidebar Logo 仍為收合入口；課表切換用 Popover 小視窗，非普通下拉。
- 新增課程入口維持既定的固定課、單日課、管理科目、管理班級等配置；管理科目／班級的既有特殊連續建立與 Modal 行為不得被新共通規則覆蓋。

### 03.3 Meeting 與 Activity：單日 [決策／歷史驗收]

- Meeting 與 Activity 屬於**指定 Timetable**，不得自動複製到相同 Project 的其他教師。
- 會議與活動管理視窗只有一個「新增」入口，共用表單內以類型下拉選擇「會議／活動」。切換類型保留共用欄位；Meeting 保持單日，Activity 保持全天及跨日。以既有新增會議表單為視覺基準，全天 checkbox 與標籤對齊，全天時隱藏不適用的時間欄位。
- 既有正式 Event Manager／Modal 支援列表、名稱、日期、起訖時間、地點、備註、編輯、刪除確認；新增前需要 Timetable。
- 時間輸入以 **5 分鐘**為步進；舊資料若有非 5 分鐘時間，不能在載入時靜默改寫。
- 刪除通過既有高風險安全路徑；Meeting 暫時維持單日，不做重複事件。

### 03.4 跨日／全天 Activity [決策／R5-C2 歷史驗收]

| 項目 | 行為 |
|---|---|
| 識別 | 一筆 Activity、一個 Event ID，不為每天製造不同事件 |
| 日期 | 起日與迄日皆包含；單日舊事件必須相容 |
| 時間 | 支援全天與指定起訖時間；晚於起日的結束時間可跨午夜 |
| Meeting | 繼續只支援單日 |
| 顯示 | 日期標題下、一般卡片上方的連續 bar；跨週裁切及低調續接 |
| 五天模式 | 僅週末發生的 Activity 顯示低干擾提示，不假裝落在平日 |
| 編輯 | 點 bar 開啟既有 Activity Modal |
| 範圍 | 新增／編輯不得超出所屬 TeachingUnit 的學期；舊合法資料不得因新規格被追溯拒絕 |
| 篩選 | 遵守學校／學制與教師課表的現有隔離與檢視 |
| 不做 | 重複活動、無授權的欄寬／捲動／A/B 算法變更 |

- **最終資料契約**：維持 Formal V9 與原 Event ID。`date` 為起日；`endDate?: string` 為含端點的迄日，缺省表示單日；`allDay?: boolean` 缺省表示原有指定時間語意。全天 Activity 使用 `allDay: true`，不儲存 `startTime`／`endTime`；指定時間 Activity 必須有有效起訖時間，同日結束時間晚於開始時間，跨日以完整日期與時間比較。Meeting 維持單日。
- **安全與相容**：新建／修改驗證起迄兩端均在所屬 TeachingUnit 學期內；舊單日 Event 與舊 V9 JSON 保持原有語意，不追溯改寫合法歷史資料。新欄位由 V9 原生 validator 驗證；供 V8 驗證使用的暫時時間投影不得寫入持久化狀態。Project 複製／刪除及課程異動回傳 V9 時保留 Activity 原欄位；所有寫入沿用單一 Formal V9 Host、safe update、revision／Web Locks、備份與 Recovery 路徑，不新增 storage key 或平行 Host。
- **驗收紀錄**：2026-11-22 R5-C2 實作報告記錄 Vitest 1593/1593、定向 Playwright 9/9、lint／build PASS；涵蓋跨週 bar、五天／七天、建立／編輯／刪除、JSON 與備份故障。2026-12-05 執行 repo 既有完整 `npm run test:browser`，Playwright **43/43 PASS**。此為技術及自動化驗收；產品 UI/UX 最終確認依第 10.2 節由使用者完成。

---

## 04. 教學進度追蹤 [決策；完整產品契約待實作]

### 04.1 學期課程計畫、單元與章節

- 同時管理**章節／單元進度**與**逐堂實際教學紀錄**，兩者有關聯但獨立保存。班級進度按 Project、Timetable、班級、科目及所用大綱隔離；同科目可供多班共用同一大綱，也可使用不同大綱，共用大綱不共用班級進度。
- 使用者操作層級為「課程計畫 → 單元 → 章節」。V11 canonical `OutlineRevision.chapters[]` 是畫面上層「單元」，其 `Chapter.units[]` 是下層「章節／詳細授課項目」；只做 presentation terminology mapping，不交換 ID、不更改父子關係、不重解釋歷史。既有狀態、unitRefs 與時間分配仍參照下層 canonical Unit，不另創上層狀態或重複統計。
- 單元與章節名稱自由輸入，不強制自動編號；各有名稱、備註與預計授課節數。支援逐筆新增、批次貼上、拖曳排序與上下移動。桌面管理介面為左右分欄 Modal；手機採全螢幕逐層進入。課程計畫本身具獨立自由名稱，新建與複製必填非空名稱，可同名但 identity 不同；建立後允許教師改名。
- 課程計畫操作流程的正式決策：保留「先建立單元，再逐筆／批次建立章節」及「先貼章節、勾選後原子分組」兩種方式；批次工具只在對應操作時顯示。計畫配置給班級後，課表、班級進度與時間軸的逐堂紀錄應讀取同一份計畫版本；同計畫多班各自保存進度與紀錄。紀錄仍支援自由文字、詳細內容、下次預計進度、備註、多選、時間分配與草稿。
- **R4-UI 整體版面已接受**：保留 254px 左欄、計畫與單元／章節樹、選取色、23px Modal 標題、20px 工作區標題、既有留白及層級；右欄依選取項目只編輯計畫、單元或章節，手機保留全螢幕逐層操作。建立與編輯分開，批次工具按需開啟；沿用既有 token。不另建導覽系統、不增加統計、徽章、搜尋列或說明區塊。
- **獨立名稱與舊資料**：`CourseOutlineV11.name?:string` 是穩定計畫本體的可變 metadata；不是不可變內容 revision 的欄位。新建／複製與教師正式命名必填非空文字，沿用既有名稱欄位的自由文字契約，不新增格式、唯一性或任意長度限制。舊資料缺欄位仍保留原始 bytes 與 ID，只顯示「未命名課程計畫」；不猜測、不回填預設文字，也不要求先命名才能查閱歷史或編輯原內容。改名顯示目前計畫名稱，歷史內容仍按原 revision／assignment 引用；單純改名不建立內容版本、不複製計畫、不重算進度／時間。
- **返回操作**：現有導覽區顯示左箭頭與「返回課程計畫清單／返回課程計畫／返回單元」，依真實上一層決定；至少 44px 點擊高度，沿用既有 hover／focus。層內返回保留目前編輯值；離開有修改的計畫時依 R6-1C-R4 提供「繼續編輯／放棄變更」，不再提供規劃草稿寫入；既有草稿不因放棄編輯而刪除，乾淨返回不額外確認，不關閉整個 Modal 或重設其他狀態。
- 可先逐筆／批次建立並儲存全部上層單元，允許單元尚無章節；稍後選取單元，再逐筆／批次補齊章節。也可先批次貼上章節，從未分配清單勾選一個或多個、輸入上層單元名稱後一次歸入；提供全選／取消選取。依 R6-1C-R4，新的未分配章節只在本次編輯記憶體中，全部歸組後才允許正式儲存，離開須確認放棄；既有隔離規劃草稿仍可讀取／恢復及明確捨棄，不新增草稿寫入，不寫入違反外鍵的 canonical 資料。按穩定 ID 分配而非同名猜測，已歸入者不得重複建立，正式發布維持單次原子寫入。
- **R6-1C-R2 預計節數雙向連動**：輸入單元總節數後平均分配至所屬章節，餘數由教師選擇章節；直接編輯章節節數則精確加總回單元。未建章節時可先保留總數；覆蓋既有章節配置必須確認，取消不套用。既有不一致資料不背景修正，依教師本次節數／章節操作方向一致化；缺省與零保持區別，小數依既有合法精度處理。另顯示章節加總，不把上下層再相加為學期總量。複製計畫建立新 ID；更換計畫保留舊配置、版本及歷史引用。
- **R6-1C-R4 儲存與階層**：計畫 Modal 保留右上角叉叉與底部右側單一「儲存」，不再有一般儲存預覽、保留規劃草稿及底部關閉。驗證後直接走既有單一 Host／備份／Lock／revision／readback／receipt；成功才顯示已儲存並關閉（新建與編輯相同），失敗保留編輯值。原班級配置、複製及節數重分配的必要確認保留。左欄每個單元有獨立框與箭頭，箭頭只控制章節顯示，多單元可同時展開，單元／章節名稱仍進入原編輯器，不改右側流程或 R3 工作區 Accordion。
- **R6-1C-R3 計畫連動**：從指定班級／科目新建並確認儲存計畫時，計畫、內容 revision 與目前班級 assignment 在同一 Host transaction 完成；預覽及規劃草稿不建立正式關聯。選擇既有計畫後沿用原「預覽班級配置／確認」流程，依穩定 outline ID 建立關聯，不複製整份計畫、不依名稱猜測。內容改版的確認會更新已連結此計畫的班級，保留每份舊 revision、assignment 與教學引用；未連結同科班級不會自動套用。各班狀態及實際分鐘獨立，資料讀回及 receipt 成功後即更新畫面，不要求重整。
- 工作區原管理入口為「學期課程計畫」，沿用同一 Outline／revision／assignment 與管理 Modal，可建立、管理及配置班級；課程計畫與逐堂紀錄為不同操作階段，不新增 Sidebar 項目或平行 canonical 計畫。
- 允許學期中更換課程大綱，先確認影響並保留舊大綱、已記錄的單元關聯與歷史。跨班比較僅供查閱，可由比較表進入班級詳細進度；比對須依穩定的大綱與單元識別，不得僅依顯示名稱。
- 尚未建立課程大綱時仍可建立自由文字教學紀錄。單元狀態與教學紀錄各自獨立；取消課程或紀錄均不自動標示單元完成。

### 04.2 逐堂教學紀錄

- 從課表、班級進度、時間軸進入新增；全部入口使用同一紀錄編輯流程。已有紀錄時先列出本堂紀錄，可編輯或新增另一筆；同一課堂可有多筆紀錄，同一班級／科目同日兩堂課也可各自記錄。
- 每筆紀錄保留實際授課日期、授課單元（可多選）、實際教學內容、教學備註及**獨立的下次預計進度**；授課單元或教學內容至少填一項才可儲存。教學備註預設收合；下一堂可由教師手動帶入上次計畫。
- 有適用計畫時直接讀取班級／科目與該日期有效配置，教師選擇上層單元，再複選所屬章節／詳細授課項目，填本堂內容、下次進度及選用備註。最低要求及正式 unitRefs 對應下層授課項目或內容，不要求每堂重新輸入計畫名稱；無計畫仍可自由文字記錄。選取上層單元只是操作篩選，不改 canonical 計量層級。
- 允許未關聯課堂的紀錄；未建立大綱時可用自由文字記錄。未來課堂可查看教學資訊，但不得建立實際授課紀錄。已關聯課堂使用該次排定時長並保存歷史時間快照；日後課堂異動不得自動改寫。未關聯紀錄可選填實際授課分鐘數，未填仍可保存但不計入授課節數。
- 多單元授課時間預設平均分配，可由教師以 **1 分鐘**精度調整；實際分鐘除以當時該班級／科目的**標準課堂分鐘快照**為節數，顯示至小數點後兩位，內部計算不得過早四捨五入。無法可靠唯一判定基準時須由教師明確選擇，不可按學制寫死 45／50 分鐘。同一課堂多筆紀錄共用課堂時間分配，不得逐筆重複計算整堂課；新增、編輯、取消、恢復或重新關聯若須調整分配，先預覽影響並明確確認，不默默覆寫手動分配。無單元但有分鐘的有效紀錄計入班級／科目總量，分鐘留為未分配；詳細規則見第 09.6–09.7 節。
- 紀錄成功儲存後提供可略過的單元狀態更新確認；**單元狀態不隨紀錄自動變更**。狀態更新若失敗，不得讓已成功寫入的紀錄消失。未取得可驗證 receipt 前不顯示成功，也不盲目重新提交。
- 預計課程日期與實際授課日期分離。課程搬移、取消或永久版本異動不得自動覆蓋教學歷史；重新關聯須再驗證來源、明確確認，且不得自動修改實際授課日期。補課可有獨立紀錄，也可明確連回原取消課；顯示有效歷史課程版本。
- 保留編輯、取消、恢復與永久刪除。永久刪除須獨立授權、引用檢查、影響預覽、保護備份與二次確認；封存資料唯讀，跨分頁過期 revision 與備份失敗時拒絕寫入。

### 04.3 教學進度主頁、課表與時間軸

- Sidebar 原有設計保持不變，另有「教學進度」統一入口。主頁採**依科目分組的班級清單＋詳細進度工作區**；班級名稱下顯示進行中的單元，不顯示任教單位名稱，也不新增統計儀表板。
- **R6-1C-R1 任課分類**：依所選 Project／Timetable，以學期內實際固定課、單日課及可驗證替代的穩定 Subject ID＋Class ID 建立去重配對，不以學制科目配置推定所有班級都任教該科。明確的既有課程計畫配置、進度、紀錄及時間歷史保留原 scope 的查閱關聯；課表變更不刪除或自動重新關聯歷史。同班同科多堂僅一張卡，同班實授多科分別列入；無計畫或紀錄的實際任課班仍顯示。保留既有標題、卡片、左右分欄與所有入口，不新增控制項。
- **R6-1C-R3 單元 Accordion**：班級詳細工作區每個單元有獨立完整方框，標題含箭頭、名稱、預計與實際節數；章節在框內縮排，保留章節名稱、預計／實際及既有狀態操作。點擊整個標題收闔，可同時展開多單元；首次展開進行中章節所屬單元，沒有進行中則展開第一個。展開狀態只在當次 React UI，不寫入資料、偏好或章節狀態。此為本輪明確核准的工作區視覺調整，不延伸重設計計畫 Modal。
- 工作區明確提供「依班級查閱／依單元查閱／跨班比較／時間軸」。依班級看適用計畫及授課項目；依單元從實際計畫選擇上層單元／下層章節，查看適用班級的授課項目狀態與節數，無紀錄仍可查閱已規劃內容。沿用 `compareClassesV11()`、穩定 outline／node ID 及 Project／Timetable／Subject／Class scope，不按名稱混合計畫，不把缺省狀態虛構為未開始，也不製造未定義的上層綜合狀態。保留比較表前往班級詳細進度、唯讀跨班比較及日期分組的教學時間軸；紀錄與班級進度可互相導航，不自動改變彼此狀態。時間軸可看全部班級或單一班級，預設最新日期在前、可切換排序；紀錄預設摘要，點擊展開；已取消紀錄預設隱藏，可透過篩選查閱。
- 時間軸與篩選只顯示目前 Project／Timetable 資料。篩選偏好依各教師課表獨立保存在本機，重新整理後仍保留；失效班級／科目篩選須清除並提示。教學報表與紀錄匯出延後開發。
- 單日課表增加教學紀錄狀態圖示，點擊直接開啟共用紀錄 Modal；未記錄提醒只使用此圖示，不新增每日提醒摘要或主動通知。LessonEditor 教學資訊預設展開，可由教師收合；課表與課程異動原操作保持不變。

### 04.4 手機與未儲存草稿

- 手機版班級切換使用頂部 Popover 選擇器；逐堂紀錄使用全螢幕 Modal、底部固定儲存；跨班比較可橫向捲動並固定左側單元名稱。手機資料列表沿用直向卡片原則。
- 教學紀錄草稿保存在本機，重新整理後可恢復；草稿不屬正式紀錄，不參與有效紀錄或授課節數統計。離開有未儲存變更時提供「捨棄變更／保留草稿並離開／繼續編輯」三種操作。
- 草稿須遵守 Project／Timetable 隔離與多分頁過期保護；正式儲存成功後清除對應草稿。封存、刪除或課堂來源變更時不得將舊草稿無檢查地套用到新資料。

---

## 05. 作業與評量 [決策；規劃中]

### 05.1 作業

- **班級層級管理，不處理個別學生繳交**。欄位：名稱／內容、指派日期、選填截止日期、關聯單元（可視需要明確關聯一堂課）、狀態、備註。
- 正常作業狀態：**已指派／待收件／收件中／已完成**；**已取消**是保留資料且可復原的取消狀態，不與逾期混同。逾期是由截止日計算出的顯示條件，不自動更改原狀態。
- 可以一次指派多個班級，**每班產生獨立的狀態／紀錄**；一般編輯預設只影響目前班級。批次編輯必須顯式勾選、預覽受影響班級／欄位並確認。
- 作業的指派及截止日期不因相關課程搬移、取消自動調整；提供重新關聯提示。已完成作業仍可編輯，重大日期／狀態／成果修改須確認。
- 取消保留並可恢復；**永久刪除允許但須引用檢查、影響預覽、事前備份與二次確認**。
- 無截止日就沒有截止日提醒。歷史作業保留在原學期，不複製至新學期。

### 05.2 評量

- 班級層級評量時程與**班級統計**，不儲存個別學生分數；內建類別並允許自訂類別。
- 評量狀態：**已安排／已施測／已登錄結果／已取消**；取消保留可恢復。永久刪除同作業安全規則。
- 滿分為可設定的數值，不限 100 分；班級平均、最高、最低與教學反思為可選欄位，可部分填寫，但提供一致性驗證（例如分數不能超出合法範圍）。
- 可從課表、進度頁與作業／評量總覽建立；可跨班建立但日期、狀態與統計依班級獨立。課程異動不自動修改評量日期，僅提示檢視。
- 歷史評量與統計保留在舊學期，新學期不自動複製。

### 05.3 提醒與總覽

- 作業截止日**前三天、當天、逾期**時提供站內提醒；本次使用期間允許暫時忽略，重新開啟 Toki 後可依條件再提示；無截止日無提醒。
- 首頁保留課表主體，僅**一行低干擾提醒摘要**，點擊進入完整待辦；不新增侵入式彈窗。
- Sidebar 有「作業與評量」獨立入口；統一總覽以**待處理與日期**排列，支援班級、科目、日期、狀態等適當篩選。管理頁與首頁的顯示邏輯不同，避免重複大型 Dashboard。
- 新增與編輯採獨立總覽＋Modal；在 LessonEditor 補充快捷操作。新模組的表單需保留未送出的內容及錯誤訊息。

---

## 06. UI/UX 完整契約 [決策]

### 06.1 導覽與視覺

- 保留現有 Toki 視覺與課表首頁；**不重新設計整個網站**。首頁以課表為主，提醒僅一行摘要。
- Sidebar 主要入口：課表總覽、會議與活動、教學進度、作業與評量、專案／設定（實際現有名稱與階層應先核對，不擅改）。教學進度與作業／評量同時提供課表快捷入口。
- 科目管理使用既有 Lucide `LibraryBig`，教學進度使用 `ListChecks`，語意與外形須明顯區分；尺寸、線條、色彩、選取、hover、Sidebar 排列與間距保持原狀，只調整這兩項功能圖示。
- Sidebar Logo 是收合控制；課表切換採 Popover 小視窗（不是一般下拉）。保留單日列表預設、週視圖水平捲動、日期導航、高亮及 A/B 標記。
- 不將內部 TeachingUnit 名稱無故顯示成 UI 標題／標籤；新功能不擅增按鈕、統計卡、次頁或其他設計。

### 06.2 Modal 與表單共通操作

- 沿用既有 Modal 的 ESC、明確關閉按鈕、取消操作；**教學紀錄有未儲存修改時**，提供「捨棄變更／保留草稿並離開／繼續編輯」；其他新模組維持「繼續編輯／放棄變更」確認，均不得自動丟棄。
- **新模組**新增成功後 Modal 保持開啟，方便連續新增；編輯成功後關閉並更新列表。R6-1C-R4 課程計畫為使用者核准例外：新建／編輯皆直接儲存，receipt 及資料讀回成功後關閉並提示。既有科目、班級管理的特殊「建立」入口或 Modal 連續新增契約優先保留，不能全面覆寫。
- 資料只在持久化成功後顯示成功；失敗保留輸入內容、不自動關閉，顯示適當錯誤訊息與出錯欄位。
- 從課表新增時可預填班級、科目、日期，但需允許教師檢查；非必要備註不強迫填寫。教學紀錄的實際授課日期及未來課堂限制依第 04.2 節。
- 批次操作預設只修改目前對象；跨班明確選取、預覽、確認。已完成紀錄的重大變更要求確認。
- 保存篩選與檢視偏好；若原所選班級／科目失效，清除失效條件並告知使用者。
- 操作應具鍵盤焦點、標籤、可辨識的關閉與合理無障礙語意；是否為現有元件的缺陷要先驗證。

### 06.3 7 項已核定共通例外

1. **儲存失敗**：維持視窗、內容與錯誤，不誤報成功。
2. **其他分頁改資料**：提示衝突，拒絕直接覆蓋更新後資料。
3. **切換 Project／Timetable 有未儲存資料**：先確認放棄或繼續編輯。
4. **篩選無結果**：清楚顯示空狀態，而非沒有說明的空表格。
5. **篩選對象已刪／失效**：重設失效篩選並提示。
6. **手機大量欄位**：可以垂直捲動，儲存／取消仍可使用。
7. **批次編輯**：先預覽受影響紀錄與欄位、確認後寫入。

> 這七條是新功能的共通保護，不授權改變已確認既有特殊流程。不要把「記住個人偏好」誤實作成未經確認的背景雲端同步。

### 06.4 桌面／手機

- 桌面以完整列表與原有 Modal 為主；手機資料清單改用**直向卡片**，新增編輯採**全螢幕**編輯介面。
- 核心功能在不同螢幕尺寸均可使用；原本週視圖的水平捲動契約獨立保留，不因手機卡片式新管理頁而全部替換。

---

## 07. 本機儲存、JSON 備份與 Recovery [決策]

### 07.1 基本保護

- 本機資料為主要操作來源，完整支援離線。依 Runtime Gate 沿用 Formal V9／V10 各自的單一版本 Host／Web Locks／revision／safe update／receipt／Recovery，任何持久化寫入須完成驗證；教學資料後續版本依第 09.5 節另行審查。
- 手動 JSON **匯出／匯入**保留；匯入先驗證文件與資料版本，再備份現有資料並經確認，採**全量替換**。不把匯入／還原誤當同步合併。
- 本機自動備份正常**最多 10 份**；歷史手動匯出的 JSON 另行保留，不受此輪替上限約束。
- 結構／高風險操作建立額外保護備份：例如刪 Project／Timetable、永久課程異動、匯入、重大刪除。平常單日操作遵循既有一般備份策略；未決 mutation／transaction evidence 需另外保護，不能為上限直接刪除。
- R5-S1 歷史報告為備份 rotation 修復 PASS；目前是否提交／推送仍待 Git preflight。不得刪除或壓縮真實 Recovery 證據。

### 07.2 還原 [決策]

1. 選擇來源：本機自動備份、手動 JSON 或未來 Google Drive 快照。
2. 驗證來源的資料結構、版本、完整性與可還原性；預覽來源、保存時間、將新增／修改／刪除的範圍。
3. **強制先對目前資料備份且驗證成功**，才可執行還原；不能選擇略過。
4. 取得使用者明確確認後，執行**完整替換**；比較合併必須使用獨立同步流程。
5. 寫入後驗證並回報；失敗保留原資料與故障證據，不能顯示已完成。

---

## 08. Google 帳號與 Drive 手動同步 [決策；R6-1E 正式 Runtime 程式接線完成、真實啟用待確認，Drive 未實作]

### 08.1 身分與資料隔離

- **R6 分階段決策**：R6-1B 當時僅建立 Firebase Authentication／Google Popup 身分驗證，共用未登入測試資料的歷史邊界見第 09.19 節。R6-1C 已另行授權並實作下列本機資料隔離，詳第 09.21 節；R6-1E 已接入顯式正式帳戶入口與 V12 確認升級；尚未部署或替使用者執行真實 activation，Drive 同步未實作。

- 長期使用 Google 帳號登入；雲端資料放在 Google Drive 的 **`appDataFolder` 隱藏應用資料區**，不是一般可見資料夾，也不是已決定使用 Firestore。
- 不同 Google 帳號各有**獨立本機資料空間、個人偏好與同步歷史**；不能直接讀寫彼此資料。無登入時的本機資料為獨立空間。
- 首次登入時由教師選擇：**維持原未登入資料**或**複製到目前 Google 帳號**；不得自動合併或移轉，來源資料保持不變。
- 離線只能使用**上次已選定的本機資料空間**；如要切換 Google 帳號，必須重新連線驗證身分。登出後仍可離線使用已選定的本機資料，但這不等於本機已加密或已具備共用電腦上的強身分防護；安全實作需獨立驗證。
- 帳號切換不得將帳號 A 的資料自動帶入或上傳至 B。

### 08.2 手動同步工作流程

- 離線正常編輯；**重新連上網路不自動同步**，使用者必須自行觸發。
- 三種明確操作：**上傳本機至雲端**、**下載雲端至本機**、**比較並合併**；所有雲端寫入前均需備份、預覽新增／修改／刪除及最終明確確認。不得默默覆蓋任何本機離線編輯。
- **衝突政策 B**：沒有衝突的差異自動**準備**合併，有同一筆紀錄雙邊異動的衝突則**逐項由使用者決定**，所有結果在最後仍需預覽與確認；沒有確認即不得寫入。
- 需維護最後共同同步基準（common ancestor／sync baseline）來判斷新增、修改與刪除；不得以兩邊最新狀態單純覆蓋。
- 雲端資料與帳號資料的 metadata、同步基準、版本摘要、操作嘗試識別碼、競爭更新檢查與驗證機制均須技術設計；與本機版本化 Host 的多分頁安全不同。
- 個人偏好包含：上次 Project、Timetable、五／七天模式、學校／學制篩選、提醒與暫時忽略設定，以及已確認要記住的新檢視／篩選偏好。**偏好跟隨 Google 帳號**；雲端同步仍受手動觸發規則，不做背景更新。

### 08.3 雲端快照、失敗與清空

- 雲端保留**最近 10 份已確認完成的同步快照**，不取代本機 10 份備份；故障／未決同步的必要證據**另外保護**，不能混在普通快照輪替中遺失。
- 同步中斷或回應不明：**保留本機資料**、不推定成功；重新連線後由使用者手動啟動檢查與重試，先核對雲端狀態再允許寫入。禁止背景重試。
- 允許獨立「**清空雲端 Toki 資料**」操作；顯示當前 Google 帳號、完整刪除範圍與快照影響，**二次確認**；**不清除本機資料**。不與日常同步中的單筆刪除混用。
- Google Drive 檔案內建修訂歷史不可直接當作 Toki 10 份可靠快照；快照保留、可驗證性及恢復需 Toki 自身管理。
- Google 登入與 Drive appDataFolder 的授權範圍、帳號／本機空間隔離、登出安全、版本競爭條件、儲存限額、快照寫入成功判準等都待實作前技術驗證；**不得宣稱已完成**。

---

## 09. 資料模型、相容性與技術風險

### 09.1 版本化正式資料契約

- 維持依 Runtime Gate 選定的單一 Formal Host。現有 V10 已承接 V9 來源並新增 `unitProgressStates`、`teachingSessions`；新實體／欄位須先稽核型別、validator、draft、adapter、Host operation、JSON import/export、舊 writer gate、備份、Recovery、Runtime Gate、revision／Web Locks。
- 必須尊重真實資料，保留舊 ID、歷史版本、無法安全歸屬的原始內容與修復 evidence；損壞最新 key 時不可靜默回退到舊 key 並覆寫。
- R5-C2 已在 V9 完成跨日／全天 Activity 的最小相容擴充；此結論僅適用該功能。第 09.4–09.5 節證成教學資料需升 V11；第 09.6–09.11 節記錄已核准統計規則與技術契約。R5-D-5B 已另行授權 disposable fixture 上的 schema、遷移及 Domain 實作，**沒有**授權真實資料遷移、正式 V11 啟用或可見教學 UI。作業／評量仍依其階段另行設計。
- 對進度、作業、評量所需新增資料先按階段盤點，避免每模組獨立造一套 Host 或反覆 migration。Google 同步帳號隔離需獨立高風險審核。

### 09.2 必須標記的風險

| 優先 | 風險 | 下一個證據需求 |
|---|---|---|
| 已驗收 | R5-C2 跨日／全天 Activity 的 V9 欄位相容與投影回傳 | 2026-11-22 定向驗收及 2026-12-05 完整 Playwright 43/43；後續改動須持續回歸 |
| 高 | 教學進度結構化大綱、多單元、未關聯紀錄與授課時間的 V10 相容缺口；作業／評量後續另設計 | 第 09.8–09.11 節 V11 候選、舊 V10 writer 防護、無損升版與還原測試 |
| 高 | 永久交換／永久結束在 V9 Formal 實際缺口不清 | domain、controller、UI、E2E 功能實測 |
| 高 | R5-S1 曾未提交；本輪 checkout 與任務提供的最近確認狀態不同 | 本輪 HEAD／工作樹已核對；歷史驗收與現在的關係仍須依實際 commit／測試證據判斷 |
| 高 | Google 帳號資料隔離、雲端同步合併、競爭更新與失敗重試 | 安全性、共同基準、快照驗證、故障注入及跨裝置測試 |
| 中 | 舊 V4／V6 全域 Subject／Project 共用事件混入 V9 文件 | 舊版規格標為已取代，僅保留遷移背景 |
| 中 | 錯誤日期／時區、跨校節次與 A/B 週、歷史有效區間 | 統一日期與時段純函式回歸測試 |
| 中 | 手機表單、Modal 焦點、可及性、真實瀏覽器捲動 | 手機及桌面 E2E／產品驗收 |

### 09.3 舊資料處理原則（保留有效的歷史技術知識）

- 有效日期版本 `seriesId`、`effectiveStart`、選用 `effectiveEnd` 必須保護歷史，避免重疊或缺口；單日異動獨立。
- 各 TeachingUnit 的節次 ID 與排序是兩件事；節次被引用不能靜默刪除。衝堂以實際時間半開區間判定。
- 來源不明的事件／異動不能隨便猜測 scope，不得為通過 validator 直接刪除；若需修復，先保存 evidence 並逐筆安全處理。
- 歷史 v3→v4、v4→v5、v5→v6 等 migration 說明仍是技術沿革，不直接定義 V9 的當前 ownership 或寫入路徑。

### 09.4 R5-D-4S：現有 V10 能力矩陣 [唯讀稽核；非實作驗收]

分類：**A** 現有 V10 已完整支援該項資料／API 契約；**B** 可在既有 schema 外擴充流程或展示；**C** 需要資料契約調整，單獨看可能沿用 V10，但仍須通過第 09.5 節完整相容驗證；**D** 現有 V10 無法安全支援，建議升版。以下「測」是**既有測試證據，這輪未重跑**；「缺口／建議」均指最小安全實作，不代表產品決策或完成狀態。原始碼路徑均相對 repository root。

| 範圍／需求 | 類 | 現有欄位或 API 與程式證據 | 既有測試證據 | 缺口、相容影響與最小建議 |
|---|:---:|---|---|---|
| E1 章節、單元、科目及班級歸屬 | D | `UnitProgressStateV10` 以 scope＋`chapter`／`unit` 字串記狀態，`Subject` 與 class 由 scope 驗證；`src/types/v10.ts:4`、`src/data/validators/v10.ts:27` | `src/data/migrateV9ToV10.test.ts:50`、`src/data/teachingMutationsV10.test.ts:142` | 無大綱／章節／單元實體與 ID。新增具 owner 的穩定 ID，狀態改參照單元；舊字串需無損保留，不能靠同名匹配。 |
| E1 同科目多份大綱、多班共用大綱、班級配置 | D | `AppDataV10` 只有兩個教學集合，`UnitProgressStateV10` 直接綁 class；`src/types/v10.ts:50` | `src/data/migrateV9ToV10.test.ts:27` | 無大綱集合及 class→outline 配置。建議一份大綱一個 ID，班級各有配置與進度；跨 Timetable 的 Subject 身分仍遵守既有 scope。 |
| E1 大綱複製、更換、歷史保留 | D | V10 僅有紀錄的 `originalLesson`／`history`，沒有大綱版本；`src/types/v10.ts:24`、`src/types/v10.ts:38` | `src/data/teachingMutationsV10.test.ts:84` 僅證明課堂重新關聯 | 複製須新 ID；更換須記生效與舊配置，保留歷史單元引用，拒絕默默重綁紀錄。 |
| E1 章節與單元排序、批次建立原子性 | D | V10 沒有大綱排序欄或批次命令；`src/types/v10.ts:4`、`src/data/teachingMutationsV10.ts:11` | 既有教學測試無此覆蓋 | 新版以明確順序與單次 Host transaction 寫入完整批次；驗證失敗時整批不落盤。 |
| E1 名稱、備註、預計授課節數 | D | 狀態只有 `chapter`／`unit` 字串；`src/types/v10.ts:11` | `src/data/migrateV9ToV10.test.ts:50` | 章節／單元各需結構化欄位與合法節數驗證；不得借用紀錄 `note`。 |
| E1 刪除引用保護 | C | 紀錄永久刪除只檢查 `migrationWarnings.entityId`；`src/data/teachingMutationsV10.ts:147` | `src/data/teachingMutationsV10.test.ts:172` | 大綱／單元建立後須逐類檢查配置、狀態、紀錄與歷史引用；有引用時拒絕或保留歷史版本，不能級聯清除。 |
| E2 多單元關聯 | D | 紀錄僅 `chapter`／`unit` 單組字串；`src/types/v10.ts:40`、`src/data/validators/v10.ts:92` | `src/data/teachingMutationsV10.test.ts:42` 證明多紀錄，非多單元 | 新版需單元 ID 集合及每單元時間分配；舊字串紀錄需可讀且不誤綁。 |
| E2 未關聯課堂 | D | `lesson`、`originalLesson` 必填且須有效候選；`src/types/v10.ts:38`、`src/data/validators/v10.ts:90`、`src/data/teachingMutationsV10.ts:113` | `src/formalTeachingManagementV10.test.ts:48` | 新版須顯式無課堂關聯型態、保留實際日期與 scope；不可造假 Lesson ID。 |
| E2 無大綱自由文字、最低儲存要求 | C | `content` 必須非空，`chapter`／`unit` 可空；`src/data/validators/v10.ts:92`；編輯 API 仍強制 lesson；`src/formalTeachingManagementV10.ts:150` | `src/data/teachingMutationsV10.test.ts:158` | 支援「單元或內容至少一項」及無大綱文字，需重新定義驗證；不能用必填內容規則擋住單元-only 紀錄。與未關聯課堂一起升版。 |
| E2 每筆獨立下次預計進度 | D | `TeachingSessionV10` 無專屬欄位，`content`／`note` 有固定語意；`src/types/v10.ts:30`、`src/data/teachingMutationsV10.ts:10` | `src/hooks/useFormalTeachingManagementV10Adapter.integration.test.tsx:93` 僅測內容／備註 | 新版增獨立欄位，下一堂手動帶入；不可塞進 `note` 或自動覆寫下一筆。 |
| E2 同課堂多筆紀錄 | D | validator 以同一 lesson instance 拒絕重複；`src/data/validators/v10.ts:87`、`src/data/validators/v10.ts:99`；重新關聯候選亦排除已佔用課堂；`src/data/teachingMutationsV10.ts:92` | `src/hooks/useFormalTeachingManagementV10Adapter.integration.test.tsx:42` 的兩筆是不同課堂 | 新版以紀錄 ID 辨識多筆，課堂參照允許重複；節數計算另依核定規則去重。 |
| E2 未來課堂不得建立實際紀錄 | B | `teachingCandidates` 只驗學期與當日有效課程，未驗相對今天；`src/data/teachingRelationsV10.ts:35` | `src/data/teachingMutationsV10.test.ts:250` 只驗 A/B 週 | 新增日期限制須在 Domain 與 UI 同時執行，定義時區基準並測邊界；無 schema 需求。 |
| E2 編輯、取消、恢復、永久刪除 | A | 四種命令、保留 history、獨立刪除授權；`src/data/teachingMutationsV10.ts:11`、`src/data/teachingMutationsV10.ts:147` | `src/hooks/useFormalTeachingManagementV10Adapter.integration.test.tsx:93`、`src/data/teachingPersistenceV10.test.ts:78` | 現有紀錄形狀下已有安全路徑；新版引用增加後須擴充刪除引用檢查及回歸，不得直接沿用舊檢查結果。 |
| E2 重新關聯、實際日期保留 | A | 獨立確認命令只更新 `lesson` 與 history，不改 `date`；`src/data/teachingMutationsV10.ts:133`、`src/data/validators/v10.ts:181` | `src/data/teachingMutationsV10.test.ts:84`、`src/hooks/useFormalTeachingManagementV10Adapter.integration.test.tsx:188` | 新版保留來源再驗證與日期不變；未關聯紀錄的新增／重新關聯需擴充型態。 |
| E3 既有課堂時間來源 | B | `resolveV9Day` 產生節次或單日課起迄時間；`src/lib/scheduleV9.ts:121`、`src/lib/scheduleV9.ts:183` | `src/data/teachingMutationsV10.test.ts:250` | 這是**排定課堂時間**，現有紀錄無實際授課時長快照；統計採何種時間來源須先決策，不能把課表時間直接宣稱為實授時數。 |
| E3 多單元平均與手動分配 | D | 紀錄無多單元或分鐘分配；`src/types/v10.ts:30` | 既有測試無此覆蓋 | 新版存明確分配與來源總量，驗證非負、精度與總量；平均預設及手動改動由同一表單提交。 |
| E3 同課堂多紀錄去重、取消／恢復統計 | C | 紀錄 `status` 可篩 active；`src/data/teachingMutationsV10.ts:66`；同課堂多筆目前被拒；`src/data/validators/v10.ts:99` | `src/data/teachingMutationsV10.test.ts:58` | 有效紀錄可排除 cancelled，但節數按課堂、紀錄或分配去重尚未決定；新版須避免重複計入。 |
| E3 未關聯紀錄時數、章節與單元預計節數關係 | D | 無未關聯時數欄，亦無章節／單元預計節數；`src/types/v10.ts:4`、`src/types/v10.ts:30` | 既有測試無此覆蓋 | 第 09.6 節已核准未關聯紀錄的選填分鐘及章節／單元獨立計畫值；V11 須分別建欄並驗證，不從 V10 補造。 |
| E3 分配精度、總量與驗證 | D | V10 validator 僅檢查日期、字串、狀態與關聯；`src/data/validators/v10.ts:78` | `src/data/migrateV9ToV10.test.ts:42` | 決定單位／精度後在新版 validator、Domain、匯入及回復路徑做同一規則，不以浮點誤差靜默改數值。 |
| E4 篩選偏好與 Project／Timetable 隔離 | B | Adapter 以兩個 ID 組 key，但只放 React state；`src/hooks/useFormalTeachingManagementV10Adapter.ts:37`、`src/hooks/useFormalTeachingManagementV10Adapter.ts:50` | `src/hooks/useFormalTeachingManagementV10Adapter.integration.test.tsx:42` | 切換時隔離已測；重整即失。可用獨立本機偏好 key、版本與合法 ID 驗證，不寫入正式 V10 document。 |
| E4 草稿重整恢復、新增／編輯識別、正式資料隔離 | B | Adapter 的 `editor` 只在記憶體，含 mode、id、snapshot；`src/hooks/useFormalTeachingManagementV10Adapter.ts:12`、`src/hooks/useFormalTeachingManagementV10Adapter.ts:37` | `src/hooks/useFormalTeachingManagementV10Adapter.integration.test.tsx:80` 只測當次掛載 | 用獨立本機草稿 key 記 scope、mode、record ID、來源 revision／digest；不得列入正式紀錄、匯出或節數。 |
| E4 多分頁、stale 草稿、成功後清除、封存／刪除／來源異動 | B | 正式寫入檢查 snapshot／revision；Adapter 只在當次成功後改 editor；`src/data/teachingMutationsV10.ts:39`、`src/hooks/useFormalTeachingManagementV10Adapter.ts:138` | `src/hooks/useFormalTeachingManagementV10Adapter.integration.test.tsx:128` | 草稿須自身版本與多分頁衝突檢查；receipt 確認後才清對應草稿；封存、刪除、課堂來源異動先隔離與提示，不能直接套用。 |
| E5 Sidebar、單日圖示、LessonEditor 區域 | B | Sidebar 目前僅總覽／課表／事件；單日 `OverviewCalendar.CourseItem` 點整張卡，LessonEditor 無教學區；`src/components/Sidebar.tsx:32`、`src/components/OverviewCalendar.tsx:45`、`src/components/LessonEditor.tsx:469` | `tests/browser/formal-v10-teaching-adapter.spec.ts:20` 只驗既有總覽 | 接入核定的新入口與單日狀態圖示；LessonEditor 教學資訊預設展開；保留原課程卡片及異動行為。 |
| E5 共用 Modal、桌面／手機樣式與 Adapter | B | `Modal` 有 ESC／焦點／關閉；Adapter 已有 editor、班級／時間軸投影，但尚未呈現產品頁；`src/components/Modal.tsx:4`、`src/hooks/useFormalTeachingManagementV10Adapter.ts:72` | `src/hooks/useFormalTeachingManagementV10Adapter.integration.test.tsx:41`、`tests/browser/formal-v10-teaching-adapter.spec.ts:5` | 共用同一紀錄流程，補全草稿、三選項、手機全螢幕與固定儲存；桌面大綱左右分欄與手機逐層介面另接 UI，不改既有視覺 token。 |
| E5 V9／V10 共用展示層風險 | B | V10 Host 投影成 V9 管理資料後共用 `FormalCompositionWithManagement`；teachingPort 只傳入未渲染；`src/FormalV10Composition.tsx:39`、`src/FormalV9Composition.tsx:104`、`src/FormalV9Composition.tsx:140` | `tests/browser/formal-v10-teaching-adapter.spec.ts:5` 驗 mount 唯讀 | 教學 UI 需由 V10 能力與正式 Runtime Gate 控制，防 V9／preview 誤顯、誤寫；共用課表展示修改須回歸 V9、V10。 |

### 09.5 V10／V11 相容判定與一次升版邊界 [歷史稽核；正式啟用未授權]

- **V11 升版方向已核准**。V10 的紀錄 `lesson`／`originalLesson` 必填、`content` 必填、單一 `chapter`／`unit` 字串且同一課堂只許一筆；`src/data/validators/v10.ts:21`、`src/data/validators/v10.ts:87`、`src/data/validators/v10.ts:90`。新增大綱 ID、多單元、未關聯課堂、單元-only 內容、下次計畫與時間分配會改變既有語意及不變條件，無法靠 optional 欄位完整表達。
- **舊 V10 Reader／Writer 風險**：舊 validator 對教學 row 只接受明列 keys（`src/data/validators/v10.ts:8`、`src/data/validators/v10.ts:21`），新欄位會被拒絕；若放在 root，`projectV10ToV9` 只排除兩個既有教學集合，而 `mergeV9ResultIntoV10` 以 V9 結果重建並只帶回兩集合（`src/data/v10Projection.ts:7`、`src/data/v10Projection.ts:14`），新 root 欄位可能遺失。正式寫入與教學命令也只認既有兩集合（`src/data/storageV10.ts:319`、`src/data/teachingMutationsV10.ts:10`）。即使個別 parser 暫時接受 root 未知欄位，也不能當作可保留的相容保證。
- **Import／Export／Exact JSON／Recovery**：匯入必須通過 V10 parser 並原樣提交 raw；匯出、receipt 與 evidence 比對精確 raw／digest；`src/formalV10JsonTransfer.ts:20`、`src/formalV10JsonTransfer.ts:40`、`src/data/storageV10.ts:272`。Recovery 也只解析 V10 候選並以精確證據完成／回復；`src/data/recoveryV10.ts:123`、`src/data/recoveryV10.ts:140`。不能在原 V10 key 偷換欄位或依賴舊程式忽略未知資料。
- **現有程式與既有測試顯示可沿用的安全模式**：V9→V10 候選保留舊實體並另加空集合，V9 原 key 不變；`src/data/migrateV9ToV10.ts:5`、`src/data/storageV10.ts:156`、`src/data/migrateV9ToV10.test.ts:14`。V10 寫入有 Web Lock、revision、事前 evidence、readback receipt；`src/data/storageV10.ts:272`、`src/data/storageV10.test.ts:102`，舊 V9 writer 被 activation conflict 阻擋；`src/data/storageV10.test.ts:124`。這些是**升版設計可重用的模式**，不是 V10 可直接承載新契約的證明。
- **最小 V11 集中範圍**：新增版本 key 並保留 V9／V10 key 和原始 evidence；一次納入大綱／章節／單元穩定 ID、班級大綱配置與歷史、單元進度參照、紀錄的多單元／無課堂變體、下次預計進度、授課時間及分配。保留舊 V10 紀錄原始語意與 ID；對無法安全對應單元的舊 `chapter`／`unit` 保留自由文字，不猜測同名單元。偏好與草稿使用隔離的非權威本機儲存，不作正式教學資料，也不加入本次 V11 document。
- **升版必要驗收**：V10→V11 純候選、validator、safe update、單一 Host／Runtime Gate、舊版本 writer gate、舊 V10 JSON 匯入策略、V11 匯出、備份／還原／Recovery、receipt、跨分頁及舊程式版本互斥，均需以無損 fixture、故障注入及真實瀏覽器回歸驗證。若舊程式可能開啟 V10，必須讓它對 V11 artifact fail closed；不可讓它寫入舊 V10 再覆蓋新版資料。本輪未執行升版或上述驗收。

### 09.6 R5-D-5A 已核准授課統計決策 [決策；實作驗收依當輪證據]

本節及第 09.7–09.9 節中的 Chapter／Unit、章節／單元為原 canonical 契約用語；2026-12-11 的使用者展示層級映射見第 04.1 節。映射不改變任何既有快照、unit ID、外鍵或統計演算法。

- **關聯課堂**：使用**該次課堂排定時間長度**；首次正式記錄時保存來源課堂參照、起訖時間、時區、整數分鐘數及快照建立時點。日後課表節次、單日課或課程版本變動不得自動改寫舊快照；重新關聯保留原實際授課日期和原來源／時間證據，涉及新的共用分配時須預覽確認。
- **未關聯課堂**：可選填實際授課整數分鐘數；未填仍保留紀錄，但授課節數貢獻為零。不得由備註或學校預設節次猜測分鐘數。
- **換算基準**：實際授課節數＝有效授課整數分鐘／該班級及科目適用的**標準課堂整數分鐘快照**。從當時課堂配置可靠且唯一判定；無法唯一判定時須由教師明確選擇並保留選擇證據，不能按國中／高中寫死 45／50。未關聯紀錄若填分鐘，也必須有有效基準；缺基準時拒絕提交有分鐘的新紀錄。歷史時間與基準不因後續設定變更重算。精確分數先加總，顯示時才四捨五入兩位。
- **多單元與多筆紀錄**：同一課堂的有效紀錄共用**一個**時間分配，單元依穩定 ID 去重；預設平均分配，教師可按 **1 分鐘**精度調整。手動分配不可被後續新增、編輯、取消、恢復、重新關聯靜默改寫；需要調整時先預覽影響並確認。取消紀錄不刪資料；群組若無有效紀錄，當前有效統計為零但保留原快照／分配，恢復須重新驗證有效分配。
- **孤立及未分配時間**：單元失去全部有效紀錄引用時，該單元分鐘轉為未分配時間；保留其他單元手動分鐘及原分配／操作歷史，不自動平均。恢復如與現況衝突，須預覽確認，不能覆蓋現分配。有效紀錄有分鐘而無單元時，分鐘計入班級／科目實際授課總量，但不計入章節或單元；整個群組無有效紀錄時不參與有效統計。
- **重新關聯與時間修正**：重新關聯只改課堂關聯，原實際日期、原始課堂、歷史分鐘、換算基準與分配證據均保留。時間修正是獨立命令，須預覽與明確確認；目標課堂已有時間群組時先檢查合併與計量衝突，不能直接相加、覆蓋、重複計量或自動改寫歷史。
- **數值**：持久化整數分鐘，驗證分配非負、合計不超過來源分鐘；內部加總用整數分鐘或精確有理數，最後展示才四捨五入到小數點後兩位。無法整除的預設平均分配，依大綱單元順序、再依穩定單元 ID 排序，從前到後各補 1 分鐘；此為可重現的技術規則，不改變教師手動分配。
- **預計節數**：早期上下層獨立設定決策由 R6-1C-R2（第 09.23 節）取代；UI 單元總數分配至所屬章節、章節直接修改則回算單元，完整有效配置維持總和一致。舊不一致內容與舊 revision 保留，不背景補寫。學期總量不得把上下層重複相加；計畫值不等於已授課時數，也不隨逐堂紀錄自動修改。
- **版本方向**：V11 為已核准方向；下述欄位、遷移和安全流程為 R5-D-5B 的技術實作契約。實作只在隔離測試資料驗證，正式 Runtime 不自動升版，也不操作真實資料。第 04 節及第 06 節的全部已確認教學 UI/UX 決策持續有效。

### 09.7 授課時間案例與尚待決定的換算語意

以下 `Q(m, B)=m/B`；`B` 是該班級／科目當時適用的**標準課堂分鐘快照**，須由配置唯一判定或教師明確選擇。`B` 不等於該次授課實際時長的必然值。表中的「計入分鐘」是去重後的可確認結果；單元分配與全班授課總時間是不同投影，不得互相加總。預設平均剩餘分鐘按第 09.6 節的確定順序分給單元。

| 案例 | 契約範例與預期結果 |
|---|---|
| D1 45 分鐘、單一單元 | 課堂只計 **45 分鐘一次**；該單元預設 45 分鐘；若基準快照 `B=45`，節數為 `Q(45,45)=1.00`。 |
| D2 50 分鐘、單一單元 | 課堂只計 **50 分鐘一次**；該單元預設 50 分鐘；若 `B=50`，節數為 `Q(50,50)=1.00`。D1＋D2 總分鐘為 95、節數 2.00；不同基準的分鐘不得先合併再除以單一分母。 |
| D3 45 分鐘、兩單元平均 | 同課堂總量 45；依確定順序分配 **23＋22 分鐘**，不得算成 90；單元節數各由 `Q` 換算。 |
| D4 45 分鐘、手動 30＋15 | 同課堂總量 45；兩單元各 30、15 分鐘，`mode=manual`，後續操作不得默默重算為 23＋22。 |
| D5 同課堂兩筆、相同單元 | 兩筆均有效時，單元 ID 去重，**同一時間群組 45 分鐘一次**，不是 90；取消其中一筆後仍有另一有效引用，不改分配。 |
| D6 同課堂兩筆、不同單元 | 兩筆均有效時共用一次 45 分鐘，預設 23＋22；第二筆不另取得 45 分鐘。 |
| D7 取消／恢復其中一筆 | 相同單元仍有有效引用，時間仍計一次；唯一引用消失時，其原分配轉未分配，保留其他手動分鐘和原證據，不自動平均。全部取消時有效統計為零、原快照仍在；恢復如與現況衝突須預覽確認。 |
| D8 手動分配後新增第二／第三筆 | 若新增紀錄沒有改變去重後的單元集合，保持原手動分配；若新增新單元或需改總量，預覽 30＋15 等原值及候選差異，確認後才提交，不自動平均。 |
| D9 未關聯且未填分鐘 | 紀錄有效、可查閱；時間與節數貢獻 **0**，不可推定 45 或 50 分鐘。 |
| D10 未關聯且填 30 分鐘 | 保留 **30 分鐘**；教師選定或配置可唯一判定 `B=45` 時為 `30/45` 節，`B=50` 時為 `30/50` 節；缺有效基準則拒絕提交。無單元仍計入班級／科目 30 分鐘總量，並列未分配 30 分鐘。 |
| D11 紀錄後課堂異動／重新關聯 | 原實際日期、原課堂參照、分鐘、基準與分配證據保持；新課表時段不回填。重新關聯本身不修改歷史計量；目標已有群組時先檢查衝突，不能自動合併或相加。時間修正另走預覽確認。 |
| D12 舊上層 12、下層合計 10 | 舊資料保持分別顯示，不顯示 22 節、不偷偷改值。R6-1C-R2 起教師編輯節數時，依上層分配或下層加總方向一致化；舊歷史 revision 不改。 |

**正式決策的操作邊界**：`B` 的可靠判定來源與教師選擇證據必須由 Domain 驗證。未分配時間不計入單元，但有效紀錄的時間仍計入班級／科目總量。重新關聯到已有群組若無法證明不會重複計量，拒絕該操作並保留雙方證據；教師可另行發起時間修正預覽。任何衝突都不能由 UI 默默決定。

### 09.8 V11 canonical contract [原候選設計；相容性與實作依程式及當輪證據]

`Scope = { projectId: string; timetableId: string; teachingUnitId: string; classId: string; subjectId: string }` 沿用 V10 五段所有權；大綱只用 `{projectId,timetableId,subjectId}`。V10 的 `SubjectV9` 實際含 `timetableId`（`src/types/v9.ts:7`），validator 亦檢查科目和教師課表一致（`src/data/validators/v10.ts:27`）；產品第 02.1 節的 Project 歸屬不能被誤讀為跨 Timetable 共用同一 Subject ID。所有新 ID 全域唯一且穩定，外鍵同時驗證完整 scope。**正式權威在經驗證的 active canonical document 與同一 teaching Host**；R6-1E 可承載 V11／V12，V11 原始來源保留，啟用 V12 後只允許 V12 writer（§09.30）；草稿與偏好沒有正式教學紀錄或統計權限。

| 結構與欄位型別（`?` 可省略；`null` 為明確未知） | Identity／scope、外鍵、不變條件 | Mutation ownership、刪除及封存 |
|---|---|---|
| `CourseOutlineV11 {id:string, name?:string, projectId:string, timetableId:string, subjectId:string, currentRevisionId:string, createdAt:string}`；`OutlineRevisionV11 {id:string, outlineId:string, createdAt:string, chapters: ChapterV11[]}`；`ChapterV11 {id:string, name:string, note:string, plannedLessons?:number, order:number, units: UnitV11[]}`；`UnitV11 {id:string, name:string, note:string, plannedLessons?:number, order:number}` | 大綱 owner 與既有 Subject 的 Project／Timetable 必須一致；同科目可有不同 outline ID。計畫 name 為可變 metadata，缺省僅表示舊未命名資料，存在時必須為非空文字；新建／複製必填。revision 為不可變內容快照；章節／單元 ID 在大綱內穩定，同一 ID 不可轉屬，`order` 在同層唯一且連續。節數為有限非負數，上下層欄位繼續分別保存；R6-1C-R2 編輯器依操作方向在同一新 revision 產生一致配置（詳 09.23），validator 仍接受舊不一致資料，不能藉載入／migration 自動重寫。複製產生全新大綱、revision、章節和單元 ID。 | 單一 V11 Host 建立、改名、複製及發布新 revision；改名只更新計畫 name，一般 mutation 不可移除已存在的 name。名稱＋內容修改共用一次 transaction；不可改寫舊 revision、配置、狀態、紀錄或時間。被引用歷史永久保留，封存唯讀。 |
| `ClassOutlineAssignmentV11 {id:string, ...Scope, outlineId:string, revisionId:string, effectiveStart:string, effectiveEnd?:string, createdAt:string}` | `classId` 屬同 Project／TeachingUnit，Subject 屬同 Project／Timetable，outline／revision 亦同 Subject。每個完整 scope 在任一日期最多一個有效計畫／配置期間；R6-1C-R3 已另獲使用者核准：同一 outline、完全相同起訖期間可保留不同 revision 的不可變 assignment 快照，重複 revision 或不同計畫／期間的重疊仍拒絕。多班可引用同一 revision。更換以結束舊配置並建立新配置的單次 transaction，不能改舊 ID、日期或歷史引用。 | 配置命令先預覽受影響進度／紀錄，教師確認後寫入；新建計畫及目前班級關聯、既有共用計畫內容與已關聯班級版本快照，均同一 Host transaction。舊快照及其歷史引用永久保留，不重綁紀錄。班級、科目、Timetable、Project 的刪除須檢查配置及歷史外鍵；封存唯讀。 |
| `UnitProgressStateV11` 聯集：`{kind:'outline-unit', id:string, ...Scope, assignmentId:string, unitId:string, status:'not-started'\|'in-progress'\|'completed', createdAt:string, updatedAt:string}` 或 `{kind:'legacy-text', id:string, ...Scope, chapter:string, unit:string, status:同上, createdAt:string, updatedAt:string}` | 新狀態唯一鍵為 `(assignmentId,unitId)`，外鍵追至當時 revision 內的 unit；班級各有獨立狀態。舊 V10 row 保留原 ID 與文字，不猜測綁定。**缺席不是 `not-started`**，顯示未知；狀態變更只由獨立確認命令執行，不由紀錄儲存觸發。 | 單元狀態命令走 V11 Host、revision／receipt；歷史狀態不隨 outline 更換刪除。永久刪除受歷史引用保護，封存唯讀。 |
| `TeachingSessionV11 {id:string, ...Scope, date:string, lesson:LessonRefV10\|null, originalLesson:LessonRefV10\|null, timeGroupId:string, unitRefs:{assignmentId:string,unitId:string}[], legacyText?:{chapter:string,unit:string}, content:string, note:string, nextPlan:string\|null, status:'active'\|'cancelled', createdAt:string, updatedAt:string, history:SessionHistoryV11[]}`；history 保留 V10 `at/action/previousLesson/nextLesson` 原欄位，再以版本化動作加入未來變更證據 | 紀錄 ID 獨立於課堂；同課堂可多 ID。`lesson=null` 為未關聯，不能造假參照；`originalLesson` 和 `date` 不因重新關聯改寫。`unitRefs` 同 scope、去重且參照有效的歷史配置；若空，`content.trim()` 必須非空。`nextPlan=null` 表示未填，不與備註混用。遷移舊字串只進 `legacyText`，不建立 `unitRefs`。 | 建立、編輯、取消、恢復、重新關聯均由 V11 教學 Domain 命令預覽、驗證、單次 Host 寫入；狀態更新為後續獨立命令。永久刪除獨立授權、引用預覽、備份、二次確認；取消保留 row/history；封存唯讀。 |
| `TeachingTimeGroupV11 {id:string, ...Scope, association:{kind:'lesson',lesson:LessonRefV10}\|{kind:'unlinked',sessionId:string}, sourceLesson:LessonRefV10\|null, snapshot:{kind:'scheduled',startTime:string,endTime:string,timezone:'Asia/Taipei',durationMinutes:number,capturedAt:string}\|{kind:'unlinked-minutes',durationMinutes:number}\|{kind:'none'}\|{kind:'legacy-unknown'}, standardMinutes:number\|null, standardSource:'configuration'\|'teacher'\|'legacy-unknown', allocationMode:'auto'\|'manual'\|'legacy-unverified', unitMinutes:{assignmentId:string,unitId:string,minutes:number}[], allocationHistory:AllocationEvidenceV11[], createdAt:string, updatedAt:string}` | 同 scope＋同一次 lesson occurrence 只有一個現行時間群組，所有有效紀錄以 `timeGroupId` 共用；未關聯群組只對應一個 session。`scheduled` 快照 immutable，排定起訖與分鐘相符；`legacy-unknown` 與 `standardMinutes=null` 不產生已確認節數。有實際分鐘時基準須為正安全整數且來源可驗證。分鐘及分配皆安全整數、非負、1 分鐘精度，分配總和不超來源分鐘；剩餘為未分配時間，同單元 ID 只一筆。`none` 適用未關聯未填分鐘。來源單元集合改變而手動分配尚未確認時不得宣稱統計有效。 | 時間群組只能由教學 Domain 配合紀錄命令建立／調整，跨多筆紀錄同一 transaction；UI 不另算統計。原始快照、基準與分配歷史不因課堂異動或重新關聯改寫；時間修正另行預覽確認。重新關聯若目標群組已有衝突，阻擋自動合併並保留雙方證據。受紀錄引用的群組不可硬刪；封存唯讀。 |
| `TeachingPreferencesLocalV1 {version:1, projectId:string, timetableId:string, view:'class'\|'compare'\|'timeline', classId:string\|null, subjectId:string\|null, sort:'newest'\|'oldest', includeCancelled:boolean, updatedAt:string}`；`TeachingDraftLocalV1 {version:1, draftId:string, projectId:string, timetableId:string, classId:string, subjectId:string, mode:'create'\|'edit', recordId?:string, baseRevision:number, baseDigest:string, lessonSourceDigest:string\|null, updatedAt:string, payload:未提交紀錄欄位}` | 非權威、獨立本機 key，依 Project／Timetable 隔離；edit 必有 `recordId`，create 有穩定 `draftId`。載入先驗證 scope、有效 ID、來源 digest 與正式 revision；跨分頁草稿版本衝突時不覆寫。偏好失效 ID 清除並提示；草稿不進正式 JSON、有效紀錄或節數。 | 偏好／草稿本機 adapter 負責，不能建立第二個正式 Host。正式 receipt 確認後才清除相應草稿；封存、刪除、來源異動時隔離舊草稿並提示，不自動套用或刪除有價值的輸入。 |

**跨集合規則**：`activeProjectId` 仍是選取狀態；既有 Project、Timetable、School、TeachingUnit、Subject、TeachingUnitSubject、Class、RecurringLesson、OneOff、Override、Event、`teachingProgress`、`migrationWarnings` 在 V11 中不改既有欄位語意。課堂時間以當次 resolver 所得時段建快照（`src/lib/scheduleV9.ts:121`、`src/lib/scheduleV9.ts:183`），而非當前節次表反覆回算。大綱、配置、單元狀態、紀錄、時間群組的新增／刪除須納入 Project／Timetable／Subject／Class 引用保護；所有索引、計數、節數均由驗證過的 canonical document 投影，不另存平行權威計數。

> R6-1D 的課表整體刪除為上述「課表自身專屬教學歷史不可移除」的明確授權例外，限定 `delete-timetable` 的精確 ownership bundle 與完整備份；普通 update、單獨計畫刪除及其他教師歷史仍受原保護，詳第 09.28 節。

### 09.9 V10 → V11 無損候選 mapping [隔離實作契約；真實遷移未授權]

V10 root 來自 `AppDataV9` 再加兩個教學集合（`src/types/v9.ts:21`、`src/types/v10.ts:50`）；V9 源自 V8 的完整集合見 `src/types/v4.ts:242`。下表逐一覆蓋目前實際 canonical root。共通規則：所有既有 row 的 **ID、欄位與陣列順序原樣保留**；除 `schemaVersion:10→11` 與明列教學 row 包裝外，不推定缺省值或改寫日期。純候選函式用固定規則產生新 ID，不讀時鐘、亂數、LocalStorage；每次同一 `sourceRaw` 得相同 mapping／候選 digest。每個外鍵須在舊 V10 驗證後、候選 V11 驗證時再次檢查；不能只因同名而相連。

| V10 實際欄位／集合 → V11 | ID、轉換、缺省與歷史保存 | 引用完整性與遷移驗證 |
|---|---|---|
| `schemaVersion`、`activeProjectId` → 同名 | 版本改 11；選取 ID／null 原值保留，不憑空建立 Project。 | 驗證 active ID 為原 Project 或合法 null，候選只有已列版本差異。 |
| `projects[]` → 同名 | 原 ID、`term`（含 null）、封存時間及其餘欄位不變。 | 所有子集合 owner 仍可追到同一 Project；不把未配置學期猜成已配置。 |
| `timetables[]` → 同名 | 原 ID 與 teacher、Project 關係不變。 | Subject、Lesson、Event、教學 scope 中的 timetable 外鍵仍同 Project。 |
| `schools[]` → 同名 | 原 ID、名稱／顏色等欄位不變。 | TeachingUnit 的 school 外鍵仍同 Project。 |
| `teachingUnits[]`（教師／學制／節次配置）→ 同名 | 原 ID、School、學期起迄、timezone、periods、A/B anchor 全保留；不以當前 period 反推舊課的授課快照。 | 節次引用及跨校時間規則照舊；舊歷史不因現在節次變動回寫。 |
| `subjects[]` → 同名 | 原 Subject ID、Project＋Timetable 歸屬與適用學制不變。 | 新大綱 owner 必須符合這個雙重 scope；不可僅以同名跨課表合併科目。 |
| `teachingUnitSubjects[]` → 同名 | 原配置關係 ID 與三個外鍵不變。 | 大綱與紀錄仍須檢查 Subject 對 TeachingUnit 有合法配置。 |
| `classes[]` → 同名 | 原班級 ID、Project、TeachingUnit、名稱／年級／班號不變。 | 新 class-outline assignment 須同 Project 與 TeachingUnit；不依顯示班級名重建 ID。 |
| `recurringLessons[]` → 同名 | 原 lesson ID、`seriesId`、effective-dated 版本與週型不變。 | 舊紀錄 `lesson`／`originalLesson` 保持原參照；舊版本不可因新資料正規化而消失。 |
| `oneOffLessons[]` → 同名 | 原 ID、目的、單日時間／節次、原課關聯不變。 | 舊補課紀錄與其 `originalLesson` 保留；時間快照未知時不以現在 OneOff 內容補造。 |
| `overrides[]` → 同名 | 原 ID、取消／替代／移動、目標、群組及 unresolved scope 原值不變。 | 舊紀錄的 `overrideId` 與歷史 ref 逐筆驗證；不能為通過新版 validator 擅刪無法解析異動。 |
| `events[]`（Meeting／Activity／task；resolved／unresolved）→ 同名 | 原 ID、Timetable 歸屬或 unresolved evidence、`endDate`／`allDay` 原值不變。 | V9／V10 Activity 語意不改；不能把 unresolved Event 猜給某教師。 |
| `teachingProgress[]` → 同名唯讀舊進度 | 原 ID、`content`、`previousProgress`、scope、時間戳逐位保留，不轉成 V11 單元 ID 或完成狀態。 | 原一 scope 一筆限制仍驗證；顯示時狀態未知，不得把空白轉成已完成。 |
| `migrationWarnings[]` → 同名 | 原 ID、entityType／entityId／message 原樣保留。 | 被引用實體及 unresolved 證據持續可檢查；無法解析時阻擋有風險寫入，不能靜默移除。 |
| `unitProgressStates[]` → `UnitProgressStateV11(kind:'legacy-text')[]` | 保留每筆原 ID、五段 scope、`chapter`、`unit`、三狀態與時間戳；僅加明確 discriminator。新大綱／配置集合初始為空，沒有假造的 unit ID。 | V10 原有文字唯一鍵及所有權先驗證；候選仍驗證 ID 唯一、scope 和狀態合法。後續人工對應須保留舊 row 與 audit trail。 |
| `teachingSessions[]` → `TeachingSessionV11[]` | 保留原 ID、`date`、`lesson`／`originalLesson`、原 `chapter`／`unit` 到 `legacyText`、`content`、`note`、狀態、時間戳與原 `history` 每一項。`unitRefs=[]`、`nextPlan=null`；每筆產生穩定 `timeGroupId`（例如固定前綴＋原 session ID），群組 `snapshot.kind='legacy-unknown'`、`standardMinutes=null`、`standardSource='legacy-unknown'`、`allocationMode='legacy-unverified'`，不虛構分鐘、基準或單元。 | 舊 ref 與歷史課程版本仍需通過 V10／V11 參照驗證。舊紀錄不因目前課表可解析就自動填授課時間或換算基準；直到教師確認或有明確歷史來源證據，數值節數為未知／不參與已確認統計，不能當作零分鐘已教。 |
| V11 新 `courseOutlines[]`、`outlineRevisions[]`、`classOutlineAssignments[]`、`teachingTimeGroups[]` | 前三集合為空；時間群組只為既有紀錄建 `legacy-unknown` 對應，沒有實際時間值。 | 新 ID 對所有原 ID／`seriesId` 無碰撞；同一來源重複預檢的結果完全一致。 |

**無法可靠轉換的資料**：V10 的 `chapter`／`unit` 只是文字，缺大綱／單元 ID；原課堂時間快照、下一次計畫、手動分配、未關聯紀錄也不存在。保留原文字、歷史課堂參照與原始 JSON／metadata／evidence；標為 `legacy-text`、`legacy-unknown` 或 `null`，不自動關聯、補分鐘、補計畫或刪除。若任何舊 row、ref、ID 衝突或 source evidence 無法驗證，候選預檢報出實體 ID 與原因、保持唯讀並拒絕啟用；不對真實資料做部分轉換。人工修復需另案、保留原始 evidence、完成後重新整體預檢。

### 09.10 啟用、持久化與 Recovery 安全契約 [隔離實作契約；正式啟用未授權]

**已查證的 writer 邊界**：目前 V10 寫入在同一 Web Lock 內呼叫 `checkV10Evidence`，核對 V10 raw、metadata、revision 與 V9 來源；`src/data/storageV10.ts:272`。V10 metadata parser 僅接受 `preparing`／`active` 且固定形狀；`src/data/storageV10.ts:78`。V10 Host 監聽 V10 metadata 變更；`src/hooks/useAppDataV10.ts:47`。然而 V10 writer **完全不檢查 V11 key**，V10 Runtime Gate 亦只查至 V10（`src/formalRuntime.ts:50`）。因此**單獨新增 V11 key 不能阻止已開啟 V10 頁面寫入**，storage event 通知也非同步，不能當作唯一防線。現行 V9 writer 會因 V10 artifact 拒絕寫入（`src/data/storageV9.ts:193`），但更舊、未合作的已開啟頁面不能假定具此防護。

**候選啟用順序**（必須在 R5-D-5B 的 disposable fixture 與多分頁測試證實；不是本輪實際操作）：

1. 唯讀 preflight：列舉所有 V9／V10／V11 主資料、activation、backup／未決 evidence；以 `checkV10Evidence` 驗證 V10 active、V9 source exact、最新 revision／digest，拒絕任何 preparing、corrupt、orphan 或未知 artifact。若全無既有 artifact，走獨立 fresh V11 空白初始化；不能把「讀不到」視為空白。
2. 對 V10 `raw`、`metadataRaw`、revision、digest 及其 V9 source 做快照綁定；純函式產生確定性 V11 候選，驗證每個集合、外鍵、ID、歷史、分配與兼容語意；相同來源重複預檢須有相同 mapping／候選 digest。先在**新的 V11 evidence key** 保存並讀回可驗證的完整原 V10 raw、metadata、必要 evidence 與候選；備份失敗即拒絕下一步。V9／V10 所有原 key 和原始 bytes 保持不變，符合本專案 schema 升版規則。
3. 取得現有 `V8_STORAGE_LOCK` 的 exclusive lock（`src/data/v8Coordination.ts:2`），在鎖內再次核對 V10／V9 exact bytes、revision、digest，並確認 V11 除本次已驗證 evidence 外無其他 artifact。依序寫 V11 `preparing` activation、V11 document、V11 `active` activation；每次關鍵寫入讀回並核對 V11 source binding、候選 raw／digest、**未變動的 V10／V9**。**LocalStorage 跨 key 非原子交易**；任何中斷均留下可分類 evidence，未確認 active／receipt 前不顯示成功、不盲目重送。
4. V11 Host 每次讀取／寫入及 receipt 驗證，都核對 V11 metadata／raw／evidence、綁定的 V10 raw／metadata／revision 與 V9 source。若 V10／V9 舊頁面仍寫入，或跨分頁資料變動，立即撤銷 V11 寫入權，保留兩邊原始 bytes 與證據、進入只讀衝突／Recovery，不回退到 V10 也不覆蓋 V11。新版本 Runtime Gate 先檢查 V11 所有 artifact，再決定 V11／blocked-V11／舊版本；V11 evidence 未決時不掛載 V10 Host。此為**分歧偵測與安全停寫**，不是對舊 writer 的硬互斥。
5. 重複 activation：若 V11 active 且 source binding／receipt 完整，僅回傳既有已驗證結果；若任何步驟 preparing，先進 Recovery；若 V10 source 或 V11 artifact 不一致，拒絕啟用。Fresh V11 只在 V9／V10／V11 及其 evidence **完全不存在**且可可靠讀取時建立空白 canonical document，沿用單一 V11 Host 與同一交易證據流程，不能覆寫疑似舊資料。

**中斷與復原**：V11 Recovery 先唯讀分類為「僅有啟用前保護備份」「V11 preparing 而 document 未寫」「V11 候選已寫但 activation 未完成」「V11 已提交」「來源分歧／證據損壞」，提供原始證據匯出與精確範圍預覽。只有 source、candidate、digest、revision、attempt ID 全部與 evidence 相符，才允許明確確認後完成同一 V11 attempt。V11 從未提交時可保留 V10 原 key 原樣，將未決 V11 evidence 在**新的 V11 key** 標為已驗證的 aborted 狀態，經明確確認後由新版 Runtime Gate 辨識並恢復使用 V10；不得刪除未決 evidence 來假裝乾淨。已提交 V11 不得自動降版或以舊快照取代；分歧時只讀封鎖，人工鑑別兩邊資料，不丟棄任何一邊。V10 原 Recovery 只處理 V10 交易（`src/data/recoveryV10.ts:41`），不能處理 V11 的分歧。

**日常持久化**：V11 以單一 Host 在同一 Web Lock 下執行 Domain command、validator、safe update、事前完整備份、revision／source exact CAS、document 與 metadata 寫入讀回、receipt 驗證；高風險刪除另走授權及二次確認。一般已提交備份最多 10 份，啟用備份、高風險及未決交易 evidence 不參與普通輪替；沿用 V10 已有模式（`src/data/storageV10.ts:240`、`src/data/storageV10.ts:272`），但須以 V11 schema 重做驗證。V11 JSON 匯出以驗證過的 exact raw 為準；匯入先檢查版本、預覽全量替換、保護現況備份、確認、寫入／讀回 receipt。V10 JSON 不可直接作 V11 全量覆蓋，須走明確升版預覽；還原 V11 快照亦須先備份現有 V11 並核對 V10 source binding。跨版本還原另走明確遷移，不自動丟棄已產生 V11 資料。

**剩餘風險與失敗策略**：因舊 V10 writer 不讀 V11 key，又不得覆寫舊 V10 metadata／document key，**現有契約不能硬性阻止已開啟 V10 頁面在 V11 啟用後寫入**。共用 Web Lock 只避免合作 writer 在同一 transaction 內交錯；鎖釋放後舊頁仍可寫 V10。啟用前提示關閉／重新整理舊分頁只是降低機率，**不是互斥證據**。V11 必須對來源分歧 fail closed、保留 V11、V10 與 evidence，且不可把較新的 V10 異動靜默丟掉；人工鑑別前兩邊都不可再當作無爭議的新寫入來源。若需求是「舊 writer 絕不可能再改 V10 key」，在不改舊 key／舊程式的限制下無法保證，必須另行核准受控儲存或版本停寫協定。R5-D-5B 必須用實際舊版 bundle、鎖失敗、關閉中的分頁、quota、部分寫入和多分頁競爭驗證 fail-closed 結果；未通過前**不能開放正式 V11 啟用**。

### 09.11 R5-D-5B／5C 集中實作與驗收範圍 [隔離實作已授權；正式啟用未授權]

| 階段 | 最小檔案範圍與安全 checkpoint | 出場證據 |
|---|---|---|
| **R5-D-5B：V11 資料基礎、遷移與 Domain 接線** | 新增 `src/types/v11.ts`、`src/data/validators/v11.ts`、`src/data/migrateV10ToV11.ts`、`src/data/v11Keys.ts`、`src/data/storageV11.ts`、`src/data/recoveryV11.ts`、V11 教學 Domain／關聯純函式及 `src/hooks/useAppDataV11.ts`；必要時最小修改 `src/formalRuntime.ts`、`src/DevAppEntry.tsx`、`src/formalV11JsonTransfer.ts`、既有 V10 投影接線。先做舊 writer 分歧偵測／中斷 Recovery checkpoint，正式啟用保持關閉直到通過安全門檻；不得建立長期平行 Host。 | 逐集合 V10 fixture 無損 mapping、確定性、舊 V10 writer **可繼續寫**的實測與 V11 fail closed、source CAS、備份／匯入／還原／Recovery 故障注入、跨分頁與 receipt；`npm run test`、`npm run lint`、`npm run build`。 |
| **R5-D-5C：全部已確認 UI 與完整驗收** | V11 Adapter、共用正式展示層、Sidebar 教學入口、單日課表圖示、LessonEditor 教學資訊、班級／比較／時間軸、桌面／手機 Modal、非權威草稿與偏好；只調整必要元件及既有 token，維持原 Sidebar、標題、課表卡片與捲動，不露任教單位名稱。不開始作業、評量或同步。 | 41 項已確認 UI/UX 規格逐項核對；正式建立／編輯／取消／恢復／刪除／重新關聯、時間分配、草稿恢復、手機與無障礙、V9／V10 回歸、Vitest／Playwright／lint／build、使用者產品驗收。 |

**實作與啟用邊界**：四項計量決策已於 R5-D-5B 確認；5B 資料基礎與後續 5C／R2／R3 的可見 UI、Host／Adapter 接線及整合修正已獲隔離資料實作授權。R5 另授權第 09.12 節的安全名稱契約修訂。這不代表完整技術或使用者操作驗收完成，當輪測試須依實際報告核對。已知 V10 writer 無法被新 key 硬性阻擋；正式啟用保持關閉，真實資料遷移、其他 canonical schema 變更、Git 寫入與部署均未授權。

### 09.12 R5-D-5C-R5：V11 獨立名稱安全修訂 [隔離實作；正式啟用未授權]

本節保留 R5 當輪歷史結果；使用者已於 R5-R1 正式確認人工操作驗收全部通過。最新 UI 凍結決策與技術回歸結果見第 09.13 節，不將以下失敗追改為 PASS。

- **判定及範圍**：沿用 `schemaVersion:11`、既有 canonical key、activation／evidence 形狀及 Preview namespace；不新增內部版本或 V12。`CourseOutlineV11.name` 屬計畫本體；內容快照與歷史引用不變。不是「舊版本可讀新資料」的雙向相容：新版無損讀舊，舊版對具名文件拒絕讀寫。不能把欄位 optional 當作此結論的證據。
- **舊 Reader／Writer 證據**：`src/test/legacyV11R4.ts` 從已存在的 R4 commit `ccc221c820f97c30dd87cd4f9a1e31dc7e2d50c5` 載入實際 validator、storage、Host、Domain、Recovery 與 keys，於測試中編譯執行；此測試需要 Git 與該歷史 commit，不可因來源缺少而跳測。舊 `isCompatibleAppDataV11` 拒絕 name，`loadAppDataV11` 回報 corrupt；`persistAppDataV11` 在 lock 內重新讀取並驗證 current raw／metadata／revision，於任何寫入前拒絕舊快照；import／restore／重複 activation／中斷 Recovery 同樣無法覆蓋具名資料。舊程式會顯示不可用，使用名稱資料需載入新版，不能回填或移除名稱以遷就舊 reader。
- **新版資料安全證據**：`src/data/outlineNamingV11.test.ts` 覆蓋原始無名稱 bytes、非空建立、同名不同 ID、舊計畫命名與改名、普通寫入禁止移除 name、封存／過期拒絕、snapshot-bound 確認、名稱＋內容單次提交、備份／readback／receipt、JSON 匯出匯入、還原、Recovery 與原始 evidence 匯出。改名前後逐集合比對，只允許計畫 name 改變；另比對多單元統計與 immutable revision／assignment／紀錄／狀態。
- **Runtime 與發布邊界**：`src/formalRuntime.ts` 對任何 V11 artifact 回傳 blocked-v11，沒有正式 V11 Host 掛載；`src/DevAppEntry.tsx` 只於 localhost DEV、明確 `runtime=v11-preview` 進入隔離 Preview；`src/data/v11PreviewFixture.ts` 對所有 key 加上 `toki-disposable-v11-preview:`，既有 fixture 只讀取、不重置。上述 repo 證據不代表已查證所有外部部署或真實使用情形；本輪不讀寫真實資料，也不宣稱外部從未發布。V10 原資料與 writer 不修改，來源分歧仍停寫並保留雙邊 evidence。
- **操作與測試證據**：`tests/browser/v11-r5-acceptance.spec.ts` 的 4 項測試均通過：桌面 254px 分欄、箭頭／目的地／44px 點擊區、手機逐層返回、乾淨返回不確認、三選草稿與重整恢復、建立／命名／改名／重整保存及改名後記錄／查閱。已檢視桌面與手機實際截圖，保留既有版面。名稱 Domain／Host／validator／舊版停寫／備份／JSON／Recovery 的 9 項分組測試通過；**整體仍為 PARTIAL，不能宣告完整安全與回歸驗收 PASS**。

2026-12-16 Windows 實測（Node `v24.21.0`、npm `11.19.0`；沒有修改 runner、assertion 或 timeout）：

| 驗證 | 當輪結果與證據 |
|---|---|
| 最新乾淨 `npm run test` | 149 檔、1763 項；1707 通過、56 失敗。33 個 test timeout、10 個 AssertionError，其餘為 DOM／等待等錯誤；`test-results/r5-d-5c-r5-vitest-default-clean.log`。失敗集中既有 V4／V8 Preview／Formal V9 整合，名稱測試無失敗。 |
| 指定單 worker 全套 | 147 檔已執行、1759 項；1757 通過、2 個 V9 Preview assertion 失敗，另有 2 個 forks worker 啟動／IPC timeout：`ProjectScopedSubjectUI.integration.test.tsx`、`V8ResourceHost.integration.test.tsx`。不是完整通過；`r5-d-5c-r5-vitest-single.log`。 |
| 補驗與 R4 對照 | 名稱測試與上述既有案例補驗共 7 檔／59 項通過，含當時額外收集的 3 份 R4 對照檔（目前 checkout 4 檔／34 項，對照 3 檔／25 項）；`r5-d-5c-r5-targeted-final.log`。早先 R4 單檔在負載下亦有 13／21 失敗；`r5-d-5c-r5-r4-baseline-subject.log`。兩者不能當作根因已修復。 |
| 完整 Playwright | 112 項全數執行、無跳測；91 通過、21 個 test timeout，另有 2 個 worker teardown timeout。`test-results/playwright/2026-12-16T01-34-01-223Z/` 含 JSON、report、trace；`r5-d-5c-r5-browser-full.log`。 |
| 單 worker 瀏覽器定向 | R5 四項及先前逾時的 Formal V10 Activity 原案例，5／5 通過；`r5-d-5c-r5-browser-targeted-final.log`。只能證明此批重驗通過，不能取代全套失敗結果。 |
| Lint／Build／diff | `npm run lint`、`npm run build`、`git diff --check` 通過；build 仍有既有大 chunk 警告。 |

**未解證據與下一步**：全套的非同步／runner 穩定性尚未收斂；既有 V9 測試有只等 LocalStorage raw 更新就操作 UI 的時序風險，不能視為 Host receipt／pending 已完成。單 worker 仍有 assertion 與 forks 啟動問題，Playwright 也有 teardown timeout；不可單純歸因 Windows。初次預設結果為 1694／1761 通過、67 失敗。另一次重跑誤收 `.cache` 內的 R4 副本，已停止且不採計；副本已移出工作區，以唯讀 collection 證實最新只收集目前 checkout 的 149 檔後重新全套執行。日誌及 trace 均保留。後續需另行收斂上述時序／worker 問題，再完成完整回歸與最後人工操作驗收。

**實作檔案**：`src/types/v11.ts`、`src/data/validators/v11.ts`、`src/data/teachingDomainV11.ts`、`src/data/teachingHostV11.ts`、`src/data/outlinePlanningV11.ts`、`src/data/v11PreviewFixture.ts`、`src/teachingUIV11.ts`、`src/components/TeachingOutlineModalV11.tsx`、`src/components/TeachingWorkspaceV11.tsx`、`src/styles.css`；相應修改 `src/data/storageV11.test.ts`、`src/data/teachingDomainV11.test.ts`、`src/data/teachingHostV11.test.ts` 及既有瀏覽器驗收檔 `tests/browser/v11-r3-integration.spec.ts`、`tests/browser/v11-r3-workflows.spec.ts`、`tests/browser/v11-r4-acceptance.spec.ts`、`tests/browser/v11-r4-ui-acceptance.spec.ts`、`tests/browser/v11-teaching-ui.spec.ts`，明確輸入名稱／選取真正計畫名稱。新增 `src/data/outlineNamingV11.test.ts`、`src/test/legacyV11R4.ts`、`tests/browser/v11-r5-acceptance.spec.ts`，並更新本文件。共 19 個 tracked 檔修改、3 個程式／測試新檔；另有未提交的回歸截圖 `artifacts/`，本輪主要截圖位於 `test-results/r5-d-5c-r5/`。

**交付邊界**：Git 起始乾淨，結束仍在 `dev/toki-4d-ui-subject-management`／`ccc221c820f97c30dd87cd4f9a1e31dc7e2d50c5`，未 stage／commit／push。人工驗收入口為 `http://127.0.0.1:41745/aster-timetable/?runtime=v11-preview`（localhost DEV 伺服器須運行）。沒有操作真實資料、正式啟用 V11、實作 V12 或部署。

---

### 09.13 R5-D-5C-R5-R1：Final Regression & Stability Consolidation [PARTIAL；UI／UX 凍結]

- **正式產品決策**：R5 人工操作驗收全部通過。課程計畫整體版面、返回按鈕／目的地／動線／點擊區、建立必填名稱、既有改名、未命名資料呈現、桌面／手機與原三選草稿保護均凍結。本輪只有回歸診斷、必要技術與測試生命週期修正；未重新設計 UI，未加入教學功能。
- **Git 與保存**：起始分支 `dev/toki-4d-ui-subject-management`、HEAD `ccc221c820f97c30dd87cd4f9a1e31dc7e2d50c5`，19 個 tracked 修改、3 個新增程式／測試檔、15 張既有 untracked 圖檔，staged 為空，符合預期。`test-results/r5-r1/initial.json`／`initial.patch` 保存盤點與 hash；原始工作副本移至獨立 Temp 保留。未 checkout／reset／stash／stage／commit／push 或部署。
- **獨立基準**：以 `git archive ccc221c` 解壓至 `initial.json` 記載的獨立 Temp 資料夾，另複製依賴，沒有共用 node_modules cache、fixture、browser context、storage 或開發伺服器。Node `v24.21.0`、npm `11.19.0`、lockfile 與依賴一致；基準瀏覽器 port `41749`、現版 `41739`，既有人工 Preview `41745` 未供回歸共用。重型測試依序執行並保存 CPU／可用記憶體採樣。背景負載與執行時點未完全固定，不能把結果數量差異當作純程式因果比較。

**根因分類與實際修正**：

| 分類 | 已證實的事實、修正及限制 |
|---|---|
| A：既有程式／測試契約 | V9 `adoptExternal()` 原本在最後 `verify()` 前回報成功；以受控 Promise 重現 3／3 FAIL。現改為等待最終驗證，檢查 generation，卸載後撤銷可寫資格，防止舊非同步完成重新授權；新增 4 案回歸。既有 Preview 的教師課表切換／School・TeachingUnit・Class 管理測試只等 raw 即操作 UI，改等 revision、evidence 與 Host 可寫狀態，保留原 assertions。 |
| B：R5 引入的功能回歸 | 未建立具體因果證據；不能據此排除所有未分類失敗。名稱與 V11 安全定向測試通過。 |
| C：state／storage 污染 | 未證實跨 context 資料污染；瀏覽器隔離測試通過。另曾誤收位於 `test-results` 的診斷源碼副本：159 檔那次作廢，副本移出工作區，Vitest 排除 `test-results/**`、`artifacts/**`、`.cache/**`。sentinel collection 對照只移除診斷檔，沒有移除正式案例；這不是 storage 污染的證據。 |
| D：worker／程序生命週期 | 上輪兩個 forks startup／IPC timeout 的完整 stack 保留。本輪完整執行曾收齊兩檔的 3＋1 案且通過，但未建立原啟動失敗的根因修復證據。瀏覽器 fixture 的 context 建立／使用改以 `try/finally` 關閉；完整 Playwright 仍有 worker teardown timeout。 |
| E：Windows／資源 | 有 CPU、記憶體、程序與事件迴圈採樣；基準／現版都出現停滯。沒有記憶體耗盡、殘留測試瀏覽器或明確啟用 process execution-speed throttle 的證據；這些觀察不足以歸因 Windows。未改 worker 預設數量、pool、priority、電源設定、timeout 或 retry。 |
| F：navigation／readiness／teardown | 安裝版本的 Playwright routing 會停用整個 context 的 HTTP cache。原字型 route 探針：6 個依賴、0 個 cache hit；改以測試伺服器 CSP 阻擋外部字型後為 6／6 hit。trace 另見 reload 36 秒及來源模組 304 各約 4.4 秒；僅在測試伺服器對固定源碼快照使用 cache，來源快取控制式測試由 0／144 hit 的 FAIL，變為 3 個獨立 context 均 144／144 hit 的 PASS。一般 Preview 41745 實測仍回傳 `no-cache` 且無 CSP。原斷言未放寬；完整 suite 仍失敗，不能宣稱 cache 修正已解決所有 timeout。 |
| G：尚未確認 | 同一 13 檔／234 案配對診斷，基準 224 PASS／10 FAIL、現版 222 PASS／12 FAIL，其中 10 案相同。證明部分問題在基準已有條件性重現，不宣稱所有設定下確定失敗。其餘完整套件與重複測試失敗仍保留 G；沒有以偶然 PASS、降低並行度或延長等待宣告修復。 |

每一既有失敗名稱、stack、執行來源與分類位於 `test-results/r5-r1/failure-classification.json`，原始 logs／JSON／trace 保留；`results-summary.json` 彙整實際結果。事件迴圈量測含同檔連續測試的同步工作，不能把檔案層級最長停滯直接當成單一 assertion 的根因。

**實際驗證**（未完成項目不記 PASS）：

| 執行 | 結果 |
|---|---|
| 獨立 ccc221c 完整預設 Vitest | 148 檔／1754 案：1753 PASS、1 FAIL；`baseline-original-default.*`。 |
| 修正前 R5 工作樹完整預設 Vitest | 149 檔／1763 案全部通過；`current-original-clean.*`。僅一次通過，未視為穩定性已修復。 |
| 獨立 ccc221c 完整 Playwright | 108 案：92 PASS、16 test timeout，另 1 worker teardown timeout；`baseline-browser/`。 |
| V11 名稱／storage／Domain／Host／validator 定向 | 5 檔／46 案全部 PASS，其中名稱契約 9 案；`v11-safety-final.*`。 |
| Host 與 Preview 獨立重複三次 | 各 2 檔／25 案：25 PASS；23 PASS／2 FAIL；25 PASS。新增 4 案生命週期每次均通過；既有整合仍 flaky，不以第三次通過覆蓋第二次失敗。 |
| R1 第一次完整預設 Vitest | 150 檔／1767 案：1708 PASS、59 FAIL，無 worker startup error；`final-default.*`。 |
| 最終設定完整預設 Vitest | 150 檔／1767 案：1707 PASS、60 FAIL，無 worker startup error；`default-final-config.*`。 |
| R1 第一次完整單 worker | 150 檔／1767 案全部 PASS，無 worker startup error；`final-single.*`。 |
| 最終設定完整單 worker | 150 檔／1767 案全部 PASS，pending／todo／worker startup error 均為 0；`single-final-config.*`。使用指定 `--maxWorkers=1 --testTimeout=15000`；完整 unit 執行只另加輸出 reporter，未更動測試範圍。 |
| R1 第一次完整 Playwright | 113 案：99 PASS、14 test timeout，另 1 worker teardown timeout；`test-results/playwright/r5-r1-full/`。 |
| 最終設定完整 Playwright | 113 案：97 PASS、15 test timeout、1 locator readiness FAIL，另 1 worker teardown timeout；`test-results/playwright/r5-r1-full-cached/`。readiness 失敗後的 snapshot 已出現預期標題，仍不視為斷言通過。 |
| 全部已知瀏覽器失敗定向 | 合併前輪、基準與本輪完整執行的 25 個失敗標題，全數收集執行：18 PASS、7 test timeout，無 runner error；`test-results/playwright/r5-r1-known-final/`。逐案核對 missing／extra 均為 0；`browser-known-coverage.json`。 |
| R5 桌面／手機專屬驗收 | 4／4 PASS；`test-results/playwright/r5-r1-r5-final/`。本次 4 張截圖亦逐像素等同原驗收圖；`ui-final-comparison.json`。 |
| Lint／Build | `npm run lint`、`npm run build` exit 0；`lint-final-controller.log`／`build-final-controller.log`。Build 有既有 500 kB chunk 警告（主 JS 894.16 kB），未為消除警告而重構。 |
| 最終 diff check | `git diff --check` PASS（exit 0）；`final-git.json`。只有既有 CRLF 提示，沒有 whitespace error。 |

- **收集完整性**：逐案比對 `1754＋9＝1763；1763＋4＝1767`，既有 unit 案例零刪除。上輪 1759 少的 4 案正是未啟動檔案的 3＋1 案。Playwright 基準 108 案完整保留，另有 R5 的 4 案與本輪 infrastructure 1 案，共 113。R5 歷史 report 的 desktop 測試標題與起始工作樹已有一處名稱差異；`r5-acceptance-preservation.diff` 證明本輪只改 evidence 路徑與 import，原 4 案內容未刪改。見 `case-manifests.json`／`collection-comparison.json`。
- **V11 安全**：沿用 schema 11、原 key、既有單一 Host 與安全寫入鏈；本輪未改 V11 程式契約。46 案驗證包含必填新名稱、舊未命名 bytes 不回填、名稱屬計畫本體、純改名保留 plan ID／內容 revision／配置／單元章節 ID／歷史／時間統計、新名稱重載、JSON、備份／還原／Recovery、實際 R4 reader／writer 拒絕具名文件、過期／來源分歧／失敗 readback 停寫。交易 document revision 依原 CAS 契約前進，不等於改變內容版本。只使用 disposable data，未正式啟用 V11、未操作真實資料、未做 V12／key／schema／migration 變更。
- **UI／UX 凍結驗證**：R5 UI 元件、樣式與 V11 實作相對起始工作樹 hash 未變；桌面 `1440×950`、手機 `390×844`、同固定時間與 fixture 的 4 張 R5 截圖，在兩次完整 Playwright 中皆與原驗收圖逐像素一致。原 15 張 artifacts 與 4 張 R5 圖檔未覆寫。新畫面寫入各 run 的 `test-results/playwright/<run-id>/acceptance/`；未新增 UI 文字、控制項或操作入口。

**完整 Git 異動清單**：保留 R5 的 19 個 tracked 修改與 3 個新增檔；本輪另涉及 8 個既有 tracked 檔、3 個新增檔，並局部續修既有文件與測試，合計 **27 個 tracked 修改、6 個 untracked 程式／測試檔**。逐檔狀態與起始對照見 `final-inventory.json`／`preservation-audit.json`。

```text
docs/TOKI_MASTER_SPEC.md
playwright.config.ts
src/components/TeacherSubjectWorkspaceV9.integration.test.tsx
src/components/TeachingOutlineModalV11.tsx
src/components/TeachingWorkspaceV11.tsx
src/data/outlinePlanningV11.ts
src/data/storageV11.test.ts
src/data/teachingDomainV11.test.ts
src/data/teachingDomainV11.ts
src/data/teachingHostV11.test.ts
src/data/teachingHostV11.ts
src/data/v11PreviewFixture.ts
src/data/validators/v11.ts
src/hooks/useAppDataV9.ts
src/styles.css
src/teachingUIV11.ts
src/types/v11.ts
tests/browser/fixtures/formalV9.ts
tests/browser/formal-v9-context-isolation.spec.ts
tests/browser/formal-v9-date-navigation.spec.ts
tests/browser/formal-v9-event-time.spec.ts
tests/browser/v11-r3-integration.spec.ts
tests/browser/v11-r3-workflows.spec.ts
tests/browser/v11-r4-acceptance.spec.ts
tests/browser/v11-r4-ui-acceptance.spec.ts
tests/browser/v11-teaching-ui.spec.ts
vite.config.ts
src/data/outlineNamingV11.test.ts
src/hooks/useAppDataV9.lifecycle.integration.test.tsx
src/test/legacyV11R4.ts
tests/browser/browser-infrastructure.spec.ts
tests/browser/fixtures/artifacts.ts
tests/browser/v11-r5-acceptance.spec.ts
```

另保留以下 **15 張起始 untracked 驗收圖**，本輪未變：

```text
artifacts/r5-d-5c-r4-ui/after-batch-sections.png
artifacts/r5-d-5c-r4-ui/after-batch-units.png
artifacts/r5-d-5c-r4-ui/after-grouping.png
artifacts/r5-d-5c-r4-ui/after-new-plan-tree.png
artifacts/r5-d-5c-r4-ui/after-phone-list.png
artifacts/r5-d-5c-r4-ui/after-phone-section.png
artifacts/r5-d-5c-r4-ui/after-plan-list.png
artifacts/r5-d-5c-r4-ui/after-plan-settings.png
artifacts/r5-d-5c-r4-ui/after-section-editor.png
artifacts/r5-d-5c-r4-ui/after-unit-editor.png
artifacts/r5-d-5c-r4/new-plan-assignment.png
artifacts/r5-d-5c-r4/new-plan-record.png
artifacts/r5-d-5c-r4/overview.png
artifacts/r5-d-5c-r4/school-management.png
artifacts/r5-d-5c-r4/shared-event-form.png
```

新增診斷 logs／JSON／trace／截圖集中於 ignored `test-results/r5-r1/` 與 `test-results/playwright/r5-r1-*/`，不作為第二份規格；完整 evidence 檔案索引另存 `evidence-manifest.json`。沒有任何 Git staging 或提交。

**本輪判定與剩餘限制**：PARTIAL。已核准的產品操作與名稱安全定向驗證保留通過，但完整預設 Vitest、完整 Playwright 與既有 flaky 整合尚未收斂；worker startup 的歷史根因仍未知。不能宣告完整回歸 PASS、正式 V11 可啟用或部署。其餘調整須先有具體因果證據；不以大規模重構、放寬有效 assertions、skip／todo／only、降低覆蓋或單純加長 timeout／retry 解決。

---

### 09.14 R5-D-5C-R5-R2：Test Infrastructure Stabilization & Final Closure [PARTIAL；未具結案條件]

- **正式決策與邊界**：R5 功能及桌面／手機 UI／UX 已由使用者人工驗收並凍結。本輪僅處理測試基礎設施、並行診斷、非同步生命週期、V9 Host 安全稽核及完整回歸；未新增產品功能、入口、文字或設定。本輪結論 **PARTIAL**，不以定向 PASS、單次重跑或 worker 上限診斷取代原預設驗收。
- **Preflight／保留**：分支 `dev/toki-4d-ui-subject-management`、HEAD `ccc221c` 符合預期，起始 27 tracked 修改、6 新增程式／測試檔、15 PNG、staged 0、diff check exit 0。起始比對 R1 manifest 的 981 檔均相符；原 48 個 dirty 檔原始 bytes 保存在 `test-results/r5-r2/start-snapshot.json`，原 patch 亦保留。結束時未遺失起始檔案，933 個不可變 R1 證據檔 hash 無差異；原圖檔不覆寫。完整盤點見 `initial.json`／`final-inventory.json`。
- **沿用基準**：直接使用 R1 已建立的獨立 `ccc221c` 暫存目錄，未重跑或重建基準完整 suite。沿用歷史完整結果：Vitest 1753/1754、Playwright 92/108；R1 配對 234 案的 10 個共同失敗保留原 stack 與逐案 ID，不能據此將所有現版失敗歸為既存。Node 24.21.0 與六項關鍵依賴版本一致；四個基準關鍵來源與 commit 只差 CRLF/LF，標準化文字逐字一致，沒有改動基準應用程式。新受控探針只新增於隔離測試／設定檔；未共用 browser storage 或開發伺服器。見 `baseline-source-audit.json`／`paired-failure-matrix.json`。

**已確認根因與最小修正**：

1. **A／D：V9 卸載後排隊寫入仍可能提交 canonical bytes**。R1 Host 雖拒絕回傳結果，儲存層已先寫入；本輪以真實 writer、可控 Web Lock queue 與 Storage 邊界重現。基準六案 1 PASS／5 FAIL；修正後六案 6/6。Host 將 mounted／writable／generation 的暫態 ownership veto 傳入原 writer，在鎖取得、初次 digest 後與最終備份讀回後檢查；不得替代任何既有持久化證據。尚未開始 canonical commit 即失效者不寫入；已開始的同步 document／metadata 交易仍完成 readback 與備份收尾，不中途製造半套資料。
2. **A／D：最後一次非同步備份驗證留下 CAS 空窗**。受控非合作 writer 在該讀回期間替換 source，基準仍可提交。本輪在最後 await 後、同步寫入前重查 document／metadata 精確 bytes，保留較新的外部資料並拒寫。沿用原 error code、revision、receipt、backup 與 Recovery，未新增 persistence。
3. **A／F：school/level 測試以 canonical storage 可讀誤當 Host receipt 已發布到畫面**。洗牌失敗在原第 793 行立即查詢「刪除」按鈕。改用同一按鈕的 `findByRole`，再執行原本兩個 disabled assertions；沒有延長 timeout 或放寬 assertion。受控 Web Lock 回傳延後一個 event-loop turn：基準在同位置 FAIL，現版獨立三次皆 1/1 PASS（其餘 67 案僅由定向 `-t` 過濾，完整 suite 未停用任何案例）。
4. **D／F：原生瀏覽器生命週期由測試本體手動管理**。原本 context/page setup 在 try 外，且 context.close 失敗或卡住可阻止 browser.close。改為 test-scoped nativePage fixture，由 browser 擁有 context，finally 直接關閉 browser。故障注入 unit 修正前 3 PASS／3 FAIL，修正後 6/6；真實 Firefox 強制 body deadline 的負向對照仍預期 timeout，但新 fixture 確實完成 browser.close。原 Event 測試 28 個主要 statements 經 AST 逐項比對相同，另增加實際 engine assertion，三個原案例名稱與所有業務 assertions 保留。這不等於證明每個歷史 worker teardown 皆有唯一相同根因。
5. **F：Preview 恢復操作測試沒有等待真實 Host Promise**。首次完整單 worker 為 1778/1779，唯一失敗在 TeacherSubjectWorkspaceV9 原第 284 行：UI 以 void host.adoptExternal() 啟動驗證，測試卻立即開始 1 秒輪詢。測試端新增完全委派真實 Hook 的 spy，只觀察實際 adoption Promise，在 act 中等待其真實結果為 true，再執行全部原斷言；沒有偽造 Host、storage、receipt 或驗證結果，沒有修改 runtime 或 timeout。局部三次與補修後完整兩種 Vitest 結果另列下表。

**並行與剩餘失敗診斷**：

- 4 檔／39 案於 1、2、4 workers 及兩組 shuffle 全過；8 檔／199 案於 default、2 workers、8-worker shuffle 全過。13 檔／234 案原預設兩次為 221/234、219/234；4-worker 原順序 234/234，seed 177 修正前 232/234，等待修正後兩次 232/234、229/234。school/level 案在修正後兩次均通過，其餘 timeout 未收斂。
- 監測到各檔獨立 PID，case 邊界無 fake timer 洩漏，該群組 IndexedDB 為 undefined；預設失敗群組最高 event-loop delay 約 3.44 秒。整機 CPU 平均約 32%、仍有約 13.9 GB 可用記憶體，因此不能單憑這些指標宣告 CPU 飽和、Windows 問題或排除所有 async/state 競態。只確認並行／負載敏感，OS 層根因仍待獨立環境驗證。
- R1 的 1 個全域 worker teardown 錯誤關聯 4 案，其中僅 Firefox 案失敗；不將它算成第 17 個獨立失敗。R2 原生瀏覽器平行獨立重驗兩次皆 1/3 PASS，Firefox／WebKit 雖 timeout，均有關閉完成紀錄且無 runner error；保留所有失敗，不以早先 4/4 定向通過結案。
- 所有未解案例的完整名稱、stack、執行命令、條件、原始 log／trace 與逐案分類保留於 `test-results/r5-r2/` 及 `test-results/playwright/r5-r2-*/`；入口為 `results-summary.json`、`failure-classification.json`、`unresolved-cases.json`。共用失敗 ID 不代表錯誤機制相同。尚無足夠證據將所有失敗歸為 A、B、C 或 Windows；不據此擴大產品修改。

- **失敗階段必須對照來源**：首次完整單 worker 的原第 284 行是「採用外部版本後」確認可寫；補修後預設執行同一 ID 在新第 284 行失敗，實際是「初次載入」確認可寫，尚未啟動 adoption。行數及訊息相同不能當成同一根因。adoption 目標三次均通過；局部群組前兩次的其他失敗是雙學制 Subject 案例 timeout。
- **條件差異限制**：兩次完整單 worker 耗時 1186.76 秒與 212.26 秒，兩次完整 Playwright 耗時約 630.86 秒與 90.53 秒。整體速度變動不能歸功於局部等待／callback 命名修正，也不能逕歸因 Windows；同硬體與指令不代表時序資源條件完全相同。各次 CPU／記憶體取樣與時間保留於 `execution-conditions.json`，仍須獨立乾淨環境交叉驗證。

**實際完整驗證**（只增加輸出 reporter／run ID 保存證據；未縮減 suite）：

首次 Lint 有兩個 React Hook 規則錯誤，原因是測試 callback 命名為 use；首次 Build 的 mock close 推導為 Promise<undefined>，不能接受受控 Promise<void>。局部改名 provide 並明訂 mock Promise<void>，未關閉規則、未更改斷言或 runtime。原失敗保留於 lint-final／build-final；最終 source 重新執行完整 Playwright、R5、Lint 與 Build，結果另列。

診斷中的早期 CAS 計數誤觸、worker-scope 收集錯誤，以及未進入 body 的短期限控制均完整保留，逐案理由見 `invalid-controls.json`；不把它們算入正式完整 suite。最終有效控制與預期失敗探針另有明確標記，未刪除不利證據。

| 項目 | 實際結果 |
|---|---|
| V9／V11 安全定向 | 16 檔／159 案：159 PASS、0 FAIL、0 pending、0 todo；其中 V11 5 檔／46 案全部 PASS。 |
| 生命週期三次獨立重驗 | 每次 3 檔／16 案全部 PASS。 |
| 已知 unit 失敗定向 | 13 檔／234 案結果如上，仍有失敗；新增完整執行失敗檔的三次定向另見 `additional-unit-repeat-*.json`。 |
| 已知 Playwright 失敗定向 | 25 案：13 PASS、12 test timeout、0 FAIL；0 runner error；4 案有 fixture teardown 錯誤（與案例重疊，不另加失敗數）；25 個原標題全部收集。新出現的完整執行失敗標題另見 `additional-browser-selection.json`／對應執行證據。 |
| 首次完整原預設 Vitest | 152 檔／1779 案：1717 PASS、62 FAIL、0 pending、0 todo；無 worker startup failure。名稱安全的 same-name identity 案亦有 5000 ms timeout，定向 PASS 不覆蓋此失敗。 |
| 完整 4-worker 診斷（Preview 等待補修前） | 152 檔／1779 案：1779 PASS、0 FAIL、0 pending、0 todo；僅診斷，不是原預設 PASS，不構成策略核准。 |
| 首次完整指定單 worker | 152 檔／1779 案：1778 PASS、1 FAIL、0 pending、0 todo；命令維持 `--maxWorkers=1 --testTimeout=15000`。 |
| Preview 等待補修獨立重驗 | 3 檔／31 案：30 PASS、1 FAIL、0 pending、0 todo；3 檔／31 案：30 PASS、1 FAIL、0 pending、0 todo；3 檔／31 案：31 PASS、0 FAIL、0 pending、0 todo。 |
| 補修後完整原預設 Vitest | 152 檔／1779 案：1722 PASS、57 FAIL、0 pending、0 todo。 |
| 補修後完整指定單 worker | 152 檔／1779 案：1779 PASS、0 FAIL、0 pending、0 todo；維持指定 --maxWorkers=1 --testTimeout=15000。 |
| 原生瀏覽器單 worker 配對 | 第一次 3 案：3 PASS、0 test timeout、0 FAIL；0 runner error；0 案有 fixture teardown 錯誤（與案例重疊，不另加失敗數）；第二次 3 案：3 PASS、0 test timeout、0 FAIL；0 runner error；0 案有 fixture teardown 錯誤（與案例重疊，不另加失敗數）。 |
| 首次完整正式 Playwright | 113 案：96 PASS、17 test timeout、0 FAIL；0 runner error；4 案有 fixture teardown 錯誤（與案例重疊，不另加失敗數）；使用原 `npm run test:browser`、workers 4，未縮減。 |
| 最終完整正式 Playwright | 113 案：113 PASS、0 test timeout、0 FAIL；0 runner error；0 案有 fixture teardown 錯誤（與案例重疊，不另加失敗數）；使用原正式指令及 workers 4。 |
| 首次 R5 桌面／手機專屬驗收 | 4 案：4 PASS、0 test timeout、0 FAIL；0 runner error；0 案有 fixture teardown 錯誤（與案例重疊，不另加失敗數）。 |
| 最終 R5 桌面／手機驗收 | 4 案：4 PASS、0 test timeout、0 FAIL；0 runner error；0 案有 fixture teardown 錯誤（與案例重疊，不另加失敗數）。 |
| 最終 Lint／Build／diff check | Lint PASS（exit 0）；Build PASS（exit 0）；diff check exit 0。 |
| 新增 unit 失敗檔獨立重驗 | 3 檔／41 案，三次各 41/41 PASS；包含 outlineNamingV11、storageV11 與 CourseResourceManagerV9。 |
| 新增瀏覽器失敗標題定向 | 2/2 PASS；原 25 標題之外的 V10 OneOff 與 permanent Lesson update。 |
| 已知失敗定向覆蓋 | 77 個 unit ID、27 個瀏覽器標題全部找到實際定向執行，missing 均為 0；見 `known-coverage.json`。 |

- **收集完整性**：以實際 file／fullName／project identity 比對，R1 的 1767 unit 案保留，另增 12 案，總數 1779；5 個完整 Vitest 執行各 152 檔，missing／duplicate 均依 `collection-comparison.json` 記錄，未藉降覆蓋率通過。Playwright 原 113 案維持 113；完整結果 missing 0、extra 0。定向控制探針的預期失敗與過濾案例不混入完整 suite 的成績。
- **V9 Host 安全稽核**：R1 的 `adoptExternal → verify` 完整等待保留，未驗證／失效／卸載不重授權；原正式 Gate、來源驗證、Web Lock、revision、receipt、備份、readback 與 Recovery 未弱化。新增 runtime 內容只有生命週期 veto 與最後 CAS，沒有測試用環境判斷、timer、sleep 或測試分支。原 `formalRuntime.ts` 仍對 V11 證據回傳 blocked-v11，未啟用正式 V11。
- **V11 契約與資料安全**：沿用 schema 11、原 key、單一 Host、原安全寫入路徑。46 案包含新名稱必填、舊未命名 bytes 不回填、名稱位於計畫本體、純改名保留 ID／內容版本／配置／單元章節／歷史／時間統計、reload／JSON／backup／restore／Recovery 保留名稱、實際舊 R4 reader／writer 拒絕具名資料與防止覆寫。V11 程式、型別、validator 與 key 本輪未變；未操作真實資料，未新增 V12、migration、Host 或 persistence。完整原預設的命名測試 timeout 仍列未解，不宣告全域安全驗收完整 PASS。
- **UI／UX 凍結**：75 個受保護來源 hash 與起始相同，正式 Gate／V11 key 亦相同；返回按鈕、原點擊範圍、名稱輸入／修改、未命名呈現、Modal、手機動線及三選草稿保護未改。相同固定 fixture／時間與 1440×950、390×844 viewport 的畫面比較：完整 Playwright 4/4 逐像素一致、專屬驗收 4/4 逐像素一致；缺圖或不相同均保留於 `ui-comparison.json`，不預估 PASS。原 15 張 PNG 及 R1 驗收圖完整保留。
- **測試策略建議／限制**：本輪未改 package scripts、預設 Vitest workers／pool／timeout／retry 或 Playwright workers／timeout／retry。4-worker 完整一次 PASS 仍有洗牌失敗反例，尚不足核定「穩定 Windows 專用設定」。建議在乾淨獨立 Windows 與另一環境，用相同 Node、依賴、測試 ID、seed、worker 數量交叉驗證，再依因果證據由使用者決定預設策略；不能以降低並行度宣告原驗收通過。
- **最終判定／停止**：PARTIAL。原預設完整 Vitest 尚有失敗，Playwright 與 flaky 依上表及原始證據判定；尚未同時滿足完整結案條件。未 stage／commit／push／reset／stash、未部署或正式 activation；完成本輪證據與文件後停止修改，等待使用者確認。

- **補充限制與保留證據**：最終原預設另有 `storageV11.test.ts:334` 的十次 revision 備份輪替案例 5000 ms timeout；159 案安全定向、三次 41 案定向及最終單 worker／Playwright 通過，都不覆蓋此完整預設失敗。兩次完整及兩次專屬驗收共 16/16 圖片逐像素一致。兩次完整 Playwright 的 113 個原始 spec ID 均無遺漏、新增或重複；R1 第 09.13 節原始 bytes 完整保留。Build 的既有 500 kB chunk 警告仍在，主 JS 為 894.45 kB，未為消除警告而重構或提高門檻。

**累計完整程式／測試／文件異動清單**：29 tracked 修改、10 新增檔；另保留原 15 PNG（路徑見第 09.13 節）。R2 相對起始實際修改既有 6 檔（Master Spec、FormalV9Composition 測試、TeacherSubjectWorkspaceV9 測試、storageV9、useAppDataV9、原生 Event 測試），新增 4 檔（writeLifetime 測試、browserLifecycle 測試、managedBrowser、nativeBrowser）。其餘承接 R5／R1，未覆寫。ignored 診斷與圖片／trace 詳單另由 evidence manifest 逐檔索引。

```text
docs/TOKI_MASTER_SPEC.md
playwright.config.ts
src/FormalV9Composition.integration.test.tsx
src/components/TeacherSubjectWorkspaceV9.integration.test.tsx
src/components/TeachingOutlineModalV11.tsx
src/components/TeachingWorkspaceV11.tsx
src/data/outlineNamingV11.test.ts
src/data/outlinePlanningV11.ts
src/data/storageV11.test.ts
src/data/storageV9.ts
src/data/teachingDomainV11.test.ts
src/data/teachingDomainV11.ts
src/data/teachingHostV11.test.ts
src/data/teachingHostV11.ts
src/data/v11PreviewFixture.ts
src/data/validators/v11.ts
src/hooks/useAppDataV9.lifecycle.integration.test.tsx
src/hooks/useAppDataV9.ts
src/hooks/useAppDataV9.writeLifetime.integration.test.tsx
src/styles.css
src/teachingUIV11.ts
src/test/browserLifecycle.test.ts
src/test/legacyV11R4.ts
src/types/v11.ts
tests/browser/browser-infrastructure.spec.ts
tests/browser/fixtures/artifacts.ts
tests/browser/fixtures/formalV9.ts
tests/browser/fixtures/managedBrowser.ts
tests/browser/fixtures/nativeBrowser.ts
tests/browser/formal-v9-context-isolation.spec.ts
tests/browser/formal-v9-date-navigation.spec.ts
tests/browser/formal-v9-event-time.spec.ts
tests/browser/v11-r3-integration.spec.ts
tests/browser/v11-r3-workflows.spec.ts
tests/browser/v11-r4-acceptance.spec.ts
tests/browser/v11-r4-ui-acceptance.spec.ts
tests/browser/v11-r5-acceptance.spec.ts
tests/browser/v11-teaching-ui.spec.ts
vite.config.ts
```

---

### 09.15 R5-D-5C-R5-R3：Cross-Environment Verification [PARTIAL；等待 Mac 交叉驗證]

- **決策與凍結**：2026-12-17 依使用者授權，只建立獨立驗證環境、執行交叉驗證與準備 Mac 快照。R5 功能及 UI／UX 正式人工驗收結論保留；產品碼、測試、設定與預設策略全部凍結。沒有本輪產品修正、timeout／retry 增加、刪除或停用測試。
- **Git preflight**：分支 `dev/toki-4d-ui-subject-management`；HEAD `ccc221c820f97c30dd87cd4f9a1e31dc7e2d50c5`；29 tracked 修改、10 新增程式／測試與 15 張既有 PNG，staged 0。既有 R2 manifest 932 項開始時全部符合 SHA-256。根目錄完整來源 416 檔；建立副本逐檔比對無差異。初始完整來源 digest `c73392c17d49f8bc255c123b019397d90e8729213d41c1e9e69f602adcf8197d`。
- **獨立 Windows 環境**：`C:\Users\user\AppData\Local\Temp\toki-r5-r3-vrkg8j\source`。全新 `npm ci`、空白 npm user/global config、獨立 npm cache、獨立 Chromium／Firefox／WebKit 安裝，沒有共用原 node_modules、瀏覽器 storage 或開發伺服器。這是**相同 Windows 主機上的獨立目錄及依賴環境，不是獨立 OS／VM**；背景負載未控制。
- **環境**：Windows 11 Home 10.0.26300 build 26300 x64；i7-13620H，10 實體／16 邏輯核心、availableParallelism 16；RAM 約 31.71 GiB；Node v24.21.0、npm 11.19.0、Vitest 4.1.11、Playwright 1.64.1、Vite 7.3.7。8 項核心依賴安裝版本與鎖定檔相同；lock SHA-256 `de2cc1d0028c246b43efec56a6318486c2354c015da13a938b5547bcbb0fa46b` 未變。

#### Windows 實際完整執行結果

| 執行 | 收集／執行 | 實際結果 |
|---|---|---|
| 原預設 Vitest | 152 檔／1779 案 | **1778 PASS／1 FAIL**；pending／todo 0 |
| 完整 4-worker | 152 檔／1779 案 | **1779/1779 PASS** |
| 完整單 worker | 152 檔／1779 案 | **1779/1779 PASS**；保留原 5000ms，未使用 R2 的 15000ms override |
| 已知 57 案固定順序 | 精確 57 unique IDs | **57/57 PASS**；缺漏／多選 0 |
| 同 57 案 seed 177 洗牌 | 精確 57 unique IDs | **57/57 PASS**；缺漏／多選 0 |
| V9／V11 安全定向 | 原 16 檔／159 案 | **159/159 PASS**，含真實 R4 Reader／Writer 安全拒絕與名稱 9 案 |
| V11 備份輪替所在完整檔案 | 16 案，三次獨立執行 | **16/16、16/16、16/16 PASS**；不是三次各 23 案 |
| 正式完整 Playwright | 原 `npm run test:browser`、4 workers、113 案 | **113/113 PASS**；skipped／unexpected／flaky／runner errors 皆 0，無 timeout 或 teardown timeout |
| R5 UI 保護 | 相同 fixture、viewport 與固定時間 | 本輪 4 張桌面／手機圖與 R2 final 逐像素相同；R2 原 16/16 結論與圖檔保留 |

三次完整 Vitest 逐案 ID 集合皆與 R2 的 1779 案相同，缺漏／新增／重複 0；完整 Playwright 與 R2 final 的 113 案逐 ID 比對缺漏／新增 0。所有 Vitest 模式保留原 5000ms。未執行本輪 lint／build：產品碼、測試與設定沒有改動，沿用第 09.14 節已實際執行的 R2 PASS，不標為本輪重跑。

#### 失敗比較、分類與環境觀測

- R2 已知 57 案在本輪預設中 **56 PASS／1 FAIL**，沒有新增失敗 ID。剩餘案為 `TeacherSubjectWorkspaceV9.integration.test.tsx` 的 `archives and reactivates a Project but refuses deletion while structural resources remain`；R2 與 R3 都是 **708:94** 的 `expected true to be false`，在重新啟用後只等待 raw storage 更新，立即斷言刪除按鈕可用。這是相同案例、位置與錯誤的重現；不等同已證明產品或儲存缺陷。4-worker、單 worker、固定／洗牌定向都通過，不能把這些 PASS 當作原預設問題已修復。
- R2 原 57 案的 CLI 症狀：44 個 5000ms timeout、9 個按鈕 disabled 斷言、3 個 Testing Library 找不到文字、1 個日期值斷言。每案保留完整名稱、R2／R3 stack、實際 CLI error block、位置與各次狀態於 `windows/known-57-matrix.json`、`failure-details.json`。**根因分類仍為 E：57 案證據不足**；其中 56 案本輪未重現、1 案重現相同症狀。A 等待問題有具體懷疑，B 資源不足、C 真實產品缺陷、D 安全契約缺陷均未被因果證據確認。沒有把基準與現版同名失敗直接歸為既存問題。
- 原預設的 Vitest 未指定 maxWorkers；套件非 watch 預設為 availableParallelism − 1，即本機 **15**；程序觀測峰值為 15。4／1 模式設定及觀測為 4／1。OS worker 程序數會受啟動與回收重疊影響，不能等同同時執行案例數；保留原始 250ms 程序及 1s 系統採樣。
- 預設／4／1 模式平均系統 CPU 約 **90.34%／51.32%／20.23%**，最低可用 RAM 約 **10.58／11.85／13.51 GiB**，採樣程序 RSS 加總峰值約 **3.78／1.69／0.76 GiB**（含共享頁重複計算）。這些是相關性觀測，**不足以判定記憶體不足、Windows 缺陷或 runner 根因**。有效完整執行沒有 worker 啟動失敗。
- **快照初始化問題已辨識並保留**：首次未帶歷史 Git 物件，原 `loadLegacyV11R4` 的 `git show` 造成名稱檔 9 案未執行；該批預設／4-worker 與中斷單 worker 證據完整保留於 `invalid-missing-history`，不列入最終回歸。補入 13 個必要 commit／tree／blob 物件，涵蓋 7 個 frozen R4 路徑，逐 byte／Git OID／SHA 驗證一致；只有唯讀歷史資料，未複製來源 .git／remote／index 或憑證，未產生任何 commit。
- 57 案最初合併名稱 pattern 在 Windows npm script 收集前回報 command line too long；原 log／環境保留，沒有案例結果。改為同 11 檔分組、各檔精確名稱篩選固定／洗牌，共 22 次；逐 ID 確認各模式仍完整 57 案。分檔降低檔案間並行是**定向診斷條件**，不得取代完整預設套件或視為策略變更。

#### 備份、Host 與資料安全稽核

- 只讀檢查原 V9 mounted／writable／generation veto、三處 owner 檢查、最後非同步備份驗證後 exact document／metadata CAS、revision／activation attemptId receipt、備份驗證與 Recovery 路徑；原 Formal Gate 仍 blocked-v11。既有 6 案真實 storage 卸載／佇列／CAS／已提交收尾測試、4 案 lifecycle 與其他安全測試全部通過。
- V11 輪替 timeout 在本輪安全、完整與三次獨立檔案執行未重現；沒有觀察到資料遺失、錯誤輪替、未授權寫入或 Recovery 契約違反。此結論限於現有測試覆蓋及來源審查，不是所有情境的形式化證明。
- 沒有 R3 產品修正；沒有 V12、新 schema／key、migration、平行 Host、第二 persistence、正式 V11 activation 或真實使用者資料操作。若後續獲准修正，建議先用受控 Host／UI 完成條件重現第 708 行競態，再局部調整測試 readiness，不能只增加 timeout。

#### 可攜式 Mac 快照與交付

- ZIP：`test-results/r5-r3/delivery/toki-r5-r3-source.zip`；外部 SHA-256、封裝／解壓校驗見同名 `.sha256` 及 `delivery.json`，避免在被封裝的 Master 內嵌 ZIP 自身 hash 造成循環。逐檔 source／copy hash 見 `source-copy-manifest-final.json`；封裝有 `cross-verify/verification-manifest.json`。
- 快照包含現行 416 檔（含全部未提交程式／測試與 15 張圖）、鎖定檔、原測試設定、最新 Master、必要 R2／R3 證據與操作工具。Windows 測試後只同步本節文件更新；其餘 **415 檔 byte-identical**，未變更產品或測試集合。沒有 node_modules、瀏覽器個人 storage、npm 憑證／快取、正式資料或原 repository .git。
- Mac 依 `cross-verify/MAC-VERIFY.md`：SHA 檢查、解壓後 `node cross-verify/verify.mjs` → `setup.mjs`（原生 npm ci／Playwright install）→ `plan.mjs` → `summarize.mjs` → `verify.mjs` → `export-results.mjs`。固定 Node v24.21.0／npm 11.19.0，原生 arm64；預設 worker 依 Mac 可用核心，另有同 4／1 控制。結果 ZIP 與 SHA 檔供後續逐案交叉比較。
- **Mac 實際執行仍待使用者完成；macOS 工具僅完成靜態語法及封裝驗證，未宣稱已在 Mac 測試。** 尚無跨平台因果結論；不正式調整預設策略。可將 4-worker 作為後續比較候選，須 Mac 同源驗證與使用者另行核准，不能用其 PASS 替代原預設。

#### 異動、證據與最終判定

- 本輪唯一 tracked 異動為本 Master 的版本／授權摘要與本節；保留既有 29 tracked、10 新增程式／測試與 15 圖檔清單。`test-results/r5-r3` 為 ignored 診斷／交付證據，完整檔案異動與 hash 見 `final-inventory.json`、`evidence-manifest.json`。R2 證據檔不覆寫；其 manifest 中舊 Master 的來源 hash 以原 bytes 另存證明，本輪新增文件結果單獨記錄。
- **最終 PARTIAL，未具結案條件**：Windows 原預設仍 1 FAIL，57 案的因果根因未證明修復，Mac 交叉驗證待完成。已完成 Windows 獨立環境驗證及可攜快照準備後停止修改；無 stage／commit／push／reset／stash／部署或正式 activation。

---

### 09.16 R5-D-5C-R5-R4：Final Regression Strategy & Closure [PARTIAL；未具結案條件]

- **正式決策／範圍**：2026-12-24 使用者正式核准方案 B：4-worker 為完整 Vitest 正式驗收；保留完整單 worker 隔離與原自動 worker 壓力模式。授權最後案例根因診斷與最小修正、必要測試接線、完整回歸、Master 更新與結案審查；不授權一般功能開發、全面重構、UI／UX 改動或 Git 寫入。R5 桌面／手機人工驗收結論繼續有效且凍結。第 09.12–09.15 節的歷史失敗證據保留。
- **Git preflight**：分支 `dev/toki-4d-ui-subject-management`、HEAD `ccc221c820f97c30dd87cd4f9a1e31dc7e2d50c5`；起始 29 tracked 修改、10 新增程式／測試、15 PNG、staged 0、diff check exit 0。起始 416 來源檔 SHA-256、原 patch／4 個本輪可修改檔的原始 bytes 與 1003 個既有 R1／R2／R3 證據檔 hash 保存在 `test-results/r5-r4/initial.json`／`initial.patch`／`original/`。保留檢查見 `preservation.json`；不將承接 dirty tree 當作本輪新增工作。

#### 三種正式指令與驗收規則

| 模式 | 正式指令 | 實作／定位 |
|---|---|---|
| 正式驗收 | `npm run test` | npm lifecycle `test` 對應 `maxWorkers: 4`，執行完整集合 |
| 單 worker 隔離 | `npm run test:serial` | lifecycle `test:serial` 對應 `maxWorkers: 1`，執行同一完整集合 |
| 自動 worker 壓力 | `npm run test:stress` | 不指定 worker ceiling，保留 R4 前 Vitest 自動行為；本 Windows 16 可用邏輯核心對應上限 15 |

三個 scripts 均以 `vitest run` 為同一入口，只有 lifecycle 的 worker 設定不同。原無同名 serial／stress scripts，新增不覆寫既有功能；CI 目前僅 build，沒有另行測試入口須改。設定放在現有 `vite.config.ts`，不新增 wrapper、相依套件或設定重構；Windows／macOS 的 npm lifecycle 機制相同。CLI 由 Vitest 原有優先序處理，`npm run test -- --maxWorkers=1` 已實測為 1，沒有重複 `maxWorkers` CLI 參數。直接呼叫 Vitest 與 stress 維持自動 worker。

三模式保留同一 include／exclude、原 5000ms test timeout、10000ms hook timeout、forks pool、retry 0，沒有新增 skip／todo／only、測試專用正式產品邏輯或降低覆蓋。逐次 resolved config 另存 `*-strategy.json`。正式結案仍須完整 4／1-worker、113 案 Playwright、資料安全／備份、UI 保護、Lint／Build／diff check 通過且無未排除產品／資料安全風險。壓力失敗獨立揭露；只有證明屬測試基礎設施且排除產品／安全風險，才可不阻擋結案，不能逕歸因 Windows。

#### Mac 交叉驗證：接受決策與本機查核分開

- 使用者正式接受 R3 Mac 同源快照 30/30 計畫步驟：預設／4-worker／單 worker 各 1779/1779，Playwright 113/113，V9／V11 安全 159/159，輪替三次各 16/16。這是使用者回傳的結果與接受決策，並非宣稱本輪在 Windows 執行 macOS 測試。
- 結果檔：`toki-r5-r3-mac-results-2026-12-23T05-31-49-260Z.zip`，預期 SHA-256 `1818a774ba44461d11fa45bf2e1cd959f45c73b99365ed6daea5cef068933de5`。本機未取得結果 ZIP／.sha256 的實際位置，已請使用者提供；本機結果 hash、result-manifest 與 30 步測試證據查核仍待完成，不宣稱已驗證通過。
- 來源 ZIP SHA-256 `6df4270bf78ecc7ace7da4b3e3777abbd71c995c6439f16ba9a8ecda1272df23`：本輪初始逐檔 hash 實際符合，來源 ZIP 與既有 Windows 證據不覆寫。取得結果後獨立保存於 `test-results/r5-r4/mac-return/`。
- R4 正式產品／UI 程式碼未變，但增加跨平台測試接線與一個非同步等待。舊 Mac 全套只對 R3 快照有效；新版 macOS 針對性補驗建議為同 Workspace 完整 21 案，在 4／1／自動三種 scripts 執行，確認解析的 worker 策略與 CLI override，另可重跑相同 receipt-delivery 控制。範圍與指令見 `MAC-TARGETED-VERIFY.md`，尚未在 macOS 實際執行，不冒充新版 PASS。

#### 原第 708 行：確認的等待空窗與最小修正

- 使用者變更 delete-target 選擇會更新 React 的 `deleteProjectId`，但不會 await 前一個重新啟用操作。真實 canonical document／metadata 寫入及 receipt 驗證先於 Host Promise 返回；`useAppDataV9.commit` 接收後仍須 generation／readback／revision 驗證、發布 data／receipt 並清除 pending；Workspace 的 `run` 再驗證 receipt／revision、清除 busy。按鈕 `disabled = !writable || !deleteProjectId || deleteHasDependencies` 正確保留此未完成狀態。
- 原測試只等 raw `archivedAt` 消失便選取目標並立即要求 disabled false。控制 setup 完全委派真實 `persistAppDataV9`，只將已驗證 receipt 的 Promise 交付延至選擇變更後下一個 event-loop turn；不替換 Host、receipt、storage、Web Lock、CAS 或任何安全結果。舊測試在相同 **708:94** 重現 `expected true to be false`；修正後相同控制三次各 **1/1 PASS**。完整該檔 **21/21 PASS**，四／單／壓力完整中的該案狀態另依各原始結果，不以定向覆蓋全套。
- 本輪僅在原 assertion 外加入既有 `waitFor`，使用原 default timeout，仍要求 `disabled === false`；後續不能級聯刪除、專案／課表／學校保留及 V8 bytes 不變斷言全部保留。AST 比對整檔 **197 個 assertion 逐項相同**；只對 CRLF／LF 正規化作文字差異審查，原始 bytes 另存。沒有修改正式產品行為。此證明針對原案例等待邊界，不代表已找出歷史高負載的 OS 根因。
- 首次 sandbox esbuild 讀取遭拒、較早在 storage-read 即釋放因而通過的控制、輔助程式 stdout 編碼錯誤均保留並另記；它們不算正式案例結果。正式矩陣只續跑未完成指令，不覆寫已完成失敗。詳 `DIAGNOSIS.md`、`source-review.json` 與各 execution／log／JSON。

#### 本輪實際完整驗證

| 項目 | 實際結果 |
|---|---|
| 正式 4-worker 完整 Vitest | 152 檔／1779 案：1774 PASS、5 FAIL、0 pending、0 todo；exit 1 |
| 單 worker 完整 Vitest | 152 檔／1779 案：1779 PASS、0 FAIL、0 pending、0 todo；exit 0 |
| 自動 worker 完整壓力 | 152 檔／1779 案：1749 PASS、30 FAIL、0 pending、0 todo；exit 1；獨立列示，未縮減或冒充正式 PASS |
| 完整 Playwright（原 `npm run test:browser`、workers 4） | 113 案：113 expected、0 unexpected、0 flaky、0 skipped；runner errors 0 |
| V9／V11 安全定向 | 16 檔／159 案：159 PASS、0 FAIL、0 pending、0 todo；exit 0 |
| 備份輪替所在完整檔案三次 | 1 檔／16 案：16 PASS、0 FAIL、0 pending、0 todo；exit 0；第二、三次各 16/16、16/16 |
| R5 桌面／手機專屬驗收 | 4 案：4 expected、0 unexpected、0 flaky、0 skipped；runner errors 0 |
| Lint／Build | exit 0（PASS）／exit 0（PASS） |
| UI 圖片比較 | R3 固定 fixture／時間、1440×950／390×844，完整與專屬兩次共 8/8 逐像素相同；原 15 PNG 保留 |

三次完整 Vitest 對照 R3 的 152 檔／1779 unique IDs，完整 Playwright 對照 113 IDs，缺漏／新增／重複與執行狀態均依 `unit-summary.json`／`browser-full-summary.json`／`collection-review.json` 實際列示。JSON report、完整 stdout、exit code、開始／結束／耗時與來源 hash 各自保存，沒有用 Vitest 的 suite 節點數冒充檔案數。完整結果與控制用 `-t` 過濾分開。

#### 剩餘失敗、資料安全與結案判定

正式 4-worker 本輪 **1774/1779，5 FAIL**：四個 5000ms timeout 與一個找不到 V8 寫入確認文字。原第 708 行通過，不等於其餘失敗已修復。單 worker 或定向 PASS 只供條件比較，不能替代正式完整結果。完整剩餘失敗如下；症狀與歷史 ID 相同也不推定根因相同：

- `formal-four`：`FormalV9Composition.integration.test.tsx :: formal V9 management composition isolates teacher Subjects and Project/unit Classes while keeping all selection local`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `formal-four`：`V8PreviewApp.integration.test.tsx :: V8 browser preview shell requires explicit bootstrap and persists blank Project management`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `formal-four`：`V8PreviewApp.integration.test.tsx :: V8 browser preview shell isolates resources across teachers, Projects and remount`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `formal-four`：`components/TeacherSubjectWorkspaceV9.integration.test.tsx :: V8 Preview teacher-owned Subject library lets teacher A configure one Subject in both school levels`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `formal-four`：`components/TeacherSubjectWorkspaceV9.integration.test.tsx :: V8 Preview teacher-owned Subject library saves School, TeachingUnit time settings and Class through management dialogs`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`App.integration.test.tsx :: App v4 runtime Topbar 選單區分專案與課表，課表面板只提供課程，X 與 Escape 不寫入資料`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`App.integration.test.tsx :: App v4 runtime 專案管理開關保留 'original' 專案的 '我的課表' 背景與檢視狀態`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`App.integration.test.tsx :: App v4 runtime 專案管理開關保留 'original' 專案的 '總覽' 背景與檢視狀態`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`App.integration.test.tsx :: App v4 runtime 專案管理開關保留 'original' 專案的 '會議與活動' 背景與檢視狀態`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`FormalV9Composition.integration.test.tsx :: formal V9 management composition returns to the Sunday-first local week from 週日 and follows the clock after midnight`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`FormalV9Composition.integration.test.tsx :: formal V9 management composition uses the shared 24-hour and five-minute choices for Meeting and Activity create/edit`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`FormalV9Composition.integration.test.tsx :: formal V9 management composition keeps legacy off-grid minutes until the user explicitly changes each minute`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`FormalV9Composition.integration.test.tsx :: formal V9 management composition manages one-unit Meeting and Activity through the real Host, confirmation, backup and reload`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`V8PreviewApp.integration.test.tsx :: V8 browser preview shell requires explicit bootstrap and persists blank Project management`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`V8PreviewApp.integration.test.tsx :: V8 browser preview shell creates and confirms an empty teacher timetable`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`V8PreviewApp.integration.test.tsx :: V8 browser preview shell persists School and TeachingUnit settings`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`V8PreviewApp.integration.test.tsx :: V8 browser preview shell isolates resources across teachers, Projects and remount`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/AcademicSettingsV4.integration.test.tsx :: AcademicSettingsV4 class roster 新增節次套用預設時長，手動調整結束時間後修改開始時間會保留自訂值`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/AcademicSettingsV4.integration.test.tsx :: AcademicSettingsV4 class roster 課堂時間表只有頂部一組選擇器，切換後依正確 TeachingUnit ID 儲存節次`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/AcademicSettingsV4.integration.test.tsx :: AcademicSettingsV4 class roster 保留既有非 5 分鐘時間並顯示修正警告，不會在載入時寫入`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/LessonResourceFlow.integration.test.tsx :: lesson editor resource manager flow fixed creates and selects a missing class while preserving the lesson draft`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/ProjectLifecycle.integration.test.tsx :: ProjectLifecycleModal hierarchical settings 母層只顯示直接子項目，進入學校管理後才顯示孫項目`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/ProjectLifecycle.integration.test.tsx :: ProjectLifecycleModal hierarchical settings 切換學校後學制會重新對應該校資料`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/SubjectCatalogInstaller.integration.test.tsx :: subject catalog settings and storage integration shows an explicit global preview, persists once, then exposes installed Subject IDs to LessonEditor`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/SubjectOnboarding.integration.test.tsx :: new TeachingUnit subject onboarding shows a junior-high prompt only after a new unit, and skipping does not block later work`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/SubjectOnboarding.integration.test.tsx :: new TeachingUnit subject onboarding uses the persisted installer transaction and exposes the new Subject ID to LessonEditor`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/TeacherSubjectWorkspaceV9.integration.test.tsx :: V8 Preview teacher-owned Subject library Preview Logo 調整桌面內容欄寬，手機導覽切換頁面不觸發資料寫入`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/TeacherSubjectWorkspaceV9.integration.test.tsx :: V8 Preview teacher-owned Subject library keeps date navigation and unavailable add actions local to the shell`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/TeacherSubjectWorkspaceV9.integration.test.tsx :: V8 Preview teacher-owned Subject library lets teacher A configure one Subject in both school levels`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/TeacherSubjectWorkspaceV9.integration.test.tsx :: V8 Preview teacher-owned Subject library keeps teacher B empty until it independently creates a Subject with the same name`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/TeacherSubjectWorkspaceV9.integration.test.tsx :: V8 Preview teacher-owned Subject library revokes write eligibility on activation and old-V8 storage events without overwriting either source`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/TeacherSubjectWorkspaceV9.integration.test.tsx :: V8 Preview teacher-owned Subject library keeps recovery exports available under advanced controls and supports consecutive Subject creation`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/TeacherSubjectWorkspaceV9.integration.test.tsx :: V8 Preview teacher-owned Subject library keeps a blank Project empty while filtering and consecutively adding senior-high catalog Subjects`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/TeacherSubjectWorkspaceV9.integration.test.tsx :: V8 Preview teacher-owned Subject library filters the same catalog by an explicitly selected junior-high TeachingUnit`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。
- `stress-auto`：`components/TeacherSubjectWorkspaceV9.integration.test.tsx :: V8 Preview teacher-owned Subject library keeps identical catalog selections isolated between Projects and teacher Timetables`。完整 error／stack 保留於對應 JSON／log 及 `failure-classification.json`。

- 壓力失敗及安全集合交集以 `failure-classification.json` 為準；未能證明所有剩餘失敗僅為測試基礎設施，不歸因 Windows，也不宣稱已排除產品／安全風險。沒有為取得 PASS 延長 timeout、增加 retry、移除案例或修改業務行為。
- 資料安全來源審查：本輪 `src/` 正式產品碼、V11 schema/key、單一 Host、V9／V11 Gate、Web Lock、CAS、revision、receipt、backup、readback、Recovery 及 Formal `blocked-v11` 均與起始 hash 相同；`package-lock.json` 未變。159 案與輪替的實際成績依上表；定向通過不能消除其他安全相關完整失敗或未解風險。未操作真實使用者資料或正式 activation。
- UI／UX 來源 hash 與起始相同；返回按鈕／操作、名稱輸入與修改、未命名呈現、手機版與三選草稿保護保持。`preservation.json`／`ui-comparison.json` 列逐檔 hash 與逐張差異，不以人工驗收聲明代替本輪自動證據，也不重做已凍結的產品決策。
- **最終 PARTIAL，不具 R5-D-5C 結案條件**：正式 4-worker 未全數通過；其他未解失敗／Mac 本機查核依上述實際狀態保留。完成授權範圍後停止修改，等待使用者最終審查；不無限制衍生下一輪修正。未 stage／add／commit／push／reset／stash、未部署，沒有 V12、key／schema 變更、migration、平行 Host 或第二 persistence。

#### 完整異動清單與證據

**R4 相對起始只修改 4 檔**：`package.json`、`vite.config.ts`、`src/components/TeacherSubjectWorkspaceV9.integration.test.tsx`、本 Master。其餘既有修改／新增程式與圖片均承接保留；結束時 30 tracked 修改、10 新增程式／測試、15 既有 PNG，staged 0。完整累計程式／測試／文件清單（40 檔）：

```text
docs/TOKI_MASTER_SPEC.md
package.json
playwright.config.ts
src/FormalV9Composition.integration.test.tsx
src/components/TeacherSubjectWorkspaceV9.integration.test.tsx
src/components/TeachingOutlineModalV11.tsx
src/components/TeachingWorkspaceV11.tsx
src/data/outlineNamingV11.test.ts
src/data/outlinePlanningV11.ts
src/data/storageV11.test.ts
src/data/storageV9.ts
src/data/teachingDomainV11.test.ts
src/data/teachingDomainV11.ts
src/data/teachingHostV11.test.ts
src/data/teachingHostV11.ts
src/data/v11PreviewFixture.ts
src/data/validators/v11.ts
src/hooks/useAppDataV9.lifecycle.integration.test.tsx
src/hooks/useAppDataV9.ts
src/hooks/useAppDataV9.writeLifetime.integration.test.tsx
src/styles.css
src/teachingUIV11.ts
src/test/browserLifecycle.test.ts
src/test/legacyV11R4.ts
src/types/v11.ts
tests/browser/browser-infrastructure.spec.ts
tests/browser/fixtures/artifacts.ts
tests/browser/fixtures/formalV9.ts
tests/browser/fixtures/managedBrowser.ts
tests/browser/fixtures/nativeBrowser.ts
tests/browser/formal-v9-context-isolation.spec.ts
tests/browser/formal-v9-date-navigation.spec.ts
tests/browser/formal-v9-event-time.spec.ts
tests/browser/v11-r3-integration.spec.ts
tests/browser/v11-r3-workflows.spec.ts
tests/browser/v11-r4-acceptance.spec.ts
tests/browser/v11-r4-ui-acceptance.spec.ts
tests/browser/v11-r5-acceptance.spec.ts
tests/browser/v11-teaching-ui.spec.ts
vite.config.ts
```

15 張既有 PNG（未覆寫）：

```text
artifacts/r5-d-5c-r4-ui/after-batch-sections.png
artifacts/r5-d-5c-r4-ui/after-batch-units.png
artifacts/r5-d-5c-r4-ui/after-grouping.png
artifacts/r5-d-5c-r4-ui/after-new-plan-tree.png
artifacts/r5-d-5c-r4-ui/after-phone-list.png
artifacts/r5-d-5c-r4-ui/after-phone-section.png
artifacts/r5-d-5c-r4-ui/after-plan-list.png
artifacts/r5-d-5c-r4-ui/after-plan-settings.png
artifacts/r5-d-5c-r4-ui/after-section-editor.png
artifacts/r5-d-5c-r4-ui/after-unit-editor.png
artifacts/r5-d-5c-r4/new-plan-assignment.png
artifacts/r5-d-5c-r4/new-plan-record.png
artifacts/r5-d-5c-r4/overview.png
artifacts/r5-d-5c-r4/school-management.png
artifacts/r5-d-5c-r4/shared-event-form.png
```

本輪 ignored 診斷／測試證據在獨立 `test-results/r5-r4/`，本輪 Playwright 在 `test-results/playwright/r5-r4-browser-full/` 與 `r5-r4-r5-ui/`，均不覆寫 Windows R1／R2／R3。入口 `REPORT.md`，所有新證據／輔助工具逐檔 hash 見 `evidence-manifest.json`，完整 Git／來源盤點與 diff check 見 `final-inventory.json`。本節與原第 09.14／09.15 節的保留比較另存 `history-preservation.json`。

---

### 09.17 R5-D-5C-R5-Final Review [回歸擴修停止；技術驗收 PARTIAL]

#### 適用範圍與來源差異（2026-12-24 即時查核）

- 本輪工作目錄：`C:\Users\user\OneDrive\Desktop\XFHS\aster-timetable`，分支 `dev/toki-4c-one-off-lessons-v7`，HEAD `a2b835daaf5a549c35b0418f18bd8bb45a9cb585`。起始 8 個 tracked 修改、3 個 tracked 刪除、44 個 untracked，staged 0。既有刪除、`*-BananaMSI` 副本及所有編輯完整保留，不合併、不清理。
- R5 實際來源在 `C:\Users\user\Developer\aster-timetable`，分支 `dev/toki-4d-ui-subject-management`，HEAD `ccc221c820f97c30dd87cd4f9a1e31dc7e2d50c5`。本輪只讀，原 Master §09.12–09.16、產品碼、測試與三模式設定均未修改。完整既有 Master 封存為 `test-results/r5-final-review/r5-r4-source/master-spec-at-review.md`，是歷史證據副本，不另立權威規格。
- 目前 OneDrive checkout 沒有 R5 的 Host／測試完整來源與 serial／stress scripts，`npm run test` 也尚未固定 4 workers；不宣稱兩份 checkout 等價。本輪僅在目前權威路徑追加查核結論，未以整份較新文件覆寫原稿。舊稿中尚未實作、草稿發布與舊驗收策略敘述保留為歷史，不推翻本節的新決策。
- 證據入口：`test-results/r5-final-review/REPORT.md`；Mac、R4 原始紀錄與本輪驗證均在同一獨立目錄，未覆寫原 R1–R4 證據。四個 timeout 與一個文字失敗是正式驗收集合的結果，並非五個都屬 Formal V9 runtime。

#### A. Mac 證據歸檔

- 原始檔在本 checkout 根目錄：`toki-r5-r3-mac-results-2026-12-23T05-31-49-260Z.zip` 與同名 `.zip.sha256`，原檔未移動。ZIP SHA-256 實際符合 sidecar 及 R4 預期值：`1818a774ba44461d11fa45bf2e1cd959f45c73b99365ed6daea5cef068933de5`。
- 歸檔於 `test-results/r5-final-review/mac-return/`，副本 hash 一致，ZIP CRC 通過；445 個 ZIP entries 無重複、路徑穿越或 symlink。193 筆 result-manifest 的 bytes／SHA-256 全部符合，未列入的非 metadata 檔案為 0。222 個 AppleDouble `._*` 檔案保留但不當成測試結果。
- 原 R3 source ZIP SHA-256 實際符合 `6df4270bf78ecc7ace7da4b3e3777abbd71c995c6439f16ba9a8ecda1272df23`，一併複製保存。Mac 回傳的 verification／source-copy manifests 與該 ZIP 逐 byte 相同；616 筆來源 manifest、416 筆 source-copy hash 全部符合。summary 的 sourceManifestSha256 亦符合 source-copy manifest。靜態 manifest 的 `Pending actual external execution` 是封裝時狀態；實際執行由 outcomes、machine 與 raw results 確認，不覆寫原證據。
- 原始 JSON 核對：30/30 個不同計畫步驟 exit 0；Darwin arm64、Node v24.21.0、npm 11.19.0。預設／4-worker／1-worker 各 1779/1779；三套完整 ID 與 R4 的 1779 案集合相同。已知 57 案固定／洗牌各 57/57，安全定向 159/159，輪替三次各 16/16；Playwright 113/113、0 skipped／unexpected／flaky、0 runner errors、無 retry。未重跑測試，以上均為回傳紀錄核對。
- 此 Mac PASS 僅對 R3 同源快照有效，不是 R4 lifecycle 設定／等待修訂的 macOS 補驗，也不證明目前 OneDrive checkout 通過。R4 新版 Mac 定向補驗未完成，保留為已知技術待辦，不自動執行。

#### B. 剩餘五案與安全風險

R4 `formal-four.json`／log／classification 逐案核對；239 筆既有 R4 evidence manifest 全數符合。R4 正式結果仍為 **1774/1779、5 FAIL**；serial 1779/1779、stress 1749/1779（30 FAIL）僅作既有條件比較，不擴大審查 stress 個案、不以 PASS 抹除正式失敗。

| 正式失敗案例（完整 ID 見 `remaining-five-review.json`） | 已確認症狀與範圍 | 安全判讀 |
|---|---|---|
| FormalV9Composition：teacher Subjects／Project-unit Classes 隔離 | 5000ms timeout；Formal V9；serial／stress PASS | 隔離流程未在正式條件下完成驗證；沒有資料串用證據，也不能宣稱隔離風險完全排除 |
| V8PreviewApp：explicit bootstrap／blank Project | 找不到 `V8 寫入已確認。`；純 V8 Preview；serial PASS、stress timeout | 優先保留寫入／receipt 未確認風險，詳下段；不能等同 Formal V9 Host 故障 |
| V8PreviewApp：resources across teachers／Projects／remount | 5000ms timeout；V8 Preview；serial PASS、stress timeout | 跨 scope 與 remount 流程未完整驗證，無已確認污染或遺失證據 |
| TeacherSubjectWorkspaceV9：teacher A／both school levels | 5000ms timeout；V8 Preview shell 中的 V9 Host；serial PASS、stress timeout | 科目配置流程未完成正式驗證，無已確認越界寫入證據 |
| TeacherSubjectWorkspaceV9：School／TeachingUnit／Class dialogs | 5000ms timeout；V8 Preview shell 中的 V9 Host；serial／stress PASS | 涉及真實寫入與 reload，但 timeout 沒有指出哪一步失敗，不能判定 receipt 或資料已損壞 |

**寫入確認文字案的證據邊界**：`src/V8PreviewApp.integration.test.tsx:46–74` 使用真實 `useAppDataV8`／`persistAppDataV8`，僅 Web Lock／confirm 為測試環境模擬，並非正式真實使用者資料。失敗在第 62 行等待文字；第 63–73 行 persisted Project／空集合／V7 不變的斷言尚未執行。紀錄沒有該次 raw、metadata、receipt 或 Host completion trace，故無法判定該次是否寫入、是否完成 receipt 交付，也不能把它定案為單純文字或等待問題。

**來源安全檢查**：`ProjectLifecycleV8.tsx:47–59` 要求 saved、pending false、receipt 存在、revision 增加且 receipt／data raw 相符才顯示成功；`useAppDataV8.ts:252–317` 在 Lock 內確認 eligibility、實際儲存、digest／metadata／readback 後才發布 receipt；`storageV8.ts:259–308` 驗證 current／next、舊文件／V7 guard 並 readback。未發現此路徑繞過確認便顯示成功的程式分支；這是靜態契約證據，不是失敗當次完成寫入的證明。不得刪除此 assertion 或先改顯示文字以消除失敗。

**分類決策**：五案中，已確認產品缺陷 **0**、已確認資料安全缺陷 **0**；測試穩定性症狀 **5**（四個整案 timeout、一個等待文字失敗），已證明僅為測試基礎設施的根因 **0**，根因／安全影響仍未確認 **5**。R4 既有 159 案安全與三次輪替 PASS 是正面證據，不能涵蓋五案未完成的流程。原第 708 行已證明的等待空窗另屬 R4 歷史修正，不是本輪五案的新缺陷，不延伸推論。

#### C. 下一階段隔離 UI 與驗收策略

- **可以開始獨立的產品／UI 設計及 disposable fixture 開發，不能宣稱 R5 技術全 PASS 或可正式發布。** 本輪依使用者決策停止回歸擴修，五案登錄為已知問題；不將全部安全風險已排除當成前提或結論。
- 先以封存的 R5 來源確認下一輪基線，再建立獨立目錄／branch 或 worktree；僅從 HEAD 建 worktree 不會包含 R5 未提交工作，不可假定已帶入。現有 OneDrive 舊 checkout 不直接承接 R5 UI 開發。隔離來源需保留 `src/test/legacyV11R4.ts` 所需唯讀歷史 Git objects；ZIP 來源快照本身不是完整 Git repo。
- 使用獨立 browser profile／origin、合成 fixtures，不連接使用者正式 storage、Google／Drive 或真實資料；維持單一 Host 與正式 runtime gate，不啟用正式 V11、不升 V12。若下一輪要接到正式寫入，先另行提出具體範圍與驗收，不能以隔離 UI 授權跨過資料邊界。
- 既有已驗收返回操作、點擊範圍、名稱、未命名呈現、Modal、手機動線、三選草稿保護與設計 token 均保持。新 UI 只在下一輪明確核准的功能／區域內變更；本輪沒有執行 UI 開發。
- R5 正式策略維持 `npm run test` 固定 4 workers、`npm run test:serial` 固定 1 worker、`npm run test:stress` 自動 workers；同一測試集合、原 5000ms test／10000ms hook timeout、retry 0。原 R5 package／vite 設定保留並封存，未擅自移植至舊 checkout、未減測或提高 timeout。本輪不執行 Vitest／Playwright／lint／build。

#### D. 工作保存與停止條件

- 本輪已完成可逆檔案保存：`workspace-before-review.zip` 包含目前 checkout 起始所有 Git tracked／未忽略 untracked 的現存檔（163 檔），原 3 個刪除由 `initial-workspace.json` 與 `initial.patch` 記錄；`r5-source-before-review.zip` 包含 R5 416 個來源／未提交檔案。兩份 ZIP 均逐檔 SHA-256 回讀驗證。依賴／cache、ignored 本機設定、Git objects 與真實使用者資料不在來源 ZIP 中，原位置未動；這不是完整機器或 `.git` 備份。
- **建議 Git 保存方式（僅提案，未執行）**：先將兩份來源 ZIP、patch、證據 manifest 複製到不同實體儲存位置，再選定 R5 開發目錄作為唯一開發基線。另行授權後，將既有 R5 工作及本輪審查以精確路徑分組檢視、建立本機 checkpoint branch／commit；來源與大體積測試證據分開保存，保留全部刪除與未追蹤檔語意，不使用 `git add -A`、reset／clean／stash／強推。再從已包含未提交工作的 checkpoint 建立下一階段 UI branch／worktree。建立 branch 本身不會保存未提交內容。
- 本輪不 stage／commit／push／merge／部署，不改程式、測試、設定、資料模型或任何已驗收 UI；只更新本 Master 並新增獨立證據。原始 Mac ZIP／SHA 與 R5 來源目錄保留。前後逐檔、branch／HEAD／index 與原 R4 來源比對見 `preservation.json`。
- **停止**：本輪證據審查與文件歸檔完成即停止，不啟動下一輪回歸修正。PARTIAL 技術狀態保留，與使用者決定結束擴修／回到隔離產品開發分開記錄。

---

### 09.18 R6-0 Finalization：UI Development Baseline [PASS；僅限開發基線與隔離 Preview 建立]

- **2026-12-24 使用者接受決策**：接受已建立的 R5 checkpoint、R6 worktree、備份及同磁碟區限制、既有隔離 Preview 啟動與 HTTP 200 證據；取消 R6-0 剩餘 UI Smoke Check。R6-0 最終為 **PASS**，範圍只限開發基線及隔離 Preview 建立，不代表產品功能、資料安全全套或 UI／UX 已通過新一輪驗收。
- **R5 基線**：原 checkout `C:\Users\user\Developer\aster-timetable`、分支 `dev/toki-4d-ui-subject-management`；原 HEAD `ccc221c820f97c30dd87cd4f9a1e31dc7e2d50c5`。416 個來源檔與 Final Review 封存相符後，建立本機 checkpoint `fd245df9c51a71b3e2a78f847ba18fe814314c75`，僅納入 40 個已確認的 R5 程式／測試／必要規格路徑；15 張未追蹤圖片與原 checkout 保留，未將大量證據或 ZIP 加入 Git。
- **備份**：`C:\Users\user\TokiBackups\R6-0-20261224T040939Z\r5-before-checkpoint.zip`；SHA-256 `7c67404d911b82a054ed034f706f22dba48637bc49b3c21561695fe6a1d106eb`。5,526 個 entries 驗證通過，manifest 在同目錄。位置為非 OneDrive 的獨立目錄，但仍位於同一 `C:` 磁碟區，**不是異地或獨立實體儲存備份**；使用者接受此限制。
- **R6 開發環境**：`C:\Users\user\Developer\aster-timetable-r6-ui`、分支 `dev/toki-r6-ui-development`，直接承接上述 checkpoint；建立及依 lockfile 離線安裝依賴後工作樹乾淨。未從較舊 OneDrive checkout 建立，未恢復其他已刪除的開發規格。本節是 checkpoint 之後的未提交文件追加，與 R5 checkpoint 明確區隔；本次 Finalization 不 commit／push／部署。
- **Preview**：沿用既有 `npm run dev -- --host 127.0.0.1 --port 41760 --strictPort`；完整網址 `http://127.0.0.1:41760/aster-timetable/?runtime=v11-preview`。本次 Finalization 再次連線取得 HTTP 200 與 Toki 頁面，伺服器持續保留，無須重啟。既有 DEV-only V11 Preview 使用合成 fixture、`toki-disposable-v11-preview:` namespace 及既有 V11 Host，與正式資料環境隔離；沒有正式資料遷移或解除 Runtime Gate／Recovery。
- **自 R6 起的驗收責任 [決策]**：所有 UI／UX 介面及人工操作驗收均由使用者親自負責。Codex 不主動進行逐頁 UI Smoke Check、Computer Use 操作或以自動／人工介面操作代替使用者驗收；已人工驗收的 UI／UX 維持不變，新增介面與操作流程仍須先經使用者確認。
- **自動化與安全要求保留**：依每輪具體變更保留必要的自動化功能測試及資料安全驗證，包括適用的 domain／validator、scope 隔離、Host、Web Locks、revision／CAS、receipt／readback、備份與 Recovery。人工驗收責任的調整不取消上述要求，不允許弱化斷言、提高 timeout 來掩飾失敗，亦不得把未確認的功能結果記為 PASS。
- **未確認結果與歷史判定**：取消的剩餘 smoke 項目不補記為 PASS；先前中斷的教學紀錄儲存結果維持未確認，本輪不再操作或確認。R5 技術驗收仍為 **PARTIAL**，停止擴修，五項未確認風險與 §09.17 判定不變；Mac 證據只適用 R3 快照。固定 4-worker 正式／serial／stress 策略保持；正式 V11 啟用、V12、真實資料操作與部署限制持續有效，優先沿用現有 V11 資料契約與單一 Host。
- **證據與停止**：沿用 R6-0 的 `checkpoint-result.json`、`backup-result.json`、`worktree-result.json` 及 Dev Server 紀錄（原證據位於 OneDrive checkout 的 `test-results/r6-0/`）。本次只追加本節並確認 HTTP 連線，沒有操作介面、執行測試、重啟 R5 診斷或修改產品程式。R6-0 完成後停止，等待使用者下一項功能需求，不自行開始 R6-1。

---

### 09.19 R6-1B Firebase Authentication [歷史隔離實作；登入 UI 已由使用者接受，真實登入技術證據未另確認]

- **決策與入口**：採 Firebase Authentication 模組化 SDK、Google Sign-in Popup、選擇性登入與記住本機模式。僅在 localhost DEV 且 `runtime=v11-preview&account-preview=1` 時掛載帳戶流程；原 `runtime=v11-preview` 不變，正式 Runtime Gate、V7／V9／V10 Host、V11 blocked 狀態及 Recovery 不變。歡迎頁、側邊欄底部帳戶選單與登出僅屬此隔離入口。已驗收的其他 UI／UX 不重排。
- **設定與工作階段**：Firebase Web app config 由 `.env.local` 讀取 `VITE_FIREBASE_API_KEY`、`VITE_FIREBASE_AUTH_DOMAIN`、`VITE_FIREBASE_PROJECT_ID`、`VITE_FIREBASE_APP_ID`；`.env.example` 為空白範本，`.env.local` 已由 `.gitignore` 排除。缺少設定時仍可進入本機模式；登入按鈕停用。Auth adapter 使用 `onAuthStateChanged` 等待初始狀態、`browserLocalPersistence`、`signInWithPopup` 與 `signOut`；Popup 取消、封鎖及網路失敗保留可重試狀態。沒有假登入或外部 Firebase 專案操作。
- **資料邊界**：登入只取得身分，既有本機 canonical document、備份、Recovery、草稿與偏好不因 UID 更換、複製、搬移、上傳或遷移。新 `toki-r6-auth-preview:local-mode` key 只記住隔離 Preview 的本機模式選擇；明確登出後回歡迎頁且移除該選擇，不刪除產品資料。帳戶 namespace、真正的帳戶資料隔離及跨裝置同步均留待後續獨立授權；未請求 Drive、Calendar 或 Gmail scope，也未建立 Firestore 依賴。
- **驗證界線**：僅執行 R6-1B 定向 Auth／入口／Formal Gate 測試、lint、TypeScript／build 與 diff check；mock Auth 測試不能當成真實 Google 登入、手機操作或 UI／UX 人工驗收。R5 技術判定仍 PARTIAL，R6-0 基線仍 PASS。正式環境、V11 activation、真實資料遷移、Commit／Push／部署均未授權。

---

### 09.20 R6-1B-R1 Sidebar 帳戶介面 [定向技術檢查通過；2026-12-28 使用者已接受 UI／UX]

- **基線與範圍**：在 `C:\Users\user\Developer\aster-timetable-r6-ui`、`dev/toki-r6-ui-development`、HEAD `392ef41cad9dcdbd5961e482b5adf3b21758ed74` 上修正，起始工作樹乾淨。OneDrive 舊 V7 checkout 不是本輪修改基線，既有未提交編輯均保留。
- **已核定顯示**：移除 Sidebar 底部顯示專案名稱（fixture 為「跨校教學專案」）及「個人教師工作空間」的整個 profile 區塊，連同其留白與分隔線。帳戶入口維持底部，登入時顯示 Google 頭像與名稱，未登入時保留本機模式；既有缺少頭像／名稱的 fallback 保留。帳戶列不再新增分隔線，保留底部功能區原有上邊線。上方 `PreviewProjectSwitcher` 是獨立既有入口，未移除或新增專案切換入口；專案管理與資料讀寫不變。
- **Popover**：保留既有方框、border、radius 與配色 token，透過 `document.body` Portal 離開 Sidebar 的 overflow／transform，依帳戶入口、視窗及 visual viewport 定位並保留四周 12px 空間。視窗縮放、捲動及內容尺寸變更會重算位置；長內容可在框內捲動。支援 Escape／點擊外部關閉，Escape 回復入口焦點。實際四周外框、圓角、桌面／手機呈現仍由使用者驗收。
- **驗證**：`npm run test -- src/auth/PreviewAccount.test.tsx src/DevAppEntry.test.tsx src/formalRuntime.test.ts`：3 檔、74／74 通過；新增 5 案涵蓋帳戶顯示、專案切換、Portal／邊界定位、本機模式與關閉／卸載。初輪新增中文文字因 PowerShell 管線編碼損壞而有 5 案失敗，已修正編碼及 trigger 綁定後通過；未弱化斷言。`npx tsc -b --pretty false` 與 `git diff --check` 通過。未執行完整 suite、lint、build、Computer Use 或瀏覽器 UI 自動驗收。
- **人工 Preview**：`http://127.0.0.1:41760/aster-timetable/?runtime=v11-preview&account-preview=1`，沿用既有隔離 DEV server；本輪 HTTP 200 且回應為 Toki 頁面，這不代表 UI／UX 或真實登入驗收通過。使用本機模式或 Google 登入後，請自行檢查底部帳戶、展開／收合 Sidebar、短／窄視窗的 Popover 四周外框與全部內容，以及既有專案切換／設定入口。沿用 `toki-disposable-v11-preview:` 合成 fixture，未操作真實課表資料。
- **交付與停止**：僅修改 `src/components/Sidebar.tsx`、`src/styles.css`、`src/auth/PreviewAccount.test.tsx` 與本文件；未修改 Firebase Authentication、V11 契約、Runtime Gate 或其他已驗收介面。UI／UX 與人工操作驗收待使用者執行。R5 技術 PARTIAL 不變；未 stage／Commit／Push／部署，不開始 R6-1C。

---

### 09.21 R6-1C Account Data Isolation [隔離實作與定向技術檢查完成；新增流程待使用者人工驗收]

- **授權與基線**：Windows `C:\Users\user\Developer\aster-timetable-r6-ui`，`dev/toki-r6-ui-development`，HEAD `392ef41cad9dcdbd5961e482b5adf3b21758ed74`。起始四個未提交檔已逐 byte 保存於 ignored `test-results/r6-1c/before/`，hash 見 `initial.json`。本輪接受 R6-1B／R1 登入及 Sidebar UI／UX，不將此接受推定為本輪真實 Google 登入或新增資料流程 PASS。R5 PARTIAL 與既有失敗紀錄不改、不重新診斷。本 Master 未單列 R6-1A 章節，不補造歷史驗收。
- **使用者核准的最小 UI**：歡迎頁設計、Sidebar 頭像／名稱／位置及帳戶 Popover 全部保持。首次帳戶資料設定使用既有 Modal，提供獨立空白空間、明確複製未登入資料及取消。使用者另確認：曾選過帳戶空間時，原「使用本機模式」入口開啟 Modal，提供「開啟未登入本機空間／離線開啟上次帳戶空間／取消」，標示上次帳戶身分；離線時不能改選未登入空間。資料失敗／Recovery 亦用必要 Modal，允許保留證據並返回原歡迎頁；未新增帳戶管理頁或設定項目。

#### Namespace、資料覆蓋與相容性

- 未登入空間沿用 **`toki-disposable-v11-preview:`**，保留全部既有 bytes／ID／原 key，沒有改名、搬移、清空或將其自動認領為 Google 帳戶。
- 帳戶空間為 **`toki-disposable-r6-account:v1:${encodeURIComponent(firebaseProjectId)}:${encodeURIComponent(firebaseUid)}:`**。所有權只使用 Firebase project ID 與穩定 UID，不使用姓名、email 或頭像。`@association` 記錄版本、owner、preparing／ready、建立方式、attempt ID 與時間；`@copy-evidence` 留存首次複製的完整原始 entries 與 digest，兩者與 V11 document 分開，並不作為另一套產品 Host。
- 每個掛載取得不可重新指向其他帳戶的 Storage Port；列舉、讀、寫、刪除、backup rotation、Recovery 都限同一 prefix。V11 canonical 邏輯 key、`schemaVersion:11`、validator、ID、receipt 形狀保持；**沒有 V12、正式資料 key 變更或真實資料遷移**。未掛 scope 的正式既有路徑仍使用原 `V8_STORAGE_LOCK`；隔離 Port 使用 `${prefix}transaction`，初始化另有同空間 initialize／setup 鎖。

| 持久化項目 | 實際邊界／處理 |
|---|---|
| 專案學期、課表、固定／單日課與異動、學校／學制／班級／科目、Meeting／Activity | 既有完整 V11 document，經單一 V11 Host 寫入目前 Port；不將 V9 投影當完整 V11 保存 |
| 學期課程計畫、配置、進度、紀錄、時間群組與歷史 | 同一 document、validator、Domain 及 Host；帳戶切換後重掛整個工作區，不共用 React 快取／草稿編輯狀態 |
| 自動／高風險備份、revision、activation、receipt 證據與 Recovery resolution | 同一 Port；沿用既有普通備份 10 份與高風險／未決證據保護，不列舉或輪替其他空間 |
| 教學紀錄及課程計畫規劃草稿 | `toki-v11-teaching-local:` 邏輯 key 經同一 Port；保持原 stale／scope／draft CAS 與 receipt 後清除，不把草稿當正式資料或統計 |
| 個人偏好 | 既有教學篩選、排序、五／七天及課表視圖偏好同 Port；新增 `toki-v11-teaching-local:selection` 保存上次 Project／Timetable，讀回驗證，失效 ID 由既有選取協調處理 |
| 合理裝置共用狀態 | Firebase SDK 登入工作階段、原本機模式選擇，以及 `toki-r6-auth-preview:last-space-v1`／`identity-fence-v1` 的空間選取與跨分頁停寫協調；不是共用工作資料。Sidebar 收合仍是當次 UI 狀態，未新增設定控制項 |
| 手動 JSON／還原 | R6 匯出使用含 project ID／UID 的 ownership envelope，document 本身不改。帳戶僅接受同 owner envelope，拒絕他帳戶、來源不明 raw 與他空間的 prepared confirmation；未登入空間保留 legacy raw V11 匯入能力。確認 digest 另綁目前 namespace；原備份、CAS、readback 與 receipt 照常執行。Recovery 只匯出／操作自己的 Port |

#### 首次登入、複製與失敗

1. 線上以既有 Firebase SDK 強制更新 ID token，核對目前 UID 與 token 的 Firebase project audience；首次尚無帳戶關聯時只顯示選擇，**尚未確認不建立、不複製、不合併、不移轉**。取消返回歡迎頁，不產生 ready 所有權。
2. 選擇不複製時，透過既有 `initializeFreshV11` 建立獨立空白 V11；不是把未登入 fixture 變為帳戶資料。選擇複製時，在原空間鎖內由既有 Host／evidence 驗證來源，保存整個 Port 的精確快照、digest 與可讀回 journal，逐項複製到全新目標，再由 Host 及完整 entries 驗證目標。
3. 目標的 document、來源引用、備份、草稿、偏好均驗證／讀回完成且身分仍相符，才寫入 ready 關聯並選定空間。原未登入 bytes 始終保留；再次登入已 ready 帳戶只讀回既有資料，不再用未登入資料覆蓋。
4. 中斷留下 preparing 與原 journal；明確重試只重放缺少或完全相同的 bytes，不覆蓋歧異目標。若 journal 尚未寫成且目標完全空白，可在教師再次確認後重新驗證來源；若已有未知目標 bytes、journal／關聯損壞或驗證不符則維持封鎖，保留證據，不自動修補或切到其他空間。可判定的未完成 V11 transaction 沿用原 Recovery，需明確確認才完成／還原。

#### 切換、登出、離線與跨分頁

- Auth 變更時同步撤銷原 Port 的新 canonical 操作資格，跨分頁 identity fence 也在取得鎖時檢查；已取得鎖的原交易只在原 namespace 完成，待 receipt 與 Hook readback 收尾後才切換。排隊未開始的舊交易拒絕；關閉 Port 後拒絕延遲回呼讀寫。所有 bytes 始終綁原空間，不使用可被改成新帳戶的全域 storage proxy。
- 以既有教學紀錄／規劃 Modal 的三選草稿流程處理未儲存內容。其他管理視窗或未完成操作先完成／關閉，舊空間保持並暫停新 canonical 操作；選「繼續編輯」不強制丟棄，教師仍可保留原空間草稿後離開。新空間必須在原 Host／監聽卸載後，以新 key 重掛；快速切換採 generation 驗證，過時驗證結果不得掛載或寫入選定空間。
- Google 登出後返回既有歡迎頁，保留資料、草稿、備份與上次空間。上次帳戶可由核准的本機選擇 Modal 離線重開；重新整理也只恢復已建立且上次選定的空間。其他 Google 帳戶須重新連線驗證；失效身分、損壞資料及跨分頁切換失敗不自動回退未登入資料或其他帳戶。
- namespace 與登出**不是加密或共用瀏覽器強身分防護**；具有同 origin 瀏覽器／開發工具存取權的人仍可能查看本機 bytes。本輪沒有向 Toki 其他服務上傳 Firebase 身分、實作 Drive／Firestore 或啟用正式 V11。

#### 驗證、交付與人工清單

| 驗證 | 結果與界線 |
|---|---|
| R6-1C 定向集合 | **11 檔／138 案 PASS**，`test-results/r6-1c/targeted-final.json`；涵蓋兩帳戶雙向隔離、首次選擇／完整複製／不覆寫、journal 故障、備份／草稿／偏好／Recovery、實際 Host receipt 延遲、排隊舊操作、多分頁 fence、快速切換、登出／離線、驗證失敗、同空間 JSON 管理 adapter、舊 Runtime Gate |
| 最後失敗返回流程補修 | 相關 **3 檔／31 案 PASS**，`auth-final.json`；其餘程式不變。最後移除 TypeScript 判定不可到達的重複畫面判斷，不改行為 |
| TypeScript／build／lint／diff | 最終 `npm run build`（含 `tsc -b`）、`npm run lint`、`git diff --check` 通過。保留既有 500 kB chunk 提醒；未以重構或提高門檻消除。初次 lint 的 const／dependencies 與最後 TS2367 均修正，不壓制規則 |
| 保護與未執行事項 | R1 的 Sidebar、CSS、帳戶測試與起始 bytes 完全相同；schema／validator／key／Runtime Gate／DevAppEntry／原 V8 coordination 與 HEAD 無 diff。未執行完整回歸矩陣、R5 診斷、Computer Use、瀏覽器 UI 自動驗收或真實 Google Popup 操作；mock／SDK 測試不當成真實登入驗收 |

- **Preview**：`http://127.0.0.1:41760/aster-timetable/?runtime=v11-preview&account-preview=1`。沿用既有 Dev Server，HTTP 200、Toki 頁面及新 AccountDataPreview 模組已確認；只做 HTTP 讀取，未操作使用者 browser storage。Dev Server 保持運行。
- **人工清單**：① 先確認原未登入專案／紀錄仍在；② A 首次登入選不複製，確認獨立空白；③ B 首次登入選複製，核對完整來源與草稿，返回 A 確認隔離；④ A／B 各自新增或編輯、重整及重登，確認偏好與紀錄各自保留且不重複複製；⑤ 有未儲存教學內容時測試切換與三選草稿，確認不跨帳戶帶入；⑥ 登出確認回歡迎頁，再由本機選擇 Modal 重開上次帳戶並斷網測試，確認不能離線改開別的空間；⑦ 用各帳戶匯出 JSON，確認他帳戶檔案拒絕、自己的檔案須原預覽／確認流程。新 Modal 與實際登入／跨分頁操作結果待使用者回報，不預記 PASS。
- **本輪實際檔案**：續改 14 檔、增加 8 檔（下列）；另保留 R1 的三個未提交檔 `src/components/Sidebar.tsx`、`src/styles.css`、`src/auth/PreviewAccount.test.tsx` 原 bytes。總工作樹 17 tracked modified＋8 untracked，staged 0；source hash 與保留核對見 `test-results/r6-1c/final-source.json`。本輪只更新此唯一規格，未新增其他產品規格文件。

```text
docs/TOKI_MASTER_SPEC.md
src/FormalV9Composition.tsx
src/V11TeachingPreview.tsx
src/auth/PreviewAccount.tsx
src/auth/firebaseAuthPreview.ts
src/auth/firebaseAuthPreview.test.ts
src/components/TeachingOutlineModalV11.tsx
src/components/TeachingRecordModalV11.tsx
src/data/recoveryV11.ts
src/data/storageV11.ts
src/data/teachingHostV11.ts
src/data/v11PreviewFixture.ts
src/hooks/useAppDataV11.ts
src/hooks/useFormalV11Management.ts
src/auth/AccountDataPreview.tsx (new)
src/auth/AccountDataPreview.test.tsx (new)
src/auth/AccountSpaceExitContext.ts (new)
src/data/accountSpacesV11.ts (new)
src/data/accountSpacesV11.test.ts (new)
src/data/v11StorageScope.ts (new)
src/hooks/useFormalV11Management.account.test.tsx (new)
src/test/accountSpaceFixture.ts (new)
```

**停止**：R6-1C 隔離實作及本輪定向技術檢查完成，新增 UI／UX 與真實操作待人工驗收；R5 技術維持 PARTIAL。未 stage／Commit／Push／Merge／部署，未啟用正式 V11、操作真實資料或開始 Google Drive 同步。

---

### 09.22 R6-1C-R1 教學進度科目分類修正 [定向功能與 TypeScript 通過；人工驗收待使用者執行]

- **基線及保留**：沿用 `C:\Users\user\Developer\aster-timetable-r6-ui`、`dev/toki-r6-ui-development`、HEAD `392ef41cad9dcdbd5961e482b5adf3b21758ed74`。起始 25 個未提交檔案完整保存，另記錄 416 個 repository 檔案 hash；`test-results/r6-1c-r1/initial.json` 與 `before/`。使用者已接受登入功能及帳戶介面；此為使用者接受決策，不宣稱 Codex 本輪執行真實 Google Popup。R6-1B／R6-1C、已接受 UI 及 R5 PARTIAL 均保留。
- **原因與重現**：`TeachingWorkspaceV11` 原本以每個課表 Subject 遍歷全部 Class，再以 `teachingScopeV11()` 檢查學制科目配置；該檢查是可用性／scope 驗證，不代表實際任課，因此產生 Class × Subject 的錯誤配對。既有科目標題分組本身沒有錯。通過現有 validator 的合成案例在修正前將 802、803 與未任課班級一併列入地球科學，見 `before-valid.json`；最初 fixture 重複簡稱造成的 validator 失敗另存 `before.json`，不將其當作產品重現。
- **最小修正**：於既有 `teachingPresentationV11.ts` 新增純 selector `selectTeachingClassPairsV11()`。只從所選 Project／Timetable 的固定課版本（學期起迄、effective dates、星期、A/B 週及節次有效）、單日課、可綁定真實來源的替代取得 Subject ID＋Class ID，驗證同一學校學制與科目配置後去重；未歸屬替代不猜測。按既有 Subject／Class 陣列順序排列，不依名稱或年級推測，也不寫死使用者案例。
- **歷史與功能接線**：既有計畫配置、教學紀錄、進度及時間群組的明確歷史 scope 保留原配對，讓課表調整後仍能查閱原科目；不刪資料、不改原科目、不重新關聯。無計畫／紀錄的實際任課班級同樣可列出與新增教學內容。桌面／手機清單、卡片詳情、計畫 Modal、紀錄、統計與比較沿用同一配對；跨班比較仍以同 Subject ID 篩選。切換科目、課表或學期時清除不適用的比較大綱／單元選取，避免舊科目條件殘留。
- **範圍**：本輪只改 `src/data/teachingPresentationV11.ts`、`src/components/TeachingWorkspaceV11.tsx`、本文件；新增 `src/components/TeachingWorkspaceV11.grouping.test.tsx`。原左右分欄、科目標題、班級卡片、依班級／單元／跨班比較／時間軸、教學紀錄與計畫入口的 markup／樣式不改，未新增控制項。未修改 V11 schema、validator、帳戶 namespace、Firebase Auth、Runtime Gate、資料讀寫或 migration；其餘起始未提交檔案逐檔 hash 保持不變。
- **驗證**：新增 10 案驗不同科目班級分組、同班多科、同科多堂去重、ID／名稱區分、課表／學期切換、無教學資料的任課班、計畫／紀錄／統計對應、同科比較及單元條件重設、課表改科後原歷史不變、單日／替代／A/B 與日期邊界。連同直接相關既有 `teachingUIV11.test.ts`、`teachingDomainV11.test.ts`、`teachingHostV11.test.ts`，**4 檔／41 案 PASS**；機器結果為 `test-results/r6-1c-r1/targeted.json`。`npx tsc -b --pretty false`、`git diff --check` 通過。未重跑完整回歸矩陣、lint、build、R5 診斷、Computer Use 或 UI／UX 自動驗收；測試不代表人工驗收。
- **Preview 及人工確認**：`http://127.0.0.1:41760/aster-timetable/?runtime=v11-preview&account-preview=1`，HTTP 200，亦確認提供新 selector 模組，Dev Server 持續運行。請以既有隔離帳戶資料確認科目下的實授班級、同班多科、切換課表／學期、點選後的計畫／紀錄及同科跨班比較；既有歷史依原科目保留，不自動修正歷史曾選錯的 scope。Codex 沒有讀取或操作使用者實際課表／browser storage。
- **停止**：定向技術檢查完成，分類修正由使用者人工驗收。未 stage／Commit／Push／部署，不開始 Drive 同步、不重啟 R5 診斷。

---

### 09.23 R6-1C-R2 單元與章節預計授課節數雙向連動 [定向功能、TypeScript 與 diff check 通過；人工驗收待使用者執行]

本節保留 R2 當輪結果；其中「班級另行配置才套用新 revision」已由 R3 使用者核定的連動流程取代，節數雙向連動本身不變。

- **基線及保留**：沿用 R6 worktree、`dev/toki-r6-ui-development`、HEAD `392ef41cad9dcdbd5961e482b5adf3b21758ed74`。起始 28 個未提交檔案及 417 個 repository 檔案 hash 保存於 `test-results/r6-1c-r2/initial.json` 與 `before/`；R6-1B／R6-1C、R1 科目分類及使用者已接受的登入 UI／UX 保留。R5 維持 PARTIAL。結束核對僅 4 個既有檔案與 3 個新增檔案屬本輪差異，其餘初始檔案 hash 不變；R1 selector 原碼、branch、HEAD 與空白暫存區均核對保留，證據 `test-results/r6-1c-r2/preservation.json`。
- **原問題及最小修正**：既有課程計畫編輯器只更新所編輯節點的 `plannedLessons`，沒有上層分配或下層加總。新增 `outlineLessonPlanningV11.ts` 純函式，透過既有 `TeachingOutlineModalV11` 建立完整候選樹，仍使用單一 V11 Host 發布不可變 revision。canonical `OutlineChapterV11` 為 UI「單元」，`OutlineUnitV11` 為 UI「章節」，不改 ID、欄位或 schema。
- **單元 → 章節**：單元數字可完整輸入，失焦或 Enter 時處理，避免逐字開啟確認。整數按一節平均分配；7／3 先各 2 節，使用既有 Modal 選恰好一個穩定章節 ID 增加 1 節，未分完不能確認。可整除且無手動配置時直接套用；只要已有手動設定（包括零）便先確認覆蓋，與餘數選擇合用同一 Modal。不自動選餘數接收者。小於章節數可配置零；未有章節時只保留總數。此次編輯中以總數產生的配置，在繼續新增章節時依最新章節數重新分配；一旦直接編輯章節節數或刪除章節，改以下層加總為準。重新開啟既有非空配置一律視為需保護的設定，不推測原來由誰分配。
- **章節 → 單元**：直接修改章節節數即回算所屬單元；新增未設定章節不補造其節數，依現存已設定值加總（尚未有章節且已先輸入總數的延後分配，以及此次總數分配後繼續建章節，依上項）。刪除章節依剩餘內容重新計算，刪除最後一個有設定值的章節得到零；其餘章節全缺省時總數也缺省。逐筆／批次新增與待整理章節歸組共用相同語意。拖曳／上下排序只改 order，名稱與備註編輯不觸發節數修復，舊不一致資料不因載入或排序被改寫。
- **精度及缺省**：沿用 `number | undefined`；有限非負小數仍合法。用暫存十進位 BigInt 計算總和與餘數，再驗證可無損存回既有 number 欄位；例如 0.1＋0.2＝0.3，7.1／3 先各 2.3，教師選兩章節各加 0.1。BigInt 不寫入 document／草稿。不自行截斷或四捨五入；超出既有 number 可表示精度的組合拒絕並保留原配置。全部未設定維持缺省，明確零維持零；清除已設定的單元總數需確認後一併清除所屬章節值。原有合計數字採精確加總，教學進度的重複節數文字／版面不簡化。
- **取消與持久化**：候選章節新增、總數與餘數選擇在確認前皆不套用；取消（含 Escape／關閉 Modal）保留原節數、原章節及未加入的批次文字。不允許未完成分配寫入規劃草稿、預覽儲存或切換計畫；確認時再次核對來源單元內容與選取 ID。完整樹透過既有 Host／Web Lock／revision／備份／readback／receipt 一次提交，沒有第二套持久化。備份失敗保留 canonical、編輯內容及原規劃草稿；只有既有 receipt 流程成功才整理草稿。重新開啟／草稿恢復可保留已完成配置。
- **資料與 UI 邊界**：保留舊 revision、共享計畫及各班 assignment；既有設計仍需班級配置確認才套用新 revision。教學紀錄、實際分鐘、時間快照、進度狀態、歷史及統計不改。只新增必要餘數／覆蓋 Modal；既有課程計畫左右分欄、單元／章節編輯流程、Sidebar、帳戶入口、Auth、namespace、Runtime Gate 均不改。不操作正式資料或瀏覽器儲存。
- **修改範圍**：修改 `TeachingOutlineModalV11.tsx`、`outlinePlanningV11.ts`、`teachingPresentationV11.ts`（僅加總數字，R1 selector 原碼保留）及本文件；新增純函式 `outlineLessonPlanningV11.ts`、其定向測試及 `TeachingOutlineModalV11.lessons.test.tsx`。V11 type、validator、migration、Host、storage key 不變。
- **定向驗證**：新增 **23 案**，涵蓋整除、餘數完整選取、ID／重複／外來選取拒絕、總數小於章節數、無章節延後、手動覆蓋／取消、放棄變更後重新保護手動值、批次新增取消、章節修改／新增／刪除／排序、缺省／零、小數與指數精度、舊不一致資料、草稿重開、實際 Host 持久化／重開、stale 拒絕、備份失敗及共享配置／歷史／統計保留。連同既有 V11 UI、Host 與 R1 分組測試，**5 檔／49 案 PASS**，機器結果 `test-results/r6-1c-r2/targeted.json`。`npx tsc -b --pretty false`、`git diff --check` PASS。首次整合 fixture 的標準節長與設定不符，依既有檢查被拒後修正 fixture；首次 TypeScript 僅指出新增測試 API 參數錯誤，已修正，未放寬產品驗證。未重跑完整回歸矩陣、build、lint、Computer Use 或 R5 診斷；自動測試不代表 UI／UX 人工驗收。
- **隔離 Preview 與人工驗收**：`http://127.0.0.1:41760/aster-timetable/?runtime=v11-preview&account-preview=1`，HTTP 200，並確認伺服器提供 R2 編輯器模組；Dev Server 保留運行。請以合成／隔離資料確認「6 節／3 章直接分配、7 節／3 章餘數指定、1 節／3 章、先輸入總數再建章節、覆蓋與取消、直接改章節小數、刪除／排序、保存與重整、原班級／紀錄及實際統計保留」。UI／UX 與真實操作完全由使用者驗收，重複節數文字簡化仍待另行確認。
- **停止邊界**：保留 Dev Server；不 stage／Commit／Push／部署、不啟用正式 V11、不開始 Google Drive 同步。僅執行本輪必要定向測試、TypeScript 與 diff check。

---

### 09.24 R6-1C-R3 課程計畫連動與單元 Accordion [定向技術檢查通過；人工驗收待使用者執行]

- **基線及授權**：沿用 `C:\Users\user\Developer\aster-timetable-r6-ui`、`dev/toki-r6-ui-development`、HEAD `392ef41cad9dcdbd5961e482b5adf3b21758ed74`；起始 32 個未提交檔案與 420 來源 hash 保存於 ignored `test-results/r6-1c-r3/initial.json`、`before/`。完整讀取本 Master，保留登入／Sidebar UI、R1 分組、R2 節數及 R5 PARTIAL。使用者另外明確選擇「授權此最小版本快照修訂，補足定向安全測試」，授權範圍為下列同計畫同期間重疊規則，不是任意放寬外鍵或歷史保護。
- **已證實原因**：原 `TeachingOutlineModalV11.save()` 只呼叫 `host.createOutline()`，沒有建立 assignment；工作區與紀錄編輯器皆讀 assignment，因此已保存的計畫仍顯示未建立。原發布只更新 outline 的 `currentRevisionId`，assignment 仍固定舊 revision；單純 refresh 不會更新各班規劃。`useAppDataV11.run()` 已會等待 receipt 並讀回新狀態，本輪未修改 Hook，也未將此問題誤判為 receipt 已提早成功。新測試明確保留純建立但未配置的對照。
- **原子建立及選取**：新增既有 Host 命令 `createAssignedOutline()`，在同一備份／Lock／CAS／readback／receipt 中建立計畫、內容與目前班級／科目的關聯。確認文字列出班級及生效日期；從未配置的班級由學期起日生效，有既有配置／歷史的班級由目前所選學期內的日期起替換，保留原計畫及配置歷史，其他班級不改。選擇既有計畫仍用原班級配置流程，穩定 outline ID 決定目標；同名不合併、不複製整份計畫。未關聯的舊計畫原樣保留，供明確選取套用。
- **核准的快照契約**：V11 `schemaVersion`、所有型別／欄位及 key 不變，僅修訂 assignment 重疊驗證：完整 Project／Timetable／TeachingUnit／Class／Subject scope、outline ID、effectiveStart 及 effectiveEnd 全相同，且 revision 各不相同時，允許不可變內容快照共存。重複同 revision、不同計畫或不同期間的重疊仍拒絕；原 safe update 對 assignment 固定欄位與舊 revision 的不可改寫、不可刪除規則原碼保留。排序採持久化 revision 陣列順序，不以名稱、UID 大小或可能相同的時鐘排序。新格式只有新版 reader 支援；實際舊 R4 reader／Host／writer 必須 fail closed，不回退、降版或改舊資料。
- **共用計畫發布**：`saveLinkedOutline()` 經 Domain 一次發布新內容，對各已關聯有效／後續期間各追加一筆 assignment 快照；不改舊 row，不把未配置同科班級加入。跨同日多次改版仍保留歷史，不指數複製快照；已更換到另一計畫且結束的期間不跟著更新。查閱尚未開始或已結束學期時，以該班學期內日期解析有效關聯與發布影響範圍，避免用今日日期誤判；不改任何實際授課日期。另行更換不同計畫時，原有同計畫版本快照一起結束舊期間，新期間仍不重疊。
- **各班進度及紀錄**：工作區、同科跨班比較及新增紀錄選項使用同期間最新 assignment。既有狀態不複製；目前快照明確設定優先，缺省才查同一班級／計畫／期間的前版狀態，歷史版本後續修改不能蓋過目前設定。實際分鐘及精確分數從原統計按同期間與穩定 node ID 做只讀合計；不改原 statistics 演算法、紀錄 unitRefs、時間快照、分鐘分配或任何歷史。刪除計畫節點後，其原紀錄仍可查閱，不挪給新節點。編輯舊紀錄仍保留原版本參照；新增紀錄只提供最新有效內容，可引用改版後新章節。
- **Accordion**：新增 `TeachingUnitAccordionV11`，每單元獨立邊框／圓角與既有 token；整個標題為具 `aria-expanded`／`aria-controls` 的按鈕，標題直接顯示單元預計／實際。章節縮排在框內，收合移除章節控制項，只留摘要；可多單元同時展開。初次展開進行中單元，否則第一個；以完整 scope＋chapter ID 隔離當次 UI 狀態。收合不寫 canonical、草稿、偏好或章節狀態。此標題摘要依 R3 新要求取代原工作區重複合計段落，R2 節數分配 Modal 與計畫編輯流程不變。
- **草稿與失敗**：預覽與規劃草稿沒有正式關聯權限。成功以同一 Host receipt 及 Hook readback 更新畫面；延後 receipt 交付時不能先顯示已連動。來源過期、備份失敗、無效 scope 或不同計畫同日衝突時，整筆拒絕，不能只留下新計畫或部分班級版本；保留原 canonical、輸入及草稿。舊規劃草稿在計畫已保存改版後屬 stale，不能直接覆蓋新版。未增加第二 Host、持久化或帳戶資料通道。
- **保留限制**：不同計畫仍不能在同一配置起日重疊；若當天已建立配置，又嘗試當天替換為另一計畫，原安全規則會拒絕整筆操作，保留原資料與編輯內容。本輪授權只放行同計畫改版快照，不放寬此規則。Google 真實登入／人工操作不由 mock 或帳戶 Port 重開測試冒充 PASS，仍由使用者驗收。
- **修改範圍**：修改本文件、`TeachingOutlineModalV11.tsx`、`TeachingRecordModalV11.tsx`、`TeachingWorkspaceV11.tsx`、`teachingDomainV11.ts`、`teachingHostV11.ts`、`teachingPresentationV11.ts`、`validators/v11.ts`、`styles.css`；R2 節數測試只把「assignment 全陣列不變」更新為「全部舊 row 不變，另有各班新版本快照」，其餘歷史／時間斷言保留。新增 `outlineAssignmentsV11.ts`、`TeachingUnitAccordionV11.tsx`、`outlineLinkingV11.test.ts`、`TeachingWorkspaceV11.plans.test.tsx`。Auth、帳戶 namespace、storage／Recovery、Runtime Gate、V11 型別、R1 selector 及 R2 分配純函式不改。
- **定向驗證**：新增 **28 案**（資料／Host 20、真實 Hook／工作區 8），連同直接相關 validator、Domain、Host、V11 UI、R1 分組與 R2 節數，共 **9 檔／94 案 PASS**，結果 `test-results/r6-1c-r3/targeted.json`。覆蓋原未連結原因、預覽不寫入、單次 receipt 原子建立／關聯、延遲 receipt 不早報成功、新建替代計畫只改目前班級、既有同名計畫按 ID 套用、新章節選取及真正記錄、多班共用及進度／實際隔離、同日多次改版、不同計畫／期間／重複版本重疊拒絕、舊 snapshot 及時間完整性、刪節歷史、同科比較、同期間歷史狀態不覆蓋目前設定、有限期間／未開學／已結束學期、JSON 讀回、stale／備份失敗、舊版真正 reader／Host／writer 拒絕且 bytes 不變、stale 草稿、重新整理／帳戶 Port 重開、Accordion 首次展開／多開／收合無任何資料寫入。舊 Google Auth 真實重登不冒充本輪已驗證。
- **工具結果及保留**：`npm run build`（含 `tsc -b`）、`npm run lint`、`git diff --check` 均 PASS。保留既有 500 kB chunk 警告，未提高門檻或為消除警告而重構。初始整合曾有 JSX 關閉標籤、測試對課表節長／查詢範圍的錯誤預期及一處 prefer-const，皆已修正，未調整 timeout／retry／skip。來源保留核對見 `test-results/r6-1c-r3/preservation.json`：本輪 10 個既有檔案續改、4 個新增，其餘初始 hash 不變；R1 selector、原 canonical statistics 演算法、完整 safe-update guard 及原 CSS 皆保持。branch／HEAD 不變，staged 0。所有測試只用合成資料及記憶體 Port；未執行完整回歸矩陣、R5 診斷、Computer Use 或人工 UI／UX 驗收。
- **Preview 及停止**：隔離網址 HTTP 200，另確認 server 提供新 Accordion 模組；Dev Server 持續運行。沒有讀寫使用者 browser storage、操作 Google Popup、stage／Commit／Push／部署、Drive 同步或啟用正式 V11。R5 PARTIAL 與使用者人工驗收責任不變。
- **人工 Preview 清單**：`http://127.0.0.1:41760/aster-timetable/?runtime=v11-preview&account-preview=1`。① 在未關聯班級新建並確認儲存，關閉 Modal 後直接看見單元／章節；② 明確套用既有計畫，檢查同名計畫及多班共享；③ 修改共享內容，核對已關聯班級同步更新、未關聯班級不變、各班狀態與實際節數各自保留；④ 新紀錄選取改版後章節；⑤ 多單元展開／收合、狀態操作、切班、重整及重登；⑥ stale 草稿不可覆蓋新版。UI／UX 與 Google 真實工作階段仍待使用者確認。

---

### 09.25 R6-1C-R4 課程計畫、共用按鈕及日本傳統色方案 D [歷史技術結果保留；使用者人工驗收 PARTIAL]

- **基線與保護**：在 `C:\Users\user\Developer\aster-timetable-r6-ui`、`dev/toki-r6-ui-development`，HEAD `392ef41cad9dcdbd5961e482b5adf3b21758ed74` 延續。完整讀取本 Master；起始 38 個未提交路徑及 424 個來源檔的 SHA-256 與完整 bytes 保存於 ignored `test-results/r6-1c-r4/initial.json`、`before/`。保留既有 R6-1B／R6-1C、R1–R3，未操作真實使用者儲存資料。登入與帳戶 UI 已由使用者接受；真實 Google 登入不由本輪測試冒充 PASS。R5 維持 PARTIAL。
- **計畫操作**：移除普通儲存的預覽 Modal、保留規劃草稿按鈕及底部關閉。只保留右上角叉叉與右下角單一儲存。`save` 經原驗證直接呼叫 `createAssignedOutline`／`saveLinkedOutline`；原 Host 的備份、Lock、revision、readback、receipt 與工作區讀回全保留。延後 receipt 時不關閉、不顯示成功且阻擋重複寫入／關閉；成功才由 `onSaved` 更新工作區提示並關閉，新建計畫的目前班級關聯立即可見。失敗保留輸入；未儲存離開只提供繼續／放棄。沒有變更時提示沒有未儲存變更，不假裝產生新 receipt。明確的班級配置與複製計畫仍有原確認，不刪除重分配 Modal。
- **既有草稿**：課程計畫不再呼叫草稿保存或 receipt 後清除；舊草稿仍提供原來恢復／明確捨棄，放棄本次編輯或正式儲存皆不無聲刪除舊 bytes。保存後舊草稿可能變成 stale，原 revision／digest 驗證仍拒絕直接覆蓋新版。新增未歸組章節只能留本次記憶體，儲存前要求全部歸入單元，避免部分正式寫入或成功關閉時遺失未配置內容。教學紀錄草稿及其三選保護完全不改。
- **Sidebar 階層**：計畫下的每個單元增加完整邊框、圓角、獨立箭頭及 `aria-expanded`／`aria-controls`；章節縮排在框內。箭頭只更新 React 的 `Set<unitId>`，不導覽、不保存或重設輸入；名稱仍進入原單元／章節編輯器。可同時開多個單元，選取、排序、拖曳與返回保留；右側編輯器及 R3 教學進度 Accordion 不重新設計。
- **按鈕共用規範**：集中於原 `styles.css`，`.primary-button` 深色 accent＋白字及 hover／focus；次要操作淺底／可見邊框／深字，危險操作原 warning token＋邊框；停用狀態深灰字、淺灰底、可見外框且不只降低 opacity。保留各頁位置及尺寸。補上學校／班級／固定課／單次操作與重試儲存缺少的變體；新增班級仍為次要。已接受的歡迎／登入主按鈕排除於新增共用覆寫之外；未改帳戶入口與 Popover。
- **最終配色決策**：採用使用者核准方案 D，取代本輪原先的深色課表／淺色行事曆整卡背景。總覽、週／單日、各校與舊單校／時間課表使用中性卡片和中性外框；有學校關聯的卡片左側為原始學校色碼、不透明且不降彩度。科目名稱使用共用 `SubjectColorBadge`，只在小標籤呈現同色系深字／淺底，沒有新增頂部科目色條；保留班級、時間、學校、地點、取消／衝突狀態、拖曳與點擊。舊單校卡片沒有 school ID，不臆造識別色。保留原卡片 `--subject-color` 介面，但不再用它填整卡背景。
- **穩定識別與自訂保護**：`traditionalColors.ts` 按現有 34 個 `catalogKey` 決定新目錄預設，不用顯示名稱推測、不建立新 ID。`subjectColors.ts` 為純顯示轉換，主色保持原值，依原色產生同色系淺底與深字，文字對比至少 4.5:1；指定九科淺色值沿用使用者表格。自訂色使用同一規則。既有 Subject 只保存 `id/name/shortName/color` 等欄位，沒有目錄來源或自訂標記，因此無法可靠區分舊預設與自訂色，本輪全部原樣保留，不背景寫入、不按名稱／舊 HEX 猜所有權。若教師要更新既有科目，從原有顏色欄位手動選擇並儲存；native color input 增加共用色票候選，仍可任意自訂。沒有 schema、namespace、ID 或 migration 變更。
- **學校色票**：既有學校識別色完全不改；原 native color input 提供五款候選：瑠璃 `#005CAF`、韓紅花 `#D0104C`、常磐 `#1B813E`、山吹 `#FFB11B`、桔梗 `#6A4C9C`。新建學校初始值為瑠璃；編輯已有學校始終使用原色。學校色與科目標籤 token 分開，不互相覆蓋。native 候選面板的呈現仍需在使用者實際瀏覽器人工確認。

**完整科目色表**（原色經 [NIPPON COLORS](https://nipponcolors.com/) 公開 `php/io.php?color=...` 色票資料核對；深字／淺底由實際共用 helper 匯出，不代表已完成視覺驗收）：

| Catalog key | 科目 | 傳統色 | 主色 | 標籤文字 | 標籤背景 |
|---|---|---|---|---|---|
| `core.chinese-language` | 國語文 | 紅 | `#CB1B45` | `#981434` | `#F4D5DD` |
| `core.english-language` | 英語文 | 纁 | `#ED784A` | `#9A4E30` | `#FADCCE` |
| `core.mathematics` | 數學 | 桔梗 | `#6A4C9C` | `#503975` | `#DED5EF` |
| `core.second-foreign-language` | 第二外國語文 | 杜若 | `#622954` | `#4A1F3F` | `#E8D2E3` |
| `core.biology` | 生物 | 常磐 | `#1B813E` | `#14612F` | `#D0E8D6` |
| `core.physical-science` | 理化 | 浅葱 | `#33A6B8` | `#216C78` | `#D0EBEF` |
| `core.physics` | 物理 | 藍 | `#0D5661` | `#0A4149` | `#D3E1E3` |
| `core.chemistry` | 化學 | 藤 | `#8B81C3` | `#686192` | `#EAE8F4` |
| `core.earth-science` | 地球科學 | 瑠璃 | `#005CAF` | `#004583` | `#CDE3F7` |
| `core.science-inquiry` | 自然科學探究與實作 | 青竹 | `#00896C` | `#006751` | `#D1EAE5` |
| `core.history` | 歷史 | 山吹 | `#FFB11B` | `#8C610F` | `#FFE8B6` |
| `core.geography` | 地理 | 萌黄 | `#7BA23F` | `#506929` | `#DEEACB` |
| `core.civics` | 公民與社會 | 紺青 | `#113285` | `#0D2664` | `#D4DAE9` |
| `core.health-education` | 健康教育 | 若竹 | `#5DAC81` | `#3C7054` | `#E2F0E8` |
| `core.health-and-nursing` | 健康與護理 | 韓紅花 | `#D0104C` | `#9C0C39` | `#F7D4DF` |
| `core.physical-education` | 體育 | 桃 | `#F596AA` | `#935A66` | `#FDECF0` |
| `core.music` | 音樂 | 蘇芳 | `#8E354A` | `#6B2838` | `#EBDBDE` |
| `core.visual-arts` | 視覺藝術 | 牡丹 | `#C1328E` | `#91266B` | `#F4DAEB` |
| `core.performing-arts` | 表演藝術 | 菫 | `#66327C` | `#4D265D` | `#E3DAE7` |
| `core.fine-arts` | 美術 | 琥珀 | `#CA7A2C` | `#8D551F` | `#F5E7D9` |
| `core.arts-life` | 藝術生活 | 紅藤 | `#B481BB` | `#7E5A83` | `#F2E8F3` |
| `core.information-technology` | 資訊科技 | 新橋 | `#0089A7` | `#00677D` | `#D1EAEF` |
| `core.living-technology` | 生活科技 | 鶯 | `#6C6A2D` | `#515022` | `#E5E4D9` |
| `core.home-economics` | 家政 | 萱草 | `#FC9F4D` | `#975F2E` | `#FEEEDF` |
| `core.scouting` | 童軍 | 松葉 | `#42602D` | `#324822` | `#DDE2D9` |
| `core.guidance` | 輔導 | 鳩羽鼠 | `#72636E` | `#564A53` | `#E6E3E5` |
| `core.life-education` | 生命教育 | 洗朱 | `#FB966E` | `#975A42` | `#FEECE5` |
| `core.career-planning` | 生涯規劃 | 鉄御納戸 | `#255359` | `#1C3E43` | `#D8E0E1` |
| `core.national-defense` | 全民國防教育 | 海松 | `#5B622E` | `#444A23` | `#E1E3D9` |
| `optional.class-meeting` | 班會 | 銀鼠 | `#91989F` | `#666A6F` | `#EBECEE` |
| `optional.club` | 社團 | 青磁 | `#69B0AC` | `#447270` | `#E4F1F0` |
| `optional.self-study` | 自習 | 利休鼠 | `#707C74` | `#545D57` | `#E5E7E6` |
| `optional.flexible-learning` | 彈性學習 | 空 | `#58B2DC` | `#356B84` | `#E1F1F9` |
| `optional.school-developed` | 校訂課程 | 江戸紫 | `#77428D` | `#59326A` | `#E7DDEA` |

- **修改檔案**：本 Master；`TeachingOutlineModalV11.tsx`、`TeachingWorkspaceV11.tsx`、`styles.css`；`traditionalColors.ts`、`defaultSubjects.ts`、`subjectColors.ts`、`SubjectColorBadge.tsx`、`TraditionalColorInput.tsx`；`MultiSchoolSchedule.tsx`、`OverviewCalendar.tsx`、`ScheduleGrid.tsx`、`TimeCalendar.tsx`；`AcademicClassManagerV9.tsx`、`AcademicSettingsEditors.tsx`、`AcademicSettingsV4.tsx`、`AcademicSettingsV8.tsx`、`FormalAcademicSettingsV9.tsx`、`TeachingUnitSubjectManagerV8.tsx`、`CourseResourceManager.tsx`；`ClassManagerV8.tsx`、`OneTimeLessonManagerV8.tsx`、`RecurringLessonManagerV8.tsx`；更新 R2／R3 的 `TeachingOutlineModalV11.lessons.test.tsx`、`TeachingWorkspaceV11.plans.test.tsx` 以符合新核准操作（舊草稿改為歷史 fixture，不刪除其保護斷言），新增 `TeachingOutlineModalV11.r4.test.tsx`、`TraditionalColors.r4.test.tsx`。其餘文件不更新；Auth、帳戶隔離、Host／validator／schema／Gate 與歷史統計未改。
- **技術結果**：最終 **10 檔／96 案 PASS**，結果 `test-results/r6-1c-r4/final-targeted.json`；新增 R4 10 案，其餘保留 R1 分組、R2 分配、R3 共用關聯／歷史／帳戶 Port 恢復，以及目錄／卡片既有功能。涵蓋直接儲存與延後 receipt、重複點擊、成功提示與即時更新、備份失敗保留輸入／原資料、舊草稿恢復／stale／不自動刪除、未歸組拒絕部分保存、三層選取與多開／收合無寫入、同科目跨頁 token 一致、34 個穩定目錄預設、250 組預設／自訂色（34＋216 RGB grid）標籤對比至少 4.5:1、校色原值與五色候選、自訂色不自動提交、主／危險／停用按鈕契約。`npm run build`（含 `tsc -b`）、`npm run lint`、`git diff --check` PASS；保留既有 500 kB chunk 警告，未為此重構。初次測試曾有日期 fixture、受控檢視 API、測試型別／CSS 註解解析問題，以及原卡片 CSS property 相容性失敗，已修正並完整重跑上述定向集合；未調 timeout、skip 或回歸矩陣。來源核對 `preservation.json`：21 個既有來源檔（含本文件）續改、6 個新增，其餘 403 個起始檔案 bytes 不變；17 個明確保護檔案全部相同，沒有遺失檔案，branch／HEAD 不變、staged 0。
- **Preview 與人工清單**：`http://127.0.0.1:41760/aster-timetable/?runtime=v11-preview&account-preview=1`，HTTP 200，另確認新計畫／Badge 模組可提供；Dev Server 保持運行。① 新建／編輯直接儲存後關閉並即時更新；② 未儲存叉叉選擇繼續／放棄、舊草稿保留與錯誤時輸入保護；③ 左側三層階層、箭頭不切編輯、單元多開、排序與返回，工作區 Accordion 保留；④ 總覽／單日／週／各校的中性卡片、原色校條及同色科目標籤，核對黃色／橘色／淺綠文字；⑤ 五款學校候選與自訂校色、34 科色票及既有自訂色；⑥ 深色儲存、次要／危險及停用狀態。未使用 Computer Use、操作真實 Google 登入或代替 UI／UX 人工驗收；沒有 Commit／Push／部署、正式 V11 啟用或 Drive 同步。

---

### 09.26 R6-1C-R5 既有配色、跨班比較與樹狀下拉 [PARTIAL；其餘定向技術檢查通過，人工驗收待使用者]

> 後續狀態：使用者將本輪人工驗收判為 **PARTIAL**。以下保留當時證據；直接依系統深色偏好設定元件背景的決策由第 09.27 節取代。

- **授權／Preflight**：本輪直接集中修正，未另拆診斷輪次。`C:\Users\user\Developer\aster-timetable-r6-ui`、`dev/toki-r6-ui-development`、HEAD `392ef41cad9dcdbd5961e482b5adf3b21758ed74`；起始 **37 tracked modified＋22 untracked＝59 路徑、staged 0**。完整讀取本 Master，430 個 tracked／未忽略來源 bytes 與 SHA-256 保存於 ignored `test-results/r6-1c-r5/initial.json`、`before/`；沒有覆寫、還原、清除既有工作。R4 人工驗收 PARTIAL 與原 96 案技術結果分開記錄；歷史 R5 PARTIAL 不重啟。
- **A：已證實的配色來源**：舊 HEAD 目錄的地球科學為 `#70877C`、地理為 `#75856A`，見 `color-source-audit.json` 的 Git 原始行。R4 僅改新目錄的 `catalogKey → color` 及新建學校表單初值，沒有改既有 account document。`formalSubjectManagementV9.ts:359–364` 安裝時只複製 name／shortName／color，未保存 catalogKey；`teacherSubjectsV9.ts:154` 只存 normalized draft，`:164` 編輯仍保留原物件。`Subject` 型別在 `types/index.ts:7` 有可選 `origin:demo/user`，但沒有顏色來源／最後手動設定標記；V8／V9 只加 Project／Timetable owner（`types/v4.ts:217–218`、`types/v9.ts:8`）。V5／V8 的目錄與自訂建立共用 Subject constructor；V9 修改顏色還可保留 `origin:demo`，因此 origin 也不是可靠的逐色證據。School 僅存 id／projectId／name／color（`types/v4.ts:31–36`、`academicSettingsV8.ts:62–68`），歷代學校初值亦有 `#A5A051` 等，不能把任何舊 HEX 視為使用者必定沒選過。
- **A：渲染／歷史／帳戶判讀**：同一 `PreviewWorkspace` 讀目前 lease 的 V11 snapshot，`useFormalV11Management` 依 snapshot memo 投影；`scheduleV9.ts:102–103` 直接讀 School／Subject 當前 color，`scheduleDisplay.ts:69–72` 原樣傳遞給共用卡片。方案 D 的標籤只是由收到的主色衍生深字／淺底，學校色條直接使用原值；沒有以新 catalog 覆蓋的 resolver，也不是 CSS fallback、歷史授課時間快照或登入專用另一套 renderer。合成舊帳戶經 copy／lease reopen／resolver／行事曆及各校課表，確實保留灰綠主色及舊校色，重現回報現象；沒有讀取使用者實際 browser storage，也不宣稱已知道使用者實際 raw 的全部色碼。
- **A：安全處理與限制 [PARTIAL]**：未發現可可靠區分舊預設／自訂色的現有資料欄位或目錄關聯。不按名稱、相同 HEX、看似 seed 的 ID 或 origin 推測；不改歷史、批次寫入、加重設 UI 或要求逐一手動重設。原 §09.25 的手動編輯只是可選既有能力，**不是本輪完成條件**。安全後續需取得可信來源或使用者明確核准的「帳戶 scope＋Subject／School 穩定 ID → 色票」對照，再以共用顯示解析套用；有來源不確定者保留自訂原值。若未來選擇真正保存新色，須另有明確範圍、原 Host／備份／確認，不能從本輪自動延伸。本輪沒有新增／持久化這類對照。
- **A：已完成的可獨立修正**：`v9LocalPreviewFixture.ts` 新建合成 fixture 原來也寫死舊科目／學校色，現於建立時依明確 catalog key 選國語文紅、數學桔梗及五校色中的瑠璃／韓紅花；不按資料名稱推定。`initializeV11PreviewFixture` 的 `store.length !== 0` 保護原碼不變，既有未登入及帳戶空間不重新初始化。共用 `subjectColorTokens`／`SubjectColorBadge` 增加同色系深底／可讀字，依系統 `prefers-color-scheme` 套用，沒有新增全站 theme 控制或重設其他頁面。課程卡片仍中性、學校左條仍原色，沒有頂部色條或大面積高彩背景；250 組預設／自訂 RGB 色的深淺標籤對比皆至少 4.5:1。來源不明舊主色仍保留，不能把這些完成項目說成舊帳戶已自動換新色。
- **B／C：比較排版**：移除分頁下方重複可見 h2，原四分頁與 `aria-pressed` 不變，內容以命名 region 保留無障礙語意。查閱方向／科目／可比較的大綱／單元或章節統一四欄，上標籤、下 40px 內容，間距與表格分區共用 token；小於 1050px 兩欄、580px 單欄，長名稱於控制項截斷或樹內換行，不產生篩選區橫溢。科目為既有雙色標籤、唯讀，沒有增加科目切換；原本只適用依單元方向的大綱／節點控制在依班級方向停用，原班級勾選與比較行為保留。
- **D：殘留的實際原因／修正**：原工作區 `chapterChoices` 把 chosen outline 的**所有** `outlineRevisions` 合併，雖按穩定 ID 去重，仍會將早已從現行版本移除的不同 ID「第五章」與舊子章節帶回選單；與 Host 刪除失敗／receipt 未刷新不同。`before-comparison.json` 保存真實 Host 合成重現的失敗。本輪新增純 selectors `comparisonOutlinesV11`／`comparisonChaptersV11`，只取比較班級、Project／Timetable／Subject scope、各班學期邊界內日期的有效 assignment／最新同期間快照。可選 outline 必須有有效配置；內容只取這些有效 assignment 實際引用的 revision，未配置計畫及歷史仍留原管理／時間軸，不自動產生現行選項。若另一班在該日期**仍合法引用舊版本**，其舊節點保留，不能當作殘留刪除。名稱及 order 由實際引用中較新的 canonical revision 優先，表格與選單共用此順序；不同 ID 同名項目全部保留，不按 displayName 合併。
- **D：同步／歷史保護**：選項每次由新 Host snapshot 重新投影，沒有跨版本 memo cache。選取鍵為 `[outlineId, chapter|unit, entityId]` 的 JSON identity，避免大綱及上下層 ID 混淆；失效鍵在同次渲染視為全部、並清除暫態選取，不等待重整且不日後復活。計畫刪除／改名／新增後立即更新；切換科目／大綱仍驗證 scope。未改刪除 mutation、Host、assignment／revision 快照、教學紀錄、授課分鐘、歷史 statistics 或 timeline 的歷史查閱來源；沒有 schema／migration。
- **E：樹狀下拉**：新增只供跨班比較使用的 `ComparisonNodePickerV11`，重用 `.timetable-switcher-popover` 方框樣式並 Portal 至 body，依 trigger／visual viewport 定位，保留四周外框及內部捲動。初開各單元收合、已選章節重開展開父層，可多開；同一單元只一列，名稱選整單元、箭頭只收闔且不選取／關閉，章節縮排、選有效項目後關閉。保留全部、空單元、原順序；沒有「單元：」重複列、搜尋、勾選或全展開。`aria-haspopup=tree`、tree／group／treeitem 與選取／展開語意；支援方向鍵、Home／End、Enter／Space、Escape 回入口、Tab 往下一控制、pointer／touch、外部點擊／焦點離開。長名稱及窄視窗框完整呈現，深淺色使用相同 token 邏輯。已驗收課程計畫 Sidebar 完整原 bytes 保留。
- **修改檔案**：續改本 Master、`src/components/TeachingWorkspaceV11.tsx`、`TeachingWorkspaceV11.grouping.test.tsx`、`SubjectColorBadge.tsx`、`src/data/teachingPresentationV11.ts`、`v9LocalPreviewFixture.ts`、`src/lib/subjectColors.ts`、`src/styles.css`；新增 `src/components/ComparisonNodePickerV11.tsx`、`ComparisonNodePickerV11.test.tsx`、`TeachingWorkspaceV11.comparison.test.tsx`、`AccountColors.r5.test.tsx`、`src/data/comparisonSelectionV11.test.ts`、`src/test/comparisonFixtureV11.ts`、`tests/browser/r6-1c-r5-comparison.spec.ts`。無依賴變更。
- **定向驗證**：9 檔 **75／75 PASS**，`final-targeted.json`；因新建 fixture 來源改動，補驗既有 V9 Preview **1 檔 2／2 PASS**，`fixture-regression.json`，合計 10 檔 77 案，未跑完整歷史矩陣。本輪新增 19 案，涵蓋合成舊／新帳戶 copy／reopen／來源保留、舊 HEX／名稱／origin 不可冒充顏色來源、自訂與深淺對比；有效 assignment、刪父／子、改名／新增、同名不同 ID、合法舊引用、即時 Host receipt、失效選取、歷史非空分鐘與統計完整、重載及樹狀鍵盤／焦點。集中 Playwright **3／3 PASS**、0 skipped／flaky／unexpected，`test-results/playwright/r6-1c-r5-final/results.json`，使用獨立 browser context／測試 server、合成 fixture，驗標籤及內容同列、四欄／40px、長名稱／390px 邊界、深色實際 CSS 對比、箭頭／Tab／外部關閉，以及真正計畫 Modal 刪除／儲存後立即更新與重載；不是人工視覺驗收。TypeScript（`tsc -b`）／build、lint、diff check PASS；保留既有 500 kB chunk 警告，未提高 timeout／retry／skip。初次重現為預期失敗；新增測試曾缺 V9 read scope 的 `teachingUnitId:null`、使用不支援的 Testing Library exact 參數及誤判已展開父層的下一步焦點，已修正測試而未放寬有效斷言。
- **保留／交付**：本輪最終為 **PARTIAL**，原因是 A 的既有資料無可信配色來源，不能安全自動換色；B–E 定向技術通過，仍待使用者人工驗收。保留範圍與 branch／HEAD／index 核對見 `preservation.json`；Auth、帳戶資料隔離、V11 schema、正式 Runtime Gate、計畫 Sidebar、Host、validator、原歷史統計均保持。未 Commit／Push／部署、清除使用者資料或開始 Drive 同步；歷史 R5 PARTIAL 獨立保留，不重新診斷。
- **Preview／人工清單**：`http://127.0.0.1:41760/aster-timetable/?runtime=v11-preview&account-preview=1`，沿用持續運行的 41760 server，HTTP 200 及新選擇器模組 200。請確認：① 分頁下無重複標題，四欄／窄畫面／長名稱；② 單元及章節選取、獨立箭頭、多開、重新開啟父層、鍵盤與觸控；③ 刪除／改名／新增後選項立即正確且既有實授歷史仍在；④ 方案 D 標籤、校條與系統深淺色。既有舊色若仍顯示，屬上列已明確保留的 PARTIAL，不要求手動逐科重設以通過本輪。完成後等待使用者人工驗收。

---

### 09.27 R6-1C-R6 計畫刪除與全域主題 [PARTIAL；定向技術通過，人工驗收待使用者]

- **Preflight／保護**：`C:\Users\user\Developer\aster-timetable-r6-ui`、`dev/toki-r6-ui-development`、HEAD `392ef41cad9dcdbd5961e482b5adf3b21758ed74`；起始 **38 tracked modified＋29 untracked＝67 路徑，staged 0**。437 個來源 bytes／SHA-256 保存於 ignored `test-results/r6-1c-r6/initial.json`、`before/`；範圍保護核對見 `preservation.json`。不還原、清除或覆寫其他工作，不操作使用者真實 storage。R6-1C-R5 人工 PARTIAL、既有帳號自動換色 PARTIAL、歷史 R5 技術 PARTIAL 分開保留。
- **刪除資料契約**：原 V11 plan 必有 current revision；一般 safe update 保留所有舊 plan／revision，沒有合法 outline 刪除 mutation。新增 `deleteUnusedOutlineV11`／`isSafeOutlineDeletionV11`，經原 Host `deleteOutline`、`persistAppDataV11` 的專屬 `delete-course-outline` 操作，僅容許移除**一個無引用計畫及其所屬未被引用內容版本**，其他 document 值必須完全相等。任何班級配置（含已結束期間及舊快照）、教學／修復引用、封存學期皆阻擋；不連帶刪除教學實體、不解除班級關聯。一般 update guard 原碼保留。未改 V11 document 欄位／schemaVersion、key 或 migration；只在現有 transaction evidence operation 白名單新增一值，舊 reader 不識別時仍 fail closed，正式 V11 未啟用。
- **交易／故障安全**：確認綁定 plan ID、Project／Timetable／Subject、精確 plan／revision raw；原資料空間 Web Lock 內重新驗證 raw／metadata／revision／引用，完整備份 readback 後才寫 candidate／metadata、驗證 receipt。專屬 evidence 不參與 ordinary 輪替（11 次後仍保留）。stale／其他 scope／重複併發／備份失敗皆有拒絕測試；candidate 後 finalization 中斷不發成功 receipt，保留完整前後證據、阻擋一般讀寫，經原 Recovery 明確確認 complete。歷史 assignment／紀錄、40 分鐘及統計、正式 key sentinel 均保留。
- **介面／同步**：沿用既有 Modal、Sidebar、編輯與直接儲存；既有計畫 footer 左側 danger outline「刪除此計畫」、右側儲存，建立模式不顯示刪除。獨立「刪除課程計畫？」顯示 canonical 名稱、版本／單元／章節／配置／教學／時間／修復引用的實際數量；可刪時提示不可直接復原與保護備份，有引用時清楚阻擋、確認停用，無 cascade 承諾。取消預設焦點，Escape／叉叉／取消不寫入；執行中禁止重複及離開。只在 write 邊界確認 receipt 後更新 Sidebar、回清單、清除選取及成功回饋；失敗保留原編輯值。規劃草稿不無聲刪除；工作區沿原 receipt reload 重投影，跨班比較不從未配置計畫／孤立歷史 revision 產生現行選項，已有配置的計畫不可刪。
- **黑底根因與實證**：App 無 ThemeProvider、主題狀態／設定或既有切換入口，root 一直是淺色 tokens；R5 `styles.css` 尾端卻以 `@media (prefers-color-scheme:dark)` 個別覆寫卡片／Popover tokens、比較 select／trigger `#252824`、badge 深色底。OS dark 令局部元件變黑，App 其餘仍淺色；卡片 `color:inherit` 還繼承淺色父層深字，造成節次難辨。`before/src/styles.css` 保存原規則，`before-computed.json` 有 root theme／class、OS、active rule／media、變數、inline、背景色／圖、文字、框、opacity、filter／blend、偽元素。修前 Trigger 實測 `rgb(37,40,36)`，修後 `rgb(252,251,247)`、既有次要字 `rgb(101,100,93)`；修前 Playwright 的預期失敗證據保留。
- **有效主題與方案 D**：刪除上述 OS media block，root 明確 `color-scheme:light`，保留產品原預設淺色。顯式 `:root[data-theme="dark"]` 統一中性 tokens 與 badge 深色衍生色，native select、body Portal 的 Popover／Dialog 共用繼承，不再各自讀 OS。未加 JS 主題狀態、UI 控制或偏好保存，也不聲稱已有使用者主題切換。四組 App／OS light/dark 測試以 root attribute 注入顯式主題；另驗無 attribute＋OS dark 仍淺色。保留中性卡片／框線、學校原色左條、同一科目 resolver 的雙色標籤，無大色塊／頂部色條／新增 `!important` 遮蓋；四欄／樹狀互動／已驗收 Sidebar 不重做。
- **A→B→C→A**：legacy／current 合成帳戶分別經 UID＋Firebase project namespace 建立／重開、原 Host `manage` 與現有 subject／school mutations；receipt／readback、resolver 與 IDs 每次正確。瀏覽器驗 Overview、跨校總課表、各校課表、教學進度的 inline 四個雙色 token／原色校條替換，無色值累積、重複 Subject／School 或重載後殘留。`scheduleV9.ts:102–103` 讀當前 Subject／School.color，`scheduleDisplay.ts` 原樣傳遞；未發現舊 occurrence snapshot 色或 memo 殘留。歷史與來源 namespace 原樣保留。瀏覽器用真正 mutation／Host 及刷新事件，非逐次點擊管理表單；實際表單操作待人工。DEV／帳戶共用 renderer，未驗真實 Google 登入。淡藍若為原儲存校色仍保留，不與黑底混為一因；不批次覆寫自訂色、不新增重設 UI、不要求逐一換色作為完成條件。
- **修改檔案（13）**：本 Master；續改 `src/components/TeachingOutlineModalV11.tsx`、`TeachingWorkspaceV11.tsx`、`TeachingOutlineModalV11.r4.test.tsx`、`src/data/storageV11.ts`、`teachingHostV11.ts`、`src/styles.css`、`tests/browser/r6-1c-r5-comparison.spec.ts`（深色測試改顯式 App 主題）；新增 `src/data/outlineDeletionV11.ts`、`outlineDeletionV11.test.ts`、`colorContinuityV11.test.ts`、`src/components/TeachingOutlineModalV11.delete.test.tsx`、`tests/browser/r6-1c-r6-theme.spec.ts`。無依賴、Auth、帳戶隔離、Runtime Gate、canonical schema 或 validator 變更。
- **Vitest／限制**：標準 4-worker 定向 12 檔 **77／77 PASS**（`targeted-four-worker.json`）；補強前同批單 worker **76／76 PASS**（`targeted-serial.json`）。首次直接 `npx vitest` 自動 workers 且其他檢查並行時 **69／76、7 FAIL**（`targeted-vitest.json`），保留 JSON 的 STACK_TRACE_ERROR 與超過 5 秒 duration，未以後續通過推定首輪根因已解決。未提高 timeout／retry／skip、不重診歷史 R5。新增刪除 UI 5 案、Domain 7 案、帳戶配色 2 案，並覆蓋相關 R2–R5 節數、連動、有效比較及樹狀同步。
- **Playwright／檢查**：集中兩檔 **11／11 PASS**、0 skipped／flaky／unexpected（`test-results/playwright/r6-1c-r6-final/results.json`）；獨立 context／41739 server／合成 fixture。實際 computed assertions 包括四組主題、卡片與 select／Trigger／body Popover、badge／節次／時間／班級正常文字 ≥4.5:1、樹狀 hover／selected／focus／chevron、連續配色／重載、左刪右存、取消焦點／Escape／刪除與 390px Dialog 邊界。`after-computed.json` 及四組 `*-app-*-system*.json` 保留來源證據。修後首次斷言誤把既有次要字當主要字，已校正並補驗對比，未改產品字色。TypeScript／build／全站 lint／最後測試補強後 TypeScript 與 lint／diff check PASS，保留既有 500 kB chunk 警告。未跑完整矩陣、未使用 Computer Use 或代替人工驗收。
- **截圖／交付**：ignored `test-results/r6-1c-r6/` 內 `light-comparison.png`、`dark-comparison.png`、`light-timetable.png`、`dark-timetable.png`、`light-delete-confirmation.png`；深色為測試注入 root 的條件，不代表新增設定入口。最終 **PARTIAL**：本輪定向技術通過、人工待驗，首輪自動 workers 失敗未另行歸因。Preview `http://127.0.0.1:41760/aster-timetable/?runtime=v11-preview&account-preview=1`，沿用 server，頁面／新 deletion module 均 HTTP 200。人工確認：① 既有／新建計畫操作與取消、未儲存內容；② 無引用刪除即時消失、有引用清楚阻擋、實授歷史完整；③ OS dark 下預設淺色卡片／節次／四欄／樹狀選單不異常變黑；④ 既有科目／學校表單連續換色、跨頁／重整及方案 D 視覺。未 Commit／Push／部署、清除資料或 Drive；保留 Dev Server 等待人工驗收。

---

### 09.28 R6-1D 教師課表班級歸屬與一鍵刪除 [PARTIAL；A 等待契約授權，B 定向技術通過]

- **Preflight／保護**：`C:\Users\user\Developer\aster-timetable-r6-ui`、`dev/toki-r6-ui-development`、HEAD `392ef41cad9dcdbd5961e482b5adf3b21758ed74`；起始 **38 tracked modified＋34 untracked＝72 路徑，staged 0**。442 個來源 bytes／SHA-256 保存於 ignored `test-results/r6-1d/initial.json`、`before/`，最終核對 `preservation.json`。不還原／清除舊工作，不操作使用者真實 storage；R6-1C-R6、R6-1C-R5 及歷史 R5 的 PARTIAL 與失敗證據全部保留，不重新診斷。
- **A 根因 [BLOCKED：待新契約核准]**：`types/v4.ts:55–65` 的 `ProjectClass` 只有 id／projectId／teachingUnitId／名稱／班號等，V10、V11 繼承同一 classes（`types/v11.ts:108`），沒有 timetable owner 或班級—課表關聯。`formalClassManagementV9.ts:8–11` 的 selection 只有 Project／TeachingUnit，`:115–116` selector 因而將同學制全部班級交給每個教師。`classesV8.ts:28–29` constructor 與 `validators/v4.ts:99–100` 以 TeachingUnit＋grade＋classNumber 全域唯一；V9 未設定學期的 native validator 也使用同一唯一鍵。`teacherSubjectsV9.ts:380–394` 新增課表只加 timetable，不複製／清空 classes；因此第二份課表看到的其實是原 Project 共用同一批 ID，不是新建時複製班級。Lesson／OneOff／teaching Scope 雖有 timetableId＋classId，但「已被哪份課表引用」無法表達未排課班級的 owner；同一舊 Class 可被多教師合法引用。本輪 fixture 亦證實同一 Class 的 A、B 歷史合法存在。不可依名稱／年級／ID 形狀猜 owner、直接清空或僅 UI 過濾。**A 的目標行為及 C1 隔離測試沒有列為 PASS；只完成根因與契約限制證據。**
- **A 最小候選契約（建議，未核准／未實作）**：班級增加必填穩定 `timetableId`，仍保留 Project／TeachingUnit；唯一鍵改為 `(timetableId, teachingUnitId, grade, classNumber)`，Class ID 全域唯一。所有班級 mutation、課堂／異動、計畫配置、教學 Scope、selectors 與新課表初始化須共同驗證 owner，新課表 classes 空白、科目仍走原目錄規則。只加 UI 篩選或可被舊 writer 丟失的選填 metadata 都不足；建議用**新版本／新 storage key（候選 V12，須另核准）**，保留 V11 原 key，延伸原 Host／Storage Port，不建第二套 Host。不從本輪或 R3 的 assignment 快照授權推定已獲班級契約升級許可。
- **A migration／rollback 候選（未執行）**：先在隔離 fixture 產生完整引用圖與教師對照預覽。只有單一課表引用者可列為保留原 Class ID 的歸屬候選；多份課表引用者按各教師建立獨立新 Class ID，以明確 old→new＋timetable 映射重新連接該教師的結構化外鍵，保留所有課堂／紀錄 ID、內容、日期、分鐘、immutable 時間與 audit 原始快照，並保留原 V11 raw 作逐項核對；不把共享 ID 任意指派某教師。無引用或 owner 不明者不猜測、不丟棄，須先確認對照後才允許遷移。正式寫入前須驗證完整備份／readback、影響範圍與所有引用；寫入新 key 的完整 candidate／映射證據，檢查 entity 數量、原始快照、統計及每教師歸屬一致後才明確啟用。失敗不啟用、不覆寫舊 key；回復依保留原始 V11 與既有 recovery／明確操作。若舊 writer 可能同時寫入，先處理 Gate／版本協調授權；本輪 Gate 完全不改。**真實資料遷移、版本及 key 均未授權／未建立；待使用者核准候選方向後再實作與定向安全驗證。**
- **B 完整 ownership bundle**：新增純 `prepareTimetableDeletionV11`／`deleteTimetableBundleV11`／`isSafeTimetableDeletionV11`。只移除目標 Project＋Timetable 的教師課表、Subject 及其學制關聯、固定課程所有版本、OneOff、Override、舊 teachingProgress、CourseOutline／所有所屬 revision、ClassOutlineAssignment、UnitProgressState、TeachingSession、TeachingTimeGroup、resolved 專屬 meeting／activity／task，以及確定指向已刪實體的 migration warning。保留所有 Project／School／TeachingUnit／**現有共用 Class**、其他教師所有資料與不明 scope 證據，不能從只有 A 引用就推定 Class 為 A 專屬。確認明列 Class 為 **0 筆刪除／實際引用數保留**；A 尚未改契約前不承諾刪除「教師專屬班級」。
- **B 歷史與不明關聯**：V11 教學外鍵須完整同 scope；候選與原 document 都驗證。未確認歸屬事件保留全部內容，只依原 `deriveLegacyEventOwnershipV8` 移除失效的候選關聯；縮為一位教師仍標 requires-confirmation，不自動改 owner；最後課表刪除後標 missing-timetable。若合法舊未分配 Override 的 originalLessonId 仍指向目標課程，顯示精確阻擋數量並拒絕**整筆**刪除，不自動認領、解除或刪除他者／不明歷史。這是歸屬完整性保護，不是要求逐筆清除已知專屬依賴。現有本機草稿／偏好／歷史備份不批次清除；失效課表不再被選取或自動恢復，正式 receipt 及備份保留完整來源。
- **B 單一 Host／交易**：`createTeachingHostV11.deleteTimetable` 使用現有 `persistAppDataV11`／`delete-timetable` 高風險 operation，沒有新 persistence 架構、schema／key／evidence 格式。`isSafeManagementV11` 僅此 operation 走精確 bundle guard，其他 operation 的 sameTeaching／普通不可刪歷史 guard 不變。計算預覽與實際結果共用同一純函式；確認綁定完整原 snapshot raw、目標 Project／Timetable 與當前選取。原資料空間 Web Lock 內重新驗 raw／metadata／revision，**完整備份與 readback 成功後**一次寫入完整 canonical JSON，原 preparing→candidate→active journal 與 receipt 保留。期間資料／選取變更拒絕，要求重開核對，不把新範圍套在舊確認上；任何部分 bundle／他者改寫／多課表刪除皆拒絕。正常拒絕／備份失敗原 document 不變；candidate 後 finalization 中斷會保留完整前後快照、阻擋成功與一般讀寫，透過原 Recovery 明確 complete，**不是多次 UI CRUD 的半刪除，也不宣稱 localStorage 多 key 具實體資料庫 transaction**。高風險備份經 11 次 ordinary 輪替仍在。
- **B UI／即時更新**：重用「編輯課表資訊」既有刪除入口，在 V11 capability 下改為獨立既有 Modal「刪除課表」，顯示「確定要永久刪除『課表名稱』嗎？」、實際非零依賴類型／數量、保留範圍、永久刪除與備份提醒。取消為預設焦點、Escape／叉叉／取消不寫入；「確認刪除課表」用既有 danger primary。未增加名稱輸入或額外 native confirm；未儲存內容在本 Dialog 提醒，取消保留。pending／重複點擊由原 write boundary 鎖住，只在 verified receipt 後關閉、顯示成功、移除選項及依既有 reconcile 選有效教師；最後課表沿用原空狀態。失敗保留輸入及正體中文錯誤，不走原 V9 Subject library 英文錯誤。舊正式 V9／V10 沒有此 V11 capability，既有 guard／入口未解除；共用元件沒有改位置、Sidebar 或其他 UI。
- **修改檔案（13）**：續改本 Master、`src/FormalV9Composition.tsx`、`src/components/TimetableControls.tsx`、`src/data/eventOwnershipV8.ts`（只放寬 helper context 的 Project 型別至其實際使用的 id，不改 ownership 演算法）、`managementV11.ts`、`teachingHostV11.ts`、`src/hooks/useFormalProjectTimetableV9Adapter.ts`（可選 preview 型別及 async helper Promise 型別標註，不改舊執行流程）、`useFormalV11Management.ts`。新增 `src/data/timetableDeletionV11.ts`、`timetableDeletionV11.test.ts`、`src/test/timetableDeletionFixtureV11.ts`、`src/components/TimetableDeletionV11.integration.test.tsx`、`tests/browser/r6-1d-timetable-deletion.spec.ts`。Auth／帳戶隔離、canonical types／validators、Runtime Gate、原 class mutations／selectors、R6-1C-R6 styles／計畫刪除原碼均保持。
- **定向驗證**：標準 4-worker **11 檔 92／92 PASS**（`test-results/r6-1d/final-targeted.json`），新增 Domain 12 案／實際 Preview composition UI 6 案；含一個只證實 A 契約缺口的案例，**不是 A 隔離功能 PASS**。覆蓋完整專屬 bundle／另一教師非空歷史／共用資料、empty／Subject-only、過期／scope／封存／取消／延遲 receipt／重複／備份拒絕／部分變更拒絕、journal Recovery、rotation、匿名／另一帳戶 namespace 不受影響、最後課表／重開、不明歷史引用。另只挑既有 V9 composition 的 copy→delete 入口 **1／1 PASS**（`legacy-entry.json`；該檔其餘 67 案刻意不執行，不當作完整回歸通過）。集中 Playwright **5／5 PASS**、0 skipped／flaky／unexpected（`test-results/playwright/r6-1d-protected-final/results.json`），獨立 context／41739 server／合成 fixture，驗實際 Dialog／焦點／Cancel／Escape／computed danger 色、390px、Host 錯誤、跨分頁 stale、刪 A 留 B／最後課表／reload／正式 sentinel。TypeScript／build、全產品 lint（排除 ignored evidence 原始碼複本）、diff check PASS；保留既有 500 kB chunk 警告。沒有完整歷史矩陣、Computer Use 或人工 UI 驗收。
- **初次失敗界線**：新 fixture 曾將 assignment.id 展開覆蓋新 outline.id，已改為明確五段 scope；TS 曾發現 Testing Library 不支援的 exact 選項、fixture Event 聯集縮窄及既有 async generic 的 Promise 推導，已修正型別／測試，未放寬 validator。Playwright 初次誤查既有收合紀錄內文可見性，改驗可見摘要；另 computed 原色斷言遭當時滑鼠 hover 命中，移開滑鼠後驗正常原色。這些失敗證據留原目錄，未增加 timeout／retry 或跳過有效案例。R6-1C-R6 首輪多 worker 與歷史 R5 失敗不在本輪重診。
- **交付／待人工**：整體 **PARTIAL**；A 等待最小資料契約授權，B 在現有 V11 ownership 邊界內技術通過、仍待人工確認。`http://127.0.0.1:41760/aster-timetable/?runtime=v11-preview&account-preview=1` 沿用 server，頁面與新 module HTTP 200。請人工確認既有入口／影響數量、取消與未儲存保護、專屬資料確認後一次刪除、他者與共用資料保留、過期／不明歷史引用阻擋、選取更新與最後課表空狀態；**新教師班級為空／同名獨立編輯等 A 目標尚未實作，不要求人工誤驗為 PASS**。不 Commit／Push／部署、清除真實使用者資料或 Drive；Dev Server 保持運行。

---

### 09.29 R6-1D 續作：V12 教師班級歸屬 [隔離技術通過；整體 PARTIAL、待人工及真實遷移授權]

**R6-1E 封存驗收 [使用者確認，2026-12-30]**：教師班級獨立管理、不同教師同名班級隔離、課表一鍵刪除均人工功能驗收通過；隔離 Migration／Rollback 技術通過，原 Vitest **270／270**、Playwright **9／9** 證據保留。剩餘 CSS 延後，不重新設計已驗收 UI。下列為 R6-1D 交付時原始歷史紀錄，其「待人工／未接正式」狀態由本項使用者接受與第 09.30 節續作更新，不改寫原失敗及驗證來源。


- **授權與界線**：使用者在第 09.28 節候選及前輪具體最小方案後回覆「繼續」，授權新增必填 Class.timetableId、教師範圍唯一鍵、V12／新 key、隔離 migration／rollback 與定向驗證。沒有從此推定可遷移真實帳戶、啟用正式 V11／V12 或變更 Runtime Gate。本次僅合成 fixture，不操作任何使用者瀏覽器 storage。第 09.28 節的「等待授權／尚未實作」為前輪歷史狀態，以本節續作為準，原結果與失敗證據全部保留；R6-1C-R6 與歷史 R5 繼續 PARTIAL，不重新診斷。
- **Git preflight／工作保護**：同一 Windows worktree `C:\Users\user\Developer\aster-timetable-r6-ui`、分支 `dev/toki-r6-ui-development`、HEAD `392ef41cad9dcdbd5961e482b5adf3b21758ed74`；起始 **42 tracked modified＋39 untracked＝81 路徑，staged 0**，447 個來源檔的 bytes／SHA-256 保存於 ignored `test-results/r6-1d-a/initial.json`、`before/`。完成時 57 tracked modified＋46 untracked＝103 路徑，staged 仍 0，HEAD／分支不變，原路徑無遺失。`preservation.json` 區分本次續改／新增；所有 Auth／帳戶空間／Gate 與既有 CSS 皆相對本輪基線 hash 不變。沒有 stash／reset／clean、Commit／Push／部署。
- **根因與契約**：原 V11 沒有班級 owner，第二位教師看見的是 Project 共用同一班級集合，不是新建時複製。V12 canonical 新增必填穩定 `classes[].timetableId`，保留 Class ID／projectId／teachingUnitId；結構化唯一鍵為 `(timetableId, teachingUnitId, grade, classNumber)`。同名甚至相同學制／年級／班號可跨教師存在，Class ID 全域唯一。Class owner 必須指向同 Project 的有效課表；所有固定課／OneOff／替代、舊進度、班級配置、章節狀態、教學紀錄及時間群組都必須使用同課表班級，不能依名稱／年級猜關聯。一般管理不可把既有 Class ID 改派其他教師。學校／學制及教師科目目錄原規則保留。
- **單一 Host／資料版本**：沿用 `createTeachingHostV11`、Storage Port、完整備份、Web Locks、revision／digest、readback、receipt 與 Recovery，沒有第二套 Host、raw codec 或平行持久化引擎。共享 Host 型別 `AppDataV11` 可承載 11／12；`AppDataV12` 明列必填班級 owner；`isCompatibleAppDataV11`／`parseAppDataV11Raw` 仍嚴格只接受 11。版本 dispatcher 驗證各版 canonical；儲存 Port 固定 documentVersion，普通寫入、匯入／還原、初始 activation 及 Recovery 前後 candidate 都禁止跨版本。既有 V9／V8 管理投影只用不可 JSON 序列化的 in-memory Symbol capability 傳遞教師班級語意；canonical merge 移除此 Symbol，V12 raw 保持真正的 schemaVersion=12，digest／receipt 不轉碼。未帶此 capability 的舊 JSON／validator 維持原唯一鍵。
- **新 key／隔離來源**：只在顯式 localhost DEV Preview 的 `class-preview=1` 使用 `toki-disposable-v12-preview:` namespace；實體主 key 為 `aster-timetable-data-v12`，activation 為 `aster-timetable-data-v12-activation-v1`，evidence／resolution 用 `toki-v12-evidence:`／`toki-v12-resolution:`，全部再加上述隔離 prefix。既有交易協定 kind／operation 沿用原 Host 格式，僅 physical key routing，沒有修改或刪除任何 V11 原 key。合成來源另用 `toki-v12-fixture-source:` 包住原 V11 fixture 的 Port，不讀一般 `toki-disposable-v11-preview:`、未登入空間或 Google UID 空間。這個旗標即使與 account-preview 同時存在，也明確掛載合成 V12 工作區，**不是已登入帳戶的 V12 遷移或重新登入驗證**；未加旗標的 V11／帳戶 Preview 不變。
- **班級功能範圍**：新教師課表班級清單為空、不複製 Class ID，其他教師與共用學校／學制保留。既有班級管理、固定課／OneOff 編輯器、計畫適用班級、教學 Sidebar、跨班比較與紀錄 scope 統一檢查 owner；課表／行事曆沿用課堂的穩定 Class ID，資料 validator 拒絕跨教師引用。管理 selection、draft scope 與 lesson-resource 回填 callback 都含 timetableId；課表切換原有 pending／未儲存保護保留。新學期複製沿用原操作，同步映射新 Timetable／Class ID，沒有把新班級 owner 留在舊學期。沒有重新設計原 UI，只在 V12 班級管理原位置更新歸屬文字。
- **明確 migration mapping**：`prepareClassMigrationV12` 從全部結構化課堂／替代／配置／狀態／紀錄／時間群組建立 Class＋Timetable 引用圖。單教師引用保留原 Class ID，多教師共用者為各教師產生全新 Class ID，manifest 記錄 sourceId／timetableId／targetId；無引用班級須明確提供有效教師對照，無 owner 的替代則停止，不猜測或丟棄。只改必要 classId 外鍵，不改任何 Lesson／plan／assignment／session／group ID、內容、日期、分鐘、audit、history、時間快照或其他原集合。驗證先逐列核對班級 metadata，再反向映射所有外鍵，必須精確重建原 V11 整份 JSON；另測試各教師授課統計與原資料相同。
- **遷移故障與 rollback**：`confirmClassMigrationV12` 需要明確 acknowledged、來源 expected raw／metadata／revision、candidate／manifest digest 一致；來源鎖＋隔離遷移鎖下先完整擷取來源 Port 所有項目（含偏好、草稿、歷史備份／Recovery），寫入 `@class-migration` 保護 journal 並讀回，再由同一 Host 初始化新 key、prepare/import、驗 receipt 及來源未變，最後標 ready。未驗證備份不開始；來源變更、目標既有修改、錯誤版本及竄改 manifest 全部拒絕；重複相同確認才可冪等。中斷保留 preparing 與完整證據，不自動回退或重新覆蓋，須明確使用既有 Recovery 後再次確認。來源草稿／偏好留在原 Port 並受保護，**不把帶舊班級 ID 的草稿自動重播到 V12**。rollback 驗原來源及預期目標 raw、保存完整 target entries、標記 rolled-back 並回傳已驗證保留來源；不刪 source／target key，不自動切 UI，沒有新增遷移／重設／rollback 按鈕。新 Preview 只接受 ready 證據及有效目標，損壞或 rolled-back 會阻擋，不默默開其他資料。
- **一鍵刪除相容性**：第 09.28 節原子 bundle／備份／CAS／receipt 機制保留。V11 共用班級仍是 0 筆刪除；V12 則依明確 owner 將目標所有班級（含未排課者）納入同一 bundle，確認視窗顯示實際班級數，不刪其他教師同名班級。已知專屬科目／固定課全部版本／異動／OneOff／計畫及配置／紀錄進度／專屬事件由單次 transaction 刪除，共用學校／學制／Project 及不明歷史證據保留。取消／Escape／備份失敗／stale／Host 拒絕不部分刪除；最後課表使用既有空狀態。跨課表不明 originalLesson 引用仍整筆阻擋，沒有解除此安全限制。
- **定向驗證**：標準 4-worker **24 檔 270／270 PASS**，0 skipped（`test-results/r6-1d-a/final-targeted.json`）。其中新增 V12 Domain／migration **19 案**、真實 Preview composition 班級表單 **2 案**；包含共用班級拆分、911 同名獨立 owner、新教師空白、改／刪 A 留 B、固定／OneOff 實際寫入與跨教師拒絕、計畫／紀錄／比較、授課統計／快照保留、新學期 ID 映射、備份失敗／中斷 Recovery／過期／冪等／rollback／版本隔離、原 V11 與來源草稿保留及重開。集中 Playwright **9／9 PASS**，0 unexpected／skipped／flaky（`test-results/playwright/r6-1d-a-b-final-accepted-empty-state/results.json`）：4 案 V12 實際新增／同名班級 edit-delete-reload／固定及單日選項／V12 刪除數量與最後課表；5 案保留原 V11 刪除的取消／Escape／焦點／390px／備份失敗／跨分頁 stale／不明引用保護。TypeScript＋build PASS；全產品 lint PASS（只排除 ignored `test-results/**`、`artifacts/**` 的原始碼證據複本，新增最後 browser 案另定向 lint）；git diff check PASS。沿用既有 >500 kB chunk 警告，未調高門檻或改打包。沒有完整歷史回歸、Computer Use 或人工 UI 驗收。
- **中途失敗留證**：新測試曾多傳 schoolId、ISO timestamp 缺毫秒、spread TeachingUnit fixture 夾帶舊 id；修正測試契約，未放寬 validator。TS 另修正共用 scope parser 只需 object 身分的參數型別；lint 修正常數宣告。Browser 曾把 fixed aria-label 當成單日 label、以及假設最後課表已卸載的 controls 仍顯示 notice；依實際 accessible combobox 及既有最後課表空狀態修正斷言，保留 raw／receipt／重載／來源檢查。最初新教師加入時發現 unresolved event 候選未更新，已在 V12-only branch 重算候選但保留 requires-confirmation、不自動認領事件。所有失敗 reports 留原目錄，沒有增加 timeout／retry、skip 或壓掉錯誤。
- **修改檔案（本次續作 38，前輪 B 清單留第 09.28 節）**：
  - 續改（31）：`docs/TOKI_MASTER_SPEC.md`、`src/FormalV9Composition.tsx`、`src/V11TeachingPreview.tsx`、`src/components/CourseResourceManager.tsx`、`src/components/FormalV9DataManagement.tsx`、`src/components/LessonEditor.tsx`、`src/components/OneOffLessonEditor.tsx`、`src/components/ProjectLifecycleView.tsx`、`src/components/TimetableControls.tsx`、`src/data/classesV8.ts`、`src/data/managementV11.ts`、`src/data/managementV9.ts`、`src/data/outlineDeletionV11.ts`、`src/data/projectRuntimeV8.ts`、`src/data/recoveryV11.ts`、`src/data/storageV11.ts`、`src/data/teacherSubjectsV9.ts`、`src/data/teachingDomainV11.ts`、`src/data/teachingPresentationV11.ts`、`src/data/timetableDeletionV11.ts`、`src/data/v11StorageScope.ts`、`src/data/validators/v11.ts`、`src/data/validators/v4.ts`、`src/data/validators/v9.ts`、`src/formalClassManagementV9.ts`、`src/hooks/useFormalLessonManagementV9Adapter.ts`、`src/hooks/useFormalProjectTimetableV9Adapter.ts`、`src/hooks/useFormalV11Management.ts`、`src/teachingUIV11.ts`、`src/types/v11.ts`、`src/types/v4.ts`。
  - 新增（7）：`src/components/TeacherClassesV12.integration.test.tsx`、`src/data/classMigrationV12.test.ts`、`src/data/classMigrationV12.ts`、`src/data/classScopeV12.ts`、`src/data/initializeClassPreviewV12.ts`、`src/data/v12PreviewStore.ts`、`tests/browser/r6-1d-a-classes.spec.ts`。
- **交付與待人工**：總判定 **PARTIAL**，可授權的合成資料 A／B 技術實作通過，真實 V11 帳戶尚未遷移、人工操作／UI 未驗收，不宣稱已套用既有帳號。專用完整網址：`http://127.0.0.1:41760/aster-timetable/?runtime=v11-preview&account-preview=1&class-preview=1`（頁面及新 module HTTP 200，維持原 Dev Server）。原帳戶 Preview URL 不加 class-preview 仍維持 V11。請在專用合成環境人工驗：①新課表班級空白、學校／學制與科目初始化不受影響；②A／B 可各建 911，同名改／刪互不影響；③切換教師後固定課／單日課／計畫／教學紀錄的班級與進度正確、重新整理仍保留；④刪除 Dialog 的專屬數量、取消／Escape／未儲存保護；⑤確認後一次刪除、另一教師及共用學校／學制保留、最後課表空狀態。真實資料 migration 仍須另行確認對照、版本 writer／Gate 協調與啟用操作；本輪沒有自行新增此入口或執行 migration。

---

### 09.30 R6-1E V12 正式契約、Migration 與 Runtime [PASS：程式及隔離技術驗證；真實 activation 待使用者確認]

- **判定／授權界線**：本輪可授權的正式 V12 升級程式、Runtime 接線及隔離驗證完成，技術 **PASS**。R6-1D 功能已人工接受，詳 §09.29 封存；本輪新增的必要升級／Recovery 操作並未代替使用者做 UI／UX 人工驗收。真實 Google 登入、真實資料 activation、發布及部署本輪均未執行，不記為 PASS；只剩使用者在正確來源空間檢視對照並依安全確認流程啟用。R6-1C-R6／歷史 R5 原 PARTIAL 及證據完整保留，不重診；CSS 與已接受的介面不改。
- **Git preflight**：`C:\Users\user\Developer\aster-timetable-r6-ui`、`dev/toki-r6-ui-development`、HEAD `392ef41cad9dcdbd5961e482b5adf3b21758ed74`。起始 **57 tracked modified＋46 untracked＝103 路徑，staged 0**；454 個來源檔 bytes／SHA-256 留在 ignored `test-results/r6-1e/initial.json`、`before/`。結束 **66 tracked modified＋59 untracked＝125 路徑，staged 0**，HEAD／分支不變、原來源路徑無遺失。最終 `preservation.json` 核對所有異動、CSS／Firebase Auth 原碼及 §09.27／§09.28／R5 歷史證據不變。沒有 reset／clean／stash、Commit／Push／部署，沒有清除原始資料。
- **V12 契約與正式 Reader／Writer**：沿用 §09.29 的 `schemaVersion=12`、Class 必填穩定 timetableId 與 `(timetableId, teachingUnitId, grade, classNumber)` 唯一鍵，保留 Project／School／TeachingUnit／Subject 既有模型，不升 V13。`isCompatibleAppDataV11`／`parseAppDataV11Raw` 仍嚴格接受 11；共享 parser／validator 與既有 `createTeachingHostV11` 依 Port documentVersion 讀寫 11／12。新增 `createV12Store` 只做 physical key routing、固定 namespace／owner／鎖／事件與既有 lease delegation；raw、digest、revision、備份和 receipt 不轉碼，沒有第二套 Host 或正式 persistence engine。
- **Key／namespace**：每個原有 namespace 內新增 `aster-timetable-data-v12`、`aster-timetable-data-v12-activation-v1`、`toki-v12-evidence:`、`toki-v12-resolution:`、`toki-v12-teaching-local:`；`toki-v12-upgrade-v1` 為受保護的完整升級 journal。原 V11 主 key、activation、備份、Recovery resolution、草稿與偏好不改名、不覆寫、不刪。R6 匿名及 Google 帳戶仍沿用既有 prefix（包含歷史 `disposable` 字樣；不代表可清理使用者資料），UID／Firebase project ID 為所有權依據；名字、email、照片只作顯示。升級 plan 同時綁 namespace、owner、來源 expected raw／metadata／revision、完整來源 entries、候選 raw、映射及 local entries digest；A 的 prepared confirmation、JSON 或 activation 不可拿到 B 或另一 Firebase project。root 本機與已隔離帳戶均支援；root Recovery 匯出排除其他帳戶、合成 fixture 及 Firebase SDK 工作階段內容。
- **正式 Runtime 接線**：`inspectFormalRuntime` 先檢 V12 所有已知／不明／orphan 證據。只有已驗證 ready journal＋受保護初始 receipt＋當前有效 metadata／document 才回 `v12`；損壞或未完成回 `blocked-v12`，不回退 V11／V10／V9。有效 V11 回 `upgrade-v11`，只提供來源讀取及必要升級確認，不掛載舊 V11 writer。`FormalAppEntry` 經檢查後用 `V12RuntimeBoundary` 掛載原工作區，`TeachingRuntimeWorkspace` 是從原 Preview 抽出的相同 composition，正式使用現行日期／既有首頁，舊 Preview 的教學頁／fixture 日期維持。新空白正式環境仍用原「開始使用 Toki」確認，確認後直接初始化 V12，並在掛載前重檢 Gate。顯式 `?runtime=formal&account-runtime=1` 沿用既有歡迎頁與 Firebase adapter、帳戶選取／首次設定 UI，再接版本邊界。舊 V11 帳戶 URL 遇到已升級空間也會使用版本邊界，不能掛回舊 writer。
- **舊 writer 與 single-active 保護**：V12 marker 一旦存在，同 namespace 的 V8／V9／V10／V11 普通寫入，以及 V10／V11 activation／Recovery，均在原鎖內拒絕較舊操作；不移除原驗證。V12 product transaction 在原帳戶 lease／自身 transaction lock 內先驗 active generation，升級／Recovery orchestration 只在明確確認後使用原 Host 的 fresh／import／Recovery 能力。舊 Host／監聽先卸載，ready receipt 驗證後才掛新 Host；pending 舊寫入與 receipt drain、快速帳戶切換／UID fence、關閉 Port 後拒絕延遲操作均保留。無法修補已經載入舊程式碼的非合作分頁，因此升級提醒先完成未儲存內容並關閉其他編輯分頁；若來源仍變動，revision／digest／完整 entries 核對會停止升級，保留證據。
- **Migration／identity mapping**：重用 `prepareClassMigrationV12`／`verifyClassMigrationV12`。從固定課所有版本、OneOff、替代、舊進度、配置、狀態、教學紀錄及時間群組的 Class ID＋Timetable ID 建引用圖；單教師引用保留 Class ID，多教師共用者為各教師建立全新 ID，映射明列 sourceId／timetableId／targetId。不同 ID 同名不合併；驗證也禁止增加非實際引用教師、重用共享舊 ID 或改掉單一 owner 的穩定 ID。無引用班級必須在必要的原樣式 Modal 勾選有效教師；沒有教師、已消失課表或不明替代引用不猜、不丟棄，顯示阻擋並保留來源，依原工作區／Recovery 釐清。
- **資料完整性**：先逐班級核對 metadata，再反向映射所有結構化 classId，必須精確重建整份原 V11 JSON。Project／Timetable／School／TeachingUnit／Subject、會議活動、plan 名稱／所有 revision／單元章節、Lesson／assignment／session／group ID、日期時間、分鐘、節數換算基準、audit／history／immutable snapshot、科目／學校顏色皆保留；測試另比較 A／B 歷史授課統計。只變更必要的班級 identity／foreign key，不重新計算授課歷史。未設定節數與零節、小數及共用計畫語意不變。
- **偏好／草稿／既有備份**：完整擷取同一 Port 來源，包括 V11 自動／高風險／未決備份、resolution、教學偏好、選取及草稿，升級 journal 先寫入並讀回才開始目標 transaction。帳戶 association／copy evidence 仍由原隔離機制保護，不改動。local preferences 的 classId 依明確 timetable 映射轉換；已知 derived draftId 及 key 轉至新班級，flat 舊 draftId 保留，payload／原 base revision／digest 不改，因此仍走原 stale draft 明確檢視，不把草稿當已儲存內容。無法解析的原 raw 保留供復原，不猜測 opaque payload。所有原始 local bytes／歷史備份仍在 V11／來源 journal；V12 後續普通備份沿原十份輪替，高風險及 activation／未決 evidence 受保護。
- **升級順序／activation**：確認目前帳戶與 namespace → 讀取完整有效 V11 → 準備獨立 candidate／owner 對照及範圍 → 教師確認 → 原 namespace Web Lock 內重新驗 source revision／entries、驗 lease → 寫入完整來源保護 journal 並讀回 → 以原 Host fresh＋同一安全 import transaction 寫新 V12 key → 驗 schema／所有引用／反向完整性、來源仍未變及 local entries → 再驗帳戶資格 → 取得正式 receipt、讀回 ready journal → 掛載唯一 V12 Host。空白 V11 migration 也取得獨立 import receipt，避免與直接 fresh 混淆。未點確認、取消、invalid candidate、stale revision、備份失敗、identity 失效及競爭 confirmation 都不啟用；同一已完成計畫冪等，不覆蓋 V12 後續修改，另一 tab 不同 candidate 拒絕。
- **中斷／Recovery／rollback**：preparing journal 綁原精確 plan；重開不自動啟用，必須勾選確認後繼續原升級。沿用原 preparing-old／new、backup-only import abort resolution，再重試該 candidate。R6-1E 只對 documentVersion=12 新增 `backup-only-fresh`：恰一份有效、空白 fresh evidence、metadata／main 皆未寫、digest 與完整契約一致時，明確確認後以原 Recovery transaction 補 preparing 並完成；多份／損壞／未知證據仍封鎖，V11 舊分類不變。一般 V12 交易的 complete／restore 也走既有 Recovery。已完成 migration 的 rollback 協調器須確認精確 target expected、原來源及初始 receipt，完整保存 target entries、標 rolled-back、回傳保留來源；不刪任一版本、不自動掛舊 writer。Recovery 可在再次確認後重新啟用原 V12。fresh／copy 沒有同 namespace 的 V11 來源，不偽造跨帳戶 rollback；不完整交易先依 Recovery 續作，不直接丟棄候選。
- **帳戶、首次設定及離線**：新的獨立空白帳戶在原首次選擇確認後直接建 V12；舊 V11 帳戶要求顯式升級。首次選「複製」且匿名仍 V11，先保留原完整 V11 複製及其證據，再由目標帳戶確認教師歸屬／升級；匿名已 V12 時，完整來源 copy evidence 保留，但只以原 Host 複製有效 canonical 與 local entries，建立目標自己的 owner／activation journal，不重放來源 owner 證據。再次登入不重複複製／遷移。A／B、未登入與離線上次帳戶的邊界不變；登出回歡迎頁且資料／草稿／備份不刪。身分與 namespace 不是本機加密或共用瀏覽器強身分防護。
- **Import／Export**：原 JSON 管理流程不重新設計。V12 匯出使用正確 `toki-v12-日期.json` 檔名與 schema=12，帳戶沿既有 ownership envelope（保留 transport kind 名稱以相容）；native V12 import 維持原預覽／確認／完整備份／receipt。V11 備份先通過相同 owner envelope 檢查，再由必要的既有樣式 Modal 明確確認未配置班級、在記憶體無損轉成 V12，之後仍須原替換確認；取消不寫入、失敗保留目前資料與預覽。新 Modal Portal 至 body，避免被原資料管理 Modal 遮擋，沒有 CSS／既有 Sidebar 重做。其他帳戶、raw 未標 owner 的帳戶匯入、過期 prepared confirmation、無效資料都拒絕；同帳戶正常 round trip 保留 IDs、歷史與版本。
- **定向技術結果**：標準 4-worker **27 檔／305 案 PASS，0 skipped**（`test-results/r6-1e/final-targeted-verified.json`），其中 activation／migration／Recovery／namespace／故障 **29 案**、舊 writer fence **3 案**、新 formal upgrade composition **4 案**、V12 帳戶登入工作階段 **3 案**；另保留原 R6-1D 與受影響既有測試。涵蓋 8 個精確中斷位置、候選／backup／persistence 拒絕、source revision／多 tab 競爭、排隊寫入撤銷／receipt drain、owner／未知證據／Recovery 匯出邊界、空白與已存在帳戶、copy、V11／V12 JSON、偏好／derived／flat 草稿、完整歷史、rotation、rollback／重新啟用及重開。集中 Playwright **15／15 PASS，0 unexpected／skipped／flaky**（`test-results/playwright/r6-1e-final-verified/results.json`）：本輪正式流程 6 案＋保留 R6-1D 9 案，含真實 DOM 確認／取消、故障、reload、兩版 import／export、同名班級與一鍵刪除。TypeScript／build、全產品 lint、tracked＋新檔 diff check PASS；lint 只排除 ignored test-results／artifacts 原始碼複本。保留原 >500 kB bundle 提醒，不調高門檻；CSS bytes 不變。沒有 Computer Use、真實 Google Popup、破壞性真實資料測試、完整歷史 UI 回歸或 R5 診斷。
- **失敗與修正留證**：原 fresh V9 測試隨 V12 新契約改為確認後掛 V12、競爭 fresh 冪等，保留取消／備份拒絕／中斷／Gate 重檢；fault injection 調整為 bytes 真正寫成後才模擬讀回失敗，不把未存在 metadata 偽造為已存在。新 legacy-import Modal 首次被父設定 Modal 遮擋，Playwright trace 重現後用 Portal 修正，未 force click／增 timeout。審查另補 flat draft ID、未知 V12 artifacts、確認 plan 深複本、空白 migration receipt、root Recovery 匯出範圍及 backup-only fresh／import 中斷；新增測試初次暴露 fresh Recovery 未寫 main，已修正原分支。所有中途結果原檔保留；最終無 skip／retry／放寬 validator。
- **本輪檔案（32）**：
  - 續改（19）：`docs/TOKI_MASTER_SPEC.md`、`src/DevAppEntry.test.tsx`、`src/DevAppEntry.tsx`、`src/V11TeachingPreview.tsx`、`src/auth/AccountDataPreview.tsx`、`src/components/FormalV9DataManagement.tsx`、`src/data/accountSpacesV11.ts`、`src/data/classMigrationV12.ts`、`src/data/initializeFreshV9.ts`、`src/data/recoveryV10.ts`、`src/data/recoveryV11.ts`、`src/data/storageV10.ts`、`src/data/storageV11.test.ts`、`src/data/storageV11.ts`、`src/data/storageV8.ts`、`src/data/storageV9.ts`、`src/formalRuntime.ts`、`src/hooks/useFormalV11Management.account.test.tsx`、`src/hooks/useFormalV11Management.ts`。
  - 新增（13）：`src/TeachingRuntimeWorkspace.tsx`、`src/V12RuntimeBoundary.tsx`、`src/V12UpgradePreview.tsx`、`src/auth/AccountDataV12.test.tsx`、`src/components/V12Upgrade.integration.test.tsx`、`src/data/activationV12.test.ts`、`src/data/activationV12.ts`、`src/data/v12Fence.test.ts`、`src/data/v12Keys.ts`、`src/data/v12Store.ts`、`src/data/v12UpgradePreview.ts`、`src/hooks/useV12LegacyImport.tsx`、`tests/browser/r6-1e-upgrade.spec.ts`。
- **隔離 Preview 與下一步**：原 41760 Dev Server 保持運行，以下兩個 localhost DEV 專用入口只用新的 `toki-r6-1e-fixture:upgrade:`／`ready:` 合成 namespace，不讀寫正式 root、匿名 R6 或 UID 帳戶資料，誤開連結不啟用真實資料：
  - V11 → V12 確認升級：`http://127.0.0.1:41760/aster-timetable/?runtime=v12-upgrade-preview`。勾選 fixture 未排課班級所屬教師 → 檢查資料 → 確認範圍 → 確認升級；原 V11 留存。
  - 已升級 V12：`http://127.0.0.1:41760/aster-timetable/?runtime=v12-ready-preview`。只在該合成空間全空時建立完整 fixture；已有／未完成資料不重設。重整仍驗同一正式 Gate 與 Host。
  - **實際 Google 帳戶日後確認入口**：同 origin 的 `?runtime=formal&account-runtime=1`（本機完整 URL：`http://127.0.0.1:41760/aster-timetable/?runtime=formal&account-runtime=1`）。使用既有 Firebase 專案／UID 登入，核對升級 Modal 的帳戶與班級歸屬；先完成其他分頁未儲存內容，再確認啟用。新帳戶仍先用原首次空間選擇；已有 V12 只驗證開啟。**此入口會依登入身分讀取該實際帳戶資料，與上面兩個合成測試入口不同；尚未由 agent 開啟或 activation。**
  - root 未登入 V11 使用原 `?runtime=formal`，也是確認後才升級；不自動把 root 資料搬至 UID namespace，不用腳本修改 browser storage。未設定／失效 Firebase、無法判定班級 owner、損壞資料或不足儲存額度依原安全流程阻擋並保留證據，不能跳過驗證。正式網站需另獲部署授權，且在原 origin／同 Firebase project 開啟，跨 origin 不會自動搬資料。

---

### 09.31 R6-1F-R1 V12 正式介面 CSS 與資訊排版精修 [PARTIAL；定向技術 PASS、待人工 UI 驗收]

- **基準／保護**：2026-12-30，`C:\Users\user\Developer\aster-timetable-r6-ui`、`dev/toki-r6-ui-development`、HEAD `392ef41cad9dcdbd5961e482b5adf3b21758ed74`；唯讀 preflight 起始 **66 tracked modified＋59 untracked＝125 路徑，staged 0**。467 個來源 bytes／SHA-256 與 Git 清單保存於 ignored `test-results/r6-1f-r1/initial.json`、`before/`；既有資料層、schema、Migration、Host、Persistence、Auth／帳戶隔離及 Runtime Gate 檔案皆相對本輪起點完全相同。既有 R6-1B～R6-1E 未提交成果保留，R6-1D 功能人工接受與歷史 R5／R6-1C-R6 PARTIAL 證據不改寫。
- **A：課表設定刪除區**：標題／次要說明靠左，既有 danger-outline 按鈕靠右；桌面兩欄、560px 以下自然分列，保留原設定區間距、刪除入口、disabled、dirty 與確認行為。
- **B：刪除 Dialog**：重用原 Modal／圖示／按鈕，僅新增可選呈現 class。寬度上限 600px，桌面 body 左右 24px、窄畫面 20px；header／footer 固定，只有 body 在內容過長時捲動。實際影響由原 `ownedDeletion` 取得，全部非零專屬資料及班級刪除數列在中性底的兩欄 definition list（每格名稱左、數量右），窄畫面一欄；共用班級／學校／學制／Project 保留、不明事件、完整備份、不可直接復原、未儲存修改及所有錯誤／阻擋警告均保留。沒有硬編碼數量、刪除類型或改變原子交易；取消／Escape、二次確認、焦點與成功 receipt 原契約保持。
- **C：課程編輯教學資訊**：保留原 `<details open>`，改為進行中章節／上次教學紀錄／下次預計進度三列 label／value、中性底、細分隔與長文字換行。兩個原操作改用共用 secondary-button，沿用 BookOpen／ListChecks 圖示及原 disabled／callback。瀏覽器實測發現 `teaching.overlays` 原先排在 LessonEditor 之前，同 z-index 導致「本堂教學紀錄」被後面的編輯視窗蓋住；只把既有 overlay JSX 排到編輯器之後，沒有改紀錄流程／資料操作／Modal 鍵盤程式。實測開啟、Escape 關閉後仍保留編輯視窗與焦點；另一入口仍前往正確班級進度。
- **D：依班級查閱**：保留班級／科目頁首與兩個既有入口。三項既有數值改為橫向教學摘要，沒有新增統計或改計算；無 assignment 時才顯示「尚未建立課程大綱」／「仍可新增自由文字教學紀錄。」及原選擇入口。最近教學紀錄獨立分區，無資料才顯示「尚無教學紀錄」；下次預計進度獨立 label／value，沒有內容才顯示「尚未填寫」。已有內容仍呈現原單元 Accordion、章節狀態、歷史紀錄與下次計畫；Sidebar、依單元／跨班比較／樹選單／時間軸及課程計畫 Modal 原碼保留。
- **主題／範圍**：只用既有 surface／text／secondary／border／radius token，沒有新增 framework、色塊或 `!important`；未修改全域主題判定／系統 media 規則及方案 D 卡片。深／淺 App 主題與相反 OS 主題分別驗證；本輪新增區域一般文字實際對比皆至少 4.5:1。原有其他 UI（包含既有分頁外觀）不在本輪重設計或全面視覺驗收範圍。
- **修改檔案（11）**：產品呈現 `src/components/TimetableControls.tsx`、`TeachingWorkspaceV11.tsx`、`Modal.tsx`、`src/FormalV9Composition.tsx`（僅 overlay 呈現順序）、`src/styles.css`；調整原排版斷言 `src/components/TeachingWorkspaceV11.grouping.test.tsx`、`TeachingWorkspaceV11.plans.test.tsx`、`TimetableDeletionV11.integration.test.tsx`；新增 `src/components/TeachingLayoutV12.test.tsx`、`tests/browser/r6-1f-r1-layout.spec.ts`；本 Master。無依賴變更。
- **定向驗證**：標準 4-worker Vitest **6 檔 45／45 PASS、0 skipped**（`test-results/r6-1f-r1/targeted-final.json`），含 V12 合成 fixture 的五項資訊／空狀態／原資料不變測試，並保留計畫連動、班級分類、跨班比較及刪除安全測試。集中 Playwright **19／19 PASS、0 unexpected／skipped／flaky**（`test-results/playwright/r6-1f-r1-final/results.json`）：本輪 8 案深淺／桌面／390px／長文字與長刪除摘要、固定 footer、details 收闔、兩操作／Escape／焦點、無大綱無紀錄與已有資料；另保留 5 案刪除取消／備份失敗／stale／不明引用／整體刪除與重載、6 案既有 V12 正式 composition 的匯入匯出／確認升級／故障／班級隔離刪除。所有 browser context 使用獨立合成 namespace；正式與其他帳戶 sentinel 不變。TypeScript（`tsc -b`）、build、lint（僅排除 ignored test-results／artifacts 原始碼副本）、tracked／新增檔 diff check PASS；保留既有 >500 kB bundle 提醒，沒有調高門檻／timeout／retry 或略過有效案例。
- **中途結果與修正**：原測試因段落改成 label／value 而找不到連續文字，更新呈現斷言、保留原資料／安全斷言。新測試曾選到 B 週沒有授課的日期、以非唯一章節文字查詢、誤寫保留說明文字及測試區域變數，已修正 fixture 日期／定位。首次 Playwright 真正重現上列 overlay 遮擋，調整呈現順序後通過，沒有 force click。對比 helper 初次未正確解析既有 `color-mix()` 的 sRGB／alpha，修正為瀏覽器 Canvas 解色與背景合成後驗證，沒有為假警示改全域 token。所有初次與中途 JSON／trace 留在原目錄。
- **實際截圖**：`test-results/r6-1f-r1/screenshots/` 共 12 張，均為 Chromium 實際擷取，沒有生成或合成畫面；四項桌面深／淺各一，另保留刪除 Dialog／教學空狀態的 390px 深／淺截圖。本輪未收到使用者提及的四張原始參考圖片，依 A–E 明確文字需求完成，沒有宣稱已比對原圖。

| 修正 | 淺色實際截圖 | 深色實際截圖 |
|---|---|---|
| 課表設定刪除區 | `01-timetable-settings-light.png` | `01-timetable-settings-dark.png` |
| 刪除確認 Dialog | `02-delete-dialog-light.png` | `02-delete-dialog-dark.png` |
| 課程編輯教學資訊 | `03-lesson-teaching-light.png` | `03-lesson-teaching-dark.png` |
| 教學進度空狀態 | `04-progress-empty-light.png` | `04-progress-empty-dark.png` |

- **Preview／待人工**：41760 Dev Server 持續運行；安全 V12 隔離入口 `http://127.0.0.1:41760/aster-timetable/?runtime=v12-ready-preview`，只讀寫既有 `toki-r6-1e-fixture:ready:` 合成空間，不重設已存在資料、不會因誤開而 activation 真實帳戶。Playwright 長文字／空資料 fixture 只存在自動化隔離 context；手動入口沿用原 fixture，可選實際任課但未關聯大綱的班級檢查空狀態。請人工確認四項視覺層級、字體間距、深／淺及窄畫面、長內容捲動與 footer、教學資訊收闔／兩操作、已有與無資料呈現。UI／UX 與人工操作尚未由使用者驗收，不能記為 PASS；本輪整體 PARTIAL、技術項目 PASS。沒有 Computer Use、真實 Google 登入或真實課表刪除、完整歷史回歸、R5 重診、Commit／Push／部署或 Drive。完成後等待人工驗收。

---

### 09.32 R6-1F-R2 科目、課程計畫與教學進度關聯整合 [PARTIAL；V12 可行部分完成、待人工驗收]

- **本輪核准的邊界**：使用者明確選擇「採用，先完成 V12 可安全支援部分」。完成已啟用科目選擇、有效任課班級、無引用計畫改科目及安全科目／計畫刪除；已有班級配置／歷史的原計畫直接改科目、永久刪科目但保留計畫暫不實作，Dialog 顯示阻擋原因，保留所有資料。不得據此自動升 V13、修改真實帳戶資料或解除歷史關聯。
- **唯讀 preflight／保護**：`C:\Users\user\Developer\aster-timetable-r6-ui`、分支 `dev/toki-r6-ui-development`、HEAD `392ef41cad9dcdbd5961e482b5adf3b21758ed74`；起始 **67 tracked modified＋61 untracked＝128 路徑，staged 0**。456 個來源／測試／規格檔 bytes／SHA-256 與 Git 清單保存於 ignored `test-results/r6-1f-r2/initial.json`、`before/`。保護核對見 `preservation.json`；原 R6-1F-R1 元件及其 CSS 完整保留，CSS 僅追加本輪科目標題與新 Dialog 的局部規則，沒有重做既有 UI。
- **可重現的程式根因**：原 `TeachingOutlineModalV11` 將清單、新計畫、適用班級及 assign 全固定為開啟入口的 `scope.subjectId`，沒有科目選擇；原適用班級只呼叫 `teachingScopeV11`，其契約是同教師／班級／科目／學制配置有效，**不是班級實際任教關係**，所以同一學制所有班級都可能被錯選配置到入口科目。新增 Host 測試證實「803 只任教地理，但舊 helper 仍接受地球科學 scope」；新建立／套用路徑拒絕此錯誤。原 Sidebar 的 classId＋subjectId 選取與分組並非按年級或名稱推測；`selectTeachingClassPairsV11` 會正確保留固定課、OneOff、替代及明確配置／歷史 scope，故已錯存的地球科學配置也會被讀出，不能把所有歷史關聯都判成殘留。**未讀取真實帳戶 raw，因此不能宣稱已確認使用者 803 的持久化 subjectId 或已修復該帳戶；此項由合成資料重現程式路徑，與真實資料判定分開。**
- **共同關聯來源／Sidebar**：將既有穩定 ID、學期／有效課堂及歷史保護 selector 原樣集中到 `teachingClassRelationsV11`，原 presentation export 相容；新增 enabled subject 與明確 pair 檢查供計畫選項和 Host 共用，不建立第二套目錄。只有目前 Project／Timetable 已配置啟用的 Subject 可供新建／修正選擇；科目欄位必填，可預填入口科目，切換即清除暫時班級與確認。適用班級只列所選 Subject 的實際或合法明確關聯，不能以學制全班級交叉組合；未排課但有配置／歷史 scope 仍保留。教學 Sidebar 維持既有分組與 pair identity；計畫 Sidebar 新增科目標題，形成科目→計畫→單元→章節，舊收闔／排序／返回及右側編輯流程保留。暫停啟用的科目若仍有計畫，左側仍保留計畫供檢視，不把它冒充已啟用科目選項。
- **計畫寫入／即時更新**：新建與教師明確選定的班級配置經 `createScopedOutline` 同一 Host／備份／revision transaction／receipt 完成；沒有選班級則只保存獨立計畫，不偷偷配置其他班級。選既有計畫的套用經 `assignTeachingOutlines` 再驗任課 pair，保留原配置預覽／確認及歷史。新計畫與既有計畫共享內容模式不變，同科多計畫及同班多科合法，各班實際紀錄／分鐘／狀態保持獨立。教學工作區、比較／樹選單、時間軸、紀錄與課程摘要原本均按 subjectId scope 查閱，未改名代替關聯；定向案例驗 803・地理、911 兩科獨立、立即更新與 reload。
- **無引用計畫安全改科目**：`changeOutlineSubjectV12` 僅允許 V12、同 Project／Timetable 的已啟用目標 Subject、精確 expected outline 與確認，並重用所有配置（含歷史）、紀錄、狀態、時間群組、修復證據及封存保護。有任一引用即阻擋，不靜默改 assignment／record scope。成功保留原 outline ID、revision／單元章節 ID 與內容；科目、名稱及可選的內容 revision 在 `saveLinkedOutline` 一次寫入，不分段保存。專屬 `change-outline-subject` guard 精確限制目標計畫及其合法新內容版本，其他資料不變；一般 update 的原 subject immutable guard 未放寬。
- **刪除科目與計畫**：有計畫時沿用 Modal 顯示全部受影響名稱及「保留課程計畫／一併刪除課程計畫／取消」。依本輪使用者核准，保留按鈕顯示 V12 不支援的明確原因、不寫入、不假裝成功；取消／Escape 原資料不變。一併刪除逐計畫重用既有未引用計畫刪除保護，再沿原 Subject guard 檢查科目配置、固定課所有版本、異動、OneOff 與進度，最後驗完整 V12 引用。所有候選變更只在記憶體組合，`delete-subject-outlines` 在**一次**既有 Host transaction 中完整備份、CAS、驗證與 receipt；不是 UI 逐一刪除。影響確認綁精確全文件 raw，其他分頁變動即拒絕。備份失敗不寫入，candidate 後中斷保留證據並走原明確 Recovery，未取得 receipt 不顯示成功。無引用科目仍須先依既有操作解除學制配置，不能從本輪授權推定可刪固定課或歷史。單純停用／取消勾選不刪計畫；刪除計畫不改科目或啟用配置。
- **V12 限制與最小未授權方案**：`types/v11.ts` 的 CourseOutline 必填 subjectId，validator `validAssignment` 要求配置 subjectId 與 outline 相同；Subject／outline 無封存／脫離欄位，outline 也不能引用已不存在的 Subject。因此目前不能原地改已引用計畫的科目而保留合法舊配置，更不能物理刪 Subject 並保留其計畫。後續若需完整支援，最小方向為：① Subject 明確的封存／tombstone 生命週期，保留 ID 與合法歷史引用並從啟用目錄排除，UI 必須稱封存而非偽稱永久刪除；② 計畫科目歸屬版本／不可變歷史引用契約，使原 assignment／record 繼續指向原科目，新現行內容另有明確科目身分。這涉及 schema／validator／safe-update／migration 語意，須另核准具體契約，**本輪沒有新增欄位、回填或遷移**。不得以名稱／章節內容判斷應改到哪一科，也不以自動複製／解除歷史配置當作已修正。
- **既有錯存資料的操作方式**：先在現有計畫清單選定穩定 plan ID，教師從新科目下拉明確指定真實科目，再儲存；無配置／歷史引用者可保持原 ID 安全修正。若原計畫已有任何班級配置（即使沒有教學紀錄）、歷史或修復引用，顯示阻擋並保留輸入／原資料，等待上述契約後續決策；不批次猜測修復、不靜默重新關聯。因此真實帳戶中已錯存的班級配置**可能仍顯示原科目，尚不能宣稱全部修復**。
- **資料契約與安全相容**：canonical schemaVersion 仍 12；V11／V12 schema validator、types、Migration、Auth、帳戶隔離、正式 Runtime Gate 判定及原 keys 不變。只在原 storage evidence operation 白名單加入上述兩種受 guard 的操作，沿用原完整備份、readback、鎖、revision、receipt、Recovery 與高風險證據保護，不建立新 Host／persistence 架構。舊 reader 不識別新 operation 仍 fail closed。`formalRuntime.ts` 本輪只增加 optional Host Port 型別 capability，Gate 執行程式碼完全相同。
- **修改檔案（16）**：續改本 Master、`src/components/TeachingOutlineModalV11.tsx`、`CourseResourceManager.tsx`、`TeachingWorkspaceV11.grouping.test.tsx`、`src/data/teachingPresentationV11.ts`、`teachingHostV11.ts`、`storageV11.ts`、`src/hooks/useFormalV11Management.ts`、`useFormalSubjectManagementV9Adapter.ts`、`src/formalRuntime.ts`（型別）、`src/styles.css`；新增 `src/data/teachingClassRelationsV11.ts`、`subjectPlansV12.ts`、`subjectPlansV12.test.ts`、`src/test/subjectPlansFixtureV12.ts`、`tests/browser/r6-1f-r2-subject-plans.spec.ts`。無新依賴。
- **定向驗證**：Vitest **12 檔 111／112 PASS、1 FAIL、0 skipped**（`test-results/r6-1f-r2/targeted-final-verified.json`）；本輪新增核心 **15／15 PASS**，涵蓋啟用／其他教師排除、任課關係、同班兩科計畫／統計隔離、錯誤交叉組合拒絕、保留 ID 改科目、歷史阻擋、plan／Subject 刪除、備份失敗／過期確認、兩種新操作 candidate 後中斷及原 Recovery 完成。另含既有計畫連動／節數雙向／刪除、比較、R1 資訊排版及 storage 安全。唯一 FAIL 為 `outlineLinkingV11.test.ts` 的實際舊 reader bundle harness：載入 frozen 舊 validator，卻混入現行 management／timetable deletion，後兩者要求舊 validator 不存在的 `isCompatibleTeachingData` export；非執行中的本輪資料失敗。用本輪**起始快照**＋相同 frozen Git 來源重建，完整重現相同兩個 export 錯誤（`legacy-baseline.mjs`／`.json`），沒有改舊 helper、跳過斷言或宣稱 PASS。依範圍不展開歷史診斷，結果維持 PARTIAL。
- **瀏覽器與必要檢查**：集中 Playwright **15／15 PASS，0 unexpected／skipped／flaky**（`test-results/playwright/r6-1f-r2-final/results.json`）：4 個 V12 新流程涵蓋地理／地球科學、科目與班級切換清空、分組、即時保存、歷史／同名 ID 保護、Subject plan Dialog／取消／Escape、停用保留、390px footer、原子刪除／reload／正式 sentinel；另保留 5 個課表刪除安全與 6 個正式 V12 composition／升級／匯入匯出／故障案例。TypeScript、build、lint（僅排除 ignored test-results／artifacts 證據副本）與 tracked／新檔 diff check PASS；保留原 >500 kB bundle 警告。初次 fixture 出現不合法 DataOrigin／額外 catalogKey，修正 fixture 而未放寬 validator；新增測試曾用不正確 selector／測試 Recovery Port，已對齊實際語意，初次及中途失敗 JSON／trace 原檔保留。沒有全歷史矩陣、Computer Use、真實 Google 登入、真實帳戶讀寫或 R5 重診。
- **Preview／人工驗收**：41760 Dev Server 保持運行；`http://127.0.0.1:41760/aster-timetable/?runtime=v12-ready-preview`（頁面與更新計畫模組 HTTP 200）。沿用既有安全合成 namespace，不重設已存在資料；地理／地球科學專用 fixture 僅在自動化獨立 browser context 匯入，手動入口仍是原合成資料，不代表使用者真實帳戶修復。請人工確認科目下拉與預填、切換後有效班級、科目→計畫→單元→章節、同班不同科目與原分頁／摘要、未引用計畫修正、歷史阻擋、停用保留、科目刪除三個操作及失敗保護。使用者保留最終 UI／UX 與真實資料修復驗收權。沒有 Commit／Push／部署、V13 或 Drive；既有 R1 截圖與 R5 PARTIAL 證據保留，完成後等待人工驗收。

---

### 09.33 R6-1F-R3 科目重新關聯、科目封存 [PARTIAL；V12 契約反證／唯讀預檢完成，V13 候選待核准]

**產品決策與實作界線**：使用者正式核准已配置／具有歷史資料的計畫安全重新關聯，以及刪科目時保留計畫、將必要引用封存。這取代 R2「產品行為暫不支援」的決策，但**不構成 V13 契約、正式 key、migration 或真實帳戶 activation 授權**。附件 §A／§H 明定不足時須提出 V13 方案，另行核准升級流程；不能只修改 guard、偽稱封存已實作，或把尚未完成的 803 修復記為 PASS。

- **唯讀 preflight／保護**：`C:\Users\user\Developer\aster-timetable-r6-ui`，`dev/toki-r6-ui-development`，HEAD `392ef41cad9dcdbd5961e482b5adf3b21758ed74`；起始 **68 tracked modified＋66 untracked＝134 路徑、staged 0**。461 個原來源／測試／規格檔的 bytes／SHA-256 與 Git 清單保存於 ignored `test-results/r6-1f-r3/initial.json`、`before/`。本輪不 reset／clean／restore／stash，不改舊測試、R1 UI/CSS、Auth、帳戶隔離、Host、Persistence、Runtime Gate、schema／key 或任何真實 storage。R2 舊 reader build 失敗與原證據保留，不重跑或重標 PASS。

#### 09.33.1 V12 能力與必要性證據（目前程式事實）

| 需求 | V12 證據 | 結論 |
|---|---|---|
| 現行計畫科目 | `types/v11.ts` CourseOutline 必填單一 `subjectId` | 可表達現行單一科目 |
| 原計畫歷史科目／配置 | `validators/v11.ts:90` validAssignment 要求所有配置的 Subject 等於 outline **目前** Subject；同檔 safe-update 固定 assignment scope 與 outline subject | 改 metadata 會使舊配置無效；重寫舊配置又破壞不可變及歷史 session scope |
| 已封存但保留歷史的 Subject | `validators/v9.ts` validSubject 採欄位白名單，沒有 lifecycle；科目取消勾選只刪 TeachingUnitSubject | 無法區分暫停配置與正式封存；有歷史 scope 時移除配置會使 `validScope` 失效 |
| 保留但暫無現行科目的計畫 | `validators/v11.ts:132` outline 必須引用同教師的現存 Subject，沒有 nullable binding 或 detached 狀態 | 刪 Subject、設 null、追加任意 archived 欄位都不是合法 V12 |
| 歷史內容／分鐘／章節 | Session／Group 綁 Subject／assignment／revision；immutable snapshot 及 allocation history 仍有效 | 可以原樣保存，不能因此自動改科目或從新現行選項推回歷史 |

- 新測試用真正 validator 證實上述拒絕，不是只測 R2 的 UI 阻擋：已配置但沒有教學紀錄的計畫直接改 Subject 即不合法；有紀錄時重寫 assignment Subject 也破壞 session 引用；刪除 Subject、增加 archivedAt、將計畫 subjectId 設 null、移除歷史需要的配置皆遭拒絕。V12 有 receipt／備份原文不等於具有可供產品穩定查閱的科目歷史／封存生命週期，不以 backup key 另建第二套資料目錄。

#### 09.33.2 已獨立完成：唯讀影響預檢

- 新增 `inspectPlanSubjectChangeV12`：驗完整 V12、Project／Timetable／plan ID 與目標已啟用 Subject；依目前明確任課關聯列出目前／未來配置的有效日期、可以重新配置的班級、不得自動帶入的班級及其他合法目標計畫衝突。輸出所有來源配置 ID、須保存的 session／state／time-group ID，包含時間分配歷史引用；不產生候選 document、mutation、授權 token 或 storage 寫入。
- 新增 `inspectSubjectArchiveV12`：列出 Subject 的計畫 ID／名稱、配置及課程／歷史引用，明確回報 V12 不具封存能力。這是**唯讀預檢，不是封存實作**。現有 UI 沒有接入假的成功按鈕，沒有改已接受的 Modal／Sidebar／樣式。
- 合成 fixture 在記憶體明確建立「803 只有地理任課、計畫錯配地球科學」及同計畫多班，預檢依 ID 得出 803／911 可轉地理、沒有地理任課關係的班級不可帶入；另驗有歷史及合法目標計畫衝突。不是硬編碼產品規則，不處理真實帳戶，不因班級／計畫改名而改變結果。預檢前後完整原 JSON、原歷史 Subject、內容／備註／下次進度、章節引用、授課快照及統計不變。

#### 09.33.3 最小 V13 候選（待核准，尚未新增正式型別或 schema）

以下是可審查的契約提案，**不是已實作的 V13 宣告**；核心新增三項概念，既有 plan／revision／chapter／unit／Class／Lesson／Session／Group ID 均保留。

1. **Subject 封存生命週期**：Subject 加可選 `archivedAt`（ISO 時間）。未填代表未封存，是否勾選仍由原 TeachingUnitSubject 決定；兩者不能互代。封存後保留 Subject ID／Project／Timetable、當時名稱／簡稱／色彩／適用學制及必要配置引用；所有現行 catalog、課程／計畫／紀錄新增選項及寫入 validator 拒絕封存科目，歷史 validator 仍接受合法舊引用。原配置保留作歷史依據，但不再是可用現行配置；不單靠 UI 隱藏。封存科目的歷史 metadata 不再由一般編輯覆寫。
2. **不可變計畫科目 binding**：新增 append-only `outlineSubjectBindings`。每列至少有 `id`、`outlineId`、`subjectId: string | null`、`previousBindingId: string | null`、`effectiveFrom: YYYY-MM-DD | null`、`createdAt`；null Subject 表示保留計畫但暫無有效科目。`effectiveFrom:null` 只用於 migration 的基線列，避免臆造過去授課日期；後續變更須明列並確認生效日期，同日多次變更以唯一前驅鏈與提交順序區分。CourseOutline 以 `currentSubjectBindingId` **取代**單一可變 `subjectId`，避免兩個現行欄位互相矛盾。每個計畫僅一條有效線性鏈，舊 binding 不修改／刪除，當前 pointer 必須指向該計畫最後已提交的 binding。
3. **配置綁歷史 binding**：ClassOutlineAssignment 加必填 immutable `subjectBindingId`，其既有 Subject／Project／Timetable 必須與該非空 binding 的 Subject／plan 一致；不再強迫歷史配置等於計畫目前的科目。舊 assignment ID／scope／日期與 revision 引用不重寫。現行配置要求 binding 為計畫當前、Subject 有效且在有效期間；歷史查閱則仍按原 assignment binding／revision。重新關聯時只 append 新 binding 與新合法目標配置；原配置停止成為現行選項，但仍供舊紀錄／狀態／時間分配引用，不靠刪除歷史達成修正。

**生效與引用規則**：操作日期由既有學期／有效日期語意取得，確認 Dialog 必須明列每班原生效期間、將停止的現行關聯與新配置期間；不得將未揭露的回溯日期作為提交範圍。其他計畫已佔用目標科目期間時整筆阻擋，不擅自解除它。計畫內容 revision 與科目 binding 為不同生命週期，改科目不複製／重新編號章節；舊紀錄引用舊 assignment／revision，不跟隨 mutable 現行 pointer。既有分鐘與歷史節數只按原 Group snapshot／allocation 計一次，不把分鐘複製至新 Subject；不再屬現行計畫的歷史章節仍依原未分配／歷史保留規則查閱。

**封存與重新關聯操作**：保留計畫時，Subject 封存、計畫 append null binding／更新 pointer、現行配置失效在同一既有 Host transaction 完成。有效課程／異動等非本次授權的引用仍依安全規則阻擋，不能連帶刪課。暫時取消勾選不封存 Subject、不新增 null binding、不刪計畫。後續在同一科目下拉選擇有效 Subject、檢視實際班級變更、確認後 append 新 binding；無有效任課關係的原班級不帶入。單刪計畫不修改任何 Subject 狀態；一併刪計畫仍逐一驗引用並整筆提交。

**最小 UI**：沿用目前科目下拉、直接儲存、右上關閉與 R1 Dialog。已配置／有歷史改科目時顯示計畫名、原／新科目、各班實際配置變更與歷史保留說明，只有「取消／確認變更科目」。刪科目改為兩個單選選項，預設「保留課程計畫」，底部只有取消／確認刪除科目。保留計畫沿用現有 Sidebar 的原科目標題查閱，既有科目下拉以原 placeholder 表示尚未關聯；不加「封存計畫」專屬新分組或新管理頁。教學進度 Sidebar 只用現行任課／binding，不由已退役配置或歷史快照生成新現行選項；時間軸／歷史紀錄仍以獨立的歷史讀取範圍顯示原 Subject，不能因現行目錄排除封存 Subject 而丟失查閱。

#### 09.33.4 V12 → V13 migration、rollback 與帳戶方案（待另行核准實作）

- **無猜測 mapping**：每份有效 V12 計畫建立一個新 baseline binding，Subject 直接取原穩定 subjectId；其全部原 assignment 指向該 binding。Subject 初始全部未封存，原勾選配置、名稱色彩及全部 ID／歷史／內容不變；不能把未勾選誤認為已封存。manifest 明列 outline→binding、assignment→binding；只用 ID，不依名稱推斷 803 應改哪一科。V12 原本沒有的更早科目史不從名稱重建，原證據原文仍保留。
- **完整性證明**：候選只新增 Subject lifecycle 與 binding／foreign-key metadata；移除新欄位、由 baseline binding 還原原 outline.subjectId 後，必須精確重建完整來源 V12 JSON。另比較兩科／兩教師的授課分鐘、標準長度、歷史節數、session 內容、所有 revision／單元章節、audit／allocation／time history、顏色及現有偏好／草稿／備份／Recovery entries。既有 Subject／plan／Class ID 不變，不自動套用新現行配置到歷史。
- **單一 Host／namespace**：保留原 UID＋Firebase project namespace、lease／generation／revision 與 Web Lock。每個未登入／帳戶 A／B／離線空間分別 prepare，plan 綁精確來源 owner、namespace、raw／metadata／revision 與所有 entries；不搬移或合併帳戶。未來 V13 Port 只為原 Host 作版本／key routing，不建立第二套 writer 或持久化引擎。所有新欄位在 V13 validator／mutation／import／Recovery 一致驗證；V11／V12 舊 reader 契約保持嚴格。
- **候選 key（尚未實作／寫入）**：僅在核准後於同一 namespace 新增 `aster-timetable-data-v13`、`aster-timetable-data-v13-activation-v1`、`toki-v13-evidence:`、`toki-v13-resolution:`、`toki-v13-teaching-local:` 與受保護 upgrade journal；原 V12 key 與所有來源 entries 保留，不改名／覆寫／刪除。新帳戶／已 V13 空間與 V12 來源應分別初始化／驗證，不能重複 migration。
- **安全 activation**：核對當前 namespace → 驗完整 V12 → 計算候選與映射 → 教師檢視並確認 → 鎖內重驗身分／revision／完整 entries → 完整來源備份＋readback → 原 Host 寫獨立 V13 candidate → 驗 schema／引用／逆投影及統計 → 正式 receipt＋ready journal → 卸載舊 Host／監聽後掛唯一 V13 Host。任何 invalid candidate、備份／persistence 失敗、stale、重複提交、帳戶切換或中斷都不得掛不完整 V13；中斷保留證據，重開後經明確 Recovery 確認，不能自動部分 migration。
- **舊 writer fence**：核准後需要最小版本 Gate／writer 檢查，V13 已準備／啟用時同 namespace 的 V12 舊寫入不能競爭；舊非合作分頁仍須先完成未儲存內容並關閉，來源一旦變動即拒絕 activation。沒有「先啟用再補 guard」的空窗。
- **rollback／Recovery**：升級前失敗繼續保留原 V12；未完成 V13 由精確原 plan／evidence 復原，不換其他來源。僅在 V13 尚未有後續業務寫入、target expected 仍等於初始 receipt 時，可經確認保存完整 V13 證據並回到原 V12，不能刪新資料。若已重新關聯／封存，V12 無法無損表示新語意，不允許直接降版；先完整匯出保護新狀態，使用 V13 Recovery 或另行核准轉換，不默默丟棄 binding／封存狀態。
- **Import／Export／草稿**：V13 原生 JSON 保留 binding／封存／所有歷史；V12 匯入先同帳戶 ownership 與來源驗證、在候選完成上述升級，再走原預覽／替換確認。不可匯回 V12 writer。原來源草稿／偏好完整保留，過期草稿依原精確 base／digest 保護，不因科目重新關聯而自動套用；失效現行 class＋subject 選取安全清除，歷史查閱仍可按原 ID 讀取。

#### 09.33.5 本輪驗證、交付與下一步

- **已實作檔案**：新增 `src/data/planSubjectChangePreflightV12.ts`、`src/data/planSubjectChangePreflightV12.test.ts`；只續改本 Master。沒有正式 schema／型別／key／writer／UI 變更。預檢尚未掛入產品操作，不宣稱 R3 重新關聯／封存已可使用。
- **實際測試狀態**：新契約／預檢 **10／10 PASS**（`test-results/r6-1f-r3/contract-initial.json`）。首次完整定向與其他工具同時執行為 **53／55、2 FAIL**（`targeted-final.json`），兩案回報 STACK_TRACE_ERROR；首次既有 V12 集中 Playwright **0／4、4 timeout**（`test-results/playwright/r6-1f-r3-v12-baseline/results.json`）。失敗與 trace 保留，未增加 timeout／retry、未 skip，原因未證實，不能僅憑重驗推定為 infrastructure-only。其他作業結束後，依原 4-worker／timeout、相同案例與斷言分開重驗：Vitest **55／55 PASS、0 skipped**（`targeted-separated.json`），集中既有 V12 Playwright **4／4 PASS、0 unexpected／skipped／flaky**（`test-results/playwright/r6-1f-r3-v12-separated/results.json`）。沒有更動產品碼／測試、增加 timeout／retry 或略過案例；通過重驗不構成初次失敗的根因證明，首次結果仍保留，不能當作 R3 新功能已通過。TypeScript／build、lint 及 tracked／新增檔 diff check 通過；保留原 >500 kB bundle 提醒。
- **R3 核心驗收尚未執行**：已有歷史計畫真正換科目、科目封存／null binding、封存計畫重新關聯、V13 匯入匯出／migration／帳戶 A/B／中斷／rollback 等均屬未核准新契約實作，沒有列為 PASS。合成 803 只完成目前 V12 錯配的重現與影響預檢，沒有改真實資料或偽造已修復畫面。R2 舊 reader build 失敗保留原 PARTIAL，不在本輪重診。
- **V12 ready Preview**：`http://127.0.0.1:41760/aster-timetable/?runtime=v12-ready-preview`。沿用原隔離 namespace 與資料，不重設或 activation 真實帳戶；本輪保持伺服器，頁面只供原 V12 安全能力與 UI 驗收，**不是尚未實作的 V13 功能入口**。原 R1 截圖／R2 各次測試證據保留。
- **待使用者核准**：審查 §09.33.3–09.33.4 的最小 V13 契約與隔離技術實作／遷移流程範圍。產品兩項行為已接受，不重問是否需要功能；需要的是資料契約及版本升級授權。核准前不新增 version／正式 key、不用腳本操作真實 browser storage。真實帳戶 activation、Commit／Push／部署及 Drive 仍需各自另行授權；本輪全部未執行。

---

### 09.34 R6-1F-R3A+B V13 科目封存、計畫重新關聯與正式版本整合 [PASS：契約、功能與隔離技術驗證；人工驗收待執行]

**本輪授權與歷史界線**：使用者已明確核准 §09.33 的 V13 契約、核心實作、科目封存、計畫重新關聯、V12→V13 migration 及正式 Runtime／Host／Recovery 接線，集中完成 R3A+B；不再停在 V12 能力反證。§09.33 及附件 A/H 當時的 PARTIAL／待核准紀錄保留作歷史，本節記錄後續核准與實作。**真實帳戶 activation 尚未授權、未執行；Google 真實登入、本輪 UI/UX 人工驗收不列 PASS。** 歷史 R5、R6-1C-R6 及 R2 舊 reader 失敗證據原樣保留，不重新診斷或重新標示。

#### 09.34.1 Git preflight 與既有工作保護

- Worktree：`C:\Users\user\Developer\aster-timetable-r6-ui`；branch `dev/toki-r6-ui-development`；HEAD `392ef41cad9dcdbd5961e482b5adf3b21758ed74`。
- 起始 **68 tracked modified＋68 untracked＝136 路徑，staged 0**；唯讀 diff check 無錯誤。463 個既有來源／測試／規格檔的 bytes、SHA-256 與完整起始 Git 清單保存於 ignored `test-results/r6-1f-r3ab/initial.json`、`before/`。
- 不 reset／clean／restore／stash；不 Commit／Push／部署／Drive 同步。不修改 Firebase adapter、登入流程或帳戶 UI；帳戶空間僅增加 V13 版本路由與既有 lease 相容。既有 `styles.css`、Sidebar、PreviewAccount、Firebase adapter 的起始 bytes 保持一致。最後逐檔保留檢查與本輪修改清單見 `test-results/r6-1f-r3ab/final-audit.json`。

#### 09.34.2 正式 V13 契約與最小語意修訂

| 項目 | 已實作契約 |
|---|---|
| Subject lifecycle | 可選 ISO `archivedAt`；未啟用仍由 TeachingUnitSubject 表示，與封存不同。封存後 Subject identity、名稱、簡稱、色碼及歷史必要配置保留，一般寫入不能改寫封存 metadata 或建立新的課程／配置／紀錄引用。 |
| 不可變科目 binding | 必填 `outlineSubjectBindings`；列含 `id`、`outlineId`、nullable `subjectId`、nullable `previousBindingId`、nullable `effectiveFrom`、`createdAt`。每計畫單一線性鏈，唯一且同教師的引用，禁止分岔與一般操作改寫既有列。 |
| 現行計畫指標 | V13 CourseOutline 必填 `currentSubjectBindingId`，只能指向本計畫最後 binding；最後 Subject 非 null 時必須未封存。所有現行科目查詢使用共用 resolver。 |
| 歷史配置 | V13 ClassOutlineAssignment 必填 immutable `subjectBindingId`；配置的原 Subject 必須與該 binding 一致，無須等於現行 pointer。保留舊 ID、scope、期間與 revision，重複同日改科目以線性鏈、實際提交順序區分。 |
| 暫無科目的保留計畫 | 最新 binding 的 Subject 為 null；plan/name/nodes/order/plannedLessons/note/revisions 與歷史列完整保留，不作現行任課計畫。 |

**與 §09.33 提案的最小實作差異**：保留 `CourseOutline.subjectId` 為**不可變的原始來源錨點**，不再代表現行科目；避免為所有歷史 scope 與刪除授權重寫來源欄位。`currentSubjectBindingId` 是 V13 唯一現行科目權威，不能以原始 subjectId 推回現行科目。這沒有第二個可變現行欄位，保留已核准的語意；對應型別、validator、resolver、mutation 與定向測試同步調整。一般 V11/V12 reader 仍維持各自版本限制，不接受 V13 偽裝資料。

#### 09.34.3 計畫重新關聯與科目封存

- 沿用既有科目下拉、直接儲存、計畫 Sidebar、單元收闔與編輯區。保留計畫在**原科目分組標題**下可查閱／改內容；沒有新增管理頁、封存分組或另一個入口。無現行班級時，既有空狀態仍提供同一「學期課程計畫」操作。
- V13 重新關聯先重用 `inspectPlanSubjectChangeV12` 做完整唯讀預檢：已啟用目標科目、Project／Timetable、穩定 plan/class/subject ID、有效任課關係、原期間／目標期間、合法重配、不得帶入的班級、配置衝突與保留歷史 ID。**不依名稱、年級或章節內容猜科目。**
- 無配置／歷史影響時直接儲存；有影響才出現既有樣式「確認變更科目」，列原／新科目、班級、原／目標期間、衝突與歷史保留範圍。取消保留編輯；衝突整筆阻擋。確認後 append 新 binding 與合法新配置，舊配置與歷史完全保留。名稱／內容 revision 可與重新關聯共用一筆 Host transaction。
- 科目刪除確認列出現行及歷史相關計畫；radio 預設「保留課程計畫」，另可選「一併刪除課程計畫」，保留取消／確認。保留時同筆交易封存 Subject、append null bindings／更新 pointers，停止現行關聯但不改寫舊配置。有效／未來固定課、單日課或異動引用仍阻擋，不連帶刪課。
- 一併刪計畫仍須逐一無班級、教學或歷史引用，並通過原 Subject 刪除 guard；**曾引用該科目、目前已屬其他科目或待重新關聯的計畫會阻擋永久刪除，不能被連帶刪除**。刪除原本重新關聯過的合法未引用計畫時，授權使用其不可變來源 identity。刪計畫不封存／停用／刪 Subject；取消勾選不封存或刪計畫。
- 所有結構操作沿用單一 `createTeachingHostV11`、既有完整操作前備份、Web Lock、revision/CAS、validation、readback、receipt。新操作名稱為 `relink-outline-subject`、`archive-subject`；沒有第二套正式 Host／持久化引擎。備份、舊 revision 或寫入驗證失敗不顯示成功，保留編輯內容與故障證據。

#### 09.34.4 現行／歷史查詢及 803 合成證據

- V13 教學 Sidebar 使用當前教師有效 Lesson／明確現行 assignment 的 class+subject identity；歷史 session/state/group 不再復活錯誤舊分類。班級選取保留 Subject 身分；計畫、比較及新增紀錄章節使用 binding resolver。歷史時間軸的科目／班級與章節選項則依原歷史配置／revision，封存 Subject 仍顯示原名稱與顏色。
- 803 合成來源明確建立：實際地理任課、錯誤地球科學計畫配置、地球科學原紀錄 35 分鐘，以及獨立地理紀錄 50 分鐘。Migration **保留錯誤來源**；教師經正式 Modal 重新關聯後，現行 803 僅進地理分類，顯示原計畫內容；地球科學歷史仍 35 分鐘，地理仍 50 分鐘，不複製或遺失 Group 時間。
- 多班共用計畫仍單一 identity；各班／科目紀錄與統計分離。切回現行查閱時失效選取安全清除；時間軸保留合法歷史篩選。普通跨分頁 revision／偏好事件由已掛載 Host 處理，不因版本邊界重新檢查就卸載未儲存編輯；舊 snapshot 提交會拒絕且保留輸入。

#### 09.34.5 Migration、Runtime 與帳戶空間

- `migrateV12ToV13` 只接受完整合法 V12；每計畫建立一個依**原實際 subjectId**的 baseline binding（`effectiveFrom:null`），保留全部原 ID；舊配置加對應 binding ID。逆投影移除新契約欄位後，必須與**完整原 V12 JSON 完全一致**；涵蓋 Project、教師課表、學校／學制／班級、科目／色彩、所有課程／異動／活動、計畫／節數、紀錄／快照／統計、警告與其他原資料。不猜測或自動修正 803 語意。
- 正式版本 key 為 `aster-timetable-data-v13`、`aster-timetable-data-v13-activation-v1`、`toki-v13-evidence:`、`toki-v13-resolution:`、`toki-v13-teaching-local:`、`toki-v13-upgrade-v1`；同一 namespace 中 V11/V12 原始 keys、備份及 Recovery bytes 不覆寫、不刪除。V13 Port 只作既有 Host 的版本 key routing，revision transaction 仍單一有效 Host。
- Prepare 在記憶體建立完整來源 manifest、mapping、候選與 digest；確認 activation 後，**第一次寫入候選前**先寫完整來源／local payload／候選的保護 journal 並驗 readback。在來源 namespace 與 V12 transaction locks 下重驗 owner、source revision、完整來源 entries、候選與逆投影；初始化／匯入仍走原 Host，驗候選及 local payload，再驗 receipt、ready journal，才掛 V13。
- Runtime 優先偵測 V13；未知／缺失／損壞證據 fail closed，不自動開空白資料。既有 V12 需檢查＋明確升級確認；**未開始 activation 前取消，驗證後可回原 V12**。V11 保留原教師歸屬確認流程，先升 V12，再確認 V13；新空間直接初始化 V13。DEV／localhost 的三個 disposable fixture 入口獨立，不影響正式帳戶。
- 原 Firebase project+UID 與未登入 namespace 不變；每 lease 固定 owner，V13 的 canonical、local draft/preferences、locks、receipts、backup/recovery 各自隔離。已存在帳戶不被再次複製覆蓋；首次複製僅在明確選擇後，重用完整 copy evidence 與目前合法 document/local payload，**不重播其他 owner 的 activation journal**。登入、登出、session、offline 的產品行為與 Auth adapter 未改。

#### 09.34.6 Recovery／Rollback／Import／Export

- 中斷保留 preparing journal 與來源；明確確認才能以**同一 manifest identity**重試。驗證 fresh-backup、fresh-main、candidate、activation、ready、local 寫入中斷；初始空白保護備份的既有 Recovery 僅新增版本 13 支援，V11 行為不放寬。
- 結構交易依原 Recovery 狀態處理：未寫 preparing 的 backup-only 可確認 abort 保留原資料；preparing-old 可 restore 原 metadata／完成原交易；preparing-new 只能確認完成原交易，**不偽稱可直接 restore 尚未保留在主檔的舊狀態**。Backup、validation、source revision、namespace、receipt 缺失與未知證據均有拒絕測試。
- 初始、完全未再修改的 V13 candidate 可經明確 rollback，保留全部 V12/V13 evidence，再確認重新啟用。**V13 已有新修改時阻擋直接降級 V12**，不丟棄新 binding／封存資料。來源損壞或版本不明不自動 fallback／合併。
- 原匯出／匯入完整替換流程支援 V13；V12 備份先在記憶體轉 V13，V11 備份先走既有班級歸屬確認再轉 V13，仍須原替換預覽、確認、保護備份及 receipt。帳戶 envelope 仍驗 owner，跨 UID／Firebase project 匯入拒絕；保留 archived metadata、null binding、所有歷史 bindings 與內容。

#### 09.34.7 驗證、修改檔案與交付

- **最終技術判定 PASS**：12 個直接相關 Vitest 檔案 **123/123**（`targeted-complete-final.json`）；集中 Chromium **5/5**（`r6-1f-r3ab-verified`）：升級確認／取消返回 V12、803 修正／歷史／重載、封存保留／編輯／重新關聯、ready／原 Host 匯入、跨分頁未存輸入／過期拒絕。另驗內容與科目同次儲存只有一次 revision／receipt。先前 106/106、補充 32/32 與 122/122 等結果保留，重疊測試不相加。
- `npx tsc -b --pretty false` **PASS**；`npm run build` **PASS**（有 >500 kB bundle 提示，未為此擴大重構）；最後 lint **0 errors／0 warnings**（僅排除 ignored 測試證據與 artifacts，不排除產品來源）；`git diff --check` **PASS**。現有 41760 Server 與 V13 module HTTP 200，優先沿用既有 Server，沒有占用或停止其他 Server。
- 保存首輪 key Port 版本接線測試失敗、同日 A-B-A 合成期望修正、Recovery stage 期望修正、匯入 hook harness 與 TypeScript 測試錯誤。Playwright 前兩輪 **3/4** 的歷史科目篩選定位超時均保留；提高整筆測試預算本身未解決，後依 page snapshot 改用實際 accessible combobox 名稱後通過，不將重跑成功當作效能或基礎設施根因證明。
- TypeScript／build／lint／diff 最終結果與各次測試 evidence 存於本輪 `test-results/r6-1f-r3ab/`、`test-results/playwright/r6-1f-r3ab-*`。不執行完整歷史矩陣、不追查 R5。
- 本輪來源／測試修改清單（相對起始 dirty bytes）完整保存於 `final-audit.json`；主要模組為 `types/v11.ts`、`validators/v11.ts`／`v9.ts`、`subjectBindingsV13.ts`、`subjectPlansV13.ts`、`migrateV12ToV13.ts`、`activationV13.ts`、`v13Keys.ts`／`v13Store.ts`、既有 Host／selector／刪除 guards、`V13RuntimeBoundary.tsx`、`DevAppEntry.tsx`、帳戶版本路由、既有計畫／科目管理介面及本輪定向測試。**唯一權威文件只更新本檔；既有 UI/CSS 與歷史未提交成果保留。**

**41760 隔離 Preview**（三者獨立合成資料空間；沒有真實帳戶自動 activation）：

1. V12→V13 升級：`http://127.0.0.1:41760/aster-timetable/?runtime=v13-upgrade-preview`
2. 已完成 V13：`http://127.0.0.1:41760/aster-timetable/?runtime=v13-ready-preview`
3. 803 錯誤科目修正：`http://127.0.0.1:41760/aster-timetable/?runtime=v13-subject-preview`

**人工驗收**：升級先取消確認可回 V12，再重新整理檢查／確認；803 原計畫選地理，核對原／新期間與班級後確認，檢查 Sidebar、計畫、跨班比較及歷史原科目／分鐘；封存「刪除測試科目」預設保留兩份計畫，再到原計畫清單編輯及重新關聯；有效課程引用／配置衝突仍阻擋；另開分頁修改後，原未存輸入仍存在且過期儲存拒絕；重載及原備份匯入／匯出依既有操作驗收。真實帳戶的下一步須另行取得 activation 授權，再在原帳戶入口核對 owner／namespace、來源與保護備份，完成升級確認；本輪不代為執行。

---

### 09.35 R6-1F-R3C-R1 macOS 開發環境校正與計畫刪除介面精修 [定向技術 PASS；人工驗收待執行]

- **Git 與環境**：正式工作目錄 `/Users/asterfu/Developer/aster-timetable-r6-ui`，branch `dev/toki-r6-ui-development`，HEAD `fbe4d13d23b63b451f419bce5d5bcbb9282328df`。`git fetch origin` 成功後，遠端同分支亦為 `fbe4d13`，ahead／behind `0/0`；起始工作樹乾淨，故無需 `pull --ff-only`。另一 worktree `/Users/asterfu/Developer/aster-timetable` 在 `dev/toki-4d-ui-subject-management`，HEAD 亦為 `fbe4d13`，其既有 untracked 檔案原樣保留；遠端該舊分支仍為 `fd245df`。本輪未混用兩個工作目錄。§09.34、V13 schema／binding、migration、Host、Recovery、正式與三個隔離 Preview 模組均已存在於 R6 工作目錄，沿用該節已記錄的 V13 技術 PASS；本輪未重跑完整 V13 歷史矩陣。`npm ci` 完成，無依賴檔變更。
- **計畫 Footer**：只移除刪除按鈕原有的自動右側空白，與儲存共同靠右；danger outline 與 primary 樣式、既有停用／忙碌狀態及僅既有計畫顯示刪除的條件保留。兩個按鈕同高，Footer 允許窄畫面換行而不溢位。
- **刪除 Dialog**：沿用 R1 的 Header／Body／Footer、24px 桌面 body 內距、窄畫面 20px、16px 區塊間距與中性摘要背景。顯示計畫名稱、所有版本合計的單元／章節數量；多版本才補充版本影響。僅列非零的班級配置、教學紀錄、進度、授課時間或資料復原引用，封存等其他阻擋仍顯示實際原因；取消／Escape、焦點、失敗與未儲存內容提示保留。無引用時計畫刪除前由原 Host 建立完整備份；科目及其他計畫不變，直接復原仍不可用。沒有修改 V13 刪除契約、schema、Host transaction、Backup、Receipt、歷史引用保護、Subject archive 或 plan binding。
- **Google 入口事實**：`v13-ready-preview`、`v13-subject-preview`、`v13-upgrade-preview` 僅在 localhost DEV 掛載 `V13UpgradePreview`，各自使用 `toki-r6-1f-r3ab:{mode}:` 合成 namespace，沒有帳戶登入入口。正式帳戶入口為 `?runtime=formal&account-runtime=1`，掛載 `FormalAccountRuntime` → `AccountDataPreview` → 原 `createFirebaseAuthPreviewAdapter`；一般 `?runtime=formal` 是另一個正式入口，不會因 Preview 參數開啟帳戶。Firebase adapter 仍以 Google Popup 登入。macOS 此 worktree 缺 `.env.local`，當前 shell 的 `VITE_FIREBASE_API_KEY`、`VITE_FIREBASE_AUTH_DOMAIN`、`VITE_FIREBASE_PROJECT_ID`、`VITE_FIREBASE_APP_ID` 均未設定；只查有無設定，沒有輸出值、建立假設定或加入 Git。隔離 Browser 測試確認 Preview 沒有 Google 登入按鈕，正式帳戶入口有按鈕但因設定缺失而停用，正式 sentinel 不變；沒有操作真實帳戶或執行 V13 activation。
- **41760 與 URL**：監聽 Node 程序的 cwd 是上述 R6 worktree；本機 HTTP 驗證三個隔離網址及正式帳戶入口均為 200。隔離入口：`http://127.0.0.1:41760/aster-timetable/?runtime=v13-ready-preview`、`http://127.0.0.1:41760/aster-timetable/?runtime=v13-subject-preview`、`http://127.0.0.1:41760/aster-timetable/?runtime=v13-upgrade-preview`。正式帳戶入口：`http://127.0.0.1:41760/aster-timetable/?runtime=formal&account-runtime=1`。HTTP 200 與自動化不代表真實 Google Popup 驗收。
- **截圖**：Chromium 實際擷取 `test-results/r6-1f-r3c-r1/screenshots/plan-footer-light.png`、`plan-footer-dark.png`、`plan-delete-light.png`、`plan-delete-dark.png`；後兩張含簡化摘要與靠右的取消／刪除操作，深色截圖採 390px 窄畫面。
- **本輪測試**：直接相關 Vitest 3 檔 **15/15 PASS**（計畫 Dialog、底層刪除、Firebase adapter）；集中 Chromium 4/4 PASS（深淺色、桌面／390px、位置與同高、開啟／取消／Escape、無引用刪除、有引用阻擋、零依賴文字、Preview／正式入口隔離）。`npx tsc -b --pretty false`、`npm run build`、`npm run lint`、`git diff --check` PASS；build 保留既有 >500 kB 提示。初輪手機 Playwright 2 案因測試定位點到不可操作的側欄而逾時；修正測試導覽後同組 4/4 PASS，初次 trace 保留。另曾執行未改動的 `DevAppEntry.test.tsx`，其 50 案中 4 案仍以 V12 fresh 初始化 key／故障注入為期望，與目前 V13 fresh 路由不符而 FAIL；連同其他三檔合計 61/65。此既有測試落差未偽稱通過，也未為本輪 UI 擴改正式初始化流程。
- **修改檔案**：`src/components/TeachingOutlineModalV11.tsx`、`src/styles.css`、`src/components/TeachingOutlineModalV11.delete.test.tsx`、新增 `tests/browser/r6-1f-r3c-r1-plan-delete.spec.ts`、本文件。沒有 Commit、Push、部署或 Google Drive 同步。

---

### 09.36 R6-2A Local-first 同步核心與隔離多裝置驗證 [定向技術 PASS；Drive 接線與同步 UI 待後續階段]

- **範圍與 Git preflight**：`/Users/asterfu/Developer/aster-timetable-r6-ui`、`dev/toki-r6-ui-development`、HEAD `fbe4d13d23b63b451f419bce5d5bcbb9282328df`。起始工作樹已有 R3C-R1 的 4 個 tracked modified 與 1 個 untracked 測試檔，staged 0，`git diff --check` 通過；其內容原樣保留。本輪只新增 `src/sync/syncEnvelope.ts`、`cloudAdapter.ts`、`syncCore.ts`、`syncCore.test.ts` 並續改本 Master；不改 V13 domain schema、validator、migration、Host、Firebase adapter、帳戶 UI、正式同步設定或既有產品畫面。不接真實 Drive，不做真實帳戶 V13 activation。
- **既有資料架構的接線邊界**：同步核心只以固定 `createSpaceLease` 帳戶 namespace 建構；要求非 null UID、project＋UID owner 與帳戶 store scope 完全相符。正式資料讀取由 `createV13Store` 與唯一 `createTeachingHostV11.read` 驗證；上傳只使用已提交 canonical raw，`onReceipt` 會再讀 Host，未存表單／本機 draft 與偏好不入 snapshot。下載先驗 envelope checksum、完整 V13 schema／引用與 owner，再經同一 Host `prepareImport`／`importJson` 執行備份、CAS、readback 與 receipt；下載前重驗本機 raw／revision。故障保留原本機 document 或原 Recovery 證據，不由同步層寫入 canonical key。帳戶切換／授權失效時 `AbortSignal` 與 session callback 阻止後續本機狀態寫入，延遲結果返回時再次檢查；既已送出的不可變雲端物件仍可能存在，但不會覆寫其他版本。
- **Cloud adapter**：`CloudSnapshotAdapter` 只有帳戶範圍 `list` 與 `putIfAbsent` 不可變物件操作。`SimulatedCloudAdapter` 供獨立裝置共用，支援可控延遲、list／put 失敗、已寫入但回應遺失、重送同 snapshot ID 的冪等性及隔離損壞注入。沒有 Google SDK、OAuth 呼叫、真實檔案建立或刪除。
- **Snapshot v1 契約**：`protocolVersion:1`、`schemaVersion:13`、Firebase project＋UID owner、`datasetId`、`snapshotId`、`parentIds[]`、`deviceId`、本機 `localRevision`、`payloadChecksum`、`createdAt`、完整 V13 JSON `payload`、`envelopeChecksum`。兩層 SHA-256 驗證 payload 與 envelope；完整 V13 validator 驗證所有引用。`localRevision` 僅辨識該裝置本機版本，時間僅作資訊，不參與跨裝置新舊排序。雲端版本為不可變 DAG；必須保留父 snapshot，遺失／循環／重複 ID 均拒絕。不同 dataset、owner、schema 或壞 checksum 明確分類並保留資料。合法刪除是新完整 snapshot 中的刪除結果，不因另一裝置的舊 snapshot 自動復活。
- **本機 metadata v1**：獨立 `toki-r6-sync:v1:state`，存於固定帳戶 lease namespace，包含 owner、dataset／device ID、base snapshot ID／digest、待同步 digest／revision 與可重送的 `pendingUpload`。使用同帳戶 lock、預期 raw 與 readback；損壞 metadata 不自動重建。狀態區分 disabled、awaiting-first-confirmation、pending、syncing、synced、offline、unauthorized、conflict、failed、incompatible。Host receipt 後才登記待同步；網路失敗不撤銷本機存檔；回應遺失時用同一 snapshot ID 重試，較新的本機 receipt 不被舊同步清除。雲端與本機各自交易，metadata 寫入失敗不冒充 canonical Host 成功或同步成功。
- **首次同步唯讀判斷／確認契約**：`inspect` 不寫雲端或 canonical；回傳綁 owner、本機 checksum＋revision、雲端 heads ID＋checksum 的確認 token。沒有雲端且本機有資料為 first-upload；兩者均空為 first-empty；空白新本機遇既有雲端為 first-download；內容 byte 相同為 first-identical；兩邊不同或雲端多 head 為 first-conflict。`new-empty` 必須由首次建置的呼叫端明確提供，不能從看似空白的 canonical 猜測，更不能在已同步後用它覆蓋雲端。`confirmFirst` 重新檢查 token 與全部來源，才進行不可變上傳、Host 匯入或建立基準；衝突不自動執行。正式確認視窗留待 UI 階段。
- **後續同步與衝突**：以本機 checksum 相對 base 及雲端 DAG ancestry 判定 synced／local-ahead／cloud-ahead／identical／divergent／different-source／cloud-missing。本機單方領先發布子 snapshot，雲端單方領先且本機未改才經 Host 套用；兩邊修改、多個 head、來源不同或雲端基準消失均保留版本並阻擋自動覆寫，不做 domain merge 或 last-write-wins。`prepareResolution` 產出 owner、dataset、本機 digest／revision、每個雲端 head identity 與 token；未來選擇解衝突前必須 `assertResolutionCurrent` 重新驗證，解決操作與 UI 本輪不啟用。
- **隔離驗證**：定向 Vitest 4 檔 **56/56 PASS**，其中 R6-2A 新增 **20 案**：首次上傳／下載／相同／不同／均空、明確確認、防空白覆寫、雙向與連續編輯、離線恢復、網路與回應遺失、同時兩裝置分岔、編輯對刪除、上傳中較新 receipt、未交付 Host receipt 不可排程、帳戶切換及授權失效、壞 snapshot／schema／owner／metadata、雲端消失、下載前本機變更、備份拒絕與 candidate 後 Recovery 保護；並與既有 V13 帳戶、Activation 與 Subject 安全測試一起跑。首次新測試 **7/11 PASS、4 FAIL**：測試修改發生於待上傳 snapshot 建立前、測試未先發布遠端變更、模擬注入落在錯誤 owner bucket、預期原始錯誤而非 Host 包裝的 `backup-failure`；逐項修正定位／期望，未改底層 Host。首次 build 因測試 helper 參數與函式同名造成 TypeScript 型別循環而 FAIL，修正後 `npm run build` PASS（原 >500 kB chunk 提示）；`npm run lint`、最終 `git diff --check` PASS。沒有執行無關的完整歷史回歸。
- **首次失敗證據**：首次 Vitest 與 build 失敗的案例、錯誤碼及修正依據另保留於 ignored `test-results/r6-2a/first-failures.md`，不以最終通過改寫起始結果。
- **R6-2B 接線需求與待決 UI**：真實 adapter 應使用 Drive `appDataFolder` 與最小 `https://www.googleapis.com/auth/drive.appdata` scope，依 owner 僅列舉／建立不可變 snapshot，以邏輯 snapshot ID 摺疊內容完全相同的重送實體檔、拒絕同 ID 異內容並保留多 head；不得把一般檔案 update 當成跨裝置 CAS，也不得刪除尚被 DAG 引用的父版本。需另外決定穩定 device ID 保存、手動／自動同步入口與頻率、首次同步確認文案、衝突兩版本差異呈現與明確解決選項、10 份快照保留／回復策略及失敗重試回饋。本輪沒有新增任何正式帳戶同步入口或請求 Drive 授權。

---

### 09.37 R6-2B Google Drive appDataFolder adapter 與 Firebase OAuth 接線 [隔離技術驗證；正式入口待 R6-2C]

- **Git 與範圍**：在 `/Users/asterfu/Developer/aster-timetable-r6-ui`、`dev/toki-r6-ui-development`、HEAD `fbe4d13d23b63b451f419bce5d5bcbb9282328df` 進行唯讀 preflight，起始已有 Master、課程計畫刪除 UI／測試／樣式的 tracked 未提交變更，以及 `src/sync/`、Playwright 測試未追蹤檔；保留原樣。本輪只在 `src/sync/` 新增 Drive adapter、Firebase 授權、橋接與隔離測試，續改本 Master。不改 V13 schema、Host、Backup、Recovery、正式 UI 或登入流程；不呼叫真實 Drive／OAuth，也不啟動正式帳戶同步。
- **既有核心接線**：`GoogleDriveSnapshotAdapter` 實作 R6-2A `CloudSnapshotAdapter.list/putIfAbsent`，`createGoogleDriveSyncBridge` 以既有 `createSyncCore`、單一 V13 Host 及固定帳戶 lease 建構，並只暴露待 R6-2C 使用者動作呼叫的授權入口。沒有平行 Host、直接 localStorage 匯入或新的 domain 協定。下載仍由核心驗證完整 envelope、V13 schema／引用、備份、Host `prepareImport`／`importJson` 與 receipt；傳輸失敗不回滾已提交的本機資料。
- **Drive v3 契約**：限 `appDataFolder` 的 `files.list`（`spaces`、marker 與 owner digest 過濾、完整分頁、拒絕 incompleteSearch／循環 page token）、`files.get` metadata 與 `alt=media`、`files.generateIds?space=appDataFolder`、`files.create`；無 update／delete API。metadata 包含預先產生的實體 file ID、`parents: ['appDataFolder']`、protocol marker、owner digest、snapshot ID、envelope checksum；不以檔名或時間判定身分／勝負。media 的 payload 與 envelope SHA-256、namespace、完整 V13 validator 由既有 `verifySyncEnvelope` 驗證；metadata 與 media 身分、checksum、size 須吻合。同一 snapshot ID 的完全相同實體副本摺疊；同 ID 異內容、損壞、跨 owner、缺父／循環由 adapter 或核心拒絕；多個合法 head 原樣交給核心標記衝突。
- **不可變建立與安全重試**：先列舉已存在 snapshot，再以 `generateIds` 固定 file ID 建立；≤5 MiB 使用 multipart，較大資料使用 resumable，上傳 308 部分接受時依伺服器 `Range` 續送並限制輪數。POST／PUT 結果遺失時，同一程序保留預產 ID，有限次重送；409 只代表 ID 已存在，必須重新 GET metadata 與完整 media 驗證相同內容才承認成功。建立成功後同樣讀回確認；404 讀回短暫重試，仍不可見則留下待同步並安全重試。短暫搜尋索引延遲以 **60 秒有界**的已讀回快照暫存補足；逾期後列表缺失重新顯示為雲端缺失。跨裝置同時建分支不使用 Drive update CAS 或 latest.json；核心以 DAG parents 判斷，保留兩者並阻擋自動覆寫。
- **OAuth／帳戶一致性**：未操作同步前不請求 Drive scope。使用現有 Firebase `Auth`、Google provider `reauthenticateWithPopup` 並只加入 `https://www.googleapis.com/auth/drive.appdata`；讀取 Firebase Google credential 中短期 access token，僅保存在記憶體。授權前後比較 Firebase UID、Firebase project ID、Google provider 的穩定 subject（非 email），並檢查新 Firebase ID token 的 `aud`／`sub`。後續每次 API 請求再核對 owner、subject、session；登出／切帳觸發停止核心、取消舊請求並清 token。401／scope 失效清 token，重新授權由未來明確使用者動作觸發；popup 取消不影響本機 Host。token 不進課表、snapshot、export、sync metadata、localStorage、log 或 Git。
- **錯誤與保留**：15 秒請求 timeout、最多 3 次退避重試（200／400 毫秒），對 429、5xx、網路錯誤重試；401／缺 scope 要求重新授權，403 另分權限、quota、Drive API 未啟用，404 為缺失，409 須讀回核對，損壞為完整性失敗，Abort 為取消。未授權、離線及網路錯誤不清本機 Host。保留策略暫定所有有效 head、其全部祖先、尚未解衝突 head 及其他裝置可能持有的基準皆不可刪；在沒有跨裝置確認、可驗證壓縮／重建父關係與 Recovery 政策前，**安全清理候選為空集合**。本輪沒有永久刪除 API；保留上限、壓縮與還原 UI 待產品決策。
- **本機設定檢查**：`.env.local` 存在且被 Git 忽略；`VITE_FIREBASE_API_KEY`、`VITE_FIREBASE_AUTH_DOMAIN`、`VITE_FIREBASE_PROJECT_ID`、`VITE_FIREBASE_APP_ID` 均存在且非空，未讀出或記錄值。`VITE_GOOGLE_OAUTH_CLIENT_ID` 未設定；本接線使用既有 Firebase Google provider，不需要新增前端可見的獨立 client ID，也不需要另一個 Firebase project。仍需在**同一 Firebase／Google Cloud 專案**確認 Drive API 已啟用、OAuth consent app 與 `drive.appdata` scope 可用、Google provider 的 Web OAuth client／Firebase Auth authorized domains 與正式 origin 設定正確；本輪未透過 Cloud Console 驗證或更改這些線上設定，不建立 client secret。
- **隔離測試與待接線**：使用模擬 HTTP、OAuth provider 及兩個獨立 V13 Host，覆蓋建立／讀回、>5 MiB 的 308 續傳、分頁、重複實體、版本分岔、遺失回應、同 ID 重試、409 相符／不符、checksum 損壞、雲端缺失、401／403／429／5xx、取消與延遲回應、Firebase UID／Google subject／project 不符、token 不入 snapshot、網路故障後本機資料維持；並重跑 R6-2A 同步核心。最終定向 Vitest **4 檔 38/38 PASS**，`npm run build`（含 TypeScript）、`npm run lint` PASS；build 保留原有 >500 kB chunk 提示。首次新測試 5/7 PASS、2 FAIL，原因為測試 transport 用 pathname 比對含 `?` 的路徑而未注入故障，修正測試後通過；首次 TypeScript 有測試未用 import 與 nullable UID cache key 兩個型別錯誤，首次 lint 有測試未用 scope 變數，均已修正。證據保留於 ignored `test-results/r6-2b/first-failures.md`。R6-2C 才決定穩定 device ID 的保存、明確授權／首次同步確認入口、同步頻率、失敗／重新授權狀態、版本差異與衝突解決 UI；正式啟用前需另做受控真實專案設定驗證，且不得暗中執行真實帳戶 activation。

---

### 09.38 R6-2C 正式 V13 Runtime 同步入口與隔離介面 [隔離技術驗證 PASS；人工與真實 Drive 驗收待執行]

- **七項已核准產品決策**：① 正式 V13 Account Runtime 才能啟用 Drive 同步，未登入與 V11/V12 未完成 activation 的帳戶維持本機；② 既有 Sidebar 帳戶選單顯示雲朵狀態、明確啟用、立即同步與設定；③ 首次比對只讀，使用者確認後才上傳、下載或建立基準，空白資料與已刪資料分別保護；④ 已驗證 Host receipt 約 5 秒 debounce 上傳，開啟、連線恢復、取得焦點與可見期間每 60 秒檢查，停用自動同步仍可手動操作；⑤ 帳戶 namespace 下版本化 metadata 與待同步 snapshot 持久化，安裝 UUID 與可修改裝置名稱獨立於 V13 payload；⑥ 多 head 衝突由使用者選本機或指定雲端版本，確認時重新驗證，保留雙方不可變快照並建立多父版本關聯；⑦ 不自動清理或刪除雲端快照，錯誤不撤銷本機正式儲存。
- **正式接線**：`TeachingRuntimeWorkspace` 沿用畫面所用的唯一 V13 Host；既有 `useAppDataV11` 只把成功驗證的 persistence receipt 交給同步核心。`V13RuntimeBoundary` 將正式 V13 target store 與原帳戶 store 傳入，後者僅保留獨立同步 metadata；Firebase `Auth` 使用 R6-2B 橋接，只有點擊啟用／重新授權才要求 `drive.appdata`。卸載、登出或切換帳戶停止排程、取消舊請求並使舊 lease 失效；同帳戶以 Web Lock 串行。Access token 僅存記憶體。雲端下載仍由原 Host 驗證 schema／引用、備份、import 與 receipt；草稿未安全退出時不套用遠端版本。
- **同步狀態與 UI**：帳戶選單與收合 Sidebar 顯示未啟用、待首次確認、待同步、同步中、已同步、離線、需重新授權、衝突、失敗、不相容。設定只含自動同步、裝置名稱、狀態／最後成功時間、立即同步與必要時的重新授權。首次 Dialog 顯示帳戶、兩端資料摘要、方向及取消／確認；衝突 Dialog 顯示本機與每個雲端 head 的裝置、可驗證版本時間、專案／計畫數，必須選擇才可確認，也可稍後處理。時間不決定版本勝負，沒有以 HTTP 訊息或內部 ID 當使用者說明。
- **隔離入口**：開發環境 `http://127.0.0.1:41760/aster-timetable/?runtime=r6-2c-sync-preview` 使用合成 V13 帳戶、模擬 OAuth、共享模擬雲端與獨立 namespace，可操作首次上傳／下載／不同資料、已同步、離線／恢復、授權失效、兩裝置分歧與多 head；不接 Firebase、Google OAuth 或真實 Drive。正式入口為 `http://127.0.0.1:41760/aster-timetable/?runtime=formal`，本輪僅完成程式接線，未在正式入口請求真實授權、activation 或測試真實 Drive。
- **本機環境與 Cloud Console 待辦**：macOS 的 ignored `.env.local` 已有非空的 `VITE_FIREBASE_API_KEY`、`VITE_FIREBASE_AUTH_DOMAIN`、`VITE_FIREBASE_PROJECT_ID`、`VITE_FIREBASE_APP_ID`；本實作沿用 Firebase Google provider，不需要獨立 `VITE_GOOGLE_OAUTH_CLIENT_ID`。R6-2D 前由使用者於既有 Firebase／Google Cloud 專案確認 Drive API、OAuth consent 與 `drive.appdata` scope、Web OAuth client authorized origins、Firebase authorized domains，以及正式發布網域；本輪未更動線上設定、未儲存／回報憑證值。
- **驗收與限制**：R6-2A/B/C 核心、adapter、OAuth、設定／排程／Runtime controller、正式入口 gate 與既有 Host hook 定向 Vitest **104/104 PASS**（9 檔）；集中 Playwright **7/7 PASS**，覆蓋首次確認／取消／下載、衝突選擇／延後、多 head、離線／重新授權、深淺色及窄畫面與 Preview/Formal 隔離。TypeScript、build、lint、`git diff --check` PASS；build 保留既有 >500 kB chunk 提示。41760 來自本 R6 worktree，隔離 Preview 於該 port 由實際瀏覽器驗證。七張實際截圖保留於 ignored `test-results/r6-2c/screenshots/`；起始失敗證據保留於 ignored `test-results/r6-2c/first-failures.md`。正式 Google Drive OAuth、跨真實裝置、Cloud Console 設定與產品人工驗收留待 R6-2D，不能由隔離測試 PASS 推定完成。

---

### 09.39 R6-2D-R1 真實授權後首次 Drive 探索失敗 [修正 PASS；首次資料同步仍待獨立確認]

- **人工證據與安全邊界**：使用者已完成 Firebase Google 登入與 `drive.appdata` 授權 popup，返回後仍未啟用同步。首次去識別化瀏覽器診斷為 `stage=drive-discovery`、`code=drive-retry`、`status=null`、`reason=null`；補上 transport 分類後再試，得到 `stage=drive-discovery`、`code=drive-retry`、`status=null`、`reason=network`。故失敗點為**授權後首次 Drive 探索的 browser fetch 在取得 HTTP 回應前被拒絕**，不是首次確認 UI、401、403 或已證實的 Cloud Console 錯誤。沒有取得或記錄 token、帳戶內容、課表資料，也未執行首次同步確認、上傳、下載、刪除或真實帳戶 activation。
- **根因與修正**：`GoogleDriveSnapshotAdapter` 原把原生 `fetch` 當作物件方法儲存，呼叫時 `this` 變成 adapter 而非 `Window`。以相同方法在隔離 Chromium 實測會立即得到 `TypeError: Failed to execute 'fetch' on 'Window': Illegal invocation`；直接以 `Window` 呼叫同一路徑則得到 HTTP 401（刻意無效 token）。現以呼叫 `globalThis.fetch` 的預設箭頭函式維持正確 receiver；注入式模擬 transport 契約不變。另修正 Drive `files.list` 空集合省略 `files` 欄位的相容性、Google `ErrorInfo.details.reason` 的 403 分類，且以固定白名單保留安全 `network`／`timeout`、status 與錯誤階段；使用者可見紅字改為簡短正體中文。沒有放寬帳戶 identity、scope、Host 或同步確認保護。
- **驗收與邊界**：新回歸測試驗證原生 `fetch` 必須以 global receiver 呼叫，並以合成 V13 Host、假授權與 HTTP `{}` 空清單確認只發出一次 `GET /drive/v3/files`、進入首次同步確認且未建立雲端檔案。隔離 Chromium 另攔截 Drive 網址並回傳空清單，直接以修正後預設 transport 執行 `list()` 成功。使用者於正式帳戶再次完成授權後，**實際回報已出現首次同步確認視窗**；停在確認前，未授權上傳或覆寫。定向 Vitest **110/110 PASS**（9 檔）、集中 Playwright **7/7 PASS**、TypeScript、build、lint 與 `git diff --check` PASS；build 保留既有 >500 kB chunk 提示。正式首次上傳／下載、跨裝置同步仍待後續獨立確認。

---

### 09.40 R6-2D-R2 首次真實上傳 `drive-integrity` 修正 [首次真實同步成功；跨裝置驗收待執行]

- **人工證據與定位**：R6-2D-R1 後，正式帳戶首次確認前顯示本機 1 個專案／2 份課程計畫、雲端無 Toki 資料；按確認後顯示完整性錯誤，去識別化診斷為 `stage=operation`、`code=drive-integrity`、`status=null`、`reason=null`。COOP `window.closed` 訊息不能證明與同步失敗有關。`confirmFirst` 會先重驗本機與雲端、建立 V13 envelope／checksum、把不可變 pending snapshot 寫入帳戶 metadata，再由 adapter 執行 `files.list`、`files.generateIds`、`files.create` 與 `files.get` 讀回；原診斷未區分哪一個完整性檢查失敗，不能倒推原先 POST 是否已成功。
- **根因與修正**：舊 adapter 把 `appDataFolder` **請求別名**誤當作 Drive 回應 `parents[]` 的固定字串。Google File metadata 的 `parents[]` 是實際資料夾 ID；因此真實 create 回應或後續 list/get 回傳不透明 parent ID 時會被誤判 `drive-integrity`。現要求回應的 `spaces` 恰為 `appDataFolder`、`parents[]` 恰有一個有效 ID，並繼續驗證 MIME、appProperties 的 owner／snapshot／checksum、media checksum、V13 payload 與讀回一致性；list/get/create 均顯式要求 `spaces` 欄位。沒有放寬帳戶、檔案位置或版本身分保護。完整性錯誤另加不含私人資料的固定 reason（例如 `create-file-space`、`list-file-parent`、`media-identity`）。
- **既有快照與安全重試**：使用者修正後再次進入確認視窗時，雲端摘要仍顯示「尚無 Toki 同步資料」；此唯讀列表結果不等同證明前次 POST 一定未建立實體檔，因搜尋索引可能延遲。使用者之後回報正式帳戶選單顯示「已同步」：依核心契約代表 pending snapshot 已經讀回驗證並建立基準；**目前雲端已有已驗證快照**。本輪未讀取／輸出實體檔 ID 或私人 payload，也未刪除任何檔案。為避免未來建立成功但回應遺失、刷新後索引仍不可見時重複建立，新增帳戶範圍版本化 `toki-r6-sync:v1:drive-file-ids`，在上傳前持久保存 snapshot ID、envelope checksum 與 Drive 產生的實體 file ID；重試先以同一 file ID 讀回驗證，404 才用原 ID 建立。資料錯配、metadata 損壞或跨帳戶均阻擋，絕不儲存 OAuth token。舊失敗在此 metadata 建立前，先前是否短暫存在未被索引的實體副本仍無足夠證據斷定；不做清理或宣稱已排除舊實體副本。
- **隔離回歸與驗證**：模擬 Drive 以不透明 parent ID 和 `spaces:['appDataFolder']` 回應；另注入建立成功但 create 回應缺少 `spaces` 的故障，驗證 pending 保留、重新載入後即使 list 暫時看不到檔案，仍以持久 file ID 讀回既有 snapshot、只保留一個實體檔及一次 POST。另測錯誤 `spaces:['drive']`、跨帳戶／損壞 ID journal 均 fail closed。定向 Vitest **113/113 PASS**（9 檔）、集中 Playwright **7/7 PASS**、TypeScript、build、lint 與 `git diff --check` PASS；build 保留既有 >500 kB chunk 提示。正式首次同步已由使用者觀察為「已同步」；跨裝置下載與衝突仍待獨立驗收。

---

## 10. Roadmap、發布範圍與驗收 [決策]

### 10.1 排程：以完整可用功能為里程碑

| 階段 | 範圍與出場條件 | 發布定位 |
|---|---|---|
| **0 — V9 穩定化** | 唯讀 Git／功能盤點、R5-S1 實際狀態、現有流程與安全契約收斂，不重做已驗收功能 | 開發基準 |
| **1 — 課表與行事曆** | 跨日／全天 Activity、連續 bar、五天週末提示、永久異動缺口、資料邊界與 E2E | 教學版基礎 |
| **2 — 教學進度** | 單元與逐堂紀錄、班級／時間軸、調課與補課歷史、半自動單元更新 | 教學版核心 |
| **3 — 作業與評量** | 班級作業、跨班批次、提醒、評量統計與統一總覽、安全刪除 | **本機教學版候選發布** |
| **4 — Google 帳號與 Drive** | 帳號／本機空間、手動同步、衝突逐項合併、10 份快照、故障復原 | 雲端版核心 |
| **5 — 完整整合與發布** | 跨裝置、離線、手機、無障礙、完整還原、部署及實際教學情境 | **Google 雲端正式版** |

- **先發布功能完整的本機優先教學版，再發布有 Google 登入／同步的雲端版**。不得把登入功能不完整誤認為阻擋本機教學版的理由。
- Google 同步要與當時正式資料架構安全連結，但不搶先於教學進度／作業評量的產品優先順序。
- 實際執行可拆小任務，不另把每個微任務當作產品里程碑；仍可沿用 R5-C2-0 等歷史工作識別碼做追溯。

### 10.2 三層驗收與結案權

1. **技術驗收**：定向 domain／validator／scope／持久化／故障測試，適用的 Vitest、Playwright、lint、build、diff check；不可以略過測試充數。
2. **正式介面功能驗收**：以當時 Runtime Gate 選定的 Formal 版本實際完成新增、查詢、修改、取消／恢復、刪除、篩選、重新整理，含邊界與跨分頁情境；不能只看 test PASS。
3. **產品驗收**：由使用者最後確認 UI/UX、既有設計與日常工作流程。**只有技術與自動化通過、且使用者完成確認，階段才能正式結案**。

- 發布前演練真實情境的備份、還原、舊 JSON、異常中斷、不同學期／課表隔離；無 P0/P1 資料安全缺陷。
- Commit／Push／Merge／部署各自屬額外授權行為，不能從「PASS」自動推導可執行。

---

## 11. Codex 每輪工作契約 [決策]

### 11.1 任務前置

每份指令必須列明：**模型、推理強度、權限、允許修改範圍、驗收方式**。預設只讀；讀不到目前 HEAD／檔案或授權不明，先回報、不要猜。

最小唯讀 preflight：

```bash
git branch --show-current
git rev-parse --short HEAD
git status --short
git diff --check
```

不可清除、覆寫或 stash 使用者既有未提交變更；不做 `reset`、`rebase`、`force push` 等高風險操作，除非獨立明確批准。測試只用 disposable data，不碰使用者實際 LocalStorage 或課表備份。

### 11.2 精簡指令範例（模板，不是執行授權）

```text
請先閱讀 docs/TOKI_MASTER_SPEC.md 的 00 節、10 節與本輪涉及的章節。
本輪單一任務：[具體可驗證目標]
模型：[依實際可選模型填入]
推理強度：[Low / Medium / High]
權限：[Read-only / Workspace-write；明列範圍]
允許修改：[具體檔案／模組；只讀則填「無」]
禁止：未授權 Git 寫入、schema/key 變更、資料遷移、平行 Host、UI 重排、操作真實資料。
先 Git preflight；保留 dirty tree；只讀相關規格與程式；按授權作業。
驗收：[定向測試、必要回歸測試及 Formal UI 場景]
輸出：PASS/PARTIAL/FAIL；異動摘要、測試結果、剩餘風險、下一步。完成後停止。
```

### 11.3 回報與文件維護

- Codex 回報預設簡潔：Git／範圍／修改／驗收／風險／結果；失敗時才附詳細證據及日誌。
- 每階段完成只更新本文件的**狀態、下一步、真正改變的契約、精簡驗收紀錄**。不貼上完整歷史報告，不每輪全文重寫。
- 維護唯一 Master Markdown；舊文件可留在 repo 作歷史但不再是同等權威的現行規格。舊檔刪除／移動必須另獲授權。

---

## 12. 決策追溯、來源與舊規格取代對照

### 12.1 本輪產品決策群（均已由使用者確認）

| 決策群 | 核心定案 |
|---|---|
| 定位 | 個人教師完整工作管理；五大領域；排除獨立教材庫與學生個人成績 |
| 進度 | 依科目分組的班級清單＋詳細工作區；共用／不同大綱與獨立班級進度；多單元、未關聯課堂、自由文字紀錄、獨立下次計畫；儲存後可略過狀態確認；歷史與課表變更分離 |
| 作業 | 四個正常狀態、逾期計算、前三天／當日／逾期提醒、跨班獨立紀錄 |
| 評量 | 班級統計、可設定滿分、四狀態、保留取消紀錄 |
| 生命週期 | Project 必填學年學期但空白建立、封存唯讀；R6-1D 確認後原子刪除 Timetable 專屬依賴，不明引用仍阻擋 |
| 新學期複製 | 基礎設定／固定課選擇，預選全部 Timetable，教學歷史不複製 |
| 本機／還原 | 本機 10 份備份、手動 JSON、還原必先備份驗證、還原完整替換 |
| 雲端 | Google Drive appDataFolder、手動同步、衝突逐筆、雲端 10 份快照、故障證據額外保護 |
| 帳號 | 各帳號本機空間獨立；首次登入選擇複製；離線只用最近空間；切換需連線驗證 |
| 偏好 | 教學篩選依各教師課表在本機保存並跨重整；未來跟隨 Google 帳號仍須手動同步；提醒暫忽僅本次使用 |
| 授課時間 | 關聯課堂排定長度留歷史快照；未關聯紀錄可選填分鐘；同課堂多筆共用一次分配；1 分鐘調整、節數最後顯示兩位；單元／章節預計節數依 R6-1C-R2 雙向連動，舊不一致資料不背景重寫 |
| UI/UX | 教學 Sidebar 統一入口；班級進度／唯讀跨班比較／日期時間軸；單日課表圖示與 LessonEditor 教學資訊；桌面大綱分欄 Modal、手機逐層與紀錄全螢幕 Modal |
| Modal | ESC／取消、教學草稿三選項、新增留視窗、編輯關閉、記住篩選、七項例外 |
| 交付 | 教學先行；本機／雲端兩階段發布；三層驗收；Codex 每輪授權；唯一 Master |

### 12.2 來源檔案（僅分析，未刪改）

本次檢視 `/mnt/data` 中的原始資料：

1. `TOKI_DEVELOPMENT_MASTER.md` — V9、R5-S1、跨日活動稽核與 Codex 精簡上下文 Draft 1。
2. `roadmap.md` — 舊 v0.3.2 里程碑及後增的同專案 Timetable 複製（Phase 4C-3C-2E）。
3. `roadmap-BananaMSI.md` — 較早的 v0.3.2 Roadmap 基準。
4. `product-spec.md` — 舊 v0.3.2 規格及後增 Timetable 複製細節。
5. `product-spec-BananaMSI.md` — 較早的 v0.3.2 產品規格。
6. `architecture.md` — v4／v5／v6 的歷史資料模型、validator 與遷移策略。
7. `architecture-BananaMSI.md` — 經比對與 `architecture.md` **內容相同**，未重複納入規範正文。

另有 `TOKI_DEVELOPMENT_MASTER(1).md`，內容與第一項完全相同；屬重複副本，未視為額外獨立規範。故共有 **7 個原先指定的來源檔案、6 種不同檔案內容**；加上本對話中由使用者確認的後續決策。**沒有在此次執行中取得／執行 Git checkout 即時檢查。**

### 12.3 主要衝突與覆寫規則

| 舊文件敘述 | 現行處理 |
|---|---|
| 全域 Subject 可跨 Project 共用 | `[歷史／取代]` V9 Subject 為 Project-scoped；TeachingUnitSubject 負責配置 |
| Event 屬 Project 共用或只分類 TeachingUnit | `[歷史／取代]` V9 Meeting／Activity 按 Project＋Timetable 隔離 |
| 建 Project 立即建立預設教師課表／學校 | `[歷史／取代]` 新 Project 必填基本學期欄位，但不自動建立配置或課程 |
| 舊學期完整複製課表與歷史 | `[歷史／取代]` 新學期複製採明確選項、保留舊學期教學歷史 |
| V4 永久交換／永久結束標示完成 | `[待驗證]` 不能推定 Formal V9 有完整功能 |
| v0.3.2 排除 Google 同步 | `[歷史版本範圍]` 本次已列長期規劃，但未實作、不包含多人協作 |
| 舊版本 storage key、schema 與 migration 行為 | `[歷史／取代]` 只保留兼容背景；V9 實際契約需依現行程式驗證 |

### 12.4 文件邊界與未完成的技術選擇

**R5-C2 的 Activity 資料契約與 V9 擴充已有技術及自動化驗收，產品驗收仍依第 10.2 節。** R5-D-4S 已唯讀稽核 V10；R5-D-5A 提出第 09.7–09.11 節候選契約；R5-D-5B 確認四項計量語意並授權隔離測試資料上的 V11 資料基礎、Domain、Host 與 Adapter 實作。舊 writer 的隔離安全驗證見第 09.12–09.13 節；正式 V11 啟用與真實資料遷移未授權。R5 桌面／手機操作已正式人工驗收並凍結；作業／評量最終資料契約、Google OAuth 與 Drive 協定、同步競爭處理及其他領域的產品驗收，按各自階段處理。

---

## 文件發布與使用說明

- 本檔是 repository 中的**唯一權威 Master Specification**；產品決策與候選技術設計的證據性質分開標記。第 09.4–09.11 節記錄 2026-12-09 對 HEAD `9f6bc0ecf3c9de00bc02e0f62cb365a66ad3d788` 的唯讀判讀與 V11 候選，未重跑測試或實際操作使用者資料。
- 歷史授權不自動延伸。R5-D-5C-R5-R4 的方案 B、最小等待修正與完整驗證由本輪使用者另行明確核准；範圍及實際 PARTIAL 見第 09.16 節。原第 09.14／09.15 節的失敗與 Mac 當時待驗狀態保留。完成本輪後停止修改，等待最終審查；Git 寫入、正式 activation、真實資料操作及部署仍未授權。
