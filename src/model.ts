import * as T from 'three'

type Palette = [leaf: string, light: string, petal: string, petalLight: string, heart: string]
export const palettes: Record<string, Palette> = {
  daily: ['#414b43', '#c1d4c5', '#84918c', '#cbd8d5', '#a2b1a8'],
  savings: ['#403a53', '#b4a7d2', '#695882', '#e5d5fa', '#b8a4cf'],
  reserve: ['#504135', '#c7ac8f', '#84654f', '#f7ddbf', '#c8aa8c'],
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

function colorMix(isPetal: boolean, u: number, w: number) {
  const gradient = isPetal ? .39 + u * .38 : .19 + u * .41
  return T.MathUtils.clamp(gradient + Math.abs(w) * .12 + .025 * Math.cos(w * 13 + u * 2), 0, 1)
}

function blade(parent: T.Object3D, origin: T.Vector3, direction: T.Vector3, normal: T.Vector3, length: number, width: number, isPetal: boolean, tint: T.Color, tip: T.Color, mat: T.Material) {
  direction.normalize()
  const across = new T.Vector3().crossVectors(direction, normal).normalize()
  normal.crossVectors(across, direction).normalize()
  const coords: number[] = [], colors: number[] = [], indices: number[] = []
  const rows = 32, columns = 26
  const point = (u: number, w: number) => {
    const edge = Math.abs(w)
    const rise = Math.sin(Math.PI * u)
    const petalEnvelope = rise ** .49 * (.41 + .98 * u) * (1 - .18 * u)
    const leafEnvelope = rise ** .83 * (1.10 - .25 * u)
    const envelope = isPetal ? petalEnvelope : leafEnvelope
    const curl = isPetal ? .32 * u ** 2 - .14 * rise : -.32 * u * u
    const shoulder = (isPetal ? .26 : .10) * w * w * rise
    const ripples = (isPetal ? .018 : .006) * Math.cos(w * 9.6 + u * 3.2) * rise * (1 - edge * .32)
    const scallops = .05 * Math.sin(u * 21 + w * 3 + origin.x * 10) * edge * edge
    const skew = isPetal ? .11 * rise * u * direction.x : .045 * rise * u
    return origin.clone()
      .addScaledVector(direction, u * length - (isPetal ? .073 * w * w * u ** 4 : 0))
      .addScaledVector(across, (w * envelope * (1 + scallops) + skew) * width)
      .addScaledVector(normal, (curl + shoulder + ripples + .024 * w * u) * length)
  }

  for (let i = 0; i <= rows; i++) {
    const u = .002 + .996 * i / rows
    for (let j = 0; j <= columns; j++) {
      const w = j / columns * 2 - 1
      const color = tint.clone().lerp(tip, colorMix(isPetal, u, w))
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
    const vein = material('#7e8b87', { roughness: .34, metalness: .8 })
    const raised = (p: T.Vector3) => p.addScaledVector(normal, .009)
    tube(parent, [.04, .27, .52, .76, .94].map(u => raised(point(u, 0))), .0032, vein)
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
  base.name = 'Organic substrate'
  root.add(base)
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
  const profile = [[0,.038],[1.23,.038],[1.29,.052],[1.324,.096],[1.333,.17],[1.33,.64],[1.33,2.72]]
  for (let i = 1; i <= 30; i++) {
    const a = i / 30 * Math.PI / 2
    profile.push([1.33 * Math.cos(a), 2.72 + 1.25 * Math.sin(a)])
  }
  const glass = material('#e1e8ed', { roughness: .135, metalness: .16, transparent: true, opacity: .24, depthWrite: false, side: T.FrontSide, envMapIntensity: 1.23, iridescence: .08, clearcoat: .88, clearcoatRoughness: .12 })
  glass.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float grazing = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.9);
      float glassEdge = 0.004 + 0.27 * grazing;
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
  lathe(group, [[.018,3.949],[.068,3.956],[.085,3.984],[.074,4.028],[.054,4.051],[0,4.058]], rim).renderOrder = 5

  const streakMaterial = new T.MeshBasicMaterial({ color: '#f5f9ff', transparent: true, opacity: .33, depthWrite: false })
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
  streak(-1.01, .62, 3.78, .055, streakMaterial)
  const fill = streakMaterial.clone()
  fill.color.set('#c4d5eb')
  fill.opacity = .18
  streak(1.28, .68, 3.62, .057, fill)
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
  const stemMat = material('#65716c', { roughness: .22, metalness: .91, clearcoat: .35 })
  const leaves = material('#ffffff', { side: T.DoubleSide, vertexColors: true, roughness: .24, metalness: .90, clearcoat: .34, clearcoatRoughness: .18 })
  const petalsMat = material('#ffffff', { side: T.DoubleSide, vertexColors: true, roughness: .18, metalness: .97, clearcoat: .29, clearcoatRoughness: .14 })
  const heartMat = material('#a2b1a8', { roughness: .33, metalness: .9 })
  const bladeTint = new T.Color('#425537'), bladeTip = new T.Color('#a9ac5d')
  const petalTint = new T.Color('#8e9462'), petalTip = new T.Color('#f7f4c6')

  function addBlade(parent: T.Object3D, origin: T.Vector3, direction: T.Vector3, normal: T.Vector3, length: number, width: number, petal: boolean) {
    const part = blade(parent, origin, direction, normal, length, width, petal, petal ? petalTint : bladeTint, petal ? petalTip : bladeTip, petal ? petalsMat : leaves)
    surfaces.push({ part, petal })
    return part
  }

  const surfaces: Array<{part: T.Mesh; petal: boolean}> = []
  const blossom = v(-.26, 2.87, .04)
  const flowerNormal = v(.47, .48, .76).normalize()
  const flowerRight = v(1, 0, 0).addScaledVector(flowerNormal, -flowerNormal.x).normalize()
  const flowerUp = new T.Vector3().crossVectors(flowerNormal, flowerRight).normalize()
  const stemBase = v(.26, .22, .01)
  tube(botanical, [stemBase, v(.18,.85,.015), v(.34,1.56,-.04), v(.19,2.23,.04), blossom], .035, stemMat)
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
      const angle = (j + tier * .44 + (rng() - .5) * .43) / count * Math.PI * 2
      const direction = flowerRight.clone().multiplyScalar(Math.cos(angle)).addScaledVector(flowerUp, Math.sin(angle)).addScaledVector(flowerNormal, tier ? .21 + rng() * .21 : -.32 + rng() * .30).normalize()
      const petal = new T.Group()
      petal.name = 'Flower petal ' + (petals.length + 1)
      petal.position.copy(blossom)
      const origin = direction.clone().multiplyScalar(tier ? .16 : .13)
      addBlade(petal, origin, direction, flowerNormal.clone(), (tier ? .31 : .64) + rng() * (tier ? .13 : .25), (tier ? .13 : .18) + rng() * .073, true)
      botanical.add(petal)
      petals.push(petal)
    }
  }

  const flowerCenter = blossom.clone().addScaledVector(flowerNormal, .097)
  const heart = ellipse(botanical, flowerCenter, v(.231,.216,.077), heartMat)
  heart.quaternion.setFromUnitVectors(v(0,0,1), flowerNormal)
  const stamens = new T.InstancedMesh(softSphere, heartMat, 165)
  const instance = new T.Object3D()
  const seedMat = new T.Color()
  for (let i = 0; i < stamens.count; i++) {
    const r = .207 * Math.sqrt(i / stamens.count), a = i * 2.399963
    instance.position.copy(flowerCenter).addScaledVector(flowerRight, Math.cos(a) * r).addScaledVector(flowerUp, Math.sin(a) * r).addScaledVector(flowerNormal, .015 + .075 * Math.sqrt(1 - (r / .219) ** 2))
    const size = .0085 + rng() * .006
    instance.scale.set(size, size, size * (1.25 + rng() * .8))
    instance.updateMatrix()
    stamens.setMatrixAt(i, instance.matrix)
    stamens.setColorAt(i, seedMat.setScalar(.40 + rng() * .55))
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
      for (let i = 0; i <= 32; i++) {
        for (let j = 0; j <= 26; j++) {
          const u = .002 + .996 * i / 32, w = j / 26 * 2 - 1
          color.copy(start).lerp(end, colorMix(isPetal, u, w))
          attribute.setXYZ(i * 27 + j, color.r, color.g, color.b)
        }
      }
      attribute.needsUpdate = true
    }
  }

  return { root, glass: root.getObjectByName('Blown glass cloche')!, botanical, shoots, petals, seed, recolor }
}
