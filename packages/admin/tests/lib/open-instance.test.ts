// W1's first screens (wizards spec §5.4, "Open an instance"): the answers become the config the
// framework's own clone command takes, and the command is shown, never run by the platform. The
// framework's command is the judge: it is asked, with --dry, whether it accepts what this makes.
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse } from 'yaml'
import { LIBRARIES, ORG_TYPES, cloneCommand, cloneConfigText, defaultFolder, orgProblem, youProblem } from '../../lib/open-instance.mjs'
import { REAL_REPO } from '../fixtures.ts'
import { LIBRARY_PACKAGES } from '../../lib/library-packages.mjs'
import { loadWizards } from '../../lib/wizards.mjs'
import { siteAddressProblem } from '../../../org-os-kms/src/static/site-address.mjs'

const answers = { start: 'open', name: 'Alder Commons', type: 'LocalNode', description: 'A cooperative of seed keepers in the Alder valley.', language: 'en', license: 'MIT', folder: '../alder-commons', operatorName: 'Ana Costa', email: 'ana@alder.example' }

describe('the default folder', () => {
  it('sits beside the work, or inside a base', () => {
    expect(defaultFolder('Alder Commons')).toBe('../alder-commons')
    expect(defaultFolder('Alder Commons', '/w')).toBe('/w/alder-commons')
  })
})

