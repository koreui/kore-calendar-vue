import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    plugins: [vue()],
    build: {
        lib: { entry: { index: 'src/index.ts' }, formats: ['es'] },
        // Tailwind lee las clases de dist/, y el bundler de la aplicación ya minifica.
        minify: false,
        sourcemap: true,
        rollupOptions: { external: [/^vue($|\/)/, /^@kore-ui\//] },
    },
    test: {
        environment: 'jsdom',
        include: ['tests/**/*.test.ts'],
        restoreMocks: true,
    },
});
