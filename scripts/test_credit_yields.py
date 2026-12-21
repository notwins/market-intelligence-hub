import datetime as dt
import unittest
import credit_yields as credit


class CreditYieldTests(unittest.TestCase):
    def test_isin_and_header(self):
        self.assertTrue(credit.valid_isin("US037833EC07"))
        self.assertFalse(credit.valid_isin("US037833EC08"))
        with self.assertRaises(ValueError):
            credit.parse_bos(
                "16 Dec 2026 Fixed Income Coverage Universe ISIN Bid Ask YTM YTC",
                dt.date(2026, 12, 6),
                False,
            )

    def test_only_dated_ask_and_perpetual_call(self):
        text = """16 Dec 2026 Fixed Income Coverage Universe ISIN Bid Ask YTM YTC
US037833EC07 United States Apple Inc (click for report) AA+ Aaa 1.200 S/A 08/02/2028 1.15 08/12/2027 95.86 96.10 4.81 5.35 1.11 USD 354
US06738EBT10 United Kingdom Barclays PLC (click for report) BB+ Ba1 4.375 Qtrly Perpetual Perpetual 15/03/2028 96.09 96.67 7.91 7.19 1.20 USD 1500"""
        rows = credit.parse_bos(text, dt.date(2026, 12, 16), False)["USD"]
        self.assertEqual(
            [(b["price"], b["rate"], b["end"], b["freq"]) for b in rows],
            [(96.1, 4.81, "2028-02-08", 2), (96.67, 7.19, "2028-03-15", 4)],
        )

    def test_currency_not_inferred_from_country(self):
        text = """16 Dec 2026 OCBC Credit Research List ISIN Bid Ask YTM YTC
US037833EC07 Singapore United Overseas Bank Ltd - - 3.000 S/A Perpetual 21-Jan-33 98.10 98.40 3.04 3.29 5.46 850
SGXF29945114 Singapore United Overseas Bank Ltd - Baa1 3.000 S/A Perpetual 21-Jan-33 98.10 98.40 3.04 3.29 5.46 850"""
        rows = credit.parse_bos(text, dt.date(2026, 12, 16), True)["SGD"]
        self.assertEqual([b["isin"] for b in rows], ["SGXF29945114"])

    def test_company_fcy_keeps_wrapped_and_zero_coupon_quotes_outside_grid(self):
        text = """22 Dec 2026 Fixed Income Coverage Universe ISIN Bid Ask YTM YTC
US037833EC07 United States Apple Inc (click for report) AA+ Aaa 1.200 Not
Annual 08/02/2028 1.15 - 95.86 96.10 4.81 - 1.11 EUR 354
XS3392739440 China China Construction Bank Corp (click for report) - - 0.000 #N/A Field 27/05/2027 0.43 - 97.66 97.75 5.34 - 0.42 USD 30"""
        company = {}
        grid = credit.parse_bos(text, dt.date(2026, 12, 22), False, company)
        self.assertEqual(grid, {"USD": [], "SGD": []})
        self.assertEqual(
            [(b["ticker"], b["currency"], b["rate"]) for b in company.values()],
            [("AAPL", "EUR", 4.81), ("601939.SS", "USD", 5.34)],
        )
