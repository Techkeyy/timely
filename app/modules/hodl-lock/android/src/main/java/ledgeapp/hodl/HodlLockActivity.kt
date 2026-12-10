package ledgeapp.hodl

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import java.util.Locale
import org.json.JSONObject

/** Plain native Pause card (no React Native) so it can appear within a second of the locked app. */
class HodlLockActivity : Activity() {
  private val handler = Handler(Looper.getMainLooper())
  private var pkg: String = ""
  private var detectedAt = 0L
  private var shownLogged = false
  private var verifying = false
  private var verifyToken = 0
  private var softRefreshing = false
  private var holdButton: HoldToOpenButton? = null

  // If the fresh check can't finish in 4 s, step aside: never trap the user.
  private val verifyDeadline = Runnable {
    if (verifying) {
      verifyToken++
      verifying = false
      failOpen("verify_timeout")
    }
  }

  private val staleWatch =
    object : Runnable {
      override fun run() {
        // Never trap the user: if the watcher goes quiet while the card is up, check or step aside.
        if (!isDemo() && HodlStore.isStale(this@HodlLockActivity)) {
          verify("card_open")
          handler.postDelayed(this, 30_000)
          return
        }
        if (holdButton?.isHolding != true) render()
        handler.postDelayed(this, 30_000)
      }
    }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    readIntent(intent)
    if (!isDemo() && HodlStore.isStale(this)) {
      verify("card_create")
      return
    }
    render()
    maybeSoftRefresh()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    readIntent(intent)
    shownLogged = false
    if (!isDemo() && HodlStore.isStale(this)) {
      verify("card_new_intent")
      return
    }
    render()
    maybeSoftRefresh()
  }

  override fun onResume() {
    super.onResume()
    if (!shownLogged) {
      shownLogged = true
      val latency = if (detectedAt > 0) System.currentTimeMillis() - detectedAt else -1
      HodlStore.log(this, "shown", "pkg=$pkg latencyMs=$latency")
    }
    handler.removeCallbacks(staleWatch)
    handler.postDelayed(staleWatch, 30_000)
  }

  override fun onPause() {
    handler.removeCallbacks(staleWatch)
    super.onPause()
  }

  override fun onDestroy() {
    handler.removeCallbacksAndMessages(null)
    super.onDestroy()
  }

  /** Data is stale (Doze froze the watcher): fetch a fresh bag now, then decide. */
  private fun verify(src: String) {
    if (verifying) return
    verifying = true
    val token = ++verifyToken
    val started = System.currentTimeMillis()
    HodlStore.log(this, "verify_start", "pkg=$pkg src=$src")
    renderChecking()
    handler.removeCallbacks(verifyDeadline)
    handler.postDelayed(verifyDeadline, 4_000)
    val app = applicationContext
    Thread {
      val ok = try { HodlChecker.check(app, 3_000) } catch (e: Throwable) { false }
      handler.post { onVerified(token, ok, started) }
    }.start()
  }

  private fun onVerified(token: Int, ok: Boolean, started: Long) {
    if (token != verifyToken || isFinishing || isDestroyed) return
    verifying = false
    handler.removeCallbacks(verifyDeadline)
    val now = System.currentTimeMillis()
    val ms = now - started
    if (!ok || HodlStore.isStale(this, now)) {
      failOpen("verify_fail")
      return
    }
    if (now <= HodlStore.unlockedUntil(this)) {
      // The fresh bag crossed the rule: the apps are open, let this one through.
      HodlStore.log(this, "verify_unlocked", "pkg=$pkg ms=$ms")
      finish()
      return
    }
    HodlStore.log(this, "verify_ok", "pkg=$pkg ms=$ms")
    render()
  }

  /**
   * The card is already showing fresh-enough data; refresh it quietly in the background when it is
   * older than a minute (or for the demo, which may have no data yet). Never fails open by itself.
   */
  private fun maybeSoftRefresh() {
    if (softRefreshing || verifying) return
    val last = HodlStore.lastCheckAt(this)
    if (last > 0 && System.currentTimeMillis() - last < 60_000) return
    softRefreshing = true
    if (isDemo() && HodlStore.lastBagJson(this) == null) render()
    val app = applicationContext
    Thread {
      val ok = try { HodlChecker.check(app, 4_000) } catch (e: Throwable) { false }
      handler.post {
        softRefreshing = false
        if (isFinishing || isDestroyed || verifying) return@post
        if (!isDemo() && ok && System.currentTimeMillis() <= HodlStore.unlockedUntil(this)) {
          HodlStore.log(this, "refresh_unlocked", "pkg=$pkg")
          finish()
          return@post
        }
        if (holdButton?.isHolding != true) render()
      }
    }.start()
  }

  private fun failOpen(reason: String) {
    HodlStore.log(this, "failopen", "pkg=$pkg src=$reason")
    try {
      Toast.makeText(applicationContext, "Timely couldn't check your bag, so it's letting you in", Toast.LENGTH_SHORT).show()
    } catch (ignored: Throwable) {
    }
    finish()
  }

  @Deprecated("Deprecated in Java")
  override fun onBackPressed() {
    close()
  }

  private fun readIntent(i: Intent?) {
    pkg = i?.getStringExtra(EXTRA_PKG) ?: ""
    detectedAt = i?.getLongExtra(EXTRA_DETECTED_AT, 0L) ?: 0L
  }

  private fun isDemo() = pkg == HodlStore.DEMO_PACKAGE

  private fun appLabel(): String {
    if (isDemo()) return "Phantom"
    return try {
      val info = packageManager.getApplicationInfo(pkg, 0)
      packageManager.getApplicationLabel(info).toString()
    } catch (ignored: Exception) {
      KNOWN_LABELS[pkg] ?: pkg
    }
  }

  // --- Views ---

  private fun dp(v: Int): Int =
    TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

  private fun text(
    value: String,
    sizeSp: Float,
    color: Int,
    face: Typeface = Typeface.DEFAULT,
    topDp: Int = 0,
    bottomDp: Int = 0,
  ): TextView =
    TextView(this).apply {
      text = value
      setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp)
      setTextColor(color)
      typeface = face
      setLineSpacing(0f, 1.15f)
      setPadding(0, dp(topDp), 0, dp(bottomDp))
    }

  private fun column(): Pair<ScrollView, LinearLayout> {
    val col =
      LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(dp(28), dp(40), dp(28), dp(32))
      }
    val scroll =
      ScrollView(this).apply {
        setBackgroundColor(BG)
        isFillViewport = true
        addView(col, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
      }
    return Pair(scroll, col)
  }

  private fun eyebrow(): TextView =
    text(if (isDemo()) "TIMELY · DEMO" else "TIMELY", 12f, MUTED, Typeface.MONOSPACE, bottomDp = 10).apply {
      letterSpacing = 0.24f
    }

  private fun headline(): TextView = text("Pause.", 52f, INK, Typeface.create(Typeface.SERIF, Typeface.NORMAL))

  private fun renderChecking() {
    holdButton = null
    val (scroll, col) = column()
    col.addView(eyebrow())
    col.addView(headline())
    col.addView(text("You opened ${appLabel()}.", 22f, INK, topDp = 4))
    col.addView(text("Checking your bag…", 18f, MUTED, topDp = 20))
    setContentView(scroll)
  }

  private fun render() {
    val now = System.currentTimeMillis()
    val label = appLabel()
    val bagRaw = HodlStore.lastBagJson(this)
    val bag = try { if (bagRaw != null) JSONObject(bagRaw) else null } catch (e: Exception) { null }
    val solOnly = bag?.optBoolean("solOnly", false) ?: (HodlStore.owner(this) == null)
    val total = bag?.optDouble("totalUsd", Double.NaN) ?: Double.NaN
    val move = HodlStore.movePct(this)
    val threshold = HodlStore.thresholdPct(this)
    val checkedAt = HodlStore.lastCheckAt(this)

    val (scroll, col) = column()
    col.addView(eyebrow())
    col.addView(headline())
    col.addView(text("You opened $label.", 22f, INK, topDp = 4))

    // The bag line.
    val bagLine =
      when {
        bag == null || total.isNaN() ->
          if (softRefreshing) "Checking prices…" else "Your bag hasn't been checked yet."
        else -> {
          val what = if (solOnly) "SOL" else "Your bag"
          val moveText = if (move != null) " · ${HodlChecker.signedPct(move)} since you locked" else ""
          "$what ${money(total)}$moveText"
        }
      }
    col.addView(text(bagLine, 19f, INK, Typeface.DEFAULT, topDp = 24, bottomDp = 4))

    // Up to three holdings with CoinGecko 24h change.
    if (bag != null && !solOnly) {
      val holdings = HodlStore.lastBagHoldings(this).sortedByDescending { it.usd }.take(3)
      if (holdings.isEmpty()) {
        col.addView(text("No priced tokens in this wallet.", 15f, MUTED, topDp = 4))
      } else {
        col.addView(text("Top holdings · 24h change", 13f, MUTED, topDp = 8, bottomDp = 2))
        for (h in holdings) col.addView(holdingRow(h))
      }
    }

    // The rule, in plain words.
    val thresholdText =
      if (threshold == Math.floor(threshold.toDouble()).toFloat()) threshold.toInt().toString()
      else String.format(Locale.US, "%.1f", threshold)
    val subject = if (solOnly) "SOL moves" else "your bag moves"
    var rule = "Opens by itself if $subject $thresholdText% either way."
    if (HodlStore.windowEnabled(this)) {
      rule += " Next open window: ${HodlStore.formatMinute(HodlStore.windowStartMinute(this))}."
    }
    col.addView(text(rule, 16f, MUTED, topDp = 18))

    col.addView(text("Nothing to do right now.", 22f, INK, topDp = 22, bottomDp = 10))

    col.addView(closeButton("Close $label"))
    val hold =
      HoldToOpenButton(this, "Hold to open anyway", INK, ACCENT, HOLD_MS) { openAnyway() }.apply {
        layoutParams =
          LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(12)
          }
      }
    holdButton = hold
    col.addView(hold)

    val checked = if (checkedAt > 0) "checked ${ago(now - checkedAt)}" else "not checked yet"
    col.addView(text("Prices: CoinGecko · $checked", 13f, MUTED, topDp = 20))
    if (isDemo()) {
      col.addView(
        text("Demo: nothing is locked. This is the card you'd see when you open a locked app.", 13f, MUTED, topDp = 4),
      )
    }
    setContentView(scroll)
  }

  private fun holdingRow(h: Holding): View {
    val row =
      LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(0, dp(6), 0, dp(6))
      }
    val sym =
      text(h.symbol.ifEmpty { "?" }, 16f, INK, Typeface.MONOSPACE).apply {
        maxLines = 1
        layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
      }
    val value = text(money(h.usd), 16f, INK, Typeface.MONOSPACE)
    val change =
      text(
        if (h.change24hPct != null) HodlChecker.signedPct(h.change24hPct) else "—",
        15f,
        MUTED,
        Typeface.MONOSPACE,
      ).apply {
        gravity = Gravity.END
        layoutParams = LinearLayout.LayoutParams(dp(84), ViewGroup.LayoutParams.WRAP_CONTENT)
      }
    row.addView(sym)
    row.addView(value)
    row.addView(change)
    return row
  }

  private fun closeButton(label: String): Button =
    Button(this).apply {
      text = label
      isAllCaps = false
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
      setTextColor(BG)
      stateListAnimator = null
      background =
        GradientDrawable().apply {
          cornerRadius = dp(14).toFloat()
          setColor(INK)
        }
      minHeight = dp(56)
      setOnClickListener { close() }
      layoutParams =
        LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
          topMargin = dp(12)
        }
    }

  private fun openAnyway() {
    if (isDemo()) {
      HodlStore.log(this, "demo_open_anyway")
      finish()
      return
    }
    HodlStore.setUnlockedUntil(this, System.currentTimeMillis() + HodlStore.UNLOCK_MS)
    HodlStore.log(this, "open_anyway", "pkg=$pkg")
    finish()
  }

  /** Real card: go to the home screen. Demo: back to Timely. */
  private fun close() {
    if (isDemo()) {
      HodlStore.log(this, "demo_close")
      finish()
      return
    }
    HodlStore.log(this, "go_back", "pkg=$pkg")
    try {
      startActivity(
        Intent(Intent.ACTION_MAIN).apply {
          addCategory(Intent.CATEGORY_HOME)
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        },
      )
    } catch (ignored: Exception) {
    }
    finish()
  }

  private fun money(v: Double): String = String.format(Locale.US, "$%,.2f", v)

  private fun ago(ms: Long): String {
    val min = ms / 60_000
    return when {
      min < 1 -> "just now"
      min < 60 -> "$min min ago"
      else -> "${min / 60} h ago"
    }
  }

  companion object {
    const val EXTRA_PKG = "pkg"
    const val EXTRA_DETECTED_AT = "detectedAt"
    const val EXTRA_STALE_AT_DETECT = "staleAtDetect"
    const val HOLD_MS = 2_000L

    val BG: Int = Color.parseColor("#111111")
    val INK: Int = Color.parseColor("#F4EFE6")
    val MUTED: Int = Color.parseColor("#A8A39A")
    val ACCENT: Int = Color.parseColor("#2F6B4A")

    val KNOWN_LABELS =
      mapOf(
        "app.phantom" to "Phantom",
        "com.solflare.mobile" to "Solflare",
        "app.backpack.mobile" to "Backpack",
        "ag.jup.jupiter.android" to "Jupiter",
        "com.dexscreener" to "DEX Screener",
        "org.telegram.messenger" to "Telegram",
        "com.binance.dev" to "Binance",
        "com.coinbase.android" to "Coinbase",
        "com.bybit.app" to "Bybit",
        "com.okinc.okex.gp" to "OKX",
      )
  }
}