describe('the config draft', () => {
  it('is the file clone-framework takes: org and operator, nothing the command does not read', () => {
    const c = parse(cloneConfigText(answers)) as Record<string, any>
    expect(c).toEqual({
      org: { name: 'Alder Commons', type: 'LocalNode', short_description: 'A cooperative of seed keepers in the Alder valley.', license: 'MIT' },
      operator: { name: 'Ana Costa', email: 'ana@alder.example' },
    })
  })

  it('carries a language other than English, and leaves English unstated (the command\'s default)', () => {
    expect((parse(cloneConfigText({ ...answers, language: 'pt-BR' })) as any).org.language).toBe('pt-BR')
    expect((parse(cloneConfigText(answers)) as any).org.language).toBeUndefined()
  })

  it('quotes what a person types, so no answer can write anything but its own value', () => {
    const text = cloneConfigText({ ...answers, name: 'Alder: "Commons" # not a comment', description: 'line one\nkey: injected' })
    const c = parse(text) as any
    expect(c.org.name).toBe('Alder: "Commons" # not a comment')
    expect(c.org.short_description).toBe('line one\nkey: injected')
    expect(Object.keys(c)).toEqual(['org', 'operator'])
  })

  it('is accepted by the framework\'s own command, which is asked with --dry and writes nothing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'open-instance-'))
    try {
      writeFileSync(join(dir, 'draft.yaml'), cloneConfigText(answers))
      const target = join(dir, 'alder-commons')
      const r = spawnSync(process.execPath, ['scripts/clone-framework.mjs', '--target', target, '--config', join(dir, 'draft.yaml'), '--dry', '--no-git'], { cwd: REAL_REPO, encoding: 'utf8' })
      expect(r.status, r.stdout + r.stderr).toBe(0)
      expect(r.stdout).toContain('dry-run completed')
      expect(existsSync(target)).toBe(false)
      expect(readdirSync(dir)).toEqual(['draft.yaml'])
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('and every kind the wizard offers is one the command takes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'open-instance-kinds-'))
    try {
      for (const { value } of ORG_TYPES) {
        writeFileSync(join(dir, 'draft.yaml'), cloneConfigText({ ...answers, type: value }))
        const r = spawnSync(process.execPath, ['scripts/clone-framework.mjs', '--target', join(dir, 'out'), '--config', join(dir, 'draft.yaml'), '--dry', '--no-git'], { cwd: REAL_REPO, encoding: 'utf8' })
        expect(r.status, `${value}: ${r.stdout}${r.stderr}`).toBe(0)
      }
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('the knowledge library choice', () => {
  const kmsPackages = Object.fromEntries(LIBRARY_PACKAGES.map(p => [p, true])) as Record<string, true>
  const expected: Record<string, { packages: Record<string, true>; kms: Record<string, unknown> }> = {
    plain: { packages: kmsPackages, kms: {} },
    'needs-offers': { packages: { ...kmsPackages, 'org-os-needs-offers': true }, kms: { extensions: ['org-os-needs-offers'] } },
    places: { packages: { ...kmsPackages, 'org-os-territory': true }, kms: { extensions: ['org-os-territory'] } },
  }

  it('offers no library first, then the three kinds', () => {
    expect(LIBRARIES.map(l => l.value)).toEqual(['none', 'plain', 'needs-offers', 'places'])
  })

  it('no library: the config is byte for byte what it was', () => {
    for (const library of ['', 'none']) expect(cloneConfigText({ ...answers, library })).toBe(cloneConfigText(answers))
    expect(Object.keys(parse(cloneConfigText(answers)) as object)).toEqual(['org', 'operator'])
  })

  it.each(Object.keys(expected))('%s: the packages and the kms block the command reads, and nothing that publishes', library => {
    const c = parse(cloneConfigText({ ...answers, library })) as Record<string, unknown>
    expect(Object.keys(c)).toEqual(['org', 'operator', 'packages', 'kms'])
    expect({ packages: c.packages, kms: c.kms }).toEqual(expected[library])
  })

  it('a value that is not in the list is refused, and the config never names it', () => {
    expect(orgProblem({ ...answers, library: 'org-os-admin' })).toBe('Choose a knowledge library from the list.')
    expect(orgProblem({ ...answers, library: 'constructor' })).toBe('Choose a knowledge library from the list.')
    expect(Object.keys(parse(cloneConfigText({ ...answers, library: 'org-os-admin' })) as object)).toEqual(['org', 'operator'])
    for (const value of ['', ...LIBRARIES.map(l => l.value)]) expect(orgProblem({ ...answers, library: value })).toBeNull()
  })

  it.each(Object.keys(expected))('%s is accepted by the framework\'s own command, with --dry', library => {
    const dir = mkdtempSync(join(tmpdir(), 'open-library-'))
    try {
      writeFileSync(join(dir, 'draft.yaml'), cloneConfigText({ ...answers, library }))
      const r = spawnSync(process.execPath, ['scripts/clone-framework.mjs', '--target', join(dir, 'out'), '--config', join(dir, 'draft.yaml'), '--dry', '--no-git'], { cwd: REAL_REPO, encoding: 'utf8' })
      expect(r.status, r.stdout + r.stderr).toBe(0)
      expect(r.stdout).toContain('knowledge system: instance "alder-commons"')
      expect(existsSync(join(dir, 'out'))).toBe(false)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('the address its public files will be served at, when there is one: written, and only with a library', () => {
    const c = (a: Record<string, unknown>) => parse(cloneConfigText({ ...answers, ...a })) as Record<string, any>
    expect(c({ library: 'plain', address: ' https://library.alder.example ' }).kms).toEqual({ base_url: 'https://library.alder.example' })
    expect(c({ library: 'plain', address: '' }).kms).toEqual({})
    expect(c({ library: 'none', address: 'https://library.alder.example' })).not.toHaveProperty('kms')
  })
  it('an address that is not an https address of a real host is refused, and read as kms reads it', () => {
    for (const address of ['http://127.0.0.1:4799', 'https://localhost', 'library.alder.example', 'http://alder.example', 'https://u:p@alder.example', 'https://10.0.0.5']) {
      expect(orgProblem({ ...answers, library: 'plain', address }), address).toBe('The address is where its public files will be served: https://, and a real host. Leave it empty if you do not know it yet.')
    }
    for (const address of ['', '  ', undefined, 'https://library.alder.example', 'https://alder.example/notes']) expect(orgProblem({ ...answers, library: 'plain', address }), String(address)).toBeNull()
    expect(orgProblem({ ...answers, library: 'none', address: 'nonsense' })).toBeNull()
    for (const url of ['https://t.example', 'https://t.example/x', 'http://t.example', 'https://127.0.0.1', 'https://[::1]', 'https://x.local', 'https://intranet', 'https://a@b.example', 'https://t.example?x', 'x']) {
      expect(orgProblem({ ...answers, library: 'plain', address: url }) === null, url).toBe(siteAddressProblem(url) === null)
    }
  })

  it('the launcher takes exactly the addresses kms takes and the network reads: one table, in both repositories', () => {
    const { ok, no } = JSON.parse(readFileSync(new URL('../../../org-os-kms/test/fixtures/site-addresses.json', import.meta.url), 'utf8')) as { ok: string[]; no: (string | null)[] }
    const taken = (address: string) => orgProblem({ ...answers, library: 'plain', address }) === null
    for (const a of ok) expect(taken(a), a).toBe(true)
    // An empty answer is "not known yet", and the launcher trims what was typed: neither is an address it takes.
    for (const a of no) if (a !== null && a.trim() !== '' && a === a.trim()) expect(taken(a), a).toBe(false)
  })

  it('the wizard draws the same list', () => {
    const def = loadWizards().wizards.find(w => w.id === 'open-instance')!
    const field = def.steps.find(s => s.id === 'org')!.fields!.find(f => f.id === 'library')!
    expect(field).toMatchObject({ label: 'Knowledge library', kind: 'choice' })
    expect(field.options).toEqual(LIBRARIES.map(({ value, label, help }) => ({ value, label, help })))
  })
})

describe('the command it shows', () => {
  it('is the framework\'s npm script with a target and a config, and never a force flag', () => {
    expect(cloneCommand(answers, 'draft.yaml')).toBe('npm run clone:framework -- --target ../alder-commons --config draft.yaml')
    expect(cloneCommand({ ...answers, folder: '../a b' }, 'draft.yaml')).toContain("--target '../a b'")
    expect(cloneCommand(answers, 'draft.yaml')).not.toMatch(/--force|--yes|-f\b/)
  })

  it('quotes a folder so no folder can add a second command', () => {
    expect(cloneCommand({ ...answers, folder: "../x'; rm -rf ~; '" }, 'draft.yaml')).toBe("npm run clone:framework -- --target '../x'\\''; rm -rf ~; '\\''' --config draft.yaml")
  })

  it('suggests a folder beside the others from the name', () => {
    expect(defaultFolder('Alder Commons')).toBe('../alder-commons')
    expect(defaultFolder('  Ana & Co.  ')).toBe('../ana-co')
    expect(defaultFolder('???')).toBe('../new-organization')
  })
})

describe('what each step needs before it lets you go on', () => {
  it('asks for a name, a kind, a line, and a folder that is not a path out of reach', () => {
    expect(orgProblem(answers)).toBeNull()
    expect(orgProblem({ ...answers, name: ' ' })).toBe('Write the organization\'s name.')
    expect(orgProblem({ ...answers, type: '' })).toBe('Choose what kind of organization it is.')
    expect(orgProblem({ ...answers, type: 'Wizardry' })).toBe('Choose what kind of organization it is.')
    expect(orgProblem({ ...answers, description: '' })).toBe('Write one line about it.')
    expect(orgProblem({ ...answers, description: 'a\nb' })).toBe('One line means one line.')
    expect(orgProblem({ ...answers, folder: '' })).toBe('Say which folder to make.')
    expect(orgProblem({ ...answers, language: 'zz' })).toBe('Choose a language from the list.')
  })

  it('asks who is setting it up, with an address that is one', () => {
    expect(youProblem(answers)).toBeNull()
    expect(youProblem({ ...answers, operatorName: '' })).toBe('Write your name.')
    expect(youProblem({ ...answers, email: 'ana' })).toBe('Write the email git commits with, like ana@example.org.')
    expect(youProblem({ ...answers, email: 'ana@localhost' })).toBeNull() // git takes it, so the wizard does
  })
})
