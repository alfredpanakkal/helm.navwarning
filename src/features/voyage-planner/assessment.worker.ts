import { assessRouteWarnings } from './assessment';
import type { WarningAssessmentWarningInput } from './assessment';
import type { VoyageRoute } from './types';

interface AssessmentRequest {
  requestId: number;
  route: VoyageRoute;
  warnings: WarningAssessmentWarningInput[];
}

const workerScope = self as unknown as DedicatedWorkerGlobalScope;
workerScope.addEventListener('message', (event: MessageEvent<AssessmentRequest>) => {
  const { requestId, route, warnings } = event.data;
  try {
    const result = assessRouteWarnings(route, warnings);
    workerScope.postMessage({ requestId, result });
  } catch (error) {
    workerScope.postMessage({
      requestId,
      error: error instanceof Error ? error.message : 'Route assessment failed.',
    });
  }
});
