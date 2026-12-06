// Trainer level → total XP, for level goals. The XP curve introduced with the level-cap raise to 80 on 2025-10-15.
// Source: https://pokemongoxp.com/raw-data/ ("Updated July 2026"; links the official post
// https://pokemongo.com/post/pgo-leveling-update-details-2025). Milestones agree with other guides (level 50 =
// 12,753,000, level 80 = 203,353,000), and fixture t1 matches: level 65 at 54,603,000 total, 5,250,000 to level 66.
// Levels 71–80 also need that level's Level-Up Research, not just XP.
// Snapshots from before October 2025 were levelled on the old cap-50 curve; this table is only used for goals.

/** TOTAL_XP[level] = total XP needed to reach that level (index 0 unused) */
export const TOTAL_XP: readonly number[] = [
  0, 0, 2500, 5500, 9000, 13000, 18000, 24000, 31000, 39000, 48000, // 1–10
  58000, 70000, 84000, 100000, 118000, 139000, 163500, 191500, 223000, 258000, // 11–20
  300000, 349000, 405000, 468000, 538000, 621000, 717000, 826000, 948000, 1083000, // 21–30
  1241000, 1422000, 1626000, 1853000, 2103000, 2393000, 2723000, 3093000, 3503000, 3953000, // 31–40
  4473000, 5063000, 5723000, 6453000, 7253000, 8153000, 9153000, 10253000, 11453000, 12753000, // 41–50
  14193000, 15773000, 17493000, 19353000, 21353000, 23553000, 25953000, 28553000, 31353000, 34353000, // 51–60
  37703000, 41403000, 45453000, 49853000, 54603000, 59853000, 65603000, 71853000, 78603000, 85853000, // 61–70
  93853000, 102603000, 112103000, 122353000, 133353000, 145353000, 158353000, 172353000, 187353000, 203353000, // 71–80
]

export const TOP_LEVEL = 80
/** From this level on, reaching it also needs its Level-Up Research */
export const RESEARCH_FROM_LEVEL = 71

/** Total XP to reach `level` (2–80); null outside the table */
export const totalXpForLevel = (level: number): number | null =>
  Number.isInteger(level) && level >= 1 && level <= TOP_LEVEL ? TOTAL_XP[level] : null

/** Level that a total XP amount reaches by XP alone (ignores research tasks) */
export const levelForTotalXp = (xp: number): number => {
  let level = 1
  for (let l = 2; l <= TOP_LEVEL; l++) if (xp >= TOTAL_XP[l]) level = l
  return level
}
