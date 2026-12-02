package com.spork.vortex_cuantico

import android.annotation.SuppressLint
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebSettings
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewAssetLoader.AssetsPathHandler

// Generado por Spork (target kt) — no editar a mano.
class MainActivity : AppCompatActivity() {

  private lateinit var webView: WebView

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    webView = WebView(this)
    setContentView(webView)

    webView.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      cacheMode = WebSettings.LOAD_NO_CACHE
    }

    val assetLoader = WebViewAssetLoader.Builder()
      .addPathHandler("/assets/", AssetsPathHandler(this))
      .build()

    webView.addJavascriptInterface(SporkBridge(this), "SporkBridge")



    webView.webViewClient = object : WebViewClient() {
      override fun shouldInterceptRequest(
        view: WebView,
        request: WebResourceRequest
      ): WebResourceResponse? {
        return assetLoader.shouldInterceptRequest(request.url)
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
}
