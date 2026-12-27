![neurai-rpc-proxy — a whitelisted HTTP gateway in front of a Neurai node](docs/banner.svg)

# neurai-rpc-proxy

## A Web API for Neurai

**Purpose**: make Neurai blockchain available via HTTP/WEB by exposing the RPC-API via a Proxy that only allows an explicitly approved set of methods.

Check out this software live at:

**MAIN**: https://rpc-main.neurai.org

**TESTNET**: https://rpc-testnet.neurai.org

## Features

- **Standard RPC Proxy** (`/rpc`) - Expose standard Neurai RPC calls with caching
- **DePIN Testnet support** - The proxy reaches the whitelisted `depin*` methods through the standard node RPC. DePIN protocol 2 authenticates holders with signed challenges and answers encrypted, pool-key-signed replies, so the proxy never needs to be trusted with anything
- **Smart Caching** - Cache responses based on block height to reduce node load
- **Queue Management** - Control concurrent requests to your Neurai node
- **Whitelist Protection** - Only allow an explicitly approved set of methods. Mostly reads, plus a few writes that carry their own proof (`sendrawtransaction`, `depinsubmitmsg`, `depinclearmsg`); anything needing the node's wallet or private keys stays out
- **Multi-Node Support** - Automatic failover between multiple Neurai nodes

## DePIN RPC 6

The proxy forwards the public messaging methods on the node's standard HTTP RPC port. Every call uses one complete request object, including bootstrap; old positional messaging arguments and RPC 2/3/4/5 are rejected. `depinreceiveseq` provides admission-sequence pagination. Client signing, ECIES opening and reply verification belong in `neurai-depin-msg` 5.x.

Private requests sign the target genesis, pool key/root, instance, membership revision, method and arguments. With several healthy backends, the proxy discovers their pool identities and routes only to the exact destination. It never rewrites or broadcasts a private request and never automatically retries a write. A matching backend becoming unavailable requires a fresh bootstrap/recovery on the client, not arbitrary failover.

Every reply remains the node's opaque signed wrapper. The client verifies its locally computed request hash, expected network, pinned pool and confidentiality kind before decoding or decrypting. Nothing request-bound is cached, including the public directory, bootstrap, sections and stats. Chain-only `checkdepinvalidity`, `listdepinholders`, `listdepinaddresses` and `getpubkey` keep their existing contracts.

Legacy and strict ECDSA identities are supported by the updated node, including mixed ECIES 3 messages. `depinsignrpc`, `depinopenmsg`, `depindecrypt`, `depinsendmsg`, `depingetmsg`, `depinpoolpkey`, `depinkeminfo` and `depinpublishkemkey` are local wallet helpers and are excluded from the whitelist. The removed signrequest/signchallenge helpers are not exposed either. ESP32 firmware migration is separate work.

## DePIN RPC 7 (PQ mode)

A pool started with `-depinmode=pq` serves RPC protocol 7 (Neurai `doc/depin-pq-mode.md`). Classic and PQ pools can sit behind the same proxy: the router discovers each backend with protocol 6 and, when it answers that it serves 7, with protocol 7, then routes protocol 6 requests by `pool_pubkey` and protocol 7 requests by `pool_address` (and `transport_key_id` when sealed). The same eleven methods are forwarded, `depingetkemkeys` (public, protocol 7 only) included.

Authenticated protocol 7 requests reach the proxy sealed to the pool transport key: it sees only the pool address, its instance, the key id, the method and sizes, not the holder address or the section. Their answers are encrypted with a key of the request's own encapsulation and signed with ML-DSA-44 by the pool address. The largest request, a submission of a maximal message, is about 340 kB of JSON, within the 2 MB body limit. Nothing is cached.

Configure a node actually containing RPC 6 (and RPC 7 for a PQ pool); a historical image does not gain it merely by updating this proxy. The testnet compose file builds the node from the branch set in `NODE_BRANCH`.

