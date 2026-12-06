import { describe, it, expect } from 'vitest'
import { TOTAL_XP, TOP_LEVEL, totalXpForLevel, levelForTotalXp } from './levels'
import { MAX_LEVEL } from './extract'

describe('level table', () => {
  it('covers levels 1–80, strictly increasing, matching the published milestones', () => {
    expect(TOTAL_XP).toHaveLength(TOP_LEVEL + 1)
    expect(TOP_LEVEL).toBe(MAX_LEVEL)
    for (let l = 3; l <= TOP_LEVEL; l++) expect(TOTAL_XP[l]).toBeGreaterThan(TOTAL_XP[l - 1])
    expect([10, 20, 30, 40, 50, 60, 70, 80].map((l) => TOTAL_XP[l])).toEqual([
      48000, 258000, 1083000, 3953000, 12753000, 34353000, 85853000, 203353000,
    ])
  })

  it('matches fixture t1 (level 65, 396,269 / 5,250,000 on the XP bar, 54,999,269 total)', () => {
    expect(54_999_269 - totalXpForLevel(65)!).toBe(396_269)
    expect(totalXpForLevel(66)! - totalXpForLevel(65)!).toBe(5_250_000)
    expect(levelForTotalXp(54_999_269)).toBe(65)
  })

  it('lookups outside the table', () => {
    expect(totalXpForLevel(81)).toBeNull()
    expect(totalXpForLevel(0)).toBeNull()
    expect(totalXpForLevel(50.5)).toBeNull()
    expect(levelForTotalXp(0)).toBe(1)
    expect(levelForTotalXp(1e12)).toBe(80)
  })
})
