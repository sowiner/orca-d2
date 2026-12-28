# Debt

- [ ] `scripts/callgraph.mjs` 產出的 `.d2` 是快照，程式行號變動後 loc 連結會指到舊行（實例：`draw` 曾 203 行，改完變 277 行）｜ 風險：點節點看到別的函式片段 ｜ 觸發：改過圖中任一函式後，在該 repo 先 `codegraph sync` 再重跑 script

- [ ] click-to-source 未在 Orca 實機點擊驗證（僅 worker 單元測試，及 `d2` 證實 `link:` 輸出 `<a href>`）｜ 風險：隔離 iframe 的連結攔截或 `workspace.list`/`editor.open` 呼叫可能與假設有出入 ｜ 觸發：在 Orca 開含 `loc:` 連結的 `.d2`，實點節點與 Open in editor 確認
- [ ] `editor.open` 無行號參數，只開到檔首 ｜ 風險：從片段跳編輯器不是精準該行 ｜ 觸發：Orca host API 加入 line 參數時補傳
- [ ] `loc:` 路徑解析是啟發式（focused workspace 優先，其次最長根目錄）；同 repo 多 worktree 且焦點不在圖檔所在 workspace 時可能取錯 ｜ 風險：顯示另一 worktree 的原始碼片段 ｜ 觸發：使用者回報片段來自非預期 worktree
- [ ] `skills/codegraph-d2/SKILL.md` 無法由插件貢獻（manifest `contributes.skills` 仍保留），需手動掛載或複製到 agent 的 skills 目錄 ｜ 風險：agent 不會自動載入此 skill ｜ 觸發：Orca 開放 skills 貢獻格式，或要對外發佈 skill

- [ ] animated connections 縮放閃爍修正僅以 Chromium 模擬（tight mask 2.5x FPS 52→61）與 Orca 靜態 shot 驗證 ｜ 風險：Orca 實際縮放視窗仍可能因版本差異閃爍 ｜ 觸發：在 Orca 開啟含 `icon.style.animated` 的圖並放大後仍見閃爍

- [ ] 淺色主題未拍 shot 實證（Orca 視窗可見時 `--theme light` 不重繪，維持深色）；worker 的 light→theme 0 有單元測試，frame 端以 `html.dark` class 判斷 ｜ 風險：淺色配色未實看 ｜ 觸發：Orca 視窗最小化或隱藏時跑 `orca plugin shot . --editor sample.d2 --theme light`
- [ ] SVG 回應受 plugin.request 1 MiB 上限；含大量圖示/圖片的圖會失敗（顯示 worker 錯誤）｜ 風險：大圖無法預覽 ｜ 觸發：真有 >1 MiB SVG 需求時改走 storage 或 image 檔案
- [ ] D2 語法高亮未在 Orca 實拍確認（僅 validate + JSON 解析）；語法規則為精簡版，未涵蓋所有 shape/屬性關鍵字 ｜ 風險：部分語法未上色 ｜ 觸發：實際開 `.d2` 看 Source 配色或補規則時
- [ ] `.d2` 無 LSP 診斷/跳轉：Orca 內建 Source 有 Monaco LSP client（`lspLanguageFeatures-*.js`），但插件 manifest 無 LSP/completion 貢獻點；`d2 lsp` 存在但無法接上。目前只有預覽窗顯示 d2 編譯錯誤 ｜ 風險：編輯器內無診斷/補全 ｜ 觸發：Orca 未來提供 language server 貢獻時接 `d2 lsp`
- [ ] 節點字色不自動依 `style.fill` 對比（D2 實測：深色主題 `fill: "#FFFFFF"` 文字仍 `#CDD6F4`，無法閱讀）；改用 D2 原生 `style.font-color`，不做 SVG 後處理 ｜ 風險：白底節點字不可讀 ｜ 觸發：若要 previewer 自動對比，需在 worker 依 fill 亮度改 SVG text fill（需幾何對應，脆弱）
- [ ] Orca 是否真的打包 pyright 未確認：單詞邊界掃 app.asar 與 unpacked out 皆 0（先前 28 筆為 `copyright` 子字串假陽性），只確認 LSP client 資產存在 ｜ 風險：對內建 LSP 支援語言判斷錯誤 ｜ 觸發：要宣稱內建有哪些語言伺服器前，先找到 server 實際位置
- [ ] tool bar 按鈕、滾輪縮放、拖曳平移未以自動化實測（`shot --act` 需視窗隱藏/最小化，實際視窗可見時拒絕；wheel 也無法經 act 送出）；僅確認預設 Fit 狀態 PNG 正常 ｜ 風險：實際縮放/捲動交互可能有邊界問題 ｜ 觸發：在 Orca 開啟 sample.d2 的 D2 Preview 手動點 + / Fit / 1:1、滾輪、拖曳
- [ ] Orca 按鈕文字「試用」改為「開啟」目前直接改本機 `Orca.app` 的 `zh-Hant-*.json`（`auto.components.settings.pluginInstallAction.tryIt`），未送上游 `stablyai/orca`；Orca 更新會覆蓋且 `codesign -v` 會失敗（a sealed resource is missing or invalid） ｜ 風險：更新後回退、簽章驗證失敗 ｜ 觸發：Orca 更新後按鈕變回「試用」，或要發上游 PR 時改 `src/renderer/src/i18n/locales/zh-Hant.json`