/**
 * "Hold to open anyway": opening needs a 2-second press with a visible fill, so it is a deliberate
 * choice. Driven by a Handler tick (not ValueAnimator) so it still takes 2 s when Battery saver
 * turns system animations off.
 */
class HoldToOpenButton(
  context: Context,
  private val label: String,
  ink: Int,
  fill: Int,
  private val holdMs: Long,
  private val onComplete: () -> Unit,
) : View(context) {
  private val density = resources.displayMetrics.density
  private var progress = 0f
  private var downAt = 0L
  private var done = false
  var isHolding = false
    private set

  private val strokePaint =
    Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = density
      color = (ink and 0x00FFFFFF) or 0x77000000
    }
  private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; color = fill }
  private val textPaint =
    Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = ink
      textAlign = Paint.Align.CENTER
      textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 17f, resources.displayMetrics)
    }
  private val rect = RectF()
  private val clip = Path()

  private val tick =
    object : Runnable {
      override fun run() {
        if (isHolding) {
          progress = ((SystemClock.uptimeMillis() - downAt).toFloat() / holdMs.toFloat()).coerceAtMost(1f)
          invalidate()
          if (progress >= 1f) {
            isHolding = false
            done = true
            onComplete()
            return
          }
          postDelayed(this, 16)
        } else if (progress > 0f && !done) {
          progress = (progress - 0.08f).coerceAtLeast(0f)
          invalidate()
          if (progress > 0f) postDelayed(this, 16)
        }
      }
    }

  init {
    isClickable = true
    isFocusable = true
    contentDescription = "$label. Press and hold for 2 seconds."
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val w = View.getDefaultSize(suggestedMinimumWidth, widthMeasureSpec)
    val h = View.resolveSize((56 * density).toInt(), heightMeasureSpec)
    setMeasuredDimension(w, h)
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val radius = 14 * density
    val inset = strokePaint.strokeWidth / 2f
    rect.set(inset, inset, width - inset, height - inset)
    if (progress > 0f) {
      canvas.save()
      clip.reset()
      clip.addRoundRect(rect, radius, radius, Path.Direction.CW)
      canvas.clipPath(clip)
      canvas.drawRect(0f, 0f, width * progress, height.toFloat(), fillPaint)
      canvas.restore()
    }
    canvas.drawRoundRect(rect, radius, radius, strokePaint)
    val shown = if (isHolding) "Keep holding…" else label
    val y = height / 2f - (textPaint.descent() + textPaint.ascent()) / 2f
    canvas.drawText(shown, width / 2f, y, textPaint)
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (done) return true
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        parent?.requestDisallowInterceptTouchEvent(true)
        isHolding = true
        downAt = SystemClock.uptimeMillis() - (progress * holdMs).toLong()
        removeCallbacks(tick)
        post(tick)
      }
      MotionEvent.ACTION_UP -> {
        release()
        performClick()
      }
      MotionEvent.ACTION_CANCEL -> release()
    }
    return true
  }

  override fun performClick(): Boolean {
    super.performClick()
    return true
  }

  private fun release() {
    if (!isHolding) return
    isHolding = false
    removeCallbacks(tick)
    post(tick)
  }

  override fun onDetachedFromWindow() {
    removeCallbacks(tick)
    super.onDetachedFromWindow()
  }
}
