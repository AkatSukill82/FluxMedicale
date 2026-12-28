/**
 * Textes trop pâles et fonds restés clairs, mesurés dans la page affichée.
 * Une feuille à imprimer (`.papier`) est blanche : son texte se mesure sur ce blanc.
 */
export const unreadable = (page) => page.evaluate(() => {
  const parse = (color) => {
    const values = /\(([^)]+)\)/.exec(color)?.[1].replace('srgb ', '').split(/[ ,/]+/).filter(Boolean).map(Number);
    if (!values) return null;
    const [r, g, b] = color.startsWith('color') ? values.map((value) => value * 255) : values;
    return [r, g, b, values[3] ?? 1];
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const light = (color) => color.slice(0, 3)
    .map((value) => (value / 255 <= 0.03928 ? value / 3294.6 : ((value / 255 + 0.055) / 1.055) ** 2.4))
    .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  const ground = (element) => {
    const layers = [];
    for (let node = element; node; node = node.parentElement) {
      const { backgroundImage, backgroundColor } = getComputedStyle(node);
      const solid = (/gradient/.test(backgroundImage) ? backgroundImage.match(/rgba?\([^)]+\)/g) || [] : []).map(parse).find((color) => color[3] > 0.5);
      if (solid) { layers.push(solid); break; }
      const color = parse(backgroundColor);
      if (color?.[3]) layers.push(color);
      if (color?.[3] === 1) break;
      if (node.matches('.papier')) { layers.push([255, 255, 255, 1]); break; }
    }
    return layers.reverse().reduce((under, layer) => over(layer, under), [255, 255, 255, 1]);
  };
  const isDark = document.documentElement.classList.contains('dark');
  const problems = new Set();
  for (const element of document.querySelectorAll('body *')) {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    if (box.width < 2 || box.height < 2 || style.visibility === 'hidden' || Number(style.opacity) < 0.5) continue;
    if (element.closest('[disabled], [aria-disabled=true], .sr-only')) continue;
    const name = `« ${(element.innerText || element.tagName).trim().slice(0, 30)} » (${String(element.getAttribute('class')).slice(0, 80)})`;
    if ([...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim())) {
      const under = ground(element);
      const ink = parse(element.closest('svg') ? style.fill : style.color);
      const size = parseFloat(style.fontSize);
      const isBig = size >= 24 || (size >= 18.5 && Number(style.fontWeight) >= 600);
      const value = ink && contrast(over(ink, under), under);
      if (ink && value < (isBig ? 3 : 4.4)) problems.add(`texte à ${value.toFixed(1)} : ${name}`);
    }
    const own = parse(style.backgroundColor);
    if (isDark && own?.[3] > 0.6 && light(own) > 0.45 && box.width * box.height > 900 && !element.closest('.papier') && !element.matches('.bg-papier')) {
      problems.add(`fond clair : ${name}`);
    }
  }
  return [...problems];
});
