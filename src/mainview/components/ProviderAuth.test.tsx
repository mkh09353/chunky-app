// The two surfaces a provider sign-in failure gets: the row above the composer
// and the notice inside the transcript.
//
// There is no DOM in this runner (no happy-dom/jsdom — see LiveRun.test.tsx),
// so these render to static markup and assert on what the markup says.
import { describe, expect, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"
import { ProviderAuthBanner } from "./ProviderAuthBanner"
import { MessageView } from "./Message"
import { ProviderAuthProvider } from "~/lib/providerAuthContext"
import type { ProviderAuthAction } from "~/lib/providerAuthContext"
import type { ProviderAuthController } from "~/hooks/useProviderAuthStatus"
import type { Message } from "~/lib/mock"

function html(node: React.ReactNode): string {
  return renderToStaticMarkup(node)
}

const controller = (overrides: Partial<ProviderAuthController> = {}): ProviderAuthController => ({
  provider: "anthropic",
  label: "Claude",
  auth: { state: "expired", canLogin: true, detail: "OAuth session expired" },
  needsLogin: true,
  headline: "Claude sign-in expired",
  login: null,
  logIn: () => {},
  dismissLogin: () => {},
  refresh: async () => {},
  ...overrides,
})

const NOTICE: Message = {
  id: "m1",
  role: "assistant",
  blocks: [{ type: "text", content: "Claude: OAuth session expired and could not be refreshed" }],
  providerAuth: { provider: "anthropic" },
}

const action = (overrides: Partial<ProviderAuthAction> = {}): ProviderAuthAction => ({
  provider: "anthropic",
  label: "Claude",
  needsLogin: true,
  busy: false,
  onLogin: () => {},
  ...overrides,
})

describe("ProviderAuthBanner", () => {
  test("names the provider and offers the login, with the detail underneath", () => {
    const markup = html(<ProviderAuthBanner auth={controller()} onOpenSettings={() => {}} />)
    expect(markup).toContain("Claude sign-in expired")
    expect(markup).toContain("OAuth session expired")
    expect(markup).toContain(">Log in<")
    expect(markup).toContain(">Open settings<")
    // Every control opts out of the window drag region.
    expect(markup).toContain("electrobun-webkit-app-region-no-drag")
  })

  test("says nothing while the provider is fine, unknown, or has no login flow", () => {
    expect(
      html(
        <ProviderAuthBanner
          auth={controller({ auth: { state: "ok", canLogin: true }, needsLogin: false, headline: "" })}
        />,
      ),
    ).toBe("")
    expect(
      html(
        <ProviderAuthBanner
          auth={controller({ auth: { state: "unknown", canLogin: true }, needsLogin: false })}
        />,
      ),
    ).toBe("")
    expect(
      html(<ProviderAuthBanner auth={controller({ auth: { state: "expired", canLogin: false }, needsLogin: false })} />),
    ).toBe("")
  })

  test("shows the browser hand-off while a login is in flight", () => {
    const markup = html(
      <ProviderAuthBanner
        auth={controller({
          login: {
            provider: "anthropic",
            initiation: { kind: "browser-opened", instructions: "Finish in Claude." },
            polling: true,
            error: null,
            reauth: false,
            alreadyReady: false,
          },
        })}
      />,
    )
    expect(markup).toContain("Finish signing in to Claude in your browser")
    expect(markup).toContain("Finish in Claude.")
    expect(markup).toContain(">Cancel<")
    expect(markup).not.toContain(">Log in<")
  })

  test("a failed login keeps the row up with a retry", () => {
    const markup = html(
      <ProviderAuthBanner
        auth={controller({
          login: {
            provider: "anthropic",
            initiation: null,
            polling: false,
            error: "Login timed out. Try again.",
            reauth: false,
            alreadyReady: false,
          },
        })}
      />,
    )
    expect(markup).toContain("Claude sign-in didn&#x27;t finish")
    expect(markup).toContain("Login timed out.")
    expect(markup).toContain(">Try again<")
  })
})

describe("provider-auth transcript notice", () => {
  test("renders as a neutral notice with the action, not an assistant bubble", () => {
    const markup = html(
      <ProviderAuthProvider value={action()}>
        <MessageView message={NOTICE} />
      </ProviderAuthProvider>,
    )
    expect(markup).toContain("Claude: OAuth session expired and could not be refreshed")
    expect(markup).toContain("Log in to Claude")
    // Not the error markdown, and no assistant avatar/action row.
    expect(markup).not.toContain("**Error:**")
    expect(markup).not.toContain("chunky-logo")
  })

  test("an old transcript's error goes quiet once the provider is signed in again", () => {
    const markup = html(
      <ProviderAuthProvider value={action({ needsLogin: false })}>
        <MessageView message={NOTICE} />
      </ProviderAuthProvider>,
    )
    expect(markup).toContain("Signed in")
    expect(markup).not.toContain("Log in to Claude")
  })

  test("offers nothing when the chat tracks a different provider (or none)", () => {
    const other = html(
      <ProviderAuthProvider value={action({ provider: "codex", label: "Codex" })}>
        <MessageView message={NOTICE} />
      </ProviderAuthProvider>,
    )
    expect(other).not.toContain("Log in")
    expect(other).not.toContain("Signed in")
    // No provider at all (demo/preview): the message still renders.
    const bare = html(<MessageView message={NOTICE} />)
    expect(bare).toContain("Claude: OAuth session expired")
    expect(bare).not.toContain("<button")
  })
})
