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
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import org.json.JSONObject

/**
 * Plain native Pause card (no React Native) so it can appear within a second of the locked app.
 *
 * Friction ladder for "Open anyway": the card → why are you opening it (5 choices) → a calm
 * countdown with a breathing circle (10 s for the first open-anyway today, 30 s for the second,
 * 60 s after that) → the 2 s hold → open for 10 min. In strict mode there is no "Open anyway",
 * only "Emergency open": a 3-minute countdown, then the hold. Leaving the card cancels any step.
 * Rule-based unlocks and fail-open on stale data always apply.
 */
class HodlLockActivity : Activity() {
  private enum class Step { CARD, REASON, WAIT, HOLD, EMERGENCY_WAIT, EMERGENCY_HOLD, OPENED }

  private val handler = Handler(Looper.getMainLooper())
  private var pkg: String = ""
  private var detectedAt = 0L
  private var shownLogged = false
  private var verifying = false
  private var verifyToken = 0
  private var softRefreshing = false
  private var resumed = false
  private var holdButton: HoldToOpenButton? = null

  // Ladder state. Kept in fields so a re-render (stale check, refresh) never loses progress.
  private var step = Step.CARD
  private var reason = ""
  private var waitStartedAt = 0L // SystemClock.elapsedRealtime
  private var waitTotalS = 0
  private var countdownText: TextView? = null
  private var phaseText: TextView? = null
  private var circle: BreathingCircle? = null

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
        // The market moved while the card was up: the apps are open now.
        if (!isDemo() && step != Step.OPENED && System.currentTimeMillis() <= HodlStore.unlockedUntil(this@HodlLockActivity)) {
          showOpened("card_open")
          handler.postDelayed(this, 30_000)
          return
        }
        // Never trap the user: if the watcher goes quiet while the card is up, check or step aside.
        if (!isDemo() && HodlStore.isStale(this@HodlLockActivity)) {
          verify("card_open")
          handler.postDelayed(this, 30_000)
          return
        }
        if (step == Step.CARD && holdButton?.isHolding != true) renderCurrent()
        handler.postDelayed(this, 30_000)
      }
    }

  private val waitTick =
    object : Runnable {
      override fun run() {
        if (step != Step.WAIT && step != Step.EMERGENCY_WAIT) return
        val left = secondsLeft()
        if (left <= 0) {
          step = if (step == Step.WAIT) Step.HOLD else Step.EMERGENCY_HOLD
          HodlStore.log(this@HodlLockActivity, "ladder_wait_done", "pkg=$pkg s=$waitTotalS")
          renderCurrent()
          return
        }
        updateCountdown(left)
        handler.postDelayed(this, 200)
      }
    }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    readIntent(intent)
    if (!isDemo() && HodlStore.isStale(this)) {
      verify("card_create")
      return
    }
    renderCurrent()
    maybeSoftRefresh()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    val samePkg = intent.getStringExtra(EXTRA_PKG) == pkg
    setIntent(intent)
    readIntent(intent)
    // A duplicate launch for the app whose card is already in front: keep the user's place.
    if (resumed && samePkg && step != Step.CARD) return
    shownLogged = false
    resetLadder()
    if (!isDemo() && HodlStore.isStale(this)) {
      verify("card_new_intent")
      return
    }
    renderCurrent()
    maybeSoftRefresh()
  }

  override fun onResume() {
    super.onResume()
    resumed = true
    if (!shownLogged) {
      shownLogged = true
      val latency = if (detectedAt > 0) System.currentTimeMillis() - detectedAt else -1
      HodlStore.log(this, "shown", "pkg=$pkg latencyMs=$latency")
      if (!isDemo()) HodlEvents.record(this, "card_shown", mapOf("pkg" to pkg))
    }
    handler.removeCallbacks(staleWatch)
    handler.postDelayed(staleWatch, 30_000)
  }

  override fun onPause() {
    resumed = false
    handler.removeCallbacks(staleWatch)
    super.onPause()
  }

  override fun onStop() {
    // Leaving the card cancels the ladder: nothing completes in the background.
    if (!isFinishing && step != Step.CARD && step != Step.OPENED) {
      HodlStore.log(this, "ladder_cancel", "pkg=$pkg step=$step src=left")
      if (!isDemo()) HodlEvents.record(this, "cancel", mapOf("pkg" to pkg, "step" to step.name.lowercase(Locale.US), "src" to "left"))
      resetLadder()
      if (!verifying) renderCurrent()
    }
    super.onStop()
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
    // Mid-ladder the countdown keeps its screen; the deadline still fails open.
    if (step == Step.CARD || step == Step.OPENED) renderChecking()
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
      // The fresh bag crossed the rule: the apps are open; say why, then let this one through.
      HodlStore.log(this, "verify_unlocked", "pkg=$pkg ms=$ms")
      showOpened("verify")
      return
    }
    HodlStore.log(this, "verify_ok", "pkg=$pkg ms=$ms")
    renderCurrent()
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
    if (isDemo() && HodlStore.lastBagJson(this) == null) renderCurrent()
    val app = applicationContext
    Thread {
      val ok = try { HodlChecker.check(app, 4_000) } catch (e: Throwable) { false }
      handler.post {
        softRefreshing = false
        if (isFinishing || isDestroyed || verifying) return@post
        if (!isDemo() && ok && System.currentTimeMillis() <= HodlStore.unlockedUntil(this)) {
          HodlStore.log(this, "refresh_unlocked", "pkg=$pkg")
          showOpened("refresh")
          return@post
        }
        if (step == Step.CARD && holdButton?.isHolding != true) renderCurrent()
      }
    }.start()
  }

  private fun failOpen(reason: String) {
    HodlStore.log(this, "failopen", "pkg=$pkg src=$reason")
    if (!isDemo()) HodlForeground.passAfterFailOpen(pkg)
    if (!isDemo()) HodlEvents.record(this, "failopen", mapOf("pkg" to pkg, "src" to reason))
    try {
      Toast.makeText(applicationContext, "Timely couldn't check your bag, so it's letting you in", Toast.LENGTH_SHORT).show()
    } catch (ignored: Throwable) {
    }
    finish()
  }

  @Deprecated("Deprecated in Java")
  override fun onBackPressed() {
    // Back steps down the ladder first; on the card it closes the app.
    if (step == Step.REASON || step == Step.WAIT || step == Step.HOLD || step == Step.EMERGENCY_WAIT || step == Step.EMERGENCY_HOLD) {
      neverMind("back")
      return
    }
    if (step == Step.OPENED) {
      finish()
      return
    }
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

  // --- Ladder ---

  private fun resetLadder() {
    handler.removeCallbacks(waitTick)
    step = Step.CARD
    reason = ""
    waitStartedAt = 0L
    waitTotalS = 0
  }

  private fun neverMind(src: String) {
    HodlStore.log(this, "ladder_cancel", "pkg=$pkg step=$step src=$src")
    if (!isDemo()) HodlEvents.record(this, "cancel", mapOf("pkg" to pkg, "step" to step.name.lowercase(Locale.US), "src" to src))
    resetLadder()
    renderCurrent()
  }

  /** 10 s for the first open-anyway today, 30 s for the second, 60 s for the third and later. */
  private fun waitSecondsForToday(): Int {
    if (isDemo()) return 10
    val n = HodlEvents.openAnywayToday(this)
    return when {
      n <= 0 -> 10
      n == 1 -> 30
      else -> 60
    }
  }

  private fun startWait(emergency: Boolean) {
    handler.removeCallbacks(waitTick)
    step = if (emergency) Step.EMERGENCY_WAIT else Step.WAIT
    waitTotalS = if (emergency) EMERGENCY_WAIT_S else waitSecondsForToday()
    waitStartedAt = SystemClock.elapsedRealtime()
    HodlStore.log(this, "ladder_wait", "pkg=$pkg s=$waitTotalS reason=$reason emergency=$emergency")
    renderCurrent()
  }

  private fun secondsLeft(): Int {
    val elapsedMs = SystemClock.elapsedRealtime() - waitStartedAt
    val leftMs = waitTotalS * 1000L - elapsedMs
    return if (leftMs <= 0) 0 else ((leftMs + 999) / 1000).toInt()
  }

  private fun countdownLabel(left: Int): String =
    if (left >= 60) String.format(Locale.US, "%d:%02d", left / 60, left % 60) else left.toString()

  private fun updateCountdown(left: Int) {
    val label = appLabel()
    countdownText?.text = "$label opens in ${countdownLabel(left)}"
    circle?.centerText = countdownLabel(left)
    phaseText?.text = circle?.phaseLabel() ?: ""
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

  private fun eyebrow(extra: String? = null): TextView {
    val base = if (isDemo()) "TIMELY · DEMO" else "TIMELY"
    return text(if (extra != null) "$base · $extra" else base, 12f, MUTED, Typeface.MONOSPACE, bottomDp = 10).apply {
      letterSpacing = 0.24f
    }
  }

  private fun serif(value: String, sizeSp: Float): TextView = text(value, sizeSp, INK, Typeface.create(Typeface.SERIF, Typeface.NORMAL))

  private fun headline(): TextView = serif("Pause.", 52f)

  private fun renderChecking() {
    holdButton = null
    clearLadderViews()
    val (scroll, col) = column()
    col.addView(eyebrow())
    col.addView(headline())
    col.addView(text("You opened ${appLabel()}.", 22f, INK, topDp = 4))
    col.addView(text("Checking your bag…", 18f, MUTED, topDp = 20))
    setContentView(scroll)
  }

  private fun clearLadderViews() {
    countdownText = null
    phaseText = null
    circle = null
  }

  private fun renderCurrent() {
    when (step) {
      Step.CARD -> render()
      Step.REASON -> renderReason()
      Step.WAIT, Step.HOLD, Step.EMERGENCY_WAIT, Step.EMERGENCY_HOLD -> renderWait()
      Step.OPENED -> renderOpened()
    }
  }

  private fun render() {
    clearLadderViews()
    val now = System.currentTimeMillis()
    val label = appLabel()
    val bagRaw = HodlStore.lastBagJson(this)
    val bag = try { if (bagRaw != null) JSONObject(bagRaw) else null } catch (e: Exception) { null }
    val solOnly = bag?.optBoolean("solOnly", false) ?: (HodlStore.owner(this) == null)
    val total = bag?.optDouble("totalUsd", Double.NaN) ?: Double.NaN
    val move = HodlStore.movePct(this)
    val checkedAt = HodlStore.lastCheckAt(this)
    val strict = HodlStore.isStrict(this, now)

    val (scroll, col) = column()
    col.addView(eyebrow(if (strict) "STRICT" else null))
    col.addView(headline())
    col.addView(text("You opened $label.", 22f, INK, topDp = 4))
    if (strict) {
      val signed = if (HodlStore.strictSignature(this) != null) "you signed this" else "not signed"
      col.addView(text("Strict until ${untilText(HodlStore.strictUntil(this), now)} · $signed", 16f, ACCENT_TEXT, Typeface.MONOSPACE, topDp = 10))
    }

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
        for (h in holdings) col.addView(holdingRow(h.symbol, money(h.usd), h.change24hPct))
      }
    }

    // Market signals the rule may use (BTC/ETH/SOL), one compact line.
    // Skip coins already listed as holdings (e.g. SOL); non-breaking spaces keep each item on one line.
    val shownSymbols =
      if (bag != null && !solOnly) HodlStore.lastBagHoldings(this).sortedByDescending { it.usd }.take(3).map { it.symbol.uppercase() }.toSet()
      else setOf("SOL")
    val market = HodlStore.lastMarket(this).filter { it.symbol.uppercase() !in shownSymbols }
    if (market.isNotEmpty()) {
      val line =
        market.joinToString("   ") { m ->
          val ch = m.change24hPct?.let { "\u00A0" + HodlChecker.signedPct(it) } ?: ""
          "${m.symbol}\u00A0${HodlRules.money(m.priceUsd)}$ch"
        }
      col.addView(text(line, 13f, MUTED, Typeface.MONOSPACE, topDp = 10))
    }

    // The rule, in plain words.
    var rule = HodlRules.describe(HodlStore.rules(this), solOnly)
    if (HodlStore.windowEnabled(this)) {
      rule += " Next open window: ${HodlStore.formatMinute(HodlStore.windowStartMinute(this))}."
    }
    col.addView(text(rule, 16f, MUTED, topDp = 18))

    // Why it opened last time, if that was today-ish.
    val lastText = HodlStore.lastUnlockText(this)
    val lastAt = HodlStore.lastUnlockAt(this)
    if (lastText != null && lastAt > 0 && now - lastAt < 24 * 60 * 60 * 1000L) {
      col.addView(text("Last opened by itself at ${clock(lastAt)}: $lastText.", 14f, MUTED, topDp = 8))
    }

    col.addView(text("Nothing to do right now.", 22f, INK, topDp = 22, bottomDp = 10))

    col.addView(primaryButton("Close $label") { close() })
    holdButton = null
    if (strict) {
      col.addView(quietButton("Emergency open") { startWait(emergency = true) })
      col.addView(text("Emergency open waits 3 minutes, then asks you to hold.", 13f, MUTED, topDp = 0))
    } else {
      col.addView(outlineButton("Open anyway") { step = Step.REASON; renderCurrent() })
      val s = waitSecondsForToday()
      col.addView(text("Opening anyway asks why, then waits $s seconds.", 13f, MUTED, topDp = 8))
    }

    val checked = if (checkedAt > 0) "checked ${ago(now - checkedAt)}" else "not checked yet"
    col.addView(text("Prices: CoinGecko · $checked", 13f, MUTED, topDp = 20))
    if (isDemo()) {
      col.addView(
        text("Demo: nothing is locked. This is the card you'd see when you open a locked app.", 13f, MUTED, topDp = 4),
      )
    }
    setContentView(scroll)
  }

  /** Step A: why are you opening it? */
  private fun renderReason() {
    holdButton = null
    clearLadderViews()
    val label = appLabel()
    val (scroll, col) = column()
    col.addView(eyebrow())
    col.addView(serif("Why are you opening $label?", 34f))
    col.addView(text("Your answer stays on this phone.", 15f, MUTED, topDp = 8, bottomDp = 12))
    for ((key, title) in REASON_CHOICES) {
      col.addView(
        choiceButton(title) {
          reason = key
          startWait(emergency = false)
        },
      )
    }
    col.addView(quietButton("Never mind") { neverMind("never_mind") })
    col.addView(primaryButton("Close $label") { close() })
    setContentView(scroll)
  }

  /** Step B (countdown with a breathing circle) and step C (the hold becomes available). */
  private fun renderWait() {
    val label = appLabel()
    val emergency = step == Step.EMERGENCY_WAIT || step == Step.EMERGENCY_HOLD
    val waiting = step == Step.WAIT || step == Step.EMERGENCY_WAIT
    val left = if (waiting) secondsLeft() else 0

    val (scroll, col) = column()
    col.addView(eyebrow(if (emergency) "EMERGENCY OPEN" else null))
    col.addView(serif(if (emergency) "Strict mode is on." else "Take a breath.", 40f))
    val count =
      text(
        if (waiting) "$label opens in ${countdownLabel(left)}" else "$label is ready. Hold to open it.",
        20f,
        INK,
        topDp = 6,
      )
    countdownText = count
    col.addView(count)

    val c =
      BreathingCircle(this, ACCENT, INK).apply {
        centerText = if (waiting) countdownLabel(left) else "✓"
        breathing = waiting
        layoutParams =
          LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(240)).apply {
            topMargin = dp(16)
          }
      }
    circle = c
    col.addView(c)
    val phase = text(if (waiting) c.phaseLabel() else "", 15f, MUTED, topDp = 4, bottomDp = 8).apply { gravity = Gravity.CENTER_HORIZONTAL }
    phaseText = phase
    col.addView(phase)

    val hold =
      HoldToOpenButton(this, "Hold to open $label", INK, ACCENT, HOLD_MS) {
        if (emergency) emergencyOpen() else openAnyway()
      }.apply {
        armed = !waiting
        layoutParams =
          LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(12)
          }
      }
    holdButton = hold
    col.addView(hold)
    col.addView(primaryButton("Close $label") { close() })
    col.addView(quietButton("Never mind") { neverMind("never_mind") })
    if (emergency) {
      col.addView(text("Rule-based openings still work while strict mode is on.", 13f, MUTED, topDp = 4))
    }
    setContentView(scroll)

    handler.removeCallbacks(waitTick)
    if (waiting) handler.postDelayed(waitTick, 200)
  }

  /** The apps opened by the rule while the card was up (or at its fresh check): say why. */
  private fun showOpened(src: String) {
    HodlStore.log(this, "opened_shown", "pkg=$pkg src=$src")
    resetLadder()
    step = Step.OPENED
    renderCurrent()
  }

  private fun renderOpened() {
    holdButton = null
    clearLadderViews()
    val now = System.currentTimeMillis()
    val label = appLabel()
    val until = HodlStore.unlockedUntil(this)
    val (scroll, col) = column()
    col.addView(eyebrow())
    col.addView(serif("Open.", 52f))
    val why = HodlStore.lastUnlockText(this)
    val whyAt = HodlStore.lastUnlockAt(this)
    if (why != null && whyAt > 0 && now - whyAt <= HodlStore.UNLOCK_MS + 60_000) {
      col.addView(text("$why.", 22f, INK, topDp = 8))
    }
    col.addView(text("Your trading apps are open until ${clock(until)}.", 18f, MUTED, topDp = 12, bottomDp = 12))
    col.addView(primaryButton("Continue to $label") { finish() })
    if (HodlStore.owner(this) != null) {
      col.addView(outlineButton("Move to USDC") { openDeepLink("exit") })
    }
    col.addView(text("Prices: CoinGecko", 13f, MUTED, topDp = 20))
    setContentView(scroll)
  }

  private fun openDeepLink(path: String) {
    HodlStore.log(this, "deeplink", path)
    try {
      startActivity(HodlChecker.deepLinkIntent(this, path))
    } catch (ignored: Exception) {
    }
    finish()
  }

  private fun holdingRow(symbol: String, value: String, change24hPct: Double?): View {
    val row =
      LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(0, dp(6), 0, dp(6))
      }
    val sym =
      text(symbol.ifEmpty { "?" }, 16f, INK, Typeface.MONOSPACE).apply {
        maxLines = 1
        layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
      }
    val valueView = text(value, 16f, INK, Typeface.MONOSPACE)
    val change =
      text(
        if (change24hPct != null) HodlChecker.signedPct(change24hPct) else "—",
        15f,
        MUTED,
        Typeface.MONOSPACE,
      ).apply {
        gravity = Gravity.END
        layoutParams = LinearLayout.LayoutParams(dp(84), ViewGroup.LayoutParams.WRAP_CONTENT)
      }
    row.addView(sym)
    row.addView(valueView)
    row.addView(change)
    return row
  }

  private fun fullWidth(topDp: Int) =
    LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
      topMargin = dp(topDp)
    }

  private fun primaryButton(label: String, onClick: () -> Unit): Button =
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
      setOnClickListener { onClick() }
      layoutParams = fullWidth(12)
    }

  private fun outlineButton(label: String, onClick: () -> Unit): Button =
    Button(this).apply {
      text = label
      isAllCaps = false
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
      setTextColor(INK)
      stateListAnimator = null
      background =
        GradientDrawable().apply {
          cornerRadius = dp(14).toFloat()
          setColor(Color.TRANSPARENT)
          setStroke(dp(1), LINE)
        }
      minHeight = dp(56)
      setOnClickListener { onClick() }
      layoutParams = fullWidth(12)
    }

  /** One large reason choice: left-aligned, outlined. */
  private fun choiceButton(label: String, onClick: () -> Unit): Button =
    outlineButton(label, onClick).apply {
      gravity = Gravity.START or Gravity.CENTER_VERTICAL
      setPadding(dp(20), 0, dp(20), 0)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 19f)
      minHeight = dp(60)
      layoutParams = fullWidth(10)
    }

  private fun quietButton(label: String, onClick: () -> Unit): TextView =
    text(label, 16f, MUTED).apply {
      paintFlags = paintFlags or Paint.UNDERLINE_TEXT_FLAG
      gravity = Gravity.CENTER
      minHeight = dp(48)
      isClickable = true
      isFocusable = true
      contentDescription = label
      setOnClickListener { onClick() }
      layoutParams = fullWidth(8)
    }

  private fun openAnyway() {
    val waited = waitTotalS
    val why = reason
    resetLadder()
    if (isDemo()) {
      HodlStore.log(this, "demo_open_anyway", "reason=$why waited=$waited")
      finish()
      return
    }
    HodlStore.setUnlockedUntil(this, System.currentTimeMillis() + HodlStore.UNLOCK_MS)
    HodlStore.log(this, "open_anyway", "pkg=$pkg reason=$why waited=$waited")
    HodlEvents.record(this, "open_anyway", mapOf("pkg" to pkg, "reason" to why, "waitedS" to waited))
    finish()
  }

  private fun emergencyOpen() {
    resetLadder()
    if (isDemo()) {
      HodlStore.log(this, "demo_emergency_open")
      finish()
      return
    }
    HodlStore.setUnlockedUntil(this, System.currentTimeMillis() + HodlStore.UNLOCK_MS)
    HodlStore.log(this, "emergency_open", "pkg=$pkg")
    HodlEvents.record(this, "emergency_open", mapOf("pkg" to pkg, "waitedS" to EMERGENCY_WAIT_S))
    finish()
  }

  /** Real card: go to the home screen. Demo: back to Timely. */
  private fun close() {
    resetLadder()
    if (isDemo()) {
      HodlStore.log(this, "demo_close")
      finish()
      return
    }
    HodlStore.log(this, "go_back", "pkg=$pkg")
    HodlEvents.record(this, "closed", mapOf("pkg" to pkg))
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

  private fun clock(ms: Long): String = SimpleDateFormat("HH:mm", Locale.US).format(Date(ms))

  /** "20:00", "tomorrow 09:00" or "Fri 09:00". */
  private fun untilText(until: Long, now: Long): String {
    val dayStart = HodlEvents.startOfToday(now)
    val day = 24 * 60 * 60 * 1000L
    return when {
      until < dayStart + day -> clock(until)
      until < dayStart + 2 * day -> "tomorrow ${clock(until)}"
      else -> SimpleDateFormat("EEE HH:mm", Locale.US).format(Date(until))
    }
  }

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
    const val EMERGENCY_WAIT_S = 180

    // Same palette as the app (src/global.css): warm near-black, bone ink, muted, separator.
    val BG: Int = Color.parseColor("#12110E")
    val INK: Int = Color.parseColor("#F1ECE0")
    val MUTED: Int = Color.parseColor("#A29C8B")
    val LINE: Int = Color.parseColor("#3D3A32")
    val ACCENT: Int = Color.parseColor("#2F6B4A")
    val ACCENT_TEXT: Int = Color.parseColor("#7CC79A")

    /** Reason keys match getStats().reasons. */
    val REASON_CHOICES =
      listOf(
        "checking" to "Just checking",
        "buy" to "Buy",
        "sell" to "Sell",
        "news" to "Something happened",
        "bored" to "Bored",
      )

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
 * A slowly breathing circle (4 s in, 4 s out) with the countdown in its middle. Driven by a View
 * tick (not ValueAnimator), so it still breathes when Battery saver turns system animations off.
 */
class BreathingCircle(context: Context, fill: Int, ink: Int) : View(context) {
  private val density = resources.displayMetrics.density
  private val startedAt = SystemClock.uptimeMillis()
  var centerText: String = ""
    set(value) {
      field = value
      invalidate()
    }
  var breathing: Boolean = true
    set(value) {
      field = value
      removeCallbacks(tick)
      if (value && isAttachedToWindow) post(tick)
      invalidate()
    }

  private val ringPaint =
    Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = density
      color = (ink and 0x00FFFFFF) or 0x33000000
    }
  private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; color = (fill and 0x00FFFFFF) or 0x99000000.toInt() }
  private val corePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; color = fill }
  private val textPaint =
    Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = ink
      textAlign = Paint.Align.CENTER
      typeface = Typeface.MONOSPACE
      textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 44f, resources.displayMetrics)
    }

  private val tick =
    object : Runnable {
      override fun run() {
        invalidate()
        if (breathing) postDelayed(this, 33)
      }
    }

  /** 0 → 1 → 0 over one breath. */
  private fun level(): Float {
    if (!breathing) return 1f
    val t = ((SystemClock.uptimeMillis() - startedAt) % BREATH_MS).toDouble() / BREATH_MS
    return (0.5 - 0.5 * Math.cos(2 * Math.PI * t)).toFloat()
  }

  fun phaseLabel(): String {
    val t = (SystemClock.uptimeMillis() - startedAt) % BREATH_MS
    return if (t < BREATH_MS / 2) "Breathe in" else "Breathe out"
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    removeCallbacks(tick)
    if (breathing) post(tick)
  }

  override fun onDetachedFromWindow() {
    removeCallbacks(tick)
    super.onDetachedFromWindow()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val cx = width / 2f
    val cy = height / 2f
    val maxR = Math.min(width, height) / 2f - 2 * density
    val minR = maxR * 0.55f
    val r = minR + (maxR - minR) * level()
    canvas.drawCircle(cx, cy, maxR, ringPaint)
    canvas.drawCircle(cx, cy, r, fillPaint)
    canvas.drawCircle(cx, cy, minR * 0.86f, corePaint)
    val y = cy - (textPaint.descent() + textPaint.ascent()) / 2f
    canvas.drawText(centerText, cx, y, textPaint)
  }

  companion object {
    const val BREATH_MS = 8_000L
  }
}

/**
 * "Hold to open": opening needs a 2-second press with a visible fill, so it is a deliberate
 * choice. Driven by a Handler tick (not ValueAnimator) so it still takes 2 s when Battery saver
 * turns system animations off. Not armed (faded, ignores touches) while the countdown runs.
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

  var armed: Boolean = true
    set(value) {
      field = value
      alpha = if (value) 1f else 0.35f
      isEnabled = value
      contentDescription = if (value) "$label. Press and hold for 2 seconds." else "$label. Available when the countdown ends."
      if (!value) {
        isHolding = false
        progress = 0f
        removeCallbacks(tick)
      }
      invalidate()
    }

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
    if (done || !armed) return true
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
