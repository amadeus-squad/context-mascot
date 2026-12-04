import { expect, test } from 'vitest'
import { MEMORY_SPOTS, PLACES, SLEEP_SPOT } from '../src/cosette/world'

test('the main world starts with memories to find and no commented places yet', () => {
  expect(MEMORY_SPOTS.length).toBeGreaterThan(0)
  expect(SLEEP_SPOT).toHaveLength(3)
  expect(PLACES).toEqual([])
})
