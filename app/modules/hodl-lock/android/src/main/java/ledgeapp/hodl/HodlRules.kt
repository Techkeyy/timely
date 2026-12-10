package ledgeapp.hodl

import android.content.Context
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject

/** "A coin moves pct% in 24h" (CoinGecko change24hPct). direction: up | down | either. */
data class CoinMove(val key: String, val symbol: String, val pct: Double, val direction: String)

/** "A coin crosses a price": above and/or below, in USD. */
data class PriceCross(val key: String, val symbol: String, val above: Double?, val below: Double?)

/** The user's rule: the apps open when ANY condition becomes true. The daily window lives in HodlStore. */
data class Rules(
  val bagUpPct: Double?,
  val bagDownPct: Double?,
  val coinMoves: List<CoinMove>,
  val priceCrosses: List<PriceCross>,
)

/** A BTC/ETH/SOL market signal from /api/bag or /api/price (CoinGecko /simple/price). */
data class MarketCoin(val id: String, val symbol: String, val priceUsd: Double, val change24hPct: Double?)

/** One concrete, evaluable condition. id is derived from the content so an edit re-arms it. */
private data class Condition(val id: String, val crossing: Boolean, val state: Boolean?, val text: String)

/** A condition that fired at this check. */
data class Fired(val id: String, val text: String)

/**
 * Rule engine. Evaluated on every check, ANY-of, edge-triggered with re-arm:
 *  - a condition fires once when it becomes true (false → true, or unknown → true except for price
 *    crosses, which need a real cross: their first evaluation only arms them);
 *  - it is then "spent" until a later check sees it false;
 *  - a condition whose data is missing keeps its last state;
 *  - Lock again from now (or a new wallet) forgets all states, i.e. re-arms everything.
 * States persist in HodlStore ("ruleState": id → last boolean).
 */
object HodlRules {
  const val MAX_ITEMS = 8
  private val DIRECTIONS = setOf("up", "down", "either")

  // --- JSON ---

  fun fromJson(raw: String): Rules {
    val o = JSONObject(raw)
    val moves = ArrayList<CoinMove>()
    val movesArr = o.optJSONArray("coinMoves") ?: JSONArray()
    for (i in 0 until movesArr.length()) {
      if (moves.size >= MAX_ITEMS) break
      val m = movesArr.optJSONObject(i) ?: continue
      val key = m.optString("key", "").trim()
      val pct = finite(m.optDouble("pct", Double.NaN)) ?: continue
      if (key.isEmpty()) continue
      val dir = m.optString("direction", "either").let { if (it in DIRECTIONS) it else "either" }
      moves.add(CoinMove(key, m.optString("symbol", "").ifEmpty { "?" }, pct.coerceIn(0.0, 100.0), dir))
    }
    val crosses = ArrayList<PriceCross>()
    val crossArr = o.optJSONArray("priceCrosses") ?: JSONArray()
    for (i in 0 until crossArr.length()) {
      if (crosses.size >= MAX_ITEMS) break
      val p = crossArr.optJSONObject(i) ?: continue
      val key = p.optString("key", "").trim()
      if (key.isEmpty()) continue
      val above = optFinite(p, "above")?.takeIf { it > 0.0 }
      val below = optFinite(p, "below")?.takeIf { it > 0.0 }
      if (above == null && below == null) continue
      crosses.add(PriceCross(key, p.optString("symbol", "").ifEmpty { "?" }, above, below))
    }
    return Rules(
      bagUpPct = optFinite(o, "bagUpPct")?.coerceIn(0.0, 100.0),
      bagDownPct = optFinite(o, "bagDownPct")?.coerceIn(0.0, 100.0),
      coinMoves = moves,
      priceCrosses = crosses,
    )
  }

