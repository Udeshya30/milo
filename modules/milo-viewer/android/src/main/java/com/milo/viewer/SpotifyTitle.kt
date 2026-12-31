package com.milo.viewer

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build

// Optional Spotify Device Broadcast Status. Text is display-only and never
// injected into the WebView or used to decide whether audio is playing.
internal class SpotifyTitle : BroadcastReceiver() {
  private val metadata = "com.spotify.music.metadatachanged"
  private val playback = "com.spotify.music.playbackstatechanged"
  private var registered: Context? = null
  @Volatile private var track = ""
  @Volatile private var paused = false

  override fun onReceive(context: Context, intent: Intent) {
    runCatching {
      when (intent.action) {
        metadata -> {
          track = intent.getStringExtra("track").orEmpty().take(120)
            .replace(Regex("[\\p{Cc}\\p{Cf}]"), "").trim()
          paused = false
        }
        playback -> paused = !intent.getBooleanExtra("playing", false)
        else -> Unit
      }
    }
  }

  @Synchronized fun read(context: Context): String {
    if (registered == null) {
      val filter = IntentFilter(metadata).apply { addAction(playback) }
      val app = context.applicationContext
      if (Build.VERSION.SDK_INT >= 33) {
        app.registerReceiver(this, filter, Context.RECEIVER_EXPORTED)
      } else {
        @Suppress("DEPRECATION")
        app.registerReceiver(this, filter)
      }
      registered = app
    }
    return if (paused) "" else track
  }

  @Synchronized fun close() {
    registered?.unregisterReceiver(this)
    registered = null
    track = ""
    paused = false
  }
}
