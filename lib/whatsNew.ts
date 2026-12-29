/**
 * 新機能のお知らせ(オーナー指定・2026-12-23)。
 *
 * アプデのたびに、ここの RELEASES の先頭に 1 つ足す(CLAUDE.md の「新機能のお知らせ」)。
 * - 足したあと最初にアプリ(ホーム)を開いたときに 1 度だけ、まとめてポップアップで出す(components/WhatsNew.tsx)。
 * - 見た印はアカウントに残す(users/{uid}.whatsNewSeen)。別の端末で開いても二度は出ない。端末にも写しを持つ。
 * - audience: 'store' は店舗アカウント(role === 'store')だけ、'player' はプレイヤーだけ、'all' は全員。
 * - アカウントを作る前のお知らせは出さない(date がアカウントの作成日より前)。
 * - id は一度出したら変えない(変えると、もう一度出てしまう)。
 */
export type Audience = 'all' | 'store' | 'player'

export type Release = {
  /** 変えない ID */
  id: string
  /** 出した日 YYYY-MM-DD */
  date: string
  audience: Audience
  title: string
  items: { title: string; body: string }[]
}

export const RELEASES: Release[] = [
  {
    id: '2026-12-29-stone',
    date: '2026-12-29',
    audience: 'all',
    title: '背景が石の模様に',
    items: [
      {
        title: '全画面の背景を変えました',
        body: 'アイボリーと金の石の模様が、ガラスのカード越しに透けて見えます。',
      },
    ],
  },
  {
    id: '2026-12-29-clear',
    date: '2026-12-29',
    audience: 'all',
    title: 'ガラスがもっと透けるように',
    items: [
      {
        title: '後ろがはっきり透けます',
        body: '下のメニュー・カード・ボタンを薄いガラスにしました。',
      },
    ],
  },
  {
    id: '2026-12-28-glass',
    date: '2026-12-28',
    audience: 'all',
    title: '画面がガラスのデザインに',
    items: [
      {
        title: '下のメニューと切り替え',
        body: '半透明のガラスになり、選んだ所へ光る板が滑ります。押す場所と使い方は変わりません。',
      },
      {
        title: 'カードもボタンも半透明に',
        body: 'すべての画面をそろえました。タイマー画面は今までどおりです。',
      },
    ],
  },
  {
    id: '2026-12-28-curve',
    date: '2026-12-28',
    audience: 'all',
    title: '偏差値の位置がひと目で分かるように',
    items: [
      {
        title: 'トナメ偏差値のカードに山のグラフ',
        body: '真ん中の一番高い所が偏差値50です。色が変わる所が、そのプレイヤーの位置です。',
      },
      {
        title: '背景を作り直しました',
        body: '柄をやめて、すべての画面を落ち着いた革の質感にそろえました。',
      },
    ],
  },
  {
    id: '2026-12-28-material',
    date: '2026-12-28',
    audience: 'all',
    title: '模様で何のカードか分かるように',
    items: [
      {
        title: '同じ内容は同じ見た目に',
        body: 'トナメ偏差値は黄色、残高は黒、店舗は白い模様です。どの画面で見ても同じ見た目になりました。',
      },
    ],
  },
  {
    id: '2026-12-28-apple',
    date: '2026-12-28',
    audience: 'all',
    title: 'ポップアップと設定の見た目を一新しました',
    items: [
      {
        title: '開き方と閉じ方をそろえました',
        body: '下から出る画面は、左上の × か、下へ引いて閉じます。右上の緑の印が「決定」です。',
      },
      {
        title: '設定が読みやすく',
        body: '設定の画面は、左に項目・右に内容の一覧になりました。使い方は今までと同じです。',
      },
    ],
  },
  {
    id: '2026-12-28-yellow',
    date: '2026-12-28',
    audience: 'all',
    title: '黄色を元の色に戻しました',
    items: [
      {
        title: 'いつもの黄色に',
        body: 'ボタン・偏差値カード・文字の黄色を、以前の色に戻しました。',
      },
      {
        title: 'タイマー画面も元のまま',
        body: 'タイマー画面の色と文字を、以前とまったく同じに戻しました。',
      },
    ],
  },
  {
    id: '2026-12-28-redesign-2',
    date: '2026-12-28',
    audience: 'all',
    title: '残りの画面も新しい見た目に',
    items: [
      {
        title: '全部の画面をそろえました',
        body: 'ログイン・チケット・フレンド・履歴・設定・ランキングなども同じ色と質感にしました。使い方は今までと同じです。',
      },
      {
        title: '戻るボタンは左上',
        body: '画面ごとに違っていた「戻る」の場所を、左上にそろえました。',
      },
    ],
  },
  {
    id: '2026-12-28-redesign',
    date: '2026-12-28',
    audience: 'all',
    title: '見た目が新しくなりました',
    items: [
      {
        title: '新しい色と質感',
        body: 'イエロー・ブラック・アイボリーの 3 色にそろえ、カードに質感を付けました。ボタンの場所と使い方は今までと同じです。',
      },
      {
        title: '小さい画面でも見やすく、押しやすく',
        body: '小さいスマホやタブレットでも文字やカードがはみ出さないようにし、小さかったボタンの押せる範囲を広げました。',
      },
    ],
  },
  {
    id: '2026-12-23-fit-end',
    date: '2026-12-23',
    audience: 'store',
    title: '終了時刻までに終わらせる',
    items: [
      {
        title: '「終了時刻を設定」ボタン',
        body: 'ホームのトナメ制御カード、PAY OUT の左に追加しました。RC ブレイクが終わると押せます。',
      },
      {
        title: '終わってほしい時刻から、ブラインドを自動で作り直す',
        body: '「あと○分」か「○時○分まで」を入れると、ヘッズのアベレージが 7BB 以下になるレベルまでに間に合うよう、次のレベルから先の時間を作り直します。序盤は長め・終盤は短め。確定する前に 1 レベルずつ見比べて直せます。',
      },
    ],
  },
  {
    id: '2026-12-23-battery',
    date: '2026-12-23',
    audience: 'all',
    title: '電池の減りと発熱を抑えました',
    items: [
      {
        title: 'ログイン・登録の画面で電池が減りにくく',
        body: '背景の飾りが画面を 1 秒に 60 回描き直し続けていたのを止めました。開いたままでもスマホが熱くなりにくくなります。',
      },
    ],
  },
]

export const SEEN_KEY = 'rrpoker.whatsNewSeen'

/** まだ見ていない、その人向けのお知らせ(新しい順)。 */
export function unseenReleases(opts: { role?: string | null; seen: string[]; createdAtMs?: number | null; releases?: Release[] }): Release[] {
  const list = opts.releases ?? RELEASES
  const seen = new Set(opts.seen)
  const isStore = opts.role === 'store'
  return list.filter(r => {
    if (seen.has(r.id)) return false
    if (r.audience === 'store' && !isStore) return false
    if (r.audience === 'player' && isStore) return false
    if (opts.createdAtMs) {
      // アカウントを作った日より前のお知らせは出さない(作った日と同じ日は出す)
      const end = new Date(`${r.date}T23:59:59`).getTime()
      if (Number.isFinite(end) && end < opts.createdAtMs) return false
    }
    return true
  })
}
