# How Oppu works

*Oppu* (ഒപ്പ്) is Malayalam for "signature". Oppu is the sign-off layer between AI coding agents and your main branch.

This document explains what Oppu does, why it exists, how a change flows through it, and how it is built.

---

## 1. Why: the problem

Software teams are turning into a few people directing many AI agents. Agents write code, run tests and open pull requests. The control most teams keep is a human clicking "approve" on each step.

That breaks at scale:

- **Too many approvals become no approvals.** When every step asks for a yes, people stop reading and click yes. An approval then proves nothing.
- **Approvals are loose.** A "yes" in a chat or a ticket isn't tied to the exact code that ships. More commits can land after it.
- **Agents can approve for themselves.** Many tools act with the human's identity, so an agent can click "approve" as the person directing it.
- **Nothing enforces it at the merge.** If the approval lives in one tool and the merge happens in another, an agent that skips the approval step still gets its code in.

## 2. What: Oppu's answer

**Ask a human only when it matters, make that signature mean something, and enforce it where the code lands.**

| Principle | What Oppu does |
|---|---|
| Fewer signatures | A **risk tier** decides who must sign. Low-risk steps are signed by rule, so no human is interrupted. |
| Strong signatures | A signature covers **one exact commit, in one repository, on one pull request**. It works **once** and **expires** after 24 hours. |
| Humans sign, agents don't | Agents can **request** a sign-off over MCP. Signing happens only on a **Jira page**, by a person. |
| Enforced at the merge | A **Bitbucket merge check** asks Oppu about the pull request's exact head commit. Without a valid signature, the check fails. |
| Every agent has an owner | An agent needs a **passport** with a human owner before it can request anything. |

### Risk tiers

