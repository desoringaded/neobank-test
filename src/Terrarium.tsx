import { useEffect, useRef, useState, type ComponentPropsWithoutRef, type CSSProperties } from 'react'
import * as T from 'three'
import type { AccountId, Operation } from './bank'
import { makeModel, palettes, randomGenerator } from './model'

export type SceneEvent = { type: Operation; sequence: number; before: number; after: number }
type TerrariumProps = ComponentPropsWithoutRef<'div'> & {
  account: AccountId; count: number; focus?: boolean; event?: SceneEvent | null;
  stage?: boolean; rotation?: number; showGlass?: boolean;
  notifyWebGL?: (available: boolean) => void
}

function makeLighting(renderer: T.WebGLRenderer, scene: T.Scene) {
  const studio = new T.Scene()
  studio.background = new T.Color('#08090c')
  const softbox = (position: number[], size: number[], color: string, intensity: number) => {
    const light = new T.Mesh(new T.PlaneGeometry(...(size as [number, number])), new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(intensity), side: T.DoubleSide }))
    light.position.set(...(position as [number, number, number]))
    light.lookAt(0, 0, 0)
    studio.add(light)
  }
  softbox([-5, 4, 3], [2.9, 8.5], '#c7d5ff', 1.35)
  softbox([4, 3.9, -2], [1.1, 7.5], '#e3edff', 3.4)
  softbox([2.8, 6, 1], [3.2, 1.6], '#f0f4ff', 3.6)
  softbox([1, 1, 6], [4, 5], '#dbe4ee', .32)
  softbox([-3, 3, -5], [.9, 6], '#c9d9e6', 3.4)
  softbox([3, 1, 3], [.26, 5], '#f7fbff', 4.3)
  const generator = new T.PMREMGenerator(renderer)
  const target = generator.fromScene(studio, .013, .05, 30, { size: 128 })
  generator.dispose()
  studio.traverse(object => {
    if (object instanceof T.Mesh) {
      object.geometry.dispose()
      object.material.dispose()
    }
  })
  scene.environment = target.texture
  scene.environmentIntensity = .88
  scene.add(new T.HemisphereLight('#e8f2fc', '#242127', .45))
  const key = new T.DirectionalLight('#e6ecff', 2.7)
  key.position.set(4.2, 6.1, 3.9)
  key.target.position.set(0, 2.05, 0)
  scene.add(key, key.target)
  const rim = new T.DirectionalLight('#d9dcff', .77)
  rim.position.set(-2.5, 4, -2)
  scene.add(rim)
  const fill = new T.DirectionalLight('#e3e9fe', .53)
  fill.position.set(1, 3, 5)
  scene.add(fill)
  return target
}

function makeDust(scene: T.Scene) {
  const rand = randomGenerator(203)
  const coords: number[] = []
  for (let i = 0; i < 46; i++) coords.push((rand() - .5) * 5.6, rand() * 5.1 - .2, (rand() - .5) * 3)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 }, pixelRatio: { value: 1 }, burst: { value: 0 } },
    vertexShader: `
      uniform float time, pixelRatio, burst;
      varying float lum;
      void main() {
        vec3 p = position;
        p.x += .15 * sin(time * .39 + position.y * 2.0);
        p.y += .15 * sin(time * .45 + position.x * 2.1);
        vec4 view = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * view;
        gl_PointSize = (0.9 + max(0., sin(p.y * 5. + p.x)) * 1.45 + burst * .6) * pixelRatio;
        lum = .14 + .44 * pow(max(0., sin(position.y * 5. + position.x * 3. + time * .38)), 2.) + burst * .14;
      }`,
    fragmentShader: `
      varying float lum;
      void main() {
        float fade = 1.0 - smoothstep(0.02, 0.49, distance(gl_PointCoord, vec2(.5)));
        gl_FragColor = vec4(.81, .85, .90, fade * lum * .58);
      }`,
  })
  const points = new T.Points(geometry, material)
  scene.add(points)
  return points
}

