import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RuntimeControllerActions } from '../runtime'
import { createInitialRuntimeState } from '../domain/runtime'
import type { AudioController } from './AudioController'
import { useAudioSession } from './useAudioSession'

const controllerStub: AudioController = {
  setMuted: vi.fn(),
  startMusic: vi.fn(),
  pauseMusic: vi.fn(),
  resumeMusic: vi.fn(),
  stopMusic: vi.fn(),
  endMusic: vi.fn(),
  playApprovalNotify: vi.fn(),
  playApproveConfirm: vi.fn(),
  playApprovalChainComplete: vi.fn(),
  playCaseComplete: vi.fn(),
}

vi.mock('./AudioController', () => ({
  createAudioController: () => controllerStub,
}))

function makeActions(overrides: Partial<RuntimeControllerActions> = {}): RuntimeControllerActions {
  return {
    selectMode: vi.fn(),
    start: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    nextMoment: vi.fn(),
    restart: vi.fn(),
    approve: vi.fn(),
    reject: vi.fn(),
    ...overrides,
  }
}

beforeEach(() => {
  Object.values(controllerStub).forEach((fn) => {
    if (typeof fn === 'function') (fn as ReturnType<typeof vi.fn>).mockClear()
  })
})

describe('useAudioSession.wrapActions — Pause/Resume audio wiring (Fix A)', () => {
  it('pause() invokes controller.pauseMusic before dispatching the runtime pause', () => {
    const state = createInitialRuntimeState('presenter')
    const { result } = renderHook(() => useAudioSession(state))
    const inner = makeActions()
    const wrapped = result.current.wrapActions(inner)

    wrapped.pause()

    expect(controllerStub.pauseMusic).toHaveBeenCalledTimes(1)
    expect(inner.pause).toHaveBeenCalledTimes(1)
  })

  it('resume() invokes controller.resumeMusic before dispatching the runtime resume', () => {
    const state = createInitialRuntimeState('presenter')
    const { result } = renderHook(() => useAudioSession(state))
    const inner = makeActions()
    const wrapped = result.current.wrapActions(inner)

    wrapped.resume()

    expect(controllerStub.resumeMusic).toHaveBeenCalledTimes(1)
    expect(inner.resume).toHaveBeenCalledTimes(1)
  })

  it('start/restart/approve wiring is preserved (no regressions)', () => {
    const state = createInitialRuntimeState('presenter')
    const { result } = renderHook(() => useAudioSession(state))
    const inner = makeActions()
    const wrapped = result.current.wrapActions(inner)

    wrapped.start()
    wrapped.restart()
    wrapped.approve()

    expect(controllerStub.startMusic).toHaveBeenCalledTimes(1)
    expect(controllerStub.stopMusic).toHaveBeenCalledTimes(1)
    expect(controllerStub.playApproveConfirm).toHaveBeenCalledTimes(1)
    expect(inner.start).toHaveBeenCalledTimes(1)
    expect(inner.restart).toHaveBeenCalledTimes(1)
    expect(inner.approve).toHaveBeenCalledTimes(1)
  })
})
