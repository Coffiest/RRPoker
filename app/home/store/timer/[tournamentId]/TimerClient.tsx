"use client"

import { showToast } from "@/lib/toast"
import { nextTemplateBlind } from "@/lib/blindTemplate"
import { useEffect, useMemo, useRef, useState } from "react"
import { FiTrash2, FiX } from "react-icons/fi"
import { addDoc } from "firebase/firestore"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import { auth, db } from "@/lib/firebase"
import { doc, getDoc, updateDoc, onSnapshot, collection } from "firebase/firestore"
import { createPortal } from "react-dom"
import { computeLiveLevelState } from "@/lib/timerCompute"
import { hasWaiting, keepWaiting, levelNumberAt } from "@/lib/waitingLevel"
import { resolveTimerTheme } from "@/lib/timerTheme"
import { syncPresetToTournaments } from "@/lib/presetSync"
import { ensureClockCalibrated, getServerNow } from "@/lib/serverClock"
import { maybeWriteRcEstimate } from "@/lib/rcEstimateWriter"

// ── Audio ──────────────────────────────────────────────────────────────────
const AudioContextClass =
  typeof window !== "undefined"
    ? (window.AudioContext || (window as any).webkitAudioContext)
    : null

let audioCtx: AudioContext | null = null

function getAudio(): AudioContext | null {
  if (!AudioContextClass) return null
  if (!audioCtx) audioCtx = new AudioContextClass()
  return audioCtx
}

const audioBuffers: Record<string, AudioBuffer | null> = {
  levelup: null, tensec: null, countdown: null,
}

function loadAudioFiles() {
  const ctx = getAudio()
  if (!ctx) return
  ;["levelup", "tensec", "countdown"].forEach(async (name) => {
    try {
      const res = await fetch(`/${name}.mp3`)
      const arr = await res.arrayBuffer()
      audioBuffers[name] = await ctx!.decodeAudioData(arr)
    } catch { }
  })
}

// 音を鳴らしていない間は音の装置を眠らせる(電池対策・2026-11-16)。
// AudioContext は動いている(running)間ずっと端末の音声回路を起こしたままにする。鳴らし終えて 4 秒で suspend する
let audioIdleTimer: ReturnType<typeof setTimeout> | null = null
function scheduleAudioSleep() {
  if (audioIdleTimer) clearTimeout(audioIdleTimer)
  audioIdleTimer = setTimeout(() => { if (audioCtx && audioCtx.state === "running") void audioCtx.suspend().catch(() => {}) }, 4000)
}

// 埋め込み表示(見るだけ・縮小のプレビュー)では音を鳴らさず、音の装置も作らない
let soundOff = false

async function playSound(name: string) {
  if (soundOff) return
  const ctx = getAudio()
  if (!ctx) return
  try {
    if (ctx.state === "suspended") await ctx.resume()
    const buffer = audioBuffers[name]
    if (!buffer) { scheduleAudioSleep(); return }
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.connect(ctx.destination)
    src.start(0)
    scheduleAudioSleep()
  } catch { }
}

// ── Types ──────────────────────────────────────────────────────────────────
type BlindLevel = { type: "level"; smallBlind: number | null; bigBlind: number | null; ante: number | null; duration: number | null; comment?: string | null}
type BreakLevel = { type: "break"; duration: number | null; comment?: string | null}
// 自動スタートの「Waiting for start」(lib/waitingLevel.ts)。表には出さず、タイマーの表示だけに使う
type WaitingLevel = { type: "waiting"; duration: number | null; comment?: string | null; smallBlind?: undefined; bigBlind?: undefined; ante?: undefined }
type Level = BlindLevel | BreakLevel | WaitingLevel

