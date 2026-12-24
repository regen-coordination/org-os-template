import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { chmodSync, mkdtempSync, mkdirSync, symlinkSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  accountOffered, configuredWays, offeredWays, readInstanceSignIn, INSTANCE_SIGN_IN_MAX_BYTES, MAIL_LINES_MAX, MAIL_SUBJECT_MAX, type Way,
} from '../../server/session/instanceSignIn.ts'

// house/sign-in.yaml (0.7.8): which ways the sign-in card offers, the next step when no mail comes, and the mail's
// words. Every value is the instance's, so a hostile or broken one changes nothing. An invented organisation only.

let repo: string
let logged: string[]
beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'instance-sign-in-'))
  logged = []
  vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { logged.push(a.map(String).join(' ')) })
})
afterEach(() => { vi.restoreAllMocks(); rmSync(repo, { recursive: true, force: true }) })
const write = (yaml: string) => { mkdirSync(join(repo, 'house'), { recursive: true }); writeFileSync(join(repo, 'house', 'sign-in.yaml'), yaml) }

const ALL: Way[] = ['email', 'atproto', 'wallet']
const NOTHING = { offer: { kind: 'none' }, help: null, mail: null }
const EMPTY = { offer: { kind: 'unset' }, help: null, mail: null }
const EXAMPLE = `offer: [email]
help:
  text: No mail after a few minutes? Check your spam folder, or write to the stewards.
  link: { label: Write to the stewards, href: /contact }
mail:
  subject: Your way in to Example Org
  before: Hello from Example Org. Here is your link.
  after: |
    If you did not ask for it, ignore this mail.
    Nobody gets in without it.
`

