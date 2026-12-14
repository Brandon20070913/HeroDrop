// CapeSwap launch basics (before opening day, January 20, 2027): one on/off switch for each
// build. The website and the server both read this file.
//
// To turn a build on or off:
// - here: change its "enabled" to true or false, save, and deploy; or
// - without a code change: on the server (Render > Environment, or the .env file on your own
//   computer) add LAUNCH_<ID>_ENABLED=true or =false, where <ID> is the build's id in capitals
//   with underscores. For example LAUNCH_US_ONLY_ENABLED=true turns on Build 1. Then restart
//   the server (Render does this by itself after "Save changes"). The server's setting wins
//   over this file.
//
// Off means that part of the site works exactly as it did before the build.
//
// Every build starts switched off. Turn one on only when Brandon says so.
//
// (The file ends with "module.exports" on purpose: that is the form the server can read.
// Keep it a plain list of settings.)
const configLaunchBasics = {
  builds: [
    // Build 1: "Ships to: United States only" (or the seller's choice) on listing cards and
    // above the Buy button. Needs "Ships to my country" (configFeatures22.js, shipsTo) on too.
    { number: 1, id: 'usOnly', name: 'US only by default', enabled: false },
  ],
};

module.exports = configLaunchBasics;
