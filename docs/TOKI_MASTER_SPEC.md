# Toki — Master Specification

> **文件性質**：單一長期產品／技術契約與 Codex 精簡上下文。**文件不是程式修改、schema/key 變更、Git 寫入或部署授權。**  
> **文件版本**：R6-1B Firebase Authentication 隔離實作 · 2026-12-27（真實登入與 UI 人工驗收待完成；R5 技術驗收維持 PARTIAL）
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

**目前授權範圍**：R6-1B 僅於 R6 worktree 的明確 DEV Preview 旗標接入 Firebase Google Popup 身分驗證、歡迎頁、本機模式及帳戶入口；不關聯或隔離資料、不啟用正式 V11、不執行同步或真實資料遷移。實際範圍與驗收界線見第 09.19 節。R5 的方案 B 與回歸 PARTIAL 仍依第 09.16–09.17 節保留，R6-0 開發基線 PASS 見第 09.18 節。Git 寫入與部署未授權。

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
| Google 登入／Drive 手動同步 | `[R6-1B 隔離實作]` Firebase Google Popup 身分驗證僅接入可選 localhost DEV Preview；真實登入待使用者驗收。帳戶資料關聯／隔離、Drive 同步與正式環境啟用均未實作 |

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
- 班級屬明確的 Project／學校學制配置。可依國中 7/8/9、高中 1/2/3 與班號呈現如 701、802、910、101、202、310；既有資料須相容。
- Lesson、OneOff、Meeting、Activity 與相應課表異動依 **Project＋Timetable** 隔離；不能因為相同學校／任教配置，就把事件套用到其他教師。無法安全歸屬的舊異動保留為 unresolved，不參與正式排課。
- 教學進度以 Timetable 和班級／科目關聯；作業及評量依適當 Project、Timetable、班級／科目歸屬隔離，避免跨課表污染（具體實體形狀待設計）。

### 02.2 建立、編輯、封存、刪除 [決策]

- 新建 Project 一律空白（除必要專案基本欄位）。無教師課表時，依既有規格停用需要 Timetable 的新增課程入口。
- Project 可封存；**封存後全部內容唯讀**，包括進度、作業、評量等；修改前必須由使用者重新啟用。
- 刪除 Project：重大結構操作，先列出完整影響、完成備份／驗證、再明確確認。不得跨專案誤刪。
- **Timetable 只要仍有被引用的課程、異動、教學紀錄、作業或評量，就禁止永久刪除**。不得藉連動刪除繞過引用保護；是否需要獨立封存 Timetable 可列未來規劃，非已批准的新 UI。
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
- **返回操作**：現有導覽區顯示左箭頭與「返回課程計畫清單／返回課程計畫／返回單元」，依真實上一層決定；至少 44px 點擊高度，沿用既有 hover／focus。層內返回保留目前編輯值；離開有修改的計畫時保留三選草稿保護，乾淨返回不額外確認，不關閉整個 Modal 或重設其他狀態。
- 可先逐筆／批次建立並儲存全部上層單元，允許單元尚無章節；稍後選取單元，再逐筆／批次補齊章節。也可先批次貼上章節，從未分配清單勾選一個或多個、輸入上層單元名稱後一次歸入；提供全選／取消選取。未分配章節只留在隔離、可讀回、具 scope／revision／多分頁保護的規劃草稿，不寫入違反外鍵的 canonical 資料。按穩定 ID 分配而非同名猜測，已歸入者不得重複建立，正式發布維持單次原子寫入。
- 單元預計節數與各章節預計節數**分別設定**，另顯示章節預計節數加總；不得把上下層節數再相加為學期規劃總量。複製計畫建立新 ID；更換計畫保留舊配置、版本及歷史引用。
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
- **新模組**新增成功後 Modal 保持開啟，方便連續新增；編輯成功後關閉並更新列表。既有科目、班級管理的特殊「建立」入口或 Modal 連續新增契約優先保留，不能全面覆寫。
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

## 08. Google 帳號與 Drive 手動同步 [決策；身分驗證僅 DEV Preview 隔離實作，資料隔離與同步未實作]

### 08.1 身分與資料隔離

