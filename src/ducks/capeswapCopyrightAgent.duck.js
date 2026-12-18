/**
 * CapeSwap: the copyright agent's details for the rights-owner help page.
 *
 * The server puts them here before it draws a page (server/dataLoader.js), from the
 * CAPESWAP_COPYRIGHT_AGENT_* settings (src/util/capeswapCopyrightAgentCore.js). Without them
 * (tests, the style guide) there is no agent and the page hides the block.
 */
export const SET_AGENT = 'app/capeswapCopyrightAgent/SET_AGENT';

// Kept outside the store too: signing out empties the store, but the settings stay the same.
let lastAgent = null;

const initialState = () => ({ agent: lastAgent });

export default function reducer(state = initialState(), action = {}) {
  const { type, payload } = action;
  switch (type) {
    case SET_AGENT:
      lastAgent = payload && typeof payload === 'object' ? payload : null;
      return { ...state, agent: lastAgent };
    default:
      return state;
  }
}

export const setCopyrightAgent = agent => ({ type: SET_AGENT, payload: agent });