export function Terrarium({ account, count, focus = false, event, stage = false, rotation = 0, showGlass = true, notifyWebGL, className, ...props }: TerrariumProps) {
  const host = useRef<HTMLDivElement>(null)
  const state = useRef({ account, count, focus, event, stage, rotation, showGlass })
  state.current = { account, count, focus, event, stage, rotation, showGlass }
  const [rendererStatus, setRendererStatus] = useState<'loading' | 'ready' | 'fallback'>('loading')
  const [posterCount, setPosterCount] = useState(count)

  useEffect(() => {
    if (rendererStatus !== 'fallback' || event?.type !== 'deposit' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPosterCount(count)
      return
    }
    setPosterCount(event.before)
    const timer = window.setTimeout(() => setPosterCount(count), 610)
    return () => window.clearTimeout(timer)
  }, [count, event, rendererStatus])

  useEffect(() => {
    if (rendererStatus !== 'loading') notifyWebGL?.(rendererStatus === 'ready')
  }, [rendererStatus, notifyWebGL])

  useEffect(() => {
    const element = host.current!
    let renderer: T.WebGLRenderer
    try {
      const canvas = document.createElement('canvas')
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
    renderer.setClearColor(0x000000, 0)
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = .91
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7))
    renderer.domElement.setAttribute('aria-hidden', 'true')
    element.appendChild(renderer.domElement)
    const scene = new T.Scene()
    const camera = new T.PerspectiveCamera(34, 1, .1, 45)
    const lightTarget = makeLighting(renderer, scene)
    const dust = makeDust(scene)
    dust.material.uniforms.pixelRatio.value = renderer.getPixelRatio()
    const model = makeModel()
    scene.add(model.root)

    let width = 0, height = 0
    const resize = () => {
      width = element.clientWidth
      height = element.clientHeight
      if (!width || !height) return
      camera.aspect = width / height
      renderer.setSize(width, height, false)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    resize()
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const pointer = new T.Vector2()
    const move = (e: PointerEvent) => {
      const bounds = element.getBoundingClientRect()
      pointer.set(T.MathUtils.clamp((e.clientX - bounds.left) / bounds.width * 2 - 1, -1, 1), T.MathUtils.clamp((e.clientY - bounds.top) / bounds.height * 2 - 1, -1, 1))
    }
    const leave = () => pointer.set(0, 0)
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerleave', leave)
    const loseContext = (e: Event) => {
      e.preventDefault()
      setRendererStatus('fallback')
    }
    const restoreContext = () => setRendererStatus('ready')
    renderer.domElement.addEventListener('webglcontextlost', loseContext)
    renderer.domElement.addEventListener('webglcontextrestored', restoreContext)
    const started = performance.now()
    let previous = started - 40, frame = 0, elapsed = 0
    let accountId = state.current.account, effect = state.current.event ?? null
    let cameraBlend = state.current.focus ? .48 : 0, switchStarted = -5, effectStarted = -5
    let displayedCount = state.current.count
    let fallenPetal = model.petals[1]
    const petalOrigin = fallenPetal.position.clone()
    let falling = false
    let seedBlend = state.current.count > 0 ? 1 : 0
    const lookTarget = new T.Vector3()

    model.recolor(palettes[accountId])
    model.shoots.forEach((shoot, i) => shoot.scale.setScalar(i < displayedCount ? 1 : .001))

    function render(now: number) {
      frame = requestAnimationFrame(render)
      if (!width || !height || now - previous < 29 || document.hidden || renderer.getContext().isContextLost()) return
      const delta = Math.min((now - previous) / 1000, .06)
      previous = now
      elapsed = (now - started) / 1000
      const current = state.current
      const still = reducedMotion.matches
      if (current.account !== accountId) {
        accountId = current.account
        switchStarted = elapsed
        model.recolor(palettes[accountId])
      }
      if ((current.event?.sequence ?? 0) !== (effect?.sequence ?? 0)) {
        effect = current.event ?? null
        if (effect) {
          effectStarted = elapsed
          falling = effect.type === 'transfer' && !still
        } else {
          effectStarted = -5
          falling = false
        }
      }

      const progress = Math.max(0, elapsed - effectStarted)
      const activeEffect = progress < 2.65 ? effect : null
      const growth = Boolean(activeEffect)
      const blendTarget = current.focus ? .37 : activeEffect?.type === 'deposit' ? .88 * (1 - T.MathUtils.smoothstep(progress, 1.46, 2.7)) : growth ? .24 * (1 - T.MathUtils.smoothstep(progress, 1.2, 2.55)) : 0
      cameraBlend = still ? 0 : T.MathUtils.damp(cameraBlend, blendTarget, 4.4, delta)
      const zoom = current.stage ? 0 : cameraBlend
      const distance = (current.stage ? 8.12 : 8.04) * Math.max(1, .72 / camera.aspect)
      const balanceCurve = activeEffect?.type === 'deposit' && progress < .40 && !still ? activeEffect.before : current.count
      displayedCount = balanceCurve
      const switchProgress = T.MathUtils.clamp((elapsed - switchStarted) / .85, 0, 1)
      const turn = still ? 0 : Math.sin(switchProgress * Math.PI) * .36
      const idle = still ? 0 : Math.sin(elapsed * .52) * .025
      camera.position.set(T.MathUtils.damp(camera.position.x, .19 + (!still ? pointer.x * .25 : 0), 4, delta), 2.63 - zoom * .50, distance - zoom * 2.55)
      lookTarget.set(0, 2.10 - zoom * .76, 0)
      camera.lookAt(lookTarget)
      model.root.rotation.y = T.MathUtils.damp(model.root.rotation.y, current.rotation * Math.PI / 180 + turn + idle, 5.3, delta)
      model.glass.visible = current.showGlass
      dust.material.uniforms.time.value = still ? 1 : elapsed
      dust.material.uniforms.burst.value = activeEffect?.type === 'deposit' ? Math.sin(Math.PI * Math.min(progress / 2.65, 1)) : 0

      const isFlowerVisible = displayedCount > 0 || (activeEffect?.type === 'transfer' && progress < 1.78 && !still)
      seedBlend = still ? Number(isFlowerVisible) : T.MathUtils.damp(seedBlend, Number(isFlowerVisible), 6.1, delta)
      model.botanical.visible = seedBlend > .017
      model.botanical.scale.setScalar(Math.max(.001, seedBlend))
      model.seed.visible = seedBlend < .98
      for (let i = 0; i < model.shoots.length; i++) {
        const shoot = model.shoots[i]
        const visibleCount = activeEffect?.type === 'deposit' && i >= activeEffect.before && progress < .44 + (i - activeEffect.before) * .12 && !still ? activeEffect.before : displayedCount
        const size = i < visibleCount ? 1 : .001
        const scale = still ? size : T.MathUtils.damp(shoot.scale.x, size, growth ? 5.1 : 9, delta)
        shoot.visible = scale > .017
        shoot.scale.setScalar(scale)
      }

      if (falling && progress < 2.1) {
        const t = T.MathUtils.clamp((progress - .13) / 1.88, 0, 1)
        fallenPetal.position.copy(petalOrigin).add(new T.Vector3(.57 * t + Math.sin(t * 9) * .2 * t, -2.42 * t, .33 * Math.sin(t * 2.6)))
        fallenPetal.rotation.set(t * 4.8, t * 2.9, t * -4.3)
        fallenPetal.scale.setScalar(1 - .95 * T.MathUtils.smoothstep(t, .79, 1))
      } else {
        falling = false
        fallenPetal.position.copy(petalOrigin)
        fallenPetal.rotation.set(0, 0, 0)
        const scale = Math.min(1, .001 + Math.max(0, displayedCount) * .33)
        fallenPetal.scale.setScalar(still ? scale : T.MathUtils.damp(fallenPetal.scale.x, scale, 5, delta))
      }
      model.petals[4].visible = displayedCount > 1
      model.petals[9].visible = displayedCount > 2
      renderer.render(scene, camera)
    }

    frame = requestAnimationFrame(render)
    setRendererStatus('ready')
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerleave', leave)
      renderer.domElement.removeEventListener('webglcontextlost', loseContext)
      renderer.domElement.removeEventListener('webglcontextrestored', restoreContext)
      const geometries = new Set<T.BufferGeometry>()
      const materials = new Set<T.Material>()
      scene.traverse(object => {
        if (object instanceof T.Mesh || object instanceof T.Points) {
          geometries.add(object.geometry)
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material)
        }
      })
      for (const geometry of geometries) geometry.dispose()
      for (const material of materials) {
        if (material instanceof T.MeshPhysicalMaterial) material.normalMap?.dispose()
        material.dispose()
      }
      lightTarget.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  const posterUrl = new URL(`${import.meta.env.BASE_URL}garden-${account}.webp`, document.baseURI).href

  return (
    <div {...props} className={['terrarium', className].filter(Boolean).join(' ')} data-renderer={rendererStatus} data-shoots={count} data-effect={event?.type || 'idle'}>
      <div ref={host} className="terrarium-canvas" />
      {rendererStatus !== 'ready' && <div
        key={account + (event?.sequence ?? 'idle')}
        className={['terrarium-poster', focus && 'poster-focus', event?.type === 'deposit' && 'poster-grow'].filter(Boolean).join(' ')}
        aria-hidden="true"
        style={{ '--poster-url': `url("${posterUrl}")`, '--poster-frame': `${(rendererStatus === 'fallback' ? posterCount : count) / 7 * 100}%` } as CSSProperties}
      />}
      {rendererStatus === 'fallback' && event?.type === 'transfer' && <i className="poster-petal" key={event.sequence} aria-hidden="true" />}
    </div>
  )
}
