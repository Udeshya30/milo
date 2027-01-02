package com.milo.viewer

import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.net.Inet4Address

class MiloViewerModule : Module() {
  private val dictation = LocalDictation()
  private val sounds = ReactionSounds()
  private val spotify = SpotifyTitle()
  @Volatile private var server: ViewerServer? = null
  @Volatile private var current = ""

  private fun wifiHost(): String {
    val context = requireNotNull(appContext.reactContext)
    val manager = context.getSystemService(ConnectivityManager::class.java)
    val wifi = manager.activeNetwork
    check(manager.getNetworkCapabilities(wifi)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true)
    return requireNotNull(manager.getLinkProperties(wifi)?.linkAddresses?.map { it.address }
      ?.firstOrNull { it is Inet4Address && it.isSiteLocalAddress }?.hostAddress)
  }

  @Synchronized private fun shutdown() {
    val previous = server
    server = null
    current = ""
    previous?.stop()
  }

  @Synchronized private fun startViewer(id:String,html:String,script:String):String {
    shutdown()
    val instance=ViewerServer(wifiHost(),html,script) { type,sdp ->
      if(current==id) sendEvent("viewerEvent",mapOf("session" to id,"type" to type,"sdp" to sdp))
    }
    instance.start(30000,true)
    server=instance
    current=id
    return instance.link
  }

  override fun definition() = ModuleDefinition {
    Name("MiloViewer")
    Events("viewerEvent")
    AsyncFunction("dictate") { promise: expo.modules.kotlin.Promise ->
      sounds.stop()
      dictation.listen(requireNotNull(appContext.reactContext), promise)
    }
    AsyncFunction("cancelDictation") { dictation.cancel() }
    AsyncFunction("prepareReactions") {
      sounds.prepare(requireNotNull(appContext.reactContext))
    }
    AsyncFunction("playReaction") { name:String, gain:Double -> sounds.play(name, gain) }
    AsyncFunction("playVoice") { name:String, gain:Double, rate:Double, result:expo.modules.kotlin.Promise ->
      sounds.speak(requireNotNull(appContext.reactContext), name, gain, rate, result)
    }
    AsyncFunction("spotifyTitle") {
      spotify.read(requireNotNull(appContext.reactContext))
    }
    AsyncFunction("musicActive") {
      MediaKeys(requireNotNull(appContext.reactContext)).active()
    }
    AsyncFunction("pressMediaKey") { action:String ->
      MediaKeys(requireNotNull(appContext.reactContext)).press(action)
    }
    AsyncFunction("startViewer") { id:String,html:String,script:String -> startViewer(id,html,script) }
    AsyncFunction("answer") { id:String,sdp:String -> if(current==id) server?.answer(sdp); Unit }
    AsyncFunction("heartbeat") { id:String -> if(current==id) server?.heartbeat(); Unit }
    AsyncFunction("stopViewer") { id:String -> if(current==id) shutdown() }
    OnActivityEntersBackground { dictation.cancel(); sounds.stop(); spotify.close(); shutdown() }
    OnDestroy { dictation.cancel(); sounds.close(); spotify.close(); shutdown() }
  }
}
