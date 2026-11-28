import * as T from 'three'

type Palette = [leaf: string, light: string, petal: string, petalLight: string, heart: string]
export const palettes: Record<string, Palette> = {
  daily: ['#263a31', '#68815d', '#1c2558', '#b4c3fb', '#28325f'],
  savings: ['#323846', '#7b80a3', '#4a245c', '#e1b8f3', '#49214e'],
  reserve: ['#47392c', '#998259', '#802d36', '#ffc0a9', '#672b38'],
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

type ColoredSurface = {
  geometry: T.BufferGeometry
  weights: Float32Array
  bloom: boolean
}

function coloredMesh(parent: T.Object3D, coords: number[], weights: number[], indices: number[], mat: T.Material) {
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
  geometry.setAttribute('color', new T.BufferAttribute(new Float32Array(coords.length), 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  mesh(parent, geometry, mat)
  return { geometry, weights: new Float32Array(weights) }
}

function gridIndices(row: number, column: number, rows: number, columns: number, indices: number[]) {
  if (row === rows || column === columns) return
  const index = row * (columns + 1) + column
  const below = index + columns + 1
  indices.push(index, index + 1, below, index + 1, below + 1, below)
}

function leafBlade(parent: T.Object3D, origin: T.Vector3, direction: T.Vector3, normal: T.Vector3, length: number, width: number, mat: T.Material): ColoredSurface {
  direction.normalize()
  const across = new T.Vector3().crossVectors(direction, normal).normalize()
  normal.crossVectors(across, direction).normalize()
  const coords: number[] = [], weights: number[] = [], indices: number[] = []
  const rows = 22, columns = 16
  const point = (u: number, w: number) => {
    const rise = Math.sin(Math.PI * u)
    const envelope = rise ** .83 * (1.10 - .25 * u)
    const curl = -.32 * u * u + .10 * w * w * rise
    const ripples = .006 * Math.cos(w * 9.6 + u * 3.2) * rise
    return origin.clone()
      .addScaledVector(direction, u * length)
      .addScaledVector(across, (w * envelope + .045 * rise * u) * width)
      .addScaledVector(normal, (curl + ripples + .024 * w * u) * length)
  }

  for (let row = 0; row <= rows; row++) {
    const u = .002 + .996 * row / rows
    for (let column = 0; column <= columns; column++) {
      const w = column / columns * 2 - 1
      coords.push(...point(u, w).toArray())
      weights.push(.2 + .41 * u + .12 * Math.abs(w) + .025 * Math.cos(w * 13 + u * 2))
      gridIndices(row, column, rows, columns, indices)
    }
  }
  if (length > .46) {
    const vein = material('#65755a', { roughness: .5, metalness: .10 })
    const raised = (u: number, w: number) => point(u, w).addScaledVector(normal, .006)
    tube(parent, [.04, .27, .52, .76, .94].map(u => raised(u, 0)), .003, vein)
    for (let line = 0; line < 5; line++) {
      const u = .2 + line * .103
      for (const side of [-1, 1]) {
        tube(parent, [raised(u, 0), raised(u + .053, .36 * side), raised(u + .126, .83 * side)], .0015, vein)
      }
    }
  }
  return { ...coloredMesh(parent, coords, weights, indices, mat), bloom: false }
}

const petalLayers = [
  { count: 13, radius: 1.47, width: .35, lift: .27, bend: 1.35 },
  { count: 12, radius: 1.25, width: .36, lift: .48, bend: 1.49 },
  { count: 11, radius: 1.03, width: .33, lift: .67, bend: 1.58 },
  { count: 10, radius: .81, width: .29, lift: .83, bend: 1.69 },
  { count: 9, radius: .60, width: .27, lift: .96, bend: 1.88 },
  { count: 7, radius: .41, width: .23, lift: 1.11, bend: 2.36 },
  { count: 6, radius: .25, width: .17, lift: 1.15, bend: 3.00 },
] as const

function petalNormalMap() {
  const side = 96
  const pixels = new Uint8Array(side * side * 4)
  const surface = (x: number, y: number) =>
    Math.sin(x * 57 + Math.sin(y * 7.9 + x * 3.5) * 1.44) * .37 +
    Math.sin(x * 114 + y * 20) * .18 +
    Math.cos(x * 91 - y * 118) * .06
  const normal = new T.Vector3()
  for (let row = 0; row < side; row++) {
    for (let column = 0; column < side; column++) {
      const x = column / side, y = row / side
      const step = 1 / side
      const dx = surface(x + step, y) - surface(x - step, y)
      const dy = surface(x, y + step) - surface(x, y - step)
      normal.set(-dx * .95, -dy * .72, 1).normalize()
      const offset = (row * side + column) * 4
      pixels.set([normal.x * 127 + 128, normal.y * 127 + 128, normal.z * 127 + 128, 255], offset)
    }
  }
  const texture = new T.DataTexture(pixels, side, side, T.RGBAFormat)
  texture.name = 'Petal fibres'
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

function bloomPetal(parent: T.Object3D, radial: T.Vector3, tangent: T.Vector3, axis: T.Vector3, layer: typeof petalLayers[number], phase: number, variation: number, mat: T.Material): ColoredSurface {
  const coords: number[] = [], weights: number[] = [], indices: number[] = [], uv: number[] = []
  const rows = 30, columns = 24
  const radius = layer.radius * (.88 + .22 * variation)
  const width = layer.width * (.87 + .25 * variation)
  const baseDepth = -.28
  for (let row = 0; row <= rows; row++) {
    const u = .003 + .994 * row / rows
    const rise = Math.sin(Math.PI * u)
    const envelope = rise ** .92 * (.73 + .71 * u)
    const midrib = Math.sin(u * Math.PI * .90)
    for (let column = 0; column <= columns; column++) {
      const w = column / columns * 2 - 1
      const edge = Math.abs(w)
      const fold = Math.sin(w * 7.6 + u * 1.8 + phase)
      const veins = Math.sin(w * 19 - u * 1.55 + Math.sin(w * 3 + phase) * 1.1)
      const breadth = width * (w * envelope + .235 * u ** 2 * Math.sin(phase))
      const curl = (.56 * edge * edge - .16) * width * midrib
      const texture = (.007 * veins + .016 * fold + .032 * w * Math.sin(phase)) * midrib
      const tipTurn = .13 * Math.sin(phase) * u ** 3 * radius
      const depth = baseDepth + layer.lift * u ** .92 + curl + texture + tipTurn
      const reach = .025 + (radius - .025) * Math.sin(u ** 1.29 * layer.bend)
      const bevel = edge * edge * width * .072 * midrib
      const vertex = radial.clone().multiplyScalar(reach - bevel)
        .addScaledVector(tangent, breadth)
        .addScaledVector(axis, depth)
      coords.push(vertex.x, vertex.y, vertex.z)
      uv.push(column / columns, u)
      const contrast = .026 * veins + .024 * fold
      weights.push(T.MathUtils.clamp(.12 + .52 * u + .23 * edge * rise + contrast * midrib + .075 * Math.sin(phase), .04, .93))
      gridIndices(row, column, rows, columns, indices)
    }
  }
  const surface = coloredMesh(parent, coords, weights, indices, mat)
  surface.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  return { ...surface, bloom: true }
}

function buildHabitat(root: T.Group, rng: () => number) {
  const base = new T.Group()
  base.name = 'Organic substrate'
  root.add(base)
  base.scale.set(1.19, 1, 1.19)
  const soilMat = material('#272321', { roughness: .96, metalness: 0 })
  lathe(base, [[0,.06],[1.255,.06],[1.27,.083],[1.272,.125],[1.24,.164],[1.12,.177],[.88,.202],[.56,.226],[.24,.242],[0,.247]], soilMat)

  const ground = new T.InstancedMesh(smallSphere, material('#9e9189', { roughness: .99, metalness: 0 }), 1530)
  const grainColor = new T.Color()
  const instance = new T.Object3D()
  for (let i = 0; i < ground.count; i++) {
    const theta = rng() * Math.PI * 2
    const radius = Math.sqrt(rng()) * 1.245
    const grain = .009 + (rng() ** 2.8) * .055
    const y = .239 - .049 * radius * radius + .017 * (rng() - .55)
    instance.position.set(radius * Math.sin(theta), y, radius * Math.cos(theta))
    instance.scale.set(grain * (1 + rng() * .6), grain * (.32 + rng() * .65), grain)
    instance.rotation.set(rng() * 3, rng() * 3, rng() * 3)
    instance.updateMatrix()
    ground.setMatrixAt(i, instance.matrix)
    const moss = rng() > .76 && Math.sin(theta * 4 + radius * 3) > -.2
    grainColor.setHSL(moss ? .14 + rng() * .09 : .055 + rng() * .05, .12 + rng() * .24, .05 + rng() * .095)
    ground.setColorAt(i, grainColor)
  }
  ground.name = 'Substrate grains'
  base.add(ground)
}

function buildGlass(root: T.Group) {
  const group = new T.Group()
  group.name = 'Blown glass cloche'
  root.add(group)
  const domeRadius = 1.33
  const shoulder = 3.02
  const domeHeight = 1.29
  group.scale.set(1.19, 1, 1.19)
  const profile = [[0,.038],[1.23,.038],[1.29,.052],[1.324,.096],[1.333,.17],[domeRadius,.64],[domeRadius,shoulder]]
  for (let i = 1; i <= 30; i++) {
    const a = i / 30 * Math.PI / 2
    profile.push([domeRadius * Math.cos(a), shoulder + domeHeight * Math.sin(a)])
  }
  const glass = material('#e1e8ed', { roughness: .135, metalness: .16, transparent: true, opacity: .24, depthWrite: false, side: T.FrontSide, envMapIntensity: 1.23, iridescence: .08, clearcoat: .88, clearcoatRoughness: .12 })
  glass.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float grazing = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.9);
      float glassEdge = 0.004 + 0.19 * grazing;
      diffuseColor.a *= glassEdge / 0.25;
      outgoingLight = mix(outgoingLight, vec3(0.42, 0.46, 0.50), grazing * 0.16);
      #include <opaque_fragment>
    `)
  }
  const shell = lathe(group, profile, glass)
  shell.name = 'Borosilicate shell'
  shell.renderOrder = 4
  const rim = material('#bdc6cd', { metalness: .44, roughness: .18, transparent: true, opacity: .43, depthWrite: false, envMapIntensity: 1.15 })
  lathe(group, [[1.285,.06],[1.31,.064],[1.333,.084],[1.33,.105],[1.308,.116]], rim).renderOrder = 5
  lathe(group, [[.018,4.296],[.068,4.307],[.085,4.330],[.074,4.368],[.054,4.387],[0,4.395]], rim).renderOrder = 5

  const streakMaterial = new T.MeshBasicMaterial({ color: '#f5f9ff', transparent: true, opacity: .33, depthWrite: false })
  const streak = (angle: number, low: number, high: number, width: number, mat: T.MeshBasicMaterial) => {
    const p: number[] = [], uv: number[] = [], idx: number[] = []
    const count = 64
    for (let i = 0; i <= count; i++) {
      const u = i / count
      const h = T.MathUtils.lerp(low, high, u)
      const radius = (domeRadius + .008) * Math.sqrt(1 - (Math.max(0, h - shoulder) / (domeHeight + .008)) ** 2)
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
  streak(-1.06, .62, 4.1, .056, streakMaterial)
  const fill = streakMaterial.clone()
  fill.color.set('#c4d5eb')
  fill.opacity = .18
  streak(1.26, .68, 4.05, .057, fill)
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
  const stemMat = material('#58704c', { roughness: .43, metalness: .16, clearcoat: .19 })
  const leaves = material('#ffffff', { side: T.DoubleSide, vertexColors: true, roughness: .47, metalness: .12, clearcoat: .22 })
  const petalsMat = material('#ffffff', {
    side: T.DoubleSide, vertexColors: true, roughness: .51, metalness: .06,
    clearcoat: .07, clearcoatRoughness: .43, sheen: .36,
    sheenColor: new T.Color('#abc0fa'), sheenRoughness: .67,
    normalMap: petalNormalMap(), normalScale: new T.Vector2(.30, .30),
  })
  const heartMat = material('#61142a', { roughness: .57, metalness: .16 })
  const surfaces: ColoredSurface[] = []
  const blossom = v(-.10, 2.82, .00)
  const flowerNormal = v(.17, .15, .974).normalize()
  const flowerRight = v(1, 0, 0).addScaledVector(flowerNormal, -flowerNormal.x).normalize()
  const flowerUp = new T.Vector3().crossVectors(flowerNormal, flowerRight).normalize()

  tube(botanical, [v(-.53,.20,.05), v(-.43,.79,.04), v(-.32,1.41,-.04), v(-.21,2.07,.02), blossom], .041, stemMat)
  const leafPositions = [
    [v(-.43,.81,.032),v(-1,.45,.32),v(.12,.75,.50),.71,.16],
    [v(-.36,1.35,-.01),v(1,.39,-.16),v(-.05,.68,.71),.87,.19],
    [v(-.27,1.82,.01),v(-.91,.42,-.30),v(.04,.63,.74),.56,.15],
  ] as const
  for (const [origin, direction, normal, length, width] of leafPositions) {
    surfaces.push(leafBlade(botanical, origin, direction, normal, length, width, leaves))
  }

  const petals: T.Group[] = []
  for (const [tier, layer] of petalLayers.entries()) {
    for (let index = 0; index < layer.count; index++) {
      const angle = (index + (rng() - .5) * .29) / layer.count * (Math.PI * 2) + .55 * tier
      const radial = flowerRight.clone().multiplyScalar(Math.cos(angle)).addScaledVector(flowerUp, Math.sin(angle))
      const tangent = new T.Vector3().crossVectors(flowerNormal, radial).normalize()
      const petal = new T.Group()
      petal.name = 'Flower petal ' + (petals.length + 1)
      petal.position.copy(blossom)
      surfaces.push(bloomPetal(petal, radial, tangent, flowerNormal, layer, rng() * Math.PI * 2, rng(), petalsMat))
      botanical.add(petal)
      petals.push(petal)
    }
  }

  const shoots: T.Group[] = []
  const shootPositions = [[-.67,.27,.66],[.6,-.28,.57],[.45,.56,.44],[-.75,-.12,.33],[.9,.21,.33],[-.24,.78,.29],[.41,-.66,.62]]
  for (let i = 0; i < shootPositions.length; i++) {
    const [x, z, height] = shootPositions[i]
    const shoot = new T.Group()
    shoot.name = 'Balance shoot ' + (i + 1)
    shoot.position.set(x,.19,z)
    const tip = v((i % 2 ? .11 : -.12),height,.015)
    tube(shoot, [v(0,0,0), v(tip.x * -.32, height * .41,.016), tip], .014, stemMat)
    surfaces.push(leafBlade(shoot, tip, v(-.82,.62,.14), v(.06,.38,.88), .27 + height * .25, .099, leaves))
    surfaces.push(leafBlade(shoot, tip.clone().multiplyScalar(.95), v(.82,.54,.27), v(-.15,.43,.85), .25 + height * .3, .099, leaves))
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
    petalsMat.sheenColor.set(petalLight)
    const start = new T.Color(), end = new T.Color(), color = new T.Color()
    for (const { geometry, weights, bloom } of surfaces) {
      start.set(bloom ? petal : leaf)
      end.set(bloom ? petalLight : light)
      const attribute = geometry.getAttribute('color')
      for (let index = 0; index < weights.length; index++) {
        color.copy(start).lerp(end, weights[index] ** (bloom ? 1.4 : 1))
        attribute.setXYZ(index, color.r, color.g, color.b)
      }
      attribute.needsUpdate = true
    }
  }

  return { root, glass: root.getObjectByName('Blown glass cloche')!, botanical, shoots, petals, seed, recolor }
}
