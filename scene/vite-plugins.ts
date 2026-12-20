// Vite plugins the scene needs in any host build (the standalone debug page and the site).
// The host imports them through `@site/scene/vite`, so `@vgpu/wgsl` resolves from this package.
import { wgslVitePlugin } from '@vgpu/wgsl/loader-vite'

export const scenePlugins = () => [wgslVitePlugin({ minify: true })]
