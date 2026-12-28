# F-018 — Worker admin route rate limiting

**Implementation branch:** `fix/f018-worker-rate-limits`  
**Pull request:** #278  
**Production activation:** Pending explicit approval.  
**Scope:** `POST /api/supabase/sync` and `POST /api/admin/test-gemini`.

## Why this approach

The `helmology.com` zone is on the Cloudflare Free Website plan. Its `http_ratelimit` entry-point ruleset already contains the leaked-credential rule, and the plan permits one zone rate-limiting rule. Adding a second zone rule is therefore not an available route without changing plan or configuration.

The Worker Rate Limiting binding supports per-route counters in Worker code and avoids changing the existing zone ruleset. Cloudflare documents that these counters are approximate and local to each Cloudflare location. Requests can exceed the configured threshold while counters update. This is a mitigation, not a strict global quota. A strict global limit would require a coordinated design such as a Durable Object.

## Proposed limits

| Endpoint | Binding | Namespace | Threshold |
|---|---|---:|---:|
| `POST /api/supabase/sync` | `ADMIN_SYNC_LIMITER` | `9277001` | 5 requests / 60 seconds / client IP |
| `POST /api/admin/test-gemini` | `ADMIN_GEMINI_LIMITER` | `9277002` | 3 requests / 60 seconds / client IP |

The namespace IDs were checked against the current Worker scripts in this Cloudflare account; no existing Rate Limiting bindings were found.

## Enforcement behaviour

- Enforcement occurs in the Worker dispatcher before request-body buffering and before the handler's Supabase admin-token verification.
- Only POST requests to the two listed paths consume a token.
- CORS OPTIONS preflight does not consume a token.
- The counter key is the Cloudflare-provided `CF-Connecting-IP`. If absent in a local/test invocation, all such calls share the `unknown` key.
- Exceeded limits return HTTP 429 with `Retry-After: 60` and code `RATE_LIMITED`.
- A missing or failing binding returns HTTP 503 with code `RATE_LIMITER_UNAVAILABLE`; protected routes fail closed.
- The existing `verifyAdminRequest` guard remains mandatory after a successful rate-limit check.

## Verification

Automated tests cover:
- Sync and Gemini route thresholds using separate bindings.
- Per-client-IP keys.
- HTTP 429 and retry header.
- Missing binding and binding exception fail-closed behaviour.
- OPTIONS preflight exemption.
- Admin authorization remains in force when a request is within the rate limit.
- Wrangler binding declarations and values.

The full CI run on the final branch head is the acceptance evidence. No production security configuration has been activated by this PR.

## Rollout gate

Before production activation:
1. Review the proposed thresholds against normal administrator usage.
2. Approve the production security change explicitly.
3. Merge through the approved integration path and deploy the Worker.
4. Verify the deployed Worker has both bindings.
5. Test each endpoint with an authorized admin account and confirm a controlled 429 after the threshold.
6. Verify normal warning sync and Gemini diagnostics remain functional.
7. Record deployment evidence and update F-018.

## Rollback

If the limits block legitimate activity or the binding is unavailable, revert the Worker code and the two `ratelimits` declarations together, then redeploy the previously approved Worker version. Do not remove or modify the existing zone leaked-credential rule as part of this rollback.

## Limitations

Because Worker Rate Limiting counters are approximate and per-location, this implementation cannot guarantee a strict global cap on Gemini calls or sync requests. If the security requirement is a hard account-wide quota, keep F-018 partially open and design a Durable Object-backed limiter before claiming that stronger guarantee.
