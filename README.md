# Oppu

The sign-off layer for AI-driven development. An agent asks to merge one exact commit over MCP,
Oppu sets the risk tier from repository policy, a human signs in Jira, and a Bitbucket merge
check lets only that signed commit through, once.

**Demo video:** https://www.youtube.com/watch?v=uclQoGelmr4

![How a change gets to main](docs/images/diagram-flow.png)

![Architecture: two Forge apps](docs/images/diagram-architecture.png)

How it works, in detail: [docs/how-it-works.md](docs/how-it-works.md).

## Try it

1. **Install the Jira app** on your Jira Cloud site: [install oppu](https://developer.atlassian.com/console/install/e985c068-df03-4700-b5c8-6703af93ea0f?signature=AYABeDgTciRWpFktcRETsEWvNRAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJQO5921UMbFih8R36wPKbAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDGKZY1Ud5ruy2QAXkQIBEIA7kCqci9GgUUosiHyHljyunBecaK4mzFfYaizAAupFhK1fQ4W6gD7Dznt1ySwTEh%2FyvkFBOtGlCRKyvcAAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHjZhyMj%2BGyw%2Fo6H0e7Pcb2AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM%2BjtxG1byz%2FCN6K3TAgEQgDvKTsSt230zBIMDozjJXGl2bK2nDHma0cNLcL%2Bbko3Ypb1p8rVxpCEY14EoOFwLqnLsgsAv8Up6ptUW8gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAYeNBpkkHiEncIHq3LTjtKsAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzw1GL5w1bAPvYSsQ8CARCAO3x0LsA4TDNeFGs%2B62Oc2Gidx9ARXEm40t5f4lem%2FDiDwKWByCrTZZZlWGil2abaoNDgpwCxadl3y%2B9cAgAAAAAMAAAQAAAAAAAAAAAAAAAAAMnWKL2gYquqoIX7CFCPnmP%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKV4VYvc31N%2Bz89QoQiJpSK3%2BsX4WmQj0xCM%2Bm2OTzC2C06PEDGFdHWFf7xq8IBskhFkezdQn82Ulk1nvkD3X3ltp8%3D&product=jira).
2. **Turn on external MCP:** in admin.atlassian.com, pick your organization, then Apps → Sites →
   *your site* → **Connected apps** → **oppu** → **View app details**. Under **Tools**, click
   **Enable tools** → **Enable**.
3. **Connect an MCP client.** For example, in Claude Code:
   `claude mcp add --transport http oppu https://mcp.atlassian.com/forge/e985c068-df03-4700-b5c8-6703af93ea0f`, then `/mcp` →
   authenticate.
4. **Set up the demo (as a Jira site admin):** in Jira, go to Apps → **Oppu sign-off**. If asked, click **Allow access** and approve. Under
   **Demo setup (Jira admins)**, keep agent `claude-code`, enter your Bitbucket repository as
   `workspace/repo`, pick merge tier 1, and click **Set up demo**. This registers the agent's
   passport to you and sets that repository to dev, not sensitive. The merge tier you pick applies
   to every repository on the site, not only this one.
5. **Bitbucket:** [install oppu-bitbucket](https://developer.atlassian.com/console/install/149ff2e6-b8e0-4680-9451-f423f3b50f48?signature=AYABeFRHBrhgYaxFgvhgEyi3rG8AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB%2FKxIOCK3CcOJzCZhbUglWQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLPVgh6zOHsCDQrFAwIBEIA7k%2F4C8T0FcdxKfhldILzJoDN0CrBhLZAXPkMy3ESjT7fNNgB4hVkPfmajdKjrLSCOrUotj9RYZ1vrAwkAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEMD0CGaG83rDpY22%2FMIe8rAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMOI%2BIJlTPob4mglSXAgEQgDvvVRpcf6%2FaZRp5cnEEiGVBCGuQMGRSZhusppNX%2BWCgH4NTCxe828tqm%2FtVgEEOkd710STSJyg0tzGfjAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAWCi8bI3KzlciQytMeBSx%2FYAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxCQNE1SCb1mo3w2AACARCAO9b0kpe7U7v3i4eZsVbS2DTFkTbk%2FztuEGDlsrYFnzzhgzI7WSwFylVk%2BKxFEoK5Uig%2FswJ6vq8A7NqAAgAAAAAMAAAQAAAAAAAAAAAAAAAAAJif%2FRJV81QRCKfKV0Ylh4X%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKryOfbE7%2BYaoujrNphSZaLtMOqJ8%2Fl%2BbBdnBdrLqFMilxx7aVdt1u7hj4J3tab5Tklx39p8ZLEAiNKR1CE4L5PhiU%3D&product=bitbucket), enable custom merge checks for the workspace, and add
   **Oppu signature** to your repository for all branches.
   Then connect it to your Jira: in Jira, Apps → **Oppu sign-off** → Demo setup → copy **Gate
   address for Bitbucket**. In Bitbucket, workspace settings → Forge apps → **Oppu** → paste it
   under **Gate address** → **Save**. Until then the check fails closed: "gate address not set".
6. **Use it:**
   - Open a PR. The check fails: unsigned. (On the PR, open the **checks** panel on the right; the
     top banner can say "ready to merge" before an on-merge check has run.)
   - Have your agent call `oppu-request-signoff` with the PR's full head commit, the repository
     and the PR number.
   - In Jira, go to Apps → **Oppu sign-off** → Sign.
   - Re-run the check: it passes. Merge.
   - Reuse the commit on another PR, or push a new commit: the check fails.

On Bitbucket Free, custom merge checks can only be recommended, not enforced; blocking needs
Bitbucket Premium.

## Develop

```bash
npm install
npm test
npm run typecheck
forge lint
```

License: MIT.
