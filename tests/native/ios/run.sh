#!/bin/zsh
# Menguji aplikasi iOS di simulator sementara: semua alat, lalu alur layar lewat XCUITest.
# SIM=<udid>: memakai simulator yang sudah menyala. Caraka dan datanya di sana akan terhapus, dan dua foto contoh ditambahkan ke galerinya.
# Jalankan `npm run sync` dulu. Dengan nama tes (misalnya test4Keyboard), hanya tes layar itu yang dijalankan. Log dan tangkapan layar ada di /tmp/caraka-ios.
set -eo pipefail
H=${0:A:h}; ROOT=$H/../../..; W=/tmp/caraka-ios; ID=id.caraka.app
rm -rf $W; mkdir -p $W/shots
if [[ -n $SIM ]]; then U=$SIM; else
U=$(xcrun simctl create caraka-uji "iPhone 17")
trap 'xcrun simctl shutdown $U 2>/dev/null; xcrun simctl delete $U' EXIT
fi

node $H/gen.mjs $W
[[ -n $SIM ]] || xcrun simctl boot $U
xcodebuild -project $ROOT/ios/App/App.xcodeproj -scheme App -configuration Debug -destination "id=$U" -derivedDataPath $W/dd -jobs 3 build > $W/build.log 2>&1 || { grep error: $W/build.log; exit 1 }
xcrun simctl bootstatus $U -b > /dev/null
APP=$W/dd/Build/Products/Debug-iphonesimulator/App.app

FAIL=0
if [[ -z $1 ]]; then
# Salinan aplikasi dengan penggerak tes; aplikasi asli tidak diubah.
cp -R $APP $W/Uji.app
cp $H/driver.js $W/fixtures.js $W/Uji.app/public/
sed -i '' -e 's#<head>#<head><script src="/fixtures.js"></script>#' -e 's#</body>#<script src="/driver.js"></script></body>#' $W/Uji.app/public/index.html
codesign -f -s - $W/Uji.app 2> /dev/null
xcrun simctl install $U $W/Uji.app
xcrun simctl launch $U $ID
D=$(xcrun simctl get_app_container $U $ID data)/Documents/hasil
for i in {1..120}; do grep -q '"done":true' $D/hasil.json 2>/dev/null && break; sleep 3; done
cp -R $D $W/hasil
node $H/verify.mjs $W | tee $W/alat.log || FAIL=1

xcrun simctl uninstall $U $ID
fi
xcrun simctl privacy $U reset all $ID # izin dari putaran sebelumnya masih diingat
xcrun simctl install $U $APP
xcrun simctl addmedia $U $ROOT/tests/sampel/kartu1.jpg # foto terbaru di galeri, dipakai tes pilih foto
xcodebuild test -project $H/xcui/Uji.xcodeproj -scheme Tes -destination "id=$U" -derivedDataPath $W/dd2 -jobs 3 ${1:+-only-testing:Tes/Tes/$1} > $W/layar.log 2>&1 || FAIL=1
grep -E "Test Case.*(passed|failed)|: error:" $W/layar.log
exit $FAIL
