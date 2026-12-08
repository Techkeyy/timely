package ledgeapp.keepalive

import android.content.Intent
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class WalletKeepAliveModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LedgeWalletKeepAlive")

    AsyncFunction("start") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      val intent = Intent(context, WalletKeepAliveService::class.java)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
      true
    }

    AsyncFunction("stop") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      context.stopService(Intent(context, WalletKeepAliveService::class.java))
    }
  }
}
