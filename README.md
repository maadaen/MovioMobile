<div align="center">

  <h1>Movio</h1>

  <p>
    An Apple TV-inspired custom media streaming web and mobile application forked from
    <a href="https://github.com/NuvioMedia/NuvioMobile">NuvioMedia/NuvioMobile</a>.
    <br />
    Obsidian dark surfaces, frosted glass navigation, widescreen 16:9 shelves, and bring-your-own Stremio-compatible addons.
  </p>

</div>

## What's Customized in Movio

- **Movio Branding**: Updated Android & iOS display names to **Movio** (`composeApp`, `androidApp`, `iosApp`).
- **Apple TV-Inspired Mobile Theme**:
  - Pure obsidian `#000000` default dark palette with crisp `#F5F5F7` alabaster primary controls (`ThemeColors.kt`, `Tokens.kt`).
  - Smooth cubic-bezier motion curves, pill buttons, and `16.dp` poster card radii.
  - Default widescreen landscape card layout with clearlogos (`PosterCardStyleRepository.kt`) and subtle specular glass edge sheen (`CardDepthStyleRepository.kt`).
  - Expanded Apple TV-style horizontal shelf margins (`HomeSectionLayout.kt`).
- **Movio Web App (`web/`)**:
  - Responsive Apple TV+-style streaming UI for desktop, TV, and mobile browsers.
  - Full-bleed hero spotlight carousel, Continue Watching, Up Next, Top 10 Today, and genre shelves.
  - Built-in HTML5 + HLS.js cinema player with frosted glass controls, captions toggle, speed control, PiP, and keyboard/remote shortcuts.
  - Multi-profile `localStorage` state (separate watchlists & progress per profile).
  - Live Stremio-compatible HTTP addon installer (`Addons & Sources`) supporting Cinemeta and custom manifests.

## Run Movio Web

```bash
python3 -m http.server 4173 --directory web
```

Then open `http://localhost:4173` in your browser.

## Build Mobile from Source

### Android

Android development requires Android Studio and the Android SDK.

```bash
./gradlew :androidApp:assembleFullDebug
```

### iOS

iOS development requires macOS and Xcode.

```bash
env NUVIO_IOS_DISTRIBUTION=full xcodebuild \
  -project iosApp/iosApp.xcodeproj \
  -scheme iosApp \
  -configuration Debug \
  -sdk iphonesimulator \
  -derivedDataPath build/ios-derived-full-simulator \
  CODE_SIGNING_ALLOWED=NO \
  build
```

The shared mobile app is built with Kotlin Multiplatform and Compose Multiplatform.

## License

[GNU General Public License v3.0](./LICENSE) — forked from [NuvioMedia/NuvioMobile](https://github.com/NuvioMedia/NuvioMobile).

