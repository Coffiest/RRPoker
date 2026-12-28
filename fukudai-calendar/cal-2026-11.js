const { chromium } = require('playwright');
const path = require('path');
const what = { 12: 'ビギナーズトーナメント', 18: '実践式講習会<small>教えてもらいながらトナメ</small>', 19: '講習会', 26: 'ビギナーズトーナメント' };
const act = { 12: ['はりひと', 'ひろき'], 18: ['はりひと', 'りゅうたろう', 'ひろき'], 19: ['ひろき'], 26: ['ひろき'] };
const first = new Date(2026, 10, 1).getDay(); // 0=日
const cells = [];
for (let i = 0; i < first; i++) cells.push('<div class="c empty"></div>');
for (let d = 1; d <= 30; d++) {
  const w = (first + d - 1) % 7, a = act[d];
  cells.push(`<div class="c ${a ? 'on' : ''} ${w === 0 ? 'sun' : w === 6 ? 'sat' : ''} ${d === 7 ? 'ev' : ''}"><span class="d">${d}</span>${d === 7 ? '<span class="tag">EVENT</span><div class="wh">RRST<small>Runner Runner 2周年記念大会</small></div>' : ''}${a ? `<span class="tag">活動日!</span><div class="wh">${what[d]}</div><div class="st">${a.map((n) => `<span>${n}</span>`).join('')}</div>` : ''}</div>`);
}
while (cells.length % 7) cells.push('<div class="c empty"></div>');
const dow = ['日', '月', '火', '水', '木', '金', '土'];
const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Oswald:wght@500;700&family=Noto+Sans+JP:wght@500;700;900&display=swap" rel="stylesheet">
<style>
@page { size: A4 landscape; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: 'Noto Sans JP', sans-serif; color: #fff; }
.page { width: 297mm; height: 210mm; padding: 12mm 14mm; background: radial-gradient(120% 90% at 15% 0%, #F7A048 0%, #E5701F 40%, #A8410E 78%, #4A1A06 100%); position: relative; overflow: hidden; }
.head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid rgba(255,255,255,.8); padding-bottom: 3mm; margin-bottom: 4mm; }
.head .k { font-family: Oswald; font-weight: 700; letter-spacing: .3em; font-size: 13px; color: #24100A; }
.head h1 { font-family: Anton; font-weight: 400; font-size: 54px; line-height: 1; }
.head h1 small { font-family: 'Noto Sans JP'; font-weight: 900; font-size: 22px; margin-left: 10px; }
.head .ttl { font-weight: 900; font-size: 20px; text-align: right; }
.grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 5px; }
.dw { text-align: center; font-family: Oswald; font-weight: 700; font-size: 14px; background: #24100A; color: #FFE2B8; border-radius: 6px; padding: 4px 0; }
.dw.sun { color: #FF9B9B; } .dw.sat { color: #9BC4FF; }
.c { height: 25mm; border-radius: 8px; background: rgba(36,16,10,.35); padding: 6px 8px; position: relative; }
.c.empty { background: transparent; }
.c .d { font-family: Anton; font-size: 20px; line-height: 1; }
.c.sun .d { color: #FFD0D0; } .c.sat .d { color: #D6E6FF; }
.c.on { background: #fff; color: #24100A; box-shadow: 0 4px 14px rgba(0,0,0,.25); }
.c.on .d { color: #C2531A; }
.c .tag { position: absolute; top: 7px; right: 8px; font-family: Oswald; font-weight: 700; font-size: 10px; letter-spacing: .05em; font-family: 'Noto Sans JP'; font-weight: 900; background: #C2531A; color: #fff; border-radius: 4px; padding: 1px 6px; }
.c .wh { font-weight: 900; font-size: 11.5px; margin-top: 2px; line-height: 1.2; white-space: nowrap; letter-spacing: -.02em; }
.c .wh small { display: block; white-space: normal; font-size: 9.5px; font-weight: 700; color: #6b3a1c; }
.c.ev { background: #24100A; color: #FFE2B8; border: 2px solid #FFE2B8; }
.c.ev .d { color: #FFE2B8; } .c.ev .wh small { color: #FFE2B8; }
.c .st { display: flex; flex-wrap: wrap; gap: 2px; margin-top: 3px; }
.c .st span { font-size: 9.5px; line-height: 1.5; font-weight: 700; background: #24100A; color: #FFE2B8; border-radius: 999px; padding: 0 5px; }
.foot { margin-top: 3mm; display: flex; gap: 5mm; }
.box { flex: 1; background: rgba(36,16,10,.55); border-radius: 10px; padding: 10px 14px; font-weight: 700; font-size: 14px; line-height: 1.6; }
.box .t { font-family: Oswald; letter-spacing: .2em; font-size: 11px; color: #FFE2B8; display: block; }
.box b { color: #FFE2B8; font-size: 17px; }
.legend { font-size: 11px; font-weight: 500; }
</style></head><body><section class="page">
<div class="head"><div><div class="k">FUKUDAI POKER CIRCLE</div><h1>NOVEMBER 2026<small>活動カレンダー</small></h1></div>
<div class="ttl">福大ポーカーサークル<div class="legend">白いマス = 活動日 / 名前 = 出勤スタッフ / 11/7 = RRST</div></div></div>
<div class="grid">${dow.map((d, i) => `<div class="dw ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${d}</div>`).join('')}${cells.join('')}</div>
<div class="foot">
<div class="box"><span class="t">NOVEMBER</span>11月の活動日は <b>12(木)・18(水)・19(木)・26(木)</b> の4日間!</div>
<div class="box"><span class="t">FROM DECEMBER</span>12月以降は <b>毎週水曜 or 毎週木曜</b> で活動!!<br>どちらにするかは、11月の集まり具合を見て決めます。</div>
</div></section></body></html>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1123, height: 794 }, deviceScaleFactor: 3 });
  await p.setContent(html, { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  await p.pdf({ path: path.join(__dirname, '福大ポーカーサークル_活動カレンダー_2026年11月.pdf'), width: '297mm', height: '210mm', printBackground: true });
  await p.screenshot({ path: path.join(__dirname, '福大ポーカーサークル_活動カレンダー_2026年11月.png'), clip: { x: 0, y: 0, width: 1123, height: 794 } });
  await b.close(); console.log('ok');
})();