- **R6-1B 分階段決策**：先在明確啟用的隔離 DEV Preview 完成 Firebase Authentication／Google Popup 身分驗證。本輪登入後仍使用同一份既有本機測試資料；不建立帳戶資料所有權、帳戶 namespace 或同步。不同帳戶本機空間的下列長期契約保留，待 R6-1C 另行授權實作。正式入口未啟用帳戶功能。實際邊界見第 09.19 節。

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
- **預計節數**：章節與單元各自獨立設定；另外顯示單元預計節數加總。學期總量不得把章節值與其單元值相加。計畫值不等於已授課時數，也不隨逐堂紀錄自動修改。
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
| D12 章節 12、單元合計 10 | 分別顯示**章節預計 12 節／單元加總 10 節**，不顯示 22 節，不因不相等而偷偷改任一值。 |

**正式決策的操作邊界**：`B` 的可靠判定來源與教師選擇證據必須由 Domain 驗證。未分配時間不計入單元，但有效紀錄的時間仍計入班級／科目總量。重新關聯到已有群組若無法證明不會重複計量，拒絕該操作並保留雙方證據；教師可另行發起時間修正預覽。任何衝突都不能由 UI 默默決定。

### 09.8 V11 canonical contract [原候選設計；相容性與實作依程式及當輪證據]

`Scope = { projectId: string; timetableId: string; teachingUnitId: string; classId: string; subjectId: string }` 沿用 V10 五段所有權；大綱只用 `{projectId,timetableId,subjectId}`。V10 的 `SubjectV9` 實際含 `timetableId`（`src/types/v9.ts:7`），validator 亦檢查科目和教師課表一致（`src/data/validators/v10.ts:27`）；產品第 02.1 節的 Project 歸屬不能被誤讀為跨 Timetable 共用同一 Subject ID。所有新 ID 全域唯一且穩定，外鍵同時驗證完整 scope。**正式權威只在 V11 document 與單一 V11 Host**；草稿與偏好沒有正式教學紀錄或統計權限。

