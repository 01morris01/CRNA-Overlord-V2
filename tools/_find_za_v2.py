"""Quick Z-Anatomy locator - scans a few specific directories."""
import os, pathlib

def look(root):
    root = pathlib.Path(root).expanduser()
    if not root.exists():
        return None
    for dirpath, dirnames, filenames in os.walk(str(root)):
        if 'Startup.blend' in filenames:
            return pathlib.Path(dirpath) / 'Startup.blend'
        dirnames[:] = [d for d in dirnames if not d.startswith('.')]
    return None

for path in ['~/Library/Application Support/Blender', '~/Documents']:
    r = look(path)
    if r:
        print(str(r))
        break
else:
    print('NOT_FOUND')
