import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import * as T from 'three'
import { accounts, type AccountId, type Operation } from './bank'
import { flowerPreviewUrl, loadFlower } from './model'

export type SceneEvent = { type: Operation; sequence: number; before: number; after: number }
type FlowerProps = {
  account: AccountId
  level: number
  label: string
  focus?: boolean
  event?: SceneEvent | null
  studio?: boolean
  interactive?: boolean
}

function makeLighting(scene: T.Scene) {
  scene.add(new T.HemisphereLight('#eee2ff', '#321d4f', 1.06))
  const key = new T.DirectionalLight('#f6e1ff', 2.68)
  key.position.set(-3, 5, 4)
  scene.add(key)
  const fill = new T.DirectionalLight('#b7c7ff', .70)
  fill.position.set(3, 1, 4)
  scene.add(fill)
  const rim = new T.DirectionalLight('#b3a9ff', 1.58)
  rim.position.set(2.5, 4, -4)
  scene.add(rim)
  return { key, rim }
}

function styleFlower(scene: T.Object3D, anisotropy: number) {
  const materials = new Set<T.MeshStandardMaterial>()
  scene.traverse(node => {
    if (!(node instanceof T.Mesh) || !(node.material instanceof T.MeshStandardMaterial)) return
    materials.add(node.material)
  })
  for (const material of materials) {
    for (const texture of [material.map, material.normalMap]) {
      if (texture) texture.anisotropy = anisotropy
    }
    const isStem = material.name.toLowerCase().includes('stem')
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float grazing = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.25);
        vec3 reflection = mix(vec3(0.22, 0.28, 0.67), vec3(0.54, 0.23, 0.72), clamp(normal.x * 0.7 + 0.5, 0.0, 1.0));
        ${isStem
          ? 'outgoingLight = outgoingLight * 0.22 + vec3(0.105, 0.056, 0.28) * (0.62 + grazing * 1.8);'
          : 'outgoingLight = outgoingLight * vec3(1.36, 0.65, 1.30) + reflection * grazing * 0.74;'}
        #include <opaque_fragment>
      `)
    }
    material.customProgramCacheKey = () => isStem ? 'garden-stem' : 'garden-petals'
  }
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
  return studio ? level / 7 : .60 + .40 * level / 7
}

export function FlowerScene({ account, level, label, focus = false, event, studio = false, interactive = false }: FlowerProps) {
  const host = useRef<HTMLDivElement>(null)
  const state = useRef({ account, level, focus, event, studio, interactive })
  state.current = { account, level, focus, event, studio, interactive }
  const rotation = useRef(0)
  const drag = useRef<{ id: number; x: number; angle: number } | null>(null)
  const visual = useRef<HTMLDivElement>(null)
  const posterMotion = useRef<Animation | undefined>(undefined)
  const previousPosterAccount = useRef(account)
  const [dragging, setDragging] = useState(false)
  const [rendererStatus, setRendererStatus] = useState<'loading' | 'ready' | 'fallback'>('loading')
  const canRotate = interactive && rendererStatus === 'ready'

  useEffect(() => { rotation.current = 0 }, [account])
  useEffect(() => () => posterMotion.current?.cancel(), [])

  useEffect(() => {
    const previousAccount = previousPosterAccount.current
    previousPosterAccount.current = account
    if (previousAccount === account || rendererStatus !== 'fallback' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const element = visual.current!
    const from = getComputedStyle(element).transform
    posterMotion.current?.cancel()
    const direction = accounts.findIndex(item => item.id === account) - accounts.findIndex(item => item.id === previousAccount)
    posterMotion.current = element.animate([
      { transform: from },
      { transform: `translateX(${Math.sign(direction) * -1.7}%) rotate(${Math.sign(direction) * -2}deg) scale(.976)`, offset: .42 },
      { transform: 'none' },
    ], { duration: 900, easing: 'cubic-bezier(.36,.05,.26,1)' })
  }, [account, rendererStatus])

  function startDrag(pointer: ReactPointerEvent<HTMLDivElement>) {
    if (!canRotate || !pointer.isPrimary || pointer.button !== 0) return
    pointer.currentTarget.setPointerCapture(pointer.pointerId)
    drag.current = { id: pointer.pointerId, x: pointer.clientX, angle: rotation.current }
    setDragging(true)
  }

  function moveDrag(pointer: ReactPointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (start?.id !== pointer.pointerId) return
    rotation.current = start.angle + (pointer.clientX - start.x) * .52
  }

  function endDrag(pointer: ReactPointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== pointer.pointerId) return
    drag.current = null
    setDragging(false)
  }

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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio * 1.35, 2.6))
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
      const { key, rim } = makeLighting(scene)

      styleFlower(model.scene, Math.min(renderer.capabilities.getMaxAnisotropy(), 8))
      const petalGroups: { weights: number[]; offset: number }[] = []
      model.bloom.traverse(node => {
        if (node instanceof T.Mesh && node.morphTargetInfluences?.length) petalGroups.push({ weights: node.morphTargetInfluences, offset: 0 })
      })

      model.setOpening(1)
      const bounds = new T.Box3().setFromObject(model.scene, true)
      const bloomBounds = new T.Box3().setFromObject(model.bloom, true)
      const height = bounds.max.y - bounds.min.y
      const centerX = bloomBounds.getCenter(new T.Vector3()).x
      const centerY = (bounds.max.y + bounds.min.y) / 2
      const bloomWidth = bloomBounds.max.x - bloomBounds.min.x
      turntable.position.x = centerX
      model.scene.position.x -= centerX
      const lookAt = new T.Vector3()
      const camera = new T.PerspectiveCamera(24, 1, .1, 40)
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
      const petalPosition = model.petal.position.clone()
      const petalRotation = model.petal.quaternion.clone()
      const petalScale = model.petal.scale.clone()
      let frame = 0, previous = 0, width = 0, viewportHeight = 0
      let previousState: typeof state.current | null = null
      let previousRotation = 0
      let displayOpening = openingAt(state.current.level, state.current.studio)
      let displayAngle = 0
      let displaySway = 0
      let displayZoom = 0
      let previousAccount = state.current.account
      let switchStarted = -Infinity
      let switchDirection = 0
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

      const lose = (contextEvent: Event) => { contextEvent.preventDefault(); setRendererStatus('fallback') }
      const restore = () => { previousState = null; setRendererStatus('ready') }
      canvas.addEventListener('webglcontextlost', lose)
      canvas.addEventListener('webglcontextrestored', restore)

      function render(now: number) {
        frame = requestAnimationFrame(render)
        if (!width || !viewportHeight || document.hidden || renderer.getContext().isContextLost()) return
        const current = state.current
        const still = reducedMotion.matches
        const targetRotation = current.interactive ? rotation.current : 0
        if (still && previousState === current && previousRotation === targetRotation) return
        const transitioning = previousState !== current || previousRotation !== targetRotation || drag.current
          || now - switchStarted < 1250 || now - effectStart < 2800
          || Math.abs(T.MathUtils.degToRad(targetRotation) - displayAngle) > .005 || Math.abs(displayZoom - (current.focus ? .07 : 0)) > .001
        if (!transitioning && !still && now - previous < 28) return
        const delta = Math.min((now - previous) / 1000, .08)
        const firstFrame = previousState === null
        previousState = current
        previousRotation = targetRotation
        previous = now
        if (previousAccount !== current.account) {
          switchDirection = Math.sign(accounts.findIndex(item => item.id === current.account) - accounts.findIndex(item => item.id === previousAccount))
          previousAccount = current.account
          switchStarted = now
          displayAngle = T.MathUtils.euclideanModulo(displayAngle + Math.PI, Math.PI * 2) - Math.PI
        }
        if (current.event !== activeEvent) {
          activeEvent = current.event
          effectStart = now
          if (activeEvent?.type === 'deposit' && !still) displayOpening = openingAt(activeEvent.before, false)
        }

        const progress = Math.max(0, (now - effectStart) / 1000)
        const accountProgress = Math.min((now - switchStarted) / 1060, 1)
        const accountWave = still ? 0 : Math.sin(Math.PI * accountProgress) ** 2
        const targetOpening = openingAt(current.level, current.studio) - .085 * accountWave
        const opening = activeEvent?.type === 'deposit' && progress < .20 && !still ? displayOpening : targetOpening
        displayOpening = still || firstFrame ? targetOpening : T.MathUtils.damp(displayOpening, opening, 5.3, delta)
        for (const group of petalGroups) group.weights[0] -= group.offset
        model.setOpening(displayOpening)
        const breeze = Math.sin(now / 2100) * .011
        petalGroups.forEach((group, index) => {
          group.offset = still ? 0 : breeze + Math.sin(now / (1170 + index * 125) - index * .9) * .018
          group.weights[0] += group.offset
        })

        const growthZoom = activeEvent?.type === 'deposit' && progress < 2.6 ? Math.sin(Math.PI * progress / 2.6) ** 2 * .095 : 0
        const targetZoom = current.studio || still ? 0 : (current.focus ? .07 : growthZoom) - .024 * accountWave
        displayZoom = still || firstFrame ? targetZoom : T.MathUtils.damp(displayZoom, targetZoom, 6.2, delta)
        const zoom = displayZoom
        const viewHeight = current.studio
          ? Math.max(height * 1.07, bloomWidth / camera.aspect * 1.12)
          : Math.max(height * .89, bloomWidth / camera.aspect * 1.02)
        const distance = viewHeight / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)))
        const targetY = centerY + (current.studio ? 0 : Math.max(0, (height - viewHeight) / 2) + .12)
        camera.position.set(centerX + distance * .10, targetY + distance * .135 + zoom * 1.35, distance * (1 - zoom))
        lookAt.set(centerX, targetY + zoom * 1.25, 0)
        camera.lookAt(lookAt)

        const angle = T.MathUtils.degToRad(targetRotation)
        displayAngle = still || firstFrame ? angle : T.MathUtils.damp(displayAngle, angle, drag.current ? 18 : 7, delta)
        const targetSway = switchDirection * .32 * accountWave
        displaySway = still || firstFrame ? targetSway : T.MathUtils.damp(displaySway, targetSway, 11, delta)
        turntable.rotation.y = displayAngle + displaySway

        const sweep = still ? 0 : Math.sin(now / 2700)
        key.position.set(-3 + sweep * 1.45, 5 + sweep * .35, 4)
        key.intensity = 2.68 + sweep * .38
        rim.position.set(2.5 - sweep * .68, 4, -4)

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

  const posterScale = 1 + (openingAt(level, studio) - 1) * .15
  return <div className="flower-scene" data-account={account} data-renderer={rendererStatus} data-bloom-level={level} data-effect={event?.type ?? 'idle'}>
    {accounts.map(({ id }) => <div key={id} className="flower-backdrop" data-palette={id} data-active={id === account} aria-hidden="true"><div className="flower-light" /></div>)}
    <div className="flower-visual" ref={visual}>
      <div ref={host} className="flower-canvas" role={canRotate ? 'group' : 'img'}
        aria-label={canRotate ? label + '. Поворот перетаскиванием или стрелками влево и вправо' : label}
        tabIndex={canRotate ? 0 : undefined} data-dragging={dragging || undefined}
        onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag}
        onPointerCancel={endDrag} onLostPointerCapture={endDrag}
        onKeyDown={key => {
          if (!canRotate || (key.key !== 'ArrowLeft' && key.key !== 'ArrowRight')) return
          key.preventDefault()
          rotation.current += key.key === 'ArrowRight' ? 15 : -15
        }}
      />
      {rendererStatus !== 'ready' && <div className="flower-poster-breeze"><img src={flowerPreviewUrl} alt="" aria-hidden="true" className={['flower-poster', focus && 'poster-focus', event?.type === 'deposit' && 'poster-grow'].filter(Boolean).join(' ')} key={event?.sequence ?? 'idle'} style={{ '--bloom-scale': posterScale } as CSSProperties} /></div>}
      {rendererStatus === 'fallback' && event?.type === 'transfer' && <i className="poster-petal" key={event.sequence} aria-hidden="true" />}
    </div>
  </div>
}
