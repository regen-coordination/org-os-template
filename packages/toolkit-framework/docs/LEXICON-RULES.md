# Three rules read at source, before the types' second edition

Read on 14 December 2026, 04:01 UTC, from the published pages. The quotes are theirs, word for word. The second
edition of the knowledge types (`src/record-map.mjs`, `src/lexicon.mjs`) is built on these, so read them again before
the types are published: after that, most of what they decide can't be changed.

## 1. Field names

Source: <https://atproto.com/guides/lexicon-style-guide>

> Schemas & attributes: Use `lowerCamelCase` capitalization for schemas and names (as opposed to `UpperCamelCase`,
> `snake_case`, `ALL_CAPS`, etc).

> Fixed strings (eg `knownValues`): `kebab-case`

> Field names should stick to the same character set as schema names (NSID name segments): ASCII alphanumeric, first
> character not a digit, no hyphens, case-sensitive

> Enum sets are "closed" and can not be updated or extended without breaking schema evolution rules. For this reason
> they should almost always be avoided. For strings, `knownValues` provides more flexible alternative

**Here:** every field of a record is lowerCamelCase, and every list of values is `knownValues`.

## 2. String formats, and the two kinds of length limit

Source: <https://atproto.com/specs/lexicon>

> `maxLength` (integer, optional): maximum length of value, in UTF-8 bytes
> `maxGraphemes` (integer, optional): maximum length of value, counted as Unicode Grapheme Clusters

For an array, on the same page:

> `maxLength` (integer, optional): maximum count of elements in array

From the style guide:

> String fields in records should almost always have a maximum length if they don't have a format type. Don't
> redundantly specify both a format and length limits

> If limiting the length of a string for semantic or visual reasons, grapheme limits should be used to ensure a degree
> of consistency across human languages. A data size (bytes) limit should also be added in these cases. A ratio of
> between 10 to 20 bytes to 1 grapheme is recommended.

Of a `datetime`:

> Timezone specification is required. It is *strongly* preferred to use the UTC timezone, and to represent the timezone
> with a simple capital `Z` suffix

> Whole seconds precision is required, and arbitrary fractional precision digits are allowed. Best practice is to use
> at least millisecond precision

The page's own list of invalid examples begins with a bare day, `1985-04-12`. Of a `uri`:

> Flexible to any URI schema, following the generic RFC-3986 on URIs. [...] Maximum length in Lexicons is 8 KBytes.

**Here:** a limit in characters is `maxGraphemes`, with `maxLength` at ten bytes to one. A field with a format has no
limit of its own. A bare day becomes `<day>T00:00:00.000Z`.

A reference to a record with its hash isn't a string format. It is a `ref` to `com.atproto.repo.strongRef`, an object
whose `uri` (at-uri) and `cid` (cid) are both required
(<https://github.com/bluesky-social/atproto/blob/main/lexicons/com/atproto/repo/strongRef.json>).

## 3. The key of a standard.site document

Source: the schema record itself,
`at://did:plc:re3ebnp5v7ffagz6rb6xfei4/com.atproto.lexicon.schema/site.standard.document`
(`bafyreifylc5lfr4vqfzrwdtqm4pnfg7cbra7z4acbgikylqandzefwdeaq`): `"key": "tid"`. Required: `site`, `title`,
`publishedAt`. `content` is an optional open union.

From <https://atproto.com/specs/record-key>:

> This is the most common record naming scheme, using Timestamp Identifier (TID) syntax, such as `3jzfcijpj2z2a`.

**Here:** kms already gives each document a valid TID made from the entry's id (`tidFor`), the same on every run. So a
document's address is known before it is written, and an entry can name it. An entry's own key stays `any`.

## What can't be changed once the types are published

From <https://atproto.com/specs/lexicon>:

> Any new fields must be optional. [...] Types can not change. Fields can not be renamed. Required fields can not be
> removed. [...] Size and length limits (eg, `maxLength`) can not be added, removed, or changed

> If larger breaking changes are necessary, a new Lexicon name must be used.

Three things follow:

- The limits have to be right the first time. Plan a real library against them before anything is published.
- The second edition can't go out under a name the first edition already uses. A plan that would do so is refused.
- The style guide also advises lists of objects over lists of plain strings, so that a field can be added to an item
  later. The second edition keeps plain strings for subjects and words. That is a choice, and it can't be undone
  under the same name.
