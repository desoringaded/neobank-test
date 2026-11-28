import { useEffect, useRef, useState, type ComponentPropsWithoutRef, type CSSProperties } from 'react'
import * as T from 'three'
import type { AccountId, Operation } from './bank'
import { flowerPreviewUrl, loadFlower } from './model'

export type SceneEvent = { type: Operation; sequence: number; before: number; after: number }
type FlowerProps = ComponentPropsWithoutRef<'div'> & {
  account: AccountId
  level: number
  focus?: boolean
  event?: SceneEvent | null
  studio?: boolean
  rotation?: number
  notifyWebGL?: (available: boolean) => void
}

function makeLighting(scene: T.Scene) {
  scene.add(new T.HemisphereLight('#edf2ff', '#383451', 1.18))
  const key = new T.DirectionalLight('#fff5eb', 2.65)
  key.position.set(-3, 5, 4)
  scene.add(key)
  const fill = new T.DirectionalLight('#d2dcff', .70)
  fill.position.set(3, 1, 4)
  scene.add(fill)
  const rim = new T.DirectionalLight('#aebfff', 1.42)
  rim.position.set(2.5, 4, -4)
  scene.add(rim)
}

function disposeScene(scene: T.Object3D) {
  const geometry = new Set<T.BufferGeometry>()
  const materials = new Set<T.Material>()
  const textures = new Set<T.Texture>()
  scene.traverse(node => {
    if (!(node instanceof T.Mesh)) return
    geometry.add(node.geometry)
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      materials.add(material)
      if (material instanceof T.MeshStandardMaterial) {
        for (const texture of [material.map, material.normalMap, material.roughnessMap, material.metalnessMap, material.aoMap]) {
          if (texture) textures.add(texture)
        }
      }
    }
  })
  geometry.forEach(item => item.dispose())
  materials.forEach(item => item.dispose())
  textures.forEach(item => item.dispose())
}

function openingAt(level: number, studio: boolean) {
  return studio ? level / 7 : .42 + .58 * level / 7
}