  fun toJson(r: Rules): JSONObject {
    val moves = JSONArray()
    for (m in r.coinMoves) {
      moves.put(JSONObject().put("key", m.key).put("symbol", m.symbol).put("pct", m.pct).put("direction", m.direction))
    }
    val crosses = JSONArray()
    for (p in r.priceCrosses) {
      crosses.put(
        JSONObject()
          .put("key", p.key)
          .put("symbol", p.symbol)
          .put("above", p.above ?: JSONObject.NULL)
          .put("below", p.below ?: JSONObject.NULL),
      )
    }
    return JSONObject()
      .put("bagUpPct", r.bagUpPct ?: JSONObject.NULL)
      .put("bagDownPct", r.bagDownPct ?: JSONObject.NULL)
      .put("coinMoves", moves)
      .put("priceCrosses", crosses)
  }

  private fun finite(v: Double): Double? = if (v.isNaN() || v.isInfinite()) null else v

  private fun optFinite(o: JSONObject, key: String): Double? =
    if (!o.has(key) || o.isNull(key)) null else finite(o.optDouble(key, Double.NaN))

  // --- Market ---

  fun parseMarket(arr: JSONArray?): List<MarketCoin> {
    if (arr == null) return emptyList()
    val out = ArrayList<MarketCoin>(arr.length())
    for (i in 0 until arr.length()) {
      val o = arr.optJSONObject(i) ?: continue
      val id = o.optString("id", "")
      val price = finite(o.optDouble("priceUsd", Double.NaN)) ?: continue
      if (id.isEmpty() || price <= 0.0) continue
      out.add(MarketCoin(id, o.optString("symbol", id.uppercase(Locale.US)), price, optFinite(o, "change24hPct")))
    }
    return out
  }

  fun marketToJson(market: List<MarketCoin>): JSONArray {
    val arr = JSONArray()
    for (m in market) {
      arr.put(
        JSONObject()
          .put("id", m.id)
          .put("symbol", m.symbol)
          .put("priceUsd", m.priceUsd)
          .put("change24hPct", m.change24hPct ?: JSONObject.NULL),
      )
    }
    return arr
  }

  /** Price and 24h change for a rule key: market id first, then a held mint. SOL falls back both ways. */
  private fun quote(key: String, holdings: List<Holding>, market: List<MarketCoin>): Pair<Double, Double?>? {
    market.firstOrNull { it.id == key }?.let { return Pair(it.priceUsd, it.change24hPct) }
    holdings.firstOrNull { it.mint == key && it.priceUsd > 0.0 }?.let { return Pair(it.priceUsd, it.change24hPct) }
    if (key == "solana") {
      holdings.firstOrNull { it.mint == HodlStore.SOL_MINT && it.priceUsd > 0.0 }?.let { return Pair(it.priceUsd, it.change24hPct) }
    }
    if (key == HodlStore.SOL_MINT) {
      market.firstOrNull { it.id == "solana" }?.let { return Pair(it.priceUsd, it.change24hPct) }
    }
    return null
  }

  // --- Evaluation ---

  private fun conditions(
    r: Rules,
    movePct: Double?,
    holdings: List<Holding>,
    market: List<MarketCoin>,
    solOnly: Boolean,
  ): List<Condition> {
    val out = ArrayList<Condition>()
    val subject = if (solOnly) "SOL" else "Your bag"
    r.bagUpPct?.let { up ->
      out.add(
        Condition(
          "bagUp:$up",
          false,
          movePct?.let { it >= up },
          "$subject rose ${pct(movePct ?: 0.0)} since you locked",
        ),
      )
    }
    r.bagDownPct?.let { down ->
      out.add(
        Condition(
          "bagDown:$down",
          false,
          movePct?.let { it <= -down },
          "$subject fell ${pct(movePct ?: 0.0)} since you locked",
        ),
      )
    }
    for (m in r.coinMoves) {
      val change = quote(m.key, holdings, market)?.second
      val state =
        change?.let {
          when (m.direction) {
            "up" -> it >= m.pct
            "down" -> it <= -m.pct
            else -> Math.abs(it) >= m.pct
          }
        }
      val verb = if ((change ?: 0.0) < 0) "fell" else "rose"
      out.add(Condition("move:${m.key}:${m.direction}:${m.pct}", false, state, "${m.symbol} $verb ${pct(change ?: 0.0)} in 24h (CoinGecko)"))
    }
    for (p in r.priceCrosses) {
      val price = quote(p.key, holdings, market)?.first
      p.above?.let { a -> out.add(Condition("above:${p.key}:$a", true, price?.let { it >= a }, "${p.symbol} went above ${money(a)}")) }
      p.below?.let { b -> out.add(Condition("below:${p.key}:$b", true, price?.let { it <= b }, "${p.symbol} went below ${money(b)}")) }
    }
    return out
  }

