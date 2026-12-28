"use client"

import PageHead from "@/components/PageHead"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { auth, db } from "@/lib/firebase"
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore"
import HomeHeader from "@/components/HomeHeader"

type HistoryItem = {
  id: string
  type: "deposit" | "deposit_pending" | "deposit_rejected" | "withdraw" | "manual_adjustment"
  amount: number
  createdAt?: { seconds?: number }
  direction?: "add" | "subtract"
}

export default function HistoryPage() {
  const router = useRouter()
  const [items, setItems] = useState<HistoryItem[]>([])
  const [storeId, setStoreId] = useState<string | null>(null)
  const [unitLabel, setUnitLabel] = useState("")

  useEffect(() => {
    const fetchHistory = async () => {
      const user = auth.currentUser
      if (!user) return

      const userSnap = await getDoc(doc(db, "users", user.uid))
      const userData = userSnap.data()
      const currentStoreId = userData?.currentStoreId ?? null
      setStoreId(currentStoreId)
      if (!currentStoreId) return

      const storeSnap = await getDoc(doc(db, "stores", currentStoreId))
      const storeData = storeSnap.data()
      const label = storeData?.chipUnitLabel
      setUnitLabel(label === "単位なし" ? "" : (label ?? ""))

      const depositSnap = await getDocs(
        query(
          collection(db, "depositRequests"),
          where("playerId", "==", user.uid),
          where("storeId", "==", currentStoreId)
        )
      )
      const withdrawSnap = await getDocs(
        query(
          collection(db, "withdrawals"),
          where("playerId", "==", user.uid),
          where("storeId", "==", currentStoreId)
        )
      )
      const manualSnap = await getDocs(
        query(
          collection(db, "transactions"),
          where("playerId", "==", user.uid),
          where("storeId", "==", currentStoreId)
        )
      )

      const next: HistoryItem[] = []
      depositSnap.forEach(docSnap => {
        const data = docSnap.data()
        if (data.status === "pending") {
          next.push({ id: docSnap.id, type: "deposit_pending", amount: data.amount, createdAt: data.createdAt })
        } else if (data.status === "rejected") {
          next.push({ id: docSnap.id, type: "deposit_rejected", amount: data.amount, createdAt: data.createdAt })
        } else {
          next.push({ id: docSnap.id, type: "deposit", amount: data.amount, createdAt: data.createdAt })
        }
      })
      withdrawSnap.forEach(docSnap => {
        const data = docSnap.data()
        next.push({ id: docSnap.id, type: "withdraw", amount: data.amount, createdAt: data.createdAt })
      })
      manualSnap.forEach(docSnap => {
        const data = docSnap.data()
        next.push({
          id: docSnap.id,
          type: "manual_adjustment",
          amount: data.amount,
          createdAt: data.createdAt,
          direction: data.direction,
        })
      })

      setItems(next)
    }

    fetchHistory()
  }, [])

  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))
  }, [items])

  const getLabel = (item: HistoryItem) => {
    switch (item.type) {
      case "deposit":
        return "預入"
      case "deposit_pending":
        return "預入申請中"
      case "deposit_rejected":
        return "申請拒否"
      case "withdraw":
        return "引き出し"
      case "manual_adjustment":
        return "手動調整"
    }
  }

  const getColor = (item: HistoryItem) => {
    switch (item.type) {
      case "deposit":
        return "text-[#1E7B34]"
      case "deposit_pending":
        return "text-[var(--accent-ink)]"
      case "deposit_rejected":
        return "text-label3"
      case "withdraw":
        return "text-[#C62828]"
      case "manual_adjustment":
        return "text-[#B00020]"
    }
  }

  const getAmountLabel = (item: HistoryItem) => {
    if (item.type === "withdraw") return `-${unitLabel}${item.amount}`
    if (item.type === "manual_adjustment") {
      const sign = item.direction === "subtract" ? "-" : "+"
      return `${sign}${unitLabel}${item.amount}`
    }
    return `+${unitLabel}${item.amount}`
  }

  if (!storeId) {
    return (
      <main className="min-h-screen pb-24">
        <HomeHeader homePath="/home" myPagePath="/home/mypage" />
        <div className="page-w gutter mx-auto pt-[72px] text-center">
          <p className="rr-empty term-comment text-[14px] text-label2">入店中の店舗がありません</p>
          <button
            type="button"
            onClick={() => router.replace("/home")}
            className="mt-6 rr-btn is-solid is-block min-h-[48px]"
          >
            ホームへ戻る
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen pb-24">
      <HomeHeader homePath="/home" myPagePath="/home/mypage" />
      <div className="pc-page page-w gutter mx-auto">
        <PageHead title="チップ移動履歴" className="term-prompt-arrow" />

        {sortedItems.length === 0 ? (
          <p className="rr-empty term-comment text-center text-[13px] text-label2">履歴がありません</p>
        ) : (
          <div className="section-card k-rows" style={{ paddingTop: 4, paddingBottom: 4 }}>
            {sortedItems.map(item => (
              <div key={item.id} className="k-row justify-between">
                  <p className={`text-[14px] font-semibold ${getColor(item)}`}>{getLabel(item)}</p>
                  <p className="tech-num text-[15px] font-bold text-label">{getAmountLabel(item)}</p>
                </div>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
