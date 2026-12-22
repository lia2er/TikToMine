#!/usr/bin/env bash
# Builds a self-contained AppImage (Node.js included) for Linux.
#
#   ./packaging/build-appimage.sh            # for this machine's CPU
#   ./packaging/build-appimage.sh x86_64
#   ./packaging/build-appimage.sh aarch64    # e.g. Raspberry Pi 4/5 with a 64-bit OS
#
# Needs: bash, curl, tar, xz, node and npm (only to build; the AppImage brings its own Node.js). Output goes to dist/.
# NODE_VERSION=v24.11.0 overrides the bundled Node.js (default: newest LTS).
set -euo pipefail

ARCH="${1:-$(uname -m)}"
case "$ARCH" in
  x86_64|amd64) ARCH=x86_64; NODE_ARCH=x64 ;;
  aarch64|arm64) ARCH=aarch64; NODE_ARCH=arm64 ;;
  *) echo "Unsupported architecture: $ARCH (use x86_64 or aarch64)" >&2; exit 1 ;;
esac
HOST_ARCH="$(uname -m)"
case "$HOST_ARCH" in amd64) HOST_ARCH=x86_64 ;; arm64) HOST_ARCH=aarch64 ;; esac

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PKG="$ROOT/packaging"
BUILD="$ROOT/build"
CACHE="$BUILD/cache"
APPDIR="$BUILD/AppDir-$ARCH"
DIST="$ROOT/dist"
mkdir -p "$CACHE" "$DIST"

VERSION="$(node -p "require('$ROOT/package.json').version")"

if [ -z "${NODE_VERSION:-}" ]; then
  NODE_VERSION="$(curl -fsSL https://nodejs.org/dist/index.json \
    | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).find(v=>v.lts).version))")"
fi
echo "==> tiktok-mc-bridge $VERSION, $ARCH, Node.js $NODE_VERSION"

# 1. Node.js, checked against the official SHA-256 list
NODE_TAR="node-$NODE_VERSION-linux-$NODE_ARCH.tar.xz"
if [ ! -f "$CACHE/$NODE_TAR" ]; then
  curl -fL --retry 3 -o "$CACHE/$NODE_TAR.part" "https://nodejs.org/dist/$NODE_VERSION/$NODE_TAR"
  mv "$CACHE/$NODE_TAR.part" "$CACHE/$NODE_TAR"
fi
curl -fsSL "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt" | grep " $NODE_TAR\$" > "$CACHE/$NODE_TAR.sha256"
(cd "$CACHE" && sha256sum -c "$NODE_TAR.sha256")

# 2. appimagetool (for this machine) and the AppImage runtime (for the target CPU)
TOOL="$CACHE/appimagetool-$HOST_ARCH.AppImage"
if [ ! -f "$TOOL" ]; then
  curl -fL --retry 3 -o "$TOOL" "https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-$HOST_ARCH.AppImage"
  chmod +x "$TOOL"
fi
RUNTIME="$CACHE/runtime-$ARCH"
if [ ! -f "$RUNTIME" ]; then
  curl -fL --retry 3 -o "$RUNTIME" "https://github.com/AppImage/type2-runtime/releases/download/continuous/runtime-$ARCH"
fi

# 3. AppDir
rm -rf "$APPDIR"
APP="$APPDIR/usr/lib/tiktok-mc-bridge"
mkdir -p "$APPDIR/usr/bin" "$APP"
tar -xJf "$CACHE/$NODE_TAR" -C "$BUILD" "node-$NODE_VERSION-linux-$NODE_ARCH/bin/node" "node-$NODE_VERSION-linux-$NODE_ARCH/LICENSE"
mv "$BUILD/node-$NODE_VERSION-linux-$NODE_ARCH/bin/node" "$APPDIR/usr/bin/node"
mv "$BUILD/node-$NODE_VERSION-linux-$NODE_ARCH/LICENSE" "$APPDIR/usr/bin/node.LICENSE"
rm -rf "$BUILD/node-$NODE_VERSION-linux-$NODE_ARCH"

cp -r "$ROOT/src" "$ROOT/public" "$APP/"
cp "$ROOT/package.json" "$ROOT/package-lock.json" "$ROOT/config.example.yml" "$ROOT/config.example.uk.yml" \
   "$ROOT/README.md" "$ROOT/README.uk.md" "$APP/"
# Pure JavaScript dependencies: the same files work on every CPU.
(cd "$APP" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error)
# Trim files that are only useful for development.
find "$APP/node_modules" \( -name '*.d.ts' -o -name '*.d.ts.map' -o -name '*.js.map' -o -name '*.md' -o -name '*.ts' \) -type f -delete
find "$APP/node_modules" -type d \( -name test -o -name tests -o -name docs -o -name example -o -name examples \) -prune -exec rm -rf {} +

install -m 755 "$PKG/AppRun" "$APPDIR/AppRun"
cp "$PKG/tiktok-mc-bridge.desktop" "$PKG/tiktok-mc-bridge.png" "$APPDIR/"
ln -sf tiktok-mc-bridge.png "$APPDIR/.DirIcon"

# 4. Pack. APPIMAGE_EXTRACT_AND_RUN lets appimagetool run where FUSE isn't available (containers, CI).
OUT="$DIST/TikTok-Minecraft-Bridge-$VERSION-$ARCH.AppImage"
rm -f "$OUT"
ARCH="$ARCH" APPIMAGE_EXTRACT_AND_RUN=1 "$TOOL" --no-appstream --runtime-file "$RUNTIME" "$APPDIR" "$OUT"
chmod +x "$OUT"
echo "==> Built $OUT ($(du -h "$OUT" | cut -f1))"
