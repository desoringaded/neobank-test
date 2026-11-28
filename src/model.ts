import * as T from 'three'

type Palette = [leaf: string, light: string, petal: string, petalLight: string, heart: string]
export const palettes: Record<string, Palette> = {
  daily: ['#253d2b', '#7e9956', '#819864', '#e8ecc2', '#dc9b4b'],
  savings: ['#32354b', '#8f86ad', '#59358c', '#c79cf1', '#e2ac93'],
  reserve: ['#4b3822', '#9e8f50', '#b75128', '#fac065', '#e6a94b'],
}

export function randomGenerator(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
}

const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
const softSphere = new T.SphereGeometry(1, 16, 12)
const smallSphere = new T.IcosahedronGeometry(1, 0)

function material(color: string, options: T.MeshPhysicalMaterialParameters = {}) {
  return new T.MeshPhysicalMaterial({ color, roughness: .48, metalness: .06, ...options })
}

function mesh(parent: T.Object3D, geometry: T.BufferGeometry, mat: T.Material) {
  const part = new T.Mesh(geometry, mat)
  parent.add(part)
  return part
}

function lathe(parent: T.Object3D, profile: number[][], mat: T.Material) {
  return mesh(parent, new T.LatheGeometry(profile.map(([r, h]) => new T.Vector2(r, h)), 112), mat)
}

function tube(parent: T.Object3D, points: T.Vector3[], radius: number, mat: T.Material) {
  const curve = new T.CatmullRomCurve3(points)
  return mesh(parent, new T.TubeGeometry(curve, 22, radius, 7, false), mat)
}

function ellipse(parent: T.Object3D, center: T.Vector3, scale: T.Vector3, mat: T.Material) {
  const part = mesh(parent, softSphere, mat)
  part.position.copy(center)
  part.scale.copy(scale)
  return part
}

function blade(parent: T.Object3D, origin: T.Vector3, direction: T.Vector3, normal: T.Vector3, length: number, width: number, isPetal: boolean, tint: T.Color, tip: T.Color, mat: T.Material) {
  direction.normalize()
  const across = new T.Vector3().crossVectors(direction, normal).normalize()
  normal.crossVectors(across, direction).normalize()
  const coords: number[] = [], colors: number[] = [], indices: number[] = []
  const rows = 26, columns = 18
  const point = (u: number, w: number) => {
    const envelope = isPetal ? Math.sin(Math.PI * u) ** .61 * (.53 + .57 * u) : Math.sin(Math.PI * u) ** .86 * (1.11 - .25 * u)
    const edge = Math.abs(w)
    const edgeCurl = (isPetal ? .12 : .09) * w * w * Math.sin(Math.PI * u)
    const curl = (isPetal ? .20 : -.26) * u * u + edgeCurl
    const ridges = (isPetal ? .017 : .007) * Math.cos(w * (isPetal ? 13 : 12) + u * 1.3) * Math.sin(Math.PI * u) * (1 - edge * .36)
    const waviness = 1 + .037 * Math.sin(u * 26 + w * 4) * edge * edge
    return origin.clone().addScaledVector(direction, u * length).addScaledVector(across, w * width * envelope * waviness).addScaledVector(normal, (curl + ridges + .009 * Math.sin(u * 24 + w * 5) * edge) * length)
  }

  for (let i = 0; i <= rows; i++) {
    const u = .002 + .996 * i / rows
    for (let j = 0; j <= columns; j++) {
      const w = j / columns * 2 - 1
      const color = tint.clone().lerp(tip, Math.min(1, (isPetal ? .36 : .16) + u * .52 + Math.abs(w) * .16)).multiplyScalar(1 + .07 * Math.cos(w * 17 + u * 2) - .09 * Math.abs(w))
      coords.push(...point(u, w).toArray())
      colors.push(color.r, color.g, color.b)
      if (i < rows && j < columns) {
        const a = i * (columns + 1) + j
        indices.push(a, a + 1, a + columns + 1, a + 1, a + columns + 2, a + columns + 1)
      }
    }
  }

  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const surface = mesh(parent, geometry, mat)

  if (!isPetal && length > .46) {
    const vein = material('#98a173', { roughness: .87 })
    const raised = (p: T.Vector3) => p.addScaledVector(normal, .009)
    tube(parent, [.04, .27, .52, .76, .94].map(u => raised(point(u, 0))), .0046, vein)
    for (let line = 0; line < 5; line++) {
      const u = .19 + line * .104
      for (const sign of [-1, 1]) {
        tube(parent, [raised(point(u, 0)), raised(point(u + .055, .36 * sign)), raised(point(u + .127, .83 * sign))], .0018, vein)
      }
    }
  }
  return surface
}