describe('readInstanceSignIn', () => {
  it('has no settings when the instance carries no file, or an empty one; the two are told apart', () => {
    expect(readInstanceSignIn(repo)).toEqual(NOTHING)
    mkdirSync(join(repo, 'house'))
    expect(readInstanceSignIn(repo)).toEqual(NOTHING)
    write('')
    expect(readInstanceSignIn(repo)).toEqual(EMPTY)
    write('# nothing yet\n')
    expect(readInstanceSignIn(repo)).toEqual(EMPTY)
  })

  it('reads the three settings; a key it does not know is ignored', () => {
    write(`${EXAMPLE}colour: red\n`)
    expect(readInstanceSignIn(repo)).toEqual({
      offer: { kind: 'list', ways: ['email'], unknown: [] },
      help: { text: 'No mail after a few minutes? Check your spam folder, or write to the stewards.', link: { label: 'Write to the stewards', href: '/contact' } },
      mail: {
        subject: 'Your way in to Example Org', before: 'Hello from Example Org. Here is your link.',
        after: 'If you did not ask for it, ignore this mail.\nNobody gets in without it.',
      },
    })
  })

  it('is read on every call: an edit shows without a restart', () => {
    write('help: { text: One }\n')
    expect(readInstanceSignIn(repo).help).toEqual({ text: 'One' })
    write('help: { text: Two }\n')
    expect(readInstanceSignIn(repo).help).toEqual({ text: 'Two' })
  })

  it.each([
    ['not YAML', 'offer: [ {'], ['a list', '- email\n'], ['words', 'email only please'],
    ['too large', `${EXAMPLE}#${'x'.repeat(INSTANCE_SIGN_IN_MAX_BYTES)}`],
  ])('a file that is %s sets no words, and its offer is wrong rather than unset', (_, yaml) => {
    write(yaml)
    expect(readInstanceSignIn(repo)).toMatchObject({ offer: { kind: 'wrong' }, help: null, mail: null })
  })

  it('a folder in its place, or a file that cannot be read, never throws', () => {
    mkdirSync(join(repo, 'house', 'sign-in.yaml'), { recursive: true })
    expect(readInstanceSignIn(repo)).toMatchObject({ offer: { kind: 'wrong' }, help: null, mail: null })
    rmSync(join(repo, 'house'), { recursive: true })
    write(EXAMPLE)
    chmodSync(join(repo, 'house', 'sign-in.yaml'), 0o000)
    if (process.getuid?.() !== 0) expect(readInstanceSignIn(repo)).toMatchObject({ offer: { kind: 'wrong' }, help: null, mail: null })
  })

  describe('help', () => {
    it('keeps the text and drops a link that is not one: script, data, another host by //, a backslash, a name in the address', () => {
      for (const href of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'data:text/html,hi', 'vbscript:x', '//evil.example', '/\\evil.example', '\\\\evil.example',
        'https:\\\\evil.example', 'https://hub.example.org\\@evil.example', 'https://hub.example.org@evil.example', '/\tx', 'contact', 'mailto:a@example.org', 'http://', 'ftp://example.org', '', 7]) {
        write(`help: { text: Write to us, link: { label: Here, href: ${JSON.stringify(href)} } }\n`)
        expect(readInstanceSignIn(repo).help, String(href)).toEqual({ text: 'Write to us' })
      }
    })
    it('takes a path here or an http(s) address, one link at most, and only with its label', () => {
      for (const href of ['/password', '/a/b?c=d#e', 'https://hub.example.org/password', 'http://example.org']) {
        write(`help: { text: Write to us, link: { label: Here, href: ${JSON.stringify(href)} } }\n`)
        expect(readInstanceSignIn(repo).help, href).toEqual({ text: 'Write to us', link: { label: 'Here', href } })
      }
      write('help: { text: Write to us, link: [ { label: A, href: /a }, { label: B, href: /b } ] }\n')
      expect(readInstanceSignIn(repo).help).toEqual({ text: 'Write to us' })
      write('help: { text: Write to us, link: { href: /a } }\n')
      expect(readInstanceSignIn(repo).help).toEqual({ text: 'Write to us' })
    })
    it('takes a link label of 60 characters, not one of 61', () => {
      write(`help: { text: Write to us, link: { label: ${'x'.repeat(60)}, href: /a } }\n`)
      expect(readInstanceSignIn(repo).help).toEqual({ text: 'Write to us', link: { label: 'x'.repeat(60), href: '/a' } })
      write(`help: { text: Write to us, link: { label: ${'x'.repeat(61)}, href: /a } }\n`)
      expect(readInstanceSignIn(repo).help).toEqual({ text: 'Write to us' })
    })
    it('is one paragraph, and none when it has no text, is too long or is not text', () => {
      write('help:\n  text: |\n    One line\n    and the next\n')
      expect(readInstanceSignIn(repo).help).toEqual({ text: 'One line and the next' })
      for (const yaml of ['help: { link: { label: A, href: /a } }', 'help: { text: "  " }', `help: { text: "${'x'.repeat(401)}" }`, 'help: { text: 7 }', 'help: [a]', 'help: "a"', 'help: { text: "a\\u0000b" }', 'help: { text: "a\\u202Eb" }']) {
        write(`${yaml}\n`)
        expect(readInstanceSignIn(repo).help, yaml).toBe(null)
      }
    })
  })

  describe('mail', () => {
    const mail = (o: Record<string, unknown>) => { write(`mail: ${JSON.stringify(o)}\n`); return readInstanceSignIn(repo).mail }
    it('a subject with a line break or a control character is not used', () => {
      for (const subject of ['Sign in\nBcc: other@example.org', 'Sign in\r\nBcc: x', 'Sign in\rx', 'Sign\u0000in', 'Sign\u001bin', 'Sign\u2028in', 'Sign \u202Eni', 'x'.repeat(MAIL_SUBJECT_MAX + 1), '', '  ', 7, ['a']]) {
        expect(mail({ subject }), JSON.stringify(subject)).toBe(null)
      }
      expect(mail({ subject: ` ${'x'.repeat(MAIL_SUBJECT_MAX)}\n` })).toEqual({ subject: 'x'.repeat(MAIL_SUBJECT_MAX) })
    })
    it('a part with something written like an address or a link is not used; the other parts stand', () => {
      for (const bad of ['https://evil.example/x', 'Go to HTTP://evil.example', 'see www.evil.example', 'see evil.example/path', 'at evil.example.', 'evil\u200B.example', 'evil\uFF0Eexample',
        'https://localhost/x', 'www.x', 'evil\u3002example', 'evil\uFF61example', 'उदाहरण.भारत', 'sms:+15550100', 'skype:someone?call', 'callto:someone', 'xmpp:someone', 'file:/etc/hosts',
        'write to someone@example.org', '<img src="//evil.example/p.png">', 'http://127.0.0.1/', 'at 192.0.2.7', 'javascript:alert(1)', 'data:text/html,hi', 'mailto:x', 'über.example']) {
        expect(mail({ subject: 'Kept', before: `First line.\n${bad}`, after: bad }), bad).toEqual({ subject: 'Kept' })
        expect(mail({ subject: bad, after: 'Kept.' }), bad).toEqual({ after: 'Kept.' })
      }
    })
    it('strict by choice: words written like a host name are taken for one (the README says to leave a space after a full stop)', () => {
      for (const bad of ['p.ej. esto', 'En EE.UU. también', 'O Sr.João', 'Here is it.Thanks']) expect(mail({ before: bad }), bad).toBe(null)
    })
    it('not caught, as the README says: a phone number, and a name at a host with no full stop', () => {
      for (const good of ['Call +1 555 0100.', 'Ask user@localhost.']) expect(mail({ before: good }), good).toEqual({ before: good })
    })
    it('a mark that turns text around is refused in every part', () => {
      for (const mark of ['\u202A', '\u202E', '\u2066', '\u2069', '\u2028', '\u2029']) {
        expect(mail({ before: `a${mark}b`, after: `a${mark}b` }), JSON.stringify(mark)).toBe(null)
      }
    })
    it('ordinary words are not taken for an address', () => {
      for (const good of ['Hello. This is Example Org, e.g. the 9 a.m. call... See you.', 'It works for 15 minutes, once; i.e. ask again after 3.30.', 'Version 0.7.8 · Olá, você pediu?', 'Note: ignore this.\n\nSecond paragraph.', 'Done 👩‍🌾']) {
        expect(mail({ before: good }), good).toEqual({ before: good })
      }
    })
    it('keeps the line breaks of before and after, as plain ones, and caps their size', () => {
      expect(mail({ before: 'One\r\nTwo\rThree\n' })).toEqual({ before: 'One\nTwo\nThree' })
      expect(mail({ before: 'x'.repeat(MAIL_LINES_MAX), after: 'x'.repeat(MAIL_LINES_MAX + 1) })).toEqual({ before: 'x'.repeat(MAIL_LINES_MAX) })
      expect(mail({ after: 'a\u0007b' })).toBe(null)
    })
    it('is none when it is not a mapping', () => {
      for (const yaml of ['mail: hello', 'mail: [a]', 'mail:', 'mail: {}']) { write(`${yaml}\n`); expect(readInstanceSignIn(repo).mail, yaml).toBe(null) }
    })
  })
})

