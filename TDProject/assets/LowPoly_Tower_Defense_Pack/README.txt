LOW POLY TOWER DEFENSE PACK  -  v1.0
====================================

46 game-ready low poly models for tower defense games: 4 towers with
3 upgrade levels each, 8 ANIMATED enemies, animated towers, projectiles,
modular path tiles, a spawn portal, a castle to defend and nature props.
Flat colors, no textures, 12,248 triangles in total. Same style and 2 m grid as the Low Poly Dungeon
and Tavern packs.


CONTENTS
--------
Towers (each fits one 2 x 2 m tile)
  SM_Tower_Archer_L1 / L2 / L3   + child "_Archer" (rotate it to aim)
  SM_Tower_Cannon_L1 / L2 / L3   + child "_Head" (rotating turret) > "_Barrel"
  SM_Tower_Mage_L1 / L2 / L3     + child "_Crystal" (spin / bob it)
  SM_Tower_Frost_L1 / L2 / L3    + child "_Crystals" (L3 also "_Shards")
  SM_Tower_Plot                  empty build spot

Enemies (animated, see ANIMATIONS below)
  SM_Enemy_Slime, SM_Enemy_Goblin, SM_Enemy_Orc, SM_Enemy_Skeleton,
  SM_Enemy_Bat (flying, raise it in your engine), SM_Enemy_Spider,
  SM_Enemy_Wolf, SM_Enemy_Golem (boss)

Projectiles & pickups (pivot at the centre, projectiles point along -Y)
  SM_Proj_Arrow, SM_Proj_Cannonball, SM_Proj_Bomb, SM_Proj_Magic_Orb,
  SM_Proj_Ice_Shard, SM_Coin, SM_Gem

Map (2 x 2 m tiles, top surface at height 0)
  SM_Tile_Grass, SM_Tile_Path_Straight, SM_Tile_Path_Corner,
  SM_Tile_Path_T, SM_Tile_Path_Cross, SM_Tile_Path_End,
  SM_Spawn_Portal, SM_Castle_Keep

Nature
  SM_Tree_Pine, SM_Tree_Round, SM_Bush, SM_Rock_Large, SM_Rock_Small,
  SM_Fence (2 m), SM_Signpost, SM_Stump, SM_Grass_Flowers,
  SM_Crystal_Cluster


FILES
-----
  FBX/     one .fbx per model (Unity, Unreal, most engines)
  GLB/     one .glb per model (Godot, three.js, web)
  Source/  td_pack.blend (Blender 5.2, includes the demo map scene)
  Preview/ promo renders


ANIMATIONS
----------
Enemies are built from separate body parts (head, body, arms, legs,
wings...) linked in a hierarchy under an empty root object. The parts are
animated with keyframes, so no skinning or bones are needed. This imports
cleanly into Unity, Unreal and Godot, and you can still move and rotate the
root object freely from code.

  Enemy clips (all 8 enemies, 30 fps)
    Idle     frames   1 -  41   loop
    Walk     frames  51 -  83   loop  (the bat flies)
    Attack   frames  91 - 115
    Hit      frames 121 - 133
    Death    frames 141 - 171   ends lying on the ground

  Tower clips
    Archer   Idle 1 - 41 (loop),  Attack 51 - 75
    Cannon   Fire 1 - 21          (barrel recoil)
    Mage     Idle 1 - 61 (loop, crystal spins),  Attack 71 - 91
    Frost    Idle 1 - 61 (loop),  Attack 71 - 91

  GLB files contain one named animation per clip (Idle, Walk, ...).
  FBX files contain one take with all clips on the timeline. In Unity,
  split it into clips with the frame ranges above (Model import settings >
  Animation tab > add clips, set Start / End).

TECH NOTES
----------
- Real-world scale, 1 unit = 1 meter.
- Pivot at the bottom centre of every model (projectiles and pickups
  noted above).
- Front of every model faces -Y in Blender (the Blender "Front" view).
- Turret heads, archers, mage crystals and frost shards are separate child
  objects, so you can rotate them in code (for example to aim at an enemy).
  Their pivot sits on the rotation point.
- Flat shaded, shared flat-color materials. Recolor by editing them.
- Crystals, portal, eyes and lava use emissive materials.


HOW IT WAS MADE
---------------
The models were built in Blender with AI-assisted Python scripting
(geometry created by code; no AI image or 3D generators were used).


LICENSE
-------
See LICENSE.txt. In short: use in any personal or commercial project,
credit not required. Do not resell or redistribute the models themselves.