Abuse control remains per origin IP (`depin_rate_limit`, default 60/minute; `depin_ban_minutes`, default 60). HTTP 429 includes `Retry-After`. Configure `trust_proxy` only for a reverse proxy you operate. The node separately validates signatures, current permissions and per-address limits.

Signed request parameters use lossless JSON, preserving cursor integers beyond 2^53 and lexical numeric tokens. Duplicate keys and numeric-object impersonation are rejected. The proxy does not manufacture pool signatures or independently prove that a directory contains only asset holders. Applications can compare against an independent chain source before sending.

See the sibling [RPC 6 integration guide](../neurai-rpc/DEPIN_IMPLEMENTATION_GUIDE_EN.md). The proxy requires `@neuraiproject/neurai-rpc@0.12.1` (protocols 6 and 7).

## How do I use this software?

When your local proxy is up and running you send requests using HTTP Post.
The body of the request should contain string **method** and array **params** 

### Example for web browser and Node.js 18+
```
//Get block count
rpc("getblockcount", []).then(function (count) {
    console.log("Block count", count);
});

//Get transactions in mempool
rpc("getrawmempool", []).then(function (data) {
    console.log("There are", data.length, "transactions in mempool right now");
});

//Get specific transaction
rpc("getrawtransaction", ["301ec56896153463576c47ac40956e58d2b9fa7de87fad39128c5ae0af66b6a4", true]).then(transaction => {
    console.log("Transaction", transaction.hash, "has", transaction.confirmations, "confirmations");
})

//Get address balance
rpc("getaddressbalance", [{ "addresses": ["NLhdtwjgrcEkRqjJZkRY4sjhkJ93EytLeE"] }]).then(balance => {
    const raw = BigInt(balance.balance);
    const sum = `${raw / 100000000n}.${(raw % 100000000n).toString().padStart(8, "0")}`;
    console.log("NLhdtwjgrcEkRqjJZkRY4sjhkJ93EytLeE balance", sum);
})


const { stringifyRpcJson } = require("@neuraiproject/neurai-rpc");

async function rpc(method, params) {
    const data = { method, params };
    const URL = 'https://xna-main.neurai.org/rpc'; //replace with your endpoint
    const response = await fetch(URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: stringifyRpcJson(data) // Supports bigint and rpcNumber parameters
    });
    const obj = await response.json(); // parses JSON response into native JavaScript objects 
    return obj.result;
} 
``` 
### Address types

The whitelist is by method name, so the address-taking methods accept every
address type the node knows: Legacy P2PKH (`N…`/`t…`), generic AuthScript
witness v1 (`nc1p…`/`tnc1p…`), post-quantum witness v2 (`pq1z…`/`tpq1z…`) and
ECDSA witness v3 (`nq1r…`/`tnq1r…`). Nodes that predate these address types
report them as invalid.

`validateaddress` is whitelisted and, for witness addresses, returns extra
fields: `isauthscript` (`true`), `witness_version` (`1`, `2` or `3`), `family`
(`"authscript"`, `"pq"` or `"ecdsa"`) and, for v2/v3 only, `commitment` (the
32-byte AuthScript commitment as a uint256 hex string, byte-reversed with
respect to the scriptPubKey). The node adds them in builds with wallet
support, like `ismine`/`iswatchonly`.

```
rpc("validateaddress", ["tnq1r0c9zl485wv7wcfutxfyv8k2ltpfk5hdyp3s7g4chlphx8d2m6npqwxvjya"])
// { "isvalid": true, "address": "tnq1r0c9zl…", "scriptPubKey": "53207e0a2fd4…",
//   "ismine": false, "iswatchonly": false, "isscript": false,
//   "isauthscript": true, "witness_version": 3, "family": "ecdsa",
//   "commitment": "c2d45bb5636e…" }
```

DePIN methods only work with Legacy P2PKH addresses; `getpubkey` answers for
Legacy P2PKH and AuthScript v1 addresses and rejects v2/v3 with
`Address does not refer to a key`.

## Features and limitations

This software lives up to parts of the JSON-RPC 2.0 Specification
https://www.jsonrpc.org/specification

