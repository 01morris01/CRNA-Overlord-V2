"""Generate OBJECTS.json listing from Z-Anatomy Startup.blend.
   blender-run Startup.blend --python tools/zanatomy_list_objects.py -- OBJECTS.json"""
import bpy, json, sys
out = sys.argv[sys.argv.index('--') + 1]
objs = []
for o in bpy.data.objects:
    objs.append({
        'name': o.name,
        'type': o.type,
        'cols': [c.name for c in o.users_collection],
        'verts': len(o.data.vertices) if hasattr(o, 'data') and hasattr(o.data, 'vertices') else 0
    })
json.dump(objs, open(out, 'w'), indent=1)
print(f"WROTE {len(objs)} objects to {out}")
