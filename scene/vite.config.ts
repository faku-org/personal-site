import { wgslVitePlugin } from '@vgpu/wgsl/loader-vite'

export default { plugins: [wgslVitePlugin({ minify: true })], build: { target: 'es2023' } }
