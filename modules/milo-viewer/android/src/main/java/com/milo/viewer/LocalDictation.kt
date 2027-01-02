package com.milo.viewer

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import expo.modules.kotlin.Promise
import java.util.Locale

// One foreground utterance. Never fall back to a network recognition service.
internal class LocalDictation {
  private val main = Handler(Looper.getMainLooper())
  private var current: SpeechRecognizer? = null
  private var pending: Promise? = null
  private val timeout = Runnable { finish("timeout") }

  fun cancel() { main.post { finish("cancelled") } }

  private fun finish(reason: String, text: String? = null) {
    val callback = pending ?: return
    pending = null
    main.removeCallbacks(timeout)
    val recognizer = current
    current = null
    runCatching { recognizer?.destroy() }
    if (!text.isNullOrBlank()) callback.resolve(text)
    else callback.reject("MILO_$reason", reason, null)
  }

  fun listen(context: Context, callback: Promise) {
    main.post {
      finish("cancelled")
      pending = callback
      try {
        if (Build.VERSION.SDK_INT < 31 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
          finish("unavailable")
          return@post
        }
        val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
        current = recognizer
        recognizer.setRecognitionListener(object : RecognitionListener {
          override fun onResults(results: Bundle?) {
            if (current === recognizer) finish("empty",
              results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim())
          }
          override fun onError(error: Int) {
            if (current === recognizer) finish(when (error) {
              SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE, SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED -> "language"
              SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "permission"
              else -> "empty"
            })
          }
          override fun onReadyForSpeech(params: Bundle?) {}
          override fun onBeginningOfSpeech() {}
          override fun onRmsChanged(rmsdB: Float) {}
          override fun onBufferReceived(buffer: ByteArray?) {}
          override fun onEndOfSpeech() {}
          override fun onPartialResults(partialResults: Bundle?) {}
          override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        val locale = Locale.getDefault()
        recognizer.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE, if (locale.language == "en") locale.toLanguageTag() else "en-US")
          putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
          putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        })
        main.postDelayed(timeout, 20000)
      } catch (_: Exception) { finish("unavailable") }
    }
  }
}
