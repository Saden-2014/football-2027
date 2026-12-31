# FOOTBALL 2027 (Android)

A thin Android wrapper around the FOOTBALL 2027 browser game.

- Game URL lives in one place: `app/src/main/java/app/football2027/MainActivity.kt`, the `GAME_URL` constant. When a new build is published, change that line and cut a new release.
- Landscape only, full screen with no browser chrome, screen kept awake while playing.
- WebView with JavaScript, DOM storage and Web Audio enabled (media playback does not wait for a gesture).
- Back leaves the game first and only closes the app when there is nowhere left to go.
- Package `app.football2027`, label `FOOTBALL 2027`, minSdk 26, targetSdk 34, signed with the standard debug key.

Build:

```
export JAVA_HOME=<jdk17>
export ANDROID_HOME=<sdk with platform 34 and build-tools 34.0.0>
gradle :app:assembleDebug --offline
```
