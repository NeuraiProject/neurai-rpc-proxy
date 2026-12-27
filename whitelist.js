const whitelist = [
  //== Addressindex ==
  'getaddressbalance',
  'getaddressdeltas',
  'getaddressmempool',
  'getaddresstxids',
  'getaddressutxos',

  //== Assets ==
  'getassetdata',
  // "getcacheinfo",
  //"getsnapshot",
  //"issue",
  //"issueunique",
  'listaddressesbyasset',
  'listassetbalancesbyaddress',
  'listassets',
  //"listmyassets",
  //"purgesnapshot",
  //"reissue",
  //"transfer",
  //"transferfromaddress",
  //"transferfromaddresses",

  //== Blockchain ==
  //"clearmempool",
  'decodeblock',
  'getbestblockhash',
  'getblock',
  'getblockchaininfo',
  'getblockcount',
  //"getblockdeltas",
  'getblockhash',
  // "getblockhashes", //This can kill the service if you ask for all block hashes years back
  'getblockheader',
  'getchaintips',
  'getchaintxstats',
  'getdifficulty',
  //"getibdstatus", // node diagnostics (header-sync timing per peer), like the Network section
  'getmempoolancestors',
  'getmempooldescendants',
  'getmempoolentry',
  'getmempoolinfo',
  'getrawmempool',
  // NIP-047 light-client index (the node needs -silentpaymentindex). Ranges
  // are bounded by the node: 1000 blocks and 4 MiB.
  'getsilentpaymentindexinfo',
  'getsilentpaymenttweaks',
  'getsilentpaymenttweaksrange',
  'getspentinfo',
  // Seldon v1 private pool: fixed-size totals at the tip (Neurai 0.9.0
  // Positronic). The node answers -8 while its network has no Seldon profile.
  'getseldonstate',
  'getseldonupdates',
  // Privacy-pool state threads (the node needs -spentindex -txindex). Pages are
  // bounded by the node: 1000 transitions and 1 MiB of raw transactions.
  // Neurai 0.9.0 Positronic removes these four getprivacypool* methods. They
  // stay for the nodes that still serve them; a Positronic one answers
  // "Method not found" and the scanner of neurai-privacy uses getspentinfo.
  'getprivacypoolinfo',
  'getprivacypoolupdates',
  // The sealed chunks of a pool's history (the node needs -privacypoolindex):
  // their list with each part's SHA-256, and one part per call, at most 1 MiB.
  'getprivacypoolchunks',
  'getprivacypoolchunk',
  'gettxout',
  'gettxoutproof',
  // "gettxoutsetinfo", this method is not "dangerous" but it takes TOO long time
  //"preciousblock",
  //"pruneblockchain",
  //"savemempool",
  //"verifychain",
  //"verifytxoutproof",

  //== Control ==
  //"getinfo",
  //"getmemoryinfo",
  //"getrpcinfo",
  'help',
  //"stop",
  //"uptime",

  //== Generating ==
  //"generate",
  //"generatetoaddress",
  //"getgenerate",
  //"setgenerate",

  //== Messages ==
  //"clearmessages",
  // Chain-wide channel message index (the node needs -channelmessageindex).
  // Pages are bounded by the node: at most 10000 messages, a block never split.
  'getchannelmessages',
  //"sendmessage",
  //"subscribetochannel",
  //"unsubscribefromchannel",
  //"viewallmessagechannels",
  //"viewallmessages",

  //== Mining ==
  // "getblocktemplate",
  //"getkawpowhash",
  //"getmininginfo",
  'getnetworkhashps',
  //"pprpcsb",
  //"prioritisetransaction",
  //"submitblock",

  //== Network ==
  //"addnode",
  //"clearbanned",
  //"disconnectnode",
  //"getaddednodeinfo",
  //"getconnectioncount",
  //"getnettotals",
  'getnetworkinfo', // Read-only relayfee used by C6 sponsor recovery.
  //"getpeerinfo",
  //"listbanned",
  //"ping",
  //"setban",
  //"setnetworkactive",

  //== Rawtransactions ==
  'combinerawtransaction',
  'createrawtransaction',
  'decoderawtransaction',
  'decodescript',
  //"fundrawtransaction",
  'getrawtransaction',
  'sendrawtransaction',
  'signrawtransaction',
  'testmempoolaccept',

  //== Restricted assets ==
  // "addtagtoaddress",
  'checkaddressrestriction',
  'checkaddresstag',
  'checkglobalrestriction',
  //"freezeaddress",
  //"freezerestrictedasset",
  'getverifierstring',
  //"issuequalifierasset",
  //"issuerestrictedasset",
  'isvalidverifierstring',
  'listaddressesfortag',
  'listaddressrestrictions',
  'listglobalrestrictions',
  'listtagsforaddress',
  //"reissuerestrictedasset",
  //"removetagfromaddress",
  //"transferqualifier",
  //"unfreezeaddress",
  //"unfreezerestrictedasset",

  //== Restricted ==
  /*
    "viewmyrestrictedaddresses",
    "viewmytaggedaddresses",
    */

  //== Rewards ==
  // NIP-048 reads a holder needs (the node needs -assetindex). The two plan
  // reads compute the plan under cs_main when the node has not cached it, so
  // index.js limits them per origin IP (reward_plan_rate_limit).
  'getdistributionplan',
  'getdistributionproof',
  'getsnapshotannouncement',
  /*
    "cancelsnapshotrequest",
    "createdistributionbatch", // wallet: builds and signs a payment batch
    "distributereward",
    "getdistributionbatches", // payer side; the answer grows with the holders
    "getdistributestatus",
    "getsnapshotrecipients", // every holder with its public key, unpaged (-pubkeyindex)
    "getsnapshotrequest",
    "listsnapshotrequests",
    "replaysnapshot", // reads every block since asset activation under cs_main
    "requestsnapshot",
    "verifydistribution", // payer side; takes arbitrary records and locks the mempool

    */

  //== Util ==
  //"createmultisig",
  'estimatefee',
  'estimatesmartfee',
  'signmessagewithprivkey',
  'validateaddress',
  'verifymessage',

  //== Depin asset ==
  // Methods below are chain queries: they work with disablewallet=1.
  // Anything that needs keys in the node's wallet stays out — see the block at
  // the end of this section.
  'getpubkey',
  'checkdepinvalidity',
  //"closedepin",  // transfer state (open/close/seal): owner-only wallet writes
  //"freezedepin",
  'depingetancestorrecipients',
  'listdepinholders',
  'listdepinaddresses',
  //"opendepin",
  //"sealdepin",
  //"selfrevokedepin",
  //"unfreezedepin",

  //== Depin messaging (protocol 2) ==
  // Reads and purges are authenticated by a challenge the holder signs with
  // its own key (depinchallenge, whose request is itself signed over a
  // timestamp, single-use); replies are encrypted for the holder and signed
  // with the node's pool key. Nothing here needs node credentials beyond the
  // proxy's, and nothing here is cacheable.
  'depinchallenge',
  'depinclearmsg', // owner-level, challenge-authenticated
  'depinreceivemsg',
  'depinreceiveseq',
  'depinlistsections',
  'depingetmsginfo', // publishes the pool key (clients pin it on first use)
  'depinmcpstatus',
  'depinpoolstats',
  'depinsubmitmsg', // Write, but non-custodial: the client encrypts, signs and wraps for the pool key
  // PQ mode (RPC 7): the registered ML-KEM-768 reception keys of up to 50
  // addresses, read from the chain and signed by the pool. Public.
  'depingetkemkeys',
  // depingetpoolcontent no longer exists in the node (pool-wide metadata with
  // no identity to bind a challenge to).

  //== Depin — the node's OWN wallet; never exposed even though the node has one ==
  // A protocol-2 service node runs a dedicated legacy wallet for its pool key,
  // so these methods exist upstream. They use the node's keys, not the
  // holder's: keep them out. The pool public key is published by
  // depingetmsginfo, so depinpoolpkey is not needed here either.
  //"depingetmsg",        // decrypts with the node's wallet keys
  //"depinsendmsg",       // fromaddress must be a wallet address (signs+encrypts)
  //"depinsignrequest",   // signs a challenge request with the node's wallet keys
  //"depinsignchallenge", // signs a challenge with the node's wallet keys
  //"depindecrypt",       // opens an encrypted reply with the node's wallet keys
  //"depinpoolpkey",      // operator bootstrap: derives the pool key from the service wallet
  //"depinkeminfo",       // derives a reception key from the node's wallet seed
  //"depinpublishkemkey", // spends from the node's wallet to publish a reception key
  //"listpqaddresses",    // lists PQ addresses *in the wallet*

  //== Wallet ==
  /*
    "abandontransaction",
    "abortrescan",
    "addmultisigaddress",
    "addwitnessaddress",
    "backupwallet",
    "dumpextkeypq",
    "dumpprivkey",
    "dumpwallet",
    "encryptwallet",
    "exportxpqpub",
    "getaccount",
    "getaccountaddress",
    "getaddressesbyaccount",
    "getbalance",
    "getmasterkeyinfo",
    "getmywords",
    "getnewaddress",
    "getnewprivateaddress", // Seldon v1: this and the other private* methods use the node's private accounts
    "getprivatebalance",
    "getprivatepayment",
    "getrawchangeaddress",
    "getreceivedbyaccount",
    "getreceivedbyaddress",
    "gettransaction",
    "getunconfirmedbalance",
    "getwalletinfo",
    "importaddress",
    "importmulti",
    "importprivkey",
    "importprunedfunds",
    "importpubkey",
    "importwallet",
    "keypoolrefill",
    "listaccounts",
    "listaddressgroupings",
    "listlockunspent",
    "listpqaddresses",
    "listprivatetransactions",
    "listreceivedbyaccount",
    "listreceivedbyaddress",
    "listsinceblock",
    "listtransactions",
    "listunspent",
    "listwallets",
    "lockunspent",
    "move",
    "privatedeposit",
    "privatesend",
    "privatewithdraw",
    "removeprunedfunds",
    "rescanblockchain",
    "rescanprivatewallet",
    "restoreprivateaccounts",
    "retryprivatepayment",
    "sendfrom",
    "sendfromaddress",
    "sendmany",
    "sendtoaddress",
    "setaccount",
    "settxfee",
    "signmessage",
    "walletlock",
    "walletpassphrase",
    "walletpassphrasechange",
     */
];

function isWhitelisted(method) {
  const inc = whitelist.includes(method);
  return inc;
}
module.exports = {
  whitelist,
  isWhitelisted,
};
