# 裂隙獵人 Rift Hunters

Meta Quest 3 的 WebXR 混合實境 (MR, Mixed Reality) 射擊遊戲。遊戲會讀取頭盔的空間設定 (Space Setup) 房間掃描，外星生物會從你家**真實的牆面和天花板**打開裂隙鑽出來。

- 不需要安裝 App，用 Quest 3 內建瀏覽器開網址就能玩
- 純前端：three.js + WebXR，沒有建置步驟 (build step)

## 在 Quest 3 上玩

1. 在頭盔完成**空間設定**：設定 → 實體空間 (Physical Space) → 空間設定 (Space Setup) → 設定。依照指示環顧房間，掃描完成後可以手動標記沙發、桌子等家具。
2. 打開 Quest 的**瀏覽器 (Browser)**，前往遊戲網址（GitHub Pages）。
3. 按「進入 MR 混合實境」。系統詢問是否允許存取**空間資料**時，選「允許」。
4. 看到「房間掃描已載入」後，扣扳機開始。

| 按鍵 | 功能 |
|---|---|
| 扳機 (Trigger) | 射擊（左右手各一把槍） |
| A / X | 開始或重新開始 |
| B / Y | 顯示或隱藏房間掃描網格 |
| 按下搖桿 | 切換「歐洲皇宮」布景 |
| Meta 鍵 | 離開遊戲 |

## 歐洲皇宮布景

靈感來自凡爾賽宮：白金色鑲板牆、凡爾賽拼花地板 (parquet de Versailles)、藍天雲彩天頂壁畫、水晶吊燈、拱形鏡牆、燭台壁燈、紅絲絨窗簾，掛畫換成風景油畫。所有圖案都是程式即時繪製，沒有外部圖檔。

- **安全設計**：真實的門、窗會在虛擬牆上挖洞保留可見；家具和地上的雜物會從虛擬地板「穿出來」。讀不到整個房間網格時，地板改成半透明。
- 虛擬牆面比真實牆面往內推 5 公分，避免和掃描網格互相干擾 (z-fighting)；子彈和傳送門會落在虛擬牆面上。
- 鏡子會在布景建好後用 CubeCamera 拍一次全景，反射出吊燈和金飾。
- 靜態物件會依材質合併、燭火改用 InstancedMesh，減少繪製呼叫 (draw call)。

## 技術重點

| 功能 | 做法 |
|---|---|
| 讀取房間 | WebXR `plane-detection`（牆、地板、桌面平面）與 `mesh-detection`（整個房間的三角網格 global mesh 和家具體積） |
| 沒掃描過 | 呼叫 `session.initiateRoomCapture()` 請系統開始空間設定，仍拿不到資料就改用 5×5 公尺的虛擬房間 |
| 遮擋 (occlusion) | 把房間幾何用「只寫深度、不畫顏色」的材質畫出來，躲在沙發後面的敵人會被真實沙發擋住 |
| 碰撞 (collision) | 用 three-mesh-bvh 對房間網格做射線檢測：子彈打牆留下焦痕、敵人撞到家具會反彈 |
| 出生點 | 從玩家頭部往四周射線，打到牆面或天花板的位置就開裂隙 |
| 音效 | Web Audio 程式合成 + 空間音效，不需要音檔 |

## 檔案結構

```
index.html        首頁、操作說明、import map
src/main.js       遊戲流程、XR session、控制器、桌機預覽模式
src/room.js       房間掃描資料 → 遮擋 / 碰撞幾何
src/enemies.js    傳送門、三種敵人與 AI、敵方能量球
src/weapons.js    雷射槍模型、子彈
src/effects.js    粒子、焦痕、衝擊波、得分字
src/hud.js        手腕面板與訊息面板
src/audio.js      合成音效
src/palace.js     歐洲皇宮布景
```

## 本機開發

WebXR 需要 HTTPS 或 localhost：

```bash
python3 -m http.server 8000
```

用桌機瀏覽器開 `http://localhost:8000`，按「桌機預覽」可以用滑鼠測試遊戲邏輯。要在頭盔上測試本機版本，可以用 USB 連接並執行 `adb reverse tcp:8000 tcp:8000`，再用 Quest 瀏覽器開 `http://localhost:8000`。
