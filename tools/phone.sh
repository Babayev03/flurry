#!/bin/sh
# Builds Flurry and installs it on a connected iPhone.
#   TEAM=<Apple team id> DEVICE=<udid> tools/phone.sh
set -e
cd "$(dirname "$0")/.."
BUILD="${BUILD:-build}"
[ -d ios/Pods ] || npx expo prebuild -p ios
cd ios
xcodebuild -workspace Flurry.xcworkspace -scheme Flurry -configuration Release -destination 'generic/platform=iOS' \
  -derivedDataPath "$BUILD" -allowProvisioningUpdates DEVELOPMENT_TEAM="$TEAM" CODE_SIGN_STYLE=Automatic COMPILER_INDEX_STORE_ENABLE=NO -quiet
xcrun devicectl device install app --device "$DEVICE" "$BUILD/Build/Products/Release-iphoneos/Flurry.app"
