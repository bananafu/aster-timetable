# Toki — Master Specification

> **文件性質**：單一長期產品／技術契約與 Codex 精簡上下文。**文件不是程式修改、schema/key 變更、Git 寫入或部署授權。**  
> **文件版本**：R5-D-5C-R4-UI 使用者決策整合 · 2026-12-16（技術與產品驗收分開）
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
- 常用驗證：`npm run test`、`npm run test -- --maxWorkers=1 --testTimeout=15000`、`npm run lint`、`npm run build`，以及 repo 既有 Playwright 腳本。曾有平行 runner 對 timeout 敏感，不能藉減少驗收範圍掩飾失敗。

### 00.3 最新已核定產品階段與下一步

**Roadmap 順序 [決策]**：先穩定 Formal V9 → 完成課表／跨日活動及永久異動缺口 → 教學進度 → 作業及評量 → Google 登入／手動 Drive 同步 → 全面發布驗收。先發布**完整教學功能本機版**，之後發布**Google 雲端正式版**。

**目前授權範圍**：R5-D-5C-R4-UI 將課程計畫 Modal 的清單、單元、章節及按需批次操作整合到隔離 V11 Preview；保留 R4 其他成果與單一 Host。獨立名稱的 schema 變更仍未授權。正式 V11 啟用、真實資料遷移、Git 寫入與部署仍未授權。第 09.4–09.11 節的舊能力矩陣及候選設計保留證據性質，不代表目前功能完成。

### 00.4 狀態快照

| 項目 | 狀態與證據性質 |
|---|---|
| Formal V9 專案／課表、科目班級、固定課程、單日異動、OneOff、跨 A/B 交換 | `[歷史驗收]` 有先前實作與測試報告；需重新確認當前 checkout |
| 單日 Meeting／Activity CRUD、5 分鐘步進、週首星期日、A/B／開學週次 UI、JSON 匯入匯出 | `[歷史驗收]` R5-B 系列報告 |
| 本機備份輪替修復 R5-S1 | `[歷史驗收]` Vitest 1585/1585、Playwright 41/41、lint/build PASS；當時未提交 |
| 跨日／全天 Activity（R5-C2） | `[歷史驗收]` Formal V9 實作；2026-11-22 報告：Vitest 1593/1593、相關 Playwright 9/9、lint/build PASS；2026-12-05 本輪完整 Playwright 43/43 PASS。產品驗收仍由使用者確認 |
| 永久修改／交換／結束 | `[待驗證]` 不得直接沿用舊 V4「完成」宣稱 |
| 教學進度 | `[待驗證]` V11 隔離 Preview 已有計畫、逐堂紀錄、班級／比較／時間軸及 Host／Adapter；R4-UI 的分層計畫 Modal 已接入 Preview，預設 Vitest 1754/1754、Playwright 108/108、lint/build PASS。獨立名稱需要另行核准相容 schema，使用者視覺與操作驗收尚未完成。正式 V11 啟用與真實遷移仍關閉 |
| 作業／評量 | `[規劃]` 產品需求已核定，尚未進入本輪實作範圍 |
| Google 登入／Drive 手動同步 | `[規劃]` 尚未實作 |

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
- 單元與章節名稱自由輸入，不強制自動編號；各有名稱、備註與預計授課節數。支援逐筆新增、批次貼上、拖曳排序與上下移動。桌面管理介面為左右分欄 Modal；手機採全螢幕逐層進入。課程計畫本身自由命名在現行 V11 缺少欄位，仍為阻斷缺口，不能以預設名稱或其他欄位假裝完成。
- 課程計畫操作流程的正式決策：保留「先建立單元，再逐筆／批次建立章節」及「先貼章節、勾選後原子分組」兩種方式；批次工具只在對應操作時顯示。計畫配置給班級後，課表、班級進度與時間軸的逐堂紀錄應讀取同一份計畫版本；同計畫多班各自保存進度與紀錄。紀錄仍支援自由文字、詳細內容、下次預計進度、備註、多選、時間分配與草稿。
- **R4-UI 已授權版面架構，具體視覺待使用者驗收**：正式 Preview 的桌面 Modal 左欄為計畫清單與可展開的單元／章節樹，右欄依選取項目只編輯計畫、單元或章節；手機採全螢幕逐層操作。建立與編輯分開，批次新增單元、批次新增章節、整理尚未分配章節各自按需開啟；欄位與操作沿用新增會議 Modal 的視覺層級及現有 token。一般教師介面不用 canonical、schema、外鍵等內部術語；資料安全提示仍保留。原隔離 HTML 僅作前版提案證據，不能代替正式 Modal 整合或使用者驗收。
- **獨立名稱技術缺口**：現行 `CourseOutlineV11` 僅有 scope、目前版本 ID 與建立時間；`OutlineRevisionV11` 僅有章節內容及時間，嚴格 validator 拒絕額外名稱欄位。不可濫用單元名稱、備註或另建平行權威儲存。需另外決定相容 schema、不可變版本語意、舊 writer、JSON 匯出匯入、備份還原及 migration，核准前停止名稱的 canonical 寫入修改。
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

