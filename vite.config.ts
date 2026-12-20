import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins:[react()],
  server:{port:1420, strictPort:true, watch:{ignored:['**/src-tauri/**','**/server/data/**']}},
  build:{target:['es2022','safari16.4'], chunkSizeWarningLimit:700},
})
