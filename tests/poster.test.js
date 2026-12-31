import test from "node:test";
import assert from "node:assert/strict";
import { readPrices, toNumber } from "../src/poster.js";

const at = (text, x, y, w = text.length * 12, h = 20) => ({ text, left: [x, y], right: [x + w, y], h });

test("numbers with either kind of separator", () => {
  assert.deepEqual(["348", "6,500", "3.500.000", "348.00", "1,088.50", "1 200"].map(toNumber), [348, 6500, 3500000, 348, 1088.5, 1200]);
});
test("name and price on one line", () => {
  assert.deepEqual(readPrices([at("HALO:9 WORLD TOUR 2027", 0, 0), at("VIP S$488", 0, 40), at("CAT 1 (Standing): S$348", 0, 70), at("CAT 2 - S$298.00", 0, 100), at("Booking fee S$10 per ticket", 0, 200)]),
    { cats: [{ name: "VIP", price: 488 }, { name: "CAT 1 (Standing)", price: 348 }, { name: "CAT 2", price: 298 }], cur: "SGD" });
});
test("a table with names on the left", () => {
  const r = readPrices([at("CAT 1", 0, 40), at("RM 688", 300, 41), at("CAT 2", 0, 80), at("RM 488", 300, 79), at("17 April 2027, 7:00PM", 0, 120)]);
  assert.deepEqual(r, { cats: [{ name: "CAT 1", price: 688 }, { name: "CAT 2", price: 488 }], cur: "MYR" });
});
test("names above their prices", () => {
  const r = readPrices([at("VIP", 0, 0), at("CAT 1", 200, 0), at("₱17,500", 0, 40), at("₱14,000", 200, 40)]);
  assert.deepEqual(r, { cats: [{ name: "VIP", price: 17500 }, { name: "CAT 1", price: 14000 }], cur: "PHP" });
});
test("Indonesian and Thai prices", () => {
  assert.deepEqual(readPrices([at("CAT 1 Rp 3.500.000", 0, 0), at("CAT 2 IDR 2.750.000", 0, 40)]), { cats: [{ name: "CAT 1", price: 3500000 }, { name: "CAT 2", price: 2750000 }], cur: "IDR" });
  assert.deepEqual(readPrices([at("ZONE A 6,500 THB", 0, 0)]), { cats: [{ name: "ZONE A", price: 6500 }], cur: "THB" });
});
test("dates, years, times and phone numbers are not prices", () => {
  assert.deepEqual(readPrices([at("17 & 18 APRIL 2027", 0, 0), at("DOORS OPEN 6PM", 0, 30), at("HOTLINE 6123 4567", 0, 60), at("2027", 0, 90), at("Singapore Indoor Stadium", 0, 120)]).cats, []);
});
test("a bare number counts only beside a seat name", () => {
  assert.deepEqual(readPrices([at("CAT 3", 0, 0), at("258", 200, 0), at("ROW 12", 0, 300)]).cats, [{ name: "CAT 3", price: 258 }]);
});
