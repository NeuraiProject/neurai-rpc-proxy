const http = require('node:http');

/*
Integration tests: these drive the real Express app in index.js over HTTP against a
fake Neurai node, so they cover behaviour unit tests cannot reach, above all that a
JSON-RPC error arriving with HTTP 200 comes out as 500 on /rpc.

That is the behaviour change in @neuraiproject/neurai-rpc 0.5.0: getRPC used to
resolve undefined for those, silently swallowing the error, so the proxy answered
200 {"result":null}. It must reject now.
*/

let fakeNode;
let fakeNodeRequests;
let fakeNodeRawRequests;
let proxyServer;
let proxyUrl;

// What the fake node answers for a given method. Each entry is
// {status, body} and body is sent verbatim as JSON.
let nodeResponses;

function startFakeNode() {
  return new Promise((resolve) => {
    fakeNode = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        fakeNodeRawRequests.push(raw);
        const parsed = JSON.parse(raw);
        fakeNodeRequests.push(parsed);

        // An entry can also be a function of the request, for answers that
        // depend on its parameters.
        const entry = nodeResponses[parsed.method];
        const canned = (typeof entry === 'function' ? entry(parsed) : entry) || {
          status: 200,
          body: { result: null, error: null, id: parsed.id },
        };
        res.writeHead(canned.status, { 'Content-Type': 'application/json' });
        res.end(canned.rawBody ?? JSON.stringify({ id: parsed.id, ...canned.body }));
      });
    });
    fakeNode.listen(0, '127.0.0.1', () => resolve(fakeNode.address().port));
  });
}

beforeAll(async () => {
  fakeNodeRequests = [];
  fakeNodeRawRequests = [];
  nodeResponses = {
    // Every /rpc call is preceded by a getbestblockhash to drive cache invalidation
    getbestblockhash: { status: 200, body: { result: 'aaaa', error: null } },
    getblockhash: { status: 200, body: { result: '000000c710413a4265a996d30c86043aedef6a563900f1bc43fea61d5b2dc77d', error: null } },
  };

  const nodePort = await startFakeNode();

  // index.js reads config.json through getConfig; point it at the fake node
  // instead of requiring a real config.json on disk.
  jest.doMock('./getConfig', () => () => ({
    concurrency: 4,
    endpoint: 'http://rpc-proxy:19999/rpc',
    environment: 'integration test',
    expected_genesis: '000000c710413a4265a996d30c86043aedef6a563900f1bc43fea61d5b2dc77d',
    heading: 'integration test',
    local_port: 0,
    reward_plan_rate_limit: 3,
    nodes: [
      {
        name: 'fake-node',
        username: 'u',
        password: 'p',
        neurai_url: `http://127.0.0.1:${nodePort}`,
      },
    ],
  }));

  const app = require('./index');

  await new Promise((resolve) => {
    proxyServer = app.listen(0, '127.0.0.1', resolve);
  });
  proxyUrl = `http://127.0.0.1:${proxyServer.address().port}`;
});

afterAll(async () => {
  await new Promise((resolve) => proxyServer.close(resolve));
  await new Promise((resolve) => fakeNode.close(resolve));
});

