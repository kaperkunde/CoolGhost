import assert from 'node:assert/strict';
import {afterEach, beforeEach, describe, it} from 'node:test';
import {getClickHouse, initClickHouse} from '../lib/clickhouse.js';
import {runPipe} from './registry.js';

type Captured = {query: string; query_params: Record<string, unknown>};

describe('api_top_devices', () => {
  let captured: Captured | null = null;
  let original: unknown;

  beforeEach(() => {
    initClickHouse({
      clickhouseUrl: 'http://127.0.0.1:1',
      clickhouseDatabase: 'ghost_analytics',
      clickhouseUser: 'default',
      clickhousePassword: ''
    });
    const ch = getClickHouse() as unknown as {query: unknown};
    original = ch.query;
    ch.query = async (args: Captured) => {
      captured = args;
      return {
        json: async () => [
          {device: 'desktop', visits: '7'},
          {device: 'mobile-ios', visits: '3'}
        ]
      };
    };
  });

  afterEach(() => {
    (getClickHouse() as unknown as {query: unknown}).query = original;
    captured = null;
  });

  for (const pipe of ['api_top_devices', 'api_top_devices_v2'] as const) {
    it(`${pipe} answers visits per device in the envelope`, async () => {
      const answer = (await runPipe(pipe, 'site-1', {})) as {
        data: Array<{device: string; visits: number}>;
        rows: number;
        meta: unknown[];
      };
      assert.deepEqual(answer.data, [
        {device: 'desktop', visits: 7},
        {device: 'mobile-ios', visits: 3}
      ]);
      assert.equal(answer.rows, 2);
      assert.equal(answer.meta.length, 1);
    });
  }

  it('reads one site only, through the shared hits filter', async () => {
    await runPipe('api_top_devices', 'site-1', {
      date_from: '2026-11-01',
      date_to: '2026-11-07',
      source: 'google',
      limit: '5'
    });
    assert.ok(captured);
    const {query, query_params} = captured as Captured;
    assert.match(query, /GROUP BY device/);
    assert.match(query, /site_uuid = \{siteUuid:String\}/);
    assert.match(query, /source = \{source:String\}/);
    assert.equal(query_params.siteUuid, 'site-1');
    assert.equal(query_params.source, 'google');
    assert.equal(query_params.dateFrom, '2026-11-01');
    assert.equal(query_params.limit, 5);
  });
});
