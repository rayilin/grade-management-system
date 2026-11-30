# 學生與成績管理系統

使用 **Node.js + Express** 後端連接 Render PostgreSQL（`題庫系統`），並提供現代化網頁介面進行成績管理。

## 功能特色
- 單筆／多科成績同時新增、編輯、刪除
- 即時統計卡片（總筆數、學生數、總平均、及格率）
- 分數區間分布圖與各科目平均長條圖
- 依學號、姓名、班級搜尋，以及依科目、學期、及格狀態篩選與排序
- 匯出 UTF-8 CSV 成績單（支援 Excel 直接開啟不亂碼）

## 本機執行步驟

1. 安裝套件：
   ```bash
   npm install
   ```

2. 複製環境變數範本並填入 Render PostgreSQL 的 **External Database URL**：
   ```bash
   cp .env.example .env
   ```
   > 請到 Render Dashboard → `題庫系統` → **Connect** → 複製 **External Database URL** 貼到 `.env` 的 `DATABASE_URL`。

3. 啟動伺服器：
   ```bash
   npm start
   ```
   開啟瀏覽器前往 `http://localhost:3000` 即可使用（系統啟動時會自動建立 `grades` 資料表）。
