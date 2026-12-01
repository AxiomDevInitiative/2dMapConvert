# Architecture Notes

The tool is designed as a browser-first, mobile-friendly workflow.

## Planned pipeline

`Image Input → Image Processing → 2D Reconstruction → Geometry Generation → 3D Preview → Export`

## Design goals
- Keep processing and rendering lightweight for mobile devices.
- Favor orthogonal wall segments and simple geometry.
- Separate the reconstructed 2D map data from the 3D renderer.
- Allow users to scale the exported model inside their game engine.
- Make ambiguous image regions reviewable instead of guessing silently.
