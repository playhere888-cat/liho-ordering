# AR 怪獸槍戰原型

- 公開網址：https://monster-ar-shooter.onrender.com/（Render static site，2026-12-26 部署）
- 部署路徑：Cloudflare connector 缺 workers-scripts/pages 權限（403），改 Render；程式推到既有 repo `playhere888-cat/liho-ordering` 的 `ar-monster-shooter/` 子資料夾，Render service `monster-ar-shooter` rootDir 指該資料夾，push 自動部署。原怪獸派對 repo/正式站未動。
- 本體：`index.html` 單檔（相機 getUserMedia 後鏡頭、DeviceOrientation 方向角生成怪獸、拖曳備援、30 秒、COMBO、金怪獸 x3、炸彈扣分、Boss 血條、機關槍掉落、結算假排行榜＋本機最佳、WebAudio 音效、震動）。
- 連線：尚未接（單人原型）；舊 `src/worker.js` 是舊模式伺服器未沿用。下一步房間同步需 Cloudflare 權限或 Render web service + WebSocket。
- 驗證：`PLAYWRIGHT=/tmp/pwtest/node_modules/playwright-core node tools/sweep.mjs` 本地 13 PASS/0 FAIL（連跑兩次）；正式站 curl 200＋標題正確、browser 實抓大廳文字正確。
- 真機待測【暫定】：iPhone 相機授權、動作授權、轉身瞄準手感/方向、耗電。
- v2（2026-12-26，commit 66d2965）：街機光線槍風（INSERT COIN/PRESS START/HI-SCORE/STAGE 1、深色切角 HUD、LIFE、WARNING、STAGE CLEAR/CONTINUE 倒數、掃描線）；SVG 動畫怪獸 6 種（跳跳/飛行/探頭/金/炸彈/Boss，紅眼、受擊閃白、死亡粒子）；瞄準平滑濾波+磁吸鎖定+容差、校準/靈敏度、正面生成；街機換彈（6 發彈匣、往下壓/下滑/按鈕換彈、槍下沉填彈）；可撿武器 4 種（散彈範圍/機關槍連射/雷射穿透過熱/火箭炮爆炸，掉落率 17%、彈藥用完回玩具槍）。sweep 38 PASS/0 FAIL（本地連跑），正式站 curl 實抓 v2（INSERT COIN/STAGE 1/CONTINUE 皆在，57,182 bytes）；headless 外連被擋未跑正式站 sweep。真機手感【暫定】待使用者 iPhone 實測。
- v3（2026-12-26，commit 8228b17）：美式惡靈古堡風全面改版，改名「怪獣退治 KAIJU EXTERMINATION」（使用者未定案暫用）。RE 主選單（NEW GAME/CONTINUE、洋館走廊血漬霧氣背景圖）、心電圖血量 FINE/CAUTION/DANGER、右下大彈藥數字、細十字準心＋雷射紅點、命中血霧、受擊紅閃＋心跳、Boss WARNING 血字、結算 YOU DIED/STAGE CLEAR、膠片噪點＋暗角。怪獸改恐怖 SVG 6 種（殭屍犬/爬行變異體/蝙蝠怪/稀有發光變異體/臃腫爆裂體/Boss 巨型變異體，圖片生成怪獸被安全檢查擋下，改精細手繪 SVG）；槍改寫實生成圖 5 把（手槍/散彈/機關槍/雷射/火箭，黑底去背、base64 內嵌單檔 494KB）。玩法機制全保留。sweep 38 PASS/0 FAIL（連跑兩次），正式站實抓 v3（494,861 bytes、INSERT COIN 已消失）。真機手感【暫定】待 iPhone 實測。
- v4（2026-12-26）：美式復古街機＋HOTD 殭屍風融合。霓虹標題、半調網點、INSERT COIN/1UP/HI-SCORE；寫實殭屍生成素材 6 種（普通/快速/胖爆裂/爬行/Boss/稀有金，黑底去背透明、逼近縮放、受擊血霧、死亡倒下）；真實相機取景保留為底疊恐怖化（褐黃 sepia、霧氣、暗角、燈光閃爍、蜘蛛網、血漬、遠處剪影、蝙蝠、月亮烏雲、鬼影閃現、風聲呻吟合成音，強度隨波次升高、Boss 紅霧）；FPS 第一人稱槍身右下大面積＋開鏡 ADS 切換（放大裁切、狙擊鏡遮罩、容差更大、移動更慢）；互動教學 8 步（瞄準/射擊/開鏡/往下壓換彈/打武器箱撿槍/試射/分辨金胖殭屍/完成）＋局內即時提示（武器箱、換彈、首次新槍用法）；時長 1/2/3 分鐘可選預設 2 分鐘，波次節奏（19 秒戰鬥+5 秒喘息補給回血/武器箱、生成間隔拉長、Boss 收尾）。sweep 57 PASS/0 FAIL 連跑兩次。真機手感【暫定】待 iPhone 實測。