According to JSON-RPC 2.0 a request object could contain four attributes, jsonrpc, method, params and id.
- This software only supports **method** and **params**.
- This software does NOT support **id**
- This software hardcodes **jsonrpc** to "2.0"
- This sofware does NOT support batch calls.

## How to install
```
git clone https://github.com/neuraiproject/neurai-rpc-proxy.git
cd neurai-rpc-proxy
npm install 
```

### Docker

Two stacks, one per network, each with its own `.env`:

```
cd docker/mainnet        # or docker/testnet
cp .env.example .env     # ports and RPC credentials shared by node and proxy
docker compose up -d
```

`.env` is ignored by git, so your values survive a `git pull`; `.env.example` is the
template that changes when a new variable appears. Every variable has the same
default in the compose file, so a stack also starts without a `.env`.

- **mainnet** pulls `neuraiproject/neurai-node:v1.0.7` from Docker Hub. The image
  writes `/data/neurai.conf` from its `NEURAI_*` variables **on the first start only**
  and keeps it in the volume, so changing a value in `.env` later does not reach a
  node that already has its file. To apply one, delete the file and restart; the
  entrypoint regenerates it: `docker compose exec neuraid rm /data/neurai.conf &&
  docker compose restart neuraid`. The proxy, by contrast, re-reads `.env` on every
  `up -d`, so keep both in step. The node runs as the unprivileged user `neurai`
  (uid 999); the RPC and ZMQ ports stay inside the compose network. v1.0.7 is a
  drop-in upgrade from v1.0.6: same `/data`, entrypoint, variables and ports, and
  the existing `neurai.conf` and chain data are reused. A `.env` copied from an
  older template still says `NODE_IMAGE_TAG=v1.0.6`; change it there too.
- **testnet** builds the node from a branch of `github.com/NeuraiProject/Neurai`
  with `docker/node/Dockerfile` and the env-driven `entrypoint.sh` next to it; see
  the DePIN section above. `NODE_BRANCH` in `.env` names the branch, by default
  `release-0.9.0-Positronic-Beta`, and every build takes its latest commit:
  `docker compose build neuraid && docker compose up -d` updates the node.
  `docker compose exec neuraid neuraid --version` prints the running node version.
  The default Positronic branch supports DePIN RPC 6, PQ mode (RPC 7,
  ML-KEM-768) and the Seldon v1 verifier built through `depends`.
  On the testnet reset of 2026-11-05, nodes require protocol 70031 from the
  first handshake and 70032 once the tip reaches block 10. Seldon activates
  at block 10, alongside no-RBF, NIP-054 `OP_CHECKASSETAUTH` and the C6 proof
  profile. Serialization flag `0x02` announces v3 reference inputs.
  Nodes of the previous testnet cannot connect to it.
  `NODE_DEPIN_MODE` chooses the pool mode: `classic` (default, RPC 6) or `pq`
  (RPC 7). The PQ pool is a new identity, a strict PQ address of its own PQ
  wallet file (`depin-pq.dat`, created on the first start), and the classic
  `wallet.dat` is not loaded meanwhile. Back up its
  recovery words (`neurai-cli getmywords`), and switch only when clients speak
  protocol 7. `NODE_DEPIN_IDENTITY_SLOT` picks another pool address of the same
  wallet.

**Seldon build check.** From `docker/testnet`, run
`docker compose --progress plain build neuraid`. The node's `configure`
script finds the Seldon verifier built by `depends` through `CONFIG_SITE`
and checks that it links. Look for `with seldon = yes` and the archive
path in the configuration summary. If the check fails, verify that
`NODE_BRANCH` points to a branch with the public Seldon verifier.

**Upgrading an existing DePIN-Test volume to Positronic.** If the proxy waits
for an unhealthy node, run `docker compose logs --tail=80 neuraid` from
`docker/testnet`. The message `Incompatible or unreadable destination index
format` requires a one-time `-reindex`. The previous DePIN-Test build used
schema 1 for the address, spent and public key indexes. Positronic uses
schema 2. The upgrade that preserves compatible pre-activation mainnet 1.0.7
indexes does not cover these testnet indexes. `-reindex-chainstate` leaves
them in place.

