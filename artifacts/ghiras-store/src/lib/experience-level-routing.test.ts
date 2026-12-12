import assert from 'node:assert/strict';
import test from 'node:test';
import {
  experienceLevels,
  getExperienceLevelHref,
  getShopLevelFilter,
} from './experience-level-routing';

test('each home experience card opens the shop with its matching level filter', () => {
  for (const { title, level } of experienceLevels) {
    const href = getExperienceLevelHref(level);
    const search = new URL(href, 'https://ghiras.test').search;

    assert.equal(
      new URLSearchParams(search).get('level'),
      level,
      `${title} card should link to its own level`,
    );
    assert.equal(
      getShopLevelFilter(search),
      level,
      `${title} card should select the matching shop filter`,
    );
  }
});
