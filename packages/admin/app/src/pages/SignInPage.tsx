import { useEffect, useRef } from 'react'
import { useLocation, useSearch } from 'wouter'
import { SignIn } from '../elements/signin/SignIn.tsx'
import { useStatus } from '../queries.ts'
import { isWalletSession, type SignedOutView } from '../api.ts'
import { isSignInPath, usePortalOrigin, useSession } from '../session/session.ts'
import { isServerPage, signInReturn, useEmailSignIn } from '../session/emailSignIn.ts'
import { handleParam, useAccountStart } from '../session/accountSignIn.ts'

/** Where to go once signed in: `next` when it is a path of this Hub (one leading slash, not the sign-in page), else /. */
export function nextOf(search: string): string {
  const next = new URLSearchParams(search).get('next')
  if (next === null || !next.startsWith('/') || next.startsWith('//') || next.includes('\\') || isSignInPath(next)) return '/'
  return next
}

/** "eip155:42220:13" → "#13": the tree as SignIn names it. */
const treeName = (ref: string) => `#${ref.slice(ref.lastIndexOf(':') + 1)}`
/** "eip155:42220:0x…" → "0x…". */
const bareAddress = (account: string) => account.slice(account.lastIndexOf(':') + 1)

/** The ways the card draws: the instance's own choice when it made one (house/sign-in.yaml, 0.7.8, already held to what is
 *  set up); else every way set up. An account is drawn only beside the emailed link then, whose key signs its session:
 *  where that is not set up, the card is the wallet's, as it was. */
function cardWays(s: SignedOutView): SignedOutView['methods'] {
  const offer = s.signInCard?.offer
  if (offer && offer.length > 0) return offer
  return s.methods?.includes('email') ? s.methods : s.methods?.filter(m => m !== 'atproto')
}

/** /sign-in (L5 spec §11.1): L4c's SignIn on the Hub frame's blank layout — no sidebar, no bars, no tray; SignIn's
 *  title is the page's only h1. Signed in, it goes on to `next`. Hosted, the ways offered are `cardWays` of GET
 *  /api/session (`methods`, 0.6.1, Lane 3, or the instance's choice of them): with `email`, SignIn's email form asks for a link, to return to `return` or `next` (the
 *  server judges it again); with no `methods` (a Hub without the email method), and on a local Hub, the wallet alone. */
export default function SignInPage() {
  const { session, state, error, signIn, cancel } = useSession()
  const org = useStatus().data?.org ?? 'org-os'
  const search = useSearch()
  const [, navigate] = useLocation()
  const portal = usePortalOrigin()
  const email = useEmailSignIn(signInReturn(search))
  // Coming from another of the org's sites (the network site): back there (the server judges it by I6).
  const account = useAccountStart('sign-in', { back: signInReturn(search) })
  // Hosted only (PR7-R68): a local Hub offers email too (its links go to the server's log), but its sign-in stays the
  // wallet's, as in 0.6.
  const ways = session && !session.signedIn && session.mode === 'hosted' ? cardWays(session) : undefined
  const offered = ways && ways.length > 0 ? ways : undefined

  useEffect(() => { document.title = `Sign in · ${org}` }, [org])
  // Once per sign-in: where `next` pointed when the session began, never again as the location changes after. Not
  // for a session past the grace (`stale`): it reads as public, so `next` would answer 401 and send it back here.
  const stale = session?.signedIn === true && session.stale === true
  const gone = useRef(false)
  useEffect(() => {
    if (state !== 'signed-in' || stale) { gone.current = false; return }
    if (gone.current) return
    gone.current = true
    const next = nextOf(search)
    if (isServerPage(next)) window.location.replace(next)
    else navigate(next, { replace: true })
  }, [state, stale, search, navigate])

  const signedIn = isWalletSession(session) ? session : null
  const tree = session && !session.signedIn && session.signIn ? treeName(session.signIn.tree) : undefined
  // Past the grace the session lives on but its hats could not be read: the card says the §5.2 band and offers Try again
  // (signing in again reads the hats now), never "signed in" with no hats (R-L5-20.6).
  const graced = stale && state === 'signed-in'
  return (
    <main className="signin-page">
      <SignIn org={org} state={graced ? 'failed' : state} tree={tree} error={graced ? signedIn?.band : error ?? undefined}
        hats={signedIn?.hats.map(h => h.name)} address={signedIn ? bareAddress(signedIn.account) : undefined}
        onSignIn={() => { void signIn() }} onCancel={cancel} portalHref={portal}
        {...(offered ? { methods: offered } : {})} onEmail={email.send} emailBusy={email.state === 'sending'} emailError={email.error}
        sent={email.state === 'sent' ? email.sentence : null} asked={email.address} onAnother={email.reset} help={session?.signInCard?.help ?? null}
        onAccount={account.start} accountHandle={handleParam(new URLSearchParams(search).get('handle'))} accountBusy={account.busy} accountError={account.error} />
    </main>
  )
}
