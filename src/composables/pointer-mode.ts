/**
 * El marco de foco es para quien usa el teclado. El navegador lo enciende con cualquier tecla que
 * se pulse después de un clic, también Mayús sola: aquí espera a una que haga algo.
 */
import { onBeforeUnmount, onMounted, type ShallowRef } from 'vue';

const SILENT = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Fn']);

/** En el documento: tras cerrar el formulario con el ratón, el foco vuelve solo al evento. */
export function usePointerMode(root: Readonly<ShallowRef<HTMLElement | null>>): void {
    const onPointer = (): void => void root.value?.setAttribute('data-kore-pointer', '');
    const onKey = (event: KeyboardEvent): void => {
        if (!SILENT.has(event.key) && !event.ctrlKey && !event.metaKey) root.value?.removeAttribute('data-kore-pointer');
    };
    onMounted(() => {
        document.addEventListener('pointerdown', onPointer, true);
        document.addEventListener('keydown', onKey, true);
    });
    onBeforeUnmount(() => {
        document.removeEventListener('pointerdown', onPointer, true);
        document.removeEventListener('keydown', onKey, true);
    });
}
