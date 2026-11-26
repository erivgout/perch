import { describe, expect, it } from 'vitest'
import { FLOOR } from './surfaces'
import { dropAt, env, makeSim, settle, win } from './testkit'

const A = { x: 100, y: 300, width: 400, height: 200 }

function onWindowA() {
  const sim = makeSim(env([win('a', A)]))
  dropAt(sim, 250, 100)
  expect(sim.state.support).toBe('a')
  return sim
}

describe('staying attached', () => {
  it('rides a window that moves', () => {
    const sim = onWindowA()
    sim.setEnvironment(env([win('a', { ...A, x: 300, y: 200 })]))
    expect(sim.state).toMatchObject({ x: 450, y: 200, support: 'a' })
    sim.step(1 / 60)
    expect(sim.state.support).toBe('a')
  })

  it('stays when the window is resized from the right', () => {
    const sim = onWindowA()
    sim.setEnvironment(env([win('a', { ...A, width: 300 })]))
    expect(sim.state).toMatchObject({ x: 250, y: 300, support: 'a' })
  })

  it('falls to the floor when its window closes', () => {
    const sim = onWindowA()
    sim.setEnvironment(env())
    expect(sim.state.support).toBeNull()
    expect(sim.state.action).toBe('fall')
    settle(sim)
    expect(sim.state).toMatchObject({ x: 250, y: 760, support: FLOOR })
  })

  it('falls when a window in front covers the spot it stands on', () => {
    const sim = onWindowA()
    sim.setEnvironment(env([win('b', { x: 200, y: 250, width: 300, height: 300 }), win('a', A)]))
    expect(sim.state.action).toBe('fall')
    settle(sim)
    expect(sim.state.support).toBe(FLOOR)
  })

  it('keeps standing when a window in front covers another part of the edge', () => {
    const sim = onWindowA()
    sim.setEnvironment(env([win('b', { x: 400, y: 250, width: 300, height: 300 }), win('a', A)]))
    expect(sim.state.support).toBe('a')
  })

  it('falls when its window moves below the floor', () => {
    const sim = onWindowA()
    sim.setEnvironment(env([win('a', { ...A, y: 780 })]))
    expect(sim.state.support).toBeNull()
  })

  it('falls when perching on windows is switched off', () => {
    const sim = onWindowA()
    sim.setOptions({ bodyWidth: 40, bodyHeight: 40, activity: 0.5, roam: false, perchOnWindows: false, followCursor: true })
    expect(sim.state.support).toBeNull()
  })

  it('follows the floor when the work area changes', () => {
    const sim = makeSim(env())
    settle(sim)
    const up = { ...env(), workArea: { x: 0, y: 0, width: 1000, height: 700 } }
    sim.setEnvironment(up)
    expect(sim.state).toMatchObject({ y: 700, support: FLOOR })
    // The taskbar hides: the floor drops away and it falls onto the new one.
    sim.setEnvironment({ ...env(), workArea: { x: 0, y: 0, width: 1000, height: 800 } })
    expect(sim.state.action).toBe('fall')
    settle(sim)
    expect(sim.state).toMatchObject({ y: 800, support: FLOOR })
  })

  it('follows a jump target that moves mid-flight and lands on it', () => {
    const C = { x: 300, y: 150, width: 250, height: 100 }
    const sim = makeSim(env([win('c', C)], { x: 420, y: 100 }))
    dropAt(sim, 50, 700)
    sim.command({ type: 'comeHere' })
    sim.step(1 / 60)
    expect(sim.state.action).toBe('jump')
    sim.setEnvironment(env([win('c', { ...C, x: 500, y: 250 })], { x: 420, y: 100 }))
    for (let i = 0; i < 120 && sim.state.action === 'jump'; i++) sim.step(1 / 60)
    expect(sim.state).toMatchObject({ x: 620, y: 250, support: 'c', action: 'land' })
  })

  it('falls when its jump target closes mid-flight', () => {
    const sim = makeSim(env([win('c', { x: 300, y: 150, width: 250, height: 100 })], { x: 420, y: 100 }))
    dropAt(sim, 50, 700)
    sim.command({ type: 'comeHere' })
    sim.step(1 / 60)
    sim.setEnvironment(env())
    expect(sim.state.action).toBe('fall')
    settle(sim)
    expect(sim.state.support).toBe(FLOOR)
  })

  it('is pulled back inside an environment that shrinks', () => {
    const sim = makeSim(env())
    dropAt(sim, 950, 700)
    sim.setEnvironment({ size: { width: 500, height: 400 }, workArea: { x: 0, y: 0, width: 500, height: 360 }, windows: [], cursor: { x: 0, y: 0 } })
    expect(sim.state.x).toBe(480)
    expect(sim.state.y).toBe(360)
    expect(sim.state.support).toBe(FLOOR)
  })
})
