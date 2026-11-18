"""Broad search for any Startup.blend on this machine."""
import os, pathlib

roots = [
    pathlib.Path.home() / 'Developer',
    pathlib.Path.home() / 'Documents',
    pathlib.Path.home() / 'Downloads',
    pathlib.Path('/Volumes'),
]

for root in roots:
    if not root.exists():
        continue
    for dirpath, dirnames, filenames in os.walk(str(root)):
        if 'Startup.blend' in filenames:
            print(os.path.join(dirpath, 'Startup.blend'))
        # Don't recurse into hidden dirs or node_modules
        dirnames[:] = [d for d in dirnames if not d.startswith('.') and d != 'node_modules']