describe('configuredWays', () => {
  it('says the ways set up here in the order the session always has', () => {
    expect(configuredWays({ email: true, atproto: true, wallet: true })).toEqual(ALL)
    expect(configuredWays({ email: false, atproto: false, wallet: true })).toEqual(['wallet'])
    expect(configuredWays({ email: false, atproto: false, wallet: false })).toEqual([])
  })
})

describe('offeredWays: the one answer to "which ways are offered"', () => {
  it('no file: every configured way, none chosen by the instance, nothing logged', () => {
    expect(offeredWays(repo, ALL)).toEqual({ ways: ALL, chosen: false })
    mkdirSync(join(repo, 'house'))
    expect(offeredWays(repo, ALL)).toEqual({ ways: ALL, chosen: false })
    expect(logged).toEqual([])
  })

  // The refusal is off whenever the file is there and sets no usable `offer`: the log says so each time, as a fact.
  const ON = 'Every way set up here is offered: email, atproto.'
  it.each([
    ['an empty file', '', []], ['comments alone', '# offer: [email]\n', []], ['help alone', 'help: { text: Hello }\n', []],
    ['a file cut off before its offer', 'help: { text: Hello }\nmail: { subject: Hi }\n', []],
    ['Offer, not offer', 'Offer: [email]\n', ['"Offer"']], ['offers, not offer', 'offers: [email]\n', ['"offers"']],
  ])('%s: accounts are offered, and one line says so', (_, yaml, keys) => {
    write(yaml)
    for (let i = 0; i < 3; i++) expect(accountOffered(repo, ['email', 'atproto'])).toBe(true)
    expect(logged).toEqual([
      ...keys.map(k => `org-os admin: house/sign-in.yaml: no such setting, so ignored: ${k}. The settings are offer, help (text, link) and mail (subject, before, after).`),
      `org-os admin: house/sign-in.yaml: it sets no offer. ${ON}`,
    ])
  })

  it('a link to a file that is not there, a house that is not a folder, or a link to none: said, and accounts are offered', () => {
    mkdirSync(join(repo, 'house'))
    symlinkSync(join(repo, 'gone.yaml'), join(repo, 'house', 'sign-in.yaml'))
    expect(accountOffered(repo, ['email', 'atproto'])).toBe(true)
    rmSync(join(repo, 'house'), { recursive: true })
    writeFileSync(join(repo, 'house'), 'a file\n')
    expect(accountOffered(repo, ['email', 'atproto'])).toBe(true)
    expect(logged).toEqual([
      `org-os admin: house/sign-in.yaml: it is a link to a file that is not there, so none of it is used. ${ON}`,
      `org-os admin: house/sign-in.yaml: house is not a folder, so none of it is used. ${ON}`,
    ])
    rmSync(join(repo, 'house')); symlinkSync(join(repo, 'gone'), join(repo, 'house')); logged.length = 0
    expect(accountOffered(repo, ['email', 'atproto'])).toBe(true)
    rmSync(join(repo, 'house')); mkdirSync(join(repo, 'house'))
    expect(accountOffered(repo, ['email', 'atproto'])).toBe(true) // no file again: silent
    expect(logged).toEqual([]) // the same sentence as the line before: said once
  })

  it('the ways named, in the usual order, once each', () => {
    write('offer: [email]\n')
    expect(offeredWays(repo, ALL)).toEqual({ ways: ['email'], chosen: true })
    write('offer: [wallet, email, email]\n')
    expect(offeredWays(repo, ALL)).toEqual({ ways: ['email', 'wallet'], chosen: true })
    expect(logged).toEqual([])
  })

  it.each([
    ['empty', 'offer: []'], ['no value', 'offer:'], ['a word, not a list', 'offer: email'], ['a way that does not exist', 'offer: [emial]'],
    ['not words', 'offer: [1, {a: b}]'], ['a broken file', 'offer: [ {'],
  ])('%s: every configured way, and one line in the log', (_, yaml) => {
    write(`${yaml}\n`)
    for (let i = 0; i < 5; i++) expect(offeredWays(repo, ['email', 'atproto'])).toEqual({ ways: ['email', 'atproto'], chosen: false })
    expect(logged).toHaveLength(1)
    expect(logged[0]).toMatch(/^org-os admin: house\/sign-in\.yaml: .*Every way set up here is offered: email, atproto\.$/)
  })

  it('never a way that is not configured: naming only such ways offers every configured one, and says so', () => {
    write('offer: [wallet]\n')
    expect(offeredWays(repo, ['email', 'atproto'])).toEqual({ ways: ['email', 'atproto'], chosen: false })
    expect(logged).toHaveLength(1)
    write('offer: [email, wallet]\n')
    expect(offeredWays(repo, ['email', 'atproto'])).toEqual({ ways: ['email'], chosen: true })
  })

  it('an account alone is no way in where the emailed link is not set up (its session needs that key)', () => {
    write('offer: [atproto]\n')
    expect(offeredWays(repo, ['atproto', 'wallet'])).toEqual({ ways: ['atproto', 'wallet'], chosen: false })
    expect(offeredWays(repo, ['email', 'atproto'])).toEqual({ ways: ['atproto'], chosen: true })
  })

  it('a misspelt word beside a good one: the good one is offered, the other named in one line', () => {
    write('offer: [email, atpoto]\n')
    for (let i = 0; i < 3; i++) expect(offeredWays(repo, ['email', 'atproto'])).toEqual({ ways: ['email'], chosen: true })
    expect(logged).toHaveLength(1)
    expect(logged[0]).toContain('"atpoto"')
  })

  it('what the file says is written to the log on one line, cut short', () => {
    write(`offer: [${JSON.stringify(`x\n${'y'.repeat(5000)}`)}]\n`)
    offeredWays(repo, ['email'])
    expect(logged).toHaveLength(1)
    expect(logged[0]).not.toContain('\n')
    expect(logged[0]!.length).toBeLessThan(400)
  })

  it('says it again when it is mended and then goes wrong again', () => {
    write('offer: []\n'); offeredWays(repo, ALL)
    write('offer: [email]\n'); offeredWays(repo, ALL)
    write('offer: []\n'); offeredWays(repo, ALL); offeredWays(repo, ALL)
    expect(logged).toHaveLength(2)
  })
})

