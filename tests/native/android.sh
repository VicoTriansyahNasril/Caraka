#!/bin/zsh
# Menguji aplikasi Android di emulator sementara (Android 15). Emulator dan HP lain tidak disentuh.
# Jalankan `npm run sync` dulu. Argumen pertama (boleh kosong): hanya tes yang judulnya cocok. Log dan tangkapan layar ada di /tmp/caraka-android.
set -eo pipefail
ROOT=${0:A:h}/../..; W=/tmp/caraka-android
export ANDROID_HOME=${ANDROID_HOME:-~/Library/Android/sdk} JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home # wajib 21
ADB=$ANDROID_HOME/platform-tools/adb
# PAKAI=1: memakai satu emulator atau HP yang sudah menyala. Isi Download/Caraka dan pengaturan Caraka di sana akan terhapus.
if [[ -z $PAKAI ]] && $ADB devices | sed 1d | grep -q .; then echo "Tutup perangkat Android lain dulu, atau jalankan dengan PAKAI=1 untuk memakainya (isi Download/Caraka di sana akan terhapus)."; exit 1; fi
rm -rf $W; mkdir -p $W/avd $W/layar
export ANDROID_AVD_HOME=$W/avd

(cd $ROOT/android && ./gradlew assembleDebug --max-workers=2 --no-daemon --console=plain) > $W/build.log 2>&1 || { tail -20 $W/build.log; exit 1 }
if [[ -z $PAKAI ]]; then
echo no | $ANDROID_HOME/cmdline-tools/latest/bin/avdmanager create avd -n caraka-uji -k "system-images;android-35;google_apis;arm64-v8a" -d pixel_6 > /dev/null
sed -i '' -e '/^hw.keyboard *=/d' -e '/^hw.ramSize *=/d' $W/avd/caraka-uji.avd/config.ini
print "hw.keyboard=no\nhw.ramSize=2560M\nhw.camera.back=emulated" >> $W/avd/caraka-uji.avd/config.ini
$ANDROID_HOME/emulator/emulator -avd caraka-uji -no-window -no-audio -no-snapshot -no-boot-anim > $W/emulator.log 2>&1 &
E=$!
trap 'kill $E 2>/dev/null; wait $E 2>/dev/null; rm -rf $W/avd' EXIT
for i in {1..90}; do [[ $($ADB shell getprop sys.boot_completed 2>/dev/null) == 1* ]] && break; sleep 2; done
sleep 30
fi
$ADB install -r $ROOT/android/app/build/outputs/apk/debug/app-debug.apk
cd $ROOT; SHOTS=$W/layar npx playwright test -c tests/native/playwright.config.ts ${1:+-g "$1"} > $W/tes.log 2>&1 && KODE=0 || KODE=1
grep -E "✓|✘|^ +[0-9]+ (passed|failed|flaky|skipped)|Error:" $W/tes.log
exit $KODE
