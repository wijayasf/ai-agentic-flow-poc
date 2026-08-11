import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAudioController } from './AudioController'

// Tracks currentTime writes on any HTMLMediaElement created during the test.
// If pauseMusic or resumeMusic ever assigns currentTime, we'd see it here
// (that would restart audio from the beginning on resume — a regression).
let currentTimeAssignments: number[] = []
let originalDescriptor: PropertyDescriptor | undefined

beforeEach(() => {
  currentTimeAssignments = []
  originalDescriptor = Object.getOwnPropertyDescriptor(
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
})

afterEach(() => {
  if (originalDescriptor !== undefined) {
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', originalDescriptor)
  } else {
    delete (HTMLMediaElement.prototype as unknown as { currentTime?: unknown }).currentTime
  }
})

describe('AudioController — pauseMusic / resumeMusic', () => {
  it('pauseMusic pauses the underlying element without rewinding currentTime', () => {
    const controller = createAudioController()
    controller.startMusic()

    // startMusic assigns currentTime = 0 when the element is paused.
    const priorAssignments = currentTimeAssignments.length

    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause')
    pauseSpy.mockClear()

    controller.pauseMusic()

    expect(pauseSpy).toHaveBeenCalled()
    expect(currentTimeAssignments.length).toBe(priorAssignments)
    pauseSpy.mockRestore()
  })

  it('repeated pauseMusic is idempotent (single underlying pause)', () => {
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

  it('resumeMusic after pauseMusic does not rewind currentTime', () => {
    const controller = createAudioController()
    controller.startMusic()
    controller.pauseMusic()

    const priorAssignments = currentTimeAssignments.length

    controller.resumeMusic()

    expect(currentTimeAssignments.length).toBe(priorAssignments)
  })

  it('resumeMusic is a no-op when music was fully stopped', () => {
    const controller = createAudioController()
    controller.startMusic()
    controller.stopMusic()

    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play')
    playSpy.mockClear()

    controller.resumeMusic()

    // Restart resets via stopMusic; the next START issues its own startMusic
    // rather than a stray resume.
    expect(playSpy).not.toHaveBeenCalled()
    playSpy.mockRestore()
  })
})
