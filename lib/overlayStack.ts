// 重なって出る面(シート・確認)の共通の決まり。
// - 背後のスクロールは「何枚開いているか」で止める。1 枚ずつ元の値を覚えて戻すと、
//   先に開いた面が先に閉じたとき、止めたままの値へ戻って画面が動かなくなる。
// - Esc は一番上の面だけが受け取る。
const stack: symbol[] = []
let before = ''

export function pushOverlay(): { isTop: () => boolean; release: () => void } {
  const id = Symbol('overlay')
  if (stack.length === 0) { before = document.body.style.overflow; document.body.style.overflow = 'hidden' }
  stack.push(id)
  return {
    isTop: () => stack[stack.length - 1] === id,
    release: () => {
      const i = stack.indexOf(id)
      if (i < 0) return
      stack.splice(i, 1)
      if (stack.length === 0) document.body.style.overflow = before
    },
  }
}