For a volume on the current testnet (genesis below), stop both services and
back up the volume. The archive contains the node wallet and RPC credentials.
Keep it private and make sure there is enough disk space for the backup.
Never use `docker compose down -v` during this upgrade.

```sh
docker compose stop &&
backup=$(mktemp "$HOME/neurai-testnet.XXXXXXXX.tar.gz") &&
docker compose run --rm --no-deps -T --entrypoint tar neuraid -C /data -czf - . > "$backup" &&
tar -tzf "$backup" > /dev/null &&
echo "Backup saved to $backup"
```

After confirming the backup, rebuild from the local block files with the
same index settings. Keep the terminal open until `Reindexing finished` and
`Shutdown: done` appear. The temporary container exits automatically.

```sh
docker compose run --rm --no-deps neuraid -reindex -stopafterblockimport -printtoconsole
```

Start normally and check that both services are healthy. Keep `-reindex` out
of the regular service command so later restarts reuse the new indexes.

```sh
docker compose up -d --wait
docker compose ps
docker compose exec neuraid neurai-cli -datadir=/data getblockhash 0
```

**Volumes from before the 2026-11-05 testnet reset.** Use a fresh node data
volume. The previous testnet has a different genesis and cannot be reused by
reindexing. Back up the old volume first. If the DePIN pool identity must stay
the same, restore the dedicated wallet and rescan it on the new chain; verify
the resulting `depingetmsginfo.depinpoolpkey` against the existing client pin.
Do not copy `depinpool.dat` into the new volume, since it contains messages
from the previous chain. Rebuild the node image from the intended
`NODE_BRANCH`, then check `getblockhash 0` and `getnetworkinfo`
directly on the node before routing traffic. The testnet proxy expects genesis
`000000c710413a4265a996d30c86043aedef6a563900f1bc43fea61d5b2dc77d`;
it answers 503 if no configured node matches. The proxy exposes the read-only
`getnetworkinfo` method so C6 wallets can obtain the node's `relayfee` for sponsor
recovery; this method is not cached. C6 additionally requires the node to report
`getblockchaininfo.zk_portable_tree.active_for_next_block = true`. Reset testnet
activates C6 at block 10; deploy a node revision that includes this schedule.
Mining control and network-management RPC methods remain outside the public whitelist.

**Upgrading a mainnet node from the v1.0.5 image:** its data directory was
`/data/node`; v1.0.6 and later use `/data` and the volume keeps the old layout, so without a
move the new node would resync from scratch. Once, with the stack stopped:

```
docker compose down
docker run --rm -v neurai-wallet-rpc-mainnet_neurai_data_mainnet:/data alpine sh -c \
  'cd /data && for f in node/* node/.[!.]*; do [ -e "$f" ] && mv "$f" .; done; \
   rmdir node; rm -f neurai.conf .lock; chown -R 999:999 /data'
docker compose up -d
```

The old `neurai.conf` is dropped on purpose (it was a read-only bind mount, only an
empty mount point may be left behind) so the image generates the new one from `.env`.

### How do I configure this software?
Configure your setup in ./config.json

**Standard configuration:**
```json
{
    "concurrency": 4,
    "endpoint": "https://rpc-main.neurai.org/rpc",
    "environment": "Neurai",
    "expected_genesis": "00000044d33c0c0ba019be5c0249730424a69cb4c222153322f68c6104484806",
    "local_port": 19999,
    "nodes": [
      {
        "name": "Node number 1",
        "username": "dauser",
        "password": "dapassword",
        "neurai_url": "http://localhost:19001"
      }
    ]
}
```

**Configuration Options:**
- `concurrency` - Number of concurrent requests to handle
- `endpoint` - Public endpoint URL (displayed in UI)
- `environment` - Environment name (displayed in UI)
- `expected_genesis` - Required 64-character genesis block hash; only healthy nodes
  on this chain serve requests. Use the reset testnet hash shown above for testnet.
