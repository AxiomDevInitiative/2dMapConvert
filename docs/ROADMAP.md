# Roadmap

## Phase 0 — Scaffold
- [x] Repository structure
- [x] Minimal responsive shell

## Phase 1 — Floorplan input and reconstruction
- [x] Upload image
- [x] Image preprocessing controls
- [x] Connected-area test visualization (experimental)
- [ ] Wall/floor classification
- [ ] 2D reconstruction preview
- [ ] Manual correction tools
- [ ] Noise cleanup

## Phase 2 — 3D blockout
- [ ] Wall extrusion
- [ ] Floor generation
- [ ] Door openings
- [ ] Optional ceiling
- [ ] Lightweight geometry optimization

## Phase 3 — 3D preview
- [ ] Three.js scene
- [ ] Orbit/zoom/pan controls
- [ ] Mobile-friendly performance settings

## Phase 4 — Export
- [ ] GLB export
- [ ] Export options and validation

## Phase 2 — Wall-mask cleanup experiment
- [x] Black connected-component speckle filtering with adjustable minimum size
- [x] Cleaned black mask preview
- [x] Region analysis now uses cleaned mask
- [x] Mobile-optimized bounded cleanup flood-fill
- [x] Rough sampled black-line thickness estimate
- [x] Experimental horizontal/vertical straight-run candidate detection overlay
- [x] Group nearby parallel scan runs into merged segment candidates
- [x] Filter candidate lines by repeated scanline support
- [x] Visualize candidate confidence by repeat support
- [ ] Detect wall centerlines / thickness
- [x] Experimental collinear segment consolidation preview (small gaps bridged for visualization only)\n- [ ] Vectorize wall segments
- [ ] Editable 2D reconstruction
- [ ] Manual wall/floor correction
