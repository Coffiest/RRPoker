"use client"

import PageHead from "@/components/PageHead"
import { useRouter } from "next/navigation"
import HomeHeader from "@/components/HomeHeader"

export default function AccountLinkPage() {
  const router = useRouter()

  return (
    <main className="min-h-screen pb-24">
      <HomeHeader homePath="/home" myPagePath="/home/mypage" />
      <div className="pc-form page-w gutter mx-auto">
        <PageHead title="アカウント連携" />

        <div className="section-card text-center">
          <p className="text-[14px] text-label2">実装までしばらくお待ちください</p>
        </div>
      </div>
    </main>
  )
}
