# Oppu

The sign-off layer for AI-driven development. An agent asks to merge one exact commit over MCP,
Oppu sets the risk tier from repository policy, a human signs in Jira, and a Bitbucket merge
check lets only that signed commit through, once.

How it works, in detail: [docs/how-it-works.md](docs/how-it-works.md).

## Try it

1. **Install the Jira app** on your Jira Cloud site.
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
5. **Bitbucket:** install `oppu-bitbucket`, enable custom merge checks for the workspace, and add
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
