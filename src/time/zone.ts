/** Las horas que un cambio de hora se salta: el 28 de marzo de 2027, en Madrid, no hay 2:30. */
import { wallClock } from '../composables/now';
import { DAY, MINUTE, type Marker } from './marker';

export function isSkipped(at: Marker, timezone?: string): boolean {
    if (!timezone) return false;
    const minute = Math.floor(at / MINUTE) * MINUTE;
    try {
        // Con lo que se separa de UTC antes y después del cambio: si con ninguno sale esa hora, no existe.
        return [minute - DAY, minute + DAY].every((near) => {
            const offset = wallClock(near * 1000, timezone) - near;
            return wallClock((minute - offset) * 1000, timezone) !== minute;
        });
    } catch {
        return false;
    }
}
