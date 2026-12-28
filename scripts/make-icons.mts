// Draws the app icons and the start-up pictures from the logo. Run with: npm run icons
import { mkdirSync } from "node:fs";
import sharp from "sharp"; // comes with Next.js
import { SPLASH, splashFile } from "../lib/splash";

const bars = '<g stroke="#101114" stroke-width="3" stroke-linecap="round"><path d="M8 13v6M13.3 8v16M18.7 11v10M24 14v4"/></g>';
/** round: corner size. size: how much of the tile the bars take, because phones cut the edges off some icons. */
const tile = (round: number, size = 1) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="1024" height="1024"><rect width="32" height="32" rx="${round}" fill="#f6d365"/><g transform="translate(16 16) scale(${size}) translate(-16 -16)">${bars}</g></svg>`,
  );
const png = (svg: Buffer, px: number) => sharp(svg).resize(px, px).png({ compressionLevel: 9 });

mkdirSync("public/icons", { recursive: true });
mkdirSync("public/splash", { recursive: true });
await png(tile(8), 192).toFile("public/icons/192.png");
await png(tile(8), 512).toFile("public/icons/512.png");
await png(tile(0, 0.8), 512).toFile("public/icons/maskable.png");
await png(tile(0, 0.9), 180).toFile("app/apple-icon.png");
for (const screen of SPLASH) {
  const [w, h, ratio] = screen;
  const logo = await png(tile(8), 104 * ratio).toBuffer();
  await sharp({ create: { width: w * ratio, height: h * ratio, channels: 3, background: "#101114" } })
    .composite([{ input: logo }])
    .png({ compressionLevel: 9, palette: true })
    .toFile(`public${splashFile(screen)}`);
}
