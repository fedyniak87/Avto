#!/bin/bash
# Збірка тестового APK. Потрібні: apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
# KEY = файл ключа підпису (створюється, якщо його немає); у репозиторій ключ не кладемо
set -e; cd "$(dirname "$0")"; J=/usr/lib/android-sdk/platforms/android-23/android.jar; O=${OUT:-/tmp/odo-apk}; K=${KEY:-$O/test.jks}; rm -rf $O/c; mkdir -p $O/c
aapt package -f -M AndroidManifest.xml -S res -A assets -I $J -0 arsc -F $O/u.apk
javac -nowarn -source 8 -target 8 -bootclasspath $J -encoding UTF-8 -d $O/c src/ua/odo/app/*.java
dalvik-exchange --dex --min-sdk-version=24 --output=$O/classes.dex $O/c
(cd $O && aapt add u.apk classes.dex >/dev/null); zipalign -f 4 $O/u.apk $O/a.apk
[ -f $K ] || keytool -genkeypair -keystore $K -storepass odotest -keypass odotest -alias odo -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Odo test"
apksigner sign --ks $K --ks-pass pass:odotest --min-sdk-version 24 --out $O/Odo-test.apk $O/a.apk; echo $O/Odo-test.apk
