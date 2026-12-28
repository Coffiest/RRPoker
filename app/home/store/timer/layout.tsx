/**
 * タイマー画面(TV に映す本体)は、オーナー指示でリデザインの対象外(2026-12-28)。
 * アプリ全体の決まり(灰色の色味・折り返し・最小幅)が及ばないよう、ここで元の値に戻す。
 * 実体は globals.css の「タイマー本体は元のまま」。
 */
export default function TimerLayout({ children }: { children: React.ReactNode }) {
  return <div className="timer-original" style={{ display: 'contents' }}>{children}</div>
}
