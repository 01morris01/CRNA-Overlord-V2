"""Find Z-Anatomy Startup.blend and generate OBJECTS.json."""
import pathlib, sys
home = pathlib.Path.home()
candidates = list(home.glob("**/Z-Anatomy*/Startup.blend")) + list(home.glob("**/Z_Anatomy*/Startup.blend")) + list(home.glob("**/zanatomy*/Startup.blend"))
if candidates:
    print(str(candidates[0]))
else:
    print("NOT_FOUND")
