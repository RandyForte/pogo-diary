import { describe, it, expect } from 'vitest'
import { TOTAL_XP, TOP_LEVEL, totalXpForLevel, levelForTotalXp, fillFromLevels } from './levels'
import type { ExtractedFields } from './extract'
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

describe('fillFromLevels', () => {
  const read: ExtractedFields = {
    trainerName: null,
    level: null,
    levelXp: null,
    distanceKm: 700.8,
    pokemonCaught: 23796,
    pokestopsVisited: 10649,
    totalXp: 20_727_089,
    startDate: '2026-08-07',
  }
  const on = '2026-10-01'

  it('level and bar from total XP (profile scrolled)', () => {
    expect(fillFromLevels(read, on)).toEqual({
      fields: { ...read, level: 54, levelXp: { current: 1_374_089, required: 2_000_000 } },
      filled: ['level', 'levelXp'],
    })
  })

  it('level from the bar alone; total XP from level + bar', () => {
    const bar = { current: 1_840_057, required: 2_800_000 }
    expect(fillFromLevels({ ...read, totalXp: null, levelXp: bar }, on).fields).toMatchObject({ level: 58, totalXp: 30_393_057 })
    expect(fillFromLevels({ ...read, totalXp: null, level: 59, levelXp: { current: 687_069, required: 3_000_000 } }, on)).toMatchObject({
      fields: { totalXp: 32_040_069 },
      filled: ['totalXp'],
    })
  })

  it('never fills from values that disagree, and never changes what was read', () => {
    // bar says level 58, total XP doesn't add up
    expect(fillFromLevels({ ...read, totalXp: 30_000_000, levelXp: { current: 1_840_057, required: 2_800_000 } }, on).filled).toEqual([])
    // bar "needed" isn't level 59's
    expect(fillFromLevels({ ...read, totalXp: null, level: 59, levelXp: { current: 5, required: 2_800_000 } }, on).filled).toEqual([])
    const all = { ...read, level: 47, levelXp: { current: 1, required: 2 } }
    expect(fillFromLevels(all, on)).toEqual({ fields: all, filled: [] })
  })

  it('from level 71 the XP alone can’t tell (research tasks); level 70 is still exact', () => {
    expect(fillFromLevels({ ...read, totalXp: 95_000_000 }, on).filled).toEqual([])
    expect(fillFromLevels({ ...read, totalXp: 90_000_000 }, on).fields).toMatchObject({ level: 70, levelXp: { current: 4_147_000, required: 8_000_000 } })
    // 71 reached on XP, research unfinished: the bar runs past "needed"
    expect(fillFromLevels({ ...read, level: 70, totalXp: 95_000_000 }, on).fields.levelXp).toEqual({ current: 9_147_000, required: 8_000_000 })
  })

  it('screenshots from before the October 2025 curve are left alone', () => {
    expect(fillFromLevels(read, '2025-10-14')).toEqual({ fields: read, filled: [] })
  })
})
