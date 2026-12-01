import { PLANS, DEFAULT_PLAN } from '../../src/services/planConfig.js';

/**
 * A plan's monthly AI message allowance, from the one table the pricing page
 * and the app read (src/services/planConfig.js: limits.aiMessages).
 *
 * api/nvidia.js, api/brain.js and api/library.js each kept their own copy
 * ({ free: 10, pro: 50, max: Infinity }), on the grounds that src/ pulls in
 * import.meta.env; planConfig.js imports nothing, and the agent already reads
 * it on the server (agent/context.js). An unknown plan gets the default plan's.
 */
export function aiLimitFor(plan) {
  return PLANS[plan]?.limits?.aiMessages ?? PLANS[DEFAULT_PLAN].limits.aiMessages;
}