describe('accountOffered: what the server asks before it starts or ends a sign-in by account', () => {
  it('is the same answer as the card\'s', () => {
    expect(accountOffered(repo, ['email', 'atproto'])).toBe(true)
    write('offer: [email]\n')
    expect(accountOffered(repo, ['email', 'atproto'])).toBe(false)
    write('offer: [emial]\n')
    expect(accountOffered(repo, ['email', 'atproto'])).toBe(true)
  })
})

describe('what is not used is said in the log, once, by its part and the rule it broke', () => {
  const P = 'org-os admin: house/sign-in.yaml: '
  const HUB = " The Hub's own words stand in its place."
  const read = (yaml: string) => { write(`offer: [email]\n${yaml}\n`); logged.length = 0; for (let i = 0; i < 3; i++) readInstanceSignIn(repo); return logged }
  const SECRET = 'private-words'

  it.each([
    ['help: hello', [`${P}help is not used: it is not a mapping with a text.`]],
    ['help:', [`${P}help is not used: it is not a mapping with a text.`]],
    ['mail: [a]', [`${P}mail is not used: it is not a mapping with a subject, a before or an after.`]],
    [`help: { text: "${SECRET} ${'x'.repeat(400)}" }`, [`${P}help.text is not used: it is longer than 400 characters.${HUB}`]],
    ['help: { link: { label: A, href: /a } }', [`${P}help.text is not used: it is empty.${HUB}`]],
    ['help: { text: 7 }', [`${P}help.text is not used: it is not text.${HUB}`]],
    [`help: { text: Hi, link: { label: A, href: "javascript:${SECRET}" } }`, [`${P}help.link is not used: its href is neither a path on this Hub nor an http(s) address.`]],
    ['help: { text: Hi, link: { href: /a } }', [`${P}help.link is not used: its label is empty.`]],
    [`help: { text: Hi, link: { label: ${'x'.repeat(61)}, href: /a } }`, [`${P}help.link is not used: its label is longer than 60 characters.`]],
    ['help: { text: Hi, link: [ { label: A, href: /a } ] }', [`${P}help.link is not used: it is not one mapping with a label and an href.`]],
    [`mail: { subject: "${SECRET}\\nBcc: x" }`, [`${P}mail.subject is not used: it has a line break.${HUB}`]],
    [`mail: { before: "${SECRET} https://evil.example" }`, [`${P}mail.before is not used: it has something written like an address or a link.${HUB}`]],
    [`mail: { after: "${SECRET}\\u202E" }`, [`${P}mail.after is not used: it has a control character or a mark that turns text around.${HUB}`]],
  ])('%s', (yaml, lines) => {
    expect(read(yaml)).toEqual(lines)
    expect(logged.join()).not.toContain(SECRET)
    expect(logged.join()).not.toContain('evil')
  })

  it('each part has its own line, and settings that are used have none', () => {
    expect(read('help: { text: Hi, link: { label: A, href: x } }\nmail: { subject: "a\\nb", before: Fine., after: p.ej. }')).toHaveLength(3)
    expect(read('help: { text: Hi, link: { label: A, href: /a } }\nmail: { subject: a, before: b, after: c }')).toEqual([])
  })

  it('said again for a part that is mended and broken again, whatever the others do', () => {
    write('offer: [email]\nmail: { subject: "a\\nb", before: www.x }\n'); readInstanceSignIn(repo)
    write('offer: [email]\nmail: { subject: a, before: www.x }\n'); readInstanceSignIn(repo)
    write('offer: [email]\nmail: { subject: "a\\nb", before: www.x }\n'); readInstanceSignIn(repo)
    expect(logged.map(l => l.split(' is not used')[0]!.slice(P.length))).toEqual(['mail.subject', 'mail.before', 'mail.subject'])
  })

  it('unknown keys are named, inside help and mail too, quoted, cut short, on one line', () => {
    const [line] = read(`Offer: [email]\nhelp: { text: Hi, txt: x }\nmail: { subject: a, body: b }\n${JSON.stringify(`k\n\u202E${'y'.repeat(500)}`)}: 1\ne1: 1\ne2: 1\ne3: 1`)
    expect(logged).toHaveLength(1)
    expect(line).toContain('"Offer"')
    expect(line).toMatch(/, and 2 more\. The settings are/)
    expect(line).not.toMatch(/[\n\u202E]/)
    expect(line!.length).toBeLessThan(500)
    expect(read('help: { text: Hi, txt: x }\nmail: { subject: a, body: b }')[0]).toContain('"help.txt", "mail.body"')
  })
})
