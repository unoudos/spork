package com.spork.sstv

import android.annotation.SuppressLint
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebChromeClient
import android.webkit.PermissionRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebSettings
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewAssetLoader.AssetsPathHandler

// Generado por Spork (target kt) — no editar a mano.
class MainActivity : AppCompatActivity() {

  private lateinit var webView: WebView

  // Proxy HTTP sin CORS (igual que el /proxy?url= de vspk): la página pide https://appassets.androidplatform.net/proxy?url=<URL codificada>
  // y aquí se descarga con OkHttp. shouldInterceptRequest corre en hilos del WebView, así que varias peticiones salen en paralelo.
  private val proxyClient = okhttp3.OkHttpClient()
  private var mediaReq = 0

  private fun proxyResponse(request: WebResourceRequest): WebResourceResponse? {
    val u = request.url
    if (u.host != "appassets.androidplatform.net" || u.path != "/proxy") return null
    val cors = "Access-Control-Allow-Origin"
    fun fail(code: Int, reason: String, msg: String) = WebResourceResponse(
      "text/plain", "utf-8", code, reason, mapOf(cors to "*"), java.io.ByteArrayInputStream(msg.toByteArray())
    )
    val target = u.getQueryParameter("url") ?: return fail(400, "Bad Request", "missing url")
    return try {
      val resp = proxyClient.newCall(
        okhttp3.Request.Builder().url(target).header("User-Agent", "spork/1.0").build()
      ).execute()
      val ct = resp.header("Content-Type") ?: "application/octet-stream"
      val mime = ct.substringBefore(';').trim()
      val charset = Regex("charset=([^;]+)", RegexOption.IGNORE_CASE).find(ct)?.groupValues?.get(1)?.trim()?.trim('"')
      val code = if (resp.code in 200..299 || resp.code in 400..599) resp.code else 502
      WebResourceResponse(
        mime, charset, code, resp.message.ifBlank { "OK" },
        mapOf("Content-Type" to ct, cors to "*"),
        resp.body?.byteStream() ?: java.io.ByteArrayInputStream(ByteArray(0))
      )
    } catch (e: Exception) {
      fail(502, "Bad Gateway", "proxy error: ${e.message}")
    }
  }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    webView = WebView(this)
    setContentView(webView)

    webView.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      cacheMode = WebSettings.LOAD_NO_CACHE
      mediaPlaybackRequiresUserGesture = false   // audio/vídeo con autoplay sin tocar la pantalla antes
    }

    val assetLoader = WebViewAssetLoader.Builder()
      .addPathHandler("/assets/", AssetsPathHandler(this))
      .build()

    webView.addJavascriptInterface(SporkBridge(this), "SporkBridge")

    // Permisos que pide la página (getUserMedia / navigator.geolocation): el WebView avisa a la app; aquí se pide el permiso de Android y se concede a la página.
    webView.webChromeClient = object : WebChromeClient() {
      override fun onPermissionRequest(request: PermissionRequest) {
        runOnUiThread {
          if (request.origin.host != "appassets.androidplatform.net") { request.deny(); return@runOnUiThread }
          val wanted = request.resources.filter {
            it == PermissionRequest.RESOURCE_VIDEO_CAPTURE || it == PermissionRequest.RESOURCE_AUDIO_CAPTURE
          }.toTypedArray()
          if (wanted.isEmpty()) { request.deny(); return@runOnUiThread }
          val needed = ArrayList<String>()
          for (r in wanted) {
            if (r == PermissionRequest.RESOURCE_VIDEO_CAPTURE) needed.add(android.Manifest.permission.CAMERA)
            if (r == PermissionRequest.RESOURCE_AUDIO_CAPTURE) needed.add(android.Manifest.permission.RECORD_AUDIO)
          }
          val missing = needed.filter {
            androidx.core.content.ContextCompat.checkSelfPermission(this@MainActivity, it) != android.content.pm.PackageManager.PERMISSION_GRANTED
          }
          if (missing.isEmpty()) { request.grant(wanted); return@runOnUiThread }
          val code = 7401 + (mediaReq++ % 50)
          SporkHost.permCallbacks[code] = { ok -> if (ok) { request.grant(wanted) } else { request.deny() } }
          androidx.core.app.ActivityCompat.requestPermissions(this@MainActivity, missing.toTypedArray(), code)
        }
      }
    }



    webView.webViewClient = object : WebViewClient() {
      override fun shouldInterceptRequest(
        view: WebView,
        request: WebResourceRequest
      ): WebResourceResponse? {
        return proxyResponse(request) ?: assetLoader.shouldInterceptRequest(request.url)
      }

      override fun onPageFinished(view: WebView, url: String) {
        webView.evaluateJavascript("""
          (function() {
            window.http_get = function(url) {
              return new Promise(function(resolve, reject) {
                try {
                  var result = window.SporkBridge.httpGet(url);
                  if (result.startsWith('__ERR__:')) {
                    reject(new Error(result.substring(8)));
                  } else {
                    resolve(result);
                  }
                } catch(e) {
                  reject(e);
                }
              });
            };
            window.http_post = function(url, body, contentType) {
              return new Promise(function(resolve, reject) {
                try {
                  var ct = contentType || 'application/json';
                  var result = window.SporkBridge.httpPost(url, body || '', ct);
                  if (result.startsWith('__ERR__:')) {
                    reject(new Error(result.substring(8)));
                  } else {
                    resolve(result);
                  }
                } catch(e) {
                  reject(e);
                }
              });
            };
          })();
        """.trimIndent(), null)
      }
    }

    webView.loadUrl("https://appassets.androidplatform.net/assets/index.html")
  }

  override fun onBackPressed() {
    if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
  }

  // Los plugins nativos (spk.camera, spk.geolocation…) registran aquí sus callbacks.
  @Deprecated("Deprecated in Java")
  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    SporkHost.permCallbacks.remove(requestCode)?.invoke(grantResults.isNotEmpty() && grantResults.all { it == android.content.pm.PackageManager.PERMISSION_GRANTED })
  }

  @Deprecated("Deprecated in Java")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: android.content.Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    SporkHost.resultCallbacks.remove(requestCode)?.invoke(resultCode, data)
  }
}
