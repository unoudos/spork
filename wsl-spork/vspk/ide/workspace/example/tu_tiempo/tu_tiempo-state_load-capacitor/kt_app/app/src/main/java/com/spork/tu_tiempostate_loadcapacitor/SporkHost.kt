package com.spork.tu_tiempostate_loadcapacitor

import android.app.Activity
import android.content.Context
import android.webkit.WebView
import org.json.JSONObject

// Generado por Spork (target kt) — utilidades compartidas por los plugins nativos spk.*
object SporkHost {
  val permCallbacks = HashMap<Int, (Boolean) -> Unit>()
  val resultCallbacks = HashMap<Int, (Int, android.content.Intent?) -> Unit>()

  fun web(context: Context): WebView? {
    val act = context as? Activity ?: return null
    val root = act.findViewById<android.view.ViewGroup>(android.R.id.content)
    return root.getChildAt(0) as? WebView
  }

  /** Resuelve la promesa pendiente id en el JS (window.__spkResolve). */
  fun resolve(context: Context, id: String, json: String) {
    val w = web(context) ?: return
    w.post {
      w.evaluateJavascript("window.__spkResolve(" + JSONObject.quote(id) + "," + JSONObject.quote(json) + ")", null)
    }
  }

  /** Envía un evento continuo al JS (window.__spkEmit): sensores, posición… */
  fun emit(context: Context, id: String, json: String) {
    val w = web(context) ?: return
    w.post {
      w.evaluateJavascript("window.__spkEmit(" + JSONObject.quote(id) + "," + JSONObject.quote(json) + ")", null)
    }
  }
}