// ══════════════════════════════════════════════════════════════════════════
export default function TimerClient() {
  const [audioUnlocked, setAudioUnlocked] = useState(false)

  function unlockAudio() {
    if (audioUnlocked || soundOff) return
    const ctx = getAudio()
    if (!ctx) return
    ctx.resume().then(() => {
      const buf = ctx.createBuffer(1, 1, 22050)
      const src = ctx.createBufferSource()
      src.buffer = buf; src.connect(ctx.destination); src.start(0)
      setAudioUnlocked(true)
      scheduleAudioSleep()
    })
  }
  useEffect(() => { ensureClockCalibrated() }, [])

  const params = useParams()
  // プレイヤー側の埋め込み表示(?store=<店舗ID>&view=1)。見るだけで、何も書き込まない
  const searchParams = useSearchParams()
  const viewStoreId = searchParams.get("store")
  const viewOnly = searchParams.get("view") === "1"
  // 店舗ホームのカードなどに縮めて埋め込んだ表示(?embed=1)。音は鳴らさない(電池対策・2026-11-16)
  const embedded = viewOnly || searchParams.get("embed") === "1"
  // 埋め込みでは音の装置を作らない(見るだけの表示で音声回路を起こさない)
  // ?mute=1: 全画面などで表示はそのまま(点滅あり)、音だけ親の画面(lib/timerSounds.ts)に任せる
  const muted = embedded || searchParams.get("mute") === "1"
  useEffect(() => { soundOff = muted; if (!muted) loadAudioFiles() }, [muted])
  const tournamentId = params.tournamentId as string

  const [storeId, setStoreId] = useState<string | null>(null)
const [isPresetModalOpen, setIsPresetModalOpen] = useState(false)
  const [presetName, setPresetName] = useState("")
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null)
  const [levels, setLevels] = useState<Level[]>([{ type: "level", smallBlind: null, bigBlind: null, ante: null, duration: null }])
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)
  const [currentLevelIndex, setCurrentLevelIndex] = useState(0)
  const [isRunning, setIsRunning] = useState(false)
  const [timeRemaining, setTimeRemaining] = useState<number>(0)
  // Wall-clock timer:
  //   levelStartedAtMs  = when the timer last started/resumed
  //   levelStartedRemaining = timeRemaining at that exact moment (frozen snapshot)
  //   displaySeconds = levelStartedRemaining - (Date.now() - levelStartedAtMs)
  // Using a frozen snapshot instead of live timeRemaining makes the display immune to
  // any external writes to timeRemaining (e.g. old cached code still decrementing it).
  const [levelStartedAtMs, setLevelStartedAtMs] = useState<number | null>(null)
  const [levelStartedRemaining, setLevelStartedRemaining] = useState<number>(0)
  const [tickNow, setTickNow] = useState(Date.now())

  // ── Responsive scale: fit the fixed design (1440×900) into any viewport ──
  const DESIGN_W = 1440
  const DESIGN_H = 900
  const [scale, setScale] = useState(1)
  const [scaleOffset, setScaleOffset] = useState({ x: 0, y: 0 })
  useEffect(() => {
    function compute() {
      const s = Math.min(window.innerWidth / DESIGN_W, window.innerHeight / DESIGN_H)
      setScale(s)
      setScaleOffset({
        x: Math.max(0, (window.innerWidth - DESIGN_W * s) / 2),
        y: Math.max(0, (window.innerHeight - DESIGN_H * s) / 2),
      })
    }
    compute()
    window.addEventListener("resize", compute)
    return () => window.removeEventListener("resize", compute)
  }, [])

  const [tournamentName, setTournamentName] = useState("")
  const [entry, setEntry] = useState(0)
  const [reentry, setReentry] = useState(0)
  const [addon, setAddon] = useState(0)
  const [bust, setBust] = useState(0)
  // RC 後の再計算(lib/endEstimate.ts)がもう大会に書かれているか
  const [hasRcEstimate, setHasRcEstimate] = useState(false)
  const [entryStack, setEntryStack] = useState(0)
  const [reentryStack, setReentryStack] = useState(0)
  const [addonStack, setAddonStack] = useState(0)
  const [prizePool, setPrizePool] = useState<Record<string, { amount: number; text?: string }>>({
    "1": { amount: 0 }, "2": { amount: 0 }, "3": { amount: 0 },
    "4": { amount: 0 }, "5": { amount: 0 }, "6": { amount: 0 },
  })
  const [comment, setComment] = useState("")
  const [blindPresets, setBlindPresets] = useState<any[]>([])
  const [selectedPreset, setSelectedPreset] = useState<string>("")
  const [customBlindLevels, setCustomBlindLevels] = useState<Level[] | null>(null)
  const [tournamentBlindPresetId, setTournamentBlindPresetId] = useState<string>("")
  const [tournamentLoaded, setTournamentLoaded] = useState(false)
  const autoAppliedRef = useRef(false)
  const selectedPresetRef = useRef("")
  useEffect(() => { selectedPresetRef.current = selectedPreset }, [selectedPreset])
  const currentLevelIndexRef = useRef(0)
  useEffect(() => { currentLevelIndexRef.current = currentLevelIndex }, [currentLevelIndex])
  const levelStartedAtMsRef = useRef<number | null>(null)
  useEffect(() => { levelStartedAtMsRef.current = levelStartedAtMs }, [levelStartedAtMs])
  const levelStartedRemainingRef = useRef<number>(0)
  useEffect(() => { levelStartedRemainingRef.current = levelStartedRemaining }, [levelStartedRemaining])
  // Used by onSnapshot to detect when levelStartedAt actually changes (vs. other field updates)
  const lastSeenLsAtMsRef = useRef<number | null | undefined>(undefined)
  const lastSoundSecRef = useRef(-1)
  useEffect(() => { lastSoundSecRef.current = -1 }, [currentLevelIndex])
  // 表示中のレベル。レベルが上がった瞬間に音を鳴らすため、直前の値を覚えておく。
  // undefined = まだ一度も観測していない(画面を開いた直後)。
  const prevLiveLevelIndexRef = useRef<number | undefined>(undefined)
  const [editingCommentIdx, setEditingCommentIdx] = useState<number | null>(null)

  // ── Start / pause sound ──────────────────────────────────────────────────
  const prevIsRunningRef = useRef(false)
  const timeRemainingRef = useRef(0)
  useEffect(() => { timeRemainingRef.current = timeRemaining }, [timeRemaining])

  // isFirstRunningLoad: 初回スナップショットで isRunning が設定される瞬間は
  // 「ユーザーが操作した」ではなく「画面を開いた」なので音を鳴らさない
  const isFirstRunningLoad = useRef(true)
  useEffect(() => {
    if (isFirstRunningLoad.current) {
      isFirstRunningLoad.current = false
      prevIsRunningRef.current = isRunning  // 初期状態として保存するだけ
      return
    }
    const wasRunning = prevIsRunningRef.current
    if ((!wasRunning && isRunning || wasRunning && !isRunning) && timeRemainingRef.current > 0) {
      void playSound("levelup")
    }
    prevIsRunningRef.current = isRunning
  }, [isRunning])

  // ── Auto-apply blind preset from tournament data ────────────────────────
  useEffect(() => {
    if (autoAppliedRef.current) return
    if (!storeId || !tournamentBlindPresetId || blindPresets.length === 0) return
    // Already loaded the correct preset's levels from Firestore
    if (selectedPreset === tournamentBlindPresetId && customBlindLevels && customBlindLevels.length > 0) {
      autoAppliedRef.current = true
      return
    }
    // 自動スタートで「Waiting for start」(lib/waitingLevel.ts)を入れた表は、すでに正しい表が入っている。
    // ここでプリセットの表に置き換えると待機レベルが消え、レベルの位置が 1 つずれる
    if (hasWaiting(customBlindLevels)) { autoAppliedRef.current = true; return }
    const preset = blindPresets.find((p: any) => p.id === tournamentBlindPresetId)
    if (!preset || !Array.isArray(preset.levels) || preset.levels.length === 0) return
    const lvs = preset.levels as Level[]
    const firstDur = typeof lvs[0]?.duration === "number" ? lvs[0].duration * 60 : 0
    setSelectedPreset(preset.id)
    setCustomBlindLevels(lvs)
    if (timeRemaining === 0) setTimeRemaining(firstDur)
    autoAppliedRef.current = true
    // Firestoreに書き込む: store/page.tsxの次へ/前へボタンが正しいレベル情報を参照できるようにする
    const update: Record<string, any> = { selectedPreset: preset.id, customBlindLevels: lvs }
    if (timeRemaining === 0) update.timeRemaining = firstDur
    if (!viewOnly) void updateDoc(doc(db, "stores", storeId, "tournaments", tournamentId), update)
  }, [tournamentBlindPresetId, blindPresets, selectedPreset, customBlindLevels, timeRemaining, storeId])

  // ── Level helpers ────────────────────────────────────────────────────────
  // 次のレベル: 傾斜テンプレート(lib/blindTemplate.ts)の次の段。時間は直前と同じ
  function generateNextLevel(prev: BlindLevel): BlindLevel {
    const first = levels.find(l => l.type === "level") as BlindLevel | undefined
    const nx = nextTemplateBlind(prev.bigBlind ?? 200, first?.bigBlind ?? undefined)
    return { type: "level", smallBlind: nx.sb, bigBlind: nx.bb, ante: nx.bb, duration: prev.duration }
  }
  function handleBbChange(idx: number, value: number | null) {
    const v = value !== null ? Math.max(1, Math.round(Number(value))) : null
    setLevels(ls => ls.map((lv, i) => i !== idx || lv.type !== "level" ? lv : { ...lv, bigBlind: v, ante: v }))
  }
  function addLevel() {
    const last = [...levels].reverse().find(l => l.type === "level") as BlindLevel | undefined
    if (!last) { setLevels([...levels, { type: "level", smallBlind: 100, bigBlind: 200, ante: 200, duration: 20 }]); return }
    const base: BlindLevel = { type: "level", smallBlind: last.smallBlind ?? 100, bigBlind: last.bigBlind ?? 200, ante: last.bigBlind ?? 200, duration: last.duration ?? 20 }
    setLevels([...levels, generateNextLevel(base)])
  }
  function addBreak() { setLevels([...levels, { type: "break", duration: null }]) }
  function removeLevel(idx: number) { setLevels(ls => ls.filter((_, i) => i !== idx)) }
  function handleDragStart(idx: number) { setDragIndex(idx) }
  function handleDragEnter(idx: number) { setDropIndex(idx) }
  function handleDragEnd() {
    if (dragIndex === null || dropIndex === null || dragIndex === dropIndex) { setDragIndex(null); setDropIndex(null); return }
    const nl = [...levels]; const [m] = nl.splice(dragIndex, 1); nl.splice(dropIndex, 0, m)
    setLevels(nl); setDragIndex(null); setDropIndex(null)
  }

  // ── Preset CRUD ──────────────────────────────────────────────────────────
  async function savePreset() {
    if (!presetName) { showToast("ブラインド名を入力してください"); return }
    if (!storeId) { showToast("店舗IDが取得できません"); return }
    if (editingPresetId) {
      await updateDoc(doc(db, "stores", storeId, "blindPresets", editingPresetId), { name: presetName, levels })
      // このプリセットを選んでいる大会の表もすぐ同じにする(lib/presetSync.ts)
      await syncPresetToTournaments(storeId, editingPresetId, levels).catch(e => console.error("preset sync failed", e))
    } else {
      await addDoc(collection(db, "stores", storeId, "blindPresets"), { name: presetName, levels, createdAt: new Date() })
    }
    setEditingPresetId(null); setIsPresetModalOpen(false); setEditingCommentIdx(null)
  }

