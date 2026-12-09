/**
 * CapeSwap away mode (fix #34 of the "50 fixes" job): "Away until [date]" in profile settings.
 * Turning it on closes the seller's open listings now; they open again on that date, or as soon
 * as the seller turns it off. The profile shows "Away until Jan 5".
 *
 * The server part (opening listings again on the date) runs only with
 * CAPESWAP_AWAY_MODE_ENABLED=true and the Integration API keys. While it's off, the away
 * settings don't show. See server/api-util/capeswapAway.
 *
 * (The file ends with "module.exports" so the server reads the same numbers.)
 */
const configCapeSwapAway = {
  // The furthest date a seller can pick, in days from today
  maxDays: 90,
  // How often the server looks for sellers whose date has come, in minutes
  checkEveryMinutes: 15,
};

module.exports = configCapeSwapAway;
