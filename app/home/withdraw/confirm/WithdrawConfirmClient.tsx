'use client'

import PlayerBottomNav from "@/components/PlayerBottomNav"
import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { auth, db } from "@/lib/firebase"
import {
  collection,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore"
import HomeHeader from "@/components/HomeHeader"
import ChipDisclaimer from "@/components/ChipDisclaimer"

export default function WithdrawConfirmClient() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const amountParam = searchParams.get("amount")
  const commentParam = searchParams.get("comment") ?? ""
  const [unitLabel, setUnitLabel] = useState("")
  const [storeId, setStoreId] = useState<string | null>(null)
  const [error, setError] = useState("")

  const amount = Number(amountParam ?? 0)

  useEffect(() => {
    const fetchStore = async () => {
      const user = auth.currentUser
      if (!user) return
      const userSnap = await getDoc(doc(db, "users", user.uid))
      const data = userSnap.data()
      const currentStoreId = data?.currentStoreId ?? null
      setStoreId(currentStoreId)
      if (!currentStoreId) return

      const storeSnap = await getDoc(doc(db, "stores", currentStoreId))
      const storeData = storeSnap.data()
      const label = storeData?.chipUnitLabel
      setUnitLabel(label === "単位なし" ? "" : (label ?? ""))
    }

    fetchStore()
  }, [])

  const confirm = async () => {
    const user = auth.currentUser
    if (!user || !storeId) return
    if (!amount || amount < 1) {
      setError("金額が不正です")
      return
    }

    const balanceRef = doc(db, "users", user.uid, "storeBalances", storeId)
    const balanceSnap = await getDoc(balanceRef)
    const current = balanceSnap.data()?.balance ?? 0
    const currentNetGain = balanceSnap.data()?.netGain ?? 0
    
    if (current < amount) {
      setError("残高が不足しています")
      return
    }

    if (!balanceSnap.exists()) {
      setError("残高が不足しています")
      return
    }

    await updateDoc(balanceRef, { 
      balance: increment(-amount),
      netGain: increment(-amount)
    })
    await setDoc(doc(collection(db, "withdrawals")), {
      storeId,
      playerId: user.uid,
      amount,
      comment: commentParam,
      status: "completed",
      createdAt: serverTimestamp(),
    })

    router.replace("/home")
  }

  if (!amount) {
    return (
      <main className="min-h-screen pb-32">
        <HomeHeader homePath="/home" myPagePath="/home/mypage" />
        <div className="gutter mx-auto max-w-sm pt-[72px] text-center">
          <p className="text-[14px] text-label2">金額が指定されていません</p>
          <button
            type="button"
            onClick={() => router.replace("/home")}
            className="mt-6 rr-btn is-solid is-block min-h-[48px]"
          >
            ホームへ戻る
          </button>
        </div>
      <PlayerBottomNav />
      </main>
    )
  }

  return (
    <main className="min-h-screen pb-32">
      <HomeHeader homePath="/home" myPagePath="/home/mypage" />
      <div className="gutter pc-form mx-auto max-w-sm">
        <div className="pt-[72px] text-center">
          <h1 className="font-display text-[24px] font-bold text-label">確認画面</h1>
        </div>

        <div className="section-card mt-8 p-8 text-center">
          <p className="text-[12px] text-label2">ディーラーに見せてください</p>
          <div className="tech-num mt-4 text-[clamp(36px,13vw,56px)] font-bold leading-none tracking-tight text-label [overflow-wrap:anywhere]">
            <span className="flip-amount-bottom">{unitLabel}{amount}</span>
          </div>
        </div>

        {error && <p className="mt-4 text-center text-[13px] text-[#C62828]">{error}</p>}

        <button
          type="button"
          onClick={confirm}
          className="mt-6 rr-btn is-solid is-block min-h-[48px]"
        >
          確認してもらった
        </button>
        <ChipDisclaimer className="mt-4 text-center" />
      </div>
      <PlayerBottomNav />
    </main>
  )
}
