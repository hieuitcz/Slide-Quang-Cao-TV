#!/bin/sh
# Build the debug APK (and run the unit tests) for SlideQuangCaoTV Android TV.
#
# Usage: sh tools/build-apk.sh [--no-tests]
#   The APK lands in dist/SlideQuangCaoTV-AndroidTV-debug.apk.
#
# Requirements: JDK 17 and an Android SDK with platforms;android-34 and
# build-tools;34.0.0. The script looks for them in this order:
#   1. JAVA_HOME / ANDROID_HOME / ANDROID_SDK_ROOT from the environment
#   2. ~/workspace/.android-toolchain (the toolchain this repo was built
#      with on the author's machine: jdk-17 + android-sdk)
#   3. a `java` and an `sdkmanager` on PATH
# If Gradle needs a proxy, export GRADLE_OPTS with the proxy system
# properties, or put them in ~/.gradle/gradle.properties (never in this
# repo's gradle.properties — it is committed).
set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if [ -z "${JAVA_HOME:-}" ]; then
  if [ -d "$HOME/workspace/.android-toolchain/jdk-17" ]; then
    JAVA_HOME="$HOME/workspace/.android-toolchain/jdk-17"
  elif [ -d "$HOME/.android-toolchain/jdk-17" ]; then
    JAVA_HOME="$HOME/.android-toolchain/jdk-17"
  fi
fi
if [ -z "${ANDROID_SDK_ROOT:-}" ]; then
  if [ -n "${ANDROID_HOME:-}" ]; then
    ANDROID_SDK_ROOT="$ANDROID_HOME"
  elif [ -d "$HOME/workspace/.android-toolchain/android-sdk" ]; then
    ANDROID_SDK_ROOT="$HOME/workspace/.android-toolchain/android-sdk"
  elif [ -d "$HOME/.android-toolchain/android-sdk" ]; then
    ANDROID_SDK_ROOT="$HOME/.android-toolchain/android-sdk"
  fi
fi

export JAVA_HOME ANDROID_SDK_ROOT
if [ -n "${JAVA_HOME:-}" ]; then
  export PATH="$JAVA_HOME/bin:$PATH"
fi
# The build shell runs as root (user.home=/root), but HOME is /home/hatch:
# point Gradle at the user's Gradle home explicitly, or it looks for
# ~/.gradle/gradle.properties (proxy settings) under /root and never finds it.
export GRADLE_USER_HOME="${GRADLE_USER_HOME:-$HOME/.gradle}"

TEST_TASK="testDebugUnitTest"
if [ "${1:-}" = "--no-tests" ]; then
  TEST_TASK=""
fi

cd "$ROOT"
./gradlew assembleDebug $TEST_TASK --stacktrace
mkdir -p dist
cp app/build/outputs/apk/debug/app-debug.apk dist/SlideQuangCaoTV-AndroidTV-debug.apk
echo
echo "APK: dist/SlideQuangCaoTV-AndroidTV-debug.apk"
ls -la dist/SlideQuangCaoTV-AndroidTV-debug.apk
