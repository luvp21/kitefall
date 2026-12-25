package com.badabhai.app

/** A line of text found on the screen, and where it is. */
data class TextLine(val text: String, val left: Int, val top: Int, val right: Int, val bottom: Int) {
    val height get() = bottom - top
}

data class Box(val left: Int, val top: Int, val right: Int, val bottom: Int)

/** An address usually runs on for a few lines below its heading. */
private const val ADDRESS_LINES_BELOW = 3
private const val PAYMENT_LINES_BELOW = 1
/** Lines further apart than this many line heights belong to different things. */
private const val MAX_GAP = 1.6
private const val PADDING_SHARE = 0.35
private const val MIN_PLACE_WORDS = 2

private fun ignoringCase(pattern: String) = Regex(pattern, RegexOption.IGNORE_CASE)

private val ADDRESS_HEADING = ignoringCase(
    """\b(deliver(ing|ed|y)?|ship(ping|ped)?|bill(ing|ed)?|send(ing)?)\s+(to|at|address)\b|\baddress\b""" +
        """|^\W*(home|work|office|other|hi|hello|hey)\b\s*([-–—|:,(]|$)|(^|\s)(पता|पते|घर)(\s|$)""",
)
private val PLACE_WORD = ignoringCase(
    """\b(flat|floor|block|sector|phase|wing|tower|plot|road|rd|street|lane|nagar|society|apartments?|residency|colony|""" +
        """bungalows?|chowk|marg|opp|opposite|near|landmark|village|district|taluka|house|heights|complex)\b""",
)
private val HOUSE_NUMBER = ignoringCase("""^\W*[a-z]{0,2}[-/ ]?\d{1,5}\s*[,/-]""")
private val CONTACT = ignoringCase(
    """(\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b|\S+@\S+""",
)
private val PIN_CODE = Regex("""(?<![\d₹,.])\b[1-9]\d{2}\s?\d{3}\b(?![,.]\d)""")
private val PAYMENT = ignoringCase(
    """\bpay(ing)?\s+(using|with|via|by)\b|\bupi\b|\bg(oogle)?\s?pay\b|\bphonepe\b|\bpaytm\b|\bvisa\b|\bmaster\s?card\b|\brupay\b""" +
        """|\bamex\b|\b(credit|debit)\s+card\b|\bcard\s+ending\b|\bwallet\b|\bnet\s?banking\b|[x*•]{2,}\s?\d{3,4}\b""",
)

private enum class Kind { ADDRESS, PAYMENT, CONTACT }

private fun kindOf(text: String): Kind? = when {
    ADDRESS_HEADING.containsMatchIn(text) || looksLikeAddress(text) -> Kind.ADDRESS
    PAYMENT.containsMatchIn(text) -> Kind.PAYMENT
    CONTACT.containsMatchIn(text) || ('₹' !in text && PIN_CODE.containsMatchIn(text)) -> Kind.CONTACT
    else -> null
}

/** One place word is not enough: "Floor cleaner" and "Tower fan" are products. */
private fun looksLikeAddress(text: String): Boolean {
    val places = PLACE_WORD.findAll(text).count()
    return places >= MIN_PLACE_WORDS || (places > 0 && HOUSE_NUMBER.containsMatchIn(text))
}

/** Finds the parts of a screenshot to cover so that addresses, contacts and payment details never leave the phone. */
fun boxesToHide(lines: List<TextLine>, screenWidth: Int): List<Box> {
    val sorted = lines.sortedBy(TextLine::top)
    return sorted.flatMap { line ->
        when (kindOf(line.text)) {
            Kind.ADDRESS -> (listOf(line) + linesBelow(line, sorted, ADDRESS_LINES_BELOW)).map { it.fullWidth(screenWidth) }
            Kind.PAYMENT -> (listOf(line) + linesBelow(line, sorted, PAYMENT_LINES_BELOW).filter { it.isUnder(line) }).map { it.padded(screenWidth) }
            Kind.CONTACT -> listOf(line.fullWidth(screenWidth))
            null -> emptyList()
        }
    }.distinct()
}

/** The lines that continue a heading. Stops at a price or a big gap, because a new section starts there. */
private fun linesBelow(heading: TextLine, sorted: List<TextLine>, limit: Int): List<TextLine> {
    val found = mutableListOf<TextLine>()
    var last = heading
    for (next in sorted) {
        if (next.top < last.bottom - last.height / 2 || next == heading) continue
        val isNewSection = next.top - last.bottom > last.height * MAX_GAP || '₹' in next.text
        if (isNewSection || found.size == limit) break
        found += next
        last = next
    }
    return found
}

private fun TextLine.isUnder(other: TextLine) = left < other.right && right > other.left

private fun TextLine.padded(screenWidth: Int): Box {
    val padding = (height * PADDING_SHARE).toInt()
    return Box(maxOf(0, left - padding), maxOf(0, top - padding), minOf(screenWidth, right + padding), bottom + padding)
}

private fun TextLine.fullWidth(screenWidth: Int) = padded(screenWidth).copy(left = 0, right = screenWidth)