- `local_port` - Port for the proxy server
- `nodes` - Array of Neurai nodes for failover
  (`depin_enabled` / `depin_url` from 1.1.x are obsolete and ignored — DePIN goes through `neurai_url`)
- `depin_rate_limit` - `depin*` requests allowed per origin IP and minute (default 60, 0 disables)
- `depin_ban_minutes` - How long an IP that exceeded the limit is blocked (default 60)
- `reward_plan_rate_limit` - `getdistributionplan` / `getdistributionproof` requests allowed per origin IP and minute (default 20, 0 disables). A plan the node has not cached is computed under `cs_main` over every holder of the snapshot
- `reward_plan_ban_minutes` - How long an IP that exceeded the reward plan limit is blocked (default 10)
- `trust_proxy` - Express `trust proxy` setting; enable only behind a trusted reverse proxy that sets `X-Forwarded-For`

### How should my Neurai node be configured?

**For standard RPC:**
```
server=1 
listen=1

# Full transaction index
txindex=1

# Address index (needed for getaddress* calls)
addressindex=1

# Asset index (needed for getassetdata)
assetindex=1

# Timestamp index
timestampindex=1

# Maintains the full Spent index on your node. Default is 0.
spentindex=1

# Username and password - set secure username/password
rpcuser=secret
rpcpassword=secret

# What IP address is allowed to make calls to the RPC server.
rpcallowip=127.0.0.1

dbcache=4096
```

Some whitelisted reads need an index that the v1.0.x nodes do not have; without it
the node answers with an error:

```
# NIP-047 light clients: getsilentpaymenttweaks, getsilentpaymenttweaksrange, getsilentpaymentindexinfo
silentpaymentindex=1

# getchannelmessages (refused with prune)
channelmessageindex=1
```

The NIP-048 reads (`getdistributionplan`, `getdistributionproof`,
`getsnapshotannouncement`) use `assetindex=1`. With the Docker node image, set
`NEURAI_SILENTPAYMENTINDEX=1` and `NEURAI_CHANNELMESSAGEINDEX=1`; the testnet
compose file does. On an unpruned node both indexes are built at startup, so
turning them on needs a restart, not `-reindex`. The `v1.0.7` mainnet image
does not know these options.

For an RPC 6 testnet node, set `depinmsg=1` and `depinmsgtoken`, keep the
wallet enabled, and optionally tune `depinratelimit` (the compose file does this
through environment variables). A PQ pool (RPC 7) also needs `depinmode=pq`,
`pubkeyindex=1` and an unencrypted PQ BIP44 service wallet, created with
`addresstype=pq`. There is no DePIN port: the service is served on the RPC port
the proxy already talks to. The stable `v1.0.7` mainnet node does not accept these
options.

## Sir, how do I start this application?

```
npm start
```

## Help with Neurai RPC calls, arguments and stuff
Go to https://xna-main.neurai.org/ for in depth description of each RPC call


## List of Neurai RPC calls
This is a raw list, a lot of these calls are not whitelisted (`GET /whitelist` returns the ones that are).
For example we do NOT let developers call procedure `dumpprivkey`.
It is the `help` output of a Neurai 2.0 node (commit `c665ba3`) with an encrypted wallet, plus the public
DePIN messaging methods, which `help` does not print.

