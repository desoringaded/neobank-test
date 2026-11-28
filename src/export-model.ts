import { CanvasTexture, DataTexture, Mesh, MeshPhysicalMaterial } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import type { AccountId } from './bank'
import { makeModel, palettes } from './model'

export async function downloadModel(account: AccountId, count: number, glass: boolean) {
  const model = makeModel()
  model.recolor(palettes[account])
  model.shoots.forEach((shoot, index) => { shoot.visible = index < count })
  model.petals[4].visible = count > 1
  model.petals[9].visible = count > 2
  model.glass.visible = glass
  model.botanical.visible = count > 0
  model.seed.visible = count === 0

  const shell = model.glass.getObjectByName('Borosilicate shell')
  if (shell instanceof Mesh) {
    shell.material = new MeshPhysicalMaterial({
      color: '#f0f7e9', roughness: .095, transmission: 1, ior: 1.46, thickness: .024,
    })
  }
  model.botanical.traverse(object => {
    if (!(object instanceof Mesh) || !(object.material instanceof MeshPhysicalMaterial)) return
    const normalMap = object.material.normalMap
    if (!(normalMap instanceof DataTexture)) return

    // The exporter flips tangent-space normals using CanvasRenderingContext2D.drawImage.
    const { data, width, height } = normalMap.image
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Cannot prepare the petal texture for export.')
    context.putImageData(new ImageData(new Uint8ClampedArray(data!), width, height), 0, 0)
    const texture = new CanvasTexture(canvas)
    texture.name = normalMap.name
    texture.flipY = normalMap.flipY
    object.material.normalMap = texture
    normalMap.dispose()
  })
  const output = await new GLTFExporter().parseAsync(model.root, { binary: true, onlyVisible: true })
  const url = URL.createObjectURL(new Blob([output as ArrayBuffer], { type: 'model/gltf-binary' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'garden-' + account + '.glb'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 3000)
}
