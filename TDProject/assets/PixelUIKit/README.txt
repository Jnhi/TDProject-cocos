PIXEL UI KIT
============
192 sprites: 5 themed widget sets, 48 buttons, 4 bar fills and 49 icons.
All sprites are PNG with transparency, drawn on a 1px grid (icons are 16x16).

Unity import settings
---------------------
Filter Mode: Point (no filter) | Compression: None | Pixels Per Unit: 16
These settings and the 9-slice borders below are already applied in this package.
On your Canvas Scaler, set Reference Pixels Per Unit to 16 so sliced borders keep their pixel size.

9-slice borders (Sprite Editor > Border, in pixels: L / B / R / T)
  panel.png           6 / 6 / 6 / 6
  panel_header.png    4 / 4 / 4 / 4
  tooltip.png         4 / 4 / 4 / 4
  bar_frame.png       3 / 3 / 3 / 3
  slider_track.png    3 / 2 / 3 / 2
  scrollbar_*.png     3 / 3 / 3 / 3
  button_*.png        4 / 5 / 4 / 4
  tab_*.png           4 / 2 / 4 / 4
bar_fill_*.png fits the 60x6 interior of bar_frame.png; use Image Type: Filled (Horizontal).

Folders
-------
Sprites/<Theme>/   panel, header, tooltip, slots, bar frame, slider, scrollbar,
                   checkbox, radio, toggle, tabs  (Stone, Wood, Royal, Forest, Night)
Sprites/Buttons/   6 colours x 4 states (normal, hover, pressed, disabled), wide and square
Sprites/Bars/      bar fills: red, blue, green, gold
Sprites/Icons/     49 icons, 16x16
Sprites/Sheets/    all icons on one sheet (8 columns, 16px cells)
Demo/Demo.unity    example scene showing the kit laid out on a Canvas

This package contains content generated with AI assistance.

Using the sprites in other engines
----------------------------------
Godot: select the PNGs, Import tab > Preset "2D Pixel", or set Texture Filter to Nearest on your nodes.
GameMaker / RPG Maker / Pygame / others: the PNGs work as they are. Scale by whole numbers
(2x, 3x, 4x) and turn off smoothing or filtering to keep the pixels sharp.
Unity: import the .unitypackage instead; import settings and a demo scene are included.