// ── Firebase ─────────────────────────────────────────────────────────────
  // Real-time listener: blindPresets の変更をタイマーに即座に反映
  useEffect(() => {
    if (!storeId) return
    const unsub = onSnapshot(collection(db, "stores", storeId, "blindPresets"), (snap) => {
      const presets = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      setBlindPresets(presets)
      // プリセットの変更を大会の表へ反映するのは、保存した側(lib/presetSync.ts)が行う。
      // ここで書き換えると、Adjust で個別に変えた大会まで上書きし、残り時間も最初に戻してしまっていた。
      // 大会の表が変われば、下の大会の購読で画面もすぐ変わる。
    })
    return () => unsub()
  }, [storeId])

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async (user) => {
      if (!user) return
      if (viewStoreId) { setStoreId(viewStoreId); return }
      const snap = await getDoc(doc(db, "users", user.uid))
      setStoreId(snap.data()?.storeId ?? null)
    })
    return () => unsub()
  }, [])

  useEffect(() => {
    if (!storeId) return
    const unsub = onSnapshot(doc(db, "stores", storeId, "tournaments", tournamentId), (snap) => {
      const d = snap.data(); if (!d) return
      setComment(d.comment ?? "")
      if (typeof d.timerRunning === "boolean") setIsRunning(d.timerRunning)
      if (typeof d.timeRemaining === "number") setTimeRemaining(d.timeRemaining)
      else if (typeof d.duration === "number") setTimeRemaining(d.duration)
      setTournamentName(d.name ?? "")
      setEntry(d.totalEntry ?? 0); setReentry(d.totalReentry ?? 0); setAddon(d.totalAddon ?? 0); setBust(d.bustCount ?? 0)
      setEntryStack(d.entryStack ?? 0); setReentryStack(d.reentryStack ?? 0); setAddonStack(d.addonStack ?? 0)
      setHasRcEstimate(!!d.rcEstimate)
      setPrizePool(Object.fromEntries(Object.entries(d.prizePool ?? {}).map(([k, v]: any) => [k, { amount: typeof v?.amount === "number" ? v.amount : 0, text: v?.text ?? "" }])))
      if (typeof d.currentLevelIndex === "number") setCurrentLevelIndex(d.currentLevelIndex)
      if (typeof d.selectedPreset === "string") setSelectedPreset(d.selectedPreset)
      if (Array.isArray(d.customBlindLevels)) setCustomBlindLevels(d.customBlindLevels)
      if (typeof d.blindPresetId === "string") setTournamentBlindPresetId(d.blindPresetId)
      // 背景(lib/timerTheme.ts)。選んでいなければ店舗のデフォルト
      setTimerBg(typeof d.timerBg === "string" ? d.timerBg : null)
      setTimerBgImage(typeof d.timerBgImage === "string" ? d.timerBgImage : null)
      // When levelStartedAt changes, snapshot levelStartedRemaining at that instant.
      // This makes the display immune to any external writes to timeRemaining during running.
      const newLsAtMs = d.levelStartedAt?.toMillis?.() ?? null
      if (newLsAtMs !== lastSeenLsAtMsRef.current) {
        lastSeenLsAtMsRef.current = newLsAtMs
        const tr = typeof d.levelStartedRemaining === "number" ? d.levelStartedRemaining
          : typeof d.timeRemaining === "number" ? d.timeRemaining : 0
        setLevelStartedRemaining(tr)
      }
      setLevelStartedAtMs(newLsAtMs)
      setTournamentLoaded(true)
    })
    return () => unsub()
  }, [storeId, tournamentId])

  // ── 背景(lib/timerTheme.ts)─────────────────────────────────────────────────
  const [timerBg, setTimerBg] = useState<string | null>(null)
  const [timerBgImage, setTimerBgImage] = useState<string | null>(null)
  const [storeBgDefault, setStoreBgDefault] = useState<string | null>(null)
  const [storeOwnerUid, setStoreOwnerUid] = useState<string | null>(null)
  const [defaultBgImage, setDefaultBgImage] = useState<string | null>(null)
  useEffect(() => {
    if (!storeId) return
    return onSnapshot(doc(db, "stores", storeId), snap => {
      const d = snap.data()
      setStoreBgDefault(typeof d?.timerBgDefault === "string" ? d.timerBgDefault : null)
      setStoreOwnerUid(typeof d?.ownerUid === "string" ? d.ownerUid : null)
    }, () => {})
  }, [storeId])
  // 店舗のデフォルトが画像のときだけ、画像を読む(大きいので店舗の文書ではなくオーナーの文書に置いている)
  const needDefaultImage = !timerBg && storeBgDefault === "image"
  useEffect(() => {
    if (!needDefaultImage || !storeOwnerUid) return
    return onSnapshot(doc(db, "users", storeOwnerUid), snap => {
      const v = snap.data()?.timerBgDefaultImage
      setDefaultBgImage(typeof v === "string" ? v : null)
    }, () => {})
  }, [needDefaultImage, storeOwnerUid])
  const theme = resolveTimerTheme(timerBg, storeBgDefault)
  const bgImage = theme.id === "image" ? (timerBg === "image" ? timerBgImage : defaultBgImage) : null
  const themeStyle: React.CSSProperties = {
    background: bgImage ? `#1C1C1E url("${bgImage}") center / cover no-repeat` : theme.bg,
    ["--tt-fg" as string]: theme.fg, ["--tt-sub" as string]: theme.sub, ["--tt-accent" as string]: theme.accent,
  } as React.CSSProperties

  // ── Timer actions ────────────────────────────────────────────────────────
  const updatePrize = async (place: string, value: any) => {
    if (viewOnly) return
    if (!storeId) return
    await updateDoc(doc(db, "stores", storeId, "tournaments", tournamentId), { [`prizePool.${place}`]: value })
  }

  const levelsToUse = useMemo<Level[]>(() => {
    if (Array.isArray(customBlindLevels) && customBlindLevels.length > 0) return customBlindLevels
    const presetId = tournamentBlindPresetId || selectedPreset
    if (presetId && blindPresets.length > 0) {
      const preset = blindPresets.find((p: any) => p.id === presetId)
      if (preset && Array.isArray(preset.levels) && preset.levels.length > 0) return preset.levels as Level[]
    }
    return []
  }, [customBlindLevels, tournamentBlindPresetId, selectedPreset, blindPresets])
  const levelsToUseRef = useRef<Level[]>(levelsToUse)
  useEffect(() => { levelsToUseRef.current = levelsToUse }, [levelsToUse])

  // ── Wall-clock tick interval: display updates only (level advance now server-driven) ─
  // 表示は 1 秒ごとにしか変わらないので、秒の切り替わり(サーバー時刻)に合わせて 1 秒に 1 回だけ描き直す。
  // 以前は 250ms ごと(1 秒に 4 回)描き直していた。画面が隠れている間は止め、戻ったらすぐ描く(電池対策・2026-11-16)
  useEffect(() => {
    if (!isRunning || !storeId) return

    let timer: ReturnType<typeof setTimeout> | null = null
    const step = () => {
      timer = null
      if (typeof document !== "undefined" && document.hidden) return
      setTickNow(Date.now())
      const lsAt = levelStartedAtMsRef.current
      const now0 = getServerNow()
      // 次に描くのは、残り秒数が 1 つ減る瞬間(レベルの始まりからの経過が整数秒になる所)
      timer = setTimeout(step, lsAt === null ? 1000 : 1000 - (((now0 - lsAt) % 1000) + 1000) % 1000 + 15)
      if (lsAt === null || embedded) return

      // Same catch-up computation as the render-time display, so the warning sounds
      // (10/3/2/1 sec) fire for the correct level even exactly at a level boundary.
      // Uses getServerNow() (not raw Date.now()) so a skewed device clock never throws
      // off the countdown — see lib/serverClock.ts.
      const { remainingSec: ds } = computeLiveLevelState(
        currentLevelIndexRef.current, lsAt, levelStartedRemainingRef.current,
        levelsToUseRef.current, true, getServerNow()
      )

      // Sounds (deduplicated by lastSoundSecRef)
      if (ds !== lastSoundSecRef.current) {
        if (ds === 10) void playSound("tensec")
        if (ds === 3 || ds === 2 || ds === 1) void playSound("countdown")
        lastSoundSecRef.current = ds
      }
    }
    const onVis = () => { if (!document.hidden && timer === null) step() }
    document.addEventListener("visibilitychange", onVis)
    step()
    return () => { if (timer) clearTimeout(timer); document.removeEventListener("visibilitychange", onVis) }
  }, [isRunning, storeId, tournamentId, embedded])

  // ── Recover from background/sleep: re-render immediately ─
  // When returning from background, force a display update so the clock
  // catches up to server time. The server (Cloud Scheduler, every 1 min) has
  // already advanced levels, and onSnapshot will reflect the latest state.
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState !== "visible") return
      setTickNow(Date.now())   // force immediate re-render with correct time
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [])

  // ── Derived values ───────────────────────────────────────────────────────
  const totalPlayers = entry + reentry
  const alivePlayers = totalPlayers - bust
  const totalChips = entry * entryStack + reentry * reentryStack + addon * addonStack
  const averageStack = alivePlayers > 0 ? Math.floor(totalChips / alivePlayers) : 0
  // tickNow is read here only to force a re-render every 250ms when running.
  // The actual computation below always uses getServerNow() (clock-skew-corrected,
  // never stale) plus the frozen anchor (currentLevelIndex/levelStartedAt/
  // levelStartedRemaining), via the same catch-up function the server uses — so the
  // displayed level/blinds/time are always correct immediately, with zero dependency
  // on a server push having happened yet, and zero sensitivity to this device's clock.
  // eslint-disable-next-line @typescript-eslint/no-unused-expressions
  void tickNow
  const { levelIndex: liveLevelIndex, remainingSec: displaySeconds } = computeLiveLevelState(
    currentLevelIndex,
    levelStartedAtMs,
    isRunning ? levelStartedRemaining : timeRemaining,
    levelsToUse,
    isRunning,
    getServerNow()
  )
  const level = levelsToUse[liveLevelIndex] ?? null
  const nextLevel = liveLevelIndex < levelsToUse.length - 1 ? levelsToUse[liveLevelIndex + 1] : level

  // ── レベルアップ音 ────────────────────────────────────────────────────────
  // レベル送りをサーバー主導に変えたときに、この音だけが落ちていた。
  //
  // 見るのは Firestore の currentLevelIndex ではなく、いま画面に出ている
  // liveLevelIndex のほう。Firestore の値はサーバーの巡回(毎分)で遅れて追いつくため、
  // そちらを見ると音が最大1分ずれる。表示が切り替わった瞬間に鳴らす。
  useEffect(() => {
    const prev = prevLiveLevelIndexRef.current
    prevLiveLevelIndexRef.current = liveLevelIndex
    // 画面を開いた直後は「上がった」ではないので鳴らさない(開始/停止音と同じ考え方)。
    if (prev === undefined) return
    if (liveLevelIndex > prev) void playSound("levelup")
  }, [liveLevelIndex])
  // RC ブレイクが終わった瞬間に、その時点のチップで終了予定を再計算して大会に書く(lib/rcEstimateWriter.ts)。
  // 店舗のタイマーだけ。view=1(プレイヤーの埋め込み)は書かない
  useEffect(() => {
    if (viewOnly || !storeId || hasRcEstimate || !isRunning) return
    maybeWriteRcEstimate(storeId, tournamentId, {
      timerRunning: isRunning, currentLevelIndex, levelStartedAtMs, levelStartedRemaining,
      totalEntry: entry, totalReentry: reentry, totalAddon: addon, bustCount: bust, entryStack, reentryStack, addonStack,
    }, levelsToUse, getServerNow())
  }, [liveLevelIndex, viewOnly, storeId, tournamentId, hasRcEstimate, isRunning, currentLevelIndex, levelStartedAtMs, levelStartedRemaining, entry, reentry, addon, bust, entryStack, reentryStack, addonStack, levelsToUse])
  const minutes = Math.floor(displaySeconds / 60)
  const seconds = displaySeconds % 60
  const totalLevelSeconds = typeof level?.duration === "number" ? level.duration * 60 : 1
  const progress = totalLevelSeconds > 0 ? (displaySeconds / totalLevelSeconds) * 100 : 0
  const nextBreakSeconds = (() => {
    let total = displaySeconds
    for (let i = liveLevelIndex + 1; i < levelsToUse.length; i++) {
      const lv = levelsToUse[i]
      if (lv.type === "break") break
      if (typeof lv.duration === "number") total += lv.duration * 60
    }
    return total
  })()
  const nextBreakMin = Math.floor(nextBreakSeconds / 60)
  const nextBreakSec = nextBreakSeconds % 60
  const hasNextBreak = levelsToUse.slice(liveLevelIndex + 1).some(lv => lv.type === "break")
  // 賞金の帯が枠に入りきらない分(px)。0 なら動かさない
  const prizeBoxRef = useRef<HTMLDivElement>(null)
  const prizeListRef = useRef<HTMLDivElement>(null)
  const [prizeOverflow, setPrizeOverflow] = useState(0)
  useEffect(() => {
    const box = prizeBoxRef.current, list = prizeListRef.current
    if (!box || !list) return
    const measure = () => setPrizeOverflow(Math.max(0, Math.ceil(list.scrollHeight - box.clientHeight)))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(box); ro.observe(list)
    return () => ro.disconnect()
  }, [prizePool])
  const totalPrize = Object.values(prizePool).reduce((a, b) => a + (Number(b?.amount) || 0), 0)
  const isPresetSelected = levelsToUse.length > 0 && level !== null

  // ── 閉じる(単独表示のとき、Esc キーで) ─────────────────────────────────────────
  const router = useRouter()
  const [isStandalone, setIsStandalone] = useState(false)
  useEffect(() => {
    try { setIsStandalone(window.self === window.top) } catch { setIsStandalone(false) }
  }, [])
  // 表示用の画面なので閉じるボタンは置かない。キーボードの Esc で閉じる。
  useEffect(() => {
    if (!isStandalone) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeTimer() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStandalone])
  const closeTimer = () => {
    // Web で別タブとして開いたときはタブを閉じる。閉じられない(アプリ内・直接開いた)ときは店舗ホームへ戻す。
    if (window.opener) { window.close(); return }
    if (window.history.length > 1) { router.back(); return }
    router.replace("/home/store")
  }

  // ── Dynamic column gap: shrink space between BLIND↔ANTE / NEXT BLIND↔NEXT BREAK
  // when values have many digits, so text is never clipped ──────────────────
  const infoColGap = useMemo(() => {
    const allNums = [
      ...(level?.type === "level" ? [level.smallBlind, level.bigBlind, level.ante] : []),
      ...(nextLevel?.type === "level" ? [nextLevel.smallBlind, nextLevel.bigBlind, nextLevel.ante] : []),
    ].filter((n): n is number => n !== null && n !== undefined)
    const maxDigits = allNums.length > 0 ? Math.max(...allNums.map(n => n.toString().length)) : 1
    if (maxDigits >= 6) return "4px"
    if (maxDigits >= 5) return "12px"
    if (maxDigits >= 4) return "24px"
    return "40px"
  }, [level, nextLevel])

  // ── Shared input style for modal ─────────────────────────────────────────
  const modalInput = "rounded-xl px-4 py-2 text-[13px] text-center text-gray-900 outline-none border border-gray-200 bg-white focus:border-[#F0C701] focus:ring-2 focus:ring-[#F0C701]/15 transition-all"

  // ════════════════════════════════════════════════════════════════════════
  return (
    <div style={{ width: "100vw", height: "100vh", overflow: "hidden", background: bgImage ? "#1C1C1E" : theme.bg }} onClick={unlockAudio} onTouchStart={unlockAudio}>
      <div style={{ width: DESIGN_W, height: DESIGN_H, marginLeft: scaleOffset.x, marginTop: scaleOffset.y, transform: `scale(${scale})`, transformOrigin: "top left" }}>
      <main className={`overflow-hidden relative${theme.dark ? " tt-dark" : ""}${theme.id === "image" ? " tt-image" : ""}${embedded ? " tt-embedded" : ""}`} style={{ ...themeStyle, width: DESIGN_W, height: DESIGN_H }}>
        {/* 方眼の下地。投影時に計器盤らしい奥行きを与える */}
        <div className="tech-grid" aria-hidden style={{ position: "absolute", inset: 0, opacity: 0.5, pointerEvents: "none", backgroundSize: "48px 48px" }} />
        <style>{`
          @keyframes colonBlink { 0%,100%{opacity:1} 50%{opacity:0.2} }
          @keyframes pauseFadeIn { from{opacity:0;transform:scale(0.94)} to{opacity:1;transform:scale(1)} }
          .colon-blink { animation: colonBlink 1s step-start infinite; }
          /* 縮小の埋め込み(店舗ホームのカード・プレイヤーのタイマー)では点滅させない(電池対策・2026-11-16) */
          .tt-embedded .colon-blink { animation: none; }
          .pause-badge { animation: pauseFadeIn 0.18s ease-out; }
          .timer-num { font-variant-numeric:tabular-nums slashed-zero; font-feature-settings:"zero" 1, "tnum" 1; }
          .prize-input::-webkit-inner-spin-button,
          .prize-input::-webkit-outer-spin-button { -webkit-appearance:none; margin: 0; }
          .prize-input { -moz-appearance:textfield; }
          @keyframes levelSlideIn { from{opacity:0;transform:translateX(-6px)} to{opacity:1;transform:translateX(0)} }
          @keyframes commentExpand { from{opacity:0;transform:translateY(-4px)} to{opacity:1;transform:translateY(0)} }
          .level-item { animation: levelSlideIn 0.18s ease-out; }
          .comment-expand { animation: commentExpand 0.16s ease-out; }
          @keyframes newsFlash {
            0%   { transform:translateX(-100vw); opacity:0; }
            8%   { transform:translateX(-100vw); opacity:0; }
            16%  { transform:translateX(0);      opacity:1; }
            62%  { transform:translateX(0);      opacity:1; }
            72%  { transform:translateX(100vw);  opacity:0; }
            100% { transform:translateX(100vw);  opacity:0; }
          }
          .news-ticker { animation:newsFlash 10s ease-in-out infinite; }
          @keyframes prizeScroll {
            0%, 12%  { transform:translateY(0); }
            88%, 100% { transform:translateY(var(--prize-dist)); }
          }
          .prize-autoscroll { animation-name:prizeScroll; animation-timing-function:linear; animation-iteration-count:infinite; }
        `}</style>


        {/* ══ Main Layout ══════════════════════════════════════════════════════════ */}
        <div className="flex" style={{ height: DESIGN_H }}>

          {/* ── Left Panel ──────────────────────────────────────────────────── */}
          <div className="flex-1 min-w-0 flex flex-col bg-white overflow-hidden">

            {/* TOURNAMENT NAME */}
            {/* 左上にロゴ、中央に大会名。ロゴと同じ幅の空きを右にも取り、名前が長くても重ならない */}
            <div className="flex-none flex items-start" style={{ padding: "16px 24px 16px" }}>
              <div className="flex-none" style={{ width: 196 }}>
                <div
                  className="inline-flex items-center gap-4 rounded-2xl bg-white/40 backdrop-blur-xl border border-white/50 shadow-[0_8px_30px_rgba(0,0,0,0.15)]"
                  style={{ padding: "8px 16px 8px 8px" }}
                >
                  <div className="h-10 w-10 rounded-xl overflow-hidden bg-white flex items-center justify-center shadow-[0_0_20px_rgba(200,130,10,0.5)]">
                    <img src="/logo.png" alt="RRPoker" className="h-8 w-8 object-contain" />
                  </div>
                  <span className="text-[18px] font-bold tracking-widest text-gray-900">RRPOKER</span>
                </div>
              </div>
              <h1 className="flex-1 min-w-0 text-center font-display text-[56px] font-black tracking-[0.18em] uppercase leading-none text-gray-900" style={{ paddingTop: 4, overflowWrap: "anywhere" }}>
                {tournamentName || " "}
              </h1>
              <div className="flex-none" style={{ width: 196 }} aria-hidden />
            </div>

            {/* LEVEL DIVIDER */}
            <div className="flex-none px-14">
              <div className="flex items-center gap-6">
                <div className="h-px flex-1" style={{ background: "linear-gradient(to right, transparent, #E8E8E8)" }} />
                {level?.type === "level" && (
                  <span className="text-[22px] font-black tracking-[0.45em] uppercase text-[var(--accent-ink)] flex-shrink-0">
                    {/* 番号はレベルだけを数える(ブレイク・待機を数えない) */}
                    LEVEL&nbsp;{levelNumberAt(levelsToUse, liveLevelIndex) ?? liveLevelIndex + 1}
                  </span>
                )}
                {level?.type === "waiting" && (
                  <span className="text-[22px] font-black tracking-[0.45em] uppercase text-[var(--accent-ink)] flex-shrink-0">
                    WAITING&nbsp;FOR&nbsp;START
                  </span>
                )}
                {level?.type === "break" && (
                  <span className="text-[22px] font-black tracking-[0.45em] uppercase text-label3 flex-shrink-0">
                    BREAK
                  </span>
                )}
                {!level && <span className="text-[22px] opacity-0 flex-shrink-0">LEVEL 0</span>}
                <div className="h-px flex-1" style={{ background: "linear-gradient(to left, transparent, #E8E8E8)" }} />
              </div>
            </div>

            {/* TIMER */}
            <div className="flex-none px-14 pt-2 relative">
              {/* PAUSE overlay */}
              {!isRunning && isPresetSelected && (
                <div
                  className="pause-badge absolute inset-0 z-10 flex items-center justify-center"
                  style={{ background: "rgba(255,255,255,0.76)", backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
                >
                  <span
                    className="text-[86px] font-black tracking-[0.18em] text-[var(--accent-ink)]"
                    style={{ textShadow: "0 2px 24px rgba(200,130,10,0.28)" }}
                  >
                    PAUSE
                  </span>
                </div>
              )}
              {isPresetSelected ? (
                <div className="flex items-center justify-center timer-num">
                  <span className="text-[200px] font-light leading-none text-[var(--accent-ink)]">
                    {minutes.toString().padStart(2, "0")}
                  </span>
                  <span className={`text-[140px] font-light leading-none text-[var(--accent-ink)] mx-2 ${isRunning ? "colon-blink" : "opacity-20"}`}>
                    :
                  </span>
                  <span className="text-[200px] font-light leading-none text-[var(--accent-ink)]">
                    {seconds.toString().padStart(2, "0")}
                  </span>
                </div>
              ) : tournamentLoaded ? (
                <div className="flex items-center justify-center" style={{ padding: "40px 0" }}>
                  <span className="text-[80px] font-thin tracking-[0.25em] text-gray-200">WELCOME</span>
                </div>
              ) : (
                <div className="flex items-center justify-center" style={{ padding: "40px 0" }}>
                  <span className="text-[40px] font-thin tracking-[0.25em] text-gray-200">Loading...</span>
                </div>
              )}
              {/* Progress bar */}
              {isPresetSelected && (
                <div className="w-full rounded-full overflow-hidden" style={{ height: "3px", background: "#F0F0F0", marginTop: "4px" }}>
                  {/* 幅(width)を毎秒アニメさせると、1 秒間ずっと毎コマ配置の計算(レイアウト)が走る。
                      横に縮める(transform: scaleX)だけにして、合成だけで動かす(電池対策・2026-11-16) */}
                  <div
                    className="h-full w-full"
                    style={{ transform: `scaleX(${Math.max(0, Math.min(100, progress)) / 100})`, transformOrigin: "left center", transition: "transform 1s linear", willChange: "transform", background: "var(--fill-key)" }}
                  />
                </div>
              )}
            </div>

            {/* INFO BLOCK: BLIND+BB ANTE / NEXT BLIND+NEXT BREAK / BREAK */}
            <div className="flex-none flex flex-col justify-center px-12 py-8">
              {/* Per-level / per-break comment */}
              {isPresetSelected && level?.comment && (
                <p className="text-center text-[28px] font-black tracking-[0.4em] uppercase text-[var(--accent-ink)] mb-4">
                  {level.comment}
                </p>
              )}
              {level?.type === "waiting" ? (
                /* ── WAITING FOR START(自動スタートの開始前 30 分。lib/waitingLevel.ts) ── */
                <div style={{ display: "grid", gridTemplateColumns: "max-content 1fr", columnGap: infoColGap, rowGap: "clamp(32px, 5vh, 64px)", alignItems: "center" }}>
                  <p style={{ gridColumn: "1 / -1" }} className="text-[56px] font-bold tracking-[0.3em] text-[var(--accent-ink)] text-center">
                    WAITING FOR START
                  </p>
                  <div style={{ gridColumn: "1 / -1", height: "1px", background: "#C4C4C4" }} />
                  {nextLevel && nextLevel.type === "level" && (
                    <>
                      <span className="flex flex-col items-center text-[30px] font-black tracking-[0.15em] uppercase text-gray-600 flex-shrink-0 leading-tight">
                        <span>FIRST</span><span>BLIND</span>
                      </span>
                      <span className="text-[54px] font-medium text-gray-600 timer-num leading-none whitespace-nowrap">
                        {nextLevel.smallBlind?.toLocaleString()}&nbsp;/&nbsp;{nextLevel.bigBlind?.toLocaleString()}
                        {nextLevel.ante ? <span className="text-[40px] font-medium text-label3 ml-4">({nextLevel.ante.toLocaleString()})</span> : null}
                      </span>
                    </>
                  )}
                </div>
              ) : level?.type === "break" ? (
                /* ── BREAK SCREEN ─────────────────────────────────────────────── */
                <div style={{ display: "grid", gridTemplateColumns: "max-content 1fr 1px auto", columnGap: infoColGap, rowGap: "clamp(32px, 5vh, 64px)", alignItems: "center" }}>
                  <p style={{ gridColumn: "1 / -1" }} className="text-[60px] font-bold tracking-[0.5em] text-[var(--accent-ink)] text-center">
                    — B R E A K —
                  </p>
                  <div style={{ gridColumn: "1 / -1", height: "1px", background: "#C4C4C4" }} />
                  {isPresetSelected && liveLevelIndex < levelsToUse.length - 1 && (
                    <>
                      <span className="text-[22px] font-black tracking-[0.15em] uppercase text-gray-600 flex-shrink-0">NEXT</span>
                      {nextLevel?.type === "break"
                        ? <span className="text-[54px] font-medium text-gray-500 leading-none">Break</span>
                        : <span className="text-[54px] font-medium text-gray-600 timer-num leading-none">
                            {nextLevel?.smallBlind?.toLocaleString()}&nbsp;/&nbsp;{nextLevel?.bigBlind?.toLocaleString()}
                            <span className="text-[40px] font-medium text-label3 ml-4">({nextLevel?.ante?.toLocaleString()})</span>
                          </span>
                      }
                      <div style={{ height: "40px", background: "#D8D8D8", alignSelf: "center" }} />
                      <div className="flex items-center gap-6 leading-none">
                        <span className="flex flex-col items-center text-[22px] font-black tracking-[0.15em] uppercase text-gray-600 flex-shrink-0 leading-tight">
                          <span>NEXT</span><span>BREAK</span>
                        </span>
                        {hasNextBreak
                          ? <span className="text-[72px] font-bold text-[var(--accent-ink)] timer-num leading-none">
                              {nextBreakMin.toString().padStart(2, "0")}:{nextBreakSec.toString().padStart(2, "0")}
                            </span>
                          : <span className="text-[36px] font-medium text-label3 leading-none">None.</span>
                        }
                      </div>
                    </>
                  )}
                  {isPresetSelected && liveLevelIndex >= levelsToUse.length - 1 && (
                    <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: "24px" }}>
                      <span className="flex flex-col items-center text-[22px] font-black tracking-[0.15em] uppercase text-gray-600 flex-shrink-0 leading-tight">
                        <span>NEXT</span><span>BREAK</span>
                      </span>
                      {hasNextBreak
                        ? <span className="text-[72px] font-bold text-[var(--accent-ink)] timer-num leading-none">
                            {nextBreakMin.toString().padStart(2, "0")}:{nextBreakSec.toString().padStart(2, "0")}
                          </span>
                        : <span className="text-[36px] font-medium text-label3 leading-none">None.</span>
                      }
                    </div>
                  )}
                </div>
              ) : (
                /* ── LEVEL SCREEN ─────────────────────────────────────────────── */
                /* columnGap shrinks automatically when values have more digits    */
                <div style={{ display: "grid", gridTemplateColumns: "max-content 1fr 1px auto", columnGap: infoColGap, rowGap: "clamp(32px, 5vh, 64px)", alignItems: "center" }}>
                  {/* BLIND — col 1 */}
                  <span className="text-[32px] font-black tracking-[0.15em] uppercase text-gray-600 flex-shrink-0">BLIND</span>
                  {/* SB/BB value — col 2 */}
                  <span className="text-[68px] font-semibold text-gray-800 timer-num leading-none whitespace-nowrap">
                    {level?.smallBlind?.toLocaleString() ?? "—"}&nbsp;/&nbsp;{level?.bigBlind?.toLocaleString() ?? "—"}
                  </span>
                  {/* Vertical separator — col 3 */}
                  <div style={{ height: "52px", background: "#D8D8D8", alignSelf: "center" }} />
                  {/* BB ANTE — col 4 */}
                  <div className="flex items-center gap-6 leading-none">
                    <span className="text-[32px] font-black tracking-[0.15em] uppercase text-gray-600 flex-shrink-0">ANTE</span>
                    <span className="text-[68px] font-semibold text-gray-800 timer-num leading-none">
                      {level?.ante?.toLocaleString() ?? "—"}
                    </span>
                  </div>
                  {/* Horizontal separator */}
                  <div style={{ gridColumn: "1 / -1", height: "1px", background: "#C4C4C4" }} />
                  {/* NEXT BLIND + NEXT BREAK — same row */}
                  {isPresetSelected && liveLevelIndex < levelsToUse.length - 1 && (
                    <>
                      {/* NEXT BLIND — col 1: 2-line, centered */}
                      <span className="flex flex-col items-center text-[30px] font-black tracking-[0.15em] uppercase text-gray-600 flex-shrink-0 leading-tight">
                        <span>NEXT</span><span>BLIND</span>
                      </span>
                      {/* Next SB/BB — col 2 */}
                      {nextLevel?.type === "break"
                        ? <span className="text-[54px] font-medium text-gray-500 leading-none">Break</span>
                        : <span className="text-[54px] font-medium text-gray-600 timer-num leading-none whitespace-nowrap">
                            {nextLevel?.smallBlind?.toLocaleString()}&nbsp;/&nbsp;{nextLevel?.bigBlind?.toLocaleString()}
                          </span>
                      }
                      {/* Vertical separator — col 3 */}
                      <div style={{ height: "40px", background: "#D8D8D8", alignSelf: "center" }} />
                      {/* NEXT BREAK — col 4: 2-line label + timer, center-aligned */}
                      <div className="flex items-center gap-6 leading-none">
                        <span className="flex flex-col items-center text-[30px] font-black tracking-[0.15em] uppercase text-gray-600 flex-shrink-0 leading-tight">
                          <span>NEXT</span><span>BREAK</span>
                        </span>
                        {hasNextBreak
                          ? <span className="text-[72px] font-bold text-[var(--accent-ink)] timer-num leading-none">
                              {nextBreakMin.toString().padStart(2, "0")}:{nextBreakSec.toString().padStart(2, "0")}
                            </span>
                          : <span className="text-[36px] font-medium text-label3 leading-none">None.</span>
                        }
                      </div>
                    </>
                  )}
                  {/* NEXT BREAK only — at last level */}
                  {isPresetSelected && liveLevelIndex >= levelsToUse.length - 1 && (
                    <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: "24px" }}>
                      <span className="flex flex-col items-center text-[22px] font-black tracking-[0.15em] uppercase text-gray-600 flex-shrink-0 leading-tight">
                        <span>NEXT</span><span>BREAK</span>
                      </span>
                      {hasNextBreak
                        ? <span className="text-[72px] font-bold text-[var(--accent-ink)] timer-num leading-none">
                            {nextBreakMin.toString().padStart(2, "0")}:{nextBreakSec.toString().padStart(2, "0")}
                          </span>
                        : <span className="text-[36px] font-medium text-label3 leading-none">None.</span>
                      }
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* SEPARATOR */}
            <div
              className="flex-none mx-14"
              style={{ height: "1px", background: "linear-gradient(to right, transparent, #C4C4C4, transparent)" }}
            />

            {/* STATS */}
            <div className="flex-none flex items-center justify-around px-14 py-4">
              {[
                { label: "PLAYERS", value: `${alivePlayers} / ${totalPlayers}` },
                { label: "AVERAGE", value: averageStack.toLocaleString() },
                ...(addon > 0 ? [{ label: "ADD-ON", value: String(addon) }] : []),
              ].map((stat, i, arr) => (
                <div key={stat.label} className="flex items-center">
                  <div className="text-center" style={{ padding: "0 32px" }}>
                    <p className="text-[30px] font-black tracking-[0.4em] uppercase text-gray-700 mb-1">{stat.label}</p>
                    <p className="text-[68px] font-semibold text-gray-700 timer-num">{stat.value}</p>
                  </div>
                  {i < arr.length - 1 && (
                    <div className="h-10 w-px" style={{ background: "#EBEBEB" }} />
                  )}
                </div>
              ))}
            </div>

            {/* NEWS TICKER — payout comment only */}
            {comment && (
              <div
                className="flex-none relative overflow-hidden bg-white"
                style={{ height: "60px", borderTop: "1px solid #EBEBEB" }}
              >
                <div className="h-full flex items-center justify-center">
                  <span className="news-ticker whitespace-nowrap text-gray-800 font-bold text-[28px] tracking-[0.06em]">
                    {comment}
                  </span>
                </div>
              </div>
            )}

          </div>

          {/* ── Right Panel: Prize Pool ──────────────────────────────────────── */}
          <div
            className="flex-shrink-0 flex flex-col bg-white"
            style={{ width: "220px", borderLeft: "1px solid #F0F0F0" }}
          >
            {/* Header */}
            <div style={{ padding: "24px 16px 16px", borderBottom: "1px solid #F5F5F5" }}>
              <p className="text-[22px] font-black tracking-[0.4em] uppercase text-gray-700 mb-2">Prize Pool</p>
              <div className="flex items-baseline gap-2">
                <span className="text-[14px] font-black tracking-[0.3em] uppercase text-gray-700">TOTAL</span>
                <span className="text-[34px] font-normal text-[var(--accent-ink)] timer-num leading-none">
                  {totalPrize.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Places。入りきらないときは、ゆっくり下へ送り、いちばん下まで行ったら上に戻って繰り返す */}
            <div ref={prizeBoxRef} className="flex-1 min-h-0 overflow-hidden relative">
            <div ref={prizeListRef} className={`flex flex-col justify-evenly${prizeOverflow > 0 ? " prize-autoscroll" : ""}`}
              style={{ padding: "8px 16px 16px", minHeight: "100%", ...(prizeOverflow > 0 ? { ["--prize-dist" as any]: `-${prizeOverflow}px`, animationDuration: `${Math.max(8, prizeOverflow / 24 + 6)}s` } : {}) }}>
              {Object.entries(prizePool).map(([place, data], idx, arr) => {
                const hasText = Boolean(data?.text)
                return (
                  <div
                    key={place}
                    className="flex items-start gap-2"
                    style={{
                      paddingTop: "4px",
                      paddingBottom: "4px",
                      borderBottom: idx !== arr.length - 1 ? "1px solid #F8F8F8" : "none",
                    }}
                  >
                    <span
                      className="font-black text-gray-800 flex-shrink-0"
                      style={{ width: "48px", fontSize: "26px", paddingTop: "4px" }}
                    >
                      {place}<span style={{ fontSize: "15px" }}>th</span>
                    </span>
                    {/* amount + text を縦積み: text がある場合は2行、ない場合は1行 */}
                    <div className="flex flex-col items-end flex-1 min-w-0">
                      <input
                        type="number"
                        value={data?.amount ?? ""}
                        readOnly={viewOnly}
                        tabIndex={viewOnly ? -1 : undefined}
                        onChange={e => updatePrize(place, { ...data, amount: Number(e.target.value) })}
                        className="prize-input rr-input-plain text-right font-normal text-gray-800 bg-transparent outline-none min-w-0 w-full"
                        style={{ fontSize: hasText ? "26px" : "32px", border: "none", lineHeight: 1.15 }}
                      />
                      {hasText && (
                        <span
                          className="font-light text-label3 text-right w-full"
                          style={{ fontSize: "18px", lineHeight: 1.2, wordBreak: "break-all" }}
                        >
                          +{data.text}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
            </div>
          </div>

        </div>
      </main>

      {/* ── Preset Modal ──────────────────────────────────────────────────── */}
      {isPresetModalOpen && createPortal(
        <div className="fixed inset-0 flex items-center justify-center z-[9999] px-4"
          style={{ background: "rgba(0,0,0,0.28)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }}
        >
          <div className="w-full max-w-lg max-h-[84vh] flex flex-col rounded-[32px] bg-white overflow-hidden"
            style={{ boxShadow: "0 24px 80px rgba(0,0,0,0.18), 0 2px 8px rgba(0,0,0,0.06)" }}
          >
            {/* Header */}
            <div className="px-6 py-6 border-b border-gray-100">
              <h2 className="text-[16px] font-semibold text-gray-900 mb-4">ブラインドプリセット作成</h2>
              <label className="block text-[11px] font-semibold tracking-widest uppercase text-label3 mb-2">プリセット名</label>
              <input
                value={presetName}
                onChange={e => setPresetName(e.target.value)}
                className="w-full rounded-2xl px-4 py-2 text-[14px] text-gray-900 outline-none border border-gray-200 focus:border-[#F0C701] focus:ring-2 focus:ring-[#F0C701]/15 transition-all"
                placeholder="例: 通常トーナメント"
              />
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              <label className="block text-[11px] font-semibold tracking-widest uppercase text-label3 mb-4">レベルリスト</label>
              <div className="space-y-2">
                {levels.map((lv: Level, idx: number) => (
                  <div key={idx}
                    className="level-item rounded-2xl bg-gray-50 border border-gray-100 overflow-hidden"
                    draggable
                    onDragStart={() => handleDragStart(idx)}
                    onDragEnter={() => handleDragEnter(idx)}
                    onDragEnd={handleDragEnd}
                  >
                    <div className="flex items-center justify-between px-4 py-2 gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="cursor-move text-label3 text-[16px] select-none">≡</span>
                        {lv.type === "level" ? (
                          <>
                            <span className="text-[11px] font-bold text-gray-500 w-12">Lv {idx + 1}</span>
                            <input type="number" min={1} step={1} value={lv.smallBlind ?? ""} placeholder="SB"
                              onChange={e => {
                                const v = Math.max(1, Math.round(Number(e.target.value)))
                                const bb = Math.max(1, Math.round(v * 2))
                                setLevels(ls => ls.map((l, i) => i !== idx ? l : ({ ...l, smallBlind: v, bigBlind: bb, ante: bb } as Level)))
                              }}
                              className={`${modalInput} w-14`} />
                            <span className="text-label3 text-[13px]">/</span>
                            <input type="number" min={1} step={1} value={lv.bigBlind ?? ""} placeholder="BB"
                              onChange={e => handleBbChange(idx, Number(e.target.value))}
                              className={`${modalInput} w-14`} />
                            <span className="text-label3 text-[13px]">(</span>
                            <input type="number" min={1} step={1} value={lv.ante ?? ""} placeholder="ANTE"
                              onChange={e => setLevels(ls => ls.map((l, i) => i !== idx ? l : ({ ...l, ante: Math.max(1, Math.round(Number(e.target.value))) } as Level)))}
                              className={`${modalInput} w-14`} />
                            <span className="text-label3 text-[13px]">)</span>
                            <input type="number" min={1} step={1} value={lv.duration ?? ""} placeholder="分"
                              onChange={e => setLevels(ls => ls.map((l, i) => i !== idx ? l : ({ ...l, duration: Math.max(1, Math.round(Number(e.target.value))) } as Level)))}
                              className={`${modalInput} w-12`} />
                            <span className="text-[11px] text-label3">min</span>
                          </>
                        ) : (
                          <>
                            <span className="text-[11px] font-bold text-gray-500 w-12">Break</span>
                            <input type="number" min={1} step={1} value={lv.duration ?? ""} placeholder="分"
                              onChange={e => setLevels(ls => ls.map((l, i) => i !== idx ? l : ({ ...l, duration: Math.max(1, Math.round(Number(e.target.value))) } as Level)))}
                              className={`${modalInput} w-14`} />
                            <span className="text-[11px] text-label3">min</span>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingCommentIdx(editingCommentIdx === idx ? null : idx)}
                          className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-all ${lv.comment ? "bg-[#F0C701]/15 text-[var(--accent-ink)] border border-[#F0C701]/30" : "bg-gray-200 text-label3 hover:bg-gray-300"}`}
                        >
                          {lv.comment ? lv.comment : "＋"}
                        </button>
                      </div>
                      <button onClick={() => removeLevel(idx)}
                        className="ml-1 h-8 w-8 flex-shrink-0 flex items-center justify-center rounded-full hover:bg-red-50 transition-colors"
                      >
                        <FiTrash2 size={14} className="text-label3 hover:text-red-400 transition-colors" />
                      </button>
                    </div>
                    {(editingCommentIdx === idx || lv.comment) && (
                      <div className="px-4 pb-2 flex items-center gap-2 comment-expand">
                        <input
                          type="text"
                          placeholder="コメントを入力..."
                          value={lv.comment ?? ""}
                          onChange={e => setLevels(ls => ls.map((l, i) => i !== idx ? l : { ...l, comment: e.target.value || null }))}
                          className="flex-1 text-[12px] rounded-xl px-4 py-2 border border-gray-200 bg-white focus:border-[#F0C701] focus:outline-none transition-all"
                          autoFocus={editingCommentIdx === idx}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setLevels(ls => ls.map((l, i) => i !== idx ? l : { ...l, comment: null }))
                            setEditingCommentIdx(null)
                          }}
                          className="h-7 w-7 flex-shrink-0 rounded-full bg-gray-200 hover:bg-red-50 flex items-center justify-center transition-colors"
                        >
                          <FiX size={11} className="text-gray-500" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-6 border-t border-gray-100 space-y-4">
              <div className="flex gap-2">
                <button className="rr-btn is-gold is-sm" style={{ flex: 1 }} onClick={addLevel}
                >
                  ＋ レベル追加
                </button>
                <button className="rr-btn is-mute is-sm" style={{ flex: 1 }} onClick={addBreak}
                >
                  ＋ ブレイク追加
                </button>
              </div>
              <div className="flex gap-4">
                <button className="rr-btn is-solid" style={{ flex: 1 }} onClick={savePreset}
                >
                  保存
                </button>
                <button className="rr-btn is-mute" style={{ flex: 1 }} onClick={() => setIsPresetModalOpen(false)}
                >
                  キャンセル
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      </div>{/* end scale wrapper */}

    </div>
  )
}