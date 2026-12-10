import { describe, expect, it } from 'vitest';
import { type SupportLinks, supportLinkProblems, supportLinks } from './support';

const pay = 'https://buy.stripe.com/test_abc123';
const portal = 'https://billing.stripe.com/p/login/test_xyz789';

describe('supportLinks', () => {
  it('are all Stripe links, and monthly gifts can be cancelled', () => {
    expect(supportLinkProblems(supportLinks)).toEqual([]);
  });
});

describe('supportLinkProblems', () => {
  it('accepts no links at all', () => {
    expect(supportLinkProblems({ oneTime: null, monthly: [], manage: null })).toEqual([]);
  });

  it('accepts a full set', () => {
    const links: SupportLinks = {
      oneTime: pay,
      monthly: [{ label: '$5 a month', url: pay }],
      manage: portal,
    };
    expect(supportLinkProblems(links)).toEqual([]);
  });

  it('refuses a link that is not Stripe', () => {
    expect(
      supportLinkProblems({ oneTime: 'https://example.com/pay', monthly: [], manage: null }),
    ).toHaveLength(1);
    expect(
      supportLinkProblems({ oneTime: 'http://buy.stripe.com/abc', monthly: [], manage: null }),
    ).toHaveLength(1);
  });

  it('refuses a monthly link with no label', () => {
    expect(
      supportLinkProblems({ oneTime: null, monthly: [{ label: ' ', url: pay }], manage: portal }),
    ).toHaveLength(1);
  });

  it('wants a manage link once there is a monthly gift', () => {
    const problems = supportLinkProblems({
      oneTime: null,
      monthly: [{ label: '$5', url: pay }],
      manage: null,
    });
    expect(problems).toEqual([expect.stringContaining('cancel')]);
  });

  it('refuses a manage link that is not the customer portal', () => {
    expect(supportLinkProblems({ oneTime: null, monthly: [], manage: pay })).toHaveLength(1);
  });
});