| 結構與欄位型別（`?` 可省略；`null` 為明確未知） | Identity／scope、外鍵、不變條件 | Mutation ownership、刪除及封存 |
|---|---|---|
| `CourseOutlineV11 {id:string, name?:string, projectId:string, timetableId:string, subjectId:string, currentRevisionId:string, createdAt:string}`；`OutlineRevisionV11 {id:string, outlineId:string, createdAt:string, chapters: ChapterV11[]}`；`ChapterV11 {id:string, name:string, note:string, plannedLessons?:number, order:number, units: UnitV11[]}`；`UnitV11 {id:string, name:string, note:string, plannedLessons?:number, order:number}` | 大綱 owner 與既有 Subject 的 Project／Timetable 必須一致；同科目可有不同 outline ID。計畫 name 為可變 metadata，缺省僅表示舊未命名資料，存在時必須為非空文字；新建／複製必填。revision 為不可變內容快照；章節／單元 ID 在大綱內穩定，同一 ID 不可轉屬，`order` 在同層唯一且連續。節數為有限非負數，上下層分別保存。複製產生全新大綱、revision、章節和單元 ID。 | 單一 V11 Host 建立、改名、複製及發布新 revision；改名只更新計畫 name，一般 mutation 不可移除已存在的 name。名稱＋內容修改共用一次 transaction；不可改寫舊 revision、配置、狀態、紀錄或時間。被引用歷史永久保留，封存唯讀。 |
| `ClassOutlineAssignmentV11 {id:string, ...Scope, outlineId:string, revisionId:string, effectiveStart:string, effectiveEnd?:string, createdAt:string}` | `classId` 屬同 Project／TeachingUnit，Subject 屬同 Project／Timetable，outline／revision 亦同 Subject。每個 class＋subject 在任一日期最多一個有效配置；多班可引用同一 revision。更換以結束舊配置並建立新配置的單次 transaction，不能改舊 ID、日期或歷史引用。 | 唯一配置命令先預覽受影響進度／紀錄，教師確認後寫入；有歷史引用的配置永久保留。班級、科目、Timetable、Project 的刪除須檢查配置及歷史外鍵；封存唯讀。 |
| `UnitProgressStateV11` 聯集：`{kind:'outline-unit', id:string, ...Scope, assignmentId:string, unitId:string, status:'not-started'\|'in-progress'\|'completed', createdAt:string, updatedAt:string}` 或 `{kind:'legacy-text', id:string, ...Scope, chapter:string, unit:string, status:同上, createdAt:string, updatedAt:string}` | 新狀態唯一鍵為 `(assignmentId,unitId)`，外鍵追至當時 revision 內的 unit；班級各有獨立狀態。舊 V10 row 保留原 ID 與文字，不猜測綁定。**缺席不是 `not-started`**，顯示未知；狀態變更只由獨立確認命令執行，不由紀錄儲存觸發。 | 單元狀態命令走 V11 Host、revision／receipt；歷史狀態不隨 outline 更換刪除。永久刪除受歷史引用保護，封存唯讀。 |
| `TeachingSessionV11 {id:string, ...Scope, date:string, lesson:LessonRefV10\|null, originalLesson:LessonRefV10\|null, timeGroupId:string, unitRefs:{assignmentId:string,unitId:string}[], legacyText?:{chapter:string,unit:string}, content:string, note:string, nextPlan:string\|null, status:'active'\|'cancelled', createdAt:string, updatedAt:string, history:SessionHistoryV11[]}`；history 保留 V10 `at/action/previousLesson/nextLesson` 原欄位，再以版本化動作加入未來變更證據 | 紀錄 ID 獨立於課堂；同課堂可多 ID。`lesson=null` 為未關聯，不能造假參照；`originalLesson` 和 `date` 不因重新關聯改寫。`unitRefs` 同 scope、去重且參照有效的歷史配置；若空，`content.trim()` 必須非空。`nextPlan=null` 表示未填，不與備註混用。遷移舊字串只進 `legacyText`，不建立 `unitRefs`。 | 建立、編輯、取消、恢復、重新關聯均由 V11 教學 Domain 命令預覽、驗證、單次 Host 寫入；狀態更新為後續獨立命令。永久刪除獨立授權、引用預覽、備份、二次確認；取消保留 row/history；封存唯讀。 |
| `TeachingTimeGroupV11 {id:string, ...Scope, association:{kind:'lesson',lesson:LessonRefV10}\|{kind:'unlinked',sessionId:string}, sourceLesson:LessonRefV10\|null, snapshot:{kind:'scheduled',startTime:string,endTime:string,timezone:'Asia/Taipei',durationMinutes:number,capturedAt:string}\|{kind:'unlinked-minutes',durationMinutes:number}\|{kind:'none'}\|{kind:'legacy-unknown'}, standardMinutes:number\|null, standardSource:'configuration'\|'teacher'\|'legacy-unknown', allocationMode:'auto'\|'manual'\|'legacy-unverified', unitMinutes:{assignmentId:string,unitId:string,minutes:number}[], allocationHistory:AllocationEvidenceV11[], createdAt:string, updatedAt:string}` | 同 scope＋同一次 lesson occurrence 只有一個現行時間群組，所有有效紀錄以 `timeGroupId` 共用；未關聯群組只對應一個 session。`scheduled` 快照 immutable，排定起訖與分鐘相符；`legacy-unknown` 與 `standardMinutes=null` 不產生已確認節數。有實際分鐘時基準須為正安全整數且來源可驗證。分鐘及分配皆安全整數、非負、1 分鐘精度，分配總和不超來源分鐘；剩餘為未分配時間，同單元 ID 只一筆。`none` 適用未關聯未填分鐘。來源單元集合改變而手動分配尚未確認時不得宣稱統計有效。 | 時間群組只能由教學 Domain 配合紀錄命令建立／調整，跨多筆紀錄同一 transaction；UI 不另算統計。原始快照、基準與分配歷史不因課堂異動或重新關聯改寫；時間修正另行預覽確認。重新關聯若目標群組已有衝突，阻擋自動合併並保留雙方證據。受紀錄引用的群組不可硬刪；封存唯讀。 |
| `TeachingPreferencesLocalV1 {version:1, projectId:string, timetableId:string, view:'class'\|'compare'\|'timeline', classId:string\|null, subjectId:string\|null, sort:'newest'\|'oldest', includeCancelled:boolean, updatedAt:string}`；`TeachingDraftLocalV1 {version:1, draftId:string, projectId:string, timetableId:string, classId:string, subjectId:string, mode:'create'\|'edit', recordId?:string, baseRevision:number, baseDigest:string, lessonSourceDigest:string\|null, updatedAt:string, payload:未提交紀錄欄位}` | 非權威、獨立本機 key，依 Project／Timetable 隔離；edit 必有 `recordId`，create 有穩定 `draftId`。載入先驗證 scope、有效 ID、來源 digest 與正式 revision；跨分頁草稿版本衝突時不覆寫。偏好失效 ID 清除並提示；草稿不進正式 JSON、有效紀錄或節數。 | 偏好／草稿本機 adapter 負責，不能建立第二個正式 Host。正式 receipt 確認後才清除相應草稿；封存、刪除、來源異動時隔離舊草稿並提示，不自動套用或刪除有價值的輸入。 |

