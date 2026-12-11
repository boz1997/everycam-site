import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// MİSAFİR SAYFASI (/join/) AYRI DERLENİR. Öteki üç sayfayla (vite.config.ts) birlikte
// derlenince Firebase tek ortak parçaya giriyor ve misafir hiç kullanmadığı kodu da
// (panelin Google girişi, sunucu çağrıları) indiriyordu: 884 KB.
export default defineConfig({
  plugins: [react()],
  base: './',
  worker: { format: 'es' },
  build: {
    outDir: '../join',
    emptyOutDir: false, // öteki sayfalar hemen önce buraya derlendi
  },
});
