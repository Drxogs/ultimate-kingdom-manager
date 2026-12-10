import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { renderPanorama, pxSprite } = await import(`${R}/apps/panorama.js`);
const { spriteName, artScale, artSize } = await import(`${R}/apps/panorama-custom.js`);

ok(spriteName("worlds/x/art/Faith-2.webp") === "faith-2" && spriteName("bg-forest.png") === "bg-forest" && spriteName("homes-1-c.PNG") === "homes-1-c", "file names map to sprites, any case or image type");
ok(spriteName("notes.txt") === null && spriteName("dragon.png") === null && spriteName("faith-9.png") === null, "other files are ignored");

const town = { id: "t", tracks: { homes: 1, faith: 2 } };
const before = renderPanorama(town, { terrain: "forest" });
ok(!before.includes("ukm-px-custom") && artScale() === 1, "no folder: pixel art, scale 1");

env.settings.set("artFound", { "bg-forest": { src: "worlds/w/art/bg-forest.webp", w: 2304, h: 480 }, "faith-2": { src: "worlds/w/art/it's faith-2.png", w: 120, h: 160 } });
env.settings.set("artScale", 0);
ok(artScale() === 4, "auto scale from a 2304-wide background is 4");
ok(JSON.stringify(artSize("faith-2")) === "[29,39]", "on Auto a 120 × 160 building takes the height of the art it replaces (39), keeping its shape");
env.settings.set("artFound", { ...env.settings.get("artFound"), "faith-1": { src: "worlds/w/art/demon.png", w: 1600, h: 1600 } });
ok(JSON.stringify(artSize("faith-1")) === "[28,28]", "a huge 1600 × 1600 picture comes out church-sized, not 400 tall");
env.settings.set("artScale", 4);
ok(artSize("faith-1")[1] <= 110 && JSON.stringify(artSize("faith-2")) === "[30,40]", "with a scale set by hand: image ÷ scale, but never taller than the panorama");
env.settings.set("artScale", 0);
const after = renderPanorama(town, { terrain: "forest" });
ok(after.includes("worlds/w/art/bg-forest.webp") && after.includes("ukm-px-custom"), "the GM's background is used");
ok(after.includes("it%27s faith-2.png") && !after.includes("it's faith-2"), "a quote in a file name can't break the page");
ok(after.includes("/art/panorama/homes-1-"), "anything the GM didn't supply stays pixel art");
const bg = pxSprite("bg-forest", 0, 120, { width: 576, height: 120 });
ok(bg.includes("width:100%") && bg.includes("height:100%"), "a background always fills the frame");
env.settings.set("artScale", 2);
ok(artScale() === 2 && JSON.stringify(artSize("faith-2")) === "[60,80]", "a scale set by hand wins over auto");
env.settings.set("artFound", {});

const { folderTargets } = await import(`${R}/apps/panorama-custom.js`);
const forgeFP = { parse: (p) => (p.startsWith("https://assets.forge-vtt.com/") ? { source: "forgevtt", current: p.split("/").slice(4).join("/"), bucket: null } : { source: "data", current: p }) };
const t1 = folderTargets("https://assets.forge-vtt.com/abc123/ukm-art", forgeFP);
ok(t1[0].source === "forgevtt" && t1[0].path === "ukm-art", "a Forge Assets Library address is read as the forgevtt source and its folder");
const t2 = folderTargets("https://assets.forge-vtt.com/abc123/my art/ukm", {});
ok(t2.some((t) => t.source === "forgevtt" && t.path === "my art/ukm"), "even without Foundry's parser, a Forge address is understood");
const t3 = folderTargets("worlds/kingmaker/ukm-art", { parse: () => ({ source: "data", current: "worlds/kingmaker/ukm-art" }) });
ok(t3[0].source === "data" && t3[0].path === "worlds/kingmaker/ukm-art", "an ordinary Data folder stays as it is");
ok(spriteName("https://assets.forge-vtt.com/abc/ukm-art/bg-plains.png.png") === "bg-plains" && spriteName("Faith-1.PNG.webp") === "faith-1", "a doubled extension (Windows hides them) still matches");