**跨集合規則**：`activeProjectId` 仍是選取狀態；既有 Project、Timetable、School、TeachingUnit、Subject、TeachingUnitSubject、Class、RecurringLesson、OneOff、Override、Event、`teachingProgress`、`migrationWarnings` 在 V11 中不改既有欄位語意。課堂時間以當次 resolver 所得時段建快照（`src/lib/scheduleV9.ts:121`、`src/lib/scheduleV9.ts:183`），而非當前節次表反覆回算。大綱、配置、單元狀態、紀錄、時間群組的新增／刪除須納入 Project／Timetable／Subject／Class 引用保護；所有索引、計數、節數均由驗證過的 canonical document 投影，不另存平行權威計數。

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

### 09.19 R6-1B Firebase Authentication [隔離實作；真實登入與 UI 人工驗收待使用者執行]

- **決策與入口**：採 Firebase Authentication 模組化 SDK、Google Sign-in Popup、選擇性登入與記住本機模式。僅在 localhost DEV 且 `runtime=v11-preview&account-preview=1` 時掛載帳戶流程；原 `runtime=v11-preview` 不變，正式 Runtime Gate、V7／V9／V10 Host、V11 blocked 狀態及 Recovery 不變。歡迎頁、側邊欄底部帳戶選單與登出僅屬此隔離入口。已驗收的其他 UI／UX 不重排。
- **設定與工作階段**：Firebase Web app config 由 `.env.local` 讀取 `VITE_FIREBASE_API_KEY`、`VITE_FIREBASE_AUTH_DOMAIN`、`VITE_FIREBASE_PROJECT_ID`、`VITE_FIREBASE_APP_ID`；`.env.example` 為空白範本，`.env.local` 已由 `.gitignore` 排除。缺少設定時仍可進入本機模式；登入按鈕停用。Auth adapter 使用 `onAuthStateChanged` 等待初始狀態、`browserLocalPersistence`、`signInWithPopup` 與 `signOut`；Popup 取消、封鎖及網路失敗保留可重試狀態。沒有假登入或外部 Firebase 專案操作。
- **資料邊界**：登入只取得身分，既有本機 canonical document、備份、Recovery、草稿與偏好不因 UID 更換、複製、搬移、上傳或遷移。新 `toki-r6-auth-preview:local-mode` key 只記住隔離 Preview 的本機模式選擇；明確登出後回歡迎頁且移除該選擇，不刪除產品資料。帳戶 namespace、真正的帳戶資料隔離及跨裝置同步均留待後續獨立授權；未請求 Drive、Calendar 或 Gmail scope，也未建立 Firestore 依賴。
- **驗證界線**：僅執行 R6-1B 定向 Auth／入口／Formal Gate 測試、lint、TypeScript／build 與 diff check；mock Auth 測試不能當成真實 Google 登入、手機操作或 UI／UX 人工驗收。R5 技術判定仍 PARTIAL，R6-0 基線仍 PASS。正式環境、V11 activation、真實資料遷移、Commit／Push／部署均未授權。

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
| 生命週期 | Project 必填學年學期但空白建立、封存唯讀；有引用不得刪 Timetable |
| 新學期複製 | 基礎設定／固定課選擇，預選全部 Timetable，教學歷史不複製 |
| 本機／還原 | 本機 10 份備份、手動 JSON、還原必先備份驗證、還原完整替換 |
| 雲端 | Google Drive appDataFolder、手動同步、衝突逐筆、雲端 10 份快照、故障證據額外保護 |
| 帳號 | 各帳號本機空間獨立；首次登入選擇複製；離線只用最近空間；切換需連線驗證 |
| 偏好 | 教學篩選依各教師課表在本機保存並跨重整；未來跟隨 Google 帳號仍須手動同步；提醒暫忽僅本次使用 |
| 授課時間 | 關聯課堂排定長度留歷史快照；未關聯紀錄可選填分鐘；同課堂多筆共用一次分配；1 分鐘調整、節數最後顯示兩位；章節／單元預計節數分別設定 |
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
