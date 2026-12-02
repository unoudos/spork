package com.spork.tu_tiempostate_loadcapacitor

import android.content.Context
import android.webkit.JavascriptInterface
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

class SporkBridge(private val context: Context) {

  private val client = OkHttpClient()

  @JavascriptInterface
  fun httpGet(url: String): String {
    return try {
      val request = Request.Builder().url(url).build()
      val response = client.newCall(request).execute()
      val body = response.body?.string() ?: ""
      if (!response.isSuccessful) "__ERR__:HTTP ${response.code}: $url"
      else body
    } catch (e: Exception) {
      "__ERR__:${e.message}"
    }
  }

  @JavascriptInterface
  fun httpPost(url: String, body: String, contentType: String): String {
    return try {
      val mediaType = contentType.toMediaType()
      val requestBody = body.toRequestBody(mediaType)
      val request = Request.Builder().url(url).post(requestBody).build()
      val response = client.newCall(request).execute()
      val respBody = response.body?.string() ?: ""
      if (!response.isSuccessful) "__ERR__:HTTP ${response.code}: $url"
      else respBody
    } catch (e: Exception) {
      "__ERR__:${e.message}"
    }
  }
}
