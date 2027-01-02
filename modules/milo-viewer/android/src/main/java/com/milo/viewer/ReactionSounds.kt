package com.milo.viewer

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.AudioPlaybackConfiguration
import android.media.SoundPool
import android.os.Build

// Short, local effects on a single channel. No request for audio focus.
internal class ReactionSounds {
  private var media: AudioManager? = null
  private var removePlaybackListener: (() -> Unit)? = null
  private var pool: SoundPool? = null
  private val samples = mutableMapOf<String, Int>()
  private val ready = mutableSetOf<Int>()
  private val lastRates = mutableMapOf<Int, Float>()
  private var current = 0
  private var pending: Pair<Int, Float>? = null

  @Synchronized fun prepare(context: Context) {
    if (pool != null) return
    val audio = SoundPool.Builder().setMaxStreams(1).setAudioAttributes(
      AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    ).build()
    val manager = context.applicationContext.getSystemService(AudioManager::class.java)
    media = manager
    // A song can start in the middle of a giggle. Stop it without waiting
    // for the next media-controls poll. Older devices still use the poll.
    if (Build.VERSION.SDK_INT >= 26 && manager != null) {
      val listener = object : AudioManager.AudioPlaybackCallback() {
        override fun onPlaybackConfigChanged(configs: List<AudioPlaybackConfiguration>) {
          if (manager.isMusicActive) stop()
        }
      }
      runCatching {
        manager.registerAudioPlaybackCallback(listener, null)
        removePlaybackListener = { manager.unregisterAudioPlaybackCallback(listener) }
      }
    }
    pool = audio
    audio.setOnLoadCompleteListener { source, id, status ->
      synchronized(this) {
        if (source === pool && status == 0) {
          ready.add(id)
          pending?.takeIf { it.first == id }?.let { start(source, id, it.second) }
        }
      }
    }
    val assets = context.assets
    assets.list("milo")?.filter { it.endsWith(".mp3") }?.forEach { file ->
      assets.openFd("milo/$file").use {
        samples[file.removeSuffix(".mp3")] = audio.load(it, 1)
      }
    }
  }

  private fun start(audio: SoundPool, id: Int, volume: Float) {
    pending = null
    // Also guard delayed loads and the gap between Android playback polls.
    if (media?.isMusicActive == true) return
    val rate = listOf(1f, .95f, 1.06f).filter { it != lastRates[id] }.random()
    lastRates[id] = rate
    current = audio.play(id, volume, volume, 1, 0, rate)
  }

  @Synchronized fun play(name: String, gain: Double) {
    stop()
    val audio = pool ?: return
    val id = samples[name] ?: return
    val volume = gain.coerceIn(0.0, 1.0).toFloat()
    if (id in ready) start(audio, id, volume) else pending = id to volume
  }

  @Synchronized fun stop() {
    pending = null
    if (current != 0) pool?.stop(current)
    current = 0
  }

  @Synchronized fun close() {
    stop()
    removePlaybackListener?.invoke()
    removePlaybackListener = null
    pool?.release()
    media = null
    pool = null
    lastRates.clear()
    samples.clear()
    ready.clear()
  }
}