Neurai 0.9.0 Positronic removes `getprivacypoolinfo`, `getprivacypoolupdates`, `getprivacypoolchunks` and
`getprivacypoolchunk`: they stay whitelisted for the nodes that still serve them, and a Positronic node answers
`Method not found`. It adds `getseldonstate ( "profile" )`, whitelisted, and the private-account methods of the
node's own wallet (`getnewprivateaddress`, `privatesend`…), which are not.
```
== Addressindex ==
getaddressbalance
getaddressdeltas
getaddressmempool
getaddresstxids
getaddressutxos

== Assets ==
getassetdata "asset_name"
getcacheinfo 
getsnapshot "asset_name" block_height
issue "asset_name" qty "( to_address )" "( change_address )" ( units ) ( reissuable ) ( has_ipfs ) "( ipfs_hash )"
issueunique "root_name" [asset_tags] ( [ipfs_hashes] ) "( to_address )" "( change_address )"
listaddressesbyasset "asset_name" (onlytotal) (count) (start)
listassetbalancesbyaddress "address" (onlytotal) (count) (start)
listassets "( asset )" ( verbose ) ( count ) ( start )
listmyassets "( asset )" ( verbose ) ( count ) ( start ) (confs) 
purgesnapshot "asset_name" block_height
reissue "asset_name" qty "to_address" "change_address" ( reissuable ) ( new_units) "( new_ipfs )" 
transfer "asset_name" qty "to_address" "message" expire_time "change_address" "asset_change_address"
transferfromaddress "asset_name" "from_address" qty "to_address" "message" expire_time "xna_change_address" "asset_change_address"
transferfromaddresses "asset_name" ["from_addresses"] qty "to_address" "message" expire_time "xna_change_address" "asset_change_address"

== Blockchain ==
clearmempool
decodeblock "blockhex"
getbestblockhash
getblock "blockhash" ( verbosity ) 
getblockchaininfo
getblockcount

getblockhash height
getblockhashes timestamp
getblockheader "hash" ( verbose )
getchaintips
getchaintxstats ( nblocks blockhash )
getdifficulty
getibdstatus
getmempoolancestors txid (verbose)
getmempooldescendants txid (verbose)
getmempoolentry txid
getmempoolinfo
getprivacypoolinfo pool ( limit )
getprivacypoolupdates pool ( cursor limit )
getpubkey "address"
getrawmempool ( verbose )
getsilentpaymentindexinfo
getsilentpaymenttweaks "blockhash" ( "encoding" )
getsilentpaymenttweaksrange start_height count ( "anchor_hash" "encoding" )
getspentinfo
gettxout "txid" n ( include_mempool )
gettxoutproof ["txid",...] ( blockhash )
gettxoutsetinfo
preciousblock "blockhash"
pruneblockchain
savemempool
verifychain ( checklevel nblocks )
verifytxoutproof "proof"

== Control ==
getinfo
getmemoryinfo ("mode")
getrpcinfo
help ( "command" )
stop
uptime

== Depin asset ==
checkdepinvalidity "asset_name" "address"
closedepin "asset_name" ("change_address")
freezedepin "asset_name" "address" ("change_address")
listdepinholders "asset_name"
opendepin "asset_name" ("change_address")
sealdepin "asset_name" ("change_address")
selfrevokedepin "asset_name"
unfreezedepin "asset_name" "address" ("change_address")

== Depin messaging ==
depinchallenge request
depinclearmsg request
depindecrypt "address" "encrypted"
depingetancestorrecipients request
depingetmsg "token" ( "fromaddress" )
depingetmsginfo request
depinlistsections request
depinmcpstatus request
depinpoolpkey
depinpoolstats request
depinreceivemsg request
depinreceiveseq request
depinsendmsg "token" "message" "fromaddress"
depinsignrpc method request  # LOCAL WALLET ONLY
depinsubmitmsg request
listdepinaddresses "asset_name" (count) (start)

== Generating ==
generate nblocks ( maxtries )
generatetoaddress nblocks address (maxtries)
getgenerate
setgenerate generate ( genproclimit )

== Messages ==
clearmessages 
getchannelmessages "channel" ( {options} )
sendmessage "channel_name" "ipfs_hash" (expire_time)
subscribetochannel 
unsubscribefromchannel 
viewallmessagechannels 
viewallmessages 

== Mining ==
getblocktemplate ( TemplateRequest )
getkawpowhash "header_hash" "mix_hash" nonce, height, "target"
getmininginfo
getnetworkhashps ( nblocks height )
pprpcsb "header_hash" "mix_hash" "nonce"
prioritisetransaction <txid> <dummy value> <fee delta>
submitblock "hexdata"  ( "dummy" )

== Network ==
addnode "node" "add|remove|onetry"
clearbanned
disconnectnode "[address]" [nodeid]
getaddednodeinfo ( "node" )
getconnectioncount
getnettotals
getnetworkinfo
getpeerinfo
listbanned
ping
setban "subnet" "add|remove" (bantime) (absolute)
setnetworkactive true|false

== Rawtransactions ==
combinerawtransaction ["hexstring",...]
createrawtransaction [{"txid":"id","vout":n},...] {"address":(amount or object),"data":"hex",...}
decoderawtransaction "hexstring"
decodescript "hexstring"
fundrawtransaction "hexstring" ( options )
getrawtransaction "txid" ( verbose )
sendrawtransaction "hexstring" ( allowhighfees )
signrawtransaction "hexstring" ( [{"txid":"id","vout":n,"scriptPubKey":"hex","redeemScript":"hex"},...] ["privatekey1",...] sighashtype )
testmempoolaccept ["rawtxs"] ( allowhighfees )

== Restricted assets ==
addtagtoaddress tag_name to_address (change_address) (asset_data)
checkaddressrestriction address restricted_name
checkaddresstag address tag_name
checkglobalrestriction restricted_name
freezeaddress asset_name address (change_address) (asset_data)
freezerestrictedasset asset_name (change_address) (asset_data)
getverifierstring restricted_name
issuequalifierasset "asset_name" qty "( to_address )" "( change_address )" ( has_ipfs ) "( ipfs_hash )"
issuerestrictedasset "asset_name" qty "verifier" "to_address" "( change_address )" (units) ( reissuable ) ( has_ipfs ) "( ipfs_hash )"
isvalidverifierstring verifier_string
listaddressesfortag tag_name
listaddressrestrictions address
listglobalrestrictions
listtagsforaddress address
reissuerestrictedasset "asset_name" qty to_address ( change_verifier ) ( "new_verifier" ) "( change_address )" ( new_units ) ( reissuable ) "( new_ipfs )"
removetagfromaddress tag_name to_address (change_address) (asset_data)
transferqualifier "qualifier_name" qty "to_address" ("change_address") ("message") (expire_time) 
unfreezeaddress asset_name address (change_address) (asset_data)
unfreezerestrictedasset asset_name (change_address) (asset_data)

== Restricted ==
viewmyrestrictedaddresses 
viewmytaggedaddresses 

== Rewards ==
cancelsnapshotrequest "asset_name" block_height
createdistributionbatch "plan_hash" {plan} batch_index ( {options} )
distributereward "asset_name" snapshot_height "distribution_asset_name" gross_distribution_amount ( "exception_addresses" ) ( "change_address" )
getdistributestatus "asset_name" snapshot_height "distribution_asset_name" gross_distribution_amount ( "exception_addresses" )
getdistributionbatches {plan} ( {options} )
getdistributionplan "asset_name" snapshot_height "distribution_asset_name" gross_distribution_amount ( "exception_addresses" {options} )
getdistributionproof {plan} "address"
getsnapshotannouncement "asset_name" snapshot_height
getsnapshotrecipients "asset_name" snapshot_height
getsnapshotrequest "asset_name" block_height
listsnapshotrequests ["asset_name" [block_height]]
replaysnapshot "asset_name" snapshot_height ( "expected_snapshot_hash" )
requestsnapshot "asset_name" block_height
verifydistribution {plan} [batches] ( {options} )

== Util ==
createmultisig nrequired ["key",...]
estimatefee nblocks
estimatesmartfee conf_target ("estimate_mode")
signmessagewithprivkey "privkey" "message"
validateaddress "address"
verifymessage "address" "signature" "message"

== Wallet ==
abandontransaction "txid"
abortrescan
addmultisigaddress nrequired ["key",...] ( "account" )
addwitnessaddress "address"
backupwallet "destination"
decodesilentpaymentcode "code"
dumpextkeypq
dumpprivkey "address"
dumpwallet "filename"
exportsilentpaymentviewkey "acknowledge"
exportxpqpub count ( chain offset )
getaccount "address"
getaccountaddress "account"
getaddressesbyaccount "account"
getbalance ( "account" minconf include_watchonly )
getmasterkeyinfo
getmywords ( "account" )
getnewaddress ( "account" "address_type" )
getrawchangeaddress ( "address_type" )
getreceivedbyaccount "account" ( minconf )
getreceivedbyaddress "address" ( minconf )
getsilentpaymentcode
getsilentpaymentinfo
gettransaction "txid" ( include_watchonly )
getunconfirmedbalance
getwalletinfo
importaddress "address" ( "label" rescan p2sh )
importmulti "requests" ( "options" )
importprivkey "privkey" ( "label" ) ( rescan )
importprunedfunds
importpubkey "pubkey" ( "label" rescan )
importsilentpaymentviewkey "scan_private_key" "spend_pubkey" ( start_height )
importwallet "filename"
keypoolrefill ( newsize )
listaccounts ( minconf include_watchonly)
listaddressgroupings
listlockunspent
listpqaddresses
listreceivedbyaccount ( minconf include_empty include_watchonly)
listreceivedbyaddress ( minconf include_empty include_watchonly)
listsilentpayments ( include_spent )
listsinceblock ( "blockhash" target_confirmations include_watchonly include_removed )
listtransactions ( "account" count skip include_watchonly)
listunspent ( minconf maxconf  ["addresses",...] [include_unsafe] [query_options])
listwallets
lockunspent unlock ([{"txid":"txid","vout":n},...])
move "fromaccount" "toaccount" amount ( minconf "comment" )
removeprunedfunds "txid"
repairsilentpaymentidentity
rescanblockchain ("start_height") ("stop_height")
rescansilentpayments ( start_height )
sendfrom "fromaccount" "toaddress" amount ( minconf "comment" "comment_to" )
sendfromaddress "from_address" "to_address" amount ( "comment" "comment_to" subtractfeefromamount conf_target "estimate_mode")
sendmany "fromaccount" {"address":amount,...} ( minconf "comment" ["address",...] conf_target "estimate_mode")
sendsilentpayments [{"code":"str","amount":x},...] ( conf_target "estimate_mode" )
sendtoaddress "address" amount ( "comment" "comment_to" subtractfeefromamount conf_target "estimate_mode")
setaccount "address" "account"
settxfee amount
signmessage "address" "message"
walletlock
walletpassphrase "passphrase" timeout
walletpassphrasechange "oldpassphrase" "newpassphrase"
```

