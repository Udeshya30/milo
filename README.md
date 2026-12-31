# Milo

![Milo looking slightly to the right](preview.png)

## Try it on Android

Use Node 24 and Expo Go compatible with SDK 58. Run `npm ci` on a fresh checkout, then `npm start`. Keep the computer and Android device on the same Wi-Fi and scan the terminal QR in Expo Go. Allow camera access. Keep Metro running while testing. On first launch the device loads about 23 MB of tracking assets from Metro.

Tap to cycle through happy, sad, surprised, grumpy and neutral. Drag to guide the eyes. Tracking resumes about two seconds after release. Without permission Milo still responds to touch. Open Configuration and tap **Allow camera** to retry permission. If Android blocks further prompts, tap **Open settings** and enable Camera under Permissions for Expo Go. Return to Milo to recheck. If the preview reports a camera error, tap **Retry camera**.

## Tracking

The local WebView uses an HTTPS base URL under the reserved .invalid domain for camera APIs. Its HTML, scripts, WebAssembly and model come from the app. It starts with the front camera. **Switch camera** alternates between the front and rear cameras. Camera frames stay local unless you enable Telegram media sharing or live viewing. If the WebView cannot start video, Expo GL reads a 192 × 144 live texture from Expo Camera, aiming for ten tracking updates per second. If the texture is unavailable or frozen, Milo falls back to sampling stills. In the still-image fallback, Expo writes a temporary JPEG in the app cache for each sample. Milo deletes it before passing the frame to the tracker. An interrupted capture may leave a temporary cache file. Backgrounding releases the camera while keeping the WebView mounted. The screen stays awake while Milo is open.

A worker runs MediaPipe without blocking the eye animation and drops intermediate input while busy. If worker startup fails, the model runs inline. MediaPipe follows one nose landmark and estimates visible facial movements. Expressions are approximations, especially sadness. Adjust the thresholds in scene/tracking.js. Milo checks for motion alongside face tracking. It groups changed pixels into separate regions and follows one at a time. A large movement or repeated small movements beside a face can draw its gaze. Milo holds that spot for about 650 ms after movement stops, then returns to a visible face or settles forward. It follows movement without identifying individual people or objects. Tune motion thresholds and timing in scene/attention.js. Large changes in illumination and a moving tablet can affect this. A recent Android System WebView with WebAssembly SIMD support is recommended. Motion and touch remain available if the model fails to load.

## Development

Edit scene/eyes.js for drawing and scene/main.js for motion and input. Run `node scripts/bundle.cjs` after scene edits with Metro running. Install, start and test regenerate these files automatically. For a native Android debug build with Android SDK and JDK installed, run `npm run android`.

Run `npx playwright-core install chromium` once if needed, then `npm test`. CHROME_PATH can point to a local Chromium executable. Tests use simulated camera streams and synthetic pixel data. Check real front-camera direction, permission flow, expression response and performance on a device. Run `npx expo export --platform android` to verify bundling.

The [Face Landmarker model](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) is included locally. The [Hand Landmarker model](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) loads after face tracking and runs in its own worker. The runtime comes from @mediapipe/tasks-vision.

## Configuration

Milo starts with full-screen eyes. Hold the eyes for 0.75 seconds. On a fresh installation unlock configuration with `test`. Anyone who knows the default can access settings, so use **Change password** before enabling remote camera access. Choose at least eight characters. Existing passwords survive updates and replace the default completely. There is no recovery code. The app stores a salted bcrypt verifier in Expo SecureStore. Expo Go and a standalone APK have separate app storage.

Later holds require the password. Five incorrect attempts start a 30-second wait. Scroll to **Change password** to replace it using the current password. **Close**, Android Back from Configuration, backgrounding, or reloading locks access again. This is a local settings lock. Closing it leaves existing Telegram monitoring and remote access running. A small stop control appears during remote capture or live viewing. Android permission and privacy indicators are independent of Milo.

### Camera

The unlocked panel includes a camera preview on the right. Both cameras start with mirroring off. **Flip L/R** reverses the preview, markers and gaze together for the selected camera until reload. On the live texture path, tap **Rotate** if the sensor orientation is wrong. A mint box marks the face, orange dots mark moving regions and the white crosshair shows the filtered target. Hold means Milo is keeping a recent target through a pause. Camera frames stay local unless you enable Telegram media sharing or live viewing.

Automatic blinks start on. Both eyes close for a short blink roughly every 3.5–7 seconds, with a pause after gesture animations. Tap **Wink** to preview a wink, alternating sides on each press. The open panel also pauses idle glances, breathing and pupil size changes so you can isolate gaze movement. **Freeze eyes** stops redrawing the eyes while camera tracking continues. Tap **Resume** to restore tracking animation. **Close** hides the panel and restores full-screen eyes. Hold the eyes for 0.75 seconds to reopen it.

