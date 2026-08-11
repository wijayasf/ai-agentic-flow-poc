import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAudioController } from './AudioController'
import { AUDIO_LEVELS, AUDIO_TIMING_MS } from './audioAssets'

// The fade helper uses requestAnimationFrame + performance.now() to
// interpolate volume. Under jsdom neither ticks on its own, so tests
// install a synchronous RAF that advances a mocked clock — fades then
// complete inside the caller's stack, which is enough to observe both
// mid-fade and post-fade state without racing real timers.
let mockNow = 0
let originalRAF: typeof window.requestAnimationFrame
let originalCAF: typeof window.cancelAnimationFrame
let originalPerfNow: typeof performance.now

let currentTimeAssignments: number[] = []
let originalCurrentTimeDescriptor: PropertyDescriptor | undefined

let volumeAssignments: number[] = []
let originalVolumeDescriptor: PropertyDescriptor | undefined
let currentVolume = 0

const RAF_STEP_MS = 20

function installSyncRAF() {
  mockNow = 0
  originalRAF = window.requestAnimationFrame
  originalCAF = window.cancelAnimationFrame
  originalPerfNow = performance.now
  window.requestAnimationFrame = ((cb: FrameRequestCallback): number => {
    mockNow += RAF_STEP_MS
    cb(mockNow)
    return 1
  }) as typeof window.requestAnimationFrame
  window.cancelAnimationFrame = (() => {}) as typeof window.cancelAnimationFrame
  Object.defineProperty(performance, 'now', {
    configurable: true,
    value: () => mockNow,
  })
}

function restoreSyncRAF() {
  window.requestAnimationFrame = originalRAF
  window.cancelAnimationFrame = originalCAF
  Object.defineProperty(performance, 'now', {
    configurable: true,
    value: originalPerfNow,
  })
}

function installCurrentTimeSpy() {
  currentTimeAssignments = []
  originalCurrentTimeDescriptor = Object.getOwnPropertyDescriptor(
    HTMLMediaElement.prototype,
    'currentTime',
  )
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
    configurable: true,
    get() { return 0 },
    set(value: number) {
      currentTimeAssignments.push(value)
    },
  })
}

function restoreCurrentTimeSpy() {
  if (originalCurrentTimeDescriptor !== undefined) {
    Object.defineProperty(
      HTMLMediaElement.prototype,
      'currentTime',
      originalCurrentTimeDescriptor,
    )
  }
}

function installVolumeSpy() {
  volumeAssignments = []
  currentVolume = 0
  originalVolumeDescriptor = Object.getOwnPropertyDescriptor(
    HTMLMediaElement.prototype,
    'volume',
  )
  Object.defineProperty(HTMLMediaElement.prototype, 'volume', {
    configurable: true,
    get() { return currentVolume },
    set(value: number) {
      currentVolume = value
      volumeAssignments.push(value)
    },
  })
}

function restoreVolumeSpy() {
  if (originalVolumeDescriptor !== undefined) {
    Object.defineProperty(
      HTMLMediaElement.prototype,
      'volume',
      originalVolumeDescriptor,
    )
  }
}

beforeEach(() => {
  installSyncRAF()
  installCurrentTimeSpy()
  installVolumeSpy()
})

afterEach(() => {
  restoreVolumeSpy()
  restoreCurrentTimeSpy()
  restoreSyncRAF()
})

describe('AudioController — pauseMusic fade-out', () => {
  it('reaches volume 0 and only then calls the underlying pause()', () => {
    const controller = createAudioController()
    controller.startMusic()

    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause')
    pauseSpy.mockClear()

    controller.pauseMusic()

    // With the synchronous RAF driver, the fade completes inside the call.
    // Post-condition: pause() has fired exactly once, and the final volume
    // write inside the fade is 0.
    expect(pauseSpy).toHaveBeenCalledTimes(1)
    expect(currentVolume).toBe(0)
    pauseSpy.mockRestore()
  })

  it('does not rewind currentTime — Resume must continue from the same position', () => {
    const controller = createAudioController()
    controller.startMusic()
    const priorAssignments = currentTimeAssignments.length

    controller.pauseMusic()

    expect(currentTimeAssignments.length).toBe(priorAssignments)
  })

  it('repeated pauseMusic is idempotent (single fade, single pause call)', () => {
    const controller = createAudioController()
    controller.startMusic()

    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause')
    pauseSpy.mockClear()

    controller.pauseMusic()
    controller.pauseMusic()
    controller.pauseMusic()

    expect(pauseSpy).toHaveBeenCalledTimes(1)
    pauseSpy.mockRestore()
  })
})

describe('AudioController — resumeMusic fade-in', () => {
  it('starts at 0 and fades up to the ambient target volume when unmuted', () => {
    const controller = createAudioController()
    controller.startMusic()
    controller.pauseMusic()

    volumeAssignments.length = 0
    controller.resumeMusic()

    // Resume writes 0 first (start of fade) then interpolates up to target.
    expect(volumeAssignments[0]).toBe(0)
    expect(currentVolume).toBeCloseTo(AUDIO_LEVELS.musicTarget, 5)
  })

  it('does not rewind currentTime on resume', () => {
    const controller = createAudioController()
    controller.startMusic()
    controller.pauseMusic()
    const priorAssignments = currentTimeAssignments.length

    controller.resumeMusic()

    expect(currentTimeAssignments.length).toBe(priorAssignments)
  })

  it('while muted: stays at volume 0 and does not fade up', () => {
    const controller = createAudioController()
    controller.setMuted(true)
    controller.startMusic()
    controller.pauseMusic()

    controller.resumeMusic()

    expect(currentVolume).toBe(0)
  })

  it('repeated resumeMusic does not create overlapping playback', () => {
    const controller = createAudioController()
    controller.startMusic()
    controller.pauseMusic()

    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play')
    playSpy.mockClear()

    controller.resumeMusic()
    controller.resumeMusic()
    controller.resumeMusic()

    expect(playSpy).toHaveBeenCalledTimes(1)
    playSpy.mockRestore()
  })

  it('is a no-op when music was fully stopped by Restart', () => {
    const controller = createAudioController()
    controller.startMusic()
    controller.stopMusic()

    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play')
    playSpy.mockClear()

    controller.resumeMusic()

    expect(playSpy).not.toHaveBeenCalled()
    playSpy.mockRestore()
  })
})

describe('AudioController — Pause/Resume vs Restart & Completion', () => {
  it('Restart after Pause still fades to 0 and rewinds currentTime', () => {
    const controller = createAudioController()
    controller.startMusic()
    controller.pauseMusic()
    currentTimeAssignments.length = 0

    controller.stopMusic()

    // fadeMusicToStop's onDone writes currentTime = 0.
    expect(currentTimeAssignments).toContain(0)
    expect(currentVolume).toBe(0)
  })

  it('completion / restart fade timings are unchanged and longer than Pause/Resume', () => {
    // Guard against accidental cross-tuning.
    expect(AUDIO_TIMING_MS.musicFadeOut).toBe(1400)
    expect(AUDIO_TIMING_MS.musicFadeEnd).toBe(3000)
    expect(AUDIO_TIMING_MS.musicFadePauseOut).toBeLessThan(
      AUDIO_TIMING_MS.musicFadeOut,
    )
    expect(AUDIO_TIMING_MS.musicFadeResumeIn).toBeLessThan(
      AUDIO_TIMING_MS.musicFadeOut,
    )
  })
})
