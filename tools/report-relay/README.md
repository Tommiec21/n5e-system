# N5e report relay

A Cloudflare Worker that files in-game reports as GitHub issues (docs/BUG1_SPEC.md).

## Set up or update
1. Cloudflare dashboard → Workers & Pages → `n5e-reports` → Edit code. Paste `worker.js`, Deploy.
2. Settings → Variables and Secrets → Secret `GITHUB_TOKEN`: a fine-grained GitHub token with access to
   n5e-system only and **Issues: Read and write**.
3. Opening the Worker's address in a browser shows `{"ok":true,"service":"n5e-report-relay"}`.

## Renewing the token
Fine-grained tokens expire. Before the expiry date: GitHub → Settings → Developer settings →
Fine-grained tokens → regenerate, then replace the `GITHUB_TOKEN` secret in Cloudflare. While it is
expired, the Report window says "GitHub refused the report (401)" and offers Copy report.

## Optional
- Variable `REPO` to file reports elsewhere (default Tommiec21/n5e-system).
- A KV namespace bound as `RATE` for a per-address limit shared across Cloudflare's servers.
