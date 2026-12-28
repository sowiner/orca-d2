# D2 Lang

用於 `.d2` 檔案的 Orca 外掛。編輯時使用 Orca 內建的 Source 編輯器，語法醒目提示由隨附的 TextMate 語法檔（`syntaxes/`）提供，註解、括號與自動閉合行為來自 `language-configuration.json`。編輯器分頁的檢視切換中提供唯讀的渲染檢視（`D2 Preview`），與 Source 並列。

預覽器在沙箱框架中呈現；`worker/main.ts`（trusted-worker）執行本機 `d2` 命令列工具（`d2 -` 從標準輸入讀取，`--theme 0` 淺色／`200` 深色），透過 `plugin.request('d2.render')` 回傳 SVG。二進位檔依序從 `D2_PATH`、`PATH` 上的 `d2`、`~/go/bin/d2`、`/opt/homebrew/bin/d2`、`/usr/local/bin/d2` 尋找。d2 的渲染錯誤會顯示在預覽面板。工具列有縮小、放大、比例顯示、Fit（整張圖放入面板，維持長寬比並置中）與 1:1（D2 原始大小）。滑鼠滾輪以指標為中心縮放；圖超出面板時可拖曳平移。

`orca plugin test .` 執行 `editor/sync.test.ts`（文件合併）與 `worker/main.test.ts`（以 stub `d2` 測試渲染契約，以 mock host 測試 `d2.loc` 片段讀取與 `d2.open`）；`orca plugin check .` 靜態檢查自訂編輯器。`orca plugin shot <plugin-key> --editor <file>` 將預覽畫面存成 PNG。載入 trusted-worker 需要核准：`orca plugin dev watch .` 會印出存取權限與 `--approve` 指紋。

`.d2` 的節點或連線可加 `link: "loc:<workspace 相對路徑>:<行>"`（產生方式見 `skills/codegraph-d2/SKILL.md`）。預覽會把這類連結轉成 `data-loc`，點擊後在預覽下方展開原始碼面板：顯示該行前後各 5 行，註解、字串、關鍵字、數字依亮／暗主題語法著色，行號欄與目標行底色高亮目標行；面板高度上限 42vh，長行水平捲動。標題列左側是檔案路徑與 `:行號`，右側「在編輯器開啟」（external-link 圖示；Orca `editor.open` 只能開到檔首，沒有行號參數）與「關閉」（X 圖示）兩個圖示按鈕，皆具 `aria-label` 與 tooltip。D2 為連結裝飾的 `appendix-icon` 徽章會被移除。路徑只在本機 workspace 找：focused workspace 優先，否則取最長根目錄且含該檔者；載入中與錯誤狀態（找不到檔案、行號超出範圍、路徑跳脫 `..` 或絕對路徑）直接顯示在面板內。worker 因此需要 `workspace:read` 與 `workspace:write` 權限，`orca plugin dev watch .` 會要求核准。`link: "loc:…"` 以外的一般連結照舊由沙箱處理。

`scripts/callgraph.mjs` 以 codegraph（與 codegraph MCP 共用的 `.codegraph/` 索引，需本機安裝 `codegraph` CLI）產生可點擊的 call graph：`node scripts/callgraph.mjs --symbol <名稱> [--file <路徑>] --repo <目錄> --depth 2 --out docs/diagrams/<主題>.d2`。它呼叫 `codegraph callees --json` 遞迴展開，輸出 `link: "loc:<路徑>:<行>"` 節點與呼叫邊，略過 constant 等非可呼叫節點、去重邊並耐循環；`docs/diagrams/preview-callgraph.d2` 是 `draw` 的範例。`node --test scripts/callgraph.test.mjs` 是其自我檢查（以假的 codegraph 執行檔跑）。

節點標籤顏色跟隨 D2 主題；若明確設定 `style.fill`，請一併設定 `style.font-color`（D2 不會依填色自動調整標籤對比）。

Orca 內建的 Source 編輯器有 Monaco LSP client，但外掛 manifest 沒有宣告 LSP／補全貢獻點，因此 Orca 不會為 `.d2` 提供 LSP 診斷。`d2` 命令列工具內建 `d2 lsp` 指令；若要接上，需要 Orca 目前尚未提供的貢獻點。

## 開發

```sh
orca plugin validate .
orca plugin dev watch .    # 將此資料夾載入 Orca，印出日誌並重新載入；按 Ctrl-C 卸載
orca plugin shot . --editor sample.d2
```

Orca 依外掛的安裝來源決定發行者名稱：GitHub 或 GitLab 上儲存庫的擁有者，或資料夾的 `local`。詳見 https://github.com/stablyai/orca/blob/main/docs/reference/plugin-authoring.md。
