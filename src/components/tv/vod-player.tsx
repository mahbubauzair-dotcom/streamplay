"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type Hls from "hls.js"
import type { ErrorData, Level } from "hls.js"
import {
  AlertTriangle,
  Gauge,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  SkipForward,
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
import { LoginReminder } from "@/components/auth/login-reminder"

type Status = "connecting" | "playing" | "paused" | "buffering" | "error"

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2]

/** bounded automatic retries after a fatal error (manual retry resets the bound) */
const MAX_AUTO_RETRIES = 1

/** Ordinary-language message for a failed HTTP status from the relay. */
function messageForStatus(code?: number): string | null {
  if (code === 451) return "This video is not available in your region."
  if (code === 404) return "This video's source appears to be offline right now."
  if (code === 429) return "All viewing connections are busy at the moment — please try again shortly."
  return null
}

export function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00"
  const s = Math.floor(sec % 60)
  const m = Math.floor((sec / 60) % 60)
  const h = Math.floor(sec / 3600)
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m)
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`
}

interface VodPlayerProps {
  src: string
  poster?: string
  title: string
  subtitle?: string
  /** Resume position in seconds (skipped when near the end). */
  startAt?: number
  onProgress?: (pos: number, dur: number) => void
  onEnded?: () => void
  onNext?: () => void
  nextLabel?: string
}

export function VodPlayer({
  src,
  poster,
  title,
  subtitle,
  startAt = 0,
  onProgress,
  onEnded,
  onNext,
  nextLabel,
}: VodPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const shellRef = useRef<HTMLDivElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const resumedRef = useRef(false)
  const progressRef = useRef({ pos: 0, dur: 0 })
  // bounded auto-retry + position preservation across recoverable failures
  const autoRetries = useRef(0)
  const resumePos = useRef(0)
  const failMsgRef = useRef<string | null>(null)
  // keep latest callbacks in refs so their changing identity (inline arrows in
  // parents) can never retrigger effects or create update loops
  const onProgressRef = useRef(onProgress)
  const onEndedRef = useRef(onEnded)
  useEffect(() => {
    onProgressRef.current = onProgress
  }, [onProgress])
  useEffect(() => {
    onEndedRef.current = onEnded
  }, [onEnded])

  const [status, setStatus] = useState<Status>("connecting")
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(1)
  const [rate, setRate] = useState(1)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [bufferedEnd, setBufferedEnd] = useState(0)
  const [showControls, setShowControls] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [failMsg, setFailMsg] = useState<string | null>(null)
  const [levels, setLevels] = useState<Level[]>([])
  const [currentLevel, setCurrentLevel] = useState(-1)
  const [autoLevel, setAutoLevel] = useState(true)

  // ----- progress reporting -----
  const flushProgress = useCallback(() => {
    const { pos, dur } = progressRef.current
    if (dur > 0 && pos > 0) onProgressRef.current?.(pos, dur)
  }, [])

  useEffect(() => {
    const t = setInterval(() => {
      const v = videoRef.current
      if (v && !v.paused && !v.ended) flushProgress()
    }, 5000)
    return () => {
      clearInterval(t)
      flushProgress()
    }
     
  }, [src])

  /** one bounded automatic retry, then a hard stop */
  const handleFatal = () => {
    const video = videoRef.current
    if (video?.duration && Number.isFinite(video.duration)) resumePos.current = video.currentTime
    if (autoRetries.current < MAX_AUTO_RETRIES) {
      autoRetries.current += 1
      setStatus("connecting")
      setAttempt((a) => a + 1)
    } else {
      setFailMsg(failMsgRef.current)
      setStatus("error")
    }
  }

  // ----- source loading -----
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    let disposed = false
    const teardown = () => {
      disposed = true
      if (hlsRef.current) {
        hlsRef.current.destroy()
        hlsRef.current = null
      }
      video.removeAttribute("src")
      video.load()
    }
    setStatus("connecting")
    setCurrentTime(0)
    setDuration(0)
    setBufferedEnd(0)
    setLevels([])
    setCurrentLevel(-1)
    setAutoLevel(true)
    resumedRef.current = false

    const loadNative = () => {
      video.src = src
      video.playbackRate = rate
      video.play().catch(() => setStatus("paused"))
    }

    if (/\.m3u8?(\?|$)/i.test(src)) {
      void (async () => {
        const HlsCtor = (await import("hls.js")).default
        if (disposed) return
        if (HlsCtor.isSupported()) {
          const hls = new HlsCtor({
            enableWorker: true,
            backBufferLength: 60,
            manifestLoadingTimeOut: 10_000,
            manifestLoadingMaxRetry: 1,
            fragLoadingMaxRetry: 4,
          })
          hlsRef.current = hls
          hls.attachMedia(video)
          hls.loadSource(src)
          hls.on(HlsCtor.Events.MANIFEST_PARSED, () => {
            if (disposed) return
            setLevels(hls.levels ?? [])
            video.playbackRate = rate
            video.play().catch(() => setStatus("paused"))
          })
          hls.on(HlsCtor.Events.LEVEL_SWITCHED, (_e, d) => {
            setCurrentLevel(hls.autoLevelEnabled ? -1 : d.level)
            setAutoLevel(hls.autoLevelEnabled)
          })
          hls.on(HlsCtor.Events.ERROR, (_e, data: ErrorData) => {
            if (!data.fatal || disposed) return
            if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR) {
              hls.recoverMediaError()
              return
            }
            const msg = messageForStatus(data.response?.code)
            if (msg) failMsgRef.current = msg
            handleFatal()
          })
        } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
          // Safari native HLS
          loadNative()
        } else {
          setStatus("error")
        }
      })()
    } else {
      loadNative()
    }

    return teardown
  }, [src, attempt])

  // ----- video element events -----
  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    const onLoadedMetadata = () => {
      setDuration(video.duration || 0)
      // resume once per source: explicit startAt (continue watching) wins,
      // otherwise restore the pre-failure position after a recoverable retry
      const pos = resumePos.current > 15 ? resumePos.current : startAt
      if (!resumedRef.current && pos > 15 && video.duration - pos > 45) {
        video.currentTime = pos
      }
      resumePos.current = 0
      resumedRef.current = true
      video.play().catch(() => setStatus("paused"))
    }
    const onPlaying = () => setStatus("playing")
    const onWaiting = () => setStatus((s) => (s === "error" ? s : "buffering"))
    const onPause = () => {
      flushProgress()
      setStatus((s) => (s === "error" ? s : "paused"))
    }
    const onPlay = () => setStatus((s) => (s === "error" ? s : "playing"))
    const onTime = () => {
      setCurrentTime(video.currentTime)
      progressRef.current = { pos: video.currentTime, dur: video.duration || 0 }
    }
    const onProgressEvt = () => {
      try {
        if (video.buffered.length > 0) {
          setBufferedEnd(video.buffered.end(video.buffered.length - 1))
        }
      } catch {
        /* buffering ranges unavailable */
      }
    }
    const onRateChange = () => setRate(video.playbackRate)
    const onVol = () => {
      setMuted(video.muted)
      setVolume(video.volume)
    }
    const onEnded = () => {
      flushProgress()
      onEndedRef.current?.()
    }
    const onErr = () => {
      if (autoRetries.current >= MAX_AUTO_RETRIES) {
        setFailMsg(failMsgRef.current)
        setStatus("error")
        return
      }
      handleFatal()
    }

    video.addEventListener("loadedmetadata", onLoadedMetadata)
    video.addEventListener("playing", onPlaying)
    video.addEventListener("waiting", onWaiting)
    video.addEventListener("pause", onPause)
    video.addEventListener("play", onPlay)
    video.addEventListener("timeupdate", onTime)
    video.addEventListener("progress", onProgressEvt)
    video.addEventListener("ratechange", onRateChange)
    video.addEventListener("volumechange", onVol)
    video.addEventListener("ended", onEnded)
    video.addEventListener("error", onErr)
    return () => {
      video.removeEventListener("loadedmetadata", onLoadedMetadata)
      video.removeEventListener("playing", onPlaying)
      video.removeEventListener("waiting", onWaiting)
      video.removeEventListener("pause", onPause)
      video.removeEventListener("play", onPlay)
      video.removeEventListener("timeupdate", onTime)
      video.removeEventListener("progress", onProgressEvt)
      video.removeEventListener("ratechange", onRateChange)
      video.removeEventListener("volumechange", onVol)
      video.removeEventListener("ended", onEnded)
      video.removeEventListener("error", onErr)
    }
  }, [flushProgress, startAt])

  // ----- controls helpers -----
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

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener("fullscreenchange", onFs)
    return () => document.removeEventListener("fullscreenchange", onFs)
  }, [])

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) video.play().catch(() => {})
    else video.pause()
  }, [])

  const seekBy = useCallback((delta: number) => {
    const video = videoRef.current
    if (!video || !Number.isFinite(video.duration)) return
    video.currentTime = Math.min(video.duration - 0.5, Math.max(0, video.currentTime + delta))
    pokeControls()
  }, [pokeControls])

  const toggleMute = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    video.muted = !video.muted
    if (!video.muted && video.volume === 0) video.volume = 0.8
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else shellRef.current?.requestFullscreen().catch(() => {})
  }, [])

  const setPlaybackRate = (r: number) => {
    const video = videoRef.current
    if (video) video.playbackRate = r
    setRate(r)
  }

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
      case "arrowright":
        e.preventDefault()
        seekBy(10)
        break
      case "arrowleft":
        e.preventDefault()
        seekBy(-10)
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

  const retry = () => {
    autoRetries.current = 0 // manual retry resets the bound
    failMsgRef.current = null
    setFailMsg(null)
    setStatus("connecting")
    setAttempt((a) => a + 1)
  }

  const setLevel = (idx: number) => {
    const hls = hlsRef.current
    if (!hls) return
    hls.currentLevel = idx
    setAutoLevel(idx === -1)
    setCurrentLevel(idx)
  }

  const levelLabel = (l: Level) => (l.height ? `${l.height}p` : `${Math.round((l.bitrate ?? 0) / 1000)} kbps`)

  const dur = duration || 0
  const playedPct = dur > 0 ? (currentTime / dur) * 100 : 0
  const bufferedPct = dur > 0 ? Math.min(100, (bufferedEnd / dur) * 100) : 0

  return (
    <div
      ref={shellRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onMouseMove={pokeControls}
      aria-label={`Video player for ${title}`}
      className={cn(
        "group/player relative aspect-video w-full overflow-hidden rounded-2xl bg-black",
        "border border-white/10 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)]",
        "focus-visible:outline-2 focus-visible:outline-ring"
      )}
    >
      <video
        ref={videoRef}
        poster={poster}
        className="h-full w-full"
        playsInline
        webkit-playsinline="true"
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
      />

      {/* login reminder after continuous playback (free accounts) */}
      <LoginReminder videoRef={videoRef} />

      {/* top gradient + title */}
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between bg-gradient-to-b from-black/70 to-transparent p-4 transition-opacity duration-300",
          showControls || status !== "playing" ? "opacity-100" : "opacity-0"
        )}
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white drop-shadow">{title}</p>
          {subtitle && <p className="truncate font-mono text-[11px] text-white/70">{subtitle}</p>}
        </div>
        <span className="ml-3 flex-none rounded-full bg-black/55 px-2.5 py-1 font-mono text-[11px] font-semibold tracking-widest text-white backdrop-blur-sm">
          VOD
        </span>
      </div>

      {/* connecting / buffering overlay */}
      {(status === "connecting" || status === "buffering") && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/45 backdrop-blur-[2px]">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/15 border-t-rose-400" />
          <p className="font-mono text-xs tracking-widest text-white/85">
            {status === "buffering" ? "BUFFERING…" : "LOADING VIDEO…"}
          </p>
        </div>
      )}

      {/* big center play when paused */}
      {status === "paused" && (
        <button
          onClick={togglePlay}
          aria-label="Play"
          className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full bg-white/95 text-black shadow-xl transition-transform hover:scale-105"
        >
          <Play className="ml-1 h-7 w-7 fill-black" />
        </button>
      )}

      {/* error state */}
      {status === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/75 px-6 text-center backdrop-blur-sm">
          <AlertTriangle className="h-10 w-10 text-amber-400" />
          <div>
            <p className="text-lg font-semibold">Playback failed</p>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-white/60">
              {failMsg ??
                "The video could not be loaded. The source may be offline or the format may not be supported by this browser."}
            </p>
          </div>
          <button
            onClick={retry}
            className="flex items-center gap-2 rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] px-5 py-2.5 text-sm font-semibold text-white transition-transform hover:scale-105"
          >
            <RefreshCw className="h-4 w-4" /> Try again
          </button>
        </div>
      )}

      {/* controls */}
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-4 pb-3 pt-10 transition-all duration-300",
          showControls || status !== "playing" ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
        )}
      >
        {/* seek bar */}
        <div className="relative mb-2 h-4 w-full">
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-white/20">
            <div
              className="absolute inset-y-0 left-0 bg-white/30"
              style={{ width: `${bufferedPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#FF4D6D] to-[#C20442]"
              style={{ width: `${playedPct}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={dur || 1}
            step={0.5}
            value={Math.min(currentTime, dur || 1)}
            onChange={(e) => {
              const video = videoRef.current
              if (!video || dur <= 0) return
              video.currentTime = Number(e.target.value)
              setCurrentTime(Number(e.target.value))
              pokeControls()
            }}
            aria-label="Seek"
            className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md"
          />
        </div>

        <div className="flex items-center gap-1.5 md:gap-2.5">
          <button
            onClick={togglePlay}
            aria-label={status === "playing" ? "Pause" : "Play"}
            className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-white text-black transition-transform hover:scale-105 active:scale-95"
          >
            {status === "playing" ? (
              <Pause className="h-5 w-5 fill-black" />
            ) : (
              <Play className="ml-0.5 h-5 w-5 fill-black" />
            )}
          </button>

          <button onClick={() => seekBy(-10)} aria-label="Back 10 seconds" className="hidden text-white/85 transition-colors hover:text-white sm:block">
            <RotateCcw className="h-4.5 w-4.5" />
          </button>
          <button onClick={() => seekBy(10)} aria-label="Forward 10 seconds" className="hidden text-white/85 transition-colors hover:text-white sm:block">
            <RotateCw className="h-4.5 w-4.5" />
          </button>

          <button onClick={toggleMute} aria-label={muted ? "Unmute" : "Mute"} className="flex-none text-white/85 transition-colors hover:text-white">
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

          <span className="ml-1 flex-none font-mono text-[11px] tabular-nums text-white/80">
            {formatClock(currentTime)} <span className="text-white/40">/ {formatClock(dur)}</span>
          </span>

          <div className="ml-auto flex items-center gap-1.5 md:gap-2">
            {onNext && (
              <button
                onClick={onNext}
                className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium text-white/90 transition-colors hover:bg-white/10 hover:text-white"
                aria-label="Play next episode"
              >
                <SkipForward className="h-4 w-4" />
                <span className="hidden font-mono text-[10px] sm:inline">{nextLabel ?? "NEXT EP"}</span>
              </button>
            )}

            {/* quality (adaptive renditions, HLS sources only) */}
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
                      </DropdownMenuItem>
                    ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Playback speed"
                className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-mono text-white/85 transition-colors hover:bg-white/10 hover:text-white"
              >
                {rate}×
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel className="font-mono text-[10px] tracking-widest">SPEED</DropdownMenuLabel>
                {RATES.map((r) => (
                  <DropdownMenuItem
                    key={r}
                    onClick={() => setPlaybackRate(r)}
                    className={cn(rate === r && "bg-rose-500/20 text-rose-200")}
                  >
                    {r}×
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {typeof document !== "undefined" && "pictureInPictureEnabled" in document && (
              <button
                onClick={() => {
                  const video = videoRef.current
                  if (!video) return
                  if (document.pictureInPictureElement) void document.exitPictureInPicture()
                  else void video.requestPictureInPicture().catch(() => {})
                }}
                aria-label="Picture in picture"
                className="hidden h-9 w-9 items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/10 hover:text-white md:flex"
              >
                <PictureInPicture2 className="h-4 w-4" />
              </button>
            )}

            <button
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
              className="flex h-9 w-9 flex-none items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/10 hover:text-white"
            >
              {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
