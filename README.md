# D2 Lang

用於 `.d2` 檔案的 Orca 外掛。編輯時使用 Orca 內建的 Source 編輯器，語法醒目提示由隨附的 TextMate 語法檔（`syntaxes/`）提供，註解、括號與自動閉合行為來自 `language-configuration.json`。編輯器分頁的檢視切換中提供唯讀的渲染檢視（`D2 Preview`），與 Source 並列。

預覽器在沙箱框架中呈現；`worker/main.ts`（trusted-worker）執行本機 `d2` 命令列工具（`d2 -` 從標準輸入讀取，`--theme 0` 淺色／`200` 深色），透過 `plugin.request('d2.render')` 回傳 SVG。二進位檔依序從 `D2_PATH`、`PATH` 上的 `d2`、`~/go/bin/d2`、`/opt/homebrew/bin/d2`、`/usr/local/bin/d2` 尋找。d2 的渲染錯誤會顯示在預覽面板。工具列有縮小、放大、比例顯示、Fit（整張圖放入面板，維持長寬比並置中）與 1:1（D2 原始大小）。滑鼠滾輪以指標為中心縮放；圖超出面板時可拖曳平移。

`orca plugin test .` 執行 `editor/sync.test.ts`（文件合併）與 `worker/main.test.ts`（以 stub `d2` 測試渲染契約）；`orca plugin check .` 靜態檢查自訂編輯器。`orca plugin shot <plugin-key> --editor <file>` 將預覽畫面存成 PNG。載入 trusted-worker 需要核准：`orca plugin dev watch .` 會印出存取權限與 `--approve` 指紋。

節點標籤顏色跟隨 D2 主題；若明確設定 `style.fill`，請一併設定 `style.font-color`（D2 不會依填色自動調整標籤對比）。

Orca 內建的 Source 編輯器有 Monaco LSP client，但外掛 manifest 沒有宣告 LSP／補全貢獻點，因此 Orca 不會為 `.d2` 提供 LSP 診斷。`d2` 命令列工具內建 `d2 lsp` 指令；若要接上，需要 Orca 目前尚未提供的貢獻點。

## 開發

```sh
orca plugin validate .
orca plugin dev watch .    # 將此資料夾載入 Orca，印出日誌並重新載入；按 Ctrl-C 卸載
orca plugin shot . --editor sample.d2
```

Orca 依外掛的安裝來源決定發行者名稱：GitHub 或 GitLab 上儲存庫的擁有者，或資料夾的 `local`。詳見 https://github.com/stablyai/orca/blob/main/docs/reference/plugin-authoring.md。
