# ojt-data

[產投課程快篩 train.cathome.tw](https://train.cathome.tw) 的公開資料：勞動部在職訓練網「產業人才投資方案」目前開放的課程，每天 05:30（台灣）由台灣機房 VM 抓一次。

- `data.json`：網頁讀的資料（`courses`、`updated`、`fetchedAt`）
- `fetch.mjs`：抓清單與每堂課詳情（單線、每筆間隔 1 秒）→ `raw.json`
- `build.mjs`：補上課時段、課程類別 → `data.json`；0 筆或缺欄位直接中止
- `vm/`：VM 上的 systemd timer
- 資料來源：勞動部勞動力發展署在職訓練網 https://ojt.wda.gov.tw （政府公開資訊，報名以官網為準）
