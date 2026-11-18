#!/usr/bin/env bash
# find_zanatomy.sh: Locate the Z-Anatomy Startup.blend file and set ZA_BLEND environment variable
# Usage: source tools/find_zanatomy.sh

CANDIDATES=(
    "$HOME/Library/Application Support/Blender/"*"/scripts/startup/Z-Anatomy/"*"/Startup.blend"
    "$HOME/Documents/Z-Anatomy/"*"/Startup.blend"
    "$HOME/Downloads/Z-Anatomy/"*"/Startup.blend"
    "$HOME/Developer/overlord-asset-sources/Z-Anatomy/"*"/Startup.blend"
    "$HOME/Developer/Z-Anatomy/"*"/Startup.blend"
)

for candidate in "${CANDIDATES[@]}"; do
    if [ -f "$candidate" ]; then
        export ZA_BLEND="$candidate"
        echo "Found Z-Anatomy at: $ZA_BLEND"
        exit 0
    fi
done

echo "Z-Anatomy Startup.blend not found. Please set ZA_BLEND manually:"
echo "  export ZA_BLEND='/path/to/Z-Anatomy/.../Startup.blend'"
echo ""
echo "Download Z-Anatomy from: https://github.com/Z-Anatomy/Models-of-human-anatomy"
exit 1
