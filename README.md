# Milo

![Milo looking slightly to the right](preview.png)

## Try it on Android

Use Node 24 and Expo Go compatible with SDK 58. Run `npm ci` on a fresh checkout, then `npm start`. Keep the computer and Android device on the same Wi-Fi and scan the terminal QR in Expo Go. Allow camera access. Keep Metro running while testing. Tracking assets load from Metro in Expo Go. Milo defers about 21 MB of SFace and ONNX files until the face enrollment section comes into view or a saved SFace profile needs them. The APK bundles these files locally.

Tap to cycle through happy, sad, surprised and neutral. Drag to guide the eyes. Tracking resumes about two seconds after release. Without permission Milo still responds to touch. Open Configuration and tap **Allow camera** to retry permission. If Android blocks further prompts, tap **Open settings** and enable Camera under Permissions for Expo Go. Return to Milo to recheck. If the preview reports a camera error, tap **Retry camera**.

## Left-side display

Long-press the eyes and open **Display & weather**. Switch the clock, date, charging bolt, weather and weather reactions on or off independently. The clock uses the tablet’s local time. The top left shows only a green bolt while plugged in. The clock, date and weather stay at the bottom left.

On initial weather setup, Milo requests foreground location once. Allow approximate location or select a city manually. Clearing the location stops requests until you select a source again. City search sends the query to [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api) using GeoNames data. Device mode asks for foreground location and rounds coordinates to two decimals before requesting [Open-Meteo weather](https://open-meteo.com/). Milo saves the selected city or location mode locally. Device coordinates are not saved by Milo. **Clear location** removes the selection.

Weather refreshes every 15 minutes while Milo is open. It uses Celsius and shows a short status when a reading is unavailable. Weather reactions only affect idle eyes. The occasional glance points toward the weather icon. The display dims at night and during sleep.

## Idle dance during playback

In Expo Go, select a local song under **Voice & music → Songs** and press **Play**. Milo sways and shows floating notes when activity settles. The Android build also responds to media playing on the tablet, including Spotify. Android may report videos or podcasts as media playback. The microphone cannot start the dance.

Milo follows new arrivals and significant motion. After about 2.4 seconds without movement, Milo resumes dancing even if the viewer stays seated. A sudden sound well above the recent speaker level triggers a 3.4-second visual search. A single microphone cannot locate the source or reliably separate outside sounds from volume changes in the track. A short cooldown limits repeated searches. Muting the microphone leaves camera tracking and the idle dance available.

The top of Configuration shows **Playback idle**, **Following person**, **Following motion**, **Searching** or **Dancing**. Pausing or stopping playback clears the notes as soon as the player reports the change. Android media status is checked about every 600 ms while playing.

## Spotify and other Android players

Start playback on the tablet, then switch to Milo. In an Android build with the native module, three buttons appear in the bottom-right corner when Android reports active music. They send Previous, Play/Pause and Next to Android’s current media player, like headset buttons. A tap briefly lights up the button. The center icon follows the Android playback state. The controls and title disappear when Android reports a pause or stop. Resume playback from the player or Android media panel. The player decides how to handle skips and whether Previous restarts a track. Remote playback on another device may not be detected.

For optional song titles, enable **Device Broadcast Status** in Spotify settings, return to Milo and skip to a new track. Spotify can share the track title with other apps on this device when that setting is enabled. Milo displays the title above the controls while playing. If the setting is unavailable or Spotify sends no title, the buttons still work. See [Spotify’s Android media notifications](https://developer.spotify.com/documentation/android/tutorials/android-media-notifications).

No Spotify sign-in or notification access is needed in Milo. Expo Go lacks native media controls and cannot detect other apps playing audio. Test automatic muting in Expo Go using Milo’s local song player. Rebuild the Android app after adding the module methods.

## Tracking

The local WebView uses an HTTPS base URL under the reserved .invalid domain for camera APIs. Its HTML, scripts, WebAssembly and model come from the app. It starts with the front camera. **Switch camera** alternates between the front and rear cameras. Camera frames stay local unless you enable Telegram media sharing or live viewing. Milo normally samples the video in the WebView. When a direct stream is unavailable or Telegram video is armed, Milo switches to Expo Camera and waits for the previous JPEG to be processed before sending another. In the still-image fallback, Expo writes a temporary JPEG in the app cache for each sample. Milo deletes it before passing the frame to the tracker. An interrupted capture may leave a temporary cache file. Backgrounding releases the camera while keeping the WebView mounted. The screen stays awake while Milo is open.

A worker runs MediaPipe without blocking the eye animation and drops intermediate input while busy. If worker startup fails, the model runs inline. MediaPipe follows one nose landmark and estimates visible facial movements. Expressions are approximations, especially sadness. Adjust the thresholds in scene/tracking.js. Milo checks for motion alongside face tracking. It groups changed pixels into separate regions and follows one at a time. A large movement or repeated small movements beside a face can draw its gaze. Milo holds that spot for about 650 ms after movement stops, then returns to a visible face or settles forward. It follows movement without identifying individual people or objects. Tune motion thresholds and timing in scene/attention.js. Large changes in illumination and a moving tablet can affect this. A recent Android System WebView with WebAssembly SIMD support is recommended. Motion and touch remain available if the model fails to load.

### Camera quality and diagnostics

In **Configuration → Camera & tracking**, choose **Detail** (320 × 240) or **Light** (192 × 144) for this session. The Android still camera restarts when changing quality. Stop sharing or monitoring first. For WebView video and the still camera fallback the input can be larger. The choice limits the longest edge passed to the landmark workers. Motion detection stays at 96 × 54.

The feed size is the actual oriented input. Samples per second measures camera updates. Eyes FPS measures the drawing loop. Face and hand milliseconds measure recent model execution inside the worker, excluding image transport. An idle worker shows a dash. Expect lower rates in sleep and standby.

## Hand gestures

Hold a sign in the camera for about a second, then lower your hand before repeating. In **Configuration → Hand gestures**, the live label shows the number of hands or the detected sign. Use **Animation previews → Hand gestures** to try each sign without a recognized hand. The live label identifies AI predictions and their model scores or marks a rule-based match. A score is not a measured accuracy rate. The trained classifier uses a 0.65 score cutoff. Hold signs for several frames. A two-handed heart and a finger on the lips take priority over the built-in categories.

- An open palm gives a greeting, a fist gets a curious look and an upright pointing finger makes Milo look up.
- Extend the thumb, index finger and little finger for the one-handed “I love you” sign and heart eyes.
- A slow visible clap can trigger a bounce. Keep both hands visible while moving them together and apart. A fast clap can fall between samples.
- Thumbs up with the other fingers curled gives a happy double bounce.
- Thumbs down gives a disappointed head shake.
- Hold two fingers up in a V for a sparkling wink.
- For heart eyes, make a two-handed heart with index fingertips meeting above the touching thumbs. Keep both wrists in frame.

Hand detection runs locally while awake. A moving hand can start tracking without a face. A finger over the lips still needs a visible face for the shush reaction. The shape rules are approximate, especially when the hands overlap.

To test with a public sample, set `VICTORY_FIXTURE` to the local path of the [MediaPipe victory photo](https://storage.googleapis.com/mediapipe-assets/victory.jpg) before running `npm test`. Set `MILO_TEST_FALLBACK=1` to simulate a failed gesture model load.

## Face greetings (experimental)

Use **Animation previews → Face greetings** to see each animation without saving a face. For enrollment, open **Configuration → Face greetings** and wait for **SFace ready**. To enable automatic greetings, show one consenting person in the camera preview, tap **Learn Owner**, **Learn Friend 1** or **Learn Friend 2** and look straight ahead in even lighting. Hold still until Milo saves three samples. Watch for **Owner · 3/3 matched** in the panel. The greeting can play with the panel open, and closing it starts a fresh match check. Use **Update** to replace a profile or **Forget** to erase it. Forgetting all profiles disables automatic face greetings.

If you already have a classic profile, tap **Upgrade Owner** or the corresponding friend button and capture three fresh samples. The older samples lack the detail needed for SFace. Until you upgrade, Milo continues using classic matching for that profile. **Forget** deletes both sets of samples.

Milo uses five MediaPipe landmarks to align a face for [OpenCV SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface). A local ONNX Runtime Web worker checks one face at a time. The panel shows processing time and cosine similarity. Higher scores mean more similar faces. Milo requires a median similarity of at least 0.50 across three reference samples and a lead of at least 0.08 over the next SFace profile. Slower tablets may take several seconds to confirm a match. Moving out of view for more than 1.5 seconds clears pending matches.

Expo SecureStore holds three 128-value face embeddings and three normalized 16 × 16 grayscale patches per upgraded profile. The patches allow classic matching while SFace starts or if it fails. Treat these samples as sensitive. Development mode allows anyone holding the tablet to reach configuration. Use a private test device. In release builds change the default password before enrollment. Lighting, angle and similar faces can cause mismatches. Owner matches receive hearts, friends get a bouncing wink, and unmatched visitors get a curious tilt. A greeting requires several consistent observations. Milo can greet the same person again after eight seconds without a usable face sample.

Greeting profiles stay on the tablet, separate from the Telegram filter. They never grant access or suppress alerts. Any independently enabled Telegram sharing still operates, so turn it off before enrollment for a private session.

## Mood and affection

Open **Configuration → Mood** for live happiness, energy, curiosity and affection scores. Petting and hand hearts build affection. Tickling makes Milo more curious and uses energy. Repeated pokes can lower happiness and soften idle smiles. Only three quick taps in the same spot trigger the angry eyes and sound. Hand signs have an eight-second memory cooldown and touch reactions have a shorter one. Preview buttons and automatic face greetings do not change these scores.

The scores influence idle smiles, movement, droopy lids and blush. At 50 affection, occasional floating hearts appear when Milo is relaxed. Sleep, tracking and explicit reactions take priority. Curiosity settles toward normal within minutes. Happiness and energy settle more slowly. Affection persists until reset. All four scores and one timestamp are stored locally in Expo SecureStore. This mood is shared by everyone using this installation. Tap **Reset mood and affection** twice within four seconds to clear it without changing face profiles or other settings.

## Playing with Milo

- Stroke slowly across the upper half of the screen for a happy lean, blush and floating hearts.
- Rub quickly back and forth, changing direction twice, to tickle Milo.
- Tap the same spot three times in about a second for a brief grumpy look.

A single tap still cycles expressions. Drag to guide the gaze or hold still for configuration. Touch reactions wake Milo and use the Voice switch for sounds.

## Animation previews

Hold the eyes and open **Animation previews** near the top of Configuration. Tap a button to play or replay an animation. The selected button lights up. Tap another to switch immediately or **Stop preview** to end it early. The **Audio** switch mutes all reactions. The previews work with the camera and microphone off. They do not change mood scores, start music, or change the weather settings.

The eleven groups cover device motion, expressions, touch, sleep and gaze (including dancing), personality, affection, hand gestures, face greetings, battery, time of day and weather.

### Device motion

With Milo open, let the tablet rest briefly before lifting it. A gentle pickup brings a happy bounce and blush. A quick lift gets wide eyes, a wobble, a sweat drop and a double blink. Moving the device sideways or forward and back makes the eyes lean with inertia. Repeated rapid changes of direction or circles can trigger dizzy spirals. Use the preview buttons to test these effects without moving the tablet.

**Configuration → Device motion** reports the last recognized movement. Open **Animation previews → Device motion** to test the seven reactions. The accelerometer runs locally while Milo is in the foreground, even with the camera and microphone off. Pickup strength is estimated from acceleration and duration. Very slow lifts may be missed, and direction is less certain when starting flat. The sensor stops when Milo leaves the foreground.

### Automatic personality behaviors

- **Bored** rolls the eyes when a face stays nearby during quiet time. **Lonely** looks around when nobody is visible. **Yawn** precedes sleep. **Dream** adds drifting bubbles and sleepy eye movements before standby. Waking includes a slow peek, a stretch and a sleepy blink. **Stretch** is also available separately in Animation previews.
- **Shy** responds to a face turned toward the camera for about five seconds. This estimates head direction, not eye contact. **Peekaboo** responds to a face disappearing for roughly one to three seconds and returning. **Excited** greets a return after a longer gap. These use presence, not identity. Personalized greetings take priority.
- **Startled** responds to sudden large movement after stillness. **Confused** follows motion on alternating sides without a visible face. **Sneeze** happens occasionally while awake. For **Dizzy**, drag in a wide loop covering more than three screen heights in under 2.5 seconds, then release. Petting and tickling take priority.

The reactions leave the 15-second sleep and 45-second standby timers unchanged. Music playback, deliberate gestures, and touch take priority over spontaneous reactions.

## Time of day

Milo uses the tablet’s local clock. Morning starts at 06:00 with a stretch and smile. At noon Milo gets playful with occasional hops and alternating winks. At 18:00 the eyes soften and sway. From 22:00 to 06:00 the eyes dim and nod sleepily. The effect only dims the eye canvas. It leaves system brightness and the charging indicator alone.

Under **Animation previews → Time of day**, tap a period to preview it for six seconds. Closing configuration restores the automatic schedule. Idle animations yield to touch, facial expressions, battery reactions and sleep.

## Charging reaction

With Milo open in Expo Go, plug in the charger to wake Milo for two happy hops, mint sparkles and lightning reflections. A green lightning bolt stays in the top-left corner while connected, even when Milo sleeps. It disappears on unplug. Opening the app while plugged in stays quiet. Unplugging prompts a brief disappointed look. Below 15% while unplugged, Milo’s idle eyes droop. Reaching full charge brings a single celebration with star-shaped pupils. Milo checks battery level on Android events and once a minute in the foreground. Try all four reactions under **Animation previews → Battery** without changing the tablet’s battery settings. It needs no sound or extra permissions.

## Development

Edit scene/eyes.js for drawing and scene/main.js for motion and input. Run `node scripts/bundle.cjs` after scene edits with Metro running. Install, start and test regenerate these files automatically. For a native Android debug build with Android SDK and JDK installed, run `npm run android`.

Run `npx playwright-core install chromium` once if needed, then `npm test`. CHROME_PATH can point to a local Chromium executable. Tests use simulated camera streams and synthetic pixel data. Check real front-camera direction, permission flow, expression response and performance on a device. Run `npx expo export --platform android` to verify bundling.

The [Face Landmarker model](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) is included locally. The [Gesture Recognizer model](https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task) runs in a dedicated worker. If it fails, the [Hand Landmarker model](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) provides landmarks for the original gesture rules. The runtime comes from @mediapipe/tasks-vision.

## Configuration

Milo starts with full-screen eyes. Hold the eyes for 0.75 seconds. During development, a hold opens configuration directly. Release builds still require the password. On a fresh release installation unlock configuration with `test`. Anyone who knows the default can access settings, so use **Change password** before enabling remote camera access. Choose at least eight characters. Existing passwords survive updates and replace the default completely. There is no recovery code. The app stores a salted bcrypt verifier in Expo SecureStore. Expo Go and a standalone APK have separate app storage.

In release builds, later holds require the password. Five incorrect attempts start a 30-second wait. Scroll to **Change password** to replace it using the current password. **Close**, Android Back from Configuration, backgrounding, or reloading locks access again. This is a local settings lock. Closing it leaves existing Telegram monitoring and remote access running. A small stop control appears during remote capture or live viewing. Android permission and privacy indicators are independent of Milo.

The three switches at the top remember their settings across restarts.

- **Camera** releases the camera and stops tracking, motion wake, Telegram monitoring, camera commands and live viewing. Task sync is separate. Turning it back on resumes tracking. Re-enable Telegram monitoring separately.
- **Mic** stops microphone capture, sound wake, voice commands and outgoing live audio.
- **Sounds / Voice** selects original effects (default) or spoken reactions. **Voice options** lets you choose Pip or Buddy and preview the lines. Each spoken reaction shuffles through three lines before starting another round. Tap the same preview repeatedly to hear them. Wordless effects vary slightly in pitch and speed. Milo remembers your mode and speaker across restarts. Both modes use the original effects for yawns, sneezes, sighs, huffs, blinks, winks, idle and neutral expressions, sleep, dreams, stretching, standby and waking. Try these under **Animation previews**.
- **Audio** mutes both modes independently of the microphone and music.

With both inputs off, tap the screen to wake Milo.

### Camera

The unlocked panel includes a camera preview on the right. Both cameras start with mirroring off. **Flip L/R** reverses the preview, markers and gaze together for the selected camera until reload. Tap **Rotate** if the sensor orientation is wrong. A mint box marks the face, orange dots mark moving regions and the white crosshair shows the filtered target. Hold means Milo is keeping a recent target through a pause. Camera frames stay local unless you enable Telegram media sharing or live viewing.

Automatic blinks start on. Both eyes close for a short blink roughly every 3.5–7 seconds, with a pause after gesture animations. Tap **Wink** to preview a wink, alternating sides on each press. The open panel also pauses idle glances, breathing and pupil size changes so you can isolate gaze movement. **Freeze eyes** stops redrawing the eyes while camera tracking continues. Tap **Resume** to restore tracking animation. **Close** hides the panel and restores full-screen eyes. Hold the eyes for 0.75 seconds to reopen it.

## Gestures

Once the face model is ready, keep your face in view and wave beside it, changing direction twice in about a second. Milo bounces and winks. The detector uses repeated sideways motion, so a waving object can also trigger it. Close both eyes for about half a second and reopen them for a sleepy sigh. Quick blinks are deliberately ignored. The configuration label shows Hello or Sigh during the animation. The Blinks control affects spontaneous blinks only.

### Shh

Wait for **Gesture AI** or **Landmark rules**, then hold your index finger upright over the middle of your lips for about a second. Keep your other fingers curled and your whole hand visible. Milo looks inward, softens its eyelids and gives three clear nods. Lower your hand before repeating. Tap **Shh** for a preview. The gesture is visual and uses no microphone. The hand worker checks at most once every 225 ms while a face is visible, shortly after movement or during configuration. Inference pauses during sleep.

## Sleep and standby

The camera compares small frames for movement. While awake, separate workers estimate facial landmarks and check for a hand near the lips. The gaze controller picks one target. The canvas animates toward it on its own schedule so the eyes can move smoothly between camera samples.

| Mode | Trigger | Work performed |
| --- | --- | --- |
| Awake | Movement, a distinct sound or a touch | Live camera sampling, face and gesture recognition, optional name recognition and full-speed drawing |
| Sleep | 15 seconds without motion or a new sound | Closed eyes and slower floating Zs. Face, hand and name inference pause. Motion checks target about four per second on the live feed. |
| Standby | 45 seconds total inactivity | One dim still frame, hidden camera preview and roughly two motion checks per second on the live feed. The slower still-image fallback targets one per second. |
| Background | Leave the app | Release the camera and microphone. Neither can wake Milo in the background. |

The loaded models stay in memory to avoid a long restart. Standby is an app mode. The display and camera sensor stay on so that someone walking past silently can wake Milo. The reduced rate applies to frame processing, not necessarily to the physical sensor. Very brief movements between samples can be missed. A single tap starts the wake animation without changing the expression. Moving your finger still lets you pet or tickle Milo. Change quietPeriod and standbyAfter in scene/sleep.js to adjust the timers.

## Listening and playback

Grant Android microphone access once. Tap **Mic on** to disable it. Milo remembers that choice until you tap **Mic off**. While sleeping, the microphone checks for sounds above the room noise and forwards speech locally as the eyes wake. While awake, saying “Milo” or “Hello Milo” can also trigger a search. The camera guides the eyes toward a visible person or movement. The microphone cannot locate the source.

Wake-word and sound detection process audio locally. Optional Expo voice sends command clips to OpenAI after you enable it. Live viewing can also share audio when explicitly enabled. See scene/soundWake.js, scripts/keyword.js and THIRD_PARTY_NOTICES.txt.

In Voice mode, idle hearts and mood animations stay silent. Gaze can still follow moving objects. To speak a curious line on arrival, Milo needs at least three distinct face detections spanning 450 ms. The line has a one-minute cooldown. Faint sounds still reach the local name detector. General sound wake requires a sustained rise over room noise or a loud peak.

In **Configuration → Reaction audio**, use **Try giggle** for a sample or expand **Preview reactions** to try each sound. Audio starts on at 65%. Tap the volume button to cycle through 100%, 35% and 65%. **Audio off** mutes reactions independently of microphone input, music and sound wake. Preferences are saved on the device.

Tickle by quickly rubbing left and right. Keep rubbing to alternate between two giggles. Slow forehead strokes prompt a soft hum, three quick pokes trigger the angry face and a low double hum, and taps, gestures, face greetings, expression changes, power events, sleep and waking have their own responses. For a longer hum, keep stroking. Lifting your finger or holding still lets the current sound finish without starting another. Other gestures play once. A facial expression that changes mid-sound waits for the previous clip to finish, and only the latest expression plays. Blinks get a soft, short hum. Searching and other continuous animations can play a cue when they start. Dancing is silent. Active interactions take priority over idle sounds.

All 20 reactions use Milo’s original head-pat hum, with pitch, rhythm and duration variations. The Pet clip stays unchanged. The APK uses a single Android SoundPool channel. Expo Go plays the same local MP3 clips in the WebView. Music silences all reactions and voice previews while playback is detected. Pausing restores the saved voice preference. To avoid reacting to its own voice, Milo briefly ignores sound wake and keyword recognition while a reaction plays. Manual listening stops the clip. Older recordings in audio/ are excluded from the app bundle.

### Local assistant

Say **My-lo**, wait for **Listening…**, then speak one short command. Tap **My-lo** to switch to **Mee-lo**. **Listen** bypasses wake detection. The configuration panel shows the closest supported phrase. Recognition is offline and approximate. A short pause after the name improves accuracy. Noise or unsupported speech can match an unintended command.

- Try **wink**, **look left**, **look right**, **smile**, **thank you** or **good night**. Sound and movement can wake the eyes again.
- Tap **Songs** to select one or more audio files using Android’s picker. Expo copies selections to its cache. The queue lasts until reload. Playback pauses when the app leaves the foreground.
- Try **play some music**, **pause**, **continue**, **next song**, **previous song**, **volume up** or **volume down**. Stop pauses playback. Volume affects Milo’s player only. Experimental Hindi phrases include **gaana chalao**, **agla gaana** and **bas karo**. See scripts/commands.json for all phrases.
- During playback the eyes stay awake and listening lowers the local player volume. Speaker audio can still trigger false detections. Use headphones for comparison. Voice commands control the local queue only. Spotify controls use the on-screen buttons.

For optional speech regression tests use mono 16 kHz signed 16-bit WAV files. Set NEXT_FIXTURE to a “next song” clip and WAKE_FIXTURE to a wake clip. Set EXPECT_NEXT=1 for a wake clip with a pause and “next song”, or MEELO=1 to test the alternate pronunciation.


### Local task assistant

Choose **Audio on → Voice** for spoken replies. Preview them under **Voice options → Assistant**. Sounds mode keeps the nonverbal effects. Replies come from local recordings. Local command mode requires no account. Both modes use prerecorded clips.

Open **My plan** using the checklist. Type a command and tap **Ask Milo**. The same parser runs in Expo Go and Android. Examples include “Hi Milo”, “Make a list buy milk and call Rahul by 6 pm”, “Show my tasks” and “Remind me to stretch in ten minutes”. When Milo asks for a time, answer with “at 6 pm” or “in five minutes”. Use **Add** for ordinary free-form task titles. List mode treats commas and “and” as item separators. Check the saved items and times, especially for ambiguous speech.

On a new standalone Android build, **Speak** uses the Android on-device recognizer. It requires Android 12 or later, a supported recognition service, an installed English language model, and Milo’s microphone enabled. Standalone Android dictation has no network transcription fallback. Expo Go lacks this native module.

Tap the mint microphone under the checklist in the bottom-right corner to speak immediately. Wait for the animated bars, say your request, and pause. In Expo Go, tap the square to send early or hold it to cancel. The × button cancels a pending request. The first Expo Go voice request asks for permission to use OpenAI transcription for the session.

For hands-free use in Expo Go, open **Configuration → Voice diagnostics → Enable hands-free** once each session. Close Configuration to make real changes. Say “Milo”, “Hi Milo” or “Hello Milo” and wait for the mint bars under the eyes before dictating. Three dots indicate processing. Both My-lo and Mee-lo pronunciations are active during hands-free use. For a missing reminder time, Milo listens once more after its prompt. Say “cancel” to abort. “Milo, show my tasks” opens the list. Wake-word detection uses the existing limited offline vocabulary. A whole request spoken without a pause after the trigger may be missed. Closing the panel or backgrounding cancels dictation. The existing Telegram sync setting still applies to saved tasks. Turn it off to keep the list entirely on this tablet.

### Voice diagnostics

Hold the eyes to open **Configuration → Voice diagnostics**. Tap **Test voice**, allow transcription if asked, then speak after **Listening** appears. The meter shows live microphone activity. In Expo Go, a timer shows how long Milo has recorded. If the room is noisy or the voice indicator stays quiet, tap **Send now** after speaking to finish the clip manually. After a short pause the panel shows the transcript, processing times, interpreted request and response or failure. Wake phrases can also be tested here after enabling voice. This is a preview. It uses the configured speech and AI services and can play a reply, but does not save tasks. **Clear** removes the last result. Closing Configuration cancels the test and clears the panel. Use **My plan** for actual reminders.

### Expo Go testing

Set `EXPO_PUBLIC_MILO_OPENAI_KEY` in `.env.development.local` in the project root and fully reload Expo Go. **My plan** shows **OpenAI · Expo env**. Use **AI settings → Test connection** or **Ask Milo**. The temporary key takes precedence over saved settings without replacing them. Clear it and reload to restore the saved settings. Use a temporary low-limit key on trusted Wi-Fi because anyone who can download the development bundle can read it. Keep this file out of Git.

### Direct AI on the tablet

Hold Milo’s eyes and open **Configuration → AI settings**, or use **My plan → AI settings**. Paste an [OpenAI API key](https://platform.openai.com/api-keys) and tap **Test & save**. Milo makes a small test request without planner data before saving the key in Expo SecureStore. Expo Go and a standalone APK have separate storage, so enter it once in each. No helper computer or pairing is required for OpenAI.

In Expo Go, open **My plan → Speak → Enable & listen** with the microphone enabled. Wait for **Listening on this tablet**, speak a request, then pause. While enabled, just say “Milo” and wait for the mint bars. The name is detected locally. The following speech is sent for transcription. Use **Disable voice** to stop, or reload Expo Go. The wake word and short trigger are processed locally. OpenAI receives the next command clip (up to 20 seconds) and a time follow-up if needed for transcription. Audio stays in memory on the tablet during capture. Transcription uses API credits. You can also use **Ask Milo** with typed text or keyboard dictation. The standalone app also supports **Speak** on supported Android devices. OpenAI receives the text, intent, pending reminder title and local time. Requests use GPT-5.4 nano through the Responses API with `store: false` and count toward your API usage. Saved tasks and recorded replies stay local unless you enable task sync. **Remove key · Use local** switches back to local commands. Previously saved Gemini credentials are ignored. Saving an OpenAI key replaces them.

### Optional desktop Copilot assistant

1. Install the main app dependencies and run `npm ci --prefix assistant-server` on the computer with Node 24. Run `npm start --prefix assistant-server` once to create `~/.milo-assistant/.env` if missing. Set `COPILOT_GITHUB_TOKEN` there to a PAT with Copilot Requests access. Keep it out of the tablet, Expo variables and source tree.
2. Run `npm start --prefix assistant-server` again. Keep it running on trusted Wi-Fi. Allow TCP 8788 only on your private network. Paste the full private pairing code for the Wi-Fi address into **My plan → AI settings → Test & save**. The connection check verifies pairing only. Ask a question to check Copilot access. Keep both clocks synchronized.
3. Try “Could you put groceries on my list and remind me tomorrow at noon to call Mum?” with **Ask Milo** or **Speak**. Check the saved dates. Use keyboard dictation in Expo Go. **＋ Add** bypasses Copilot. **Remove key · Use local** removes the stored connection. Delete `~/.milo-assistant/pairing` and restart the server to revoke all pairings.
4. For a standalone APK using LAN HTTP, set `MILO_ASSISTANT_LAN_IP` to the computer's private IPv4 address during Android prebuild. Reserve that IP on your router. Without this setting use a trusted HTTPS reverse proxy in front of the bridge and replace the pairing code's origin with the HTTPS origin, retaining the fragment.

Requests and replies use TweetNaCl secretbox with a random shared key stored in SecureStore on the tablet. Treat the pairing code like a password. The bridge and Copilot receive the current request text, pending reminder title if any, intent, and local clock. Milo does not attach raw audio, camera data or your saved list. The keyboard's own dictation service may have separate privacy settings. Copilot may use your quota. Anyone able to use a paired tablet can submit requests.

Copilot can create tasks and reminders, request a missing time, open the list, and answer questions in text. Only fixed recorded cues play aloud. It cannot execute shell commands or control the camera. A failed request never falls back to a local write. Keep Milo open for reminder delivery.

### My plan and Telegram tasks

Tap the checklist above the microphone at the bottom right to add tasks, check them off, snooze, move to tomorrow at 9 am, or delete. The list lives in SQLite on the tablet and survives a restart. Anyone with the tablet can open it without the configuration password.

For two-way access, hold Milo’s eyes and open **Configuration → Telegram · Tasks**. Pair the dedicated bot as described below or check your existing private chat. Tap **Enable task sync**. This gives that chat access to the whole tablet list, including prior items. Camera permission, monitoring and live access are independent. Task sync stays enabled across restarts until turned off or disconnected. Disconnecting keeps the local list. Use only one running copy of Milo with a bot.

Send a message like this to the bot or paste it into My plan.

```
My tasks for today
1. Review API changes
2. Buy groceries
3. Call Rahul at 6 pm
```

| Telegram message | Result |
| --- | --- |
| `/tasks` | Refresh the list and show action buttons. Earlier messages remain snapshots. |
| `/add Book tickets` | Add one task |
| `/done 1 3`, `/undo 1`, `/delete 2` | Use the stable numbers shown in My plan |
| `Remind me in 1 minute to stretch` | Test delivery on the tablet and in Telegram |
| `Remind me tomorrow at 6 pm to call Rahul` | Schedule a one-time reminder |
| `/remind every Monday at 09:00 Send report` | Repeat weekly. Use “every day” for daily reminders. Completing one advances it to the next occurrence. |
| `/snooze 2 30m`, `/tomorrow 2` | Reschedule a task |
| `/checkin 4h`, `/checkin off` | Change the follow-up interval or disable it |
| `/help` | List available commands |

Milo understands supported English patterns locally. Use tablet time and check the confirmed date (day/month) and 24-hour time. Untimed tasks stay open until completed. Check-ins default to three hours, pause from 10 pm to 8 am and stop once everything is complete. Explicit timed reminders can still arrive at night. Send up to 25 items per message, 180 characters each, with up to 300 total including completed items.

Keep Milo open in the foreground, even if its eyes are asleep. There is no always-on server. Android suspension, closing the app or losing connectivity can delay delivery. On return Milo checks overdue tasks and retries queued reminder alerts. Telegram may discard older incoming messages during a prolonged outage. Confirm changes with `/tasks`. When testing in Expo Go, the installed APK has its own separate credentials and task list.

### Telegram photos

Open **Telegram · Off** in the configuration panel. Create a dedicated bot using /newbot in Telegram’s official @BotFather chat. Paste the token directly into Milo, tap **Connect bot**, and send the displayed /start command to that bot in a private chat. Verify the chat and check your name and numeric ID before arming. Use a fresh bot without other polling clients or a webhook. Keep your token private. Debug tools on a development machine can expose requests, so use only trusted devices and networks.

Milo saves the token and chat in Expo SecureStore. **Disconnect** removes them locally. Revoke the token with BotFather if exposed. Telegram keeps delivered photos. Use only where everyone pictured agrees.

Arming enables foreground motion photos after a short warm-up. The default interval for continued motion is 30 seconds. Motion can wake the eyes and trigger alerts. Camera motion can also trigger alerts. Milo uses the frame that triggered the alert when a larger still is unavailable. Temporary cache images are removed after sending where possible. Failed uploads are not queued. Use **Stop all monitoring** in Configuration to disarm. Backgrounding, changing cameras or reloading disarms alerts.

**Arm photo + video** uses the Android live camera in video mode. Motion triggers a small preview JPEG and a separate silent MP4 (480p requested, 5 to 30 seconds in five-second steps, with a maximum of 24 MB). The clip begins after detection with no pre-roll. Android uses one native camera for both tracking and recording. Tracking and the live preview pause for the duration of each recording and resume afterward. In-flight uploads suppress new alerts. Disarming cancels pending work but cannot retract media already delivered. Temporary video files are deleted after the attempt. If live video is unavailable, choose photo-only mode.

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
