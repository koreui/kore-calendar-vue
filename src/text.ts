/** `replaceText('+:count más', { count: 3 })`. */
export const replaceText = (text: string, values: Record<string, string | number>): string =>
    text.replace(/:([a-z_]+)/gi, (whole, key: string) => (key in values ? String(values[key]) : whole));
