import { describe, expect, it } from 'vitest'
import {
  createInitialRuntimeState,
  isRuntimeActionLegal,
  selectRuntimeViewModel,
  transitionRuntimeState,
} from '.'
import { runtimeFixtures } from '../runtime-fixtures/loadRuntimeFixtures'
import type { RuntimeState } from './types'

function start(): RuntimeState {
  return transitionRuntimeState(createInitialRuntimeState('presenter'), {
    type: 'START',
  })
}

function findMomentEnd(id: string): number {
  const m = runtimeFixtures.timeline.moments.find((mm) => mm.id === id)
  if (!m) throw new Error(`moment ${id} missing`)
  return m.startSecond + m.durationSeconds
}

describe('Pause remains enabled after Next Moment (Feedback 2)', () => {
  it('canPause is true immediately after NEXT_MOMENT lands on a moment-boundary pause', () => {
    // Advance to natural pause at M24 → Next Moment → M25 (waiting_approval,
    // still no Pause) → Approve → M26 (paused/moment). At M26, Pause must be
    // enabled so the presenter can fully freeze the demo (including audio).
    let state = start()
    state = transitionRuntimeState(state, {
      type: 'ADVANCE_TIME',
      seconds: findMomentEnd('M24') + 1,
    })
    state = transitionRuntimeState(state, { type: 'NEXT_MOMENT' })
    state = transitionRuntimeState(state, { type: 'APPROVE' })

    expect(state.currentMomentId).toBe('M26')
    expect(state.playbackStatus).toBe('paused')
    expect(state.pauseReason).toBe('moment')
    expect(isRuntimeActionLegal(state, { type: 'PAUSE' })).toBe(true)
    expect(selectRuntimeViewModel(state).controls.canPause).toBe(true)
  })

  it('canPause is true after every Next Moment through the approval chain', () => {
    let state = start()
    state = transitionRuntimeState(state, {
      type: 'ADVANCE_TIME',
      seconds: findMomentEnd('M24') + 1,
    })
    state = transitionRuntimeState(state, { type: 'NEXT_MOMENT' })
    state = transitionRuntimeState(state, { type: 'APPROVE' })

    // Approvers 2 and 3 each land in paused/moment. Pause must be clickable.
    for (const expectedApprovers of [2, 3] as const) {
      state = transitionRuntimeState(state, { type: 'NEXT_MOMENT' })
      expect(state.approversCompleted).toBe(expectedApprovers)
      expect(state.playbackStatus).toBe('paused')
      expect(selectRuntimeViewModel(state).controls.canPause).toBe(true)
    }
  })

  it('PAUSE from moment-boundary converts pauseReason to user and unlocks Resume', () => {
    let state = start()
    state = transitionRuntimeState(state, {
      type: 'ADVANCE_TIME',
      seconds: findMomentEnd('M24') + 1,
    })
    // At M24 natural pause: pauseReason='moment', Resume disabled.
    expect(state.pauseReason).toBe('moment')
    expect(isRuntimeActionLegal(state, { type: 'RESUME' })).toBe(false)

    state = transitionRuntimeState(state, { type: 'PAUSE' })

    expect(state.playbackStatus).toBe('paused')
    expect(state.pauseReason).toBe('user')
    // Resume becomes legal once the presenter has explicitly paused.
    expect(isRuntimeActionLegal(state, { type: 'RESUME' })).toBe(true)
  })

  it('PAUSE while running still works and blocks canPause afterwards', () => {
    // Regression guard on the original path: press Pause during running →
    // paused/user → canPause=false, canResume=true.
    let state = start()
    state = transitionRuntimeState(state, {
      type: 'ADVANCE_TIME',
      seconds: 5,
    })
    expect(state.playbackStatus).toBe('running')

    state = transitionRuntimeState(state, { type: 'PAUSE' })
    expect(state.playbackStatus).toBe('paused')
    expect(state.pauseReason).toBe('user')
    expect(isRuntimeActionLegal(state, { type: 'PAUSE' })).toBe(false)
    expect(isRuntimeActionLegal(state, { type: 'RESUME' })).toBe(true)
  })

  it('canPause remains false in idle, waiting_approval, and completed', () => {
    // Idle
    let state: RuntimeState = createInitialRuntimeState('presenter')
    expect(isRuntimeActionLegal(state, { type: 'PAUSE' })).toBe(false)

    // Waiting for approval
    state = start()
    state = transitionRuntimeState(state, {
      type: 'ADVANCE_TIME',
      seconds: findMomentEnd('M24') + 1,
    })
    state = transitionRuntimeState(state, { type: 'NEXT_MOMENT' })
    expect(state.playbackStatus).toBe('waiting_approval')
    expect(isRuntimeActionLegal(state, { type: 'PAUSE' })).toBe(false)

    // Completed
    state = transitionRuntimeState(state, { type: 'APPROVE' })
    for (let i = 0; i < 3; i += 1) {
      state = transitionRuntimeState(state, { type: 'NEXT_MOMENT' })
    }
    state = transitionRuntimeState(state, { type: 'ADVANCE_TIME', seconds: 600 })
    expect(state.playbackStatus).toBe('completed')
    expect(isRuntimeActionLegal(state, { type: 'PAUSE' })).toBe(false)
  })
})

