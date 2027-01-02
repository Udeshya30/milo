package com.milo.viewer

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import expo.modules.kotlin.Promise
import android.media.SoundPool


// Short, local effects on a single channel. No request for audio focus.
internal class ReactionSounds {
  private var media: AudioManager? = null
  private var voice: MediaPlayer? = null
  private var completion: Promise? = null
  private val attributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
  private var pool: SoundPool? = null
  private val samples = mutableMapOf<String, Int>()
  private val ready = mutableSetOf<Int>()
  private val lastRates = mutableMapOf<Int, Float>()
  private var current = 0
  private var pending: Pair<Int, Float>? = null

  @Synchronized fun prepare(context: Context) {
    if (pool != null) return
    val audio = SoundPool.Builder().setMaxStreams(1).setAudioAttributes(attributes).build()
    media = context.applicationContext.getSystemService(AudioManager::class.java)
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
    if (media?.let { MediaKeys.active(it) } == true) return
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

  // Stream one spoken line at a time. SoundPool truncates long samples,
  // and WebView playback is tagged as media on Android.
  @Synchronized fun speak(context: Context, name: String, gain: Double, rate: Double, result: Promise) {
    stop()
    if (!name.matches(Regex("(Pip|Buddy|Alt[12])[A-Za-z0-9 ]+")) ||
        media?.let { MediaKeys.active(it) } != false) {
      result.resolve(false)
      return
    }
    val player = MediaPlayer()
    voice = player
    completion = result
    try {
      player.setAudioAttributes(attributes)
      context.assets.openFd("$name.mp3").use { player.setDataSource(it.fileDescriptor, it.startOffset, it.length) }
      player.setOnCompletionListener { finish(it, true) }
      player.setOnErrorListener { source, _, _ -> finish(source, false); true }
      player.setOnPreparedListener { source ->
        synchronized(this) {
          if (voice === source) {
            runCatching {
              val volume = gain.coerceIn(0.0, 1.0).toFloat()
              source.setVolume(volume, volume)
              val speed = rate.coerceIn(0.9, 1.2).toFloat()
              if (speed != 1f) source.playbackParams = source.playbackParams.setPitch(speed).setSpeed(speed)
              source.start()
            }.onFailure { finish(source, false) }
          }
        }
      }
      player.prepareAsync()
    } catch (_: Exception) {
      finish(player, false)
    }
  }

  @Synchronized private fun finish(player: MediaPlayer, ended: Boolean) {
    if (player !== voice) return
    voice = null
    player.release()
    completion?.resolve(ended)
    completion = null
  }

  @Synchronized fun stop() {
    voice?.let { finish(it, false) }
    pending = null
    if (current != 0) pool?.stop(current)
    current = 0
  }

  @Synchronized fun close() {
    stop()
    pool?.release()
    media = null
    pool = null
    lastRates.clear()
    samples.clear()
    ready.clear()
  }
}
