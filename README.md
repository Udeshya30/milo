# Milo

![Milo looking slightly to the right](preview.png)

## Try it on Android

Use Node 24 and Expo Go compatible with SDK 58. Run `npm ci` on a fresh checkout, then `npm start`. Keep the computer and Android device on the same Wi-Fi and scan the terminal QR in Expo Go. Allow camera access. Keep Metro running while testing. On first launch the device loads about 23 MB of tracking assets from Metro.

Tap to cycle through happy, sad, surprised, grumpy and neutral. Drag to guide the eyes. Tracking resumes about two seconds after release. Without permission Milo still responds to touch. Tap **Allow camera** to retry permission. If Android blocks further prompts, tap **Open settings** and enable Camera under Permissions for Expo Go. Return to Milo to recheck. If the preview reports a camera error, tap **Retry camera**.

## Tracking

The local WebView uses an HTTPS base URL under the reserved .invalid domain for camera APIs. Its HTML, scripts, WebAssembly and model come from the app. It starts with the front camera. **Switch camera** alternates between the front and rear cameras. Camera frames stay on the device. If the WebView cannot start video, Expo GL reads a 192 × 144 live texture from Expo Camera, aiming for ten tracking updates per second. If the texture is unavailable or frozen, Milo falls back to sampling stills. Only in the still-image fallback, Expo writes a temporary JPEG in the app cache for each sample. Milo deletes it before passing the frame to the tracker. An interrupted capture may leave a temporary cache file. Backgrounding releases the camera while keeping the WebView mounted. The screen stays awake while Milo is open.

A worker runs MediaPipe without blocking the eye animation and drops intermediate input while busy. If worker startup fails, the model runs inline. MediaPipe follows one nose landmark and estimates visible facial movements. Expressions are approximations, especially sadness. Adjust the thresholds in scene/tracking.js. Milo checks for motion alongside face tracking. It groups changed pixels into separate regions and follows one at a time. A large movement or repeated small movements beside a face can draw its gaze. Milo holds that spot for about 650 ms after movement stops, then returns to a visible face or settles forward. It follows movement without identifying individual people or objects. Tune motion thresholds and timing in scene/attention.js. Large changes in illumination and a moving tablet can affect this. A recent Android System WebView with WebAssembly SIMD support is recommended. Motion and touch remain available if the model fails to load.

## Development

Edit scene/eyes.js for drawing and scene/main.js for motion and input. Run `node scripts/bundle.cjs` after scene edits with Metro running. Install, start and test regenerate these files automatically. For a native Android debug build with Android SDK and JDK installed, run `npm run android`.

Run `npx playwright-core install chromium` once if needed, then `npm test`. CHROME_PATH can point to a local Chromium executable. Tests use simulated camera streams and synthetic pixel data. Check real front-camera direction, permission flow, expression response and performance on a device. Run `npx expo export --platform android` to verify bundling.

The [Face Landmarker model](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) is included locally. The [Hand Landmarker model](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) loads after face tracking and runs in its own worker. The runtime comes from @mediapipe/tasks-vision.

## Camera debug view

Debug 13 opens with a camera preview in the right quarter of the screen. Both cameras start with mirroring off. **Flip L/R** reverses the preview, markers and gaze together for the selected camera until reload. On the live texture path, tap **Rotate** if the sensor orientation is wrong. A mint box marks the face, orange dots mark moving regions and the white crosshair shows the filtered target. Hold means Milo is keeping a recent target through a pause. Camera frames stay on the device.

Automatic blinks start on. Both eyes close for a short blink roughly every 3.5–7 seconds, with a pause after gesture animations. Tap **Wink** to preview a wink, alternating sides on each press. The open panel also pauses idle glances, breathing and pupil size changes so you can isolate gaze movement. **Freeze eyes** stops redrawing the eyes while camera tracking continues. Tap **Resume** to restore tracking animation. **Close** hides the panel and restores full-screen eyes. Hold the eyes for 0.75 seconds to reopen it.

## Gestures

Once the face model is ready, keep your face in view and wave beside it, changing direction twice in about a second. Milo bounces and winks. The detector uses repeated sideways motion, so a waving object can also trigger it. Close both eyes for about half a second and reopen them for a sleepy sigh. Quick blinks are deliberately ignored. The debug label shows Hello or Sigh during the animation. The Blinks control affects spontaneous blinks only.

### Shh

Wait for **Shh ready**, then hold your index finger upright over the middle of your lips for about a second. Keep your other fingers curled and your whole hand visible. Milo looks inward, softens its eyelids and gives three clear nods. Lower your hand before repeating. Tap **Shh** for a preview. The gesture is visual and uses no microphone. The hand model checks at most about three times per second while a face is visible and pauses during sleep.

## Sleep and standby

The camera compares small frames for movement. While awake, separate workers estimate facial landmarks and check for a hand near the lips. The gaze controller picks one target. The canvas animates toward it on its own schedule so the eyes can move smoothly between camera samples.

| Mode | Trigger | Work performed |
| --- | --- | --- |
| Awake | Movement, a distinct sound or a touch | Live camera sampling, face and gesture recognition, optional name recognition and full-speed drawing |
| Sleep | 15 seconds without motion or a new sound | Closed eyes and slower floating Zs. Face, hand and name inference pause. Motion checks target about four per second on the live feed. |
| Standby | 45 seconds total inactivity | One dim still frame, hidden camera preview and roughly two motion checks per second on the live feed. The slower still-image fallback targets one per second. |
| Background | Leave the app | Release the camera and microphone. Neither can wake Milo in the background. |

The loaded models stay in memory to avoid a long restart. Standby is an app mode. The display and camera sensor stay on so that someone walking past silently can wake Milo. The reduced rate applies to frame processing, not necessarily to the physical sensor. Very brief movements between samples can be missed. Touch the eyes to wake immediately. Change quietPeriod and standbyAfter in scene/sleep.js to adjust the timers.

## Listening and playback

Grant Android microphone access once. Tap **Mic on** to disable it. Milo remembers that choice until you tap **Mic off**. While sleeping, the microphone checks for sounds above the room noise and sends only an activity signal to the animation. While awake, saying “Milo” or “Hello Milo” can also trigger a search. The camera guides the eyes toward a visible person or movement. The microphone cannot locate the source.

Audio samples are processed locally and never saved or sent to a server. See scene/soundWake.js, scripts/keyword.js and THIRD_PARTY_NOTICES.txt.

Milo is silent. Previous clips and playback routines are archived under audio/ for future replacement and are excluded from the app bundle.
