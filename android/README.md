# Bada Bhai for Android

*Not part of [Kitefall](../README.md). This is an earlier app.*

A bubble that floats over shopping apps. Tap it at checkout and Bada Bhai looks at the cart, asks why you want it, and tells you whether to buy.

## Privacy

- He looks only when the bubble is tapped, and only while screen sharing is on.
- The phone reads the screen itself and paints over addresses, contacts and payment details before anything is sent. If it can't read the screen, nothing is sent.
- "Bhai ne kya dekha" in the panel shows the exact picture that was sent. Pictures are not stored.
- Text detection is good but not perfect, so stop sharing before the payment page.

## Run it

1. Start the web app on port 3111 (see `../web/README.md`).
2. Connect a phone with USB debugging on, then link the port: `adb reverse tcp:3111 tcp:3111`
3. Build and install: `./gradlew installDebug`

`./gradlew assembleRelease` builds an app that uses the live site, so it needs no cable. To use another site, add
`-PbadaBhaiWebUrl=https://your-site/bubble`.

## Test

`./gradlew testDebugUnitTest lintDebug`
