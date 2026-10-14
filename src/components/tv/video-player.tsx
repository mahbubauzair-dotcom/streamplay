"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type Hls from "hls.js"
import type { ErrorData, Level } from "hls.js"
import {
  AlertTriangle,
  Gauge,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Radio,
  RefreshCw,
  SignalHigh,
  Volume2,
  VolumeX,
} from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import { buildAttempts, proxiedUrl, type PlayAttempt } from "@/lib/visuals"
import { LoginReminder } from "@/components/auth/login-reminder"
import type { ChannelFull, Source } from "@/lib/types"

type Status = "connecting" | "playing" | "paused" | "buffering" | "error"

interface Ripple {
  id: number
  side: "left" | "right"
  label: string
}

/** Ordinary-language message for a failed HTTP status from the relay. */
function messageForStatus(code?: number): string | null {
  if (code === 451) return "This channel is not available in your region."
  if (code === 404) return "This channel's stream appears to be offline right now."
  if (code === 429)
    return "All viewing connections are busy at the moment — please try again in a minute."
  return null
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00"
  const s = Math.floor(sec % 60)
  const m = Math.floor((sec / 60) % 60)
  const h = Math.floor(sec / 3600)
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m)
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`
}

interface VideoPlayerProps {
  channel: ChannelFull
  /** called when a downward/sideways dismiss gesture is recognized (mobile) */
  onDismiss?: () => void
}

export function VideoPlayer({ channel, onDismiss }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const shellRef = useRef<HTMLDivElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mediaRecovered = useRef(false)
  const watchdog = useRef<ReturnType<typeof setTimeout> | null>(null)
  const autoRetried = useRef(false)
  const autoRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const ripples = useRef<Ripple[]>([])
  const lastTap = useRef<{ t: number; x: number } | null>(null)
  const touchStart = useRef<{ x: number; y: number; t: number } | null>(null)
  const [rippleState, setRippleState] = useState<Ripple[]>([])
  // position preservation across recoverable failures (VOD-like sources)
  const resumePos = useRef(0)
  // seek/progress state for the scrub bar (DVR window or VOD duration)
  const [seek, setSeek] = useState({ start: 0, end: 0, current: 0, buffered: 0, finite: false })
  // ordinary-language reason for the last failure (from the relay's status code)
  const [failMsg, setFailMsg] = useState<string | null>(null)

  const attempts = useMemo(
    () => buildAttempts(channel.sources as Source[]),
    [channel.sources]
  )
  const [attemptIdx, setAttemptIdx] = useState(0)
  const [status, setStatus] = useState<Status>("connecting")
  const [statusNote, setStatusNote] = useState("")
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(1)
  const [levels, setLevels] = useState<Level[]>([])
  const [currentLevel, setCurrentLevel] = useState(-1)
  const [autoLevel, setAutoLevel] = useState(true)
  const [showControls, setShowControls] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [needsUnmute, setNeedsUnmute] = useState(false)
  const [isLive, setIsLive] = useState(true)

  const attempt = attempts[attemptIdx]
  const currentSrc = attempt?.url

  const clearWatchdog = useCallback(() => {
    if (watchdog.current) {
      clearTimeout(watchdog.current)
      watchdog.current = null
    }
  }, [])

  const nextAttempt = useCallback(() => {
    clearWatchdog()
    // remember where a finite (VOD-like) stream was, so the next attempt can resume
    const v = videoRef.current
    if (v?.duration && Number.isFinite(v.duration)) resumePos.current = v.currentTime
    setAttemptIdx((i) => {
      if (i + 1 >= attempts.length) {
        setStatus("error")
        // One automatic second pass — IPTV origins fail transiently (cold
        // origins, rate-limited relays). Without this the user dead-ends on
        // "Signal lost" for a source that works seconds later.
        if (!autoRetried.current) {
          autoRetried.current = true
          if (autoRetryTimer.current) clearTimeout(autoRetryTimer.current)
          autoRetryTimer.current = setTimeout(() => {
            setStatus("connecting")
            setAttemptIdx(0)
          }, 2500)
        }
        return i
      }
      return i + 1
    })
  }, [attempts.length, clearWatchdog])

  const startAttempt = useCallback(
    async (src: PlayAttempt) => {
      const video = videoRef.current
      if (!video) return
      setStatus("connecting")
      setStatusNote(src.label)
      mediaRecovered.current = false
      clearWatchdog()
      // Watchdog: some failure modes (native-HLS manifest errors on iOS,
      // hung origins) never fire an error event — without this the player
      // stalls on "ACQUIRING SIGNAL" forever. No first frame in 12s → next
      // attempt.
      watchdog.current = setTimeout(() => nextAttempt(), 12_000)

      const url = src.proxied ? proxiedUrl(channel.id, src.url) : src.url
      hlsRef.current?.destroy()
      hlsRef.current = null
      // tear down any native source from a previous attempt so no stale media
      // request survives the switch (prevents overlapping playback sessions)
      video.removeAttribute("src")
      video.load()

      const HlsCtor = (await import("hls.js")).default
      const canNative = video.canPlayType("application/vnd.apple.mpegurl")

      if (HlsCtor.isSupported() && /\.m3u8?(\?|$)/i.test(src.url)) {
        const hls = new HlsCtor({
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 60,
          // Fast-fail dead sources so the chain reaches a live one quickly.
          // 15s per dead manifest × 8+ attempts meant minutes of
          // "ACQUIRING SIGNAL" before the error state appeared.
          manifestLoadingTimeOut: 7000,
          manifestLoadingMaxRetry: 0,
          levelLoadingMaxRetry: 1,
          fragLoadingMaxRetry: 2,
        })
        hlsRef.current = hls
        hls.attachMedia(video)
        hls.loadSource(url)

        hls.on(HlsCtor.Events.MANIFEST_PARSED, () => {
          setLevels(hls.levels ?? [])
          setIsLive(!(video.duration && Number.isFinite(video.duration)))
          // resume a VOD-like stream at its pre-failure position
          if (resumePos.current > 5 && video.duration && Number.isFinite(video.duration)) {
            try {
              video.currentTime = resumePos.current
            } catch {
              /* seek before metadata — harmless */
            }
          }
          video.play().catch(() => {
            video.muted = true
            setMuted(true)
            setNeedsUnmute(true)
            video.play().catch(() => setStatus("paused"))
          })
        })
        hls.on(HlsCtor.Events.LEVEL_SWITCHED, (_e, d) => {
          setCurrentLevel(hls.autoLevelEnabled ? -1 : d.level)
          setAutoLevel(hls.autoLevelEnabled)
        })
        hls.on(HlsCtor.Events.ERROR, (_e, data: ErrorData) => {
          if (!data.fatal) return
          if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR && !mediaRecovered.current) {
            mediaRecovered.current = true
            hls.recoverMediaError()
            return
          }
          // surface an ordinary-language reason when the relay told us why
          const code = data.response?.code
          const msg = messageForStatus(code)
          if (msg) setFailMsg(msg)
          nextAttempt()
        })
      } else if (canNative || /\.(mp4|webm|ogg)(\?|$)/i.test(src.url)) {
        // Safari native HLS or progressive file
        video.src = url
        video.play().catch(() => {
          video.muted = true
          setMuted(true)
          setNeedsUnmute(true)
          video.play().catch(() => setStatus("paused"))
        })
      } else {
        nextAttempt()
      }
    },
    [channel.id, nextAttempt, clearWatchdog]
  )

  // fresh channel → restart the chain from source 1 (component is reused
  // when navigating between watch pages, so stale state must be reset)
  useEffect(() => {
    autoRetried.current = false
    resumePos.current = 0
    setFailMsg(null)
    setAttemptIdx(0)
    setStatus("connecting")
    return () => {
      if (autoRetryTimer.current) clearTimeout(autoRetryTimer.current)
    }
  }, [channel.id])

  // (re)load whenever the attempt changes — deliberately NOT on `status`:
  // status flips (playing/buffering) must never restart the stream.
  useEffect(() => {
    if (!currentSrc || status === "error") return
    void startAttempt(attempt)
    return () => {
      clearWatchdog()
      hlsRef.current?.destroy()
      hlsRef.current = null
    }
  }, [currentSrc, attemptIdx])

  // wire native video element events
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const onPlaying = () => {
      clearWatchdog()
      setStatus("playing")
      setNeedsUnmute(false)
      if (video.duration && Number.isFinite(video.duration)) setIsLive(false)
    }
    const onLoadedData = () => clearWatchdog()
    const onWaiting = () => setStatus("buffering")
    const onPause = () => setStatus((s) => (s === "error" ? s : "paused"))
    const onPlay = () => setStatus((s) => (s === "error" ? s : "playing"))
    const onVol = () => {
      setMuted(video.muted)
      setVolume(video.volume)
    }
    const onTime = () => {
      const s = video.seekable
      let start = 0
      let end = 0
      if (s.length) {
        start = s.start(0)
        end = s.end(s.length - 1)
      }
      let buffered = 0
      try {
        if (video.buffered.length) buffered = video.buffered.end(video.buffered.length - 1)
      } catch {
        /* ranges unavailable */
      }
      setSeek({
        start,
        end,
        current: video.currentTime,
        buffered,
        finite: Boolean(video.duration && Number.isFinite(video.duration)),
      })
    }
    const onErr = () => {
      if (video.src) nextAttempt()
    }
    video.addEventListener("playing", onPlaying)
    video.addEventListener("loadeddata", onLoadedData)
    video.addEventListener("waiting", onWaiting)
    video.addEventListener("pause", onPause)
    video.addEventListener("play", onPlay)
    video.addEventListener("volumechange", onVol)
    video.addEventListener("timeupdate", onTime)
    video.addEventListener("progress", onTime)
    video.addEventListener("error", onErr)
    return () => {
      video.removeEventListener("playing", onPlaying)
      video.removeEventListener("loadeddata", onLoadedData)
      video.removeEventListener("waiting", onWaiting)
      video.removeEventListener("pause", onPause)
      video.removeEventListener("play", onPlay)
      video.removeEventListener("volumechange", onVol)
      video.removeEventListener("timeupdate", onTime)
      video.removeEventListener("progress", onTime)
      video.removeEventListener("error", onErr)
    }
  }, [nextAttempt, clearWatchdog])

  // auto-hide controls
  const pokeControls = useCallback(() => {
    setShowControls(true)
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) setShowControls(false)
    }, 2800)
  }, [])

  useEffect(() => {
    pokeControls()
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current)
    }
  }, [pokeControls])

  // fullscreen tracking
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener("fullscreenchange", onFs)
    return () => document.removeEventListener("fullscreenchange", onFs)
  }, [])

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      if (status === "error") {
        setStatus("connecting")
        setAttemptIdx(0)
        return
      }
      video.play().catch(() => {})
    } else {
      video.pause()
    }
  }, [status])

  const toggleMute = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    video.muted = !video.muted
    if (!video.muted) {
      setNeedsUnmute(false)
      if (video.volume === 0) video.volume = 0.8
    }
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen()
    } else {
      shellRef.current?.requestFullscreen().catch(() => {})
    }
  }, [])

  // keyboard shortcuts
  const onKeyDown = (e: React.KeyboardEvent) => {
    switch (e.key.toLowerCase()) {
      case " ":
      case "k":
        e.preventDefault()
        togglePlay()
        break
      case "m":
        toggleMute()
        break
      case "f":
        toggleFullscreen()
        break
      case "arrowup": {
        e.preventDefault()
        const video = videoRef.current
        if (video) video.volume = Math.min(1, video.volume + 0.1)
        break
      }
      case "arrowdown": {
        e.preventDefault()
        const video = videoRef.current
        if (video) video.volume = Math.max(0, video.volume - 0.1)
        break
      }
    }
    pokeControls()
  }

  const setLevel = (idx: number) => {
    const hls = hlsRef.current
    if (!hls) return
    hls.currentLevel = idx
    setAutoLevel(idx === -1)
    setCurrentLevel(idx)
  }

  const levelLabel = (l: Level) => (l.height ? `${l.height}p` : `${Math.round((l.bitrate ?? 0) / 1000)} kbps`)

  const retry = () => {
    autoRetried.current = false // manual retry always runs the full chain
    setFailMsg(null)
    setStatus("connecting")
    setAttemptIdx(0)
  }

  /**
   * Seek ±10s when the stream has a DVR window big enough to allow it.
   * Pure live-edge streams have ~0 seekable range — then we show honest
   * feedback instead of a broken jump.
   */
  const nudge = useCallback((dir: -1 | 1) => {
    const video = videoRef.current
    if (!video) return
    const label = dir === -1 ? "−10s" : "+10s"
    const seekable = video.seekable
    const span = seekable.length ? seekable.end(seekable.length - 1) - seekable.start(0) : 0
    if (video.duration && Number.isFinite(video.duration) && !video.paused) {
      // VOD-like: always seekable
      video.currentTime = Math.max(0, Math.min(video.duration - 0.5, video.currentTime + dir * 10))
      pushRipple(dir, label)
      return
    }
    if (span > 20 && video.currentTime > 0) {
      const target = video.currentTime + dir * 10
      const lo = seekable.start(0)
      const hi = seekable.end(seekable.length - 1)
      video.currentTime = Math.max(lo, Math.min(hi - 1, target))
      pushRipple(dir, label)
    } else {
      pushRipple(dir, dir === -1 ? "LIVE" : "LIVE")
    }
     
  }, [])

  const pushRipple = useCallback((dir: -1 | 1, label: string) => {
    const r: Ripple = { id: Date.now() + Math.random(), side: dir === -1 ? "left" : "right", label }
    ripples.current = [...ripples.current.slice(-2), r]
    setRippleState(ripples.current)
    setTimeout(() => {
      ripples.current = ripples.current.filter((x) => x.id !== r.id)
      setRippleState(ripples.current)
    }, 600)
  }, [])

  // touch: double-tap seek + swipe dismiss (touch devices only)
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0]
    touchStart.current = { x: t.clientX, y: t.clientY, t: Date.now() }
  }

  const onTouchEnd = (e: React.TouchEvent) => {
    const st = touchStart.current
    touchStart.current = null
    if (!st) return
    const t = e.changedTouches[0]
    const dx = t.clientX - st.x
    const dy = t.clientY - st.y
    const dt = Date.now() - st.t

    // swipe down / up / horizontal-flick → dismiss player (return to browsing)
    const absX = Math.abs(dx)
    const absY = Math.abs(dy)
    if (absY > 110 && dt < 450 && absX < 80 && onDismiss) {
      onDismiss()
      return
    }
    if (absX > 160 && dt < 260 && absY < 80 && onDismiss) {
      onDismiss()
      return
    }

    // double-tap zones (tap, not swipe)
    if (absX < 24 && absY < 24 && dt < 320) {
      const now = Date.now()
      const prev = lastTap.current
      lastTap.current = { t: now, x: t.clientX }
      if (prev && now - prev.t < 320) {
        lastTap.current = null
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
        const side = t.clientX - rect.left < rect.width / 2 ? -1 : 1
        nudge(side as -1 | 1)
      }
    }
  }

  return (
    <div
      ref={shellRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onMouseMove={pokeControls}
      aria-label={`Video player for ${channel.name}`}
      className={cn(
        "group/player relative aspect-video w-full overflow-hidden rounded-2xl bg-black",
        "border border-white/10 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)]",
        "focus-visible:outline-2 focus-visible:outline-ring"
      )}
    >
      <video
        ref={videoRef}
        className="h-full w-full"
        playsInline
        webkit-playsinline="true"
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      />

      {/* login reminder after continuous playback (free accounts) */}
      <LoginReminder videoRef={videoRef} />

      {/* double-tap ripple feedback */}
      {rippleState.map((r) => (
        <div
          key={r.id}
          className={cn(
            "pointer-events-none absolute top-1/2 flex h-24 w-24 -translate-y-1/2 animate-[ripple_0.6s_ease-out] items-center justify-center rounded-full bg-white/15 font-mono text-xs font-bold text-white backdrop-blur-[2px]",
            r.side === "left" ? "left-[12%]" : "right-[12%]"
          )}
        >
          {r.label}
        </div>
      ))}

      {/* top gradient + live badge */}
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between bg-gradient-to-b from-black/70 to-transparent p-4 transition-opacity duration-300",
          showControls || status !== "playing" ? "opacity-100" : "opacity-0"
        )}
      >
        <span className="flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 font-mono text-[11px] font-semibold tracking-widest text-white backdrop-blur-sm">
          {isLive && <span className="live-dot h-1.5 w-1.5 rounded-full bg-red-500" />}
          {isLive ? "LIVE" : "PLAYBACK"}
        </span>
        <span className="hidden rounded-full bg-black/55 px-2.5 py-1 font-mono text-[11px] text-white/85 backdrop-blur-sm md:block">
          {channel.name}
        </span>
      </div>

      {/* connecting / buffering overlay */}
      {(status === "connecting" || status === "buffering") && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/55 backdrop-blur-[2px]">
          <Loader2 className="h-10 w-10 animate-spin text-rose-400" />
          <p className="font-mono text-xs tracking-widest text-white/85">
            {status === "buffering" ? "BUFFERING…" : "ACQUIRING SIGNAL…"}
          </p>
          {statusNote && (
            <p className="font-mono text-[10px] text-white/50">{statusNote.toUpperCase()}</p>
          )}
        </div>
      )}

      {/* needs unmute nudge */}
      {needsUnmute && status === "playing" && (
        <button
          onClick={toggleMute}
          className="absolute left-1/2 top-16 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] px-4 py-2 text-xs font-semibold text-white shadow-lg transition-transform hover:scale-105"
        >
          <VolumeX className="h-4 w-4" /> Tap to unmute
        </button>
      )}

      {/* error state */}
      {status === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/75 px-6 text-center backdrop-blur-sm">
          <AlertTriangle className="h-10 w-10 text-amber-400" />
          <div>
            <p className="text-lg font-semibold">Signal lost</p>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-white/60">
              {failMsg ??
                "Every available source for this channel failed to respond. The stream may be offline, geo-restricted for your region, or the origin is temporarily down."}
            </p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={retry}
              className="flex items-center gap-2 rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] px-5 py-2.5 text-sm font-semibold text-white transition-transform hover:scale-105"
            >
              <RefreshCw className="h-4 w-4" /> Retry all sources
            </button>
            {currentSrc && (
              <a
                href={currentSrc}
                target="_blank"
                rel="noreferrer noopener"
                className="flex items-center gap-2 rounded-full glass px-5 py-2.5 text-sm text-white/85 transition-colors hover:text-white"
              >
                <SignalHigh className="h-4 w-4" /> Open raw stream
              </a>
            )}
          </div>
        </div>
      )}

      {/* controls */}
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pb-3 pt-10 transition-all duration-300",
          showControls || status !== "playing" ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
        )}
      >
        {/* scrub bar: VOD duration or a DVR window big enough to seek */}
        {(seek.finite || seek.end - seek.start > 20) && status !== "error" && (
          <div className="relative mb-2 h-4 w-full">
            <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-white/20">
              <div
                className="absolute inset-y-0 left-0 bg-white/30"
                style={{
                  width: `${Math.min(100, Math.max(0, ((seek.buffered - seek.start) / Math.max(1, seek.end - seek.start)) * 100))}%`,
                }}
              />
              <div
                className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#FF4D6D] to-[#C20442]"
                style={{
                  width: `${Math.min(100, Math.max(0, ((seek.current - seek.start) / Math.max(1, seek.end - seek.start)) * 100))}%`,
                }}
              />
            </div>
            <input
              type="range"
              min={seek.finite ? 0 : seek.start}
              max={seek.finite ? Math.max(1, seek.end) : Math.max(seek.start + 1, seek.end - 1)}
              step={0.5}
              value={Math.min(Math.max(seek.current, seek.finite ? 0 : seek.start), seek.finite ? seek.end || 1 : seek.end - 1)}
              onChange={(e) => {
                const video = videoRef.current
                if (!video) return
                video.currentTime = Number(e.target.value)
                setSeek((s) => ({ ...s, current: Number(e.target.value) }))
                pokeControls()
              }}
              aria-label="Seek"
              className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md"
            />
          </div>
        )}

        <div className="flex items-center gap-2 md:gap-3">
          <button
            onClick={togglePlay}
            aria-label={status === "playing" ? "Pause" : "Play"}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-black transition-transform hover:scale-105 active:scale-95"
          >
            {status === "playing" ? (
              <Pause className="h-5 w-5 fill-black" />
            ) : (
              <Play className="ml-0.5 h-5 w-5 fill-black" />
            )}
          </button>

          <button onClick={toggleMute} aria-label={muted ? "Unmute" : "Mute"} className="text-white/85 transition-colors hover:text-white">
            {muted || volume === 0 ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => {
              const video = videoRef.current
              if (!video) return
              video.volume = Number(e.target.value)
              video.muted = Number(e.target.value) === 0
            }}
            aria-label="Volume"
            className="hidden h-1 w-20 cursor-pointer appearance-none rounded-full bg-white/25 accent-rose-400 md:block [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white"
          />

          {isLive && (
            <span className="ml-1 hidden items-center gap-1.5 font-mono text-[10px] font-semibold tracking-widest text-red-400 sm:flex">
              <Radio className="h-3.5 w-3.5" /> LIVE
            </span>
          )}

          {/* playback time: full clock for VOD-like streams, DVR position for live */}
          {(seek.finite || seek.end - seek.start > 20) && (
            <span className="ml-1 flex-none font-mono text-[11px] tabular-nums text-white/80">
              {formatClock(seek.current)}
              {seek.finite ? <span className="text-white/40"> / {formatClock(seek.end)}</span> : null}
            </span>
          )}

          <div className="ml-auto flex items-center gap-1.5 md:gap-2">
            {/* quality */}
            {levels.length > 1 && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Quality"
                  className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs text-white/85 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <Gauge className="h-4 w-4" />
                  <span className="hidden font-mono sm:inline">
                    {autoLevel ? "AUTO" : levels[currentLevel]?.height ? `${levels[currentLevel].height}p` : "AUTO"}
                  </span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-72 overflow-y-auto elegant-scroll">
                  <DropdownMenuLabel className="font-mono text-[10px] tracking-widest">QUALITY</DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => setLevel(-1)} className={cn(autoLevel && "bg-rose-500/20 text-rose-200")}>
                    Auto
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {levels
                    .map((l, i) => ({ l, i }))
                    .sort((a, b) => (b.l.height ?? 0) - (a.l.height ?? 0))
                    .map(({ l, i }) => (
                      <DropdownMenuItem
                        key={i}
                        onClick={() => setLevel(i)}
                        className={cn(!autoLevel && currentLevel === i && "bg-rose-500/20 text-rose-200")}
                      >
                        {levelLabel(l)}
                        {l.height === levels[currentLevel]?.height && !autoLevel && (
                          <span className="ml-auto font-mono text-[10px] text-rose-300">ACTIVE</span>
                        )}
                      </DropdownMenuItem>
                    ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* source switcher */}
            {attempts.length > 1 && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Stream source"
                  className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs text-white/85 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <SignalHigh className="h-4 w-4" />
                  <span className="hidden font-mono sm:inline">
                    SRC {attemptIdx + 1}/{attempts.length}
                  </span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel className="font-mono text-[10px] tracking-widest">
                    SOURCES ({channel.sources.length})
                  </DropdownMenuLabel>
                  {attempts.map((a, i) => (
                    <DropdownMenuItem
                      key={`${a.url}-${i}`}
                      onClick={() => {
                        setAttemptIdx(i)
                        setStatus("connecting")
                      }}
                      className={cn(i === attemptIdx && "bg-rose-500/20 text-rose-200")}
                    >
                      {a.label}
                      <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                        {a.proxied ? "relay" : "direct"}
                      </span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {typeof document !== "undefined" && "pictureInPictureEnabled" in document && (
              <button
                onClick={() => {
                  const video = videoRef.current
                  if (!video) return
                  if (document.pictureInPictureElement) {
                    void document.exitPictureInPicture()
                  } else {
                    void video.requestPictureInPicture().catch(() => {})
                  }
                }}
                aria-label="Picture in picture"
                className="flex h-9 w-9 items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/10 hover:text-white"
              >
                <PictureInPicture2 className="h-4 w-4" />
              </button>
            )}

            <button
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
              className="flex h-9 w-9 items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/10 hover:text-white"
            >
              {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
