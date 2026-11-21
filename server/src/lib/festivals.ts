/**
 * Marketing calendar for Indian small businesses.
 * Lunar festival dates follow common North-Indian Hindu calendars and can differ by region by a day;
 * Islamic festivals depend on moon sighting and are marked approximate.
 */
export interface Festival {
  date: string; // YYYY-MM-DD
  name: string;
  approx?: boolean;
  /** what kind of posts work for this day */
  idea: string;
  theme: "festive" | "royal" | "fresh" | "night";
}

export const FESTIVALS: Festival[] = [
  // 2026
  { date: "2026-11-24", name: "Guru Nanak Jayanti", idea: "Greetings + seva message", theme: "royal" },
  { date: "2026-11-27", name: "Black Friday Sale", idea: "One-day mega discount", theme: "night" },
  { date: "2026-12-25", name: "Christmas", idea: "Christmas offers, gift hampers", theme: "festive" },
  { date: "2026-12-31", name: "New Year's Eve", idea: "Year-end clearance sale", theme: "night" },
  // 2027
  { date: "2027-01-01", name: "New Year", idea: "New Year wishes + new-year offer", theme: "royal" },
  { date: "2027-01-13", name: "Lohri", idea: "Lohri greetings, til-gur & rewari offers", theme: "festive" },
  { date: "2027-01-14", name: "Makar Sankranti", idea: "Patang, til-laddoo, festive combo", theme: "fresh" },
  { date: "2027-01-15", name: "Pongal", idea: "Pongal greetings, harvest special", theme: "fresh" },
  { date: "2027-01-26", name: "Republic Day", idea: "Republic Day sale, tiranga theme", theme: "royal" },
  { date: "2027-02-11", name: "Vasant Panchami", idea: "Saraswati puja, yellow-theme offers", theme: "fresh" },
  { date: "2027-02-14", name: "Valentine's Day", idea: "Couple gifts and combos", theme: "festive" },
  { date: "2027-03-06", name: "Maha Shivratri", idea: "Shivratri greetings, puja samagri", theme: "night" },
  { date: "2027-03-08", name: "Women's Day", idea: "Special offer for women customers", theme: "royal" },
  { date: "2027-03-10", name: "Eid al-Fitr", approx: true, idea: "Eid Mubarak wishes, sewaiyan & gift offers", theme: "night" },
  { date: "2027-03-22", name: "Holi", idea: "Rang-birangi Holi sale, colours & sweets", theme: "festive" },
  { date: "2027-04-07", name: "Gudi Padwa / Ugadi / Chaitra Navratri", idea: "New-year greetings, navratri specials", theme: "festive" },
  { date: "2027-04-14", name: "Baisakhi / Ambedkar Jayanti", idea: "Harvest festival greetings", theme: "fresh" },
  { date: "2027-04-15", name: "Ram Navami", idea: "Ram Navami greetings", theme: "royal" },
  { date: "2027-05-09", name: "Akshaya Tritiya & Mother's Day", idea: "Shubh kharidari + Mother's Day gifts", theme: "royal" },
  { date: "2027-05-17", name: "Eid al-Adha (Bakrid)", approx: true, idea: "Eid greetings", theme: "night" },
  { date: "2027-06-20", name: "Father's Day", idea: "Gifts for Papa", theme: "royal" },
  { date: "2027-08-15", name: "Independence Day", idea: "Freedom sale, tiranga offers", theme: "royal" },
  { date: "2027-08-17", name: "Raksha Bandhan", idea: "Rakhi gifts, sweets, combos", theme: "festive" },
  { date: "2027-08-25", name: "Janmashtami", idea: "Krishna Janmashtami greetings, makhan-mishri", theme: "royal" },
  { date: "2027-09-04", name: "Ganesh Chaturthi", idea: "Ganpati Bappa Morya! modak & puja offers", theme: "festive" },
  { date: "2027-10-01", name: "Navratri begins", idea: "9 days, 9 offers; garba wear", theme: "festive" },
  { date: "2027-10-09", name: "Dussehra", idea: "Vijayadashami sale", theme: "festive" },
  { date: "2027-10-18", name: "Karwa Chauth", idea: "Shringar, gifts and sweets", theme: "night" },
  { date: "2027-10-27", name: "Dhanteras", idea: "Shubh kharidari: utensils, gold, electronics", theme: "royal" },
  { date: "2027-10-29", name: "Diwali", idea: "Diwali dhamaka sale, gift hampers", theme: "festive" },
  { date: "2027-10-31", name: "Bhai Dooj", idea: "Gifts for brothers and sisters", theme: "festive" },
  { date: "2027-11-04", name: "Chhath Puja", idea: "Chhath greetings, puja samagri", theme: "fresh" },
  { date: "2027-12-25", name: "Christmas", idea: "Christmas offers, gift hampers", theme: "festive" },
];

/** Festivals from today (IST) up to `days` ahead, with days left. */
export function upcomingFestivals(days = 120, now = new Date()) {
  const todayIST = new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const today = Date.parse(todayIST);
  return FESTIVALS.map((f) => ({ ...f, daysLeft: Math.round((Date.parse(f.date) - today) / 86400_000) })).filter(
    (f) => f.daysLeft >= 0 && f.daysLeft <= days,
  );
}
