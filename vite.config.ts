import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    plugins: [vue()],
    // `@kore-ui/vue` va enlazada con `file:`: sin esto traería su propia copia de Vue.
    resolve: { dedupe: ['vue', '@inertiajs/vue3', '@lucide/vue'] },
    build: {
        lib: { entry: { index: 'src/index.ts', 'inertia/index': 'src/inertia/index.ts' }, formats: ['es'] },
        // Tailwind lee las clases de dist/, y el bundler de la aplicación ya minifica.
        minify: false,
        sourcemap: true,
        rollupOptions: {
            external: [/^vue($|\/)/, /^@kore-ui\//, /^@inertiajs\//, /^@lucide\//],
            // Un archivo por módulo, como en kore-ui-vue: cada página carga solo lo que usa.
            output: { preserveModules: true, preserveModulesRoot: 'src', entryFileNames: '[name].js' },
        },
    },
    test: {
        environment: 'jsdom',
        include: ['tests/**/*.test.ts'],
        restoreMocks: true,
        server: { deps: { inline: [/kore-ui-vue/] } },
    },
});
