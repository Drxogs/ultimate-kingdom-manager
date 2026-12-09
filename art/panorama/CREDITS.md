# Panorama art

Pixel art for the Settlements tab panorama. Generated with PixelLab (an AI pixel-art tool) for Drxogs and picked, trimmed and arranged by Claude. Every sprite is cropped to its drawing (no empty edges), so it stands on the bottom of its file. The wall tiles were cut to repeat seamlessly, the stage 2 wall tower was made by shortening the citadel tower, the plains sky was cleaned by hand, and the river strip (`water.png`) was drawn in code.

Scale: one pixel of art is one pixel of the 576 × 120 panorama canvas; the ground line is at y 92. Buildings stand on the bottom edge of their file.

- `bg-{terrain}.png`: backgrounds, 576 × 120, opaque
- `water.png`: river strip, 576 × 24, laid over the bottom of the background
- `{track}-{stage}.png`: the ten track buildings, stages 0 to 3
- `{track}-pinnacle.png`, `walls-pinnacle.png`: the landmarks
- `homes-{stage}-{a..f}.png`: houses the town's rows are built from (stage 0 has one hut)
- `walls-{stage}-tile.png`, plus towers, end caps and the keep

## Using your own art

In Module Settings, set **Panorama art folder** to a folder of your own images. Any image named like one of these files (any of png, webp, jpg, gif, avif or svg, any letter case) replaces it, and anything you don't supply stays pixel art, so you can swap one building or the lot.

- Draw at any whole multiple of the 576 × 120 grid. **Panorama art scale** on Auto works the multiple out from your backgrounds (a 2304 × 480 background is 4); set it yourself if you only replace buildings.
- A replacement's size on the grid is its own size divided by the scale, so a 120 × 160 building at scale 4 stands 30 × 40, much bigger than our stage 2 buildings. Keep to roughly the sizes of the files here if you want the layout to look like ours.
- Buildings stand on the bottom edge of their image, so crop off empty space below them.
- Backgrounds always fill the frame and the river always runs across it, whatever their size.
- Your images are drawn smoothly, not pixelated.
- New files are picked up when you change the setting, and whenever the GM opens the Kingdom Manager.
