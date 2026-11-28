import { Mesh, MeshPhysicalMaterial } from 'three'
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
  const output = await new GLTFExporter().parseAsync(model.root, { binary: true, onlyVisible: true })
  const url = URL.createObjectURL(new Blob([output as ArrayBuffer], { type: 'model/gltf-binary' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'garden-' + account + '.glb'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 3000)
}