## Gestures

Once the face model is ready, keep your face in view and wave beside it, changing direction twice in about a second. Milo bounces and winks. The detector uses repeated sideways motion, so a waving object can also trigger it. Close both eyes for about half a second and reopen them for a sleepy sigh. Quick blinks are deliberately ignored. The configuration label shows Hello or Sigh during the animation. The Blinks control affects spontaneous blinks only.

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

Grant Android microphone access once. Tap **Mic on** to disable it. Milo remembers that choice until you tap **Mic off**. While sleeping, the microphone checks for sounds above the room noise and forwards speech locally as the eyes wake. While awake, saying “Milo” or “Hello Milo” can also trigger a search. The camera guides the eyes toward a visible person or movement. The microphone cannot locate the source.

Audio samples are processed locally and never saved or sent to a server. See scene/soundWake.js, scripts/keyword.js and THIRD_PARTY_NOTICES.txt.

Milo’s own reaction sounds remain off. Previous clips and playback routines are archived under audio/ for future replacement and are excluded from the app bundle.

### Local assistant

Say **My-lo**, wait for **Listening…**, then speak one short command. Tap **My-lo** to switch to **Mee-lo**. **Listen** bypasses wake detection. The configuration panel shows the closest supported phrase. Recognition is offline and approximate. A short pause after the name improves accuracy. Noise or unsupported speech can match an unintended command.

- Try **wink**, **look left**, **look right**, **smile**, **thank you** or **good night**. Sound and movement can wake the eyes again.
- Tap **Songs** to select one or more audio files using Android’s picker. Expo copies selections to its cache. The queue lasts until reload. Playback pauses when the app leaves the foreground.
- Try **play some music**, **pause**, **continue**, **next song**, **previous song**, **volume up** or **volume down**. Stop pauses playback. Volume affects Milo’s player only. Experimental Hindi phrases include **gaana chalao**, **agla gaana** and **bas karo**. See scripts/commands.json for all phrases.
- During playback the eyes stay awake, hand processing pauses, and listening lowers music volume. Speaker audio can still trigger false detections. Use headphones for comparison. Spotify and free-form song search are outside this version.

For optional speech regression tests use mono 16 kHz signed 16-bit WAV files. Set NEXT_FIXTURE to a “next song” clip and WAKE_FIXTURE to a wake clip. Set EXPECT_NEXT=1 for a wake clip with a pause and “next song”, or MEELO=1 to test the alternate pronunciation.


### Telegram photos

Open **Telegram · Off** in the configuration panel. Create a dedicated bot using /newbot in Telegram’s official @BotFather chat. Paste the token directly into Milo, tap **Connect bot**, and send the displayed /start command to that bot in a private chat. Verify the chat and check your name and numeric ID before arming. Use a fresh bot without other polling clients or a webhook. Keep your token private. Debug tools on a development machine can expose requests, so use only trusted devices and networks.

Milo saves the token and chat in Expo SecureStore. **Disconnect** removes them locally. Revoke the token with BotFather if exposed. Telegram keeps delivered photos. Use only where everyone pictured agrees.

Arming enables foreground motion photos after a short warm-up. The default interval for continued motion is 30 seconds. Motion can wake the eyes and trigger alerts. Camera motion can also trigger alerts. Android prefers a larger still when available and falls back to the motion frame. Temporary cache images are removed after sending where possible. Failed uploads are not queued. Use **Stop all monitoring** in Configuration to disarm. Backgrounding, changing cameras or reloading disarms alerts.

**Arm photo + video** uses the Android live camera in video mode. Motion triggers a small preview JPEG and a separate silent MP4 (480p requested, 5 to 30 seconds in five-second steps, with a maximum of 24 MB). The clip begins after detection with no pre-roll. The camera may pause briefly while switching modes. In-flight uploads suppress new alerts. Disarming cancels pending work but cannot retract media already delivered. Temporary video files are deleted after the attempt. If live video is unavailable, choose photo-only mode.

### Telegram controls

On the tablet, open **Telegram**, select **Enable Telegram commands**, and wait for **Connected**. Keep Milo in the foreground. Remote access gives the paired private chat permission to capture on demand even when automatic monitoring is off. Use **Stop all monitoring** in Configuration to revoke access immediately. Backgrounding or reloading also ends this session. No command can enable remote access from scratch.

