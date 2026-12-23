"""NEVER MERGE: night line 5 (p7D 23 Dec 2026, "THE PROOF FIXTURES' EXPIRY, RULED", (A), proof-side only, no engine line).
An invented snapshot carries the day it was read (`readAt`), and a build refuses one older than 14 days, so a proof whose
fixture was stamped once goes red two weeks later whatever the code. Before both builds, this writes the one field `readAt`
of each file named as this run's own day (UTC, one hour before now), and nothing else: it prints the field before and
after, and fails if the file holds no such field or more than one, or if any other byte of the file moved. Both sides of a
proof then read the same stamped file (the builds read it from the workspace, never from their own worktrees).
With --age-days N it writes readAt as N days before now instead (to make the red: a fixture that has aged out)."""
import datetime, hashlib, re, sys

args = sys.argv[1:]
age = None
if args[:1] == ['--age-days']:
    age = int(args[1]); args = args[2:]
if not args:
    sys.exit('name the snapshot files to stamp')
now = datetime.datetime.now(datetime.timezone.utc).replace(minute=0, second=0, microsecond=0)
when = now - (datetime.timedelta(days=age) if age is not None else datetime.timedelta(hours=1))
stamp = when.strftime('%Y-%m-%dT%H:%M:%SZ')
FIELD = re.compile(rb'("readAt"\s*:\s*")([^"\\]*)(")')
for path in args:
    before = open(path, 'rb').read()
    found = FIELD.findall(before)
    if len(found) != 1:
        sys.exit(f'{path}: {len(found)} readAt fields, not one: nothing written')
    after = FIELD.sub(lambda m: m.group(1) + stamp.encode() + m.group(3), before)
    # every byte but the field's value is the same: the two files, each with its value taken out, are equal
    if FIELD.sub(rb'\1\3', before) != FIELD.sub(rb'\1\3', after):
        sys.exit(f'{path}: a byte outside readAt would move: nothing written')
    open(path, 'wb').write(after)
    reread = open(path, 'rb').read()
    if FIELD.sub(rb'\1\3', reread) != FIELD.sub(rb'\1\3', before) or FIELD.findall(reread)[0][1].decode() != stamp:
        sys.exit(f'{path}: written, but not as meant')
    print(f'{path}: readAt {found[0][1].decode()} -> {stamp}{" (aged " + str(age) + " days, the red)" if age is not None else ""}; '
          f'every other byte the same; sha256 now {hashlib.sha256(reread).hexdigest()}')