## Exact numeric transport (1.2.1)

The proxy now requires neurai-rpc >= 0.7.0. It preserves large integers and exact
fractional amounts from the node. Safe values remain JSON numbers; unsafe
values are returned as decimal strings, including nested XNA and asset fields
and cached results. Clients must keep these strings or use bigint for raw
integer units rather than converting them to Number.

Incoming JSON numeric parameters are parsed without rounding and forwarded as
numeric tokens. Quoted strings remain strings. For JavaScript clients, use
`stringifyRpcJson` with bigint or `rpcNumber("100000000.00000001")` when forming
requests. JSON.stringify of an already rounded number cannot recover its digits.
Cache keys preserve the distinction between numeric tokens and quoted strings.

Rebuild/restart the deployed proxy to activate this update. Updating a client
library alone cannot recover digits already rounded by an older proxy.

## DePIN RPC dependency

This checkout requires `@neuraiproject/neurai-rpc@0.12.1` from npm (protocols 6 and 7), pinned in the lockfile; install with `npm ci`.

### Seldon v1

The public proxy exposes the activation schedule via `getblockchaininfo` and
the aggregate pool totals via `getseldonstate`. Nodes advertising `updates_max_blocks`
also serve `getseldonupdates(startheight, endheight)` with public transactions
for local scanning. Resume at the returned `endheight + 1`. Use a separate authenticated
node for all wallet, proof and audit requests. A reader-only node still
has RPCs that accept private read keys. Keep those requests off public
proxies, caches and request logs.