| Send to the paired bot | Result |
| --- | --- |
| `/help`, `/info`, `help` or `info` | List every command with examples |
| `/status` | Read the current state and tablet time |
| `/live` | Request a single-use live camera and sound link after enabling live access |
| `/stoplive` | Close the pending link or live stream without changing alerts |
| `/active` or `active` | Start photo + video alerts using the saved clip length. Send `off` to pause |
| `/on` or `/arm` | Start monitoring indefinitely within this foreground session |
| `/arm 30m` or `/on 2h` | Monitor for a fixed time, up to 24 hours |
| `/schedule 22:00 07:00` | Monitor daily from 10 PM through midnight until 7 AM, in tablet local time |
| `/off`, `/disarm` or `/schedule off` | Cancel automatic monitoring, live viewing, active capture and the schedule. Keep Telegram commands available |
| `/media photo` or `/media both` | Choose photo only or photo plus silent MP4 |
| `/duration 10` | Default clip length in seconds. Options are 5, 10, 15, 20, 25, 30 |
| `/cooldown 60` | Minimum interval in seconds between motion alerts, 10–3600 |
| `/mode motion` | Any detected movement |
| `/mode person` | Movement near a detected body or face |
| `/mode unknown` | Experimental alert when a visible face looks different from saved samples |
| `/photo` | Request one preview frame |
| `/video` or `/video 10` | Request one silent clip with the default or specified duration |

Manual arming replaces a schedule. The end time is exclusive. The schedule and timers last for the current session. Media, filter, duration and cooldown preferences are stored locally. Motion that continues through the cooldown can trigger follow-up alerts. Uploads do not overlap. In-flight work can delay or skip an alert. Video needs the live Android camera. A size limit can end a recording early.

For unfamiliar-face alerts, stop monitoring and remote commands first. Open Telegram settings on the tablet, have one consenting person face the camera and tap **Save visible face**. Repeat for up to four samples. Only normalized face features are saved in SecureStore. **Delete all face samples** removes them. Enable commands again, then send `/mode unknown`. The filter compares a single visible face to these samples. It can miss people, mistake similar faces or trigger on lighting and pose changes. It cannot identify a person reliably. Use person mode for obscured faces. The filter never authorizes bot commands.

The app uses [Telegram long polling](https://core.telegram.org/bots/api#getupdates) on a dedicated bot. It skips the existing backlog when enabled, ignores forwarded, stale and unpaired messages and processes new commands from the linked private sender only. Use automatic date and time and keep other consumers of the bot disabled. Keep your Telegram account and bot token private.

The [EfficientDet Lite0 model](https://developers.google.com/edge/mediapipe/solutions/vision/object_detector) runs on-device. For an optional person detection regression check set PERSON_FIXTURE to a JPEG containing a person before running npm test.


### Private Wi-Fi live viewer

**Standalone Android APK** runs the viewer directly on the tablet. Keep Milo in the foreground. No computer is needed. The port changes with each new link.

**Expo Go** uses a computer. Run `npm start` on the Expo computer. It starts the viewer on TCP port 8791 alongside Expo. If Expo was already running separately, use `npm run live` in another terminal.

For both versions, keep all participating devices on the same trusted private IPv4 Wi-Fi. This local setup uses HTTP and WebSocket signaling and requires direct connectivity between devices. Do not expose the port publicly or use untrusted networks. Guest Wi-Fi isolation, a VPN or firewall can block the connection.

1. In Milo's Telegram panel enable commands and tap **Allow live camera and microphone**. Enable the existing mic if sound is wanted. Use only with everyone’s consent.
2. Send `/live` in the paired private chat. Open the link in Chrome or Safari and tap **Start viewing** within two minutes. Anyone with the link on the LAN can claim the single viewer slot. Keep it private.
3. Tap **Enable sound** to listen. Use browser video controls for fullscreen. The viewer sends no phone audio or video. The tablet sends the oriented preview at the tracking resolution and enabled microphone audio. Ordinary recorded clips remain silent.
4. Tap **End view** or send `/stoplive`. Each session ends after ten minutes at most. Closing the viewer invalidates the link. Request another with `/live`. Disable live access on the tablet to prevent new requests. **Stop all** or leaving Milo also revokes remote access.

The viewer server forwards WebRTC connection descriptions and does not store or relay the audio/video. There is no public endpoint, cloud relay or mobile-data support in this build.

### Signed Android APK on macOS

Use a fresh checkout with Node 24, JDK 17, Android SDK Build Tools 37.0.0, JAVA_HOME and ANDROID_HOME set. Keep the original signing key for updates. Back up both `~/.android/milo-release/milo.p12` and its macOS Keychain password (service `com.milo.peteyes.release`, account `milo-release`) securely outside Git. Restore both before building on another Mac.

Before distributing an update, increment the Android version code in app.json. Run the following from the project root.

```sh
npm ci
npx expo prebuild --platform android --no-install
(cd android && NODE_ENV=production ./gradlew :milo-viewer:testDebugUnitTest :app:assembleRelease)
node scripts/sign-android.cjs
```

Install the verified APK from `releases/`. Expo Go and the standalone app have separate storage. Close Expo Go before setup to avoid two clients polling the same Telegram bot. Grant permissions, hold the eyes to unlock configuration and pair Telegram again.
