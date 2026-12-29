/** El color de un evento o de un recurso: un token de kore-ui o un color CSS. */
const TOKEN = /^(?:primary|secondary|accent|success|warning|destructive|info|muted|chart-[1-8])$/;
const COLOR = /^(?:#[\da-f]{3,8}|(?:rgba?|hsla?|oklch|oklab|lab|lch)\([\da-z.,%\s/+-]+\)|[a-z]+)$/i;

/** Lo demás se descarta: acaba en un `style`. */
export function cssColor(color: string | null | undefined): string | null {
    const text = color?.trim();
    if (!text) return null;
    // `--kore-muted` es un fondo: un evento de ese color no se vería.
    if (TOKEN.test(text)) return text === 'muted' ? 'var(--kore-muted-fg)' : `var(--kore-${text})`;
    return COLOR.test(text) ? text : null;
}

/** Lo que parece un color puede no serlo: `rojo`, `#12345`. Eso solo lo sabe el navegador. */
export function isKnownColor(color: string): boolean {
    const css = cssColor(color);
    return !css || css.startsWith('var(') || typeof CSS === 'undefined' || !CSS.supports || CSS.supports('color', css);
}

export function colorStyle(color: string | null | undefined): Record<string, string> | undefined {
    const css = cssColor(color);
    return css ? { '--kore-event': css } : undefined;
}

/** Una dirección relativa, web, de correo o de teléfono. `javascript:` no. */
export function safeUrl(url: string | null | undefined): string | undefined {
    if (!url) return undefined;
    // El navegador se salta los espacios y los caracteres de control: `java\nscript:` también vale.
    const scheme = /^([a-z][a-z\d+.-]*):/i.exec(url.replace(/[\u0000-\u0020]/g, ''))?.[1];
    return !scheme || /^(?:https?|mailto|tel)$/i.test(scheme) ? url : undefined;
}