function buildHabitat(root: T.Group, rng: () => number) {
  const base = new T.Group()
  base.name = 'Ceramic plinth and organic substrate'
  root.add(base)
  const ceramic = material('#242923', { metalness: .51, roughness: .28, clearcoat: .22 })
  const bevel = material('#535647', { metalness: .68, roughness: .37 })
  lathe(base, [[0,-.285],[1.18,-.285],[1.33,-.26],[1.39,-.216],[1.415,-.14],[1.405,-.046],[1.38,-.006],[1.33,.009],[1.31,.09],[1.27,.15],[0,.15]], ceramic)
  lathe(base, [[1.393,-.087],[1.409,-.083],[1.411,-.062],[1.398,-.058]], bevel)
  lathe(base, [[1.334,.054],[1.355,.061],[1.36,.08],[1.353,.094],[1.325,.096]], bevel)
  const soilMat = material('#40352b', { roughness: .96 })
  lathe(base, [[0,.116],[1.293,.116],[1.295,.156],[1.26,.179],[1.12,.208],[.88,.212],[.56,.245],[.24,.244],[0,.26]], soilMat)

  const ground = new T.InstancedMesh(smallSphere, material('#ffffff', { roughness: .99 }), 1020)
  const grainColor = new T.Color()
  const instance = new T.Object3D()
  for (let i = 0; i < ground.count; i++) {
    const theta = rng() * Math.PI * 2
    const radius = Math.sqrt(rng()) * 1.245
    const grain = .014 + (rng() ** 2) * .078
    const y = .239 - .049 * radius * radius + .028 * (rng() - .35)
    instance.position.set(radius * Math.sin(theta), y, radius * Math.cos(theta))
    instance.scale.set(grain * (1 + rng() * .6), grain * (.32 + rng() * .65), grain)
    instance.rotation.set(rng() * 3, rng() * 3, rng() * 3)
    instance.updateMatrix()
    ground.setMatrixAt(i, instance.matrix)
    const moss = rng() > .63 && Math.sin(theta * 4 + radius * 3) > -.25
    grainColor.setHSL(moss ? .14 + rng() * .09 : .055 + rng() * .05, .13 + rng() * .24, .065 + rng() * .17)
    ground.setColorAt(i, grainColor)
  }
  ground.name = 'Substrate grains'
  base.add(ground)
}

function buildGlass(root: T.Group) {
  const group = new T.Group()
  group.name = 'Blown glass cloche'
  root.add(group)
  const profile = [[1.296,.087],[1.309,.125],[1.328,.29],[1.33,.64],[1.33,2.72]]
  for (let i = 1; i <= 30; i++) {
    const a = i / 30 * Math.PI / 2
    profile.push([1.33 * Math.cos(a), 2.72 + 1.25 * Math.sin(a)])
  }
  const glass = material('#cdddc4', { roughness: .195, metalness: .22, transparent: true, opacity: .25, depthWrite: false, side: T.FrontSide, envMapIntensity: 1.23, iridescence: .08, clearcoat: .88, clearcoatRoughness: .12 })
  glass.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float grazing = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.9);
      float glassEdge = 0.013 + 0.29 * grazing;
      diffuseColor.a *= glassEdge / 0.25;
      outgoingLight = mix(outgoingLight, vec3(0.44, 0.48, 0.37), grazing * 0.20);
      #include <opaque_fragment>
    `)
  }
  const shell = lathe(group, profile, glass)
  shell.name = 'Borosilicate shell'
  shell.renderOrder = 4
  const rim = material('#adb7a8', { metalness: .66, roughness: .23, transparent: true, opacity: .59, depthWrite: false, envMapIntensity: 1.15 })
  lathe(group, [[1.288,.105],[1.309,.107],[1.322,.117],[1.321,.127],[1.304,.132]], rim).renderOrder = 5
  lathe(group, [[.014,3.951],[.085,3.957],[.105,3.992],[.092,4.043],[.067,4.069],[0,4.073]], rim).renderOrder = 5

  const streakMaterial = new T.MeshBasicMaterial({ color: '#ebedcb', transparent: true, opacity: .36, depthWrite: false })
  const streak = (angle: number, low: number, high: number, width: number, mat: T.MeshBasicMaterial) => {
    const p: number[] = [], uv: number[] = [], idx: number[] = []
    const count = 64
    for (let i = 0; i <= count; i++) {
      const u = i / count
      const h = T.MathUtils.lerp(low, high, u)
      const radius = 1.337 * Math.sqrt(1 - (Math.max(0, h - 2.72) / 1.256) ** 2)
      const feather = Math.max(.01, Math.sin(Math.PI * u) ** .57)
      for (let j = 0; j < 2; j++) {
        const a = angle + (j - .5) * width * feather + .038 * u ** 3
        p.push(Math.sin(a) * radius, h, Math.cos(a) * radius)
        uv.push(j, u)
      }
      if (i < count) {
        const s = i * 2
        idx.push(s, s + 1, s + 2, s + 1, s + 3, s + 2)
      }
    }
    mat.side = T.DoubleSide
    mat.onBeforeCompile = shader => {
      shader.vertexShader = 'varying vec2 glassUv;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nglassUv = uv;')
      shader.fragmentShader = 'varying vec2 glassUv;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
        float edge = pow(max(0.0, sin(glassUv.x * 3.14159)), 1.7);
        float ends = smoothstep(0.0, .24, glassUv.y) * (1.0 - smoothstep(.68, 1.0, glassUv.y));
        diffuseColor.a *= edge * ends;
        #include <opaque_fragment>
      `)
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.setIndex(idx)
    mesh(group, geo, mat).renderOrder = 6
  }
  streak(-.90, .48, 3.86, .07, streakMaterial)
  const amber = streakMaterial.clone()
  amber.color.set('#f5ca83')
  amber.opacity = .25
  streak(1.48, 1.02, 3.71, .082, amber)
}

