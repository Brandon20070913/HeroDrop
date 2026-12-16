import { fetchCurrentUser } from '../../ducks/user.duck';

/**
 * CapeSwap labels, Build 2: the Ship from page reads the seller's saved address from their
 * account (private data), so it loads the account fresh.
 */
export const loadData = () => fetchCurrentUser();
