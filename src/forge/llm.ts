// The app uses the core's Forge adapter (one adapter, so the two cannot drift), behind the site's daily AI budget.
import { forgeLlm as coreForgeLlm } from '../core/llm/forge';
import { withBudget } from './budget';

export const forgeLlm = withBudget(coreForgeLlm);
