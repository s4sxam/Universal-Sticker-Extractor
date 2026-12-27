import test from 'node:test'
import assert from 'node:assert/strict'
import { CURATED_MEME_CATALOG } from '../server/meme-catalog.js'
import { searchMemes, detectSearchMode } from '../src/services/memeSearch.js'

test('detectSearchMode classifies short names vs visual descriptions', () => {
  assert.equal(detectSearchMode('drake', 'auto'), 'name')
  assert.equal(detectSearchMode('two red buttons sweating guy', 'auto'), 'describe')
})

test('searchMemes handles exact names, typos, Hinglish aliases, and scene descriptions', () => {
  const drake = searchMemes(CURATED_MEME_CATALOG, 'drake', { regions: ['in'], languages: ['hi'] })
  assert.equal(drake.items[0]?.id, 'tpl_drake')

  const typo = searchMemes(CURATED_MEME_CATALOG, 'distrakted boyfrnd')
  assert.equal(typo.items[0]?.id, 'tpl_distracted_bf')

  const hinglish = searchMemes(CURATED_MEME_CATALOG, 'baburao paisa')
  assert.equal(hinglish.items[0]?.id, 'tpl_hera_pheri_paisa')

  const describe = searchMemes(CURATED_MEME_CATALOG, 'two red buttons guy sweating')
  assert.equal(describe.items[0]?.id, 'tpl_two_buttons')
  assert.ok(describe.items[0]?.matchReasons?.length > 0)

  const cricket = searchMemes(CURATED_MEME_CATALOG, 'indian uncle hands on hips disappointed cricket')
  assert.equal(cricket.items[0]?.id, 'tpl_disappointed_cricket')
})