export function makeModel() {
  const rng = randomGenerator(84)
  const root = new T.Group()
  root.name = 'Garden Botanical Terrarium'
  buildHabitat(root, rng)
  buildGlass(root)
  const botanical = new T.Group()
  botanical.name = 'Plant and balance-driven shoots'
  root.add(botanical)
  const stemMat = material('#536339', { roughness: .54, clearcoat: .28 })
  const leaves = material('#ffffff', { side: T.DoubleSide, vertexColors: true, roughness: .52, clearcoat: .25, sheen: .65, sheenRoughness: .58, sheenColor: new T.Color('#8f9b57') })
  const petalsMat = material('#ffffff', { side: T.DoubleSide, vertexColors: true, roughness: .27, metalness: .28, clearcoat: .69, clearcoatRoughness: .19, sheen: .29, sheenColor: new T.Color('#ece8c1'), iridescence: .16, iridescenceIOR: 1.4 })
  const heartMat = material('#edb168', { roughness: .67, metalness: .39 })
  const bladeTint = new T.Color('#425537'), bladeTip = new T.Color('#a9ac5d')
  const petalTint = new T.Color('#8e9462'), petalTip = new T.Color('#f7f4c6')

  function addBlade(parent: T.Object3D, origin: T.Vector3, direction: T.Vector3, normal: T.Vector3, length: number, width: number, petal: boolean) {
    const part = blade(parent, origin, direction, normal, length, width, petal, petal ? petalTint : bladeTint, petal ? petalTip : bladeTip, petal ? petalsMat : leaves)
    surfaces.push({ part, petal })
    return part
  }

  const surfaces: Array<{part: T.Mesh; petal: boolean}> = []
  const blossom = v(-.12, 2.93, .015)
  const flowerNormal = v(.19, .5, .84).normalize()
  const flowerRight = v(1, 0, 0).addScaledVector(flowerNormal, -flowerNormal.x).normalize()
  const flowerUp = new T.Vector3().crossVectors(flowerNormal, flowerRight).normalize()
  const stemBase = v(.26, .22, .01)
  tube(botanical, [stemBase, v(.18,.85,.015), v(.34,1.56,-.04), v(.19,2.23,.04), blossom], .035, stemMat)
  tube(botanical, [v(.238,.27,.036), v(.161,.85,.045), v(.315,1.56,-.01), v(.168,2.23,.062), v(-.143,2.92,.033)], .006, material('#a6a66c', { roughness: .7 }))
  const leafPositions = [
    [v(.294,1.12,.015),v(-1,.42,.32),v(-.02,.69,.69),1.05,.27],
    [v(.31,1.64,-.012),v(1,.35,-.12),v(-.02,.72,.67),.89,.23],
    [v(.19,2.20,.05),v(-.94,.43,-.18),v(0,.55,.85),.64,.18],
    [v(.17,.80,.028),v(.69,.25,.56),v(.04,.81,.58),.67,.21],
    [v(.17,1.95,.016),v(.38,.58,-.44),v(.04,.97,.28),.51,.13],
  ] as const
  for (const [origin, direction, normal, length, width] of leafPositions) {
    addBlade(botanical, origin, direction, normal, length, width, false)
  }

  const petals: T.Group[] = []
  for (let tier = 0; tier < 2; tier++) {
    const count = tier === 0 ? 13 : 9
    for (let j = 0; j < count; j++) {
      const angle = (j + tier * .36) / count * Math.PI * 2
      const direction = flowerRight.clone().multiplyScalar(Math.cos(angle)).addScaledVector(flowerUp, Math.sin(angle)).addScaledVector(flowerNormal, tier ? .3 + rng() * .14 : -.175 + rng() * .1).normalize()
      const petal = new T.Group()
      petal.name = 'Flower petal ' + (petals.length + 1)
      petal.position.copy(blossom)
      const origin = direction.clone().multiplyScalar(tier ? .16 : .13)
      addBlade(petal, origin, direction, flowerNormal.clone(), (tier ? .39 : .65) + rng() * .13, (tier ? .15 : .19) + rng() * .025, true)
      botanical.add(petal)
      petals.push(petal)
    }
  }

  const flowerCenter = blossom.clone().addScaledVector(flowerNormal, .097)
  const heart = ellipse(botanical, flowerCenter, v(.226,.226,.083), heartMat)
  heart.quaternion.setFromUnitVectors(v(0,0,1), flowerNormal)
  const stamens = new T.InstancedMesh(softSphere, heartMat, 86)
  const instance = new T.Object3D()
  const seedMat = new T.Color()
  for (let i = 0; i < stamens.count; i++) {
    const r = .207 * Math.sqrt(i / stamens.count), a = i * 2.399963
    instance.position.copy(flowerCenter).addScaledVector(flowerRight, Math.cos(a) * r).addScaledVector(flowerUp, Math.sin(a) * r).addScaledVector(flowerNormal, .015 + .075 * Math.sqrt(1 - (r / .219) ** 2))
    const size = .013 + rng() * .006
    instance.scale.setScalar(size)
    instance.updateMatrix()
    stamens.setMatrixAt(i, instance.matrix)
    stamens.setColorAt(i, seedMat.setScalar(.54 + rng() * .46))
  }
  botanical.add(stamens)

  const shoots: T.Group[] = []
  const shootPositions = [[-.67,.27,.66],[.6,-.28,.57],[.45,.56,.44],[-.75,-.12,.33],[.9,.21,.33],[-.24,.78,.29],[.41,-.66,.62]]
  for (let i = 0; i < shootPositions.length; i++) {
    const [x, z, height] = shootPositions[i]
    const shoot = new T.Group()
    shoot.name = 'Balance shoot ' + (i + 1)
    shoot.position.set(x,.19,z)
    const tip = v((i % 2 ? .11 : -.12),height,.015)
    tube(shoot, [v(0,0,0), v(tip.x * -.32, height * .41,.016), tip], .014, stemMat)
    addBlade(shoot, tip, v(-.82,.62,.14), v(.06,.38,.88), .27 + height * .25, .099, false)
    addBlade(shoot, tip.clone().multiplyScalar(.95), v(.82,.54,.27), v(-.15,.43,.85), .25 + height * .3, .099, false)
    shoots.push(shoot)
    botanical.add(shoot)
  }

  const seed = ellipse(root, v(.08,.267,.04), v(.08,.055,.115), heartMat)
  seed.name = 'Dormant seed'
  seed.rotation.y = .54

  function recolor(palette: Palette) {
    const [leaf, light, petal, petalLight, heart] = palette
    stemMat.color.set(leaf).lerp(new T.Color(light), .22)
    heartMat.color.set(heart)
    const start = new T.Color(), end = new T.Color()
    for (const { part, petal: isPetal } of surfaces) {
      start.set(isPetal ? petal : leaf)
      end.set(isPetal ? petalLight : light)
      const attribute = part.geometry.getAttribute('color')
      const color = new T.Color()
      for (let i = 0; i <= 26; i++) {
        for (let j = 0; j <= 18; j++) {
          const u = .002 + .996 * i / 26, w = j / 18 * 2 - 1
          color.copy(start).lerp(end, Math.min(1, (isPetal ? .36 : .16) + u * .52 + Math.abs(w) * .16)).multiplyScalar(1 + .07 * Math.cos(w * 17 + u * 2) - .09 * Math.abs(w))
          attribute.setXYZ(i * 19 + j, color.r, color.g, color.b)
        }
      }
      attribute.needsUpdate = true
    }
  }

  return { root, glass: root.getObjectByName('Blown glass cloche')!, botanical, shoots, petals, seed, recolor }
}
