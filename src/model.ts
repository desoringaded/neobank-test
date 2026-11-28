import { AnimationMixer, LoopOnce } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

export const flowerUrl = new URL(import.meta.env.BASE_URL + 'garden-flower.glb', document.baseURI).href
export const flowerPreviewUrl = new URL(import.meta.env.BASE_URL + 'garden-flower-preview.webp', document.baseURI).href

export async function loadFlower() {
  const { scene, animations } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(flowerUrl)
  const petal = scene.getObjectByName('petal_fall_01')
  const bloom = scene.getObjectByName('bloom')
  const clip = animations.find(animation => animation.name === 'bloom_open')
  if (!petal || !bloom || !clip) throw new Error('The flower asset is missing its bloom animation or petal.')

  const mixer = new AnimationMixer(scene)
  const opening = mixer.clipAction(clip).setLoop(LoopOnce, 1).play()
  opening.paused = true

  return {
    scene,
    bloom,
    petal,
    mixer,
    setOpening(progress: number) {
      opening.time = clip.duration * progress
      mixer.update(0)
    },
  }
}