function post(path, body) {
  return fetch(`${proxyUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('GET /settings', () => {
  test('does not expose a Docker-internal endpoint to browser clients', async () => {
    const response = await fetch(`${proxyUrl}/settings`);
    expect(response.status).toBe(200);
    expect((await response.json()).endpoint).toBe(`${proxyUrl}/rpc`);
  });
});

test('rejects a node from the previous testnet before serving RPC', async () => {
  const { refreshHealthCheck } = require('./getRPCNode');
  const valid = nodeResponses.getblockhash;
  await refreshHealthCheck();
  try {
    nodeResponses.getblockhash = {
      status: 200,
      body: { result: '0000009697907b2aa409d4b1f10da0fa14f5a52a2e31faf3886c0444b3c85e84', error: null },
    };
    await refreshHealthCheck();
    const response = await post('/rpc', { method: 'getrawmempool', params: [] });
    expect(response.status).toBe(503);
    expect((await response.json()).error).toMatch(/No healthy RPC node/);
  } finally {
    nodeResponses.getblockhash = valid;
    await refreshHealthCheck();
  }
});

describe('POST /rpc error handling', () => {
  test('a JSON-RPC error arriving with HTTP 200 becomes a 500', async () => {
    // The regression this guards: before 0.5.0 getRPC resolved undefined here and
    // the proxy answered 200 {"result":null}.
    nodeResponses.getrawmempool = {
      status: 200,
      body: { result: null, error: { code: -8, message: 'boom on http 200' } },
    };

    const response = await post('/rpc', { method: 'getrawmempool', params: [] });

    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body.error).toBeDefined();
    expect(JSON.stringify(body)).toMatch(/boom on http 200/);
  });

  test('a failing RPC does not leak an unhandled rejection', async () => {
    // Regression: work() used to return the raw rejected promise instead of the
    // chain that handles it, so p-queue was left holding a rejection nobody
    // awaited. Only the global unhandledRejection handler caught it.
    nodeResponses.getrawmempool = {
      status: 500,
      body: { error: { code: -1, message: 'node exploded' } },
    };

    const leaked = [];
    const onUnhandled = (reason) => leaked.push(reason);
    process.on('unhandledRejection', onUnhandled);

    try {
      const response = await post('/rpc', { method: 'getrawmempool', params: [] });
      expect(response.status).toBe(500);
      // give the microtask queue a chance to surface a stray rejection
      await new Promise((resolve) => setTimeout(resolve, 50));
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }

    expect(leaked).toEqual([]);
  });

  test('a successful call still returns 200 with the result', async () => {
    nodeResponses.getblockcount = {
      status: 200,
      body: { result: 12345, error: null },
    };

    const response = await post('/rpc', { method: 'getblockcount', params: [] });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ result: 12345 });
  });

  test('getnetworkinfo forwards the C6 recovery relay fee without caching', async () => {
    const before = fakeNodeRequests.filter((r) => r.method === 'getnetworkinfo').length;
    for (const relayfee of [0.01, 0.02]) {
      nodeResponses.getnetworkinfo = {
        status: 200,
        body: { result: { version: 200000, relayfee }, error: null },
      };
      const response = await post('/rpc', { method: 'getnetworkinfo', params: [] });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ result: { version: 200000, relayfee } });
    }
    expect(fakeNodeRequests.filter((r) => r.method === 'getnetworkinfo')).toHaveLength(before + 2);
  });

  test('a non-whitelisted method is rejected without touching the node', async () => {
    const before = fakeNodeRequests.filter((r) => r.method === 'depinsendmsg').length;

    const response = await post('/rpc', { method: 'depinsendmsg', params: [] });

    expect(response.status).toBe(404);
    expect((await response.json()).error).toBe('Not in whitelist');
    expect(fakeNodeRequests.filter((r) => r.method === 'depinsendmsg').length).toBe(before);
  });

  test('a whitelisted RPC 6 method reaches its exact pool without changing params', async () => {
    const identity = {
      protocol: 6,
      network: '000000c710413a4265a996d30c86043aedef6a563900f1bc43fea61d5b2dc77d',
      pool_pubkey: '02' + '11'.repeat(32),
      pool_root: '&TOKEN',
      instance_id: '22'.repeat(32),
    };
    nodeResponses.depingetmsginfo = { status: 200, body: { result: identity, error: null } };
    nodeResponses.depinlistsections = {
      status: 200,
      body: { result: [{ name: '&TOKEN/GENERAL', label: 'GENERAL', depth: 1 }], error: null },
    };

    const request = {
      ...identity,
      request_id: '33'.repeat(32),
      membership_revision: '44'.repeat(32),
      timestamp_ms: 123,
      token: '&TOKEN',
      address: '',
      challenge: '',
      args: {},
      signature: '',
    };
    const response = await post('/rpc', { method: 'depinlistsections', params: [request] });

    expect(response.status).toBe(200);
    expect(fakeNodeRequests.find((r) => r.method === 'depinlistsections').params).toEqual([request]);
  });

  test('a PQ pool (RPC 7) is discovered and gets sealed requests and depingetkemkeys intact', async () => {
    // The router rediscovers a node at most once a second; the test above just did
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const identity = {
      protocol: 7,
      network: '000000c710413a4265a996d30c86043aedef6a563900f1bc43fea61d5b2dc77d',
      pool_address: 'tpq1zpooladdressfortheintegrationtest',
      pool_root: '&TOKEN',
      instance_id: '55'.repeat(32),
      transport_key_id: '66'.repeat(32),
    };
    // A PQ pool refuses protocol 6 with an unsigned hint that names protocol 7
    nodeResponses.depingetmsginfo = (parsed) =>
      parsed.params[0].protocol === 7
        ? { status: 200, body: { result: identity, error: null } }
        : {
            status: 500,
            body: {
              result: null,
              error: {
                code: -8,
                message: 'DePIN unsupported_protocol: this pool serves protocol 7 (pq mode)',
                data: { depin_error: 'unsupported_protocol', expected_protocol: 7, mode: 'pq' },
              },
            },
          };
    const reply = { protocol: 7, body_kind: 1, encrypted: '00', poolsig: 'signature' };
    nodeResponses.depinreceiveseq = { status: 200, body: { result: reply, error: null } };
    nodeResponses.depingetkemkeys = {
      status: 200,
      body: { result: { protocol: 7, body_kind: 0, body: '00', poolsig: 'signature' }, error: null },
    };

    // All the proxy sees of an authenticated request: the pool, its instance and key
    const sealed = {
      protocol: 7,
      network: identity.network,
      pool_address: identity.pool_address,
      instance_id: identity.instance_id,
      transport_key_id: identity.transport_key_id,
      kem_ct: 'ab'.repeat(1088),
      sealed: 'cd'.repeat(4096),
    };
    const before = fakeNodeRequests.length;
    let response = await post('/rpc', { method: 'depinreceiveseq', params: [sealed] });
    expect(response.status).toBe(200);
    expect((await response.json()).result).toEqual(reply);
    const forwarded = fakeNodeRequests.slice(before);
    expect(forwarded.find((r) => r.method === 'depinreceiveseq').params).toEqual([sealed]);
    expect(forwarded.filter((r) => r.method === 'depingetmsginfo').map((r) => r.params[0].protocol)).toEqual([6, 7]);

    // Public protocol 7 requests travel in clear and are routed by pool address and root
    const keysRequest = {
      protocol: 7,
      network: identity.network,
      pool_address: identity.pool_address,
      pool_root: identity.pool_root,
      instance_id: identity.instance_id,
      outer_hash: '00'.repeat(32),
      membership_revision: '00'.repeat(32),
      request_id: '77'.repeat(32),
      timestamp_ms: 123,
      token: '',
      address: '',
      challenge: '',
      args: { addresses: ['tNholderaddress'] },
      signature: '',
    };
    response = await post('/rpc', { method: 'depingetkemkeys', params: [keysRequest] });
    expect(response.status).toBe(200);
    expect(fakeNodeRequests.find((r) => r.method === 'depingetkemkeys').params).toEqual([keysRequest]);
  });
});

test('old positional DePIN calls are rejected before reaching a node', async () => {
  const before = fakeNodeRequests.length;
  const response = await post('/rpc', { method: 'depinreceiveseq', params: [] });
  expect(response.status).toBe(400);
  expect((await response.json()).error.data.depin_error).toBe('unsupported_protocol');
  expect(fakeNodeRequests.slice(before).some((r) => r.method === 'depinreceiveseq')).toBe(false);
});

describe('GET /getCache no longer reports DePIN gateway state', () => {
  test('depinChallenges and depinNodes are gone', async () => {
    const body = await (await fetch(`${proxyUrl}/getCache`)).json();

    expect(body.depinChallenges).toBeUndefined();
    expect(body.depinNodes).toBeUndefined();
    expect(Array.isArray(body.nodes)).toBe(true);
  });
});

describe('exact RPC amounts', () => {
  test('preserves large XNA and asset responses on cache misses and hits', async () => {
    nodeResponses.getaddressbalance = {
      status: 200,
      rawBody: '{"result":[{"assetName":"XNA","balance":9007199254740993},{"assetName":"BIG","balance":10000000000000001}],"error":null}',
    };
    const before = fakeNodeRequests.filter((r) => r.method === 'getaddressbalance').length;
    for (let i = 0; i < 2; i++) {
      const response = await post('/rpc', { method: 'getaddressbalance', params: [{ addresses: ['large-fixture'] }, true] });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        result: [
          { assetName: 'XNA', balance: '9007199254740993' },
          { assetName: 'BIG', balance: '10000000000000001' },
        ],
      });
    }
    expect(fakeNodeRequests.filter((r) => r.method === 'getaddressbalance').length - before).toBe(1);
  });

  test('preserves fractional asset supply and negative mempool deltas', async () => {
    nodeResponses.getassetdata = { status: 200, rawBody: '{"result":{"amount":100000000.00000001,"units":8}}' };
    nodeResponses.getaddressmempool = { status: 200, rawBody: '{"result":[{"satoshis":-9007199254740993},{"satoshis":1}]}' };
    expect(await (await post('/rpc', { method: 'getassetdata', params: ['BIG'] })).json()).toEqual({
      result: { amount: '100000000.00000001', units: 8 },
    });
    expect(await (await post('/rpc', { method: 'getaddressmempool', params: [{ addresses: ['large-fixture'] }] })).json()).toEqual({
      result: [{ satoshis: '-9007199254740993' }, { satoshis: 1 }],
    });
  });

  test('forwards original numeric tokens, including nested and exponent forms', async () => {
    const params = '[[],{"address":100000000.00000001,"nested":[9007199254740993,-9007199254740993,1e20,"9007199254740993"]}]';
    const response = await fetch(`${proxyUrl}/rpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: `{"method":"createrawtransaction","params":${params}}`,
    });
    expect(response.status).toBe(200);
    const raw = fakeNodeRawRequests.findLast((r) => r.includes('"method":"createrawtransaction"'));
    expect(raw).toContain(`"params":${params}`);
  });

  test('cache keys distinguish adjacent unsafe integers and quoted strings', async () => {
    const before = fakeNodeRequests.filter((r) => r.method === 'getblockhash').length;
    for (const token of ['9007199254740992', '9007199254740993', '"9007199254740993"', '9007199254740993']) {
      const response = await fetch(`${proxyUrl}/rpc`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: `{"method":"getblockhash","params":[${token}]}`,
      });
      expect(response.status).toBe(200);
    }
    expect(fakeNodeRequests.filter((r) => r.method === 'getblockhash').length - before).toBe(3);
  });

  test('malformed JSON returns 400 and never reaches the node', async () => {
    const before = fakeNodeRequests.length;
    const response = await fetch(`${proxyUrl}/rpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"method":"getblockcount","params":[NaN]}',
    });
    expect(response.status).toBe(400);
    expect(fakeNodeRequests.length).toBe(before);
  });
});

describe('NIP-048 plan reads', () => {
  test('share a per-IP limit; other methods are not affected', async () => {
    const before = fakeNodeRequests.length;
    const plan = { asset_name: 'GOLD', snapshot_height: 100, distribution_asset_name: 'XNA', amount: 10 };
    for (const address of ['tA', 'tB']) {
      expect((await post('/rpc', { method: 'getdistributionproof', params: [plan, address] })).status).toBe(200);
    }
    expect((await post('/rpc', { method: 'getdistributionplan', params: ['GOLD', 100, 'XNA', 10] })).status).toBe(200);

    const blocked = await post('/rpc', { method: 'getdistributionproof', params: [plan, 'tC'] });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBe(String(10 * 60));
    expect((await blocked.json()).description).toMatch(/^Reward plan requests .* 3 reward plan requests per minute\)$/);
    expect((await post('/rpc', { method: 'getdistributionplan', params: ['GOLD', 101, 'XNA', 10] })).status).toBe(429);
    expect(fakeNodeRequests.slice(before).filter((r) => r.method.startsWith('getdistribution')).length).toBe(3);

    expect((await post('/rpc', { method: 'getsnapshotannouncement', params: ['GOLD', 100] })).status).toBe(200);
    expect((await post('/rpc', { method: 'getchannelmessages', params: ['GOLD!'] })).status).toBe(200);
  });
});
