import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { type VRM, type VRMHumanBoneName, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm'
import type { MateInfo, Point, Size } from '@shared/types'
import type { CharacterRenderer, CharacterView, MateAction, MateSimState } from '../../types'
import {
  type CanvasLayout,
  STAND_HEIGHT_PX,
  hitCapsules,
  layoutCanvas,
  metresPerPx,
  pixelRatio
} from './layout'
import {
  BONES,
  type PoseInput,
  SLOT_CLOSED,
  SLOT_FEET,
  SLOT_HANG,
  SLOT_HAPPY,
  SLOT_LOOK,
  SLOT_MOUTH,
  SLOT_SEAT,
  SLOT_SURPRISED,
  SLOT_YAW,
  blendDuration,
  blendPoses,
  createPose,
  damp,
  smoothstep,
  springStep,
  walkPhaseRate,
  writePose
} from './pose'

const BODY_SIZE: Size = { width: 64, height: STAND_HEIGHT_PX }
/** While asleep and fully settled, draw at this interval (s) instead of every frame. */
const SLEEP_FRAME_INTERVAL = 0.1
const CAPSULES = 14
const NECK = BONES.indexOf('neck') * 3
const HEAD = BONES.indexOf('head') * 3

interface Model {
  vrm: VRM
  /** Normalized bone per BONES entry; optional bones may be missing. */
  bones: (THREE.Object3D | null)[]
  /** VRM 0.x normalized bones are mirrored about Y relative to VRM 1.0 after rotateVRM0. */
  mirror: number
  height: number
  minY: number
  /** Ankle height above the sole at rest. */
  sole: number
  /** Head bone to the top of the head at rest. */
  headTop: number
  /** Rest height of the head bone; a dragged body swings around it. */
  pivot: number
  torsoRadius: number
  head: THREE.Object3D
  leftFoot: THREE.Object3D
  rightFoot: THREE.Object3D
  leftUpperLeg: THREE.Object3D
  rightUpperLeg: THREE.Object3D
  /** Capsule end points: [from, to, radius in standing heights]. */
  limbs: [THREE.Object3D, THREE.Object3D, number][]
}

function boneNode(vrm: VRM, name: VRMHumanBoneName): THREE.Object3D {
  const node = vrm.humanoid.getNormalizedBoneNode(name)
  if (!node) throw new Error(`VRM model has no ${name} bone`)
  return node
}

function prepareModel(vrm: VRM): Model {
  const v = new THREE.Vector3()
  vrm.scene.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(vrm.scene)
  const y = (node: THREE.Object3D): number => node.getWorldPosition(v).y
  const head = boneNode(vrm, 'head')
  const leftFoot = boneNode(vrm, 'leftFoot')
  const rightFoot = boneNode(vrm, 'rightFoot')
  const height = box.max.y - box.min.y
  const shoulders = boneNode(vrm, 'leftUpperArm').getWorldPosition(new THREE.Vector3())
  const limb = (from: VRMHumanBoneName, to: VRMHumanBoneName, r: number): [THREE.Object3D, THREE.Object3D, number] => [
    boneNode(vrm, from),
    boneNode(vrm, to),
    r
  ]
  return {
    vrm,
    bones: BONES.map((name) => vrm.humanoid.getNormalizedBoneNode(name)),
    mirror: vrm.meta.metaVersion === '0' ? -1 : 1,
    height,
    minY: box.min.y,
    sole: (y(leftFoot) + y(rightFoot)) / 2 - box.min.y,
    headTop: box.max.y - y(head),
    pivot: y(head),
    torsoRadius: (0.42 * shoulders.distanceTo(boneNode(vrm, 'rightUpperArm').getWorldPosition(v))) / height,
    head,
    leftFoot,
    rightFoot,
    leftUpperLeg: boneNode(vrm, 'leftUpperLeg'),
    rightUpperLeg: boneNode(vrm, 'rightUpperLeg'),
    limbs: [
      // Torso radius comes from the shoulder width instead.
      [boneNode(vrm, 'hips'), vrm.humanoid.getNormalizedBoneNode('neck') ?? head, 0],
      limb('leftUpperArm', 'leftLowerArm', 0.032),
      limb('rightUpperArm', 'rightLowerArm', 0.032),
      limb('leftLowerArm', 'leftHand', 0.03),
      limb('rightLowerArm', 'rightHand', 0.03),
      limb('leftHand', 'leftHand', 0.04),
      limb('rightHand', 'rightHand', 0.04),
      limb('leftUpperLeg', 'leftLowerLeg', 0.055),
      limb('rightUpperLeg', 'rightLowerLeg', 0.055),
      limb('leftLowerLeg', 'leftFoot', 0.045),
      limb('rightLowerLeg', 'rightFoot', 0.045),
      [leftFoot, vrm.humanoid.getNormalizedBoneNode('leftToes') ?? leftFoot, 0.04],
      [rightFoot, vrm.humanoid.getNormalizedBoneNode('rightToes') ?? rightFoot, 0.04]
    ]
  }
}

export function createVrmRenderer(): CharacterRenderer {
  const canvas = document.createElement('canvas')
  canvas.style.cssText =
    'position:absolute;left:0;top:0;pointer-events:none;transform-origin:0 0;visibility:hidden'
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    powerPreference: 'low-power'
  })
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.setPixelRatio(1)

  const scene = new THREE.Scene()
  const key = new THREE.DirectionalLight(0xffffff, Math.PI * 0.9)
  key.position.set(0.5, 1, 1.6)
  scene.add(key, key.target, new THREE.AmbientLight(0xffffff, 0.9))
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 40)
  camera.position.z = 20
  const root = new THREE.Group()
  const swingGroup = new THREE.Group()
  const yawGroup = new THREE.Group()
  root.add(swingGroup)
  swingGroup.add(yawGroup)
  const lookTarget = new THREE.Object3D()
  scene.add(root, lookTarget)

  const layout: CanvasLayout = { left: 0, top: 0, width: 0, height: 0, pixelWidth: 0, pixelHeight: 0 }
  const capsules = new Float32Array(CAPSULES * 5)
  const from = createPose()
  const target = createPose()
  const pose = createPose()
  const swing = new Float32Array(2)
  const euler = new THREE.Euler()
  const v = new THREE.Vector3()
  const up = new THREE.Vector3()
  const bubble = { x: 0, y: 0 }

  let model: Model | null = null
  let loadToken = 0
  let disposed = false
  let posed = false
  let action: MateAction = 'idle'
  let blendTime = 0
  let blendLength = 1
  let time = 0
  let walkPhase = 0
  let lookYaw = 0
  let lookPitch = 0
  let blinkIn = 2
  let blinkTime = -1
  let pendingDt = 0
  // Last drawn placement; a change forces a draw even while asleep.
  let drawnX = NaN
  let drawnY = NaN
  let drawnScale = NaN
  let drawnDpr = NaN
  let metres = 0
  let capsuleCount = 0
  // Teleports and rescales would fling hair and clothes across the screen; those frames reset the springs.
  let settle = false

  function discardModel(): void {
    if (!model) return
    yawGroup.remove(model.vrm.scene)
    VRMUtils.deepDispose(model.vrm.scene)
    model = null
    capsuleCount = 0
    canvas.style.visibility = 'hidden'
  }

  function applyBones(m: Model): void {
    for (let i = 0; i < BONES.length; i++) {
      const node = m.bones[i]
      if (!node) continue
      const o = i * 3
      euler.set(pose[o] * m.mirror, pose[o + 1], pose[o + 2] * m.mirror)
      node.quaternion.setFromEuler(euler)
    }
  }

  /** Vertical offset of the model so its feet, seat or rest sole (when hanging) land on the anchor. */
  function anchorOffset(m: Model, anchorY: number): number {
    const feet =
      Math.min(m.leftFoot.getWorldPosition(v).y, m.rightFoot.getWorldPosition(v).y) - m.sole - anchorY
    const seat =
      (m.leftUpperLeg.getWorldPosition(v).y + m.rightUpperLeg.getWorldPosition(v).y) / 2 -
      0.04 * m.height -
      anchorY
    return -(pose[SLOT_FEET] * feet + pose[SLOT_SEAT] * seat + pose[SLOT_HANG] * m.minY)
  }

  function updateCapsules(m: Model): void {
    const px = 1 / metres
    up.setFromMatrixColumn(m.head.matrixWorld, 1)
    v.setFromMatrixPosition(m.head.matrixWorld)
    const headR = 0.58 * m.headTop * px
    const hx = v.x * px + up.x * m.headTop * 0.5 * px
    const hy = -(v.y * px + up.y * m.headTop * 0.5 * px)
    capsules[0] = capsules[2] = hx
    capsules[1] = capsules[3] = hy
    capsules[4] = headR
    bubble.x = hx + up.x * headR
    bubble.y = hy - up.y * headR - 4
    for (let i = 0; i < m.limbs.length; i++) {
      const [a, b, r] = m.limbs[i]
      const o = (i + 1) * 5
      v.setFromMatrixPosition(a.matrixWorld)
      capsules[o] = v.x * px
      capsules[o + 1] = -v.y * px
      v.setFromMatrixPosition(b.matrixWorld)
      capsules[o + 2] = v.x * px
      capsules[o + 3] = -v.y * px
      capsules[o + 4] = (i === 0 ? m.torsoRadius : r) * m.height * px
    }
    capsuleCount = m.limbs.length + 1
  }

  function updateLook(m: Model, state: Readonly<MateSimState>, dt: number): void {
    const point = state.lookAt
    v.setFromMatrixPosition(m.head.matrixWorld)
    const depth = m.height
    if (point) lookTarget.position.set(point.x * metres, -point.y * metres, depth)
    else lookTarget.position.set(v.x, v.y, depth)
    const dx = lookTarget.position.x - v.x
    const dy = lookTarget.position.y - v.y
    const yawTo = Math.max(-0.6, Math.min(0.6, Math.atan2(dx, depth) - yawGroup.rotation.y))
    const pitchTo = Math.max(-0.35, Math.min(0.35, -Math.atan2(dy, Math.hypot(dx, depth))))
    lookYaw = damp(lookYaw, yawTo * pose[SLOT_LOOK], 6, dt)
    lookPitch = damp(lookPitch, pitchTo * pose[SLOT_LOOK], 6, dt)
    pose[NECK + 1] += 0.4 * lookYaw
    pose[HEAD + 1] += 0.6 * lookYaw
    pose[NECK] += 0.4 * lookPitch
    pose[HEAD] += 0.6 * lookPitch
  }

  function blinkWeight(dt: number): number {
    if (blinkTime >= 0) {
      blinkTime += dt
      if (blinkTime < 0.16) return 1 - Math.abs(blinkTime / 0.08 - 1)
      blinkTime = -1
      blinkIn = 1.5 + Math.random() * 4.5
    } else if ((blinkIn -= dt) <= 0) blinkTime = 0
    return 0
  }

  function applyExpressions(m: Model, dt: number): void {
    const em = m.vrm.expressionManager
    if (!em) return
    const happy = pose[SLOT_HAPPY]
    em.setValue('happy', happy)
    em.setValue('blink', Math.max(pose[SLOT_CLOSED], blinkWeight(dt) * (1 - happy)))
    em.setValue('surprised', pose[SLOT_SURPRISED])
    em.setValue('oh', pose[SLOT_MOUTH])
  }

  const poseInput: PoseInput = {
    action: 'idle',
    time: 0,
    actionTime: 0,
    vx: 0,
    vy: 0,
    facing: 1,
    walkPhase: 0,
    swing: 0
  }

  return {
    element: canvas,
    bodySize: BODY_SIZE,

    async load(mate: MateInfo): Promise<void> {
      if (disposed) throw new Error('VRM renderer was disposed')
      const url = mate.entryUrl
      if (!url) throw new Error(`Mate "${mate.manifest.name}" has no VRM model file`)
      const token = ++loadToken
      const loader = new GLTFLoader()
      loader.register((parser) => new VRMLoaderPlugin(parser))
      let gltf: Awaited<ReturnType<GLTFLoader['loadAsync']>>
      try {
        gltf = await loader.loadAsync(url)
      } catch (err) {
        throw new Error(`Could not load VRM model ${url}: ${err instanceof Error ? err.message : String(err)}`)
      }
      const vrm = gltf.userData.vrm as VRM | undefined
      if (!vrm || disposed || token !== loadToken) {
        VRMUtils.deepDispose(gltf.scene)
        if (!vrm) throw new Error(`${url} is not a VRM model (it has no VRM extension)`)
        return
      }
      VRMUtils.removeUnnecessaryVertices(gltf.scene)
      VRMUtils.combineSkeletons(gltf.scene)
      VRMUtils.combineMorphs(vrm)
      VRMUtils.rotateVRM0(vrm)
      vrm.scene.traverse((o) => {
        o.frustumCulled = false
      })
      const next = prepareModel(vrm)
      discardModel()
      model = next
      yawGroup.add(vrm.scene)
      if (vrm.lookAt) vrm.lookAt.target = lookTarget
      posed = false
      drawnScale = NaN
    },

    update(state, dt, view) {
      const m = model
      if (!m) return
      time += dt
      const scale = view.scale
      const dpr = pixelRatio(window.devicePixelRatio)
      const moved = state.x !== drawnX || state.y !== drawnY || scale !== drawnScale || dpr !== drawnDpr

      if (state.action !== action || !posed) {
        action = state.action
        from.set(pose)
        blendTime = 0
        blendLength = posed ? blendDuration(action) : 0
      }
      blendTime += dt
      if (action === 'walk') walkPhase += walkPhaseRate(state.vx, STAND_HEIGHT_PX * scale) * dt
      const blended = blendTime >= blendLength
      pendingDt += dt
      if (posed && !moved && blended && action === 'sleep' && pendingDt < SLEEP_FRAME_INTERVAL) return
      const step = pendingDt
      pendingDt = 0

      springStep(swing, action === 'dragged' ? Math.max(-0.6, Math.min(0.6, -state.vx * 0.001)) : 0, 60, 5, step)
      poseInput.action = action
      poseInput.time = time
      poseInput.actionTime = state.actionTime
      poseInput.vx = state.vx
      poseInput.vy = state.vy
      poseInput.facing = state.facing
      poseInput.walkPhase = walkPhase
      poseInput.swing = swing[0]
      writePose(target, poseInput)
      blendPoses(pose, from, target, blendLength > 0 ? smoothstep(blendTime / blendLength) : 1)
      pose[SLOT_YAW] = posed ? damp(pose[SLOT_YAW], target[SLOT_YAW], 7, step) : target[SLOT_YAW]

      if (moved) {
        const jump = Math.hypot(state.x - drawnX, state.y - drawnY) > STAND_HEIGHT_PX * scale
        metres = metresPerPx(m.height, scale)
        layoutCanvas(state.x, state.y, scale, dpr, layout)
        if (canvas.width !== layout.pixelWidth || canvas.height !== layout.pixelHeight) {
          renderer.setSize(layout.pixelWidth, layout.pixelHeight, false)
          canvas.style.width = `${layout.width}px`
          canvas.style.height = `${layout.height}px`
        }
        canvas.style.transform = `translate(${layout.left}px,${layout.top}px)`
        camera.left = layout.left * metres
        camera.right = (layout.left + layout.width) * metres
        camera.top = -layout.top * metres
        camera.bottom = -(layout.top + layout.height) * metres
        camera.updateProjectionMatrix()
        settle = !posed || jump || scale !== drawnScale
        drawnX = state.x
        drawnY = state.y
        drawnScale = scale
        drawnDpr = dpr
      }

      updateLook(m, state, step)
      applyBones(m)
      applyExpressions(m, step)
      yawGroup.rotation.y = pose[SLOT_YAW]
      swingGroup.rotation.z = swing[0]
      swingGroup.position.y = m.pivot
      yawGroup.position.y = -m.pivot
      root.position.set(state.x * metres, -state.y * metres, 0)
      root.position.y += anchorOffset(m, root.position.y)
      if (settle && m.vrm.springBoneManager) {
        m.vrm.humanoid.update()
        root.updateMatrixWorld(true)
        m.vrm.springBoneManager.reset()
        settle = false
      }
      m.vrm.update(step)
      renderer.render(scene, camera)
      updateCapsules(m)
      if (!posed) {
        posed = true
        canvas.style.visibility = 'visible'
      }
    },

    hitTest(point: Point): boolean {
      return hitCapsules(capsules, capsuleCount, point.x, point.y)
    },

    getBubbleAnchor(): Point {
      return { x: bubble.x, y: bubble.y }
    },

    dispose(): void {
      if (disposed) return
      disposed = true
      discardModel()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    }
  }
}
