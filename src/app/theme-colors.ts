import tokens from '../../design/tokens.json';

/** A color token by name, for the places CSS variables do not reach (manifest, theme-color). */
export function themeColor(name: 'ink' | 'paper', theme: 'light' | 'dark'): string {
  const token = tokens.color.tokens.find((entry) => entry.name === name);
  if (!token) throw new Error(`Unknown color token: ${name}`);
  return token.value[theme];
}