export function FlowerScene({ account, level, focus = false, event, studio = false, rotation = 0, notifyWebGL, className, ...props }: FlowerProps) {
  const host = useRef<HTMLDivElement>(null)
  const state = useRef({ account, level, focus, event, studio, rotation })
  state.current = { account, level, focus, event, studio, rotation }
  const [rendererStatus, setRendererStatus] = useState<'loading' | 'ready' | 'fallback'>('loading')

  useEffect(() => {
    if (rendererStatus !== 'loading') notifyWebGL?.(rendererStatus === 'ready')
  }, [rendererStatus, notifyWebGL])

  useEffect(() => {
    const element = host.current!
    const canvas = document.createElement('canvas')
    let renderer: T.WebGLRenderer
    try {
      const context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'high-performance' })
      if (!context) {
        setRendererStatus('fallback')
        return
      }
      renderer = new T.WebGLRenderer({ canvas, context })
    } catch {
      setRendererStatus('fallback')
      return
    }

    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.04
    renderer.setClearColor(0, 0)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65))
    canvas.setAttribute('aria-hidden', 'true')
    element.appendChild(canvas)

    let stopped = false
    let releaseScene = () => {}

    loadFlower().then(model => {
      if (stopped) {
        disposeScene(model.scene)
        return
      }

      const scene = new T.Scene()
      const turntable = new T.Group()
      scene.add(turntable)
      turntable.add(model.scene)
      makeLighting(scene)

      model.setOpening(1)
      const bounds = new T.Box3().setFromObject(model.scene, true)
      const bloomBounds = new T.Box3().setFromObject(model.bloom, true)
      const height = bounds.max.y - bounds.min.y
      const centerX = bloomBounds.getCenter(new T.Vector3()).x
      const centerY = (bounds.max.y + bounds.min.y) / 2
      const bloomWidth = bloomBounds.max.x - bloomBounds.min.x
      const lookAt = new T.Vector3()
      const camera = new T.PerspectiveCamera(33, 1, .1, 40)
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
      const pointer = new T.Vector2()
      const petalPosition = model.petal.position.clone()
      const petalRotation = model.petal.quaternion.clone()
      const petalScale = model.petal.scale.clone()
      let frame = 0, previous = 0, width = 0, viewportHeight = 0
      let previousState: typeof state.current | null = null
      let displayOpening = openingAt(state.current.level, state.current.studio)
      let activeEvent = state.current.event
      let effectStart = performance.now()

      const resize = () => {
        width = element.clientWidth
        viewportHeight = element.clientHeight
        if (!width || !viewportHeight) return
        camera.aspect = width / viewportHeight
        renderer.setSize(width, viewportHeight, false)
        previousState = null
      }
      const observer = new ResizeObserver(resize)
      observer.observe(element)
      resize()

      const move = (pointerEvent: PointerEvent) => {
        const rect = element.getBoundingClientRect()
        pointer.set((pointerEvent.clientX - rect.left) / rect.width * 2 - 1, (pointerEvent.clientY - rect.top) / rect.height * 2 - 1)
      }
      const leave = () => pointer.set(0, 0)
      const lose = (contextEvent: Event) => { contextEvent.preventDefault(); setRendererStatus('fallback') }
      const restore = () => { previousState = null; setRendererStatus('ready') }
      element.addEventListener('pointermove', move)
      element.addEventListener('pointerleave', leave)
      canvas.addEventListener('webglcontextlost', lose)
      canvas.addEventListener('webglcontextrestored', restore)

      function render(now: number) {
        frame = requestAnimationFrame(render)
        if (!width || !viewportHeight || now - previous < 28 || document.hidden || renderer.getContext().isContextLost()) return
        const current = state.current
        const still = reducedMotion.matches
        if (still && previousState === current) return
        const delta = Math.min((now - previous) / 1000, .06)
        const firstFrame = previousState === null
        previousState = current
        previous = now
        if (current.event !== activeEvent) {
          activeEvent = current.event
          effectStart = now
          if (activeEvent?.type === 'deposit' && !still) displayOpening = openingAt(activeEvent.before, false)
        }

        const progress = Math.max(0, (now - effectStart) / 1000)
        const targetOpening = openingAt(current.level, current.studio)
        const opening = activeEvent?.type === 'deposit' && progress < .20 && !still ? displayOpening : targetOpening
        displayOpening = still || firstFrame ? targetOpening : T.MathUtils.damp(displayOpening, opening, 4.1, delta)
        model.setOpening(displayOpening)

        const zoom = still || current.studio ? 0 : current.focus ? .07 : activeEvent?.type === 'deposit' && progress < 2.6 ? Math.sin(Math.PI * progress / 2.6) * .095 : 0
        const viewHeight = Math.max(height * 1.10, bloomWidth / camera.aspect * 1.14)
        const distance = viewHeight / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)))
        const cameraX = centerX + (still ? 0 : pointer.x * .14)
        camera.position.set(cameraX, centerY + .17 + zoom * 1.35, distance * (1 - zoom))
        lookAt.set(centerX, centerY + zoom * 1.25, 0)
        camera.lookAt(lookAt)

        const angle = T.MathUtils.degToRad(current.rotation) + (still ? 0 : Math.sin(now / 2350) * .028)
        turntable.rotation.y = still || firstFrame ? angle : T.MathUtils.damp(turntable.rotation.y, angle, 6, delta)

        model.petal.position.copy(petalPosition)
        model.petal.quaternion.copy(petalRotation)
        model.petal.scale.copy(petalScale)
        if (activeEvent?.type === 'transfer' && progress < 1.8 && !still) {
          const t = T.MathUtils.smoothstep(progress, .10, 1.75)
          model.petal.position.x += t * .47 + Math.sin(t * 6) * t * .18
          model.petal.position.y -= t * 2.31
          model.petal.position.z += Math.sin(t * 2.6) * .28
          model.petal.rotateZ(t * 4.8)
          model.petal.rotateX(t * 2.4)
          model.petal.scale.multiplyScalar(1 - .99 * T.MathUtils.smoothstep(t, .75, 1))
        }

        renderer.render(scene, camera)
        if (firstFrame) setRendererStatus('ready')
      }

      releaseScene = () => {
        cancelAnimationFrame(frame)
        observer.disconnect()
        element.removeEventListener('pointermove', move)
        element.removeEventListener('pointerleave', leave)
        canvas.removeEventListener('webglcontextlost', lose)
        canvas.removeEventListener('webglcontextrestored', restore)
        model.mixer.stopAllAction()
        model.mixer.uncacheRoot(model.scene)
        disposeScene(model.scene)
      }
      frame = requestAnimationFrame(render)
    }).catch(() => {
      if (!stopped) setRendererStatus('fallback')
    })

    return () => {
      stopped = true
      releaseScene()
      renderer.dispose()
      canvas.remove()
    }
  }, [])

  const posterScale = 1 + openingAt(level, studio) * .065
  return <div {...props} className={['flower-scene', className].filter(Boolean).join(' ')} data-account={account} data-renderer={rendererStatus} data-bloom-level={level} data-effect={event?.type ?? 'idle'}>
    <div ref={host} className="flower-canvas" />
    {rendererStatus !== 'ready' && <img src={flowerPreviewUrl} alt="" aria-hidden="true" className={['flower-poster', focus && 'poster-focus', event?.type === 'deposit' && 'poster-grow'].filter(Boolean).join(' ')} key={event?.sequence ?? 'idle'} style={{ '--bloom-scale': posterScale } as CSSProperties} />}
    {rendererStatus === 'fallback' && event?.type === 'transfer' && <i className="poster-petal" key={event.sequence} aria-hidden="true" />}
  </div>
}
