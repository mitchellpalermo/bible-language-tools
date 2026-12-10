/**
 * The Stripe links behind /support. Each is a Stripe Payment Link
 * (https://buy.stripe.com/...) or the customer portal's login link
 * (https://billing.stripe.com/p/login/...), pasted in from the Stripe dashboard.
 *
 * Plain links, never an embed: the page loads nothing from Stripe, so the CSP in
 * public/_headers stays as it is. A link left null is not drawn.
 */
export interface SupportLinks {
  /** One-time gift: a Payment Link where the donor chooses the amount. */
  oneTime: string | null;
  /** Monthly gifts: one Payment Link per fixed amount, in the order shown. */
  monthly: { label: string; url: string }[];
  /** Where a monthly donor manages or cancels: the customer portal's login link. */
  manage: string | null;
}

export const supportLinks: SupportLinks = {
  oneTime: null,
  monthly: [],
  manage: null,
};

const PAYMENT_LINK = /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9_-]+$/;
const PORTAL_LINK = /^https:\/\/billing\.stripe\.com\/p\/login\/[A-Za-z0-9_-]+$/;

/** Every problem with a set of links, as sentences; empty when they are fine. */
export function supportLinkProblems(links: SupportLinks): string[] {
  const problems: string[] = [];
  if (links.oneTime !== null && !PAYMENT_LINK.test(links.oneTime)) {
    problems.push(`oneTime is not a Stripe Payment Link: ${links.oneTime}`);
  }
  for (const tier of links.monthly) {
    if (tier.label.trim() === '') problems.push(`a monthly link has no label: ${tier.url}`);
    if (!PAYMENT_LINK.test(tier.url))
      problems.push(`monthly "${tier.label}" is not a Stripe Payment Link: ${tier.url}`);
  }
  if (links.monthly.length > 0 && links.manage === null) {
    problems.push('monthly gifts need a manage link, so a donor can cancel without writing in');
  }
  if (links.manage !== null && !PORTAL_LINK.test(links.manage)) {
    problems.push(`manage is not a Stripe customer portal login link: ${links.manage}`);
  }
  return problems;
}
