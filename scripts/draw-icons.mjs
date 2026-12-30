// Draws the icons of the app from its mark.
// Run: npm i --prefix <folder> @resvg/resvg-js && RESVG=<folder> node scripts/draw-icons.mjs
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { Resvg } = createRequire(`${process.env.RESVG}/`)('@resvg/resvg-js');

const mark = (line, dot, scale) => `<g transform="translate(512 512) scale(${scale}) translate(-16 -16)" fill="none" stroke-linecap="round">
  <path d="M3 11c2.5 0 3.2 12 6.5 12S13.5 9 16 9s3.200 14 6.500 14S26.500 11 29 11" stroke="${line}" stroke-width="3.6"/><circle cx="16" cy="9" r="2.6" fill="${dot}"/></g>`;
const ground = '<defs><radialGradient id="g" cx=".3" cy=".15" r="1.1"><stop offset="0" stop-color="#17305f"/><stop offset="1" stop-color="#070b14"/></radialGradient></defs>';
const files = {
  'icon.png': [1024, ground + '<rect width="1024" height="1024" fill="url(#g)"/>' + mark('#4a88ff', '#ffffff', 23)],
  'splash-icon.png': [512, mark('#4a88ff', '#ffffff', 26)],
  'android-icon-foreground.png': [1024, mark('#4a88ff', '#ffffff', 16)],
  'android-icon-monochrome.png': [1024, mark('#ffffff', '#ffffff', 16)],
};
for (const [name, [size, body]] of Object.entries(files)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${body}</svg>`;
  writeFileSync(new URL(`../assets/${name}`, import.meta.url), new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng());
  console.log(name);
}