  /**
   * Updates the persisted states and returns the conditions that fired at this check (in rule
   * order). Does not unlock by itself; the checker decides.
   */
  fun evaluate(
    c: Context,
    r: Rules,
    movePct: Double?,
    holdings: List<Holding>,
    market: List<MarketCoin>,
    solOnly: Boolean,
  ): List<Fired> {
    val prev = HodlStore.ruleState(c)
    val next = JSONObject()
    val fired = ArrayList<Fired>()
    for (cond in conditions(r, movePct, holdings, market, solOnly)) {
      val before: Boolean? = if (prev.has(cond.id)) prev.optBoolean(cond.id) else null
      val now = cond.state
      if (now == null) {
        // No data for this condition at this check: keep what we knew.
        if (before != null) next.put(cond.id, before)
        continue
      }
      next.put(cond.id, now)
      if (now && before != true) {
        // unknown → true arms a price cross without firing: "went above" needs a real cross.
        if (before == null && cond.crossing) continue
        fired.add(Fired(cond.id, cond.text))
      }
    }
    HodlStore.setRuleState(c, next)
    return fired
  }

  // --- Plain words (also used by the card) ---

  fun pct(v: Double): String = String.format(Locale.US, "%.1f%%", Math.abs(v))

  fun money(v: Double): String =
    when {
      v >= 1000 -> String.format(Locale.US, "$%,.0f", v)
      v >= 1 -> String.format(Locale.US, "$%,.2f", v).removeSuffix(".00")
      else -> String.format(Locale.US, "$%.4f", v)
    }

  private fun num(v: Double): String =
    if (v == Math.floor(v)) v.toLong().toString() else String.format(Locale.US, "%.1f", v)

  /** One short sentence for the card: "Opens by itself if your bag rises 5% or falls 5%, or SOL moves 5% in 24h." */
  fun describe(r: Rules, solOnly: Boolean): String {
    val parts = ArrayList<String>()
    val subject = if (solOnly) "SOL" else "your bag"
    val up = r.bagUpPct
    val down = r.bagDownPct
    when {
      up != null && down != null && up == down -> parts.add("$subject moves ${num(up)}% either way")
      up != null && down != null -> parts.add("$subject rises ${num(up)}% or falls ${num(down)}%")
      up != null -> parts.add("$subject rises ${num(up)}%")
      down != null -> parts.add("$subject falls ${num(down)}%")
    }
    for (m in r.coinMoves) {
      val how =
        when (m.direction) {
          "up" -> "rises"
          "down" -> "falls"
          else -> "moves"
        }
      parts.add("${m.symbol} $how ${num(m.pct)}% in 24h")
    }
    for (p in r.priceCrosses) {
      p.above?.let { parts.add("${p.symbol} goes above ${money(it)}") }
      p.below?.let { parts.add("${p.symbol} goes below ${money(it)}") }
    }
    if (parts.isEmpty()) return "No market rule set."
    val joined =
      if (parts.size == 1) parts[0] else parts.dropLast(1).joinToString(", ") + " or " + parts.last()
    return "Opens by itself if $joined."
  }
}
