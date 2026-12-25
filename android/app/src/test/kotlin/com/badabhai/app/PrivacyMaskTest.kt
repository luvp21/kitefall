package com.badabhai.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

private const val WIDTH = 1080

class PrivacyMaskTest {
    private fun line(text: String, top: Int, left: Int = 60, right: Int = 700) = TextLine(text, left, top, right, top + 40)

    private fun isHidden(target: TextLine, vararg lines: TextLine) = boxesToHide(lines.toList(), WIDTH).any {
        it.left <= target.left && it.right >= target.right && it.top <= target.top && it.bottom >= target.bottom
    }

    private fun isHidden(text: String) = line(text, 500).let { isHidden(it, it) }

    @Test
    fun `hides an address and the lines that continue it`() {
        val heading = line("Delivering to Home", 100)
        val name = line("Asha Verma", 150)
        val street = line("Somewhere long", 200)
        val item = line("Pine Christmas Tree", 600)
        val all = arrayOf(heading, name, street, item)
        listOf(heading, name, street).forEach { assertTrue(it.text, isHidden(it, *all)) }
        assertFalse(isHidden(item, *all))
    }

    @Test
    fun `hides contacts and addresses without a heading`() {
        listOf(
            "Asha, 98765 43210", "+91 9876543210", "Ahmednagar 414001", "asha@example.com", "asha@okbank",
            "B-402, Green Heights, near City Mall", "12, MG Road", "HOME - 2nd cross", "Address: 4th lane", "घर का पता",
        ).forEach { assertTrue(it, isHidden(it)) }
    }

    @Test
    fun `keeps products, prices and charges`() {
        listOf(
            "boAt Airdopes 141", "Lizol Floor Cleaner, 2 L", "Bajaj Tower Fan", "Delivery charge ₹30", "Delivery in 8 minutes",
            "Handling charge ₹11", "To pay ₹1,29,312", "₹129312", "Grand total ₹120", "Home Theatre 5.1", "Realme 12 Pro 5G, 256 GB",
        ).forEach { assertFalse(it, isHidden(it)) }
    }

    @Test
    fun `hides the payment method but keeps the total beside it`() {
        val pay = line("PAY USING", 2000, left = 60, right = 300)
        val method = line("Google Pay UPI", 2050, left = 60, right = 340)
        val total = line("₹120", 2000, left = 520, right = 640)
        val order = line("Place Order", 2050, left = 700, right = 1000)
        val all = arrayOf(pay, method, total, order)
        listOf(pay, method).forEach { assertTrue(it.text, isHidden(it, *all)) }
        listOf(total, order).forEach { assertFalse(it.text, isHidden(it, *all)) }
    }

    @Test
    fun `hides card numbers`() = assertTrue(isHidden("HDFC •••• 4321"))

    @Test
    fun `stops at a price below an address`() {
        val heading = line("Delivery address", 100)
        val price = line("Pine Tree ₹59", 150)
        assertFalse(isHidden(price, heading, price))
    }

    @Test
    fun `stays inside the screen`() {
        val boxes = boxesToHide(listOf(TextLine("Delivery address", 0, 0, WIDTH, 40)), WIDTH)
        assertEquals(listOf(Box(0, 0, WIDTH, 54)), boxes)
    }
}