| Tier | Who signs | Typical use |
|---|---|---|
| **0** | A rule, automatically | Low-risk steps |
| **1** | The accountable person (the agent's owner) | Normal merges |
| **2** | **Two different people**, and the second **can't be the person directing the agent** | High-risk changes, such as production or sensitive data |

The tier comes from the **step** (for example a merge) and the **repository's policy**:

- whether the repository is production;
- whether it handles sensitive data.

The agent can't lower it. If an agent tries to state these inputs itself, the request is refused.

## 3. How: the flow, step by step

```
 Agent (Claude Code, Cursor, …)        Oppu (Jira, Forge)                  Human            Bitbucket
 ─────────────────────────────        ──────────────────                  ─────            ─────────
 1. opens PR #N (head commit C)  ───────────────────────────────────────────────────────▶  check runs: FAIL
 2. request-signoff(C, repo, N)  ──▶  checks passport + policy
                                      decides tier, stores request
                                ◀──  "pending, tier 1, <owner> must sign"
                                                                   3. opens "Oppu sign-off"
                                                                      in Jira, clicks Sign
                                      checks the signer's rules,
                                      issues a single-use token for (C, repo, N)
                                                                                          4. check re-runs:
                                      gate: is (C, repo, N) signed?  ◀────────────────────     asks Oppu
                                      ─────────────────────────────────────────────────▶  PASS
                                                                                          5. merge: the merge-
                                      gate: uses the token up  ◀──────────────────────────     time check asks Oppu
                                      (atomic: only one merge wins) ───────────────────────▶ PASS, merged
 6. reuses C on another PR, or pushes one more commit  ─────────────────────────────────▶  FAIL
```

1. **The agent opens a pull request.** Oppu's merge check runs straight away and fails: nothing is signed.
2. **The agent requests a sign-off.** It calls the MCP tool `oppu-request-signoff` with the exact commit, repository, PR number and its agent name. Oppu then:
   - checks the agent's passport;
   - reads the repository's policy;
   - works out the tier;
   - stores the request;
   - replies with who must sign.

   At tier 0, the reply is already "signed".
3. **A human signs in Jira.** The *Oppu sign-off* page lists only requests the viewer is allowed to sign. Clicking **Sign** runs these rules on the server:
   - the signer's identity comes from Jira, never from the page;
   - the signer must be allowed at this tier;
   - at tier 2, two distinct people must sign, and the second can't be the director.

   When the last signature needed lands, Oppu issues a **single-use token** bound to (commit, repository, PR).
4. **The merge check passes.** On the next check run, Bitbucket asks Oppu's gate about the PR's current head commit. If it matches a valid token, the check passes.
5. **The merge uses the signature up.** When someone clicks Merge, Bitbucket runs the check once more as an *on-merge* check. Oppu marks the token used in an **atomic storage transaction**, so if two merges race, only one passes.
6. **It can't be reused.** Each of these fails:
   - the same commit on another PR;
   - a new commit pushed after signing;
   - a second merge.

**Skipping Oppu doesn't work.** An agent that never calls Oppu still meets the merge check, and the check fails.

## 4. How it's built

Oppu is **two Forge apps**, because one Forge app can't hold both Bitbucket workspace permissions and a Jira site install.

| App | Forge modules | Job |
|---|---|---|
| **`oppu`** (Jira) | `rovo:mcp` + `action` (MCP tools), `jira:globalPage` (UI Kit + resolver), `webtrigger` (the gate), Forge storage (KVS + custom entities) | Requests, tiers, signing, passports, policy, and the gate's answers |
| **`oppu-bitbucket`** | `bitbucket:mergeCheck` (`on-code-pushed`, `on-merge`), `bitbucket:workspaceSettingsMenuPage` (UI Kit), Forge storage | Reads the PR's head commit from the Bitbucket API and asks the Jira-side gate. **Fails closed:** any error means fail. |

**Connecting the two apps:** every Jira install has its own gate address. A Jira admin copies it from the *Oppu sign-off* page (Demo setup). A Bitbucket workspace admin pastes it under Workspace settings → **Oppu**. If no address is saved, the check fails with "gate address not set".

### MCP tools (for agents)

| Tool | What it does |
|---|---|
| `oppu-request-signoff` | Asks for a sign-off for (commit, repository, PR, agent). Returns the tier and who must sign. |
| `oppu-seed-demo` | Developer-only demo setup, switched off unless a Forge variable is on. |
| `oppu-hello` | A connectivity check. Returns the caller's identity. |

There is **no** signing tool. Every MCP call carries the logged-in human's identity, so a signing tool would let an agent sign for the person directing it.

### Jira page: *Oppu sign-off*

- **Inbox:** pending requests this person may sign, each with a **Sign** button.
- **Demo setup (Jira admins only):** registers an agent's passport and sets a repository's policy. The page checks that the viewer is an admin on the server.

### Storage

| Data | Where | Why there |
|---|---|---|
| Signature requests and their signers | Custom entity `oppu-request`, versioned | A conditional write means two people signing at once are both counted, and only one token is issued |
| Tokens and whether they're used | Custom entity `oppu-token` | Using a token up is a conditional transaction: single use, even when merges race |
| Signature lists, passports, repository policy | Forge KVS | Simple lookups |

### Security properties

- **Identity** comes only from Atlassian's context: `context.principal` over MCP, and `context.accountId` on the page.
- **Signing is human-only**, through the Jira page.
- **Risk inputs come from policy**, never from the agent.
- **Bindings:** a signature covers one commit, repository and PR, is single-use and expires after 24 hours.
- **Fail closed:** if the gate can't be reached or storage fails, the merge waits.
- **No external services and no LLM calls:** everything runs on Atlassian Forge.

### Code layout

```
src/core/        pure logic, no Forge: hashing, tiers, tokens, passports, merge decision
src/adapters/    Forge glue: MCP handlers, page resolvers, gate, storage
src/frontend/    the Jira page (UI Kit)
bitbucket/       the Bitbucket merge-check app
test/            Vitest suite (104 tests)
```

## 5. Limits and honest notes

- **Bitbucket Free only warns.** Custom merge checks can be *required*, and so block merges, only on Bitbucket Premium. On Free the check shows as failed but the merge button still works. The demo video uses Premium.
- **Demo setup's merge tier is site-wide.** It applies to every repository on the site.
- **`rovo:mcp` is a Preview Forge module,** and an admin has to turn on external MCP for each site.
- **Not built yet:** a policy settings page for each repository, a signer context brief (open incidents, past rejections), and a trace of signatures on the Jira epic.

## 6. Glossary

- **Agent:** an AI coding tool acting for a person, such as Claude Code or Cursor.
- **Director:** the person directing the agent in this session.
- **Owner:** the person accountable for an agent, recorded on its passport.
- **Passport:** an agent's registration in Oppu, with its owner and an expiry.
- **Tier:** how many and which humans must sign (0, 1 or 2).
- **Token:** the single-use proof that a (commit, repository, PR) is signed.
- **Gate:** Oppu's web trigger. The Bitbucket check asks it "is this commit signed for this PR?"
