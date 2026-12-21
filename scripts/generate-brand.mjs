import sharp from "sharp";
import { mkdirSync } from "node:fs";

const BG = "#06101f";
const GREEN = "#16c784";

// Logo "A." desenhada em uma área de 1024x1024 (dentro da zona segura do ícone adaptativo)
const glyph = `
  <circle cx="512" cy="512" r="236" fill="none" stroke="${GREEN}" stroke-width="34"/>
  <path fill="#ffffff" fill-rule="evenodd"
    d="M512 330 L640 690 H580 L556 620 H468 L444 690 H384 Z M512 450 L486 556 H538 Z"/>
  <circle cx="668" cy="690" r="24" fill="${GREEN}"/>
`;

const svg = (w, h, inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`;

async function save(name, w, h, inner) {
  await sharp(Buffer.from(svg(w, h, inner))).png().toFile(`assets/${name}`);
  console.log("Gerado assets/" + name);
}

mkdirSync("assets", { recursive: true });

const rect = (w, h) => `<rect width="${w}" height="${h}" fill="${BG}"/>`;
const splashLogo = `<g transform="translate(854 854)">${glyph}</g>`;

await save("icon-only.png", 1024, 1024,
  rect(1024, 1024) + `<g transform="translate(-77 -77) scale(1.15)">${glyph}</g>`);
await save("icon-foreground.png", 1024, 1024, glyph);
await save("icon-background.png", 1024, 1024, rect(1024, 1024));
await save("splash.png", 2732, 2732, rect(2732, 2732) + splashLogo);
await save("splash-dark.png", 2732, 2732, rect(2732, 2732) + splashLogo);
