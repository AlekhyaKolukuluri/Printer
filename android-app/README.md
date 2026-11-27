# Printer Bluetooth Android app

This is the standalone Android app source project. Its editor assets are stored in `app/src/main/assets/`, so it builds without the separate web app. It sends TSPL raster jobs through a Bluetooth Classic RFCOMM socket. The OpenLabel capture showed TSPL raster `BITMAP` data in 30-row strips and RFCOMM payloads of 512 bytes, so the app follows those transfer boundaries.

## Open and run

1. Install Android Studio and its Android SDK Platform 35.
2. Open this `android-app` folder in Android Studio and let Gradle sync.
3. Pair the S1 from Android Bluetooth settings and disconnect it from OpenLabel.
4. Connect an Android phone with USB debugging enabled and run the `app` configuration.
5. In the app, connect to the paired S1, preview a barcode or imported image, then print one copy first.

Alternatively, run `./gradlew :app:assembleDebug` from this folder. The APK is written to `app/build/outputs/apk/debug/app-debug.apk`.

The app offers 50×30 mm, 4×6 in, 3×5 in, 2×1 in, 3×2 in, a 100 mm diameter circle (50 mm radius), and custom label formats. Rectangular and custom formats use one product-label template: top-left Item, Weight, and either B.No or Pkd On; top-right MFG, optional EXP, mandatory Best Before, and MRP; a middle Packed By/Address block; and a bottom Customer Care line. Packed By, Address, and Customer Care start with the example values from the supplied label photos. Long item names shrink to fit; other fields keep a size-based default font. The circle remains on the barcode/image editor until its product-label format is specified. Custom widths are 25–112 mm; height is at least 1 mm and limited by a 32,767-dot side and 10-million-pixel safe bitmap cap. The selected size drives the preview and printed TSPL `SIZE` and raster dimensions. The 4×6 and 3×5 formats keep the printer-safe short side across the print head and long side along the feed; barcode bars are perpendicular to the feed direction, with the encoded sequence and separated vertical human-readable value running along the feed. Rectangular content has a 3 mm side inset and 4 mm top/bottom inset. Code 128 circle input remains capped at 32 printable ASCII characters; there is no universal safe character count because scan reliability depends on label dimensions, printer resolution, and scanner. Product label text is rendered to a 203-DPI monochrome bitmap and streamed over RFCOMM in 512-byte writes. Circle content is fitted within the safe circular print area. White canvas pixels are encoded as white and dark content as black to match the observed printer output. Copy count defaults to one and accepts values from 1 to 100.

The Android project is self-contained and can be copied to its own Git repository. The web app is separate and is not required to build or run this Android app.
