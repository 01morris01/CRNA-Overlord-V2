# Figure Labels Implementation

Implementation of labeled nerves on the atrium's sectioned figure.

## Summary

The atrium's standing figure now supports individual nerve identification with hover tooltips and optional floating labels for the 12 longest nerves. Labels display Z-Anatomy object names with side suffixes converted to "(left)" or "(right)".

## Files Changed

### New Files
- `tools/zanatomy_export_figure_named.py` - Blender export script that creates individual nerve meshes
- `tools/figure_labels_check.py` - Playwright test for nerve labels functionality
- `tools/BUILD_FIGURE_NAMED.md` - Build instructions for the named model
- `tools/find_zanatomy.sh` - Helper script to locate Z-Anatomy Startup.blend
- `tools/_find_za_*.py` - Search utilities (temporary, can be removed after build)

### Modified Files
- `world/js/exhibits.js` - Loads named model, implements hover tooltips and label display
- `world/js/places.js` - Adds "Names" toggle chip to atrium panel with updated honest-state text
- `docs/overlord-world/ASSET-LEDGER.md` - Documents the new figure-zanatomy-named.glb asset

## Building the Named Model

The named model file (`assets/models/figure/figure-zanatomy-named.glb`) is **not included in this commit** because it requires the Z-Anatomy Startup.blend source file, which is not in the repository.

To build it:

1. Download Z-Anatomy: https://github.com/Z-Anatomy/Models-of-human-anatomy
2. Locate Startup.blend or set `ZA_BLEND` environment variable
3. Run:
   ```bash
   blender-run "$ZA_BLEND" --python tools/zanatomy_export_figure_named.py -- assets/models/figure/figure-zanatomy-named.glb
   ```

See `tools/BUILD_FIGURE_NAMED.md` for details.

## Behavior

### Without the Named Model
- Falls back to `figure-zanatomy.glb` (merged nerves)
- Works exactly as before (no labels, no hover)

### With the Named Model
- Individual nerve meshes with Z-Anatomy names
- **Hover**: moving over a nerve highlights it (bright emissive) and shows its name in a tooltip
- **Names toggle**: shows floating labels for the 12 longest nerves with thin leader lines
- Names display the Z-Anatomy object name with `.l` → "(left)" and `.r` → "(right)"

## Testing

Run the figure labels test:
```bash
python3 tools/dev_server.py 8097 &
uv run --with playwright python3 tools/figure_labels_check.py ~/Developer/crna-builds/overlord-figure-labels tools/test-account.example.json 8097
```

The test will report whether the named model is present. If not present, it exits gracefully and the feature simply won't activate.

## Honest State

The atrium panel's honest-state text has been updated:
- **Works**: "hovering a nerve shows its name; the Names toggle shows floating labels for the 12 longest nerves"
- **Not**: "Nerve names are from the Z-Anatomy atlas object names, not checked against a textbook."

The fine print states: "Nerve names are the atlas's own; side suffixes are displayed as '(left)' or '(right)'."

## Technical Details

- **Nerve selection**: The 12 longest nerves are selected by bounding box diagonal (proxy for curve length)
- **Triangle budget**: 90k triangles total for all nerves (decimated proportionally if needed)
- **File size target**: <2.5 MB (Draco compressed)
- **Hover**: Uses `world.onHover` callback with raycasting
- **Labels**: THREE.Sprite with canvas texture; leader lines are THREE.Line
- **No anatomy invented**: Every label string comes directly from the model's mesh names

## Attribution

Model: Z-Anatomy (CC BY-SA 4.0), from BodyParts3D (CC BY-SA 2.1 Japan)
Names: Z-Anatomy object names, unmodified except for side suffix display
