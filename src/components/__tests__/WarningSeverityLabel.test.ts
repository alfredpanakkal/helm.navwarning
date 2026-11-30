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

  it('labels missing or unsupported severity without inferring a hazard level', () => {
    expect(warningSeverityLabel(null)).toBe('Severity not recorded');
    expect(warningSeverityLabel(undefined)).toBe('Severity not recorded');
    expect(warningSeverityLabel('unknown' as never)).toBe('Severity unavailable');
  });
});
