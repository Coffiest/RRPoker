/**
 * カードの質感(public/textures/*.webp)を書き出す。
 *
 * 元は Uiverse.io の SVG フィルターの模様(下のクレジット)。そのまま画面に置くと、
 * スクロールのたびに端末がノイズと光の計算をやり直して電池を減らす(docs/BATTERY.md の 12)。
 * そこで、色をアプリの 3 色(黄 #F2A900・黒 #000000・アイボリー #FCF7DD)に合わせて
 * ここで 1 回だけ描き、軽い画像にして使う。色や濃さを変えたらこのスクリプトを実行し直す。
 *   node scripts/render-textures.cjs   (playwright と Python の Pillow が要る)
 *
 * From Uiverse.io by 3pple10 - https://uiverse.io/3pple10/stale-emu-55            → obsidian / stone-ivory
 * MIT License, Copyright (c) chase2k25 (chandu.exe), 3pple10
 * From Uiverse.io by chase2k25 - https://uiverse.io/chase2k25/modern-goat-58       → paper / grain-ink / grain-yellow
 * MIT License, Copyright (c) chase2k25 (chandu.exe)
 */
const { chromium } = require('playwright')
const { execFileSync } = require('child_process')
const path = require('path')
const OUT = path.join(__dirname, '..', 'public', 'textures')

/** 継ぎ目なく並べられる細かい粒(modern-goat-58)。光は点ではなく平行にして、並べたときに明るさの段が出ないようにした */
const grain = (bg, { scale, k, mode = 'overlay', op = 1 }) => ({
  w: 256, h: 256, q: 92, bg,
  filter: `<feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="3" stitchTiles="stitch" result="noise"/>
    <feSpecularLighting in="noise" surfaceScale="${scale}" specularConstant="${k}" specularExponent="20" lighting-color="#fff" result="specular"><feDistantLight azimuth="225" elevation="52"/></feSpecularLighting>
    <feComposite in="specular" in2="SourceGraphic" operator="in" result="lit0"/>
    <feComponentTransfer in="lit0" result="lit"><feFuncA type="linear" slope="${op}"/></feComponentTransfer>
    <feBlend in="SourceGraphic" in2="lit" mode="${mode}"/>`,
})

/** 画面の地。stale-emu-55 の元コードのまま(フィルタの数値・地のグラデーションを変えない)描き、明るさだけをアイボリー〜黄色に置き換える */
const stone = {
  w: 1000, h: 1000, q: 62, scale: 2, out: 1500, bg: 'linear-gradient(145deg, rgb(0, 0, 0), rgba(35, 35, 35, 0.9), rgb(50, 50, 50)), #fff',
  map: [[242, 213, 136], [250, 236, 188], [253, 249, 228]],
  filter: `<feTurbulence type="fractalNoise" baseFrequency="0.009" numOctaves="8" result="noise"/>
    <feSpecularLighting in="noise" surfaceScale="300" specularConstant="2000" specularExponent="20" lighting-color="#fff" result="specular"><fePointLight x="50" y="50" z="600"/></feSpecularLighting>
    <feComposite in="specular" in2="SourceGraphic" operator="in" result="litNoise"/>
    <feBlend in="SourceGraphic" in2="litNoise" mode="overlay"/>`,
}

const T = {
  // 黒い石。左上から光が当たり、右下へ沈む
  obsidian: {
    w: 1200, h: 800, q: 74, bg: 'linear-gradient(145deg, #000, #15140e 55%, #26231a)',
    filter: `<feTurbulence type="fractalNoise" baseFrequency="0.0016 0.0034" numOctaves="4" seed="23" result="n0"/>
      <feGaussianBlur in="n0" stdDeviation="7" result="noise"/>
      <feSpecularLighting in="noise" surfaceScale="420" specularConstant="1.05" specularExponent="9" lighting-color="#fff3c4" result="specular"><fePointLight x="980" y="-60" z="420"/></feSpecularLighting>
      <feComposite in="specular" in2="SourceGraphic" operator="in" result="l0"/>
      <feColorMatrix in="l0" type="matrix" values=".30 0 0 0 0 0 .28 0 0 0 0 0 .22 0 0 0 0 0 1 0" result="lit"/>
      <feBlend in="SourceGraphic" in2="lit" mode="screen"/>`,
  },
  'stone-ivory': stone, // 画面の地
  // 紙(白いカード)・黒いボタン・黄色い面の粒
  paper: grain('#FBF9F0', { scale: 2.2, k: 0.8, mode: 'soft-light', op: 0.55 }),
  'grain-ink': grain('#12110c', { scale: 2, k: 0.8, mode: 'screen', op: 0.13 }),
  'grain-yellow': grain('#F2A900', { scale: 2, k: 0.8, mode: 'soft-light', op: 0.5 }),
}

/** webp に書き出す。map があれば、明るい所ほど先頭の色になるよう明るさを色へ置き換える */
const PY = `
import sys, json
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB"); pal = json.loads(sys.argv[4]); out = int(sys.argv[5])
if pal:
    g = im.convert("L"); h = g.histogram(); n = sum(h); acc = 0; lo = hi = None
    for v, c in enumerate(h):
        acc += c
        if lo is None and acc >= n * 0.01: lo = v
        if hi is None and acc >= n * 0.995: hi = v
    lut = []
    for v in range(256):
        t = (1 - min(1, max(0, (v - lo) / (hi - lo))) ** 0.7) * (len(pal) - 1); k = min(int(t), len(pal) - 2)
        lut.append([round(pal[k][i] + (pal[k + 1][i] - pal[k][i]) * (t - k)) for i in range(3)])
    im = Image.merge("RGB", [g.point([c[i] for c in lut]) for i in range(3)])
if out: im = im.resize((out, out), Image.LANCZOS)
im.save(sys.argv[2], "WEBP", quality=int(sys.argv[3]), method=6)
`

;(async () => {
  const only = process.argv.slice(2)
  const b = await chromium.launch()
  for (const [name, t] of Object.entries(T)) {
    if (only.length && !only.includes(name)) continue
    const p = await b.newPage({ viewport: { width: t.w, height: t.h }, deviceScaleFactor: t.scale || 1 })
    await p.setContent(`<style>*{margin:0}body{background:#000;overflow:hidden}#a{position:absolute;left:${t.q<80&&!t.map?-160:0}px;top:${t.q<80&&!t.map?-160:0}px;width:${t.w+(t.q<80&&!t.map?320:0)}px;height:${t.h+(t.q<80&&!t.map?320:0)}px;background:${t.bg};filter:url(#f)}</style>
      <svg width="0" height="0" style="position:absolute"><filter id="f" x="0" y="0" width="100%" height="100%" ${t.map ? '' : 'color-interpolation-filters="sRGB"'}>${t.filter}</filter></svg><div id="a"></div>`)
    const png = path.join(require('os').tmpdir(), `tex-${name}.png`)
    await p.screenshot({ path: png })
    execFileSync('python3', ['-c', PY, png, path.join(OUT, name + '.webp'), String(t.q), JSON.stringify(t.map || null), String(t.out || 0)])
    await p.close()
  }
  await b.close()
})()
