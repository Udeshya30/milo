package com.milo.viewer

import okhttp3.*
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

class ViewerServerTest {
  @Test fun singleUseAndOfferAnswer() {
    val events=LinkedBlockingQueue<String>()
    val server=ViewerServer("127.0.0.1","page","script") { type,sdp -> events.offer(type+sdp) }
    val client=OkHttpClient()
    server.start(10000,true)
    val origin=server.link.substringBefore("/#")
    val token=server.link.substringAfter('#')
    val results=LinkedBlockingQueue<String>()
    fun join(secret:String): WebSocket {
      val req=Request.Builder().url("$origin/connect").header("Origin",origin).build()
      return client.newWebSocket(req,object:WebSocketListener(){
        override fun onOpen(socket:WebSocket,response:Response){
          socket.send("""{"type":"join","id":"$secret"}""")
        }
        override fun onMessage(socket:WebSocket,text:String){
          val msg=JSONObject(text)
          results.offer(msg.getString("type")+msg.optString("sdp"))
        }
        override fun onClosing(socket:WebSocket,code:Int,reason:String){
          socket.close(1000,"")
          results.offer("closed")
        }
        override fun onFailure(socket:WebSocket,error:Throwable,response:Response?){
          results.offer("rejected")
        }
      })
    }
    try{
      assertEquals(48,token.length)
      client.newCall(Request.Builder().url(origin).build()).execute().use {
        assertEquals("page",it.body?.string())
      }
      join("invalid")
      assertEquals("closed",results.poll(4,TimeUnit.SECONDS))
      val peer=join(token)
      assertEquals("joined",results.poll(4,TimeUnit.SECONDS))
      assertEquals("joined",events.poll(4,TimeUnit.SECONDS))
      join(token)
      assertEquals("rejected",results.poll(4,TimeUnit.SECONDS))
      peer.send("""{"type":"offer","sdp":"test-offer"}""")
      assertEquals("offertest-offer",events.poll(4,TimeUnit.SECONDS))
      server.answer("test-answer")
      assertEquals("answertest-answer",results.poll(4,TimeUnit.SECONDS))
      peer.close(1000,"")
      assertEquals("closed",events.poll(4,TimeUnit.SECONDS))
    }finally{
      server.stop()
      client.dispatcher.cancelAll()
      client.dispatcher.executorService.shutdownNow()
      client.connectionPool.evictAll()
    }
  }
}
