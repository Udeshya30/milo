package com.milo.viewer

import fi.iki.elonen.NanoWSD
import fi.iki.elonen.NanoWSD.WebSocketFrame.CloseCode
import java.io.IOException
import java.security.SecureRandom
import java.util.concurrent.atomic.AtomicReference
import org.json.JSONObject

// One in-memory session. The token travels in the URL fragment and is redeemed
// only by the viewer's explicit join. Audio/video go directly over WebRTC.
class ViewerServer(
  private val host: String,
  private val html: String,
  private val js: String,
  private val event: (String, String) -> Unit
) : NanoWSD(host, 0) {
  private val peer = AtomicReference<WebSocket?>(null)
  private val token = ByteArray(24).also { SecureRandom().nextBytes(it) }
    .joinToString("") { (it.toInt() and 255).toString(16).padStart(2, '0') }
  private val address get() = "$host:$listeningPort"
  val link get() = "http://$address/#$token"

  override fun serve(session: IHTTPSession): Response {
    if (session.method != Method.GET || session.headers["host"] != address)
      return denied()
    if (isWebsocketRequested(session) &&
      (session.uri != "/connect" || session.headers["origin"] != "http://$address" || peer.get()!=null))
      return denied()
    return super.serve(session)
  }

  private fun denied() = newFixedLengthResponse(Response.Status.NOT_FOUND, "text/plain", "Unavailable")

  override fun serveHttp(session: IHTTPSession): Response {
    val page = when (session.uri) {
      "/" -> newFixedLengthResponse(Response.Status.OK, "text/html; charset=utf-8", html)
      "/viewer.js" -> newFixedLengthResponse(Response.Status.OK, "text/javascript; charset=utf-8", js)
      else -> return denied()
    }
    page.addHeader("Cache-Control","no-store")
    page.addHeader("Permissions-Policy","camera=(), microphone=()")
    page.addHeader("Referrer-Policy","no-referrer")
    page.addHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self' ws://$address; media-src blob:; frame-ancestors 'none'; base-uri 'none'")
    return page
  }

  override fun openWebSocket(handshake: IHTTPSession): WebSocket = object : WebSocket(handshake) {
    private var offered = false
    override fun onOpen() {}
    override fun onPong(pong: WebSocketFrame) {}
    override fun onException(exception: IOException) {}
    override fun onClose(code: CloseCode?, reason: String?, remote: Boolean) {
      if (peer.get() === this) event("closed","")
    }
    override fun onMessage(message: WebSocketFrame) {
      try {
        val data = message.textPayload
        require(data.length <= 65536)
        val msg = JSONObject(data)
        if (peer.get() !== this) {
          require(msg.getString("type")=="join" && msg.getString("id")==token && peer.compareAndSet(null,this))
          event("joined","")
          send("""{"type":"joined"}""")
        } else {
          require(!offered && msg.getString("type")=="offer")
          offered=true
          event("offer",msg.getString("sdp"))
        }
      } catch (_: Exception) {
        close(CloseCode.PolicyViolation,"Invalid session",false)
      }
    }
  }

  fun answer(sdp:String) {
    peer.get()?.send(JSONObject().put("type","answer").put("sdp",sdp).toString())
  }
  fun heartbeat() {
    peer.get()?.ping(byteArrayOf(1))
  }
}
