import { describe, expect, it } from 'vitest';
import { warningSeverityLabel } from '../WarningItemV2';

describe('warningSeverityLabel', () => {
  it.each([
    ['critical', 'Critical severity'],
    ['high', 'High severity'],
    ['moderate', 'Moderate severity'],
  ] as const)('renders %s as explicit hazard severity text', (severity, expected) => {
    expect(warningSeverityLabel(severity)).toBe(expected);
  });

  it('does not infer a severity when the API has no recognized value', () => {
    expect(warningSeverityLabel(null)).toBeNull();
    expect(warningSeverityLabel(undefined)).toBeNull();
    expect(warningSeverityLabel('unknown' as never)).toBeNull();
  });
});
