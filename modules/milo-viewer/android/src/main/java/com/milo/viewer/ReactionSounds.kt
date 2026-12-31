package com.milo.viewer

import android.content.Context
import android.media.AudioAttributes
import android.media.SoundPool

// Short, local effects on a single channel. No request for audio focus.
internal class ReactionSounds {
  private var pool: SoundPool? = null
  private val samples = mutableMapOf<String, Int>()
  private val ready = mutableSetOf<Int>()
  private var current = 0
  private var pending: Pair<Int, Float>? = null

  @Synchronized fun prepare(context: Context) {
    if (pool != null) return
    val audio = SoundPool.Builder().setMaxStreams(1).setAudioAttributes(
      AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    ).build()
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
    current = audio.play(id, volume, volume, 1, 0, 1f)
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
    pool?.release()
    pool = null
    samples.clear()
    ready.clear()
  }
}