## 08. Google 帳號與 Drive 手動同步 [決策；規劃中，未實作]

### 08.1 身分與資料隔離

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
| `CourseOutlineV11 {id:string, projectId:string, timetableId:string, subjectId:string, currentRevisionId:string, createdAt:string}`；`OutlineRevisionV11 {id:string, outlineId:string, createdAt:string, chapters: ChapterV11[]}`；`ChapterV11 {id:string, name:string, note:string, plannedLessons?:number, order:number, units: UnitV11[]}`；`UnitV11 {id:string, name:string, note:string, plannedLessons?:number, order:number}` | 大綱 owner 與既有 Subject 的 Project／Timetable 必須一致；同科目可有不同 outline ID。revision 為不可變快照；章節／單元 ID 在大綱內穩定，同一 ID 不可轉屬，`order` 在同層唯一且連續。名稱非空；預計節數如有則為有限非負數，章節值獨立，單元合計只作投影。複製產生全新大綱、revision、章節和單元 ID。 | 唯一 V11 大綱命令建立、複製、排序及發布新 revision；批次貼上整批驗證、單次 transaction。被配置、狀態或紀錄引用的 revision／單元只可保留歷史，不得硬刪或改寫；封存 Project 全部唯讀。 |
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

**實作與啟用邊界**：四項計量決策已於 R5-D-5B 確認；5B 資料基礎與後續 5C／R2／R3 的可見 UI、Host／Adapter 接線及本輪整合修正已獲隔離資料實作授權。這不代表完整技術或使用者 UI/UX 驗收完成，當輪測試須依實際報告核對。已知 V10 writer 無法被新 key 硬性阻擋；正式啟用保持關閉，真實資料遷移、canonical schema 變更、Git 寫入與部署均未授權。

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

**R5-C2 的 Activity 資料契約與 V9 擴充已有技術及自動化驗收，產品驗收仍依第 10.2 節。** R5-D-4S 已唯讀稽核 V10；R5-D-5A 提出第 09.7–09.11 節候選契約；R5-D-5B 確認四項計量語意並授權隔離測試資料上的 V11 資料基礎、Domain、Host 與 Adapter 實作。舊 writer 分歧安全及正式啟用仍待實測；真實資料遷移未授權。作業／評量最終資料契約、Google OAuth 與 Drive 協定、同步競爭處理，以及手機 UI 產品驗收，按各自階段處理。

---

## 文件發布與使用說明

- 本檔是 repository 中的**唯一權威 Master Specification**；產品決策與候選技術設計的證據性質分開標記。第 09.4–09.11 節記錄 2026-12-09 對 HEAD `9f6bc0ecf3c9de00bc02e0f62cb365a66ad3d788` 的唯讀判讀與 V11 候選，未重跑測試或實際操作使用者資料。
- 歷史 R5-D-5B checkpoint commit 授權不延伸到本輪。R5-D-5C-R4-UI 僅授權隔離 Preview 的課程計畫 Modal 整合與本檔決策更新；正式 V11 啟用、真實資料遷移、Commit／Push、部署仍須另行明確授權。
